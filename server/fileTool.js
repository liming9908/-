/**
 * 文件工具模块
 *  - 存档备份/恢复
 *  - MOD 文件夹管理
 *  - 日志读取
 */

const path = require('path');
const fs = require('fs-extra');
const { promisify } = require('util');
const stream = require('stream');
const pipeline = promisify(stream.pipeline);

let _rootDir = null;
const BACKUP_DIR = () => path.join(_rootDir, 'backups');
const MOD_DIR = () => path.join(_rootDir, 'mods');
const LOG_DIR = () => path.join(_rootDir, 'logs');
const RUNTIME_DIR = () => path.join(_rootDir, 'runtime');

function init(opts = {}) {
  _rootDir = opts.rootDir;
  fs.ensureDirSync(BACKUP_DIR());
  fs.ensureDirSync(MOD_DIR());
  fs.ensureDirSync(LOG_DIR());
}

function getInstallDir() {
  try {
    const file = path.join(RUNTIME_DIR(), 'settings.json');
    if (fs.existsSync(file)) {
      const data = fs.readJsonSync(file);
      return data.installDir || '';
    }
  } catch (_) {}
  return '';
}

function getSavesRoot() {
  const installDir = getInstallDir();
  if (!installDir) return null;
  const rel = process.platform === 'win32'
    ? 'Pal\\Saved\\SaveGames'
    : 'Pal/Saved/SaveGames';
  return path.join(installDir, rel);
}

// ---------------- 存档备份 ----------------

