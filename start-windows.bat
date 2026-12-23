@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Building LAN Poker...
call npm run build
if errorlevel 1 (
  echo Build failed.
  pause
  exit /b 1
)
echo Starting LAN Poker. Keep this window open.
call npm start
pause
