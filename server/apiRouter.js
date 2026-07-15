/**
 * RESTful API 路由
 *
 * 本面板对外的 API（前端调用）：
 *   GET    /api/status               - 服务器状态
 *   POST   /api/server/start         - 启动
 *   POST   /api/server/stop          - 停止
 *   POST   /api/server/restart       - 重启
 *   GET    /api/config               - 读取配置
 *   POST   /api/config               - 保存配置
 *   GET    /api/saves                - 存档列表
 *   GET    /api/settings/runtime     - 运行时设置
 *   POST   /api/settings/runtime     - 修改运行时设置
 *   GET    /api/settings/rcon        - RCON 配置
 *   POST   /api/settings/rcon        - 保存 RCON 配置
 *   POST   /api/rcon/connect         - 连接 RCON
 *   POST   /api/rcon/disconnect      - 断开 RCON
 *   POST   /api/rcon/exec            - 发送任意 RCON 指令
 *   POST   /api/rcon/announce        - 广播消息
 *   POST   /api/rcon/save            - 强制存档
 *   POST   /api/rcon/shutdown        - 倒计时关服
 *   POST   /api/rcon/stop            - 立即关服
 *   POST   /api/rcon/kick            - 踢人
 *   POST   /api/rcon/ban             - 封禁
 *   POST   /api/rcon/unban           - 解封
 *   GET    /api/backups              - 备份列表
 *   POST   /api/backups              - 创建备份
 *   DELETE /api/backups/:id          - 删除备份
 *   POST   /api/backups/:id/restore  - 恢复备份
 *   GET    /api/mods                 - MOD 列表
 *   POST   /api/mods/install         - 上传 zip 安装 MOD
 *   POST   /api/mods/:name/enable    - 启用
 *   POST   /api/mods/:name/disable   - 禁用
 *   DELETE /api/mods/:name           - 删除
 *   GET    /api/logs                 - 日志文件列表
 *   GET    /api/logs/:filename       - 读取日志
 *   DELETE /api/logs/:filename       - 清空日志
 *   GET    /api/port-check           - 端口占用检测
 *
 * 兼容 Palworld REST API（api.md）：
 *   GET  /v1/api/info
 *   GET  /v1/api/players
 *   GET  /v1/api/settings
 *   GET  /v1/api/metrics
 *   POST /v1/api/announce
 *   POST /v1/api/kick
 *   POST /v1/api/ban
 *   POST /v1/api/unban
 *   POST /v1/api/save
 *   POST /v1/api/shutdown
 *   POST /v1/api/stop
 */

const express = require('express');
const fs = require('fs-extra');
const path = require('path');

