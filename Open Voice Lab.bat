@echo off
cd /d "%~dp0"
set PYTHONUTF8=1
start "Marcy Voice Lab" /min cmd /c "node benchmark\server.cjs"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8765"
