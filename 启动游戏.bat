@echo off
cd /d "%~dp0"
set PORT=8080
:check_port
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    set /a PORT+=1
    goto check_port
)
echo ============================================
echo   Angel Survivors Local Server Starting...
echo   URL: http://localhost:%PORT%
echo   Close this window to stop the server.
echo ============================================
start /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 900; Start-Process 'http://localhost:%PORT%'"
where python >nul 2>&1
if %errorlevel%==0 (
    python -m http.server %PORT%
    goto end
)
where py >nul 2>&1
if %errorlevel%==0 (
    py -m http.server %PORT%
    goto end
)
where npx >nul 2>&1
if %errorlevel%==0 (
    npx --yes serve -l %PORT% .
    goto end
)
echo [ERROR] Python or Node.js not found.
:end
pause
