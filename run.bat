@echo off
title StudyBuddy — Smart AI Study Companion
echo ===================================================
echo   Starting StudyBuddy Educational Platform...
echo ===================================================

:: Check if node is installed
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please download and install Node.js from https://nodejs.org
  pause
  exit /b 1
)

:: Check if node_modules exists, if not install dependencies
if not exist "node_modules\" (
  echo Installing dependencies, please wait...
  call npm install
)

:: Check if .env exists, if not copy from .env.example
if not exist ".env" (
  echo Creating .env file from .env.example...
  copy .env.example .env >nul
)

:: Open the browser automatically after 2 seconds
start "" http://localhost:5000

:: Start the server
echo Starting server on http://localhost:5000...
node server.js
pause
