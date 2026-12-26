@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 if defined LOCALAPPDATA (
  for /d %%D in ("%LOCALAPPDATA%\node\node-*") do (
    if exist "%%D\node.exe" if exist "%%D\npm.cmd" set "PATH=%%~fD;%PATH%"
  )
  where node >nul 2>&1
)
if errorlevel 1 (
  echo Install Node.js 20.19 or newer in the 20.x line, or Node.js 22.12 or later.
  pause
  exit /b 1
)
if not exist node_modules\.bin\vite.cmd (
  call npm ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm run dev -- --port 5270 --open
pause
