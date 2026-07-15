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
  AllowConnectPlatform: 'Steam',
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
  // CrossplayPlatforms 是面板自定义扩展字段，DefaultPalWorldSettings.ini 中并不存在，
  // 若写入 ini 会被追加到 OptionSettings 末尾并按 enum 裸写（多值含逗号），
  // 导致 UE 解析时把后半段当作下一个 key=value 报错。PalServer 也不识别此字段。
  // 因此：保留在 DEFAULT_PARAMS 中供 UI 使用，但 writeConfig 时跳过。
  CrossplayPlatforms: 'Steam,Xbox,PS5,Mac',
  bActiveUNKO: false,
  // === 补齐 DefaultPalWorldSettings.ini 中存在的字段 ===
  RandomizerType: 'None',
  RandomizerSeed: '',
  BuildObjectHpRate: 1.0,
  bCanPickupOtherGuildDeathPenaltyDrop: false,
  AutoSaveSpan: 30.0,
  EnablePredatorBossPal: true,
  BanListURL: 'https://api.palworldgame.com/api/banlist.txt',
};

/**
 * 从 DefaultPalWorldSettings.ini 提取 OptionSettings 字段顺序（按文件内出现顺序）。
 * PalServer 实际只识别 `[/Script/Pal.PalGameWorldSettings]` 节 + `OptionSettings=(...)` 单行格式，
 * 字段顺序由 [default] Key=Value 风格写入会导致 RCONEnabled 等设置被忽略（25575 端口不监听）。
 */
let _optionKeysCache = null;
function getOptionKeyOrder() {
  if (_optionKeysCache) return _optionKeysCache;
  const defFile = getDefaultConfigFile();
  if (defFile && fssync.existsSync(defFile)) {
    try {
      const text = fssync.readFileSync(defFile, 'utf8');
      // 匹配 OptionSettings=(...) 中的所有 Key=Value 对
      const m = text.match(/OptionSettings\s*=\s*\(([^)]*)\)/s);
      if (m) {
        const inside = m[1];
        const keys = [];
        // 用正则匹配 Key=Value，按出现顺序收集 key
        const re = /([A-Za-z_][A-Za-z0-9_]*)\s*=/g;
        let mm;
        while ((mm = re.exec(inside)) !== null) {
          const k = mm[1];
          if (!keys.includes(k)) keys.push(k);
        }
        if (keys.length) {
          _optionKeysCache = keys;
          return keys;
        }
      }
    } catch (_) {}
  }
  // 兜底顺序：来自 DefaultPalWorldSettings.ini 中 OptionSettings 的字段顺序
  _optionKeysCache = [
    'Difficulty', 'RandomizerType', 'RandomizerSeed', 'bIsRandomizerPalLevelRandom',
    'DayTimeSpeedRate', 'NightTimeSpeedRate',
    'ExpRate', 'PalCaptureRate', 'PalSpawnNumRate',
    'PalDamageRateAttack', 'PalDamageRateDefense',
    'PlayerDamageRateAttack', 'PlayerDamageRateDefense',
    'PlayerStomachDecreaceRate', 'PlayerStaminaDecreaceRate',
    'PlayerAutoHPRegeneRate', 'PlayerAutoHpRegeneRateInSleep',
    'PalStomachDecreaceRate', 'PalStaminaDecreaceRate',
    'PalAutoHPRegeneRate', 'PalAutoHpRegeneRateInSleep',
    'BuildObjectHpRate', 'BuildObjectDamageRate', 'BuildObjectDeteriorationDamageRate',
    'CollectionDropRate', 'CollectionObjectHpRate', 'CollectionObjectRespawnSpeedRate',
    'EnemyDropItemRate',
    'DeathPenalty', 'bEnablePlayerToPlayerDamage', 'bEnableFriendlyFire',
    'bEnableInvaderEnemy', 'bActiveUNKO', 'bEnableAimAssistPad', 'bEnableAimAssistKeyboard',
    'DropItemMaxNum', 'DropItemMaxNum_UNKO',
    'BaseCampMaxNum', 'BaseCampWorkerMaxNum', 'DropItemAliveMaxHours',
    'bAutoResetGuildNoOnlinePlayers', 'AutoResetGuildTimeNoOnlinePlayers',
    'GuildPlayerMaxNum', 'BaseCampMaxNumInGuild', 'PalEggDefaultHatchingTime',
    'WorkSpeedRate', 'AutoSaveSpan',
    'bIsMultiplay', 'bIsPvP', 'bHardcore', 'bPalLost',
    'bCanPickupOtherGuildDeathPenaltyDrop', 'bEnableNonLoginPenalty',
    'bEnableFastTravel', 'bIsStartLocationSelectByMap', 'bExistPlayerAfterLogout',
    'bEnableDefenseOtherGuildPlayer', 'bInvisibleOtherGuildBaseCampAreaFX',
    'bBuildAreaLimit', 'ItemWeightRate',
    'CoopPlayerMaxNum', 'ServerPlayerMaxNum',
    'ServerName', 'ServerDescription',
    'AdminPassword', 'ServerPassword',
    'PublicPort', 'PublicIP',
    'RCONEnabled', 'RCONPort', 'Region',
    'bUseAuth', 'BanListURL',
    'RESTAPIEnabled', 'RESTAPIPort',
    'bShowPlayerList', 'ChatPostLimitPerMinute',
    'AllowConnectPlatform',
    'bIsUseBackupSaveData', 'LogFormatType',
    'SupplyDropSpan', 'EnablePredatorBossPal', 'MaxBuildingLimitNum',
    'ServerReplicatePawnCullDistance',
  ];
  return _optionKeysCache;
}

