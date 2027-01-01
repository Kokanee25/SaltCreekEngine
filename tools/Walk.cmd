@echo off
cd /d "%~dp0"
".\saltcreek-engine.exe" runtime
if errorlevel 1 pause
