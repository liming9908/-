# PalServerManager 文件写入测试（PowerShell 版）
# 用法：在管理员 PowerShell 中跑：  powershell -ExecutionPolicy Bypass -File "test-write.ps1"

$ErrorActionPreference = "Continue"
$target = "D:\SteamLibrary\steamapps\common\PalServer\Pal\Saved\Config\WindowsServer\PalWorldSettings.ini"

Write-Host "===== PalServerManager 文件写入测试 =====" -ForegroundColor Cyan
Write-Host ""

# 1. 节点位置
Write-Host "[环境信息]" -ForegroundColor Yellow
Write-Host "  当前用户  : $env:USERNAME"
Write-Host "  管理员权限: $(([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))"
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if ($node) { Write-Host "  node 位置 : $node" } else { Write-Host "  node 位置 : (未在 PATH 中)" -ForegroundColor Red }
Write-Host ""

# 2. 文件存在
Write-Host "[1] 文件状态" -ForegroundColor Yellow
if (Test-Path $target) {
    $f = Get-Item $target
    Write-Host "    存在   : 是" -ForegroundColor Green
    Write-Host "    大小   : $($f.Length) bytes"
    Write-Host "    属性   : $($f.Attributes)"
    Write-Host "    权限   : $((Get-Acl $target).Access | Where-Object { $_.IdentityReference -match $env:USERNAME } | Select-Object -First 1 -ExpandProperty FileSystemRights)"
} else {
    Write-Host "    存在   : 否 - 测试中止" -ForegroundColor Red
    Read-Host "按 Enter 退出"
    exit
}
Write-Host ""

# 3. reparse point（OneDrive 标志）
Write-Host "[2] Reparse Point (OneDrive 同步检测)" -ForegroundColor Yellow
try {
    $r = fsutil reparsepoint query $target 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "    OK - 普通文件，无 reparse point" -ForegroundColor Green
    } else {
        Write-Host "    !! 文件是 reparse point" -ForegroundColor Red
        Write-Host "    $r" | Select-Object -First 3
    }
} catch { Write-Host "    OK（无 reparse point）" -ForegroundColor Green }
Write-Host ""

# 4. 测试 A：fsp.open(r+)
Write-Host "[3] 测试 A - 读模式独占打开" -ForegroundColor Yellow
& node -e "const f=require('fs').promises;(async()=>{let h;try{h=await f.open('$($target -replace '\\','/')','r+');console.log('    OK 打开成功');await h.close()}catch(e){console.log('    FAIL',e.code,e.message);if(h)try{await h.close()}catch{}}})()"
Write-Host ""

# 5. 测试 B：完整流程
Write-Host "[4] 测试 B - 完整 open + truncate + write" -ForegroundColor Yellow
& node -e "const f=require('fs').promises;(async()=>{let h;try{h=await f.open('$($target -replace '\\','/')','r+');console.log('    step 1 open OK');await h.truncate(0);console.log('    step 2 truncate OK');await h.writeFile('; test`r`n','utf8');console.log('    step 3 write OK');await h.close();console.log('    FULL OK')}catch(e){console.log('    FAIL at:',e.code,e.message);if(h)try{await h.close()}catch{}}})()"
Write-Host ""

# 6. 测试 C：append
Write-Host "[5] 测试 C - append 模式（绕过 truncate）" -ForegroundColor Yellow
& node -e "const f=require('fs').promises;(async()=>{try{await f.appendFile('$($target -replace '\\','/')','`r`n; test append`r`n','utf8');console.log('    OK append 成功')}catch(e){console.log('    FAIL',e.code,e.message)}})()"
Write-Host ""

# 7. 测试 D：创建 .test 新文件
Write-Host "[6] 测试 D - 同目录创建 .test 新文件" -ForegroundColor Yellow
$testFile = "$target.test"
try {
    "; test new file" | Out-File $testFile -Encoding utf8 -ErrorAction Stop
    Write-Host "    OK 新文件创建成功" -ForegroundColor Green
    Remove-Item $testFile -Force -ErrorAction SilentlyContinue
} catch {
    Write-Host "    FAIL: $_" -ForegroundColor Red
}
Write-Host ""

# 8. 清理
Write-Host "[7] 清理测试内容（删除刚才追加的行）" -ForegroundColor Yellow
try {
    $c = Get-Content $target -Raw -ErrorAction Stop
    $c2 = $c -replace "`r?`n; test( append)?`r?`n", ""
    $c2 = $c2 -replace "^; test`r?`n", ""
    if ($c -ne $c2) {
        Set-Content -Path $target -Value $c2 -Encoding utf8 -NoNewline
        Write-Host "    OK 已清理" -ForegroundColor Green
    } else {
        Write-Host "    (无需清理)"
    }
} catch {
    Write-Host "    FAIL: $_" -ForegroundColor Red
}
Write-Host ""

Write-Host "===== 诊断结束 =====" -ForegroundColor Cyan
Write-Host ""
Write-Host "结论分析:" -ForegroundColor Yellow
Write-Host "  测试 A 失败 → 另一进程持有文件锁（PalServer/Steam/反病毒）"
Write-Host "  测试 B step 2 失败 → ftruncate 被拦截（Defender 实时保护）"
Write-Host "  测试 B step 3 失败 → writeFile 被拦截"
Write-Host "  测试 C 成功但 B 失败 → 锁在 ftruncate 不在 write"
Write-Host "  测试 D 失败 → 整个目录被锁定"
Write-Host ""
Read-Host "复制上面的输出后按 Enter 关闭"
