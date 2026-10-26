@echo off
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
if not exist "dist\index.html" call npm run build
start "" /b "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
