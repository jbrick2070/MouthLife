#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <appmodel.h>
#include <stdio.h>

enum { FAMILY_BUFFER_LENGTH = PACKAGE_FAMILY_NAME_MAX_LENGTH + 1 };

static DWORD parse_pid(const wchar_t *argument)
{
    DWORD pid = 0;
    for (; *argument; ++argument) {
        if (*argument < L'0' || *argument > L'9') {
            return 0;
        }
        const DWORD digit = (DWORD)(*argument - L'0');
        if (pid > (MAXDWORD - digit) / 10) {
            return 0;
        }
        pid = pid * 10 + digit;
    }
    return pid;
}

int wmain(int argc, wchar_t **argv)
{
    const DWORD pid = argc == 2 ? parse_pid(argv[1]) : 0;
    if (!pid) {
        fputs("invalid-pid\n", stderr);
        return 2;
    }
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!process) {
        fputs("open-process-failed\n", stderr);
        return 3;
    }

    WCHAR family[FAMILY_BUFFER_LENGTH];
    UINT32 length = FAMILY_BUFFER_LENGTH;
    const LONG status = GetPackageFamilyName(process, &length, family);
    CloseHandle(process);
    if (status == APPMODEL_ERROR_NO_PACKAGE) {
        fputs("no-package-identity\n", stderr);
        return 4;
    }
    if (status != ERROR_SUCCESS || length < 2 || length > (UINT32)FAMILY_BUFFER_LENGTH || family[length - 1] != L'\0') {
        fputs("package-family-query-failed\n", stderr);
        return 5;
    }

    char output[FAMILY_BUFFER_LENGTH];
    for (UINT32 index = 0; index < length - 1; ++index) {
        if (family[index] < 0x21 || family[index] > 0x7e) {
            fputs("invalid-package-family-output\n", stderr);
            return 5;
        }
        output[index] = (char)family[index];
    }
    output[length - 1] = '\0';
    if (puts(output) == EOF || fflush(stdout) == EOF) {
        fputs("package-family-output-failed\n", stderr);
        return 5;
    }
    return 0;
}
