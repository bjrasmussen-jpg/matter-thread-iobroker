@echo off
setlocal
cd /d "%~dp0"
node.exe -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22 || m===22 && n>=13 ? 0 : 1)"
if errorlevel 1 (
  echo Bitte zuerst Node.js 24 LTS von https://nodejs.org/ installieren.
  pause
  exit /b 1
)
call npm.cmd ci --ignore-scripts --no-fund --no-audit
if errorlevel 1 (
  echo Installation fehlgeschlagen.
  pause
  exit /b 1
)
echo Installation abgeschlossen. Weiter mit Anlernen.cmd
pause
