/**
 * 进程管理模块 - 启停 PalServer 专用服务端
 *
 * 启动方式：
 *   - 优先从 settings.runtime.exePath 启动
 *   - 否则按平台自动检测：windows -> steamapps\common\PalServer\PalServer.exe
 *                          linux   -> ./PalServer.sh
 *
 * 启动参数根据 配置服务器.md 构造。
 */

const path = require('path');
const fs = require('fs-extra');
const os = require('os');
const { spawn } = require('child_process');
const net = require('net');
const pidusage = require('pidusage');

let _io = null;
let _rootDir = null;
let _configParser = null;
let _rconCtrl = null;
let _onLog = () => {};

let palProcess = null;
let statsTimer = null;
const STATS_INTERVAL_MS = 2000;
let processState = {
  status: 'offline', // offline | starting | running | stopping | crashed
  pid: null,
  startTime: null,
  crashCount: 0,
  lastError: null,
  uptime: 0,
  memory: 0,    // 进程 RSS，单位 MB
  cpu: 0,       // CPU 使用率，0-100（可能 >100 多核）
  // 系统整体资源（类似任务管理器"性能"标签页）
  sysCpu: 0,         // 系统 CPU 使用率 0-100
  sysCpuCores: 0,    // CPU 核心数
  sysCpuModel: '',   // CPU 型号
  sysCpuFreq: 0,     // CPU 频率 MHz
  sysMemTotal: 0,    // 系统总内存 MB
  sysMemUsed: 0,     // 系统已用内存 MB
  sysMemPct: 0,      // 系统内存使用率 0-100
};

// 上一次 CPU 采样（用于计算使用率差值）
let lastSystemCpu = null;
let firstSystemSample = true;

let runtimeSettings = {
  // 路径相关
  exePath: '',
  installDir: '',
  // 启动参数
  port: 8211,
  players: 32,
  publicLobby: false,
  publicIp: '',
  publicPort: '',
  logFormat: 'text',
  usePerfThreads: true,
  noAsyncLoadingThread: true,
  useMultithreadForDS: true,
  workerThreads: 0,
  // 行为
  autoRestart: false,
  restartCooldown: 10, // 秒
  extraArgs: '',
  // 自动保存设置
  autoSave: true,
  // RCON
  rconEnabled: true,
  rconPort: 25575,
  rconPassword: '',
};

const RUNTIME_FILE = () => path.join(_rootDir || '.', 'runtime', 'settings.json');
const LOG_DIR = () => path.join(_rootDir || '.', 'logs');

function init(opts = {}) {
  _io = opts.io;
  _rootDir = opts.rootDir;
  _configParser = opts.configParser;
  _rconCtrl = opts.rconCtrl;
  _onLog = opts.onLog || (() => {});
  // 启动系统级资源定时器（独立于 PalServer 进程）
  startStatsTimer();  loadRuntimeSettings();
}

function logLine(line) {
  const ts = new Date().toISOString();
  const text = `[${ts}] ${line}`;
  _onLog(text);
  return text;
}

function appendLogFile(text) {
  try {
    fs.ensureDirSync(LOG_DIR());
    const file = path.join(LOG_DIR(), `palserver-${new Date().toISOString().slice(0, 10)}.log`);
    fs.appendFileSync(file, text + '\n');
  } catch (_) {}
}

function loadRuntimeSettings() {
  try {
    if (fs.existsSync(RUNTIME_FILE())) {
      const data = fs.readJsonSync(RUNTIME_FILE());
      runtimeSettings = Object.assign({}, runtimeSettings, data);
    }
  } catch (e) {
    logLine(`[WARN] 加载运行时设置失败: ${e.message}`);
  }
}

async function saveRuntimeSettings(patch = {}) {
  runtimeSettings = Object.assign({}, runtimeSettings, patch);
  try {
    fs.ensureDirSync(path.dirname(RUNTIME_FILE()));
    await fs.writeJson(RUNTIME_FILE(), runtimeSettings, { spaces: 2 });
  } catch (e) {
    logLine(`[ERROR] 保存运行时设置失败: ${e.message}`);
    throw e;
  }
  return runtimeSettings;
}

function getRuntimeSettings() {
  return Object.assign({}, runtimeSettings);
}

