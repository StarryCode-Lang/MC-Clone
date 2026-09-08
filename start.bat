@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 22 LTS, then run this file again.
  pause
  exit /b 1
)

if exist "node_modules\vite\bin\vite.js" (
  echo Updating the local production build...
  call npm run build
  if errorlevel 1 exit /b 1
) else if not exist "dist\index.html" (
  echo Installing dependencies for the first local run...
  call npm ci
  if errorlevel 1 exit /b 1
  call npm run build
  if errorlevel 1 exit /b 1
)

echo Opening MCC at http://127.0.0.1:8765/  (Ctrl+C to stop)
node tools\local_server.mjs --open --port 8765