/**
 * 解析 OptionSettings=(...) 单行格式
 * 返回 { key: value, ... }，value 保持字符串形式（true/false/数字/带引号字符串）
 */
function parseOptionSettingsLine(text) {
  const m = text.match(/OptionSettings\s*=\s*\(([^)]*)\)/s);
  if (!m) return null;
  const inside = m[1];
  const out = {};
  // 用状态机扫描：识别 Key=Value
  // Value 可能是：无引号字符串(以,或)结束)、双引号字符串、Number、True/False/None
  const re = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("(?:[^"\\]|\\.)*"|[^,)]+)/g;
  let mm;
  while ((mm = re.exec(inside)) !== null) {
    const k = mm[1];
    let v = mm[2].trim();
    if (v.startsWith('"') && v.endsWith('"')) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

/**
 * 把 params 对象按 OptionSettings 顺序格式化为单行
 */
function formatOptionSettingsLine(params) {
  const keys = getOptionKeyOrder();
  // 合并：已声明的按顺序写，未声明的以 defaultParams 顺序追加到尾部
  const used = new Set();
  const parts = [];
  for (const k of keys) {
    used.add(k);
    if (params[k] === undefined) continue; // 缺字段跳过，让 PalServer 用默认值
    parts.push(`${k}=${formatOptionValue(params[k])}`);
  }
  // 追加 DEFAULT_PARAMS 中存在但 OptionSettings 未声明的扩展字段（如面板自定义）
  for (const k of Object.keys(DEFAULT_PARAMS)) {
    if (used.has(k)) continue;
    if (params[k] === undefined) continue;
    parts.push(`${k}=${formatOptionValue(params[k])}`);
  }
  return `OptionSettings=(${parts.join(',')})`;
}

/**
 * 从 DefaultPalWorldSettings.ini 中提取 `OptionSettings=(...)` 的字面量模板，
 * 把对应位置的 Key=Value 整体替换成用户值（保留 UE4 字面量格式：None / True / 1.000000 / "text"）。
 * 这样写入格式与 PalServer 期望完全一致，避免我们自己猜引号规则。
 */
let _optionTemplateCache = null;
function getOptionTemplate() {
  if (_optionTemplateCache) return _optionTemplateCache;
  const defFile = getDefaultConfigFile();
  if (defFile && fssync.existsSync(defFile)) {
    try {
      const text = fssync.readFileSync(defFile, 'utf8');
      // 匹配整个 OptionSettings=(...) 行
      const m = text.match(/^(\s*)\[?\/?Script\/Pal\.PalGameWorldSettings\]?[\s\S]*?OptionSettings\s*=\s*(\([^)]*\))/m);
      if (m) {
        _optionTemplateCache = { prefix: m[1] + '[/Script/Pal.PalGameWorldSettings]\n', inner: m[2] };
        return _optionTemplateCache;
      }
    } catch (_) {}
  }
  return null;
}

