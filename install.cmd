@echo off
cd /d "%~dp0"
node scripts\plugin.cjs install
if errorlevel 1 pause
