@echo off
setlocal enabledelayedexpansion

REM ============================================================================
REM  Mainetti IT Inventory - MS SQL Automated Daily Backup Script
REM  Attach to Windows Task Scheduler to run daily at midnight (00:00).
REM ============================================================================

set DB_NAME=mainetti_inventory
set SQL_SERVER=localhost
set BACKUP_DIR=C:\Backups\MainettiSQL
set RETENTION_DAYS=30

if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set STAMP=%%i
set BACKUP_FILE=%BACKUP_DIR%\%DB_NAME%_%STAMP%.bak

echo [%date% %time%] Starting MS SQL backup of %DB_NAME%...
sqlcmd -S "%SQL_SERVER%" -E -Q "BACKUP DATABASE [%DB_NAME%] TO DISK = N'%BACKUP_FILE%' WITH NOFORMAT, INIT, NAME = N'%DB_NAME%-Full Database Backup', SKIP, NOREWIND, NOUNLOAD, COMPRESSION, STATS = 10"

if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] SQL Backup failed! If Windows Auth is disabled, set SQL credentials in this script.
    exit /b 1
)

echo [OK] Backup created: %BACKUP_FILE%

REM Delete backup files older than RETENTION_DAYS
forfiles /p "%BACKUP_DIR%" /s /m *.bak /d -%RETENTION_DAYS% /c "cmd /c del @path" 2>nul

echo [%date% %time%] Backup and retention cleanup complete.
endlocal
