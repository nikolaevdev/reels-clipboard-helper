#ifndef UNICODE
#define UNICODE
#endif

#ifndef _UNICODE
#define _UNICODE
#endif

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <winhttp.h>
#include <wininet.h>
#include <wincrypt.h>
#include <commctrl.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cctype>
#include <cstring>
#include <cwchar>
#include <cwctype>
#include <cstdlib>
#include <stdexcept>
#include <fstream>
#include <map>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "wininet.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "comctl32.lib")

static constexpr wchar_t APP_NAME[] = L"Instagram Media Clipboard Helper C++";
static constexpr wchar_t RUN_KEY_NAME[] = L"ReelsClipboardHelperCpp";
static constexpr UINT WM_TRAYICON = WM_APP + 1;
static constexpr UINT TRAY_UID = 1001;
static constexpr wchar_t LEGACY_INSECURE_TOKEN[] = L"change-this-token";
static constexpr uint64_t MAX_DOWNLOAD_BYTES = 200ULL * 1024ULL * 1024ULL;
static constexpr uint64_t MAX_HTTP_BODY_BYTES = 64ULL * 1024ULL;

static constexpr int IDM_OPEN_TEMP = 4001;
static constexpr int IDM_CLEAR_TEMP = 4002;
static constexpr int IDM_CLEAR_CLIPBOARD = 4003;
static constexpr int IDM_TOGGLE_AUTOSTART = 4004;
static constexpr int IDM_EXIT = 4005;

struct AppSettings {
    int port = 37845;
    std::wstring token;
    int clipboardAutoClearMinutes = 10;
    int tempFileMaxAgeHours = 24;
};

struct TempStats {
    uint64_t files = 0;
    uint64_t bytes = 0;
};

static HINSTANCE g_hInstance = nullptr;
static HWND g_hwnd = nullptr;
static NOTIFYICONDATAW g_nid{};
static AppSettings g_settings;
static std::atomic<bool> g_running{true};
static SOCKET g_listenSocket = INVALID_SOCKET;
static std::thread g_serverThread;
static std::mutex g_clipboardMutex;
static std::wstring g_lastClipboardFile;

std::wstring Utf8ToWide(const std::string& text) {
    if (text.empty()) return L"";
    int size = MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0);
    if (size <= 0) return L"";
    std::wstring result(size, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), result.data(), size);
    return result;
}

std::string WideToUtf8(const std::wstring& text) {
    if (text.empty()) return "";
    int size = WideCharToMultiByte(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0, nullptr, nullptr);
    if (size <= 0) return "";
    std::string result(size, '\0');
    WideCharToMultiByte(CP_UTF8, 0, text.data(), (int)text.size(), result.data(), size, nullptr, nullptr);
    return result;
}

std::wstring GetExePath() {
    wchar_t buffer[MAX_PATH]{};
    GetModuleFileNameW(nullptr, buffer, MAX_PATH);
    return buffer;
}

std::wstring GetExeDir() {
    std::wstring path = GetExePath();
    size_t pos = path.find_last_of(L"\\/");
    if (pos == std::wstring::npos) return L".";
    return path.substr(0, pos);
}

std::wstring GetSettingsPath() {
    return GetExeDir() + L"\\settings.ini";
}

std::wstring GetTempDir() {
    wchar_t tempPath[MAX_PATH]{};
    DWORD len = GetTempPathW(MAX_PATH, tempPath);
    std::wstring dir = len ? std::wstring(tempPath) : GetExeDir();
    if (!dir.empty() && dir.back() != L'\\' && dir.back() != L'/') {
        dir += L"\\";
    }
    dir += L"ReelsClipboard";
    CreateDirectoryW(dir.c_str(), nullptr);
    return dir;
}

std::wstring ReadIniString(const wchar_t* section, const wchar_t* key, const wchar_t* defaultValue) {
    wchar_t buffer[1024]{};
    GetPrivateProfileStringW(section, key, defaultValue, buffer, 1024, GetSettingsPath().c_str());
    return buffer;
}

int ReadIniInt(const wchar_t* section, const wchar_t* key, int defaultValue) {
    return GetPrivateProfileIntW(section, key, defaultValue, GetSettingsPath().c_str());
}

std::wstring TrimWide(std::wstring value) {
    while (!value.empty() && std::iswspace(value.front())) value.erase(value.begin());
    while (!value.empty() && std::iswspace(value.back())) value.pop_back();
    return value;
}

std::wstring GenerateSecureToken() {
    BYTE bytes[32]{};
    HCRYPTPROV provider = 0;

    if (!CryptAcquireContextW(&provider, nullptr, nullptr, PROV_RSA_FULL, CRYPT_VERIFYCONTEXT | CRYPT_SILENT)) {
        throw std::runtime_error("Не удалось создать криптографический контекст для token.");
    }

    BOOL ok = CryptGenRandom(provider, sizeof(bytes), bytes);
    CryptReleaseContext(provider, 0);

    if (!ok) {
        throw std::runtime_error("Не удалось сгенерировать безопасный token.");
    }

    static const wchar_t hex[] = L"0123456789abcdef";
    std::wstring token;
    token.reserve(sizeof(bytes) * 2);

    for (BYTE b : bytes) {
        token.push_back(hex[(b >> 4) & 0x0F]);
        token.push_back(hex[b & 0x0F]);
    }

    return token;
}

bool IsWeakOrLegacyToken(const std::wstring& token) {
    std::wstring trimmed = TrimWide(token);
    return trimmed.empty() || trimmed == LEGACY_INSECURE_TOKEN || trimmed.size() < 32;
}

void WriteDefaultSettingsIfNeeded() {
    std::wstring path = GetSettingsPath();
    if (PathFileExistsW(path.c_str())) return;

    WritePrivateProfileStringW(L"server", L"port", L"37845", path.c_str());
    WritePrivateProfileStringW(L"server", L"token", GenerateSecureToken().c_str(), path.c_str());
    WritePrivateProfileStringW(L"cleanup", L"clipboard_auto_clear_minutes", L"10", path.c_str());
    WritePrivateProfileStringW(L"cleanup", L"temp_file_max_age_hours", L"24", path.c_str());
}

