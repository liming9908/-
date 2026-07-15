# PalServerManager 文件写入测试（PowerShell v5 兼容版）
# 用管理员 PowerShell 跑： powershell -ExecutionPolicy Bypass -File "test-runner.ps1"

$target = "D:\SteamLibrary\steamapps\common\PalServer\Pal\Saved\Config\WindowsServer\PalWorldSettings.ini"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host ""
Write-Host "===== PalServerManager 文件写入测试 =====" -ForegroundColor Cyan
Write-Host ""

Write-Host "[环境]" -ForegroundColor Yellow
Write-Host ("  当前用户: " + $env:USERNAME)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Host ("  管理员: " + $isAdmin)
$nodePath = (Get-Command node -ErrorAction SilentlyContinue).Source
if ($nodePath) { Write-Host ("  node: " + $nodePath) } else { Write-Host "  node: NOT FOUND" -ForegroundColor Red }
Write-Host ""

Write-Host "[1] 目标文件" -ForegroundColor Yellow
if (Test-Path $target) {
    $f = Get-Item $target
    Write-Host ("  存在: 是, 大小: " + $f.Length + " bytes, 属性: " + $f.Attributes)
} else {
    Write-Host "  不存在" -ForegroundColor Red
    Read-Host "按 Enter 退出"
    exit
}
Write-Host ""

Write-Host "[2] 测试 A: fsp.open(r+)" -ForegroundColor Yellow
& node "$dir\test-a.js"
Write-Host ""

Write-Host "[3] 测试 B: open + truncate + write 完整流程" -ForegroundColor Yellow
& node "$dir\test-b.js"
Write-Host ""

Write-Host "[4] 测试 C: appendFile (绕过 truncate)" -ForegroundColor Yellow
& node "$dir\test-c.js"
Write-Host ""

Write-Host "[5] 测试 D: 创建新 .test 文件" -ForegroundColor Yellow
& node "$dir\test-d.js"
Write-Host ""

Write-Host "===== 结论分析 =====" -ForegroundColor Cyan
Write-Host "  测试 A 失败 => 另一进程持有文件锁"
Write-Host "  测试 B step 2 失败 => ftruncate 被拦截 (Defender)"
Write-Host "  测试 B step 3 失败 => writeFile 被拦截 (Defender)"
Write-Host "  测试 C 成功 B 失败 => 锁在 ftruncate 不在 write"
Write-Host "  测试 D 失败 => 整个目录被锁定"
Write-Host ""
Read-Host "把上面的 OK/FAIL 复制后按 Enter 关闭"
