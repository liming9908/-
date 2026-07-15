// PalServerManager 独立写入测试 — 绕过 web 服务
// 用管理员 PowerShell 运行：node test-write.js
const fs = require('fs').promises;
const fss = require('fs');
const path = require('path');

const target = 'D:/SteamLibrary/steamapps/common/PalServer/Pal/Saved/Config/WindowsServer/PalWorldSettings.ini';

(async () => {
  console.log('===== PalServerManager 文件写入测试 =====\n');
  console.log('[环境]');
  console.log('  进程用户     :', process.env.USERNAME);
  console.log('  管理员权限   :', (() => {
    try { return require('child_process').execSync('net session', { stdio: 'ignore' }) ? '是' : '否'; }
    catch { return '否'; }
  })());
  console.log('  Node 版本    :', process.version);
  console.log('  工作目录     :', process.cwd());
  console.log('  目标文件     :', target);
  console.log('');

  // 检查文件存在
  const exists = fss.existsSync(target);
  console.log('[1] 文件存在:', exists);
  if (!exists) { console.log('无法继续，文件不存在'); return; }
  console.log('    大小:', fss.statSync(target).size, 'bytes');
  console.log('    权限:', (() => { try { return '0o' + (fss.statSync(target).mode & 0o777).toString(8); } catch { return 'N/A'; } })());
  console.log('');

  // 查 reparse point（OneDrive 同步标志）
  console.log('[2] 查 reparse point（OneDrive 标志）:');
  try {
    const { execSync } = require('child_process');
    const out = execSync(`fsutil reparsepoint query "${target}"`, { encoding: 'utf8' });
    if (out.includes('Reparse Tag Value')) {
      console.log('    !! 文件是 reparse point，可能被 OneDrive 同步');
      console.log('    ', out.split('\n').slice(0, 3).join(' / '));
    } else {
      console.log('    OK 普通文件');
    }
  } catch (e) {
    console.log('    OK（无 reparse point）');
  }
  console.log('');

  // 测试 1: 只读检测 (r+)
  console.log('[3] 测试 A: fsp.open(r+) 读模式独占打开...');
  let h = null;
  try {
    h = await fs.open(target, 'r+');
    console.log('    OK 打开成功');
    await h.close();
    h = null;
  } catch (e) {
    console.log('    FAIL:', e.code, e.message);
    if (h) { try { await h.close(); } catch {} }
  }
  console.log('');

  // 测试 2: 完整写入流程
  console.log('[4] 测试 B: 完整写入（open -> truncate -> write -> close）...');
  h = null;
  try {
    h = await fs.open(target, 'r+');
    console.log('    step 1: open(r+) OK');
    await h.truncate(0);
    console.log('    step 2: truncate(0) OK');
    await h.writeFile('; test from admin context\n', 'utf8');
    console.log('    step 3: writeFile OK');
    await h.sync();
    console.log('    step 4: sync OK');
    await h.close();
    h = null;
    console.log('    ✅ 完整流程 OK');
    // 恢复
    await fs.writeFile(target, '[placeholder - manual restore needed]\n', 'utf8');
    console.log('    (已写入占位符，你需要手动恢复 ini)');
  } catch (e) {
    console.log('    ❌ FAIL at:', e.code, e.message);
    if (h) { try { await h.close(); } catch {} }
  }
  console.log('');

  // 测试 3: 用 append 模式追加（避免 truncate）
  console.log('[5] 测试 C: append 模式追加（绕过 truncate）...');
  try {
    await fs.appendFile(target, '\n; append test\n', 'utf8');
    console.log('    ✅ append OK');
    // 清理
    const content = await fs.readFile(target, 'utf8');
    const cleaned = content.replace('\n; append test\n', '');
    await fs.writeFile(target, cleaned, 'utf8');
    console.log('    (已清理)');
  } catch (e) {
    console.log('    ❌ FAIL:', e.code, e.message);
  }
  console.log('');

  // 测试 4: 用 wx 模式另存为 .test 文件
  console.log('[6] 测试 D: 在同目录创建 .test 新文件...');
  const testFile = target + '.test';
  try {
    await fs.writeFile(testFile, '; test new file\n', 'utf8');
    console.log('    ✅ 创建 .test OK');
    await fs.unlink(testFile);
    console.log('    (已删除)');
  } catch (e) {
    console.log('    ❌ FAIL:', e.code, e.message);
  }
  console.log('');

  console.log('===== 结论 =====');
  console.log('看哪一步失败，决定真凶:');
  console.log('  - 测试 A 失败: 另一进程持有文件锁（PalServer/Steam/反病毒）');
  console.log('  - 测试 B step 2 失败: ftruncate 被拦截（Defender 实时保护）');
  console.log('  - 测试 B step 3 失败: 写入被拦截（Defender 实时保护）');
  console.log('  - 测试 C 成功但 B 失败: 锁定在 ftruncate 而非 write');
  console.log('  - 测试 D 失败: 整个目录被锁定');
})();