/**
 * 在 OptionSettings 模板字符串中按 Key 替换 Value（保留字面量形式）。
 * 用字面量匹配（Key=紧跟其值字符串直到下一个 , 或 )）。
 */
function replaceInOptionTemplate(template, key, newValue) {
  // 匹配 "Key=Value" 直到 , 或 )
  const re = new RegExp(`(${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|[^,)]+)`, 'g');
  return template.replace(re, `$1${newValue}`);
}

/**
 * 把 params 对象按 DefaultPalWorldSettings.ini 中的字面量顺序填充到 OptionSettings 模板。
 * 这样输出格式与 PalServer 默认期望完全一致。
 */
function formatOptionSettingsLine(params) {
  const tpl = getOptionTemplate();
  if (tpl) {
    let inner = tpl.inner;
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue;
      inner = replaceInOptionTemplate(inner, k, formatOptionLiteral(v, k));
    }
    return `OptionSettings=${inner}`;
  }

  // 兜底：没找到模板时按声明顺序自构
  const keys = getOptionKeyOrder();
  const used = new Set();
  const parts = [];
  for (const k of keys) {
    used.add(k);
    if (params[k] === undefined) continue;
    if (EXCLUDED_WRITE_KEYS.has(k)) continue; // 跳过非模板字段
    parts.push(`${k}=${formatOptionLiteral(params[k], k)}`);
  }
  for (const k of Object.keys(DEFAULT_PARAMS)) {
    if (used.has(k)) continue;
    if (params[k] === undefined) continue;
    if (EXCLUDED_WRITE_KEYS.has(k)) continue; // 跳过非模板字段
    parts.push(`${k}=${formatOptionLiteral(params[k], k)}`);
  }
  return `OptionSettings=(${parts.join(',')})`;
}

/**
 * 字符串类型字段（必须加引号，避免 111222 被当 number、含特殊字符被截断）。
 * 注意：AllowConnectPlatform / CrossplayPlatforms 是 enum 字段，UE4 不接受带引号，必须裸写。
 */
const STRING_FIELDS = new Set([
  'ServerName', 'ServerDescription', 'AdminPassword', 'ServerPassword',
  'PublicIP', 'Region', 'BanListURL', 'RandomizerSeed',
]);

/**
 * Enum 类型字段：UE4 内部枚举的字符串表示，必须裸写（不加引号）。
 * 平台列表是逗号分隔的多个 enum 值，整体作为一个 token 传递。
 */
const ENUM_FIELDS = new Set([
  'AllowConnectPlatform', 'CrossplayPlatforms',
  'Difficulty', 'RandomizerType', 'DeathPenalty', 'LogFormatType',
]);

/**
 * 不写入 ini 的字段：仅在 UI/DEFAULT_PARAMS 中使用，PalServer 实际不识别。
 * CrossplayPlatforms 不在 DefaultPalWorldSettings.ini 模板中，写入会被追加到
 * OptionSettings 末尾并被解析成下一个 key=value 而报错。
 */
