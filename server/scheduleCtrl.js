/**
 * 定时任务控制模块
 *  - 每日定时重启（可自定义时间）
 *  - 内存保护重启（系统内存超过阈值时自动重启）
 *  - 重启前分阶段发送全服公告
 */

const path = require('path');
const fs = require('fs-extra');

const DEFAULTS = {
  schedule: {
    enabled: false,        // 启用每日定时重启
    hour: 17,              // 重启时间（小时 0-23）
    minute: 0,             // 重启时间（分钟 0-59）
    leadMinutes: [5, 1],   // 提前几分钟发公告（升序）
  },
  memoryGuard: {
    enabled: false,        // 启用内存保护
    threshold: 90,         // 内存使用率阈值 0-100
    debounceSec: 10,       // 持续超过阈值多少秒才触发
    leadMinutes: [5, 1],   // 提前几分钟发公告
  },
};

let _io = null;
let _rootDir = null;
let _processCtrl = null;
let _rconCtrl = null;
let _onLog = () => {};

let state = JSON.parse(JSON.stringify(DEFAULTS));

let dailyTimer = null;
let memCheckTimer = null;
let memHighSince = 0;     // 第一次检测到内存超阈值的 timestamp
let restartInProgress = false;  // 防止同一次重启被多次触发

const SETTINGS_FILE = () => path.join(_rootDir || '.', 'runtime', 'schedule.json');

function init(opts = {}) {
  _io = opts.io;
  _rootDir = opts.rootDir;
  _processCtrl = opts.processCtrl;
  _rconCtrl = opts.rconCtrl;
  _onLog = opts.onLog || (() => {});
  loadState();
  rescheduleDaily();
  startMemoryGuard();
}

function loadState() {
  try {
    const f = SETTINGS_FILE();
    if (fs.existsSync(f)) {
      const data = fs.readJsonSync(f);
      state.schedule = Object.assign({}, DEFAULTS.schedule, data.schedule || {});
      state.memoryGuard = Object.assign({}, DEFAULTS.memoryGuard, data.memoryGuard || {});
    }
  } catch (e) {
    _onLog(`[WARN] 读取定时任务配置失败: ${e.message}`);
  }
}

function saveState() {
  try {
    fs.ensureDirSync(path.dirname(SETTINGS_FILE()));
    fs.writeJsonSync(SETTINGS_FILE(), state, { spaces: 2 });
  } catch (e) {
    _onLog(`[ERROR] 保存定时任务配置失败: ${e.message}`);
  }
}

function getState() {
  // 附加计算字段
  const next = computeNextRunTime(state.schedule);
  return {
    schedule: Object.assign({}, state.schedule, {
      nextRunAt: next ? next.toISOString() : null,
      nextRunIn: next ? Math.round((next.getTime() - Date.now()) / 1000) : null,
    }),
    memoryGuard: Object.assign({}, state.memoryGuard, {
      currentUsage: getCurrentMemPct(),
    }),
  };
}

function updateConfig(patch) {
  if (patch.schedule) {
    const s = patch.schedule;
    if (typeof s.enabled === 'boolean') state.schedule.enabled = s.enabled;
    if (Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 23) state.schedule.hour = s.hour;
    if (Number.isInteger(s.minute) && s.minute >= 0 && s.minute <= 59) state.schedule.minute = s.minute;
    if (Array.isArray(s.leadMinutes)) state.schedule.leadMinutes = s.leadMinutes.filter((n) => n >= 0 && n <= 60);
  }
  if (patch.memoryGuard) {
    const m = patch.memoryGuard;
    if (typeof m.enabled === 'boolean') state.memoryGuard.enabled = m.enabled;
    if (typeof m.threshold === 'number' && m.threshold > 0 && m.threshold <= 100) state.memoryGuard.threshold = m.threshold;
    if (typeof m.debounceSec === 'number' && m.debounceSec >= 0 && m.debounceSec <= 600) state.memoryGuard.debounceSec = m.debounceSec;
    if (Array.isArray(m.leadMinutes)) state.memoryGuard.leadMinutes = m.leadMinutes.filter((n) => n >= 0 && n <= 60);
  }
  saveState();
  rescheduleDaily();
  return getState();
}

function pad2(n) { return String(n).padStart(2, '0'); }

function computeNextRunTime(sched) {
  if (!sched.enabled) return null;
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), sched.hour, sched.minute, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return target;
}

function rescheduleDaily() {
  if (dailyTimer) {
    clearTimeout(dailyTimer);
    dailyTimer = null;
  }
  if (!state.schedule.enabled) {
    _onLog('[INFO] 每日定时重启：已禁用');
    return;
  }
  const target = computeNextRunTime(state.schedule);
  if (!target) return;
  const ms = target.getTime() - Date.now();
  _onLog(`[INFO] 每日定时重启：已启用，下一次 ${target.toLocaleString()} 触发（${Math.round(ms / 60000)} 分钟后）`);
  dailyTimer = setTimeout(() => onDailyTrigger(), ms);
}