void LoadSettings() {
    WriteDefaultSettingsIfNeeded();
    std::wstring settingsPath = GetSettingsPath();

    g_settings.port = ReadIniInt(L"server", L"port", 37845);
    g_settings.token = TrimWide(ReadIniString(L"server", L"token", L""));
    g_settings.clipboardAutoClearMinutes = ReadIniInt(L"cleanup", L"clipboard_auto_clear_minutes", 10);
    g_settings.tempFileMaxAgeHours = ReadIniInt(L"cleanup", L"temp_file_max_age_hours", 24);

    if (g_settings.port < 1024 || g_settings.port > 65535) g_settings.port = 37845;

    if (IsWeakOrLegacyToken(g_settings.token)) {
        g_settings.token = GenerateSecureToken();
        WritePrivateProfileStringW(L"server", L"token", g_settings.token.c_str(), settingsPath.c_str());
    }

    if (g_settings.clipboardAutoClearMinutes < 0) g_settings.clipboardAutoClearMinutes = 0;
    if (g_settings.tempFileMaxAgeHours < 1) g_settings.tempFileMaxAgeHours = 24;
}

std::wstring JsonEscapeWide(const std::wstring& text) {
    std::wstring result;
    result.reserve(text.size() + 16);
    for (wchar_t ch : text) {
        switch (ch) {
            case L'\\': result += L"\\\\"; break;
            case L'\"': result += L"\\\""; break;
            case L'\n': result += L"\\n"; break;
            case L'\r': result += L"\\r"; break;
            case L'\t': result += L"\\t"; break;
            default: result += ch; break;
        }
    }
    return result;
}

std::string JsonEscapeUtf8(const std::string& text) {
    std::string result;
    result.reserve(text.size() + 16);
    for (char ch : text) {
        switch (ch) {
            case '\\': result += "\\\\"; break;
            case '"': result += "\\\""; break;
            case '\n': result += "\\n"; break;
            case '\r': result += "\\r"; break;
            case '\t': result += "\\t"; break;
            default: result += ch; break;
        }
    }
    return result;
}

std::string ToLowerAscii(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return (char)std::tolower(c);
    });
    return value;
}

std::wstring SanitizeFilePart(std::wstring value) {
    std::wstring result;
    for (wchar_t ch : value) {
        bool ok = (ch >= L'a' && ch <= L'z') || (ch >= L'A' && ch <= L'Z') ||
                  (ch >= L'0' && ch <= L'9') || ch == L'_' || ch == L'-';
        result += ok ? ch : L'_';
    }
    while (!result.empty() && result.front() == L'_') result.erase(result.begin());
    while (!result.empty() && result.back() == L'_') result.pop_back();
    if (result.empty()) result = L"instagram_media";
    return result;
}

std::wstring ExtensionFromContentType(const std::wstring& contentType, const std::wstring& fallbackMediaType) {
    std::wstring lower = contentType;
    std::transform(lower.begin(), lower.end(), lower.begin(), [](wchar_t c) { return (wchar_t)std::towlower(c); });

    if (lower.find(L"video/mp4") != std::wstring::npos) return L"mp4";
    if (lower.find(L"image/jpeg") != std::wstring::npos || lower.find(L"image/jpg") != std::wstring::npos) return L"jpg";
    if (lower.find(L"image/png") != std::wstring::npos) return L"png";
    if (lower.find(L"image/webp") != std::wstring::npos) return L"webp";
    if (lower.find(L"image/gif") != std::wstring::npos) return L"gif";

    if (fallbackMediaType == L"video") return L"mp4";
    if (fallbackMediaType == L"image") return L"jpg";
    return L"bin";
}

std::wstring BuildFileNameFromPageUrl(const std::wstring& pageUrl, const std::wstring& extension, const std::wstring& mediaType) {
    std::wstring mediaId = mediaType == L"image" ? L"instagram_photo" : L"instagram_video";
    const std::vector<std::wstring> markers = {
        L"/reel/",
        L"/reels/",
        L"/p/",
        L"/tv/",
        L"/stories/"
    };

    for (const auto& marker : markers) {
        size_t pos = pageUrl.find(marker);
        if (pos == std::wstring::npos) continue;

        size_t start = pos + marker.size();
        if (start >= pageUrl.size()) continue;

        size_t end = pageUrl.find(L'/', start);
        if (end == std::wstring::npos) end = pageUrl.find(L'?', start);
        if (end == std::wstring::npos) end = pageUrl.find(L'#', start);
        if (end == std::wstring::npos) end = pageUrl.size();

        std::wstring candidate = pageUrl.substr(start, end - start);
        if (!candidate.empty()) {
            mediaId = candidate;
            break;
        }
    }

    SYSTEMTIME st{};
    GetLocalTime(&st);
    wchar_t stamp[64]{};
    swprintf_s(stamp, L"%04d%02d%02d_%02d%02d%02d", st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond);

    std::wstring safeExt = SanitizeFilePart(extension.empty() ? L"bin" : extension);
    return SanitizeFilePart(mediaId) + L"_" + stamp + L"." + safeExt;
}
std::wstring GetLastClipboardFileCopy() {
    std::lock_guard<std::mutex> lock(g_clipboardMutex);
    return g_lastClipboardFile;
}

void SetLastClipboardFile(const std::wstring& path) {
    std::lock_guard<std::mutex> lock(g_clipboardMutex);
    g_lastClipboardFile = path;
}

TempStats GetTempStats() {
    TempStats stats;
    std::wstring mask = GetTempDir() + L"\\*.*";

    WIN32_FIND_DATAW fd{};
    HANDLE hFind = FindFirstFileW(mask.c_str(), &fd);
    if (hFind == INVALID_HANDLE_VALUE) return stats;

    do {
        if (!(fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY)) {
            uint64_t size = ((uint64_t)fd.nFileSizeHigh << 32) | fd.nFileSizeLow;
            stats.files++;
            stats.bytes += size;
        }
    } while (FindNextFileW(hFind, &fd));

    FindClose(hFind);
    return stats;
}
bool IsSamePath(const std::wstring& a, const std::wstring& b) {
    return CompareStringOrdinal(a.c_str(), -1, b.c_str(), -1, TRUE) == CSTR_EQUAL;
}

bool ClipboardContainsOwnFile() {
    std::wstring expected = GetLastClipboardFileCopy();
    if (expected.empty()) return false;

    bool result = false;
    if (!OpenClipboard(g_hwnd)) return false;

    HDROP hDrop = nullptr;
    if (IsClipboardFormatAvailable(CF_HDROP)) {
        hDrop = (HDROP)GetClipboardData(CF_HDROP);
    }

    if (hDrop) {
        UINT count = DragQueryFileW(hDrop, 0xFFFFFFFF, nullptr, 0);
        for (UINT i = 0; i < count; ++i) {
            wchar_t path[MAX_PATH * 4]{};
            DragQueryFileW(hDrop, i, path, MAX_PATH * 4);
            if (IsSamePath(path, expected)) {
                result = true;
                break;
            }
        }
    }

    CloseClipboard();
    return result;
}

