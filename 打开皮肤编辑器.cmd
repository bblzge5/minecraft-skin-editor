@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo [1/2] Building single-file editor...
  if not exist "node_modules" (
    call npm install --ignore-scripts --no-fund --no-audit
  )
  call node build.mjs
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Opening the single-file version directly...
  start "" "dist\index.html"
  exit /b
)

echo Starting local server... the browser will open automatically.
echo Close this window to stop the server.
node serve.mjs
pause
