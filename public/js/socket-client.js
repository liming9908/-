/**
 * 前端 Socket.io 客户端封装
 * 暴露：SocketClient.onLog / onStatus / onConfig / connect / disconnect
 */
(function (global) {
  const SocketClient = {
    socket: null,
    handlers: { log: [], status: [], config: [], connect: [], disconnect: [] },

    init() {
      if (typeof io === 'undefined') {
        console.warn('[Socket] socket.io 客户端未加载');
        return;
      }
      this.socket = io({ transports: ['websocket', 'polling'] });

      this.socket.on('connect', () => {
        console.log('[Socket] 已连接');
        this.handlers.connect.forEach((fn) => fn());
      });

      this.socket.on('disconnect', () => {
        console.log('[Socket] 断开连接');
        this.handlers.disconnect.forEach((fn) => fn());
      });

      this.socket.on('log:line', (entry) => {
        this.handlers.log.forEach((fn) => fn(entry));
      });

      this.socket.on('logs:history', (list) => {
        (list || []).forEach((entry) => {
          this.handlers.log.forEach((fn) => fn(entry, true));
        });
      });

      this.socket.on('server:status', (status) => {
        this.handlers.status.forEach((fn) => fn(status));
      });

      this.socket.on('config:loaded', (cfg) => {
        this.handlers.config.forEach((fn) => fn(cfg));
      });
    },

    on(event, fn) {
      if (!this.handlers[event]) this.handlers[event] = [];
      this.handlers[event].push(fn);
    },
  };

  global.SocketClient = SocketClient;
})(window);