bool ClearClipboardIfOwnFile() {
    std::wstring expected = GetLastClipboardFileCopy();
    if (expected.empty()) return false;

    if (!OpenClipboard(g_hwnd)) return false;

    bool contains = false;
    HDROP hDrop = nullptr;
    if (IsClipboardFormatAvailable(CF_HDROP)) {
        hDrop = (HDROP)GetClipboardData(CF_HDROP);
    }

    if (hDrop) {
        UINT count = DragQueryFileW(hDrop, 0xFFFFFFFF, nullptr, 0);
        for (UINT i = 0; i < count; ++i) {
            wchar_t path[MAX_PATH * 4]{};
            DragQueryFileW(hDrop, i, path, MAX_PATH * 4);
            if (IsSamePath(path, expected)) {
                contains = true;
                break;
            }
        }
    }

    if (contains) {
        EmptyClipboard();
        SetLastClipboardFile(L"");
    }

    CloseClipboard();
    return contains;
}

void DeleteOldTempFiles() {
    std::wstring tempDir = GetTempDir();
    std::wstring mask = tempDir + L"\\*.*";
    std::wstring skip = GetLastClipboardFileCopy();
    bool skipIsActive = ClipboardContainsOwnFile();

    auto now = std::chrono::system_clock::now();
    auto maxAge = std::chrono::hours(g_settings.tempFileMaxAgeHours);

    WIN32_FIND_DATAW fd{};
    HANDLE hFind = FindFirstFileW(mask.c_str(), &fd);
    if (hFind == INVALID_HANDLE_VALUE) return;

    do {
        if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) continue;

        std::wstring filePath = tempDir + L"\\" + fd.cFileName;
        if (skipIsActive && IsSamePath(filePath, skip)) continue;

        ULARGE_INTEGER ull{};
        ull.LowPart = fd.ftLastWriteTime.dwLowDateTime;
        ull.HighPart = fd.ftLastWriteTime.dwHighDateTime;
        uint64_t windowsTicks = ull.QuadPart;
        const uint64_t epochDiff = 116444736000000000ULL;
        if (windowsTicks <= epochDiff) continue;

        uint64_t unix100ns = windowsTicks - epochDiff;
        auto fileTime = std::chrono::system_clock::time_point(std::chrono::duration_cast<std::chrono::system_clock::duration>(std::chrono::nanoseconds(unix100ns * 100)));

        if (now - fileTime > maxAge) {
            DeleteFileW(filePath.c_str());
        }
    } while (FindNextFileW(hFind, &fd));

    FindClose(hFind);
}

uint64_t ClearTempFilesManual() {
    std::wstring tempDir = GetTempDir();
    std::wstring mask = tempDir + L"\\*.*";
    std::wstring skip = GetLastClipboardFileCopy();
    bool skipIsActive = ClipboardContainsOwnFile();
    uint64_t deleted = 0;

    WIN32_FIND_DATAW fd{};
    HANDLE hFind = FindFirstFileW(mask.c_str(), &fd);
    if (hFind == INVALID_HANDLE_VALUE) return deleted;

    do {
        if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) continue;
        std::wstring filePath = tempDir + L"\\" + fd.cFileName;
        if (skipIsActive && IsSamePath(filePath, skip)) continue;
        if (DeleteFileW(filePath.c_str())) deleted++;
    } while (FindNextFileW(hFind, &fd));

    FindClose(hFind);
    return deleted;
}

bool SetFileToClipboard(const std::wstring& filePath) {
    std::wstring absPath = filePath;
    wchar_t full[MAX_PATH * 4]{};
    if (GetFullPathNameW(filePath.c_str(), MAX_PATH * 4, full, nullptr)) {
        absPath = full;
    }

    std::wstring fileList = absPath;
    fileList.push_back(L'\0');
    fileList.push_back(L'\0');

    // Не используем тип DROPFILES напрямую, чтобы сборка не зависела от того,
    // как конкретный Windows SDK подтянул shellapi.h. Структура полностью
    // повторяет layout DROPFILES для clipboard-формата CF_HDROP.
    struct ClipboardDropFiles {
        DWORD pFiles;
        POINT pt;
        BOOL fNC;
        BOOL fWide;
    };

    SIZE_T dataSize = sizeof(ClipboardDropFiles) + fileList.size() * sizeof(wchar_t);
    HGLOBAL hGlobal = GlobalAlloc(GHND | GMEM_SHARE, dataSize);
    if (!hGlobal) return false;

    BYTE* memory = static_cast<BYTE*>(GlobalLock(hGlobal));
    if (!memory) {
        GlobalFree(hGlobal);
        return false;
    }

    ClipboardDropFiles drop{};
    drop.pFiles = sizeof(ClipboardDropFiles);
    drop.pt.x = 0;
    drop.pt.y = 0;
    drop.fNC = FALSE;
    drop.fWide = TRUE;

    memcpy(memory, &drop, sizeof(ClipboardDropFiles));
    memcpy(memory + sizeof(ClipboardDropFiles), fileList.data(), fileList.size() * sizeof(wchar_t));
    GlobalUnlock(hGlobal);

    if (!OpenClipboard(g_hwnd)) {
        GlobalFree(hGlobal);
        return false;
    }

    EmptyClipboard();
    HANDLE result = SetClipboardData(CF_HDROP, hGlobal);
    CloseClipboard();

    if (!result) {
        GlobalFree(hGlobal);
        return false;
    }

    SetLastClipboardFile(absPath);
    return true;
}

std::string UnescapeJsonString(const std::string& value) {
    std::string out;
    out.reserve(value.size());
    for (size_t i = 0; i < value.size(); ++i) {
        char c = value[i];
        if (c != '\\' || i + 1 >= value.size()) {
            out += c;
            continue;
        }
        char n = value[++i];
        switch (n) {
            case '"': out += '"'; break;
            case '\\': out += '\\'; break;
            case '/': out += '/'; break;
            case 'b': out += '\b'; break;
            case 'f': out += '\f'; break;
            case 'n': out += '\n'; break;
            case 'r': out += '\r'; break;
            case 't': out += '\t'; break;
            case 'u':
                // В URL от расширения обычно нет \uXXXX. Оставляем последовательность как есть,
                // чтобы не сломать редкие случаи.
                out += "\\u";
                for (int j = 0; j < 4 && i + 1 < value.size(); ++j) out += value[++i];
                break;
            default:
                out += n;
                break;
        }
    }
    return out;
}