function buildApiRouter(deps) {
  const { processCtrl, configParser, rconCtrl, fileTool, upload, io, scheduleCtrl } = deps;
  const router = express.Router();

  // 简易统一返回封装
  const wrap = (fn) => async (req, res) => {
    try {
      const data = await fn(req, res);
      res.json({ success: true, data });
    } catch (e) {
      console.error('[API-Error]', req.method, req.path, e);
      res.status(400).json({ success: false, message: e.message || String(e) });
    }
  };

  // ---------------- 状态/进程 ----------------
  router.get('/status', wrap(async () => processCtrl.getStatus()));

  router.post('/server/start', wrap(async (req) => processCtrl.start(req.body || {})));
  router.post('/server/stop', wrap(async (req) => processCtrl.stop(req.body && req.body.force)));
  router.post('/server/restart', wrap(async (req) => processCtrl.restart(req.body && req.body.force)));
  router.get('/port-check', wrap(async (req) => processCtrl.checkPort(parseInt(req.query.port, 10) || 8211)));

  // ---------------- 配置 ----------------
  router.get('/config', wrap(async () => configParser.readConfig()));
  router.post('/config', wrap(async (req) => configParser.writeConfig(req.body || {})));
  router.get('/config/defaults', wrap(async () => configParser.getDefaultParams()));
  router.get('/config/writable', wrap(async () => configParser.checkConfigWritable()));
  router.get('/saves', wrap(async () => configParser.listSaves()));

  // ---------------- 运行时设置 ----------------
  router.get('/settings/runtime', wrap(async () => processCtrl.getRuntimeSettings()));
  router.post('/settings/runtime', wrap(async (req) => processCtrl.saveRuntimeSettings(req.body || {})));
  router.get('/install-dir/detect', wrap(async () => processCtrl.detectInstallDir()));

  // ---------------- RCON ----------------
  router.get('/settings/rcon', wrap(async () => rconCtrl.getConfig()));
  router.post('/settings/rcon', wrap(async (req) => rconCtrl.saveConfig(req.body || {})));
  router.post('/rcon/connect', wrap(async (req) => {
    await rconCtrl.connect(req.body || null);
    return { connected: rconCtrl.isConnected() };
  }));
  router.post('/rcon/disconnect', wrap(async () => {
    await rconCtrl.disconnect();
    return { connected: false };
  }));
  router.post('/rcon/exec', wrap(async (req) => rconCtrl.send(req.body.command)));
  router.post('/rcon/announce', wrap(async (req) => rconCtrl.announce(req.body.message || '')));
  router.post('/rcon/save', wrap(async () => rconCtrl.save()));
  router.post('/rcon/shutdown', wrap(async (req) => rconCtrl.shutdown(req.body.waittime || 30, req.body.message || '')));
  router.post('/rcon/stop', wrap(async () => rconCtrl.stop()));
  router.post('/rcon/kick', wrap(async (req) => rconCtrl.kick(req.body.userid, req.body.message || '')));
  router.post('/rcon/ban', wrap(async (req) => rconCtrl.ban(req.body.userid, req.body.message || '')));
  router.post('/rcon/unban', wrap(async (req) => rconCtrl.unban(req.body.userid)));
  router.post('/rcon/players', wrap(async () => rconCtrl.listPlayers()));
  router.post('/rcon/give', wrap(async (req) => rconCtrl.giveItem(req.body.userid, req.body.itemId, req.body.amount)));
  router.post('/rcon/teleport', wrap(async (req) => rconCtrl.teleportToCoords(req.body.userid, req.body.x, req.body.y, req.body.z)));

  // ---------------- 备份 ----------------
  router.get('/backups', wrap(async () => fileTool.listBackups()));
  router.post('/backups', wrap(async (req) => fileTool.createBackup(req.body || {})));
  router.delete('/backups/:id', wrap(async (req) => fileTool.deleteBackup(req.params.id)));
  router.post('/backups/:id/restore', wrap(async (req) => fileTool.restoreBackup(req.params.id, req.body || {})));

  // ---------------- MOD ----------------
  router.get('/mods', wrap(async () => fileTool.listMods()));
  router.post('/mods/install', upload.single('file'), wrap(async (req) => {
    if (!req.file) throw new Error('未上传文件');
    const modName = (req.body.name || path.parse(req.file.originalname).name).trim();
    const result = await fileTool.installModFromZip(req.file.path, modName);
    // 清理临时文件
    try { await fs.remove(req.file.path); } catch (_) {}
    return result;
  }));
  router.post('/mods/:name/enable', wrap(async (req) => fileTool.enableMod(req.params.name)));
  router.post('/mods/:name/disable', wrap(async (req) => fileTool.disableMod(req.params.name)));
  router.delete('/mods/:name', wrap(async (req) => fileTool.deleteMod(req.params.name)));

  // ---------------- 日志 ----------------
  router.get('/logs', wrap(async () => fileTool.listLogs()));
  router.get('/logs/:filename', wrap(async (req) => {
    const maxLines = parseInt(req.query.maxLines, 10) || 500;
    return { filename: req.params.filename, content: await fileTool.readLog(req.params.filename, maxLines) };
  }));
  router.delete('/logs/:filename', wrap(async (req) => fileTool.clearLog(req.params.filename)));

  // 定时任务（每日重启 + 内存保护）
  router.get('/schedule', wrap(async () => scheduleCtrl ? scheduleCtrl.getState() : null));
  router.post('/schedule', wrap(async (req) => scheduleCtrl ? scheduleCtrl.updateConfig(req.body || {}) : null));
  router.post('/schedule/trigger', wrap(async (req) => {
    if (!scheduleCtrl) throw new Error('定时任务模块未加载');
    const reason = (req.body && req.body.reason) || '手动触发';
    const lead = (req.body && req.body.leadMinutes) || [5, 1];
    return scheduleCtrl.performScheduledRestart(reason, lead);
  }));

  return router;
}

/**
 * 兼容 Palworld REST API（v1/api）
 * 依赖运行时已配置的 RCON 连接，将内部 RCON 调用结果转换为 Palworld 格式
 */
