@echo off
setlocal
cd /d "%~dp0"

if not exist dist mkdir dist

where cl >nul 2>nul
if errorlevel 1 (
  echo [ERROR] MSVC compiler cl.exe not found.
  echo.
  echo Open "x64 Native Tools Command Prompt for VS" and run this file again.
  echo Or install Microsoft C++ Build Tools.
  pause
  exit /b 1
)

where rc >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Windows resource compiler rc.exe not found.
  pause
  exit /b 1
)

echo [1/2] Compiling resources...
rc /nologo /fo dist\app.res src\app.rc
if errorlevel 1 goto fail

echo [2/2] Building ReelsClipboardHelper.exe...
cl /nologo /std:c++17 /O2 /EHsc /utf-8 /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /DNOMINMAX ^
  src\main.cpp dist\app.res ^
  /Fe:dist\ReelsClipboardHelper.exe ^
  /link /SUBSYSTEM:WINDOWS ws2_32.lib winhttp.lib wininet.lib shell32.lib user32.lib advapi32.lib shlwapi.lib comctl32.lib
if errorlevel 1 goto fail

if not exist dist\settings.ini copy /Y settings.example.ini dist\settings.ini >nul

echo.
echo [OK] Build completed: dist\ReelsClipboardHelper.exe
if /I not "%CI%"=="true" pause
exit /b 0

:fail
echo.
echo [ERROR] Build failed.
if /I not "%CI%"=="true" pause
exit /b 1