std::string ExtractJsonString(const std::string& json, const std::string& key) {
    std::string marker = "\"" + key + "\"";
    size_t pos = json.find(marker);
    if (pos == std::string::npos) return "";
    pos = json.find(':', pos + marker.size());
    if (pos == std::string::npos) return "";
    pos = json.find('"', pos + 1);
    if (pos == std::string::npos) return "";

    std::string value;
    bool escaped = false;
    for (size_t i = pos + 1; i < json.size(); ++i) {
        char c = json[i];
        if (escaped) {
            value += '\\';
            value += c;
            escaped = false;
            continue;
        }
        if (c == '\\') {
            escaped = true;
            continue;
        }
        if (c == '"') {
            break;
        }
        value += c;
    }
    return UnescapeJsonString(value);
}


std::string GetWindowsErrorTextA(DWORD errorCode) {
    LPWSTR buffer = nullptr;
    DWORD size = FormatMessageW(
        FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
        nullptr,
        errorCode,
        MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT),
        (LPWSTR)&buffer,
        0,
        nullptr
    );

    std::wstring text;
    if (size && buffer) {
        text.assign(buffer, size);
        LocalFree(buffer);
    }

    while (!text.empty() && (text.back() == L'\r' || text.back() == L'\n' || text.back() == L' ' || text.back() == L'.')) {
        text.pop_back();
    }

    if (text.empty()) {
        std::ostringstream fallback;
        fallback << "Windows error " << errorCode;
        return fallback.str();
    }

    return WideToUtf8(text);
}

std::string GetInternetLastErrorTextA() {
    DWORD lastError = GetLastError();

    DWORD internetError = 0;
    DWORD bufferLength = 0;
    InternetGetLastResponseInfoW(&internetError, nullptr, &bufferLength);

    if (bufferLength > 0) {
        std::wstring buffer(bufferLength + 1, L'\0');
        if (InternetGetLastResponseInfoW(&internetError, buffer.data(), &bufferLength)) {
            buffer.resize(bufferLength);
            while (!buffer.empty() && buffer.back() == L'\0') buffer.pop_back();
            if (!buffer.empty()) return WideToUtf8(buffer);
        }
    }

    return GetWindowsErrorTextA(lastError);
}

std::wstring ToLowerWide(std::wstring value) {
    std::transform(value.begin(), value.end(), value.begin(), [](wchar_t c) { return (wchar_t)std::towlower(c); });
    return value;
}

bool HasHostSuffix(const std::wstring& host, const std::wstring& suffix) {
    if (host == suffix) return true;
    if (host.size() <= suffix.size()) return false;
    size_t pos = host.size() - suffix.size();
    return host[pos - 1] == L'.' && host.compare(pos, suffix.size(), suffix) == 0;
}

bool CrackUrlParts(const std::wstring& url, URL_COMPONENTS& components) {
    ZeroMemory(&components, sizeof(components));
    components.dwStructSize = sizeof(components);
    components.dwSchemeLength = (DWORD)-1;
    components.dwHostNameLength = (DWORD)-1;
    components.dwUrlPathLength = (DWORD)-1;
    components.dwExtraInfoLength = (DWORD)-1;
    return WinHttpCrackUrl(url.c_str(), 0, 0, &components) == TRUE;
}

std::wstring HostFromComponents(const URL_COMPONENTS& components) {
    if (!components.lpszHostName || components.dwHostNameLength == 0) return L"";
    return ToLowerWide(std::wstring(components.lpszHostName, components.dwHostNameLength));
}

bool IsTrustedMediaHost(const std::wstring& host) {
    return HasHostSuffix(host, L"cdninstagram.com") ||
           HasHostSuffix(host, L"fbcdn.net") ||
           HasHostSuffix(host, L"instagram.com");
}

bool IsTrustedInstagramPageUrl(const std::wstring& pageUrl) {
    URL_COMPONENTS components{};
    if (!CrackUrlParts(pageUrl, components)) return false;
    if (components.nScheme != INTERNET_SCHEME_HTTPS) return false;
    return HostFromComponents(components) == L"www.instagram.com";
}

bool IsAllowedContentType(const std::wstring& contentType, const std::wstring& mediaType) {
    std::wstring lower = ToLowerWide(contentType);
    size_t semi = lower.find(L';');
    if (semi != std::wstring::npos) lower = lower.substr(0, semi);
    lower = TrimWide(lower);

    const bool image = lower == L"image/jpeg" || lower == L"image/jpg" || lower == L"image/png" || lower == L"image/webp" || lower == L"image/gif";
    const bool video = lower == L"video/mp4" || lower.rfind(L"video/", 0) == 0;

    if (mediaType == L"image") return image;
    if (mediaType == L"video") return video;
    return image || video;
}

uint64_t QueryContentLength(HINTERNET hUrl) {
    wchar_t buffer[64]{};
    DWORD size = sizeof(buffer);

    if (!HttpQueryInfoW(hUrl, HTTP_QUERY_CONTENT_LENGTH, buffer, &size, nullptr)) {
        return 0;
    }

    return wcstoull(buffer, nullptr, 10);
}

std::wstring BuildInstagramReferer(const std::wstring& pageUrl) {
    if (IsTrustedInstagramPageUrl(pageUrl)) {
        return pageUrl;
    }
    return L"https://www.instagram.com/";
}

