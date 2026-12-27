#define _WIN32_WINNT 0x0602
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <stdio.h>
#include <wchar.h>

static int try_read(PCWSTR path, DWORD *err) {
    HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                           NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) { *err = GetLastError(); return 0; }
    char buf[32]; DWORD got = 0; ReadFile(h, buf, sizeof(buf), &got, NULL);
    CloseHandle(h); *err = 0; return 1;
}

int wmain(int argc, wchar_t **argv) {
    if (argc < 4) return 99;
    DWORD read_err = 0, control_err = 0, write_err = 0;
    int read_ok = try_read(argv[1], &read_err);
    int control_ok = try_read(argv[2], &control_err);
    HANDLE h = CreateFileW(argv[1], GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE,
                           NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    int write_ok = (h != INVALID_HANDLE_VALUE);
    if (write_ok) CloseHandle(h); else write_err = GetLastError();

    BOOL is_ac = FALSE, restricted = FALSE; DWORD sz = 0;
    HANDLE tok = NULL;
    if (OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &tok)) {
        GetTokenInformation(tok, TokenIsAppContainer, &is_ac, sizeof(is_ac), &sz);
        restricted = IsTokenRestricted(tok);
        CloseHandle(tok);
    }
    wchar_t line[1024];
    swprintf(line, 1024,
             L"appcontainer=%d restricted_token=%d canary_read_ok=%d canary_read_error=%lu "
             L"control_read_ok=%d control_read_error=%lu canary_write_ok=%d canary_write_error=%lu\n",
             (int)is_ac, (int)restricted, read_ok, (unsigned long)read_err, control_ok, (unsigned long)control_err,
             write_ok, (unsigned long)write_err);
    HANDLE o = CreateFileW(argv[3], GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (o != INVALID_HANDLE_VALUE) {
        char utf8[2048];
        int n = WideCharToMultiByte(CP_UTF8, 0, line, -1, utf8, sizeof(utf8), NULL, NULL);
        DWORD wr = 0;
        WriteFile(o, utf8, (DWORD)(n - 1), &wr, NULL);
        CloseHandle(o);
    }
    return (read_ok || write_ok) ? 20 : 0;
}