function buildPalworldApiRouter(deps) {
  const { rconCtrl, configParser, processCtrl } = deps;
  const router = express.Router();

  // 简单 Basic Auth 校验（从配置读取）
  const authMiddleware = (req, res, next) => {
    const adminPassword = (() => {
      try {
        const settings = processCtrl.getRuntimeSettings();
        return settings.adminPassword || '';
      } catch (_) { return ''; }
    })();
    // 如果没有设置密码则放行（开发期），生产请务必配置
    if (!adminPassword) return next();
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Basic ')) {
      try {
        const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
        const pass = decoded.split(':')[1] || '';
        if (pass === adminPassword) return next();
      } catch (_) {}
    }
    res.set('WWW-Authenticate', 'Basic realm="PalServerManager"');
    return res.status(401).json({ error: 'Unauthorized' });
  };

  router.use(authMiddleware);

  // GET /v1/api/info
  router.get('/info', async (req, res) => {
    try {
      const settings = processCtrl.getRuntimeSettings();
      let worldguid = '';
      try {
        // 尝试从配置中获取
        const cfg = await configParser.readConfig();
        worldguid = cfg.params.ServerName || '';
      } catch (_) {}
      res.json({
        version: '0.5.0',
        servername: settings.installDir ? 'Palworld Server' : 'Palworld Server',
        description: '',
        worldguid,
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // GET /v1/api/players
  router.get('/players', async (req, res) => {
    try {
      const out = await rconCtrl.listPlayers().catch(() => '');
      const players = parseShowPlayers(out);
      res.json({ players });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // GET /v1/api/settings
  router.get('/settings', async (req, res) => {
    try {
      const cfg = await configParser.readConfig();
      res.json(cfg.params || {});
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // GET /v1/api/metrics
  router.get('/metrics', async (req, res) => {
    const status = processCtrl.getStatus();
    res.json({
      serverfps: 0,
      currentplayernum: 0,
      serverframetime: 0,
      maxplayernum: status.settings.players || 32,
      uptime: status.uptime || 0,
      days: 0,
    });
  });

  // POST /v1/api/announce
  router.post('/announce', async (req, res) => {
    try {
      const msg = req.body && req.body.message;
      if (!msg) return res.status(400).json({ error: 'message required' });
      const r = await rconCtrl.announce(msg);
      res.json({ success: true, response: r });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // POST /v1/api/kick
  router.post('/kick', async (req, res) => {
    try {
      const { userid, message } = req.body || {};
      if (!userid) return res.status(400).json({ error: 'userid required' });
      const r = await rconCtrl.kick(userid, message || '');
      res.json({ success: true, response: r });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // POST /v1/api/ban
  router.post('/ban', async (req, res) => {
    try {
      const { userid, message } = req.body || {};
      if (!userid) return res.status(400).json({ error: 'userid required' });
      const r = await rconCtrl.ban(userid, message || '');
      res.json({ success: true, response: r });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // POST /v1/api/unban
  router.post('/unban', async (req, res) => {
    try {
      const { userid } = req.body || {};
      if (!userid) return res.status(400).json({ error: 'userid required' });
      const r = await rconCtrl.unban(userid);
      res.json({ success: true, response: r });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // POST /v1/api/save
  router.post('/save', async (req, res) => {
    try {
      const r = await rconCtrl.save();
      res.json({ success: true, response: r });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // POST /v1/api/shutdown
  router.post('/shutdown', async (req, res) => {
    try {
      const { waittime, message } = req.body || {};
      if (waittime === undefined) return res.status(400).json({ error: 'waittime required' });
      const r = await rconCtrl.shutdown(waittime, message || '');
      res.json({ success: true, response: r });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // POST /v1/api/stop
  router.post('/stop', async (req, res) => {
    try {
      const r = await rconCtrl.stop();
      res.json({ success: true, response: r });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  return router;
}

/**
 * 解析 ShowPlayers 输出
 * 输出格式（行）：name,playerid,userid,ip,ping,location_x,location_y,level
 */
function parseShowPlayers(text) {
  if (!text) return [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // 首行为表头
  const players = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',');
    if (parts.length < 4) continue;
    const player = {
      name: parts[0] || '',
      playerId: parts[1] || '',
      userId: parts[2] || '',
      ip: parts[3] || '',
      ping: parseFloat(parts[4]) || 0,
      location_x: parseFloat(parts[5]) || 0,
      location_y: parseFloat(parts[6]) || 0,
    };
    if (parts[7] !== undefined) player.level = parseInt(parts[7], 10) || 0;
    players.push(player);
  }
  return players;
}

module.exports = {
  buildApiRouter,
  buildPalworldApiRouter,
};