std::wstring DownloadMedia(const std::wstring& mediaUrl, const std::wstring& pageUrl, const std::wstring& mediaType) {
    URL_COMPONENTS components{};

    if (!CrackUrlParts(mediaUrl, components)) {
        throw std::runtime_error("Некорректная ссылка на фото или видео.");
    }

    if (components.nScheme != INTERNET_SCHEME_HTTPS) {
        throw std::runtime_error("Поддерживаются только HTTPS-ссылки.");
    }

    if (!IsTrustedMediaHost(HostFromComponents(components))) {
        throw std::runtime_error("Недоверенный CDN-хост. Разрешены только домены Instagram/CDN.");
    }

    // Важно: WinINet использует пользовательские интернет-настройки Windows
    // (proxy/VPN/HTTPS-прокси), ближе к тому, как работает браузер и Python urllib.
    // WinHTTP часто не видит прокси, через который работают VPN-приложения.
    const wchar_t* userAgent =
        L"Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        L"AppleWebKit/537.36 (KHTML, like Gecko) "
        L"Chrome/120.0 Safari/537.36";

    HINTERNET hInternet = InternetOpenW(
        userAgent,
        INTERNET_OPEN_TYPE_PRECONFIG,
        nullptr,
        nullptr,
        0
    );

    if (!hInternet) {
        throw std::runtime_error("WinINet: не удалось создать интернет-сессию: " + GetInternetLastErrorTextA());
    }

    DWORD timeoutMs = 90000;
    InternetSetOptionW(hInternet, INTERNET_OPTION_CONNECT_TIMEOUT, &timeoutMs, sizeof(timeoutMs));
    InternetSetOptionW(hInternet, INTERNET_OPTION_SEND_TIMEOUT, &timeoutMs, sizeof(timeoutMs));
    InternetSetOptionW(hInternet, INTERNET_OPTION_RECEIVE_TIMEOUT, &timeoutMs, sizeof(timeoutMs));

    std::wstring referer = BuildInstagramReferer(pageUrl);
    std::wstring headers =
        L"Referer: " + referer + L"\r\n"
        L"Origin: https://www.instagram.com\r\n"
        L"Accept: video/mp4,video/*,image/avif,image/webp,image/apng,image/*,*/*;q=0.8\r\n"
        L"Accept-Language: ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7\r\n"
        L"Cache-Control: no-cache\r\n"
        L"Pragma: no-cache\r\n";

    DWORD flags =
        INTERNET_FLAG_RELOAD |
        INTERNET_FLAG_NO_CACHE_WRITE |
        INTERNET_FLAG_KEEP_CONNECTION |
        INTERNET_FLAG_SECURE |
        INTERNET_FLAG_NO_AUTO_REDIRECT |
        INTERNET_FLAG_NO_UI;

    HINTERNET hUrl = InternetOpenUrlW(
        hInternet,
        mediaUrl.c_str(),
        headers.c_str(),
        (DWORD)-1,
        flags,
        0
    );

    if (!hUrl) {
        std::string err = GetInternetLastErrorTextA();
        InternetCloseHandle(hInternet);
        throw std::runtime_error("WinINet: не удалось открыть CDN-ссылку. Возможная причина: VPN/proxy не пропускает helper. Детали: " + err);
    }

    DWORD statusCode = 0;
    DWORD statusSize = sizeof(statusCode);
    HttpQueryInfoW(
        hUrl,
        HTTP_QUERY_STATUS_CODE | HTTP_QUERY_FLAG_NUMBER,
        &statusCode,
        &statusSize,
        nullptr
    );

    if (statusCode >= 300 && statusCode < 400) {
        InternetCloseHandle(hUrl);
        InternetCloseHandle(hInternet);
        throw std::runtime_error("CDN вернул redirect. Автоматические redirect запрещены для защиты локального helper'а.");
    }

    if (statusCode >= 400) {
        InternetCloseHandle(hUrl);
        InternetCloseHandle(hInternet);
        std::ostringstream message;
        message << "CDN вернул HTTP " << statusCode << ". Возможно, ссылка устарела, Instagram требует другой IP/VPN или CDN блокирует запрос helper'а.";
        throw std::runtime_error(message.str());
    }

    wchar_t contentTypeBuffer[256]{};
    DWORD contentTypeSize = sizeof(contentTypeBuffer);
    std::wstring contentType;
    if (HttpQueryInfoW(hUrl, HTTP_QUERY_CONTENT_TYPE, contentTypeBuffer, &contentTypeSize, nullptr)) {
        contentType = contentTypeBuffer;
    }

    if (!IsAllowedContentType(contentType, mediaType)) {
        InternetCloseHandle(hUrl);
        InternetCloseHandle(hInternet);
        throw std::runtime_error("CDN вернул неподдерживаемый Content-Type. Разрешены только изображения и видео.");
    }

    uint64_t contentLength = QueryContentLength(hUrl);
    if (contentLength > MAX_DOWNLOAD_BYTES) {
        InternetCloseHandle(hUrl);
        InternetCloseHandle(hInternet);
        throw std::runtime_error("Файл слишком большой. Лимит helper'а — 200 МБ.");
    }

    std::wstring extension = ExtensionFromContentType(contentType, mediaType);
    std::wstring outputPath = GetTempDir() + L"\\" + BuildFileNameFromPageUrl(pageUrl, extension, mediaType);

    HANDLE hFile = CreateFileW(outputPath.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (hFile == INVALID_HANDLE_VALUE) {
        InternetCloseHandle(hUrl);
        InternetCloseHandle(hInternet);
        throw std::runtime_error("Не удалось создать временный файл: " + GetWindowsErrorTextA(GetLastError()));
    }

    uint64_t totalWritten = 0;
    std::vector<BYTE> buffer(1024 * 1024);

    while (true) {
        DWORD read = 0;
        if (!InternetReadFile(hUrl, buffer.data(), (DWORD)buffer.size(), &read)) {
            std::string err = GetInternetLastErrorTextA();
            CloseHandle(hFile);
            DeleteFileW(outputPath.c_str());
            InternetCloseHandle(hUrl);
            InternetCloseHandle(hInternet);
            throw std::runtime_error("Ошибка чтения файла из CDN: " + err);
        }

        if (read == 0) break;

        DWORD written = 0;
        if (!WriteFile(hFile, buffer.data(), read, &written, nullptr) || written != read) {
            DWORD fileError = GetLastError();
            CloseHandle(hFile);
            DeleteFileW(outputPath.c_str());
            InternetCloseHandle(hUrl);
            InternetCloseHandle(hInternet);
            throw std::runtime_error("Ошибка записи временного файла на диск: " + GetWindowsErrorTextA(fileError));
        }

        totalWritten += written;
        if (totalWritten > MAX_DOWNLOAD_BYTES) {
            CloseHandle(hFile);
            DeleteFileW(outputPath.c_str());
            InternetCloseHandle(hUrl);
            InternetCloseHandle(hInternet);
            throw std::runtime_error("Файл слишком большой. Лимит helper'а — 200 МБ.");
        }
    }

    CloseHandle(hFile);
    InternetCloseHandle(hUrl);
    InternetCloseHandle(hInternet);

    if (totalWritten == 0) {
        DeleteFileW(outputPath.c_str());
        throw std::runtime_error("Файл скачался пустым.");
    }

    return outputPath;
}
void ScheduleClipboardAutoClear(const std::wstring& filePath) {
    int minutes = g_settings.clipboardAutoClearMinutes;
    if (minutes <= 0) return;

    std::thread([filePath, minutes]() {
        std::this_thread::sleep_for(std::chrono::minutes(minutes));
        std::wstring current = GetLastClipboardFileCopy();
        if (!current.empty() && IsSamePath(current, filePath)) {
            ClearClipboardIfOwnFile();
        }
    }).detach();
}

bool IsAutostartEnabled() {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_READ, &hKey) != ERROR_SUCCESS) {
        return false;
    }

    wchar_t value[MAX_PATH * 4]{};
    DWORD type = 0;
    DWORD size = sizeof(value);
    LONG result = RegQueryValueExW(hKey, RUN_KEY_NAME, nullptr, &type, (LPBYTE)value, &size);
    RegCloseKey(hKey);
    return result == ERROR_SUCCESS && type == REG_SZ && wcslen(value) > 0;
}

