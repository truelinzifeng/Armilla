@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
if not defined ASTERLOOP_CAPTURE_DIR set "ASTERLOOP_CAPTURE_DIR=%LOCALAPPDATA%\Asterloop\capture"
echo 星回 · MuMu Android 15 国服本地导入
echo 本机输出目录 "%ASTERLOOP_CAPTURE_DIR%"
if not exist "%ASTERLOOP_CAPTURE_DIR%\" mkdir "%ASTERLOOP_CAPTURE_DIR%"
cd /d "%ASTERLOOP_CAPTURE_DIR%" || goto failed
echo 请准备本人已导出的国服数据文件或正文。
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0collect.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" echo 脚本执行失败。请检查本机脚本权限和输出目录。
goto finish
:failed
echo 无法创建或进入输出目录，请检查本机目录权限。
set "result=3"
:finish
pause
exit /b %result%
