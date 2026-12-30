@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" set "PATH=%CD%\runtime;%PATH%"
where node.exe >nul 2>nul || goto missing
if not exist "node_modules\matter-server\dist\esm\bin.js" goto missing
if /I "%~1"=="--check" goto check
if /I "%~1"=="--share" goto share
if /I "%~1"=="--list" goto list
if /I "%~1"=="--cli" goto cli
start "Matter" /min node.exe gui.mjs --open
exit /b
:cli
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
