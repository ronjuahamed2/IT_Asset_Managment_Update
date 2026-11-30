@echo off
setlocal EnableExtensions

for %%I in ("%~dp0..\..") do set "APP_DIR=%%~fI"
cd /d "%APP_DIR%"

set "PATH=%APPDATA%\npm;%ProgramFiles%\nodejs;%LocalAppData%\Programs\nodejs;%PATH%"
set "NODE_ENV="

echo =====================================================
echo  Mainetti IT Asset Portal - 1-Click GitHub Update
echo  Folder: %APP_DIR%
echo =====================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js not found in PATH. Install Node.js LTS first.
  pause
  exit /b 1
)

where pm2 >nul 2>&1
if errorlevel 1 (
  echo ERROR: PM2 not found in PATH. Run: npm install -g pm2
  pause
  exit /b 1
)

if not exist ".env" (
  echo ERROR: .env file is missing in %APP_DIR%!
  echo Restore your .env file with DATABASE_URL before updating.
  pause
  exit /b 1
)

echo [1/7] Stopping PM2 app and releasing port 3000 locks...
call pm2 stop mainetti-itam >nul 2>&1
call pm2 delete mainetti-itam >nul 2>&1
timeout /t 2 /nobreak >nul
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3000 " ^| findstr "LISTENING"') do (
  taskkill /F /PID %%a >nul 2>&1
)

echo [2/7] Clearing stale .next build cache...
if exist ".next" rmdir /s /q ".next"
if exist ".next" (
  echo ERROR: Could not delete .next folder because a file is locked.
  echo Close any terminal or VS Code running this project and try again.
  pause
  exit /b 1
)

echo [3/7] Pulling latest code from GitHub (main)...
call git pull origin main
if errorlevel 1 (
  echo ERROR: git pull failed. Check Git status or internet connection.
  pause
  exit /b 1
)

echo [4/7] Installing any new dependencies...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo ERROR: npm install failed. Check internet/registry or error message above.
  pause
  exit /b 1
)

echo [5/7] Updating Prisma Client and pushing MS SQL schema changes...
call npx prisma generate
if errorlevel 1 (
  echo ERROR: prisma generate failed. Ensure no Node process is locking Prisma files.
  pause
  exit /b 1
)

call npx prisma db push
if errorlevel 1 (
  echo ERROR: npx prisma db push failed. Check SQL Server service and DATABASE_URL in .env.
  pause
  exit /b 1
)

echo [6/7] Rebuilding Next.js production bundle...
call npm run build
if errorlevel 1 (
  echo ERROR: npm run build failed. Fix the error above and re-run this script.
  pause
  exit /b 1
)

echo [7/7] Starting fresh PM2 process and verifying port 3000...
call pm2 start deploy\iis\ecosystem.config.cjs
if errorlevel 1 (
  echo ERROR: PM2 start failed.
  pause
  exit /b 1
)
call pm2 save >nul 2>&1

timeout /t 3 /nobreak >nul
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 10; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 (
  echo WARNING: App started in PM2 but 127.0.0.1:3000 did not respond yet.
  echo Run "pm2 logs mainetti-itam" to inspect startup logs.
) else (
  echo [OK] Verified live server responding at http://127.0.0.1:3000
)

echo.
echo UPDATE COMPLETE! Press Ctrl+Shift+R in your browser to view updates.
pause
