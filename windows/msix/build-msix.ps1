<#
.SYNOPSIS
  Builds the MouthLife MSIX for one identity profile on Windows: stage, helper, layout, pack,
  package check, optional local signing, hashes and optional Windows App Certification Kit run.

.DESCRIPTION
  Run from an x64 Developer PowerShell for Visual Studio (cl.exe on PATH) at the repository root
  after `npm ci` and `npm ci --prefix windows`. The unsigned package is the Partner Center upload.
  -SignThumbprint signs a separate copy with a certificate already in Cert:\CurrentUser\My whose
  subject equals the profile publisher. No certificate file or password is ever passed here.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File windows\msix\build-msix.ps1 -IdentityProfile store -ElectronZip C:\tools\electron-v45.6.1-win32-x64.zip
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidateSet('scratch', 'store')][string]$IdentityProfile,
  [Parameter(Mandatory = $true)][string]$ElectronZip,
  [ValidatePattern('^\d{1,5}\.\d{1,5}\.\d{1,5}\.\d{1,5}$')][string]$Version,
  [ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$SignThumbprint,
  [string]$SdkBin,
  [switch]$Wack
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-Checked {
  param([Parameter(Mandatory = $true)][string]$Exe, [string[]]$Arguments)
  Write-Host "> $Exe $($Arguments -join ' ')"
  & $Exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Exe exited with $LASTEXITCODE." }
}

$Repository = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Out = Join-Path $Repository "windows\.build\msix\$IdentityProfile"
Set-Location $Repository

# Tools: Node 22.12+, MSVC x64, Windows SDK MakeAppx and SignTool.
$nodeVersion = [version]((& node --version).TrimStart('v'))
if ($nodeVersion -lt [version]'22.12.0') { throw "Node 22.12 or newer is required; found $nodeVersion." }
if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
  throw 'cl.exe is not on PATH. Open an x64 Developer PowerShell for Visual Studio.'
}
if (-not $SdkBin) {
  $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
  $SdkBin = Get-ChildItem $kits -Directory -Filter '10.*' |
    Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object { Join-Path $_.FullName 'x64' } |
    Where-Object { (Test-Path (Join-Path $_ 'makeappx.exe')) -and (Test-Path (Join-Path $_ 'signtool.exe')) } |
    Select-Object -First 1
  if (-not $SdkBin) { throw 'Windows SDK makeappx.exe and signtool.exe were not found. Pass -SdkBin.' }
}
$MakeAppx = Join-Path $SdkBin 'makeappx.exe'
$SignTool = Join-Path $SdkBin 'signtool.exe'

# 1. Stage inputs and the content hash manifest (builds the web payload).
$stageArgs = @('windows\msix\stage.cjs', '--profile', $IdentityProfile)
if ($Version) { $stageArgs += @('--version', $Version) }
Invoke-Checked -Exe 'node' -Arguments $stageArgs
$inputs = Get-Content -Raw (Join-Path $Out 'package-inputs.json') | ConvertFrom-Json
$identity = $inputs.identity

# 2. Compile the live package-family helper from the staged, hash-checked source:
#    warnings as errors, static runtime, ASLR, DEP and Control Flow Guard.
$helperDir = Join-Path $Out 'helper'
New-Item -ItemType Directory -Force $helperDir | Out-Null
$helperSource = Join-Path $Out 'stage\helper\package-family.c'
$helperExe = Join-Path $helperDir 'package-family.exe'
Invoke-Checked -Exe 'cl.exe' -Arguments @(
  '/nologo', '/W4', '/WX', '/O2', '/MT', '/GS', '/guard:cf', '/DUNICODE', '/D_UNICODE',
  "/Fo$helperDir\package-family.obj", "/Fe$helperExe", $helperSource,
  '/link', '/DYNAMICBASE', '/NXCOMPAT', '/guard:cf', 'kernel32.lib')

# 3. Assemble and verify the Electron layout against the staged inputs.
Invoke-Checked -Exe 'node' -Arguments @('windows\msix\layout.cjs', '--profile', $IdentityProfile,
  '--electron-zip', $ElectronZip, '--helper', $helperExe)
$layout = Get-Content -Raw (Join-Path $Out 'layout-manifest.json') | ConvertFrom-Json

# 4. Pack. MakeAppx validates the manifest against the Windows schema.
$packageName = "$($identity.name)_$($identity.version)_x64.msix"
$msix = Join-Path $Out $packageName
Invoke-Checked -Exe $MakeAppx -Arguments @('pack', '/d', (Join-Path $Out 'layout'), '/p', $msix, '/o', '/h', 'SHA256')

