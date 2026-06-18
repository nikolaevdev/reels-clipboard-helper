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
  echo [ERROR] .git folder not found. Run INIT_GIT.cmd first.
  pause
  exit /b 1
)

set /p REPO_URL=Paste GitHub repo URL, for example https://github.com/user/repo.git: 

if "%REPO_URL%"=="" (
  echo [ERROR] Repo URL is empty.
  pause
  exit /b 1
)

git remote remove origin >nul 2>nul
git remote add origin "%REPO_URL%"
git branch -M main
git push -u origin main

pause
