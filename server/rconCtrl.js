/**
 * RCON 通信模块
 * 封装 rcon-client，提供常用指令快捷方法。
 * 注意：rcon-client 库在连接断开时会自动尝试重连。
 */

const path = require('path');
const fs = require('fs-extra');
const { Rcon } = require('rcon-client');

let _rootDir = null;
let rcon = null;
let connecting = null;
let rconConfig = {
  host: '127.0.0.1',
  port: 25575,
  password: '',
  enabled: true,
};

const RUNTIME_FILE = () => path.join(_rootDir, 'runtime', 'rcon.json');

function init(opts = {}) {
  _rootDir = opts.rootDir;
  loadConfig();
}

function loadConfig() {
  try {
    if (fs.existsSync(RUNTIME_FILE())) {
      const data = fs.readJsonSync(RUNTIME_FILE());
      rconConfig = Object.assign({}, rconConfig, data);
    }
  } catch (_) {}
}

async function saveConfig(patch = {}) {
  rconConfig = Object.assign({}, rconConfig, patch);
  fs.ensureDirSync(path.dirname(RUNTIME_FILE()));
  await fs.writeJson(RUNTIME_FILE(), rconConfig, { spaces: 2 });
  return rconConfig;
}

function getConfig() {
  return Object.assign({}, rconConfig);
}

async function connect(cfg = null) {
  if (cfg) await saveConfig(cfg);
  if (rcon) return rcon;
  if (connecting) return connecting;
  if (!rconConfig.password) throw new Error('未配置 RCON 密码（请在 PalWorldSettings.ini 中设置 AdminPassword）');
  connecting = (async () => {
    const client = new Rcon({
      host: rconConfig.host,
      port: rconConfig.port,
      password: rconConfig.password,
      timeout: 5000,
    });
    client.on('end', () => { rcon = null; connecting = null; });
    client.on('error', (e) => { console.error('[RCON] 错误:', e.message); });
    try {
      await client.connect();
    } catch (e) {
      connecting = null;
      throw new Error(formatRconError(e, rconConfig));
    }
    rcon = client;
    connecting = null;
    return rcon;
  })();
  return connecting;
}

function formatRconError(e, cfg) {
  const msg = (e && e.message) || String(e);
  if (e && e.code === 'ECONNREFUSED') {
    return `无法连接 RCON ${cfg.host}:${cfg.port}（连接被拒绝）。请确认：\n` +
           `  1. PalServer 正在运行（RCON 端口在游戏启动后才会绑定）\n` +
           `  2. 端口 ${cfg.port} 与 PalWorldSettings.ini 中的 RCONPort 一致\n` +
           `  3. Windows 防火墙已放行该端口`;
  }
  if (e && (e.code === 'ETIMEDOUT' || /timeout/i.test(msg))) {
    return `连接 RCON ${cfg.host}:${cfg.port} 超时。可能是 PalServer 还未完全启动，或被防火墙拦截。`;
  }
  if (e && /password|auth/i.test(msg)) {
    return `RCON 认证失败。请确认面板里的密码与 PalWorldSettings.ini 中的 AdminPassword 一致。`;
  }
  if (e && e.code === 'ENOENT') {
    return `RCON 主机不可达 (${cfg.host})。请检查 host 配置。`;
  }
  return `RCON 连接失败: ${msg}`;
}

async function disconnect() {
  if (rcon) {
    try { await rcon.end(); } catch (_) {}
    rcon = null;
  }
}

/**
 * 发送 RCON 命令
 *  - PalServer 的 RCON 实现接收命令但**不发回任何响应包**，rcon-client 默认 5s 超时报错。
 *  - 因此这里采用：写包到 socket + 极短超时（默认 200ms）读响应；读不到就当作"已发送"成功返回 null。
 *  - options:
 *      awaitResponse: true   强制等响应（用更长超时，默认 3000ms）
 *      awaitResponse: false  立即返回（不等响应）
 *      timeout: ms           自定义超时
 */
