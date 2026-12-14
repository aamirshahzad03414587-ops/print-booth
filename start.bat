@echo off
setlocal
cd /d "%~dp0"
title Portrait Press - TikTok LIVE Printer

where node >nul 2>&1
if errorlevel 1 goto nonode

if not exist node_modules (
  echo First-time setup. Installing, please wait...
  echo.
  call npm install
  if errorlevel 1 goto npmfail
)

echo.
echo Starting Portrait Press. Leave this window open while you stream.
echo.
node server\index.js
echo.
echo Portrait Press stopped.
pause
exit /b 0

:nonode
echo Node.js is not installed.
echo.
echo 1. Open https://nodejs.org
echo 2. Download the LTS version and install it
echo 3. Double-click start.bat again
echo.
pause
exit /b 1

:npmfail
echo.
echo Setup did not finish. Check your internet connection and double-click start.bat again.
pause
exit /b 1