function getStatus() {
  if (palProcess && processState.status === 'running') {
    processState.uptime = Math.floor((Date.now() - processState.startTime) / 1000);
  }
  return Object.assign({}, processState, { settings: runtimeSettings });
}

async function sampleProcessStats() {
  // 始终采集系统级数据（即使 PalServer 未在运行）
  sampleSystemStats();

  if (!palProcess || !palProcess.pid || processState.status !== 'running') return;
  try {
    const stats = await pidusage(palProcess.pid);
    if (stats) {
      // pidusage 文档说 memory 是字节，但部分 Windows 环境实际返回 KB。
      // 启发式：> 1TB 视为 KB 单位，自适应转字节
      let memBytes = stats.memory || 0;
      if (memBytes > 1024 ** 4) memBytes = memBytes * 1024;
      // 封顶：单进程工作集超过 256GB 视为异常
      if (memBytes > 256 * 1024 ** 3) memBytes = 0;
      processState.memory = Math.round(memBytes / 1024 / 1024);
      // CPU 可能是 0-100（单核）或 0-N*100（多核），封顶 999.9
      let cpu = stats.cpu || 0;
      if (cpu < 0 || !isFinite(cpu)) cpu = 0;
      processState.cpu = Math.round(cpu * 10) / 10;
      if (_io) _io.emit('server:status', getStatus());
    }
  } catch (e) {
    // 进程可能已退出，pidusage 抛错
  }
}

/**
 * 采集系统整体 CPU 和内存使用情况（类似任务管理器"性能"标签页）
 *  - CPU% = (1 - idleDiff/totalDiff) * 100，需要两次采样差值
 *  - 内存 = (total - free) / total
 */
function sampleSystemStats() {
  try {
    const cpus = os.cpus();
    let idle = 0, total = 0;
    cpus.forEach((c) => {
      const t = c.times || {};
      idle += t.idle || 0;
      total += (t.user || 0) + (t.nice || 0) + (t.sys || 0) + (t.idle || 0) + (t.irq || 0);
    });
    if (firstSystemSample || !lastSystemCpu) {
      lastSystemCpu = { idle, total };
      firstSystemSample = false;
      processState.sysCpu = 0;
    } else {
      const idleDiff = idle - lastSystemCpu.idle;
      const totalDiff = total - lastSystemCpu.total;
      lastSystemCpu = { idle, total };
      if (totalDiff > 0) {
        const pct = (1 - idleDiff / totalDiff) * 100;
        processState.sysCpu = Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
      }
    }
    // CPU 静态信息（首次填充即可）
    if (!processState.sysCpuCores) {
      processState.sysCpuCores = cpus.length;
      processState.sysCpuModel = (cpus[0] && cpus[0].model) || '';
      processState.sysCpuFreq = Math.round((cpus[0] && cpus[0].speed) || 0);
    }
    // 内存
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    processState.sysMemTotal = Math.round(totalMem / 1024 / 1024);
    processState.sysMemUsed = Math.round(usedMem / 1024 / 1024);
    processState.sysMemPct = totalMem > 0 ? Math.round((usedMem / totalMem) * 1000) / 10 : 0;
  } catch (e) {
    // 采集失败不影响主流程
  }
}

function startStatsTimer() {
  stopStatsTimer();
  statsTimer = setInterval(sampleProcessStats, STATS_INTERVAL_MS);
}

function stopStatsTimer() {
  if (statsTimer) {
    clearInterval(statsTimer);
    statsTimer = null;
  }
  processState.cpu = 0;
  processState.memory = 0;
}

