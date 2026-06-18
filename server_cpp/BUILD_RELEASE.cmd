@echo off
setlocal
cd /d "%~dp0"

if not exist dist\ReelsClipboardHelper.exe (
  echo [INFO] dist\ReelsClipboardHelper.exe not found. Trying MSVC build...
  call BUILD_MSVC.cmd
)

if not exist dist\ReelsClipboardHelper.exe (
  echo [ERROR] EXE was not built. Release archive cannot be created.
  pause
  exit /b 1
)

if exist release rmdir /s /q release
mkdir release\server
mkdir release\frontend

copy /Y dist\ReelsClipboardHelper.exe release\server\ReelsClipboardHelper.exe >nul
copy /Y settings.example.ini release\server\settings.ini >nul
copy /Y START.cmd release\server\START.cmd >nul
xcopy /E /I /Y ..\frontend release\frontend >nul
copy /Y README.md release\README.md >nul

powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path 'release\*' -DestinationPath 'release\ReelsClipboard_Cpp_release.zip' -Force"

echo.
echo [OK] Release archive created:
echo server_cpp\release\ReelsClipboard_Cpp_release.zip
if /I not "%CI%"=="true" pause