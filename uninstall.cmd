@echo off
cd /d "%~dp0"
node scripts\plugin.cjs remove
if errorlevel 1 pause