async function listBackups() {
  if (!fs.existsSync(BACKUP_DIR())) return [];
  const entries = await fs.readdir(BACKUP_DIR(), { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (e.isDirectory()) {
      const metaFile = path.join(BACKUP_DIR(), e.name, 'meta.json');
      let meta = {};
      if (fs.existsSync(metaFile)) {
        try { meta = await fs.readJson(metaFile); } catch (_) {}
      }
      const stat = await fs.stat(path.join(BACKUP_DIR(), e.name));
      list.push({
        id: e.name,
        name: meta.name || e.name,
        saveId: meta.saveId || '',
        size: stat.size,
        createdAt: meta.createdAt || stat.mtime,
        note: meta.note || '',
      });
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

async function createBackup(opts = {}) {
  const savesRoot = getSavesRoot();
  if (!savesRoot || !fs.existsSync(savesRoot)) {
    throw new Error('未配置幻兽帕鲁安装目录或 SaveGames 目录不存在');
  }
  // 找出当前激活存档（最近修改的）
  const saves = await fs.readdir(savesRoot, { withFileTypes: true });
  const candidates = [];
  for (const s of saves) {
    if (!s.isDirectory()) continue;
    const full = path.join(savesRoot, s.name);
    const stat = await fs.stat(full);
    candidates.push({ name: s.name, full, mtime: stat.mtime });
  }
  if (candidates.length === 0) throw new Error('未找到任何存档');
  candidates.sort((a, b) => b.mtime - a.mtime);
  const target = candidates[0];

  const id = `${Date.now()}_${target.name}`;
  const dest = path.join(BACKUP_DIR(), id);
  await fs.ensureDir(dest);
  await fs.copy(target.full, path.join(dest, target.name));

  const meta = {
    name: opts.name || `backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`,
    saveId: target.name,
    createdAt: new Date().toISOString(),
    note: opts.note || '',
  };
  await fs.writeJson(path.join(dest, 'meta.json'), meta, { spaces: 2 });
  return { id, ...meta };
}

async function deleteBackup(id) {
  const p = path.join(BACKUP_DIR(), id);
  if (!fs.existsSync(p)) throw new Error('备份不存在');
  await fs.remove(p);
  return { deleted: true, id };
}

/**
 * 恢复备份：将备份内容写回 SaveGames/<id>
 * 注意：恢复会覆盖当前同名存档
 */
async function restoreBackup(id, opts = {}) {
  const src = path.join(BACKUP_DIR(), id);
  if (!fs.existsSync(src)) throw new Error('备份不存在');
  const savesRoot = getSavesRoot();
  if (!savesRoot) throw new Error('未配置幻兽帕鲁安装目录');

  const entries = await fs.readdir(src, { withFileTypes: true });
  const dirs = entries.filter((e) => e.isDirectory() && e.name !== 'meta.json');
  if (dirs.length !== 1) throw new Error('备份结构异常');
  const saveName = dirs[0].name;
  const destDir = path.join(savesRoot, saveName);
  if (fs.existsSync(destDir) && !opts.force) {
    throw new Error(`目标存档已存在：${saveName}，如需覆盖请使用 force=true`);
  }
  if (fs.existsSync(destDir)) await fs.remove(destDir);
  await fs.copy(path.join(src, saveName), destDir);
  return { restored: true, saveId: saveName };
}

// ---------------- MOD 管理 ----------------

async function listMods() {
  if (!fs.existsSync(MOD_DIR())) return [];
  const entries = await fs.readdir(MOD_DIR(), { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (e.isDirectory()) {
      const disabledPath = path.join(MOD_DIR(), e.name, '.disabled');
      const stat = await fs.stat(path.join(MOD_DIR(), e.name));
      const files = await fs.readdir(path.join(MOD_DIR(), e.name));
      list.push({
        name: e.name,
        enabled: !fs.existsSync(disabledPath),
        size: stat.size,
        fileCount: files.length,
        modified: stat.mtime,
        files: files.slice(0, 50),
      });
    }
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

async function enableMod(name) {
  const flag = path.join(MOD_DIR(), name, '.disabled');
  if (fs.existsSync(flag)) await fs.remove(flag);
  return { name, enabled: true };
}

async function disableMod(name) {
  const flag = path.join(MOD_DIR(), name, '.disabled');
  await fs.ensureFile(flag);
  return { name, enabled: false };
}

async function deleteMod(name) {
  const p = path.join(MOD_DIR(), name);
  if (!fs.existsSync(p)) throw new Error('MOD 不存在');
  await fs.remove(p);
  return { deleted: true, name };
}

async function installModFromZip(zipPath, modName) {
  // 简单调用 unzip（如系统可用）；否则提示用户手动解压
  // 这里采用 adm-zip 替代会更稳健，但避免引入额外依赖，尝试用系统 unzip
  const { exec } = require('child_process');
  const dest = path.join(MOD_DIR(), modName);
  await fs.ensureDir(dest);

  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      // powershell Expand-Archive
      const psCmd = `Expand-Archive -Path "${zipPath}" -DestinationPath "${dest}" -Force`;
      exec(`powershell -NoProfile -Command "${psCmd}"`, (err) => {
        if (err) return reject(new Error('解压失败，请确认系统已安装解压工具或使用 7zip: ' + err.message));
        resolve({ installed: true, name: modName });
      });
    } else {
      exec(`unzip -o "${zipPath}" -d "${dest}"`, (err) => {
        if (err) return reject(new Error('解压失败，请确认已安装 unzip: ' + err.message));
        resolve({ installed: true, name: modName });
      });
    }
  });
}

// ---------------- 日志读取 ----------------

async function listLogs() {
  if (!fs.existsSync(LOG_DIR())) return [];
  const entries = await fs.readdir(LOG_DIR());
  return entries.filter((f) => f.endsWith('.log')).sort().reverse();
}

async function readLog(filename, maxLines = 500) {
  const file = path.join(LOG_DIR(), filename);
  if (!fs.existsSync(file)) throw new Error('日志不存在');
  const stat = await fs.stat(file);
  if (stat.size <= 1.5 * 1024 * 1024) {
    const content = await fs.readFile(file, 'utf8');
    const lines = content.split(/\r?\n/);
    return lines.slice(-maxLines).join('\n');
  }
  // 大文件：仅读取最后 ~1.5MB
  const fd = await fs.open(file, 'r');
  try {
    const start = Math.max(0, stat.size - 1.5 * 1024 * 1024);
    const buf = Buffer.alloc(stat.size - start);
    await fd.read(buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split(/\r?\n/);
    return lines.slice(-maxLines).join('\n');
  } finally {
    await fd.close();
  }
}

async function clearLog(filename) {
  const file = path.join(LOG_DIR(), filename);
  if (!fs.existsSync(file)) throw new Error('日志不存在');
  await fs.writeFile(file, '');
  return { cleared: true };
}

module.exports = {
  init,
  listBackups,
  createBackup,
  deleteBackup,
  restoreBackup,
  listMods,
  enableMod,
  disableMod,
  deleteMod,
  installModFromZip,
  listLogs,
  readLog,
  clearLog,
};
