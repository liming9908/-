/**
 * INI 配置文件解析模块
 *
 * PalWorldSettings.ini 路径（按平台）：
 *   Windows:  Pal/Saved/Config/WindowsServer/PalWorldSettings.ini
 *   Linux:    Pal/Saved/Config/LinuxServer/PalWorldSettings.ini
 *
 * 已有世界参数存储在 SaveGames/<saveId>/WorldOption.sav（UE4 二进制格式），
 * 简易解析：仅做 read-only 元数据展示。修改已有世界参数需在游戏内操作。
 */

const fsp = require('fs').promises;
const fssync = require('fs');
const path = require('path');
const fs = require('fs-extra');
const ini = require('ini');

let _rootDir = null;

const DEFAULT_PARAMS = {
  // 基础
  ServerName: 'Palworld Server',
  ServerDescription: '',
  AdminPassword: '',
  ServerPassword: '',
  ServerPlayerMaxNum: 32,
  PublicPort: 8211,
  PublicIP: '',
  // 战斗
  bIsPvP: false,
  bEnablePlayerToPlayerDamage: false,
  bEnableFriendlyFire: false,
  bEnableInvaderEnemy: true,
  bPalLost: false,
  bEnableAimAssistPad: true,
  bEnableAimAssistKeyboard: false,
  DeathPenalty: 'Item',
  // 倍率
  Difficulty: 'Normal',
  DayTimeSpeedRate: 1.0,
  NightTimeSpeedRate: 1.0,
  ExpRate: 1.0,
  PalCaptureRate: 1.0,
  PalSpawnNumRate: 1.0,
  PalDamageRateAttack: 1.0,
  PalDamageRateDefense: 1.0,
  PlayerDamageRateAttack: 1.0,
  PlayerDamageRateDefense: 1.0,
  PlayerStomachDecreaceRate: 1.0,
  PlayerStaminaDecreaceRate: 1.0,
  PlayerAutoHPRegeneRate: 1.0,
  PlayerAutoHpRegeneRateInSleep: 1.0,
  PalStomachDecreaceRate: 1.0,
  PalStaminaDecreaceRate: 1.0,
  PalAutoHPRegeneRate: 1.0,
  PalAutoHpRegeneRateInSleep: 1.0,
  BuildObjectDamageRate: 1.0,
  BuildObjectDeteriorationDamageRate: 1.0,
  CollectionDropRate: 1.0,
  CollectionObjectHpRate: 1.0,
  CollectionObjectRespawnSpeedRate: 1.0,
  EnemyDropItemRate: 1.0,
  WorkSpeedRate: 1.0,
  // 收集
  DropItemMaxNum: 3000,
  DropItemMaxNum_UNKO: 100,
  DropItemAliveMaxHours: 12,
  BaseCampMaxNum: 128,
  BaseCampWorkerMaxNum: 15,
  // 公会
  GuildPlayerMaxNum: 20,
  PalEggDefaultHatchingTime: 72.0,
  bAutoResetGuildNoOnlinePlayers: false,
  AutoResetGuildTimeNoOnlinePlayers: 72.0,
  // 据点
  bBuildAreaLimit: false,
  MaxBuildingLimitNum: 0,
  // 平台
  bIsMultiplay: false,
  bIsStartLocationSelectByMap: true,
  bExistPlayerAfterLogout: false,
  bEnableDefenseOtherGuildPlayer: false,
  bEnableNonLoginPenalty: true,
  bEnableFastTravel: true,
  CoopPlayerMaxNum: 4,
  // 备份
  bIsUseBackupSaveData: true,
  // 网络
  RCONEnabled: true,
  RCONPort: 25575,
  Region: '',
  bUseAuth: true,
  BanListURL: '',
  RESTAPIEnabled: true,
  RESTAPIPort: 8212,
  bShowPlayerList: true,
  AllowConnectPlatform: 'Steam,Xbox,PS5,Mac',
  LogFormatType: 'text',
  // 扩展
  ItemWeightRate: 1.0,
  SupplyDropSpan: 180,
  bAllowGlobalPalboxExport: true,
  bAllowGlobalPalboxImport: true,
  bInvisibleOtherGuildBaseCampAreaFX: false,
  bHardcore: false,
  bIsRandomizerPalLevelRandom: false,
  bCharacterRecreateInHardcore: false,
  ChatPostLimitPerMinute: 20,
  ServerReplicatePawnCullDistance: 5000,
  BaseCampMaxNumInGuild: 4,
  CrossplayPlatforms: 'Steam,Xbox,PS5,Mac',
  bActiveUNKO: false,
};

function init(opts = {}) {
  _rootDir = opts.rootDir;
}

