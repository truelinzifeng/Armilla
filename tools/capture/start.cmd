@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
if not defined ASTERLOOP_CAPTURE_DIR set "ASTERLOOP_CAPTURE_DIR=%LOCALAPPDATA%\Asterloop\capture"
echo 星回 · MuMu 12 抓包助手
echo 本机输出目录 "%ASTERLOOP_CAPTURE_DIR%"
if not exist "%ASTERLOOP_CAPTURE_DIR%\" mkdir "%ASTERLOOP_CAPTURE_DIR%"
cd /d "%ASTERLOOP_CAPTURE_DIR%" || goto failed
echo 请启动可信的本机抓包工具，重启 FGO 并从标题界面重新登录以触发 toplogin。
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -File "%~dp0collect.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" echo 脚本执行失败。请检查本机脚本权限，或在星回的抓包设置中选择已安装的工具。
goto finish
:failed
echo 无法创建或进入输出目录，请检查本机目录权限。
set "result=3"
:finish
pause
exit /b %result%
