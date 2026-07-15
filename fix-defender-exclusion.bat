@echo off
:: 一键添加 Windows Defender 排除项
:: 用法：右键此文件 → "以管理员身份运行"

echo ========================================
echo  添加 Windows Defender 排除项
echo ========================================
echo.

:: 请求管理员权限
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo 正在请求管理员权限...
    powershell -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo [1/4] 添加目录: D:\SteamLibrary
powershell -Command "Add-MpPreference -ExclusionPath 'D:\SteamLibrary'"
echo.

echo [2/4] 添加目录: D:\SteamLibrary\steamapps\common\PalServer
powershell -Command "Add-MpPreference -ExclusionPath 'D:\SteamLibrary\steamapps\common\PalServer'"
echo.

echo [3/4] 添加进程: PalServer.exe
powershell -Command "Add-MpPreference -ExclusionProcess 'PalServer.exe'"
echo.

echo [4/4] 添加进程: node.exe
powershell -Command "Add-MpPreference -ExclusionProcess 'node.exe'"
echo.

echo ========================================
echo  验证当前排除项
echo ========================================
powershell -Command "Get-MpPreference | Select-Object -ExpandProperty ExclusionPath | Where-Object { $_ -like '*Steam*' -or $_ -like '*Pal*' }"
powershell -Command "Get-MpPreference | Select-Object -ExpandProperty ExclusionProcess | Where-Object { $_ -match 'Pal|node' }"

echo.
echo 完成！按任意键退出。
pause >nul
