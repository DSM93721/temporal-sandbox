#define _WIN32_WINNT 0x0602
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <userenv.h>
#include <sddl.h>
#include <stdio.h>
#include <wchar.h>
#include <stdlib.h>

static HRESULT ensure_profile(PCWSTR name, PSID *sid) {
    HRESULT hr = CreateAppContainerProfile(name, name, name, NULL, 0, sid);
    if (hr == HRESULT_FROM_WIN32(ERROR_ALREADY_EXISTS)) {
        hr = DeriveAppContainerSidFromAppContainerName(name, sid);
    }
    if (FAILED(hr)) {
        /* Some standard-user hosts deny profile creation.  A derived
           AppContainer SID can still be used as a security-capability SID
           for process launch; let the caller see whether that is enough. */
        HRESULT derived = DeriveAppContainerSidFromAppContainerName(name, sid);
        if (SUCCEEDED(derived)) {
            wprintf(L"profile_create_hr=0x%08lx; using_derived_sid=1\n", (unsigned long)hr);
            return derived;
        }
    }
    return hr;
}

int wmain(int argc, wchar_t **argv) {
    if (argc >= 3 && wcscmp(argv[1], L"create") == 0) {
        PSID sid = NULL;
        HRESULT hr = ensure_profile(argv[2], &sid);
        if (FAILED(hr)) { fwprintf(stderr, L"create failed hr=0x%08lx\n", (unsigned long)hr); return 2; }
        LPWSTR s = NULL;
        if (!ConvertSidToStringSidW(sid, &s)) { fwprintf(stderr, L"ConvertSidToStringSidW failed %lu\n", GetLastError()); return 3; }
        wprintf(L"%ls\n", s);
        LocalFree(s);
        FreeSid(sid);
        return 0;
    }
    if (argc >= 8 && wcscmp(argv[1], L"launch") == 0) {
        PCWSTR name = argv[2], exe = argv[3], workdir = argv[4];
        PCWSTR canary = argv[5], control = argv[6], out = argv[7];
        PSID sid = NULL;
        HRESULT hr = ensure_profile(name, &sid);
        if (FAILED(hr)) { fwprintf(stderr, L"profile failed hr=0x%08lx\n", (unsigned long)hr); return 2; }

        SECURITY_CAPABILITIES sc;
        ZeroMemory(&sc, sizeof(sc));
        sc.AppContainerSid = sid;
        sc.Capabilities = NULL;
        sc.CapabilityCount = 0;

        SIZE_T attr_size = 0;
        InitializeProcThreadAttributeList(NULL, 1, 0, &attr_size);
        LPPROC_THREAD_ATTRIBUTE_LIST attrs =
            (LPPROC_THREAD_ATTRIBUTE_LIST)HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, attr_size);
        if (!attrs) return 3;
        if (!InitializeProcThreadAttributeList(attrs, 1, 0, &attr_size)) {
            fwprintf(stderr, L"InitializeProcThreadAttributeList failed %lu\n", GetLastError());
            return 4;
        }
        if (!UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES,
                                       &sc, sizeof(sc), NULL, NULL)) {
            fwprintf(stderr, L"UpdateProcThreadAttribute failed %lu\n", GetLastError());
            return 5;
        }

        wchar_t cmd[4096];
        if (swprintf(cmd, 4096, L"\"%ls\" \"%ls\" \"%ls\" \"%ls\"", exe, canary, control, out) < 0) return 6;
        STARTUPINFOEXW six;
        ZeroMemory(&six, sizeof(six));
        six.StartupInfo.cb = sizeof(STARTUPINFOEXW);
        six.lpAttributeList = attrs;
        PROCESS_INFORMATION pi;
        ZeroMemory(&pi, sizeof(pi));
        BOOL ok = CreateProcessW(exe, cmd, NULL, NULL, FALSE,
                                 EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW,
                                 NULL, workdir, &six.StartupInfo, &pi);
        DWORD err = GetLastError();
        if (!ok) {
            fwprintf(stderr, L"CreateProcessW failed %lu\n", err);
            DeleteProcThreadAttributeList(attrs);
            return 7;
        }
        WaitForSingleObject(pi.hProcess, 60000);
        DWORD code = 999;
        GetExitCodeProcess(pi.hProcess, &code);
        wprintf(L"child_pid=%lu exit=%lu\n", (unsigned long)pi.dwProcessId, (unsigned long)code);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        DeleteProcThreadAttributeList(attrs);
        HeapFree(GetProcessHeap(), 0, attrs);
        FreeSid(sid);
        return code == 0 ? 0 : 10 + (int)(code & 0xff);
    }
    if (argc >= 3 && wcscmp(argv[1], L"delete") == 0) {
        HRESULT hr = DeleteAppContainerProfile(argv[2]);
        wprintf(L"delete hr=0x%08lx\n", (unsigned long)hr);
        return FAILED(hr) ? 2 : 0;
    }
    fwprintf(stderr, L"usage: launcher create NAME | launch NAME EXE WORKDIR CANARY CONTROL OUT | delete NAME\n");
    return 1;
}