function detectInstallDir() {
  // 自动猜测常见安装位置
  const candidates = [];
  if (process.platform === 'win32') {
    candidates.push('C:\\Program Files (x86)\\Steam\\steamapps\\common\\PalServer');
    candidates.push('D:\\SteamLibrary\\steamapps\\common\\PalServer');
    candidates.push('E:\\SteamLibrary\\steamapps\\common\\PalServer');
    candidates.push(path.join(os.homedir(), 'Steam', 'steamapps', 'common', 'PalServer'));
  } else if (process.platform === 'linux') {
    candidates.push(path.join(os.homedir(), '.steam', 'steam', 'steamapps', 'common', 'PalServer'));
    candidates.push(path.join(os.homedir(), 'Steam', 'steamapps', 'common', 'PalServer'));
  }
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function resolveExecutable() {
  if (runtimeSettings.exePath && fs.existsSync(runtimeSettings.exePath)) {
    return { exe: runtimeSettings.exePath, cwd: path.dirname(runtimeSettings.exePath) };
  }
  if (runtimeSettings.installDir && fs.existsSync(runtimeSettings.installDir)) {
    if (process.platform === 'win32') {
      const exe = path.join(runtimeSettings.installDir, 'PalServer.exe');
      if (fs.existsSync(exe)) return { exe, cwd: runtimeSettings.installDir };
    } else {
      const exe = path.join(runtimeSettings.installDir, 'PalServer.sh');
      if (fs.existsSync(exe)) return { exe, cwd: runtimeSettings.installDir };
    }
  }
  const auto = detectInstallDir();
  if (auto) {
    if (process.platform === 'win32') {
      return { exe: path.join(auto, 'PalServer.exe'), cwd: auto };
    } else {
      return { exe: path.join(auto, 'PalServer.sh'), cwd: auto };
    }
  }
  return null;
}

function buildArgs() {
  const args = [];
  args.push(`-port=${runtimeSettings.port}`);
  args.push(`-players=${runtimeSettings.players}`);
  if (runtimeSettings.usePerfThreads) args.push('-useperfthreads');
  if (runtimeSettings.noAsyncLoadingThread) args.push('-NoAsyncLoadingThread');
  if (runtimeSettings.useMultithreadForDS) args.push('-UseMultithreadForDS');
  if (runtimeSettings.workerThreads > 0) {
    args.push(`-NumberOfWorkerThreadsServer=${runtimeSettings.workerThreads}`);
  }
  if (runtimeSettings.publicLobby) args.push('-publiclobby');
  if (runtimeSettings.publicIp) args.push(`-publicip=${runtimeSettings.publicIp}`);
  if (runtimeSettings.publicPort) args.push(`-publicport=${runtimeSettings.publicPort}`);
  if (runtimeSettings.logFormat) args.push(`-logformat=${runtimeSettings.logFormat}`);
  if (runtimeSettings.extraArgs && runtimeSettings.extraArgs.trim()) {
    runtimeSettings.extraArgs.trim().split(/\s+/).forEach((a) => a && args.push(a));
  }
  return args;
}

/**
 * 端口占用检测
 */
function checkPort(port) {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once('error', (err) => resolve({ available: false, error: err.code }))
      .once('listening', () => tester.close(() => resolve({ available: true })))
      .listen(port, '0.0.0.0');
  });
}

/**
 * 启动 PalServer
 */
