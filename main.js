/**
 * PalServerManager - Electron 主进程入口
 * 职责：
 *   1. 启动内置 Express Web 服务（子进程）
 *   2. 创建 BrowserWindow 加载本地 Web 面板
 *   3. 监听程序退出事件，同步终止 Web 服务与 PalServer 进程
 */

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs-extra');
const os = require('os');

let webServerProcess = null;
let mainWindow = null;

// 默认 Web 服务端口
const WEB_PORT = process.env.PAL_WEB_PORT || 3000;
// Web 服务子进程日志输出
let webLogStream = null;

/**
 * 启动内置 Express Web 服务子进程
 */
function startWebServer() {
  if (webServerProcess) {
    console.log('[Main] Web 服务子进程已存在，跳过启动');
    return;
  }

  const logDir = path.join(__dirname, 'logs');
  fs.ensureDirSync(logDir);
  const logFile = path.join(logDir, `web-server-${new Date().toISOString().slice(0, 10)}.log`);
  webLogStream = fs.createWriteStream(logFile, { flags: 'a' });

  const appScript = path.join(__dirname, 'server', 'app.js');
  const env = Object.assign({}, process.env, {
    PAL_WEB_PORT: String(WEB_PORT),
    PAL_ELECTRON_MODE: '1',
  });

  console.log(`[Main] 启动 Web 服务: node ${appScript} 端口=${WEB_PORT}`);

  webServerProcess = spawn(process.execPath, [appScript], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  webServerProcess.stdout.on('data', (data) => {
    const text = data.toString();
    process.stdout.write(`[Web] ${text}`);
    if (webLogStream) webLogStream.write(text);
  });

  webServerProcess.stderr.on('data', (data) => {
    const text = data.toString();
    process.stderr.write(`[Web-ERR] ${text}`);
    if (webLogStream) webLogStream.write(`[ERR] ${text}`);
  });

  webServerProcess.on('exit', (code, signal) => {
    console.log(`[Main] Web 服务子进程退出 code=${code} signal=${signal}`);
    webServerProcess = null;
  });

  webServerProcess.on('error', (err) => {
    console.error('[Main] Web 服务子进程错误:', err);
  });
}

/**
 * 关闭 Web 服务子进程
 */
function stopWebServer() {
  return new Promise((resolve) => {
    if (!webServerProcess) {
      resolve();
      return;
    }
    const proc = webServerProcess;
    const timeout = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch (_) {}
      resolve();
    }, 3000);

    proc.once('exit', () => {
      clearTimeout(timeout);
      webServerProcess = null;
      resolve();
    });

    try {
      // Windows 下使用 taskkill 强制结束 Node 子进程
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t']);
      } else {
        proc.kill('SIGTERM');
      }
    } catch (e) {
      console.error('[Main] 终止 Web 服务失败:', e);
      clearTimeout(timeout);
      resolve();
    }
  });
}

/**
 * 创建主窗口
 */
function createMainWindow() {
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

  const url = `http://127.0.0.1:${WEB_PORT}`;
  console.log(`[Main] 加载面板: ${url}`);

  // 等待 Web 服务就绪后再加载页面（最多重试 20 次）
  let retry = 0;
  const tryLoad = () => {
    mainWindow.loadURL(url).then(() => {
      mainWindow.show();
    }).catch((err) => {
      console.warn(`[Main] 加载失败(${retry}):`, err.message);
      if (retry++ < 30) {
        setTimeout(tryLoad, 1000);
      } else {
        dialog.showErrorBox('启动失败', `无法连接到 Web 服务: ${url}\n请检查 3000 端口是否被占用。`);
      }
    });
  };
  tryLoad();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // 阻止外链跳转
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// IPC 简单桥接
ipcMain.handle('app:get-version', () => app.getVersion());
ipcMain.handle('app:get-platform', () => process.platform);
ipcMain.handle('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});
ipcMain.handle('window:close', () => {
  if (mainWindow) mainWindow.close();
});

// 单实例锁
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
    startWebServer();
    // 给 Web 服务一点启动时间，再开窗口
    setTimeout(createMainWindow, 800);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async (event) => {
  if (webServerProcess) {
    event.preventDefault();
    await stopWebServer();
    if (webLogStream) {
      try { webLogStream.end(); } catch (_) {}
    }
    app.quit();
  }
});

app.on('will-quit', () => {
  // 兜底终止 PalServer 进程
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/im', 'PalServer.exe', '/f', '/t'], { windowsHide: true });
    }
  } catch (_) {}
});