void SetAutostart(bool enabled) {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_SET_VALUE, &hKey) != ERROR_SUCCESS) {
        return;
    }

    if (enabled) {
        std::wstring command = L"\"" + GetExePath() + L"\"";
        RegSetValueExW(hKey, RUN_KEY_NAME, 0, REG_SZ, (const BYTE*)command.c_str(), (DWORD)((command.size() + 1) * sizeof(wchar_t)));
    } else {
        RegDeleteValueW(hKey, RUN_KEY_NAME);
    }

    RegCloseKey(hKey);
}

struct HttpRequest {
    std::string method;
    std::string path;
    std::map<std::string, std::string> headers;
    std::string body;
};

std::string TrimAscii(std::string value) {
    while (!value.empty() && (value.front() == ' ' || value.front() == '\t' || value.front() == '\r' || value.front() == '\n')) value.erase(value.begin());
    while (!value.empty() && (value.back() == ' ' || value.back() == '\t' || value.back() == '\r' || value.back() == '\n')) value.pop_back();
    return value;
}

HttpRequest ParseHttpRequest(const std::string& raw) {
    HttpRequest request;
    size_t headerEnd = raw.find("\r\n\r\n");
    std::string head = headerEnd == std::string::npos ? raw : raw.substr(0, headerEnd);
    request.body = headerEnd == std::string::npos ? "" : raw.substr(headerEnd + 4);

    std::istringstream stream(head);
    std::string line;
    if (std::getline(stream, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        std::istringstream first(line);
        first >> request.method >> request.path;
    }

    while (std::getline(stream, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        size_t colon = line.find(':');
        if (colon == std::string::npos) continue;
        std::string key = ToLowerAscii(TrimAscii(line.substr(0, colon)));
        std::string value = TrimAscii(line.substr(colon + 1));
        request.headers[key] = value;
    }

    return request;
}

std::string GetHeader(const HttpRequest& request, const std::string& key) {
    auto it = request.headers.find(ToLowerAscii(key));
    return it == request.headers.end() ? "" : it->second;
}

bool HasControlChars(const std::string& value) {
    for (unsigned char c : value) {
        if (c < 0x20 || c == 0x7F) return true;
    }
    return false;
}

bool IsAllowedCorsOrigin(const std::string& origin) {
    if (origin.empty() || HasControlChars(origin)) return false;
    return origin.rfind("chrome-extension://", 0) == 0 || origin.rfind("moz-extension://", 0) == 0;
}

bool ConstantTimeEquals(const std::string& a, const std::string& b) {
    size_t maxLen = std::max(a.size(), b.size());
    unsigned char diff = (unsigned char)(a.size() ^ b.size());

    for (size_t i = 0; i < maxLen; ++i) {
        unsigned char ca = i < a.size() ? (unsigned char)a[i] : 0;
        unsigned char cb = i < b.size() ? (unsigned char)b[i] : 0;
        diff |= ca ^ cb;
    }

    return diff == 0;
}

bool HasValidToken(const HttpRequest& request) {
    std::string token = GetHeader(request, "x-reels-token");
    if (token.empty() || HasControlChars(token)) return false;
    return ConstantTimeEquals(token, WideToUtf8(g_settings.token));
}

std::string HttpResponse(const HttpRequest& request, int status, const std::string& body, const std::string& statusText);

std::string TokenErrorResponse(const HttpRequest& request) {
    return HttpResponse(request, 403, "{\"ok\":false,\"error\":\"Неверный token helper'а. Проверьте settings.ini и настройки расширения.\"}", "Forbidden");
}

bool RecvAllHttp(SOCKET client, std::string& raw) {
    char buffer[8192];
    raw.clear();

    while (raw.find("\r\n\r\n") == std::string::npos) {
        int received = recv(client, buffer, sizeof(buffer), 0);
        if (received <= 0) return false;
        raw.append(buffer, received);
        if (raw.size() > MAX_HTTP_BODY_BYTES) return false;
    }

    HttpRequest temp = ParseHttpRequest(raw);
    uint64_t contentLength = 0;
    auto it = temp.headers.find("content-length");
    if (it != temp.headers.end()) {
        contentLength = strtoull(it->second.c_str(), nullptr, 10);
    }

    if (contentLength > MAX_HTTP_BODY_BYTES) return false;

    size_t headerEnd = raw.find("\r\n\r\n");
    size_t bodyHave = raw.size() - (headerEnd + 4);

    while (bodyHave < contentLength) {
        int received = recv(client, buffer, sizeof(buffer), 0);
        if (received <= 0) return false;
        raw.append(buffer, received);
        bodyHave += received;
        if (raw.size() > MAX_HTTP_BODY_BYTES * 2) return false;
    }

    return true;
}

std::string HttpResponse(const HttpRequest& request, int status, const std::string& body, const std::string& statusText = "OK") {
    std::ostringstream out;
    out << "HTTP/1.1 " << status << " " << statusText << "\r\n";
    out << "Content-Type: application/json; charset=utf-8\r\n";
    out << "Content-Length: " << body.size() << "\r\n";
    out << "Vary: Origin\r\n";

    std::string origin = GetHeader(request, "origin");
    if (IsAllowedCorsOrigin(origin)) {
        out << "Access-Control-Allow-Origin: " << origin << "\r\n";
        out << "Access-Control-Allow-Headers: Content-Type, X-Reels-Token\r\n";
        out << "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n";
        out << "Access-Control-Max-Age: 600\r\n";
    }

    out << "Connection: close\r\n";
    out << "\r\n";
    out << body;
    return out.str();
}

std::string MakeHealthJson() {
    TempStats stats = GetTempStats();
    std::ostringstream json;
    json << "{\"ok\":true";
    json << ",\"version\":\"cpp-1.5.1\"";
    json << ",\"tempFiles\":" << stats.files;
    json << ",\"tempBytes\":" << stats.bytes;
    json << ",\"clipboardHasOwnFile\":" << (ClipboardContainsOwnFile() ? "true" : "false");
    json << ",\"tempDir\":\"" << JsonEscapeUtf8(WideToUtf8(GetTempDir())) << "\"";
    json << "}";
    return json.str();
}

std::string HandleClipRequest(const HttpRequest& request) {
    if (!HasValidToken(request)) {
        return TokenErrorResponse(request);
    }

    std::string mediaUrlUtf8 = ExtractJsonString(request.body, "mediaUrl");
    std::string mediaTypeUtf8 = ExtractJsonString(request.body, "mediaType");
    std::string pageUrlUtf8 = ExtractJsonString(request.body, "pageUrl");

    // Совместимость со старым расширением v1.3: оно отправляло videoUrl.
    if (mediaUrlUtf8.empty()) {
        mediaUrlUtf8 = ExtractJsonString(request.body, "videoUrl");
        if (!mediaUrlUtf8.empty() && mediaTypeUtf8.empty()) {
            mediaTypeUtf8 = "video";
        }
    }

    if (mediaUrlUtf8.empty()) {
        return HttpResponse(request, 400, "{\"ok\":false,\"error\":\"mediaUrl отсутствует.\"}", "Bad Request");
    }

    if (!IsTrustedInstagramPageUrl(Utf8ToWide(pageUrlUtf8))) {
        return HttpResponse(request, 400, "{\"ok\":false,\"error\":\"pageUrl должен быть страницей https://www.instagram.com/.\"}", "Bad Request");
    }

    if (mediaTypeUtf8 != "image" && mediaTypeUtf8 != "video") {
        mediaTypeUtf8 = "media";
    }

    try {
        DeleteOldTempFiles();
        std::wstring filePath = DownloadMedia(Utf8ToWide(mediaUrlUtf8), Utf8ToWide(pageUrlUtf8), Utf8ToWide(mediaTypeUtf8));

        if (!SetFileToClipboard(filePath)) {
            return HttpResponse(request, 500, "{\"ok\":false,\"error\":\"Не удалось записать файл в буфер обмена Windows.\"}", "Internal Server Error");
        }

        ScheduleClipboardAutoClear(filePath);

        std::wstring fileName = PathFindFileNameW(filePath.c_str());
        std::ostringstream json;
        json << "{\"ok\":true";
        json << ",\"fileName\":\"" << JsonEscapeUtf8(WideToUtf8(fileName)) << "\"";
        json << ",\"filePath\":\"" << JsonEscapeUtf8(WideToUtf8(filePath)) << "\"";
        json << "}";

        return HttpResponse(request, 200, json.str());
    } catch (const std::exception& e) {
        std::ostringstream json;
        json << "{\"ok\":false,\"error\":\"" << JsonEscapeUtf8(e.what()) << "\"}";
        return HttpResponse(request, 500, json.str(), "Internal Server Error");
    }
}

std::string HandleRequest(const HttpRequest& request) {
    if (request.method == "OPTIONS") {
        if (!IsAllowedCorsOrigin(GetHeader(request, "origin"))) {
            return HttpResponse(request, 403, "{\"ok\":false,\"error\":\"CORS origin запрещён.\"}", "Forbidden");
        }
        return HttpResponse(request, 200, "{\"ok\":true}");
    }

    if (request.method == "GET" && request.path == "/health") {
        if (!HasValidToken(request)) {
            return TokenErrorResponse(request);
        }
        return HttpResponse(request, 200, MakeHealthJson());
    }

    if (request.method == "POST" && request.path == "/clip") {
        return HandleClipRequest(request);
    }

    if (request.method == "POST" && request.path == "/clear-temp") {
        if (!HasValidToken(request)) {
            return TokenErrorResponse(request);
        }
        uint64_t deleted = ClearTempFilesManual();
        std::ostringstream json;
        json << "{\"ok\":true,\"deleted\":" << deleted << "}";
        return HttpResponse(request, 200, json.str());
    }

    if (request.method == "POST" && request.path == "/clear-clipboard") {
        if (!HasValidToken(request)) {
            return TokenErrorResponse(request);
        }
        bool cleared = ClearClipboardIfOwnFile();
        std::ostringstream json;
        json << "{\"ok\":true,\"cleared\":" << (cleared ? "true" : "false") << "}";
        return HttpResponse(request, 200, json.str());
    }

    return HttpResponse(request, 404, "{\"ok\":false,\"error\":\"Endpoint не найден.\"}", "Not Found");
}

void HandleClient(SOCKET client) {
    DWORD timeoutMs = 8000;
    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeoutMs, sizeof(timeoutMs));
    setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, (const char*)&timeoutMs, sizeof(timeoutMs));

    std::string raw;
    if (RecvAllHttp(client, raw)) {
        HttpRequest request = ParseHttpRequest(raw);
        std::string response = HandleRequest(request);
        send(client, response.data(), (int)response.size(), 0);
    }
    shutdown(client, SD_BOTH);
    closesocket(client);
}