function getConfigPaths() {
  if (process.platform === 'win32') {
    return {
      config: 'Pal\\Saved\\Config\\WindowsServer\\PalWorldSettings.ini',
      defaultConfig: 'Pal\\Saved\\Config\\WindowsServer\\DefaultPalWorldSettings.ini',
      saves: 'Pal\\Saved\\SaveGames',
    };
  }
  return {
    config: 'Pal/Saved/Config/LinuxServer/PalWorldSettings.ini',
    defaultConfig: 'Pal/Saved/Config/LinuxServer/DefaultPalWorldSettings.ini',
    saves: 'Pal/Saved/SaveGames',
  };
}

function getInstallDir() {
  const runtimeFile = path.join(_rootDir, 'runtime', 'settings.json');
  try {
    if (fs.existsSync(runtimeFile)) {
      const data = fs.readJsonSync(runtimeFile);
      return data.installDir || '';
    }
  } catch (_) {}
  return '';
}

function getConfigFile() {
  const installDir = getInstallDir();
  if (!installDir) return null;
  const rel = getConfigPaths().config;
  const full = path.join(installDir, rel);
  return fs.existsSync(full) ? full : null;
}

function getDefaultConfigFile() {
  const installDir = getInstallDir();
  if (!installDir) return null;
  const rel = getConfigPaths().defaultConfig;
  const full = path.join(installDir, rel);
  return fs.existsSync(full) ? full : null;
}

/**
 * 读取配置：先读 PalWorldSettings.ini，若不存在则读取默认配置。
 * 返回 { params, source, path }
 */
async function readConfig() {
  const file = getConfigFile() || getDefaultConfigFile();
  if (!file) {
    return {
      params: Object.assign({}, DEFAULT_PARAMS),
      source: 'default',
      path: null,
      message: '未配置幻兽帕鲁安装目录或配置文件不存在，返回默认参数',
    };
  }
  try {
    const text = await fs.readFile(file, 'utf8');
    const parsed = ini.parse(text);
    // ini 解析后扁平化在 default section
    const obj = parsed.default || parsed;
    const merged = Object.assign({}, DEFAULT_PARAMS, obj);
    return { params: merged, source: 'file', path: file };
  } catch (e) {
    throw new Error(`读取配置文件失败: ${e.message}`);
  }
}

/**
 * 写入配置：传入 params 对象，覆盖式生成 ini
 * 优化：
 *   - 写入前尝试独占打开文件，检测是否被 PalServer 锁定
 *   - 使用 .tmp 临时文件 + rename 的原子写入，避免半写状态
 *   - EPERM/EBUSY 错误包装为更友好的提示
 */
