// 测试 A: fsp.open(r+) 独占读模式
const fsp = require('fs').promises;
const path = 'D:/SteamLibrary/steamapps/common/PalServer/Pal/Saved/Config/WindowsServer/PalWorldSettings.ini';

(async () => {
  console.log('=== Test A: fsp.open(r+) ===');
  let h = null;
  try {
    h = await fsp.open(path, 'r+');
    console.log('  [OK] 打开成功');
    await h.close();
    h = null;
  } catch (e) {
    console.log('  [FAIL]', e.code, e.message);
    if (h) try { await h.close(); } catch {}
    process.exit(1);
  }
})();
