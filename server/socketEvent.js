/**
 * Socket.io 事件分发模块
 * 提供日志广播、状态变更、配置推送
 */

const { Server } = require('socket.io');

let io = null;
const MAX_BUFFER = 500; // 最大环形日志缓冲
const logBuffer = [];

function init(httpServer, opts = {}) {
  io = new Server(httpServer, {
    cors: { origin: '*' },
    maxHttpBufferSize: 10 * 1024 * 1024,
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] 客户端连接: ${socket.id}`);
    // 新连接补发缓冲日志
    socket.emit('logs:history', logBuffer.slice(-200));
    socket.on('disconnect', () => {
      console.log(`[Socket] 客户端断开: ${socket.id}`);
    });
  });

  return io;
}

function broadcastLog(line) {
  if (!line) return;
  const entry = { ts: Date.now(), line };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_BUFFER) logBuffer.shift();
  if (io) io.emit('log:line', entry);
}

function getIO() {
  return io;
}

module.exports = {
  init,
  broadcastLog,
  getIO,
};
