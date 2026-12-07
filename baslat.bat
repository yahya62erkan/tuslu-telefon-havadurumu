@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >/dev/null 2>nul
if errorlevel 1 (
  echo Node.js kurulu degil. nodejs.org adresinden LTS surumunu kurup tekrar dene.
  pause
  exit /b
)
node baslat.js
pause
