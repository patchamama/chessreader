@echo off
:: show_inform.bat - opens the project report (docs\inform\index.html) together
:: with the app. The report is a plain page: it opens at once and works without
:: the app. If the app is not running yet, it is started with start.bat and
:: opened when it answers.
::
::   show_inform.bat           report and app
::   show_inform.bat --only    only the report
setlocal
set "ROOT_DIR=%~dp0"
set "REPORT=%ROOT_DIR%docs\inform\index.html"
if "%WEB_PORT%"=="" set WEB_PORT=5173
set "APP_URL=http://127.0.0.1:%WEB_PORT%/"

if not exist "%REPORT%" (
  echo The report is missing: %REPORT%
  exit /b 1
)
start "" "%REPORT%"
if /I "%~1"=="--only" exit /b 0

curl -fsS -o NUL --max-time 2 "%APP_URL%" >NUL 2>&1
if not errorlevel 1 (
  start "" "%APP_URL%"
  exit /b 0
)

echo Starting the app; it opens in the browser when it is ready.
start "Open ChessReader" /MIN powershell -NoProfile -Command "for ($i = 0; $i -lt 300; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%APP_URL%' | Out-Null; Start-Process '%APP_URL%'; break } catch { Start-Sleep 1 } }"
call "%ROOT_DIR%start.bat"
