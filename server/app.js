/**
 * PalServerManager - Express Web 服务模块
 *
 * 提供 buildApp({port, rootDir, runtimeDir}) 用于：
 *   - main.js（Electron 主进程）调用：把 Web 服务挂在主进程内，免去子进程和 asarUnpack 麻烦
 *   - pnpm web（独立 Node 模式）：自启 server.listen
 *
 * 配置由调用方显式传入。
 */

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs-extra');
const bodyParser = require('body-parser');
const multer = require('multer');

const socketHandler = require('./socketEvent');
const processCtrl = require('./processCtrl');
const configParser = require('./configParser');
const rconCtrl = require('./rconCtrl');
const fileTool = require('./fileTool');
const scheduleCtrl = require('./scheduleCtrl');
const { buildApiRouter, buildPalworldApiRouter } = require('./apiRouter');

/**
 * 构造 Express 应用与 HTTP Server。
 *
 * @param {Object} opts
 * @param {number} opts.port - 监听端口
 * @param {string} opts.rootDir - 资源根目录（含 public/）
 * @param {string} opts.runtimeDir - 运行时目录（logs/ runtime/ backups/ mods/）
 * @returns {{app, httpServer, io, rootDir, runtimeDir, port, isElectron}}
 */
function buildApp(opts = {}) {
  const port = parseInt(opts.port || process.env.PAL_WEB_PORT || '3000', 10);
  const rootDir = opts.rootDir || path.resolve(__dirname, '..');
  const runtimeDir = opts.runtimeDir || rootDir;
  const isElectron = !!opts.isElectron;

  // 确保运行时目录存在
  fs.ensureDirSync(path.join(runtimeDir, 'logs'));
  fs.ensureDirSync(path.join(runtimeDir, 'backups'));
  fs.ensureDirSync(path.join(runtimeDir, 'mods'));
  fs.ensureDirSync(path.join(runtimeDir, 'runtime', 'uploads'));

  const app = express();
  const httpServer = http.createServer(app);

  // Socket.io 初始化
  const io = socketHandler.init(httpServer);

  // 中间件
  app.use(bodyParser.json({ limit: '20mb' }));
  app.use(bodyParser.urlencoded({ extended: true, limit: '20mb' }));

  // 静态资源
  app.use(express.static(path.join(rootDir, 'public')));

  // 简易访问日志
  app.use((req, res, next) => {
    if (!req.path.startsWith('/socket.io')) {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    }
    next();
  });

  // 文件上传
  const upload = multer({ dest: path.join(runtimeDir, 'runtime', 'uploads') });

  // 初始化各模块
  processCtrl.init({
    io,
    rootDir: runtimeDir,
    configParser,
    rconCtrl,
    onLog: (line) => socketHandler.broadcastLog(line),
  });
  configParser.init({ rootDir: runtimeDir });
  rconCtrl.init({ rootDir: runtimeDir });
  fileTool.init({ rootDir: runtimeDir });
  scheduleCtrl.init({
    io,
    rootDir: runtimeDir,
    processCtrl,
    rconCtrl,
    onLog: (line) => socketHandler.broadcastLog(line),
  });

  // REST API 路由
  app.use('/api', buildApiRouter({ processCtrl, configParser, rconCtrl, fileTool, upload, io, scheduleCtrl }));
  app.use('/v1/api', buildPalworldApiRouter({ processCtrl, configParser, rconCtrl }));

  // 健康检查
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', uptime: process.uptime(), electron: isElectron });
  });

  // 默认首页
  app.get('/', (req, res) => {
    res.sendFile(path.join(rootDir, 'public', 'index.html'));
  });

  // 全局错误处理
  app.use((err, req, res, next) => {
    console.error('[Express-Error]', err);
    res.status(500).json({ success: false, message: err.message || '服务器内部错误' });
  });

  return { app, httpServer, io, rootDir, runtimeDir, port, isElectron };
}

/**
 * 独立 Node 模式（pnpm web）：直接 buildApp + listen
 */
function startStandalone() {
  const isElectron = process.env.PAL_ELECTRON_MODE === '1';
  const rootDir = path.resolve(__dirname, '..');
  const runtimeDir = rootDir;
  const { httpServer, io, port } = buildApp({
    port: parseInt(process.env.PAL_WEB_PORT || '3000', 10),
    rootDir,
    runtimeDir,
    isElectron,
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`
╔════════════════════════════════════════════════════════╗
║   PalServerManager - 幻兽帕鲁服务器管理面板             ║
║   Web 面板已启动: http://localhost:${port}                ║
║   运行模式: ${isElectron ? 'Electron 桌面客户端' : '独立 Web 服务'}                ║
╚════════════════════════════════════════════════════════╝`);

    // 启动时主动推送一次配置 + 状态
    setTimeout(async () => {
      try {
        const status = processCtrl.getStatus();
        io.emit('server:status', status);
        const cfg = await configParser.readConfig().catch(() => ({}));
        io.emit('config:loaded', cfg);
      } catch (e) {
        console.error('[Init] 初始化推送失败:', e.message);
      }
    }, 500);
  });

  // 优雅退出
  function gracefulShutdown() {
    console.log('[Server] 收到退出信号，正在关闭...');
    processCtrl.stop().catch(() => {});
    httpServer.close(() => {
      console.log('[Server] HTTP 服务已关闭');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  }
  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

module.exports = { buildApp, startStandalone };

// 如果是直接 node 启动（pnpm web），进入独立模式
if (require.main === module) {
  startStandalone();
}
