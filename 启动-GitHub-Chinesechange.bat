@echo off
chcp 65001 >nul
title GitHub Chinesechange - 4.0.1 汉化与磨砂美化工具
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 18+ (https://nodejs.org)
  pause
  exit /b 1
)
node "%~dp0bin\cli.mjs" %*
if %errorlevel% neq 0 pause
