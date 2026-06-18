@echo off
setlocal
cd /d "%~dp0"

where git >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Git not found. Install Git for Windows first.
  pause
  exit /b 1
)

if not exist .git (
  git init
)

git branch -M main
git add .
git commit -m "Initial Reels Clipboard project"

echo.
echo [OK] Local git repository is ready.
echo Next step: create an empty GitHub repo and run PUSH_TO_GITHUB.cmd.
pause
