@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo 需要 Node.js 18 或更高版本。请先安装 Node.js 并重新打开此文件。
  pause
  exit /b 1
)
node "%~dp0serve.mjs"
if errorlevel 1 pause
