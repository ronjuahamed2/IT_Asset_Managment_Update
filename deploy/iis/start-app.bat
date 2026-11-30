@echo off
setlocal
cd /d "%~dp0\..\.."

echo =====================================================
echo  Mainetti IT Asset Portal - MS SQL + IIS First Setup
echo =====================================================

echo [1/5] Installing Node dependencies...
call npm install
if errorlevel 1 (
  echo ERROR: npm install failed.
  pause
  exit /b 1
)

echo [2/5] Generating Prisma Client and syncing MS SQL Server schema...
call npx prisma generate
if errorlevel 1 (
  echo ERROR: prisma generate failed. Check .env DATABASE_URL.
  pause
  exit /b 1
)

call npx prisma db push
if errorlevel 1 (
  echo WARNING: npx prisma db push could not reach MS SQL Server yet.
  echo Make sure SQL Server TCP/IP is enabled and DATABASE_URL in .env is correct.
  pause
  exit /b 1
)

echo [3/5] Seeding default Admin and baseline lookup data...
call npx prisma db seed

echo [4/5] Building Next.js production bundle...
call npm run build
if errorlevel 1 (
  echo ERROR: npm run build failed.
  pause
  exit /b 1
)

echo [5/5] Starting application via PM2 on 127.0.0.1:3000...
call pm2 delete mainetti-itam >nul 2>&1
call pm2 start deploy\iis\ecosystem.config.cjs
if errorlevel 1 (
  echo ERROR: PM2 start failed. Ensure PM2 is installed globally: npm install -g pm2
  pause
  exit /b 1
)

call pm2 save

echo.
echo SUCCESS! Next.js + MS SQL Server running on http://127.0.0.1:3000
echo Point IIS Site Physical Path to deploy\iis and verify ARR "Enable proxy" is ON.
pause
