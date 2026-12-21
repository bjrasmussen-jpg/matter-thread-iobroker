@echo off
setlocal
cd /d "%~dp0"
echo Matter over Thread - ioBroker
where node.exe >nul 2>nul || goto missing
if not exist "node_modules\matter-server\dist\esm\bin.js" goto missing
if not exist "config.json" (
  copy /-Y "config.example.json" "config.json" >nul
  echo Adressen eintragen, speichern und Anlernen.cmd erneut starten.
  notepad.exe "config.json"
  exit /b 0
)
if /I "%~1"=="--check" goto check
if /I "%~1"=="--share" goto share
if /I "%~1"=="--list" goto list
node.exe Anlernen.mjs
goto end
:check
node.exe Anlernen.mjs --check
goto end
:share
node.exe Anlernen.mjs --share "%~2"
goto end
:list
node.exe Anlernen.mjs --list
goto end
:missing
echo Bitte Node.js 24 LTS installieren und Setup.cmd ausfuehren.
:end
echo.
pause
