/**
 * PalServerManager - Electron 主进程入口
 *
 * 设计说明：
 *   - 不再 spawn 子进程跑 server/app.js，而是把 Express/Socket.io 直接挂到
 *     主进程内部的 web server。这样打包后无需 asarUnpack server/public/node_modules，
 *     与 LOL 项目同构（资源走 asar 协议，__dirname 直接可用）。
 *   - 当以 `electron .` 启动时，进入 GUI 模式。
 *   - 当通过 `pnpm web` 启动时（设置 PAL_WEB_STANDALONE=1），只跑 Web 服务不创建窗口。
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs-extra');
const http = require('http');

const PORT = parseInt(process.env.PAL_WEB_PORT || '3000', 10);
const ROOT_DIR = path.resolve(__dirname); // 开发/打包后都指向项目根（打包时 asar 内 __dirname 仍指向 app.asar 内项目根）

// ---- 延迟加载 server 模块 ----
let webServer = null;
let webLogStream = null;

function ensureRuntimeDirs() {
  // logs/runtime/backups/mods 写在 exe 同级目录（用户可访问）；打包后 asar 内只读，所以用 process.execPath 定位。
  const baseDir = app.isPackaged ? path.dirname(process.execPath) : ROOT_DIR;
  ['logs', 'runtime', 'backups', 'mods'].forEach((d) => fs.ensureDirSync(path.join(baseDir, d)));
  const logFile = path.join(baseDir, 'logs', `web-server-${new Date().toISOString().slice(0, 10)}.log`);
  webLogStream = fs.createWriteStream(logFile, { flags: 'a' });
  return baseDir;
}

function startWebServerInline() {
  const baseDir = ensureRuntimeDirs();
  // 设置 server 模块需要的运行时变量
  process.env.PAL_WEB_PORT = String(PORT);
  process.env.PAL_ELECTRON_MODE = '1';
  process.env.PAL_RUNTIME_DIR = baseDir;

  // 显式把 baseDir 注入到 server 模块要用的全局路径解析里
  const { buildApp } = require('./server/app');
  const built = buildApp({
    port: PORT,
    rootDir: ROOT_DIR,
    runtimeDir: baseDir,
    isElectron: true,
  });
  const { httpServer, io } = built;

  // 在主进程内启动监听
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Main] Web 服务已启动: http://localhost:${PORT}`);
    // 主动推送一次配置 + 状态
    setTimeout(async () => {
      try {
        const processCtrl = require('./server/processCtrl');
        const configParser = require('./server/configParser');
        const status = processCtrl.getStatus();
        io.emit('server:status', status);
        const cfg = await configParser.readConfig().catch(() => ({}));
        io.emit('config:loaded', cfg);
      } catch (e) {
        console.error('[Init] 初始化推送失败:', e.message);
      }
    }, 300);
  });

  httpServer.on('error', (err) => {
    console.error('[Main] Web 服务错误:', err);
  });

  webServer = { httpServer, io };
  return httpServer;
}

// ---- 窗口管理 ----
let mainWindow = null;

function createMainWindow() {
  console.log('[Main] 创建主窗口...');
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 720,
    title: 'PalServerManager - 幻兽帕鲁服务器管理面板',
    backgroundColor: '#0f172a',
    frame: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    show: false,
  });

  const url = `http://127.0.0.1:${PORT}`;
  console.log(`[Main] 加载面板: ${url}`);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  let retry = 0;
  const tryLoad = () => {
    mainWindow.loadURL(url).then(() => {
      mainWindow.show();
    }).catch((err) => {
      console.warn(`[Main] 加载失败(${retry}):`, err.message);
      if (retry++ < 30) {
        setTimeout(tryLoad, 1000);
      } else {
        dialog.showErrorBox('启动失败', `无法连接到 Web 服务: ${url}`);
      }
    });
  };
  setTimeout(tryLoad, 500);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// ---- IPC ----
ipcMain.handle('app:get-version', () => app.getVersion());
ipcMain.handle('app:get-platform', () => process.platform);
ipcMain.handle('window:minimize', () => mainWindow && mainWindow.minimize());
ipcMain.handle('window:close', () => mainWindow && mainWindow.close());

// ---- 启动 ----
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    startWebServerInline();
    setTimeout(createMainWindow, 500);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    try {
      if (process.platform === 'win32') {
        require('child_process').spawn('taskkill', ['/im', 'PalServer.exe', '/f', '/t'], { windowsHide: true });
      }
    } catch (_) {}
  });
}
