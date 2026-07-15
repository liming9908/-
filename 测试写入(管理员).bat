@echo off
:: 独立测试 PalServerManager 文件写入
:: 用法：右键此文件 → "以管理员身份运行"
:: 会在新窗口中输出详细诊断结果

net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [错误] 请右键此文件，选择 "以管理员身份运行"
    pause
    exit /b
)

cd /d "%~dp0"
echo.
node test-write.js
echo.
echo 按任意键关闭...
pause >nul