void ServerLoop() {
    WSADATA wsaData{};
    if (WSAStartup(MAKEWORD(2, 2), &wsaData) != 0) return;

    g_listenSocket = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (g_listenSocket == INVALID_SOCKET) {
        WSACleanup();
        return;
    }

    u_long reuse = 1;
    setsockopt(g_listenSocket, SOL_SOCKET, SO_REUSEADDR, (const char*)&reuse, sizeof(reuse));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons((u_short)g_settings.port);

    if (bind(g_listenSocket, (sockaddr*)&addr, sizeof(addr)) == SOCKET_ERROR) {
        closesocket(g_listenSocket);
        g_listenSocket = INVALID_SOCKET;
        WSACleanup();
        MessageBoxW(nullptr, L"Не удалось запустить локальный сервер. Возможно, порт уже занят.", APP_NAME, MB_ICONERROR);
        return;
    }

    if (listen(g_listenSocket, SOMAXCONN) == SOCKET_ERROR) {
        closesocket(g_listenSocket);
        g_listenSocket = INVALID_SOCKET;
        WSACleanup();
        return;
    }

    while (g_running) {
        SOCKET client = accept(g_listenSocket, nullptr, nullptr);
        if (client == INVALID_SOCKET) {
            if (!g_running) break;
            continue;
        }
        std::thread(HandleClient, client).detach();
    }

    if (g_listenSocket != INVALID_SOCKET) {
        closesocket(g_listenSocket);
        g_listenSocket = INVALID_SOCKET;
    }
    WSACleanup();
}