const EXCLUDED_WRITE_KEYS = new Set([
  'CrossplayPlatforms',
]);

/**
 * 根据字面量规则格式化一个值（保留与 DefaultPalWorldSettings.ini 同样的字面量形式）：
 *   - null/undefined → None
 *   - boolean        → True / False
 *   - integer        → 123
 *   - float          → 1.000000
 *   - 字符串（已知字符串字段）→ 始终 "..." 包裹，避免数字密码被当 number
 *   - 合法标识符字符串 → 裸写（如 Difficulty=Normal）
 *   - 含空格/特殊字符 → "..." 包裹
 */
function formatOptionLiteral(v, key) {
  if (v === null || v === undefined) return 'None';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return 'None';
    if (Number.isInteger(v)) return String(v);
    return v.toFixed(6);
  }
  // 字符串
  const s = String(v);
  if (s === '') return '""';
  // 已知字符串字段：始终加引号（保护数字密码、含特殊字符的 URL 等）
  if (key && STRING_FIELDS.has(key)) {
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  // 已知 enum 字段：始终裸写（含逗号的多值列表也整体裸写）
  if (key && ENUM_FIELDS.has(key)) {
    return s;
  }
  // 合法 C++ 标识符（裸写，如 Difficulty=Normal）
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return s;
  // 含空格、逗号、点、冒号等 → 加引号
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * 把字符串形式的 value 转成 JS 值（用于回填到面板）
 * 已知字符串字段保留字符串类型，避免数字密码被转成 number
 */
function coerceOptionValue(k, raw) {
  if (raw === undefined || raw === null) return DEFAULT_PARAMS[k];
  const v = String(raw);
  if (v === 'True' || v === 'true') return true;
  if (v === 'False' || v === 'false') return false;
  if (v === 'None' || v === 'null') return null;
  // 已知字符串/enum 字段：保留原始字符串（不再转 number/bool）
  if (STRING_FIELDS.has(k) || ENUM_FIELDS.has(k)) return v;
  if (/^-?\d+$/.test(v)) return parseInt(v, 10);
  if (/^-?\d+\.\d+$/.test(v)) return parseFloat(v);
  return v;
}

function init(opts = {}) {
  _rootDir = opts.rootDir;
  // 预热字段顺序缓存（第一次 readConfig/writeConfig 时 lazy 加载已 OK，这里显式触发以便早失败）
  try { getOptionKeyOrder(); } catch (_) {}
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
 * 读取配置：
 *   1) 优先按 PalServer 实际识别的 `OptionSettings=(...)` 单行格式解析
 *   2) 兼容旧版 `[default] Key=Value` 格式
 *   3) 都没有则返回默认参数
 */
async function readConfig() {
  const file = getConfigFile();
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

    // 1) 优先 OptionSettings 单行格式
    const opt = parseOptionSettingsLine(text);
    if (opt) {
      const merged = Object.assign({}, DEFAULT_PARAMS);
      for (const k of Object.keys(opt)) {
        merged[k] = coerceOptionValue(k, opt[k]);
      }
      return { params: merged, source: 'file', path: file, format: 'OptionSettings' };
    }

    // 2) 兼容旧的 [default] Key=Value
    const parsed = ini.parse(text);
    const obj = parsed.default || parsed;
    const merged = Object.assign({}, DEFAULT_PARAMS, obj);
    return { params: merged, source: 'file', path: file, format: 'legacy' };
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
  // PalServer 实际只识别 `[/Script/Pal.PalGameWorldSettings]` 节 + `OptionSettings=(...)` 单行格式。
  // 之前用 [default] Key=Value 多行格式写入会被游戏忽略，RCONEnabled 等设置不生效。
  // 字段顺序参照 DefaultPalWorldSettings.ini 里的 OptionSettings 出现顺序。
  const text = `[/Script/Pal.PalGameWorldSettings]\n${formatOptionSettingsLine(data)}\n`;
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
