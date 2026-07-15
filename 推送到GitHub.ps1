# PalServerManager 推送到 GitHub 一键脚本
# 用法：右键此文件 -> "使用 PowerShell 运行"（不需要管理员）
# 运行前会提示你输入 GitHub 用户名、邮箱、仓库 URL

$ErrorActionPreference = "Stop"
$repoDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host ""
Write-Host "===== PalServerManager 推送到 GitHub =====" -ForegroundColor Cyan
Write-Host ""
Write-Host "在 GitHub 上创建空仓库的步骤：" -ForegroundColor Yellow
Write-Host "  1. 打开 https://github.com/new"
Write-Host "  2. Repository name: PalServerManager"
Write-Host "  3. 选 Public 或 Private"
Write-Host "  4. 千万不要勾选 Add a README / .gitignore / license"
Write-Host "  5. 点 Create repository"
Write-Host "  6. 复制 HTTPS URL（形如 https://github.com/xxx/PalServerManager.git）"
Write-Host ""

$gitName = Read-Host "请输入你的 GitHub 用户名"
$gitEmail = Read-Host "请输入你的 GitHub 注册邮箱"
$repoUrl = Read-Host "请输入仓库 URL（例如 https://github.com/xxx/PalServerManager.git）"

if (-not $gitName -or -not $gitEmail -or -not $repoUrl) {
    Write-Host "错误: 信息不完整" -ForegroundColor Red
    Read-Host "按 Enter 退出"
    exit 1
}

Set-Location $repoDir
Write-Host ""
Write-Host "[1/6] git init..." -ForegroundColor Yellow
if (Test-Path .git) {
    Write-Host "  已经是 git 仓库，跳过"
} else {
    git init | Out-Null
    Write-Host "  OK"
}

Write-Host "[2/6] 设置 local user.name / user.email..." -ForegroundColor Yellow
git config --local user.name "$gitName"
git config --local user.email "$gitEmail"
Write-Host "  OK -> $gitName <$gitEmail>"

Write-Host "[3/6] 添加文件到暂存区..." -ForegroundColor Yellow
git add .
$staged = (git diff --cached --name-only | Measure-Object).Count
Write-Host "  OK -> $staged 个文件已暂存"

Write-Host "[4/6] 创建初始提交..." -ForegroundColor Yellow
git commit -m "feat: initial commit - PalServerManager v1.0

- Electron desktop + standalone web dual-mode
- Process control, real-time logs via Socket.IO
- RCON client, INI config parser
- Save backup / restore
- MOD upload, enable, disable, remove
- pnpm package manager with deprecated-subdep whitelist" 2>&1 | Out-String | Write-Host

Write-Host "[5/6] 设置 main 分支 + 远程仓库..." -ForegroundColor Yellow
git branch -M main
try {
    git remote remove origin 2>$null
} catch {}
git remote add origin $repoUrl
Write-Host "  OK -> origin = $repoUrl"

Write-Host "[6/6] 推送到 GitHub..." -ForegroundColor Yellow
Write-Host "  第一次推送会要求你登录 GitHub（浏览器弹窗或输入 Personal Access Token）" -ForegroundColor Gray
git push -u origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "===== 推送成功！ =====" -ForegroundColor Green
    $url = $repoUrl -replace '\.git$', ''
    Write-Host "仓库地址: $url" -ForegroundColor Cyan
} else {
    Write-Host ""
    Write-Host "===== 推送失败 =====" -ForegroundColor Red
    Write-Host "常见原因："
    Write-Host "  1. 仓库 URL 不正确"
    Write-Host "  2. 没有推送到自己仓库的权限（确认你是 owner）"
    Write-Host "  3. GitHub 凭据未配置（需要 Personal Access Token）"
    Write-Host ""
    Write-Host "如果是 HTTPS 推送失败，可以改用 SSH：" -ForegroundColor Yellow
    Write-Host "  - GitHub -> Settings -> SSH and GPG keys -> 添加 SSH 公钥"
    Write-Host "  - 然后用 SSH URL 重新运行：git remote set-url origin git@github.com:xxx/PalServerManager.git"
}
Write-Host ""
Read-Host "按 Enter 关闭"
