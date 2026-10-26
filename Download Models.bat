@echo off
title Marcy Voice Lab - Model Downloader
cd /d "%~dp0"
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8

:: Locate python and script regardless of whether launched from root or benchmark directory
if exist "voice\.venv\Scripts\python.exe" (
    set "PYTHON_EXE=voice\.venv\Scripts\python.exe"
    set "SCRIPT=benchmark\download.py"
) else if exist "..\voice\.venv\Scripts\python.exe" (
    set "PYTHON_EXE=..\voice\.venv\Scripts\python.exe"
    set "SCRIPT=download.py"
) else (
    echo [ERROR] Python environment not found in voice\.venv
    echo Please ensure the voice environment exists.
    echo.
    pause
    exit /b 1
)

"%PYTHON_EXE%" -u "%SCRIPT%" %*

if errorlevel 1 (
    echo.
    echo [NOTE] Download stopped or encountered an issue. Partial files are saved; re-run anytime to resume!
)
echo.
pause