async function start(opts = {}) {
  if (palProcess) {
    throw new Error('PalServer 进程已在运行中');
  }
  if (opts.settingsPatch) {
    await saveRuntimeSettings(opts.settingsPatch);
  }

  // 端口占用检测
  const portCheck = await checkPort(runtimeSettings.port);
  if (!portCheck.available) {
    const msg = `端口 ${runtimeSettings.port} 已被占用 (${portCheck.error})，请先释放端口再启动`;
    logLine(`[ERROR] ${msg}`);
    throw new Error(msg);
  }

  const resolved = resolveExecutable();
  if (!resolved) {
    const msg = '未找到 PalServer 可执行文件，请在「设置」中配置安装目录或可执行文件路径';
    logLine(`[ERROR] ${msg}`);
    throw new Error(msg);
  }

  const args = buildArgs();
  logLine(`[INFO] 启动: ${resolved.exe} ${args.join(' ')}`);

  processState.status = 'starting';
  processState.startTime = Date.now();
  processState.lastError = null;
  _io && _io.emit('server:status', getStatus());

  let child;
  if (process.platform === 'win32') {
    child = spawn(resolved.exe, args, {
      cwd: resolved.cwd,
      windowsHide: true,
    });
  } else {
    // linux 通过 sh 启动
    child = spawn('sh', [resolved.exe, ...args], {
      cwd: resolved.cwd,
    });
  }

  palProcess = child;
  processState.pid = child.pid;

  child.stdout.on('data', (data) => {
    const lines = data.toString().split(/\r?\n/);
    lines.forEach((line) => {
      if (!line) return;
      const text = logLine(`[PalServer] ${line}`);
      appendLogFile(text);
    });
  });

  child.stderr.on('data', (data) => {
    const lines = data.toString().split(/\r?\n/);
    lines.forEach((line) => {
      if (!line) return;
      const text = logLine(`[PalServer-ERR] ${line}`);
      appendLogFile(text);
    });
  });

  child.on('exit', (code, signal) => {
    const reason = code === 0 ? '正常退出' : `异常退出 code=${code} signal=${signal}`;
    logLine(`[INFO] PalServer ${reason}`);
    appendLogFile(`[${new Date().toISOString()}] [INFO] PalServer ${reason}`);
    const wasRunning = processState.status === 'running';
    palProcess = null;
    processState.status = 'offline';
    processState.pid = null;
    processState.uptime = 0;
    stopStatsTimer();
    _io && _io.emit('server:status', getStatus());

    // 异常退出 && 自动重启开启 && 之前是 running 状态才触发自动重启
    if (code !== 0 && runtimeSettings.autoRestart && wasRunning) {
      processState.crashCount += 1;
      logLine(`[WARN] 触发自动重启策略 (${processState.crashCount})，冷却 ${runtimeSettings.restartCooldown}s`);
      setTimeout(() => {
        start().catch((e) => logLine(`[ERROR] 自动重启失败: ${e.message}`));
      }, runtimeSettings.restartCooldown * 1000);
    } else if (code !== 0) {
      processState.status = 'crashed';
      _io && _io.emit('server:status', getStatus());
    }
  });

  child.on('error', (err) => {
    logLine(`[ERROR] PalServer 启动失败: ${err.message}`);
    processState.status = 'crashed';
    processState.lastError = err.message;
    _io && _io.emit('server:status', getStatus());
  });

  // 标记为 running（仅在 1.5s 内未退出视为启动成功）
  setTimeout(() => {
    if (palProcess === child) {
      processState.status = 'running';
      startStatsTimer();
      _io && _io.emit('server:status', getStatus());
    }
  }, 1500);

  return { pid: child.pid, args, exe: resolved.exe };
}

/**
 * 停止 PalServer
 */
async function stop(force = false) {
  if (!palProcess) {
    logLine('[INFO] PalServer 未在运行');
  return { stopped: false, reason: 'not running' };
}
processState.status = 'stopping';
stopStatsTimer();
_io && _io.emit('server:status', getStatus());
logLine(`[INFO] 正在停止 PalServer (PID=${palProcess.pid}) force=${force}`);

  return new Promise((resolve) => {
    const child = palProcess;
    const timeout = setTimeout(() => {
      logLine('[WARN] 优雅停止超时，强制结束进程');
      try { force && child.kill('SIGKILL'); } catch (_) {}
      if (process.platform === 'win32') {
        try {
          spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { windowsHide: true });
        } catch (_) {}
      }
    }, force ? 3000 : 10000);

    child.once('exit', () => {
      clearTimeout(timeout);
      palProcess = null;
      processState.status = 'offline';
      processState.pid = null;
      _io && _io.emit('server:status', getStatus());
      logLine('[INFO] PalServer 已停止');
      resolve({ stopped: true });
    });

    try {
      // 优先尝试 RCON 广播保存+退出
      if (_rconCtrl && !force) {
        _rconCtrl.send('Save')
          .catch(() => {})
          .finally(() => {
            try { child.kill('SIGTERM'); } catch (e) { /* noop */ }
            if (process.platform === 'win32') {
              try {
                spawn('taskkill', ['/pid', String(child.pid), '/t'], { windowsHide: true });
              } catch (_) {}
            }
          });
      } else {
        try { child.kill('SIGTERM'); } catch (e) { /* noop */ }
        if (process.platform === 'win32') {
          try {
            spawn('taskkill', ['/pid', String(child.pid), '/t'], { windowsHide: true });
          } catch (_) {}
        }
      }
    } catch (e) {
      clearTimeout(timeout);
      logLine(`[ERROR] 停止失败: ${e.message}`);
      resolve({ stopped: false, error: e.message });
    }
  });
}

/**
 * 重启
 */
async function restart(force = false) {
  await stop(force);
  await new Promise((r) => setTimeout(r, 1000));
  return await start();
}

function isRunning() {
  return !!palProcess && processState.status === 'running';
}

module.exports = {
  init,
  start,
  stop,
  restart,
  isRunning,
  getStatus,
  getRuntimeSettings,
  saveRuntimeSettings,
  checkPort,
  detectInstallDir,
};