async function writeConfig(params) {
  const file = getConfigFile();
  if (!file) {
    throw new Error('未找到 PalWorldSettings.ini，请先在设置中指定安装目录并启动一次服务端生成配置');
  }
  const data = params || DEFAULT_PARAMS;
  const obj = { default: data };
  let text;
  try {
    text = ini.stringify(obj);
  } catch (e) {
    throw new Error(
      `参数序列化失败: ${e.message}\n` +
      `可能是参数中含非法字符。已知的敏感字符：分号 ;  井号 #  换行符  等号 =  空格开头的行。\n` +
      `请检查 ServerName / AdminPassword / RCONPassword 等文本字段。`
    );
  }
  // 检查关键文本字段，避免 ini 静默丢字符
  for (const k of ['ServerName', 'ServerDescription', 'AdminPassword', 'RCONPassword', 'Region']) {
    if (data[k] != null && typeof data[k] === 'string') {
      if (/[\r\n;]/.test(data[k])) {
        throw new Error(`参数 ${k} 含非法字符（换行或分号），将破坏 INI 结构。请移除后重试。`);
      }
    }
  }

  // 1. 先尝试打开检测文件是否可访问（不预检时锁可能被其他进程抢走，所以仍然先开一次关闭）
  let lockErr = null;
  let probeHandle = null;
  try {
    probeHandle = await fsp.open(file, 'r+');
  } catch (e) {
    if (e.code === 'ENOENT') {
      // 文件不存在，首次写入允许
    } else if (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EBUSY') {
      lockErr = e;
    } else {
      throw new Error(`打开配置文件失败: ${e.message}`);
    }
  } finally {
    if (probeHandle) {
      try { await probeHandle.close(); } catch (_) {}
    }
  }

  if (lockErr) {
    throw new Error(
      `无法写入配置文件（${lockErr.code}）\n` +
      `文件路径：${file}\n` +
      `可能原因：\n` +
      `  1. PalServer.exe 正在运行并锁定了该文件 — 请先停止服务后重试\n` +
      `  2. Windows Defender / 反病毒软件拦截 — 请将该目录加入白名单\n` +
      `  3. 文件被设为只读 — 请检查文件属性\n` +
      `原始错误：${lockErr.message}`
    );
  }

  // 2. 确保目录存在
  await fs.ensureDir(path.dirname(file));

  // 3. 备份原文件（若存在）
  try {
    if (fs.existsSync(file)) {
      await fs.copy(file, file + '.bak');
    }
  } catch (e) {
    // 备份失败不阻塞主流程，但记录
    console.warn('[Config] 备份失败:', e.message);
  }

  // 4. 直接覆盖式写入：fsp.open('r+') → truncate → write → close
  //    不再使用 .tmp + move（Windows 上跨目录 rename 容易被 Defender / Steam Cloud 拦截）
  //    加入短暂重试，应对 Steam Cloud Sync 周期性上锁
  const RETRY_DELAY = 250; // ms
  const MAX_RETRIES = 5;
  let attempt = 0;
  let lastErr = null;
  while (attempt < MAX_RETRIES) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, RETRY_DELAY * attempt));
    }
    let fh = null;
    try {
      try {
        fh = await fsp.open(file, 'r+');
      } catch (e) {
        if (e.code === 'ENOENT') {
          fh = await fsp.open(file, 'wx');
        } else {
          throw e;
        }
      }
      await fh.truncate(0);
      await fh.writeFile(text, 'utf8', 0);
      await fh.sync();
      await fh.close();
      fh = null;
      return { path: file, bytes: Buffer.byteLength(text, 'utf8'), attempts: attempt + 1 };
    } catch (e) {
      lastErr = e;
      if (fh) { try { await fh.close(); } catch (_) {} fh = null; }
      const isLockErr = e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EBUSY';
      if (!isLockErr) break; // 非锁错误直接退出
      attempt++;
    }
  }

  // 重试耗尽
  const e = lastErr;
  if (e && (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EBUSY')) {
    throw new Error(
      `写入配置文件失败（${e.code}）\n` +
      `文件路径：${file}\n` +
      `已重试 ${MAX_RETRIES} 次仍被拒绝，可能原因：\n` +
      `  1. PalServer.exe 正在运行并锁定了该文件 — 请先停止服务后重试\n` +
      `  2. Steam Cloud Sync 正在同步 — 暂停 Steam 云同步后重试\n` +
      `  3. Windows Defender / 反病毒软件拦截 — 请将该目录加入白名单\n` +
      `  4. 目标目录被设为只读 — 请检查目录属性\n` +
      `原始错误：${e.message}`
    );
  }
  throw new Error(`写入配置文件失败: ${e ? e.message : 'unknown'}`);
}

/**
 * 检测配置文件是否可写（无锁状态）
 * 用于前端禁用保存按钮
 */
async function checkConfigWritable() {
  const file = getConfigFile();
  if (!file) return { writable: false, reason: '配置文件不存在', path: null };
  let handle = null;
  try {
    handle = await fsp.open(file, 'r+');
    return { writable: true, path: file };
  } catch (e) {
    if (e.code === 'ENOENT') return { writable: false, reason: '配置文件不存在', path: file };
    if (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EBUSY') {
      return { writable: false, reason: '文件被占用（PalServer 可能正在运行）', path: file, code: e.code };
    }
    return { writable: false, reason: e.message, path: file };
  } finally {
    if (handle) {
      try { await handle.close(); } catch (_) {}
    }
  }
}

/**
 * 列出 SaveGames 目录下的所有存档
 */
async function listSaves() {
  const installDir = getInstallDir();
  if (!installDir) return [];
  const dir = path.join(installDir, getConfigPaths().saves);
  if (!fs.existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (e.isDirectory()) {
      const level = path.join(dir, e.name, 'Level.sav');
      const worldOpt = path.join(dir, e.name, 'WorldOption.sav');
      const players = path.join(dir, e.name, 'Players');
      list.push({
        id: e.name,
        dir: path.join(dir, e.name),
        hasLevel: fs.existsSync(level),
        hasWorldOption: fs.existsSync(worldOpt),
        playerCount: fs.existsSync(players) ? (await fs.readdir(players)).length : 0,
        modified: (await fs.stat(path.join(dir, e.name))).mtime,
      });
    }
  }
  return list;
}

function getDefaultParams() {
  return JSON.parse(JSON.stringify(DEFAULT_PARAMS));
}

module.exports = {
  init,
  readConfig,
  writeConfig,
  checkConfigWritable,
  listSaves,
  getDefaultParams,
  getConfigFile,
  getDefaultConfigFile,
  getInstallDir,
};
