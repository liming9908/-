// 测试 C: append 模式（绕过 truncate）
const fsp = require('fs').promises;
const path = 'D:/SteamLibrary/steamapps/common/PalServer/Pal/Saved/Config/WindowsServer/PalWorldSettings.ini';

(async () => {
  console.log('=== Test C: appendFile (no truncate) ===');
  try {
    await fsp.appendFile(path, '\n; test append\n', 'utf8');
    console.log('  [OK] append 成功');
    // 立即清理
    let content = await fsp.readFile(path, 'utf8');
    content = content.replace('\n; test append\n', '');
    await fsp.writeFile(path, content, 'utf8');
    console.log('  [OK] 已清理');
  } catch (e) {
    console.log('  [FAIL]', e.code, e.message);
    process.exit(1);
  }
})();