async function onDailyTrigger() {
  if (restartInProgress) {
    _onLog('[WARN] 已有重启任务进行中，跳过本次每日定时');
  } else {
    _onLog('[INFO] 每日定时重启：触发');
    await performScheduledRestart('每日定时重启', state.schedule.leadMinutes);
  }
  // 排下一次
  rescheduleDaily();
}

function startMemoryGuard() {
  if (memCheckTimer) clearInterval(memCheckTimer);
  memCheckTimer = setInterval(checkMemory, 5000);
}

function getCurrentMemPct() {
  if (!_processCtrl || typeof _processCtrl.getStatus !== 'function') return 0;
  try {
    const s = _processCtrl.getStatus();
    return s.sysMemPct || 0;
  } catch (_) { return 0; }
}

function checkMemory() {
  if (!state.memoryGuard.enabled) return;
  const pct = getCurrentMemPct();
  const threshold = state.memoryGuard.threshold;
  if (pct >= threshold) {
    if (!memHighSince) {
      memHighSince = Date.now();
      _onLog(`[WARN] 内存保护：检测到系统内存 ${pct.toFixed(1)}% ≥ 阈值 ${threshold}%，开始观察 ${state.memoryGuard.debounceSec}s`);
    } else {
      const dur = (Date.now() - memHighSince) / 1000;
      if (dur >= state.memoryGuard.debounceSec) {
        const reason = `内存保护 (系统内存 ${pct.toFixed(1)}% ≥ ${threshold}%)`;
        memHighSince = 0;
        if (!restartInProgress) {
          _onLog(`[WARN] 内存保护：持续高负载 ${dur.toFixed(0)}s，触发自动重启`);
          performScheduledRestart(reason, state.memoryGuard.leadMinutes);
        } else {
          _onLog('[WARN] 已有重启任务进行中，跳过内存保护触发');
        }
      }
    }
  } else {
    if (memHighSince) {
      _onLog(`[INFO] 内存保护：内存使用已恢复 ${pct.toFixed(1)}%`);
    }
    memHighSince = 0;
  }
}

/**
 * 执行带公告的重启流程
 *  - 立即在 leadMinutes 倒数的不同时间点发公告
 *  - 到 0 时发最终公告 + 实际重启
 */
async function performScheduledRestart(reason, leadMinutes) {
  if (restartInProgress) {
    _onLog('[WARN] 已有重启任务进行中，跳过');
    return;
  }
  if (!_processCtrl || !_rconCtrl) {
    _onLog('[ERROR] 缺少 processCtrl / rconCtrl 依赖，无法执行定时重启');
    return;
  }
  const status = _processCtrl.getStatus();
  if (status.status !== 'running') {
    _onLog(`[INFO] 定时重启 [${reason}] 服务未在运行，跳过`);
    return;
  }
  restartInProgress = true;

  const sorted = (leadMinutes || [5, 1]).slice().sort((a, b) => b - a); // 降序
  const maxLead = sorted[0] || 0;
  const timers = [];

  // 提前公告（按降序）
  for (const lead of sorted) {
    const delay = (maxLead - lead) * 60 * 1000;
    timers.push(setTimeout(async () => {
      try {
        const msg = lead === 0
          ? '服务器正在重启，请稍后重连'
          : `服务器将于 ${lead} 分钟后自动重启（${reason}）`;
        await _rconCtrl.announce(msg);
        _onLog(`[INFO] 定时重启 [${reason}] 已发送公告: ${msg}`);
      } catch (e) {
        _onLog(`[WARN] 定时重启公告发送失败: ${e.message}`);
      }
    }, delay));
  }

  // 最终：发最终公告 + 实际重启
  timers.push(setTimeout(async () => {
    try {
      _onLog(`[INFO] 定时重启 [${reason}] 即将执行：先发最终公告`);
      try {
        await _rconCtrl.announce('服务器正在重启，请稍后重连');
      } catch (e) {
        _onLog(`[WARN] 最终公告发送失败: ${e.message}`);
      }
      await sleep(3000);
      _onLog(`[INFO] 定时重启 [${reason}] 正在重启 PalServer`);
      await _processCtrl.restart();
      _onLog(`[INFO] 定时重启 [${reason}] 完成`);
    } catch (e) {
      _onLog(`[ERROR] 定时重启 [${reason}] 失败: ${e.message}`);
    } finally {
      restartInProgress = false;
    }
  }, maxLead * 60 * 1000 + 5000));

  return { ok: true, reason, leadMinutes, maxLead, restartAt: Date.now() + maxLead * 60 * 1000 + 5000 };
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

module.exports = {
  init,
  getState,
  updateConfig,
  performScheduledRestart,  // 暴露供手动触发
};
