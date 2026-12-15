@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS, then reopen this file.
  pause
  exit /b 1
)
echo Rent Eazyy V22.2 - local SQLite / mock payment only
echo Open http://127.0.0.1:3027 after the server says running.
node scripts\start.mjs --local-test
echo Server stopped. Read any error above.
pause
