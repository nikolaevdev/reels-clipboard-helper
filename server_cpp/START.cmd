@echo off
setlocal
cd /d "%~dp0"

if exist dist\ReelsClipboardHelper.exe (
  start "" "%~dp0dist\ReelsClipboardHelper.exe"
  exit /b 0
)

if exist ReelsClipboardHelper.exe (
  start "" "%~dp0ReelsClipboardHelper.exe"
  exit /b 0
)

echo [ERROR] ReelsClipboardHelper.exe not found.
echo Build it first with BUILD_MSVC.cmd or BUILD_MINGW.cmd.
pause
exit /b 1
