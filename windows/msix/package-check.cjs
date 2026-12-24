// Windows-side step after MakeAppx: checks the unpacked .msix file by file against the verified
// layout (layout-manifest.json) and the staged inputs (package-inputs.json). build-msix.ps1 runs
// `makeappx.exe unpack` into a temporary folder and then this script. The check itself uses Node
// built-ins only, so its tests run on any host.
//
//   node windows/msix/package-check.cjs --profile scratch|store --unpacked <dir> [--out <dir>]
const fs = require('node:fs');
const path = require('node:path');
const identity = require('./identity.cjs');
const { listFiles, sha256, webPayloadSHA256 } = require('./stage.cjs');
const { leftovers } = require('./layout.cjs');

const windowsDir = path.dirname(__dirname);
// Files MakeAppx writes itself. The block map is always present; the signature and code integrity
// catalog appear only in a signed copy.
const makeAppxRequired = ['AppxBlockMap.xml'];
const makeAppxOptional = ['[Content_Types].xml', 'AppxSignature.p7x', 'AppxMetadata/CodeIntegrity.cat'];
// Staged inputs that the layout carries unchanged at the same path.
const packagedInput = /^(?:AppxManifest\.xml$|Assets\/|resources\/mouthlife\/)/;

function verifyPackage({ unpackedDir, layout, inputs }) {
  const fail = (message) => { throw new Error(`MSIX package check failed: ${message}`); };

  if (sha256(JSON.stringify(inputs.files)) !== inputs.inputsSHA256) fail('package-inputs.json does not match its own inputsSHA256');
  if (layout.inputsSHA256 !== inputs.inputsSHA256) fail('the layout was verified against other staged inputs');
  if (layout.webSHA256 !== inputs.webSHA256 ||
      (inputs.webSHA256 !== undefined && inputs.webSHA256 !== webPayloadSHA256(inputs.files))) {
    fail('the web payload digest differs from the staged inputs');
  }
  if (JSON.stringify(layout.source) !== JSON.stringify(inputs.source) ||
      JSON.stringify(layout.packagingSource) !== JSON.stringify(inputs.packagingSource)) {
    fail('the layout source differs from package-inputs.json');
  }
  if (JSON.stringify(layout.identity) !== JSON.stringify(inputs.identity)) fail('the layout identity differs from package-inputs.json');
  if (sha256(JSON.stringify(layout.files)) !== layout.layoutSHA256) fail('layout-manifest.json does not match its own layoutSHA256');

  const packed = new Map(listFiles(unpackedDir).map((file) => {
    const data = fs.readFileSync(path.join(unpackedDir, ...file.split('/')));
    return [file, { size: data.length, sha256: sha256(data) }];
  }));

  let matchedLayoutFiles = 0;
  for (const file of layout.files) {
    const actual = packed.get(file.path);
    if (!actual) fail(`${file.path} is missing from the package`);
    if (actual.size !== file.size || actual.sha256 !== file.sha256) fail(`${file.path} differs from the verified layout`);
    matchedLayoutFiles++;
  }
  const layoutPaths = new Set(layout.files.map((file) => file.path));
  const makeAppxMetadata = [];
  for (const file of packed.keys()) {
    if (layoutPaths.has(file)) continue;
    if (makeAppxRequired.includes(file) || makeAppxOptional.includes(file)) makeAppxMetadata.push(file);
    else fail(`${file} is in the package but not in the verified layout`);
  }
  for (const file of makeAppxRequired) if (!packed.has(file)) fail(`${file} is missing from the package`);
  const leftover = [...packed.keys()].find((file) => leftovers.test(file));
  if (leftover) fail(`unexpected installer, service worker or Electron default file ${leftover}`);

  let matchedInputFiles = 0;
  for (const file of inputs.files.filter((entry) => packagedInput.test(entry.path))) {
    const actual = packed.get(file.path);
    if (!actual || actual.size !== file.size || actual.sha256 !== file.sha256) fail(`${file.path} differs from package-inputs.json`);
    matchedInputFiles++;
  }

  const manifest = identity.parseXml(fs.readFileSync(path.join(unpackedDir, 'AppxManifest.xml'), 'utf8'));
  const find = (name) => {
    const stack = [manifest];
    while (stack.length) {
      const node = stack.shift();
      if (node.name === name) return node.attributes;
      stack.push(...node.children);
    }
    return fail(`AppxManifest has no ${name}`);
  };
  const id = find('Identity');
  const application = find('Application');
  const family = identity.packageFamilyName(id.Name, id.Publisher);
  if (id.Name !== inputs.identity.name || id.Publisher !== inputs.identity.publisher ||
      id.Version !== inputs.identity.version || application.Id !== inputs.identity.applicationId ||
      application.Executable !== inputs.identity.executable || family !== inputs.identity.packageFamilyName) {
    fail('the packaged AppxManifest identity differs from package-inputs.json');
  }
  if (!packed.has(application.Executable)) fail(`missing host executable ${application.Executable}`);

  return {
    schema: 1,
    packageFamilyName: family,
    identity: {
      name: id.Name,
      publisher: id.Publisher,
      version: id.Version,
      processorArchitecture: id.ProcessorArchitecture,
      applicationId: application.Id,
      executable: application.Executable,
    },
    source: inputs.source,
    packagingSource: inputs.packagingSource,
    webSHA256: inputs.webSHA256,
    inputsSHA256: inputs.inputsSHA256,
    layoutSHA256: layout.layoutSHA256,
    packageFiles: packed.size,
    layoutFiles: layout.files.length,
    matchedLayoutFiles,
    matchedInputFiles,
    makeAppxMetadata: makeAppxMetadata.sort(),
  };
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    const key = { '--profile': 'profile', '--unpacked': 'unpackedDir', '--out': 'outDir' }[flag];
    if (!key || value === undefined || Object.hasOwn(options, key)) {
      throw new Error('Run node windows/msix/package-check.cjs --profile scratch|store --unpacked <dir> [--out <dir>]');
    }
    options[key] = value;
  }
  if (!options.profile || !options.unpackedDir) throw new Error('--profile and --unpacked are required.');
  return options;
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const outDir = path.resolve(options.outDir ?? path.join(windowsDir, '.build', 'msix', options.profile));
  const inputs = JSON.parse(fs.readFileSync(path.join(outDir, 'package-inputs.json'), 'utf8'));
  if (inputs.identity.profile !== options.profile) throw new Error('package-inputs.json was staged for another profile.');
  const layout = JSON.parse(fs.readFileSync(path.join(outDir, 'layout-manifest.json'), 'utf8'));
  const report = verifyPackage({ unpackedDir: path.resolve(options.unpackedDir), layout, inputs });
  fs.writeFileSync(path.join(outDir, 'package-check.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`${report.packageFamilyName} package matches ${report.matchedLayoutFiles} layout files and ` +
    `${report.matchedInputFiles} staged inputs; MakeAppx added ${report.makeAppxMetadata.join(', ')}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { verifyPackage };
