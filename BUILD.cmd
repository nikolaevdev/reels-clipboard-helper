@echo off
setlocal
cd /d "%~dp0"
where cargo >nul 2>nul || (echo Install Rust from https://rustup.rs/ & exit /b 1)
where node >nul 2>nul || (echo Install Node.js 20+ & exit /b 1)
node --test tests\userscript.test.cjs || exit /b 1
cargo test --manifest-path host\Cargo.toml || exit /b 1
cargo build --release --manifest-path host\Cargo.toml || exit /b 1
if not exist dist mkdir dist
copy /y userscript\reels-clipboard.user.js dist\reels-clipboard.user.js >nul || exit /b 1
copy /y host\target\release\reels-clipboard.exe dist\reels-clipboard.exe >nul || exit /b 1
set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" (echo EXE built. Install Inno Setup 6 to create the installer. & exit /b 1)
"%ISCC%" installer\setup.iss || exit /b 1
echo Build complete: dist\
