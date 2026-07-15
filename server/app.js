/**
 * PalServerManager - Express Web 服务入口（可独立运行）
 * 提供：
 *   - 静态面板托管（public/）
 *   - RESTful 管理接口
 *   - Socket.io 实时日志/状态推送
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

const PORT = parseInt(process.env.PAL_WEB_PORT || '3000', 10);
const IS_ELECTRON = process.env.PAL_ELECTRON_MODE === '1';
const ROOT_DIR = path.resolve(__dirname, '..');

// 确保运行时目录存在
fs.ensureDirSync(path.join(ROOT_DIR, 'logs'));
fs.ensureDirSync(path.join(ROOT_DIR, 'backups'));
fs.ensureDirSync(path.join(ROOT_DIR, 'mods'));
fs.ensureDirSync(path.join(ROOT_DIR, 'runtime'));

const app = express();
const server = http.createServer(app);

// Socket.io 初始化
const io = socketHandler.init(server);

// 中间件
app.use(bodyParser.json({ limit: '20mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '20mb' }));

// 静态资源
app.use(express.static(path.join(ROOT_DIR, 'public')));

// 简易访问日志
app.use((req, res, next) => {
  const ts = new Date().toISOString();
  if (!req.path.startsWith('/socket.io')) {
    console.log(`[${ts}] ${req.method} ${req.path}`);
  }
  next();
});

// 文件上传
const upload = multer({ dest: path.join(ROOT_DIR, 'runtime', 'uploads') });

// 初始化各模块的 io 引用
processCtrl.init({
  io,
  rootDir: ROOT_DIR,
  configParser,
  rconCtrl,
  onLog: (line) => socketHandler.broadcastLog(line),
});
configParser.init({ rootDir: ROOT_DIR });
rconCtrl.init({ rootDir: ROOT_DIR });
fileTool.init({ rootDir: ROOT_DIR });
scheduleCtrl.init({
  io,
  rootDir: ROOT_DIR,
  processCtrl,
  rconCtrl,
  onLog: (line) => socketHandler.broadcastLog(line),
});

// REST API 路由
app.use('/api', buildApiRouter({ processCtrl, configParser, rconCtrl, fileTool, upload, io, scheduleCtrl }));

// Palworld 官方 REST API 兼容（v1/api）
app.use('/v1/api', buildPalworldApiRouter({ processCtrl, configParser, rconCtrl }));

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), electron: IS_ELECTRON });
});

// 默认首页
app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
});

// 全局错误处理
app.use((err, req, res, next) => {
  console.error('[Express-Error]', err);
  res.status(500).json({ success: false, message: err.message || '服务器内部错误' });
});

// 启动
server.listen(PORT, '0.0.0.0', () => {
  const banner = `
╔════════════════════════════════════════════════════════╗
║   PalServerManager - 幻兽帕鲁服务器管理面板             ║
║   Web 面板已启动: http://localhost:${PORT}                ║
║   运行模式: ${IS_ELECTRON ? 'Electron 桌面客户端' : '独立 Web 服务'}                ║
╚════════════════════════════════════════════════════════╝`;
  console.log(banner);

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
  server.close(() => {
    console.log('[Server] HTTP 服务已关闭');
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);

module.exports = app;
