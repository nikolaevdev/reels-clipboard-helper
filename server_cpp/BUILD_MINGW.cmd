@echo off
setlocal
cd /d "%~dp0"

if not exist dist mkdir dist

where g++ >nul 2>nul
if errorlevel 1 (
  echo [ERROR] g++ not found. Install MinGW-w64 or use BUILD_MSVC.cmd.
  pause
  exit /b 1
)

where windres >nul 2>nul
if errorlevel 1 (
  echo [WARN] windres not found. Building without exe icon.
  set RES=
) else (
  echo [1/2] Compiling resources...
  windres src\app.rc -O coff -o dist\app.res
  set RES=dist\app.res
)

echo [2/2] Building ReelsClipboardHelper.exe...
g++ -std=c++17 -O2 -mwindows -DUNICODE -D_UNICODE -DWIN32_LEAN_AND_MEAN -DNOMINMAX ^
  src\main.cpp %RES% ^
  -o dist\ReelsClipboardHelper.exe ^
  -lws2_32 -lwinhttp -lwininet -lshell32 -luser32 -ladvapi32 -lshlwapi -lcomctl32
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
