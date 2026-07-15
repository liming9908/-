/**
 * 可视化参数编辑器
 * 根据默认参数 + 当前值动态生成滑块/输入框/开关控件
 *
 * 参数分组（按 配置文件.md 分类）：
 *  - 基础
 *  - 网络/RCON
 *  - 战斗/规则
 *  - 倍率
 *  - 收集/掉落
 *  - 据点
 *  - 公会
 *  - 玩家
 *  - 备份/平台
 *  - 扩展
 */

const PARAM_META = {
  // 基础
  ServerName: { type: 'text', label: '服务器名称', group: '基础', desc: '显示在客户端服务器列表中的名字' },
  ServerDescription: { type: 'text', label: '服务器描述', group: '基础' },
  AdminPassword: { type: 'text', label: '管理员密码', group: '基础', desc: '获取 RCON 管理员权限的密码' },
  ServerPassword: { type: 'text', label: '加入密码', group: '基础', desc: '玩家加入服务器需要的密码（留空=无密码）' },
  ServerPlayerMaxNum: { type: 'number', label: '最大玩家数', group: '基础', min: 1, max: 100, step: 1 },
  PublicPort: { type: 'number', label: '游戏端口', group: '基础', min: 1024, max: 65535, step: 1, desc: '与服务端启动 -port 一致' },
  PublicIP: { type: 'text', label: '公网 IP', group: '基础', desc: '显式指定社区服公网 IP' },

  // 战斗/规则
  Difficulty: { type: 'select', label: '难度', group: '战斗/规则', options: [
    { value: 'None', label: '无' },
    { value: 'Normal', label: '普通' },
    { value: 'Hard', label: '困难' },
  ]},
  DeathPenalty: { type: 'select', label: '死亡惩罚', group: '战斗/规则', options: [
    { value: 'None', label: '无' },
    { value: 'Item', label: '掉落物品' },
    { value: 'ItemAndEquipment', label: '掉落物品和装备' },
    { value: 'All', label: '掉落全部' },
  ]},
  bIsPvP: { type: 'bool', label: '启用 PvP', group: '战斗/规则' },
  bEnablePlayerToPlayerDamage: { type: 'bool', label: '玩家对玩家伤害', group: '战斗/规则' },
  bEnableFriendlyFire: { type: 'bool', label: '友军误伤', group: '战斗/规则' },
  bEnableInvaderEnemy: { type: 'bool', label: '入侵敌人事件', group: '战斗/规则' },
  bPalLost: { type: 'bool', label: '帕鲁永久消失', group: '战斗/规则', desc: '死亡时队伍内帕鲁永久消失' },
  bActiveUNKO: { type: 'bool', label: '神秘事件 bActiveUNKO', group: '战斗/规则' },
  bEnableAimAssistPad: { type: 'bool', label: '手柄瞄准辅助', group: '战斗/规则' },
  bEnableAimAssistKeyboard: { type: 'bool', label: '键鼠瞄准辅助', group: '战斗/规则' },
  bHardcore: { type: 'bool', label: '硬核模式', group: '战斗/规则', desc: '死亡后无法复活' },

  // 倍率
  ExpRate: { type: 'range', label: '经验倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalCaptureRate: { type: 'range', label: '帕鲁捕获率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalSpawnNumRate: { type: 'range', label: '帕鲁生成数量倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalDamageRateAttack: { type: 'range', label: '帕鲁攻击伤害倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalDamageRateDefense: { type: 'range', label: '帕鲁防御伤害倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PlayerDamageRateAttack: { type: 'range', label: '玩家攻击伤害倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PlayerDamageRateDefense: { type: 'range', label: '玩家承受伤害倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PlayerStomachDecreaceRate: { type: 'range', label: '玩家饱腹度下降', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PlayerStaminaDecreaceRate: { type: 'range', label: '玩家耐力下降', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PlayerAutoHPRegeneRate: { type: 'range', label: '玩家自动回血', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PlayerAutoHpRegeneRateInSleep: { type: 'range', label: '玩家睡眠回血', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalStomachDecreaceRate: { type: 'range', label: '帕鲁饱腹度下降', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalStaminaDecreaceRate: { type: 'range', label: '帕鲁耐力下降', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalAutoHPRegeneRate: { type: 'range', label: '帕鲁自动回血', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  PalAutoHpRegeneRateInSleep: { type: 'range', label: '帕鲁睡眠回血', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  BuildObjectDamageRate: { type: 'range', label: '建筑伤害倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  BuildObjectDeteriorationDamageRate: { type: 'range', label: '建筑损耗率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  CollectionDropRate: { type: 'range', label: '收集物掉落倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  CollectionObjectHpRate: { type: 'range', label: '收集物生命倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  CollectionObjectRespawnSpeedRate: { type: 'range', label: '收集物重生速度', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  EnemyDropItemRate: { type: 'range', label: '敌人掉落倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  WorkSpeedRate: { type: 'range', label: '工作速度倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  DayTimeSpeedRate: { type: 'range', label: '白天速度倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  NightTimeSpeedRate: { type: 'range', label: '夜间速度倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  ItemWeightRate: { type: 'range', label: '物品重量倍率', group: '倍率', min: 0.1, max: 20, step: 0.1 },
  SupplyDropSpan: { type: 'number', label: '空投间隔(分钟)', group: '倍率', min: 1, max: 9999 },

  // 收集/掉落
  DropItemMaxNum: { type: 'number', label: '掉落物品最大数', group: '收集/掉落', min: 0, max: 999999 },
  DropItemMaxNum_UNKO: { type: 'number', label: '掉落物品最大数(UNKO)', group: '收集/掉落', min: 0, max: 999999 },
  DropItemAliveMaxHours: { type: 'number', label: '掉落物存活(小时)', group: '收集/掉落', min: 0, max: 9999 },

  // 据点
  BaseCampMaxNum: { type: 'number', label: '基地最大数', group: '据点', min: 0, max: 1000 },
  BaseCampWorkerMaxNum: { type: 'number', label: '基地工人最大数', group: '据点', min: 1, max: 50 },
  BaseCampMaxNumInGuild: { type: 'number', label: '每公会基地数', group: '据点', min: 1, max: 10 },
  bBuildAreaLimit: { type: 'bool', label: '禁建区域限制', group: '据点' },
  MaxBuildingLimitNum: { type: 'number', label: '玩家建筑上限(0=无限)', group: '据点', min: 0, max: 99999 },

  // 公会
  GuildPlayerMaxNum: { type: 'number', label: '公会最大人数', group: '公会', min: 1, max: 100 },
  PalEggDefaultHatchingTime: { type: 'range', label: '大型蛋孵化时间(h)', group: '公会', min: 0, max: 240, step: 0.5 },
  bAutoResetGuildNoOnlinePlayers: { type: 'bool', label: '自动重置空置公会', group: '公会' },
  AutoResetGuildTimeNoOnlinePlayers: { type: 'range', label: '空置公会重置(h)', group: '公会', min: 0, max: 9999, step: 0.5 },
  bEnableDefenseOtherGuildPlayer: { type: 'bool', label: '防御其他公会玩家', group: '公会' },

  // 玩家
  bIsMultiplay: { type: 'bool', label: '多人模式', group: '玩家' },
  bIsStartLocationSelectByMap: { type: 'bool', label: '地图选点出生', group: '玩家' },
  bExistPlayerAfterLogout: { type: 'bool', label: '登出后保留玩家', group: '玩家' },
  bEnableNonLoginPenalty: { type: 'bool', label: '未登录惩罚', group: '玩家' },
  bEnableFastTravel: { type: 'bool', label: '快速旅行', group: '玩家' },
  CoopPlayerMaxNum: { type: 'number', label: '合作玩家上限', group: '玩家', min: 1, max: 32 },
  ChatPostLimitPerMinute: { type: 'number', label: '聊天频率(条/分)', group: '玩家', min: 0, max: 1000 },

  // 网络/RCON
  RCONEnabled: { type: 'bool', label: '启用 RCON', group: '网络/RCON' },
  RCONPort: { type: 'number', label: 'RCON 端口', group: '网络/RCON', min: 1, max: 65535 },
  RESTAPIEnabled: { type: 'bool', label: '启用 REST API', group: '网络/RCON' },
  RESTAPIPort: { type: 'number', label: 'REST API 端口', group: '网络/RCON', min: 1, max: 65535 },
  Region: { type: 'text', label: '区域', group: '网络/RCON' },
  bUseAuth: { type: 'bool', label: '启用平台认证', group: '网络/RCON' },
  BanListURL: { type: 'text', label: '封禁列表 URL', group: '网络/RCON' },
  AllowConnectPlatform: { type: 'text', label: '允许平台', group: '网络/RCON' },
  CrossplayPlatforms: { type: 'text', label: '跨平台列表', group: '网络/RCON' },
  bShowPlayerList: { type: 'bool', label: '显示玩家列表', group: '网络/RCON' },

  // 备份/平台
  bIsUseBackupSaveData: { type: 'bool', label: '使用备份存档', group: '备份/平台' },
  LogFormatType: { type: 'select', label: '日志格式', group: '备份/平台', options: [
    { value: 'text', label: 'Text' },
    { value: 'json', label: 'Json' },
  ]},

  // 扩展
  bAllowGlobalPalboxExport: { type: 'bool', label: '允许全局帕鲁箱导出', group: '扩展' },
  bAllowGlobalPalboxImport: { type: 'bool', label: '允许全局帕鲁箱导入', group: '扩展' },
  bInvisibleOtherGuildBaseCampAreaFX: { type: 'bool', label: '隐藏其他公会影响范围', group: '扩展' },
  bIsRandomizerPalLevelRandom: { type: 'bool', label: '完全随机帕鲁等级', group: '扩展' },
  bCharacterRecreateInHardcore: { type: 'bool', label: '硬核模式重塑角色', group: '扩展' },
  ServerReplicatePawnCullDistance: { type: 'number', label: '帕鲁同步距离(cm)', group: '扩展', min: 5000, max: 15000 },
};

function getGroups() {
  const groups = {};
  Object.keys(PARAM_META).forEach((key) => {
    const g = PARAM_META[key].group || '其他';
    if (!groups[g]) groups[g] = [];
    groups[g].push(key);
  });
  return groups;
}

const ParamEditor = {
  currentParams: {},
  meta: PARAM_META,

  init(containerId, params) {
    this.currentParams = Object.assign({}, params);
    this.render(containerId);
  },

  render(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    const groups = getGroups();
    Object.keys(groups).forEach((groupName) => {
      const groupEl = document.createElement('div');
      groupEl.className = 'param-group';
      groupEl.innerHTML = `<div class="param-group-title">${groupName}</div>`;
      const grid = document.createElement('div');
      grid.className = 'param-grid';
      groups[groupName].forEach((key) => {
        grid.appendChild(this._buildItem(key));
      });
      groupEl.appendChild(grid);
      container.appendChild(groupEl);
    });
  },

  _buildItem(key) {
    const meta = PARAM_META[key];
    if (!meta) return document.createElement('div');
    const value = this.currentParams[key];
    const wrap = document.createElement('div');
    wrap.className = 'param-item';

    const name = document.createElement('div');
    name.className = 'name';
    const tagClass = meta.type === 'bool' ? 'bool' : meta.type === 'range' || meta.type === 'number' ? 'num' : 'text';
    name.innerHTML = `<strong>${meta.label || key}</strong><span class="tag ${tagClass}">${meta.type}</span>`;
    wrap.appendChild(name);

    let input;
    if (meta.type === 'bool') {
      const row = document.createElement('div');
      row.className = 'range-row';
      const switchLabel = document.createElement('label');
      switchLabel.className = 'switch';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!value;
      cb.dataset.key = key;
      const slider = document.createElement('span');
      slider.className = 'slider';
      switchLabel.appendChild(cb);
      switchLabel.appendChild(slider);
      const val = document.createElement('span');
      val.className = 'val bool-val ' + (value ? 'on' : 'off');
      val.textContent = value ? 'ON' : 'OFF';
      cb.addEventListener('change', () => {
        val.textContent = cb.checked ? 'ON' : 'OFF';
        val.className = 'val bool-val ' + (cb.checked ? 'on' : 'off');
        this.currentParams[key] = cb.checked;
      });
      row.appendChild(switchLabel);
      row.appendChild(val);
      input = row;
    } else if (meta.type === 'range') {
      const row = document.createElement('div');
      row.className = 'range-row';
      const range = document.createElement('input');
      range.type = 'range';
      range.min = meta.min; range.max = meta.max; range.step = meta.step || 0.1;
      range.value = value;
      range.dataset.key = key;
      const val = document.createElement('span');
      val.className = 'val';
      val.textContent = value;
      const updateRangeFill = (el) => {
        const min = parseFloat(el.min), max = parseFloat(el.max);
        const v = (parseFloat(el.value) - min) / (max - min) * 100;
        el.style.background = `linear-gradient(to right, var(--primary) 0%, var(--primary) ${v}%, #ffffff ${v}%, #ffffff 100%)`;
      };
      updateRangeFill(range);
      range.addEventListener('input', () => {
        val.textContent = range.value;
        updateRangeFill(range);
        this.currentParams[key] = parseFloat(range.value);
      });
      row.appendChild(range);
      row.appendChild(val);
      input = row;
    } else if (meta.type === 'number') {
      input = document.createElement('input');
      input.type = 'number';
      if (meta.min !== undefined) input.min = meta.min;
      if (meta.max !== undefined) input.max = meta.max;
      if (meta.step !== undefined) input.step = meta.step;
      input.value = value;
      input.dataset.key = key;
    } else if (meta.type === 'select') {
      input = document.createElement('select');
      input.dataset.key = key;
      (meta.options || []).forEach((opt) => {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (String(value) === String(opt.value)) o.selected = true;
        input.appendChild(o);
      });
    } else {
      input = document.createElement('input');
      input.type = 'text';
      input.value = value === undefined || value === null ? '' : value;
      input.dataset.key = key;
    }
    wrap.appendChild(input);

    if (meta.desc) {
      const desc = document.createElement('div');
      desc.className = 'desc';
      desc.textContent = meta.desc;
      wrap.appendChild(desc);
    }
    return wrap;
  },

  collect() {
    const out = {};
    document.querySelectorAll('#paramEditor [data-key]').forEach((el) => {
      const key = el.dataset.key;
      const meta = PARAM_META[key];
      let val;
      if (meta.type === 'bool') {
        val = el.checked;
      } else if (meta.type === 'number' || meta.type === 'range') {
        val = parseFloat(el.value);
      } else {
        val = el.value;
      }
      out[key] = val;
    });
    return out;
  },

  reset(defaults) {
    this.currentParams = Object.assign({}, defaults);
    this.render('paramEditor');
  },
};

window.ParamEditor = ParamEditor;
window.PARAM_META = PARAM_META;
