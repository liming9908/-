// 测试 B: 完整写入流程 open + truncate + write + close
const fsp = require('fs').promises;
const path = 'D:/SteamLibrary/steamapps/common/PalServer/Pal/Saved/Config/WindowsServer/PalWorldSettings.ini';

(async () => {
  console.log('=== Test B: open + truncate + write + close ===');
  let h = null;
  try {
    h = await fsp.open(path, 'r+');
    console.log('  step 1 open(r+):  OK');
    await h.truncate(0);
    console.log('  step 2 truncate(0): OK');
    await h.writeFile('; test from test-b.js\n', 'utf8');
    console.log('  step 3 writeFile:  OK');
    await h.sync();
    console.log('  step 4 sync:       OK');
    await h.close();
    h = null;
    console.log('  [FULL OK]');
  } catch (e) {
    console.log('  [FAIL]', e.code, e.message);
    if (h) try { await h.close(); } catch {}
    process.exit(1);
  }
})();