void AddTrayIcon(HWND hwnd) {
    ZeroMemory(&g_nid, sizeof(g_nid));
    g_nid.cbSize = sizeof(g_nid);
    g_nid.hWnd = hwnd;
    g_nid.uID = TRAY_UID;
    g_nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    g_nid.uCallbackMessage = WM_TRAYICON;
    g_nid.hIcon = LoadIconW(g_hInstance, MAKEINTRESOURCEW(101));
    if (!g_nid.hIcon) g_nid.hIcon = LoadIconW(nullptr, IDI_APPLICATION);
    wcscpy_s(g_nid.szTip, APP_NAME);
    Shell_NotifyIconW(NIM_ADD, &g_nid);
}

void RemoveTrayIcon() {
    Shell_NotifyIconW(NIM_DELETE, &g_nid);
}

void ShowTrayMenu(HWND hwnd) {
    HMENU menu = CreatePopupMenu();
    AppendMenuW(menu, MF_STRING | MF_GRAYED, 0, L"Reels Clipboard Helper C++ работает");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, IDM_OPEN_TEMP, L"Открыть временную папку");
    AppendMenuW(menu, MF_STRING, IDM_CLEAR_TEMP, L"Очистить временные файлы");
    AppendMenuW(menu, MF_STRING, IDM_CLEAR_CLIPBOARD, L"Очистить буфер обмена");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);

    std::wstring autostartText = IsAutostartEnabled() ? L"Отключить автозапуск" : L"Включить автозапуск";
    AppendMenuW(menu, MF_STRING, IDM_TOGGLE_AUTOSTART, autostartText.c_str());
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, IDM_EXIT, L"Выход");

    POINT pt{};
    GetCursorPos(&pt);
    SetForegroundWindow(hwnd);
    TrackPopupMenu(menu, TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, nullptr);
    DestroyMenu(menu);
}

void ShowStatusMessage(const std::wstring& message, DWORD icon = NIIF_INFO) {
    NOTIFYICONDATAW data = g_nid;
    data.uFlags = NIF_INFO;
    wcscpy_s(data.szInfoTitle, APP_NAME);
    wcsncpy_s(data.szInfo, message.c_str(), _TRUNCATE);
    data.dwInfoFlags = icon;
    Shell_NotifyIconW(NIM_MODIFY, &data);
}

LRESULT CALLBACK WindowProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_CREATE:
            AddTrayIcon(hwnd);
            ShowStatusMessage(L"Helper запущен в фоне. Расширение может подключаться к 127.0.0.1.");
            return 0;

        case WM_TRAYICON:
            if (lParam == WM_RBUTTONUP || lParam == WM_LBUTTONUP) {
                ShowTrayMenu(hwnd);
            }
            return 0;

        case WM_COMMAND:
            switch (LOWORD(wParam)) {
                case IDM_OPEN_TEMP:
                    ShellExecuteW(hwnd, L"open", GetTempDir().c_str(), nullptr, nullptr, SW_SHOWNORMAL);
                    return 0;

                case IDM_CLEAR_TEMP: {
                    uint64_t deleted = ClearTempFilesManual();
                    std::wstring msgText = L"Удалено файлов: " + std::to_wstring(deleted) + L". Активный файл из буфера не удаляется.";
                    ShowStatusMessage(msgText);
                    return 0;
                }

                case IDM_CLEAR_CLIPBOARD: {
                    bool cleared = ClearClipboardIfOwnFile();
                    ShowStatusMessage(cleared ? L"Буфер обмена очищен." : L"В буфере нет файла, созданного helper'ом.");
                    return 0;
                }

                case IDM_TOGGLE_AUTOSTART: {
                    bool nowEnabled = !IsAutostartEnabled();
                    SetAutostart(nowEnabled);
                    ShowStatusMessage(nowEnabled ? L"Автозапуск включён." : L"Автозапуск отключён.");
                    return 0;
                }

                case IDM_EXIT:
                    DestroyWindow(hwnd);
                    return 0;
            }
            break;

        case WM_DESTROY:
            g_running = false;
            if (g_listenSocket != INVALID_SOCKET) {
                closesocket(g_listenSocket);
                g_listenSocket = INVALID_SOCKET;
            }
            ClearClipboardIfOwnFile();
            DeleteOldTempFiles();
            RemoveTrayIcon();
            PostQuitMessage(0);
            return 0;
    }

    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

int APIENTRY wWinMain(HINSTANCE hInstance, HINSTANCE, LPWSTR, int) {
    g_hInstance = hInstance;

    try {
        LoadSettings();
    } catch (const std::exception& e) {
        std::wstring message = Utf8ToWide(e.what());
        MessageBoxW(nullptr, message.c_str(), APP_NAME, MB_ICONERROR);
        return 1;
    }

    CreateDirectoryW(GetTempDir().c_str(), nullptr);
    DeleteOldTempFiles();

    INITCOMMONCONTROLSEX icc{};
    icc.dwSize = sizeof(icc);
    icc.dwICC = ICC_WIN95_CLASSES;
    InitCommonControlsEx(&icc);

    WNDCLASSW wc{};
    wc.lpfnWndProc = WindowProc;
    wc.hInstance = hInstance;
    wc.lpszClassName = L"ReelsClipboardHelperCppWindow";
    wc.hIcon = LoadIconW(hInstance, MAKEINTRESOURCEW(101));
    RegisterClassW(&wc);

    HWND hwnd = CreateWindowExW(
        0,
        wc.lpszClassName,
        APP_NAME,
        WS_OVERLAPPEDWINDOW,
        CW_USEDEFAULT,
        CW_USEDEFAULT,
        300,
        200,
        nullptr,
        nullptr,
        hInstance,
        nullptr
    );

    if (!hwnd) return 1;
    g_hwnd = hwnd;

    g_serverThread = std::thread(ServerLoop);

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    if (g_serverThread.joinable()) {
        g_serverThread.join();
    }

    return 0;
}
