// 测试 D: 同目录创建新文件
const fsp = require('fs').promises;
const path = 'D:/SteamLibrary/steamapps/common/PalServer/Pal/Saved/Config/WindowsServer/PalWorldSettings.ini';

(async () => {
  console.log('=== Test D: writeFile new .test file ===');
  const testFile = path + '.test';
  try {
    await fsp.writeFile(testFile, '; test new file\n', 'utf8');
    console.log('  [OK] 创建 .test 成功');
    await fsp.unlink(testFile);
    console.log('  [OK] 删除 .test 成功');
  } catch (e) {
    console.log('  [FAIL]', e.code, e.message);
    process.exit(1);
  }
})();