async function send(cmd, options = {}) {
  if (!rconConfig.enabled) throw new Error('RCON 已被禁用');
  if (!rcon) await connect();
  if (!rcon) throw new Error('RCON 未连接');

  // 访问 rcon-client 内部 socket 句柄
  const sock = rcon.socket;
  if (!sock || sock.destroyed) throw new Error('RCON 连接已断开');

  // 复用 rcon-client 的包编码：id/Command 类型
  const { PacketType, encodePacket } = require('rcon-client/lib/packet');
  const id = rcon.requestId++;
  const payload = Buffer.from(cmd, 'utf-8');
  const packet = encodePacket({ id, type: PacketType.Command, payload });

  // 短窗口收集响应（PalServer 通常不回，但万一回了就能拿到）
  const timeout = options.timeout != null
    ? options.timeout
    : (options.awaitResponse === true ? 3000 : 200);
  const wantResponse = options.awaitResponse === true;

  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      // Source RCON 响应包格式：4B length | 4B id | payload | 0x00
      while (buf.length >= 4) {
        const len = buf.readInt32LE(0);
        if (buf.length < 4 + len) break;
        const body = buf.slice(4, 4 + len);
        buf = buf.slice(4 + len);
        // 解析响应 id（little-endian int32）
        if (body.length >= 4) {
          const respId = body.readInt32LE(0);
          if (respId === id) {
            cleanup();
            resolve(body.slice(4, body.length - 1).toString('utf-8'));
            return;
          }
        }
      }
    };
    const onError = (e) => {
      cleanup();
      reject(new Error(`RCON 发送失败: ${e.message}`));
    };
    const onTimer = () => {
      cleanup();
      // PalServer 不回响应 = 命令已执行
      resolve(null);
    };
    function cleanup() {
      try { sock.off('data', onData); } catch (_) {}
      try { sock.off('error', onError); } catch (_) {}
      clearTimeout(timer);
    }
    const timer = setTimeout(onTimer, timeout);
    sock.on('data', onData);
    sock.once('error', onError);
    sock.write(packet, (err) => {
      if (err) {
        cleanup();
        reject(new Error(`RCON 写入失败: ${err.message}`));
      } else if (!wantResponse) {
        // 立即返回（不等响应）
        // 给个极小延迟让数据先 flush，再 cleanup
        setImmediate(() => {
          cleanup();
          resolve(null);
        });
      }
    });
  });
}

// ---------------- 常用指令快捷封装 ----------------
const BROADCAST_PREFIX = '小明：';
async function announce(message) {
  const text = String(message || '').trim();
  const finalText = text.startsWith(BROADCAST_PREFIX) ? text : BROADCAST_PREFIX + text;
  return send(`Broadcast ${finalText}`);
}
async function save() {
  return send('Save');
}
async function shutdown(seconds = 30, message = '服务器即将关闭') {
  return send(`Shutdown ${seconds} ${message}`);
}
async function stop() {
  return send('DoExit');
}
async function kick(playerIdOrName, message = '你已被踢出服务器') {
  return send(`KickPlayer ${playerIdOrName} ${message}`);
}
async function ban(playerIdOrName, message = '你已被封禁') {
  return send(`BanPlayer ${playerIdOrName} ${message}`);
}
async function unban(playerIdOrName) {
  return send(`UnbanPlayer ${playerIdOrName}`);
}
async function teleportPlayer(playerId, x, y, z) {
  return send(`TeleportPlayerToPlayer ${playerId} ${playerId}`);
}
async function teleportToCoords(playerId, x, y, z) {
  return send(`TeleportPlayer ${playerId} ${x} ${y} ${z}`);
}
async function giveItem(playerId, itemId, amount) {
  return send(`GiveItem ${playerId} ${itemId} ${amount}`);
}
async function listPlayers() {
  return send('ShowPlayers');
}
async function getInfo() {
  return send('Info');
}

module.exports = {
  init,
  connect,
  disconnect,
  send,
  getConfig,
  saveConfig,
  // 快捷
  announce, save, shutdown, stop, kick, ban, unban,
  teleportPlayer, teleportToCoords, giveItem,
  listPlayers, getInfo,
  isConnected: () => !!rcon,
};
