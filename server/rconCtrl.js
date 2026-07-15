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
  if (!rconConfig.password) throw new Error('未配置 RCON 密码');
  connecting = (async () => {
    const client = new Rcon({
      host: rconConfig.host,
      port: rconConfig.port,
      password: rconConfig.password,
      timeout: 5000,
    });
    client.on('end', () => { rcon = null; connecting = null; });
    client.on('error', (e) => { console.error('[RCON] 错误:', e.message); });
    await client.connect();
    rcon = client;
    connecting = null;
    return rcon;
  })();
  return connecting;
}

async function disconnect() {
  if (rcon) {
    try { await rcon.end(); } catch (_) {}
    rcon = null;
  }
}

async function send(cmd, options = {}) {
  if (!rconConfig.enabled) throw new Error('RCON 已被禁用');
  if (!rcon) await connect();
  if (!rcon) throw new Error('RCON 未连接');
  const res = await rcon.send(cmd);
  return res;
}

// ---------------- 常用指令快捷封装 ----------------
async function announce(message) {
  return send(`Broadcast ${message}`);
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
