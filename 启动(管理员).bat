@echo off
:: PalServerManager 一键修复 + 启动
:: 用法：右键此文件 → "以管理员身份运行"
:: 作用：1) 添加 Defender 排除项  2) 关闭旧 web 进程  3) 以管理员身份启动 web

echo ========================================
echo  PalServerManager 修复启动器（管理员）
echo ========================================
echo.

:: 请求管理员权限
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [错误] 此脚本必须以管理员身份运行
    echo 请右键此文件，选择 "以管理员身份运行"
    pause
    exit /b
)

cd /d "%~dp0"

echo [1/4] 添加 Defender 排除项...
powershell -Command "Add-MpPreference -ExclusionPath 'D:\SteamLibrary' -ErrorAction SilentlyContinue"
powershell -Command "Add-MpPreference -ExclusionPath 'D:\SteamLibrary\steamapps\common\PalServer' -ErrorAction SilentlyContinue"
powershell -Command "Add-MpPreference -ExclusionProcess 'PalServer.exe' -ErrorAction SilentlyContinue"
powershell -Command "Add-MpPreference -ExclusionProcess 'node.exe' -ErrorAction SilentlyContinue"
powershell -Command "Add-MpPreference -ExclusionProcess 'pnpm.exe' -ErrorAction SilentlyContinue"
echo       OK
echo.

echo [2/4] 关闭旧 web 服务（端口 3000）...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    echo       关闭 PID %%a
    taskkill /F /PID %%a >nul 2>&1
)
echo       OK
echo.

echo [3/4] 当前 Defender 排除项（应包含 SteamLibrary 和 node.exe）...
powershell -Command "Get-MpPreference | Select-Object -ExpandProperty ExclusionPath | Where-Object { $_ -like '*Steam*' -or $_ -like '*Pal*' }"
powershell -Command "Get-MpPreference | Select-Object -ExpandProperty ExclusionProcess | Where-Object { $_ -match 'Pal|node|pnpm' }"
echo.

echo [4/4] 启动 web 服务（管理员上下文，Defender 不再拦截）...
echo       访问: http://localhost:3000
echo       按 Ctrl+C 停止
echo.
pnpm run web

pause
