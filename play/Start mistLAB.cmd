@echo off
title mistLAB
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install it from https://nodejs.org and run this again.
  pause
  exit /b 1
)
node "%~dp0serve.mjs" "%~dp0app"
pause