# 5. Unpack the package into a scratch folder and check every file against the verified layout
#    and the staged inputs, including the packaged AppxManifest identity and package family.
$unpacked = Join-Path $Out 'unpacked'
if (Test-Path $unpacked) { Remove-Item -Recurse -Force $unpacked }
Invoke-Checked -Exe $MakeAppx -Arguments @('unpack', '/p', $msix, '/d', $unpacked, '/o')
try {
  Invoke-Checked -Exe 'node' -Arguments @('windows\msix\package-check.cjs', '--profile', $IdentityProfile, '--unpacked', $unpacked)
} finally {
  Remove-Item -Recurse -Force $unpacked
}
$packageCheck = Get-Content -Raw (Join-Path $Out 'package-check.json') | ConvertFrom-Json
$receipt = [ordered]@{
  profile = $IdentityProfile
  packageFamilyName = $identity.packageFamilyName
  aumid = $identity.aumid
  version = $identity.version
  revision = $inputs.source.revision
  workingTreeDirty = $inputs.source.workingTreeDirty
  revisionFrom = $inputs.source.from
  packagingSource = $inputs.packagingSource
  webSHA256 = $inputs.webSHA256
  inputsSHA256 = $inputs.inputsSHA256
  layoutSHA256 = $layout.layoutSHA256
  helperSHA256 = $layout.helperSHA256
  makeAppxVersion = (Get-Item $MakeAppx).VersionInfo.FileVersion
  packageCheck = [ordered]@{
    packageFiles = $packageCheck.packageFiles
    matchedLayoutFiles = $packageCheck.matchedLayoutFiles
    matchedInputFiles = $packageCheck.matchedInputFiles
    makeAppxMetadata = @($packageCheck.makeAppxMetadata)
  }
  unsigned = [ordered]@{ path = $msix; sha256 = (Get-FileHash -Algorithm SHA256 $msix).Hash.ToLowerInvariant() }
  signed = $null
  wack = $null
}

# 6. Optional local signing of a separate copy for install tests and WACK.
$testPackage = $null
if ($SignThumbprint) {
  $certificate = Get-Item "Cert:\CurrentUser\My\$SignThumbprint"
  if ($certificate.Subject -ne $identity.publisher) {
    throw "Certificate subject '$($certificate.Subject)' differs from the package publisher '$($identity.publisher)'."
  }
  if ($identity.store) { Write-Warning 'Upload the unsigned package. Partner Center signs Store packages; the signed copy is for local tests only.' }
  $signedDir = Join-Path $Out 'signed'
  New-Item -ItemType Directory -Force $signedDir | Out-Null
  $testPackage = Join-Path $signedDir $packageName
  Copy-Item -Force $msix $testPackage
  Invoke-Checked -Exe $SignTool -Arguments @('sign', '/fd', 'SHA256', '/sha1', $SignThumbprint, '/s', 'My', $testPackage)
  $signature = Get-AuthenticodeSignature $testPackage
  if (-not $signature.SignerCertificate -or $signature.SignerCertificate.Thumbprint -ne $SignThumbprint.ToUpperInvariant()) {
    throw 'The signed package does not carry the requested certificate.'
  }
  & $SignTool verify /pa $testPackage
  if ($LASTEXITCODE -ne 0) { Write-Warning 'The signature chain is not trusted on this machine yet. Trust the development certificate before installing.' }
  $receipt.signed = [ordered]@{
    path = $testPackage
    sha256 = (Get-FileHash -Algorithm SHA256 $testPackage).Hash.ToLowerInvariant()
    signer = $signature.SignerCertificate.Thumbprint
    status = "$($signature.Status)"
  }
}

# 7. Optional Windows App Certification Kit run. It installs the package, so it needs an
#    elevated session and a signed copy whose certificate this machine trusts.
if ($Wack) {
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run -Wack from an elevated PowerShell.' }
  if (-not $testPackage) { throw '-Wack needs -SignThumbprint so the kit can install the package.' }
  $appcert = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\App Certification Kit\appcert.exe'
  if (-not (Test-Path $appcert)) { throw 'Windows App Certification Kit (appcert.exe) is not installed.' }
  $report = Join-Path $Out 'wack-report.xml'
  Remove-Item -Force -ErrorAction SilentlyContinue $report
  Invoke-Checked -Exe $appcert -Arguments @('reset')
  Invoke-Checked -Exe $appcert -Arguments @('test', '-appxpackagepath', $testPackage, '-reportoutputpath', $report)
  $result = ([xml](Get-Content -Raw $report)).REPORT.OVERALL_RESULT
  $receipt.wack = [ordered]@{ report = $report; result = $result }
  if ($result -ne 'PASS') { Write-Warning "WACK overall result: $result. Review $report." }
}

$receiptPath = Join-Path $Out 'build-receipt.json'
# UTF-8 without a byte order mark, so JSON readers on every host accept the receipt. Windows
# PowerShell 5.1 adds one with Set-Content -Encoding utf8.
[System.IO.File]::WriteAllText($receiptPath, ($receipt | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding $false))
Write-Host "$($identity.packageFamilyName) $($identity.version)"
Write-Host "Unsigned package: $msix"
Write-Host "Receipt: $receiptPath"
