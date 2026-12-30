@echo off
setlocal
cd /d "%~dp0.."
set "GOTOOLCHAIN=go1.24.12"
go run github.com/wailsapp/wails/v2/cmd/wails@v2.11.0 dev
exit /b %errorlevel%
