/**
 * 面板主交互脚本
 * - 页面切换
 * - 服务器状态显示
 * - 启停控制
 * - 配置编辑
 * - RCON 交互
 * - 日志查看
 * - 存档备份/MOD
 */

(function () {
  // ============== 工具函数 ==============
  function $(s, root = document) { return root.querySelector(s); }
  function $$(s, root = document) { return Array.from(root.querySelectorAll(s)); }

  function toast(message, type = 'info', duration = 3000) {
    const box = $('#toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s';
      setTimeout(() => el.remove(), 200);
    }, duration);
  }

  function formatUptime(sec) {
    if (!sec || sec <= 0) return '-';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function formatSize(bytes) {
    if (!bytes) return '0 B';
    const u = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), u.length - 1);
    return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + u[i];
  }

  function formatTime(t) {
    if (!t) return '-';
    return new Date(t).toLocaleString();
  }

  // ============== 模态框 ==============
  function showModal({ title = '提示', body = '', okText = '确定', cancelText = '取消', onOk, onCancel, hideCancel = false }) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = body;
    $('#modalOk').textContent = okText;
    $('#modalCancel').textContent = cancelText;
    $('#modalCancel').style.display = hideCancel ? 'none' : '';
    $('#modalMask').style.display = 'flex';

    const close = () => { $('#modalMask').style.display = 'none'; cleanup(); };
    const cleanup = () => {
      $('#modalOk').onclick = null;
      $('#modalCancel').onclick = null;
      $('#modalClose').onclick = null;
    };
    $('#modalOk').onclick = async () => {
      try {
        if (onOk) await onOk();
        close();
      } catch (e) {
        toast(e.message, 'error');
      }
    };
    $('#modalCancel').onclick = () => { if (onCancel) onCancel(); close(); };
    $('#modalClose').onclick = close;
  }

  // ============== 页面切换 ==============
  function switchPage(page) {
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
    $$('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
    // 切换时按需刷新
    if (page === 'params') loadConfig();
    if (page === 'backup') { loadSaves(); loadBackups(); }
    if (page === 'mods') loadMods();
    if (page === 'logs') loadLogList();
    if (page === 'settings') loadRuntimeSettings();
  }

  // ============== 状态显示 ==============
  let currentStatus = null;
  function updateStatusUI(status) {
    currentStatus = status;
    if (!status) return;
    const dot = $('#stateDot');
    const text = $('#stateText');
    dot.className = `state-dot state-${status.status}`;
    text.textContent = {
      offline: '离线',
      starting: '启动中',
      running: '运行中',
      stopping: '停止中',
      crashed: '已崩溃',
    }[status.status] || status.status;

    $('#kvPid').textContent = status.pid || '-';
    $('#kvUptime').textContent = formatUptime(status.uptime);
    $('#kvMaxPlayers').textContent = (status.settings && status.settings.players) || '-';
    $('#kvPort').textContent = (status.settings && status.settings.port) || '-';

    // 系统整体 CPU / 内存（任务管理器风格）
    const sysCpu = status.sysCpu || 0;
    const sysMemUsed = status.sysMemUsed || 0;
    const sysMemTotal = status.sysMemTotal || 0;
    const sysMemPct = status.sysMemPct || 0;
    const freqGHz = ((status.sysCpuFreq || 0) / 1000).toFixed(2);
    const cores = status.sysCpuCores || 0;
    const cpuTxt = cores > 0
      ? `${sysCpu.toFixed(1)} %   ${freqGHz} GHz   ${cores} 核`
      : `${sysCpu.toFixed(1)} %`;
    $('#kvSysCpu').textContent = cpuTxt;
    $('#kvSysMem').textContent = sysMemTotal > 0
      ? `${(sysMemUsed / 1024).toFixed(1)} / ${(sysMemTotal / 1024).toFixed(1)} GB  (${sysMemPct.toFixed(1)} %)`
      : '-';

    const sysCpuBar = $('#kvSysCpuBar');
    if (sysCpuBar) {
      const cpuPct = Math.min(sysCpu, 100);
      sysCpuBar.style.width = cpuPct + '%';
      sysCpuBar.className = 'h-full transition-all duration-300 ' + (
        cpuPct >= 90 ? 'bg-red-500' :
        cpuPct >= 70 ? 'bg-amber-500' :
        'bg-emerald-500'
      );
    }
    const sysMemBar = $('#kvSysMemBar');
    if (sysMemBar) {
      const memPct = Math.min(sysMemPct, 100);
      sysMemBar.style.width = memPct + '%';
      sysMemBar.className = 'h-full transition-all duration-300 ' + (
        memPct >= 90 ? 'bg-red-500' :
        memPct >= 70 ? 'bg-amber-500' :
        'bg-sky-500'
      );
    }

    // 进程级 CPU / 内存
    const procCpu = status.cpu || 0;
    const procMem = status.memory || 0;
    const running = status.status === 'running';
    if (running) {
      // 进程 CPU 可能是多核 >100，按 cores 折算成 0-100
      const cores = status.sysCpuCores || 1;
      const procCpuNorm = Math.min(procCpu, 100);
      $('#kvProcCpu').textContent = `${procCpuNorm.toFixed(1)} %`;
      $('#kvProcMem').textContent = procMem > 0 ? `${(procMem / 1024).toFixed(2)} GB` : '-';
    } else {
      $('#kvProcCpu').textContent = '-';
      $('#kvProcMem').textContent = '-';
    }

    // 启动参数表单
    const s = status.settings || {};
    $('#optPort').value = s.port || 8211;
    $('#optPlayers').value = s.players || 32;
    $('#optPublicIp').value = s.publicIp || '';
    $('#optPublicPort').value = s.publicPort || '';
    $('#optLogFormat').value = s.logFormat || 'text';
    $('#optWorkerThreads').value = s.workerThreads || 0;
    $('#optPublicLobby').checked = !!s.publicLobby;
    $('#optUsePerf').checked = s.usePerfThreads !== false;
    $('#optNoAsync').checked = s.noAsyncLoadingThread !== false;
    $('#optUseMtDS').checked = s.useMultithreadForDS !== false;
    $('#optExtraArgs').value = s.extraArgs || '';
    $('#autoRestart').checked = !!s.autoRestart;
    $('#restartCooldown').value = s.restartCooldown || 10;
  }

  // ============== 日志显示 ==============
  const logBuffer = [];
  const MAX_LOG = 1000;

  function appendLog(entry, fromHistory = false) {
    logBuffer.push(entry);
    if (logBuffer.length > MAX_LOG) logBuffer.shift();
    if (!$('#logViewer')) return;
    const viewer = $('#logViewer');
    const line = document.createElement('span');
    line.className = 'log-line';
    const lower = (entry.line || '').toLowerCase();
    if (lower.includes('error') || lower.includes('err') || lower.includes('[err]')) {
      line.classList.add('error');
    } else if (lower.includes('warn')) {
      line.classList.add('warn');
    } else {
      line.classList.add('info');
    }
    const date = new Date(entry.ts || Date.now());
    const ts = date.toLocaleTimeString();
    line.innerHTML = `<span class="ts">${ts}</span>${escapeHtml(entry.line || '')}`;
    viewer.appendChild(line);
    viewer.appendChild(document.createTextNode('\n'));
    if ($('#logAutoScroll').checked) {
      viewer.scrollTop = viewer.scrollHeight;
    }
    if (fromHistory && logBuffer.length > 1) {
      // 保持历史补发时不抖动
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ============== 启动 / 停止 / 重启 ==============
  async function startServer() {
    try {
      $('#btnStart').disabled = true;
      const s = currentStatus && currentStatus.settings || {};
      await API.post('/server/start', {
        settingsPatch: {
          installDir: $('#installDir').value || s.installDir || '',
          port: parseInt($('#optPort').value, 10),
          players: parseInt($('#optPlayers').value, 10),
        },
      });
      toast('启动指令已发送', 'success');
    } catch (e) { toast(e.message, 'error'); }
    finally { $('#btnStart').disabled = false; }
  }
  async function stopServer() {
    showModal({
      title: '停止服务器',
      body: '<p>确认停止 PalServer 进程？</p><p class="text-xs text-slate-400">若游戏端口未释放，可能会等待数秒。</p>',
      onOk: async () => {
        try {
          await API.post('/server/stop', { force: false });
          toast('停止指令已发送', 'success');
        } catch (e) { toast(e.message, 'error'); }
      }
    });
  }
  async function restartServer() {
    showModal({
      title: '重启服务器',
      body: '<p>将停止后自动重启 PalServer，是否继续？</p>',
      onOk: async () => {
        try {
          await API.post('/server/restart', { force: false });
          toast('重启指令已发送', 'success');
        } catch (e) { toast(e.message, 'error'); }
      }
    });
  }

  // ============== 配置加载/保存 ==============
  async function loadConfig() {
    try {
      const data = await API.get('/config');
      const params = data.params || {};
      $('#cfgInfo').textContent = `来源: ${data.source || 'default'}  路径: ${data.path || '(无)'}  提示: ${data.message || ''}`;
      ParamEditor.init('paramEditor', params);
      // 检测可写性
      try {
        const w = await API.get('/config/writable');
        if (!w.writable) {
          $('#cfgInfo').textContent += `  ⚠️ ${w.reason || '不可写'}`;
          $('#btnSaveConfig').disabled = true;
          $('#btnSaveConfig').title = w.reason || '配置文件不可写';
        } else {
          $('#btnSaveConfig').disabled = false;
          $('#btnSaveConfig').title = '保存到 PalWorldSettings.ini';
        }
      } catch (_) {}
    } catch (e) {
      $('#cfgInfo').textContent = '加载失败: ' + e.message;
      toast(e.message, 'error');
    }
  }
  async function saveConfig() {
    // 先检查可写性
    let writable = true;
    try {
      const w = await API.get('/config/writable');
      writable = w.writable;
      if (!w.writable) {
        showModal({
          title: '配置文件不可写',
          body: `<div class="text-sm leading-6">原因：<strong>${escapeHtml(w.reason || '未知')}</strong><br/>路径：<code>${escapeHtml(w.path || '')}</code><br/><br/>请先停止 PalServer.exe 再保存参数，或将该目录加入反病毒白名单。</div>`,
          okText: '我知道了',
          hideCancel: true,
        });
        return;
      }
    } catch (_) {}

    showModal({
      title: '保存配置',
      body: '<p>确认将当前参数写入 PalWorldSettings.ini？<br/>原文件将自动备份为 <code>.bak</code>。</p>',
      onOk: async () => {
        try {
          const params = ParamEditor.collect();
          const r = await API.post('/config', params);
          toast('配置已保存: ' + r.path, 'success');
          // 保存后再次检查可写性
          loadConfig();
        } catch (e) {
          // 错误信息可能多行，用自定义弹窗显示
          showModal({
            title: '保存失败',
            body: `<pre class="text-xs whitespace-pre-wrap leading-5">${escapeHtml(e.message)}</pre>`,
            okText: '关闭',
            hideCancel: true,
          });
        }
      }
    });
  }
  async function resetConfig() {
    const defaults = await API.get('/config/defaults');
    ParamEditor.reset(defaults);
    toast('已恢复为默认参数', 'info');
  }

  // ============== 运行时设置 ==============
  async function loadRuntimeSettings() {
    try {
      const s = await API.get('/settings/runtime');
      if (!s) return;
      $('#installDir').value = s.installDir || '';
      $('#optPort').value = s.port || 8211;
      $('#optPlayers').value = s.players || 32;
      $('#optPublicIp').value = s.publicIp || '';
      $('#optPublicPort').value = s.publicPort || '';
      $('#optLogFormat').value = s.logFormat || 'text';
      $('#optWorkerThreads').value = s.workerThreads || 0;
      $('#optPublicLobby').checked = !!s.publicLobby;
      $('#optUsePerf').checked = s.usePerfThreads !== false;
      $('#optNoAsync').checked = s.noAsyncLoadingThread !== false;
      $('#optUseMtDS').checked = s.useMultithreadForDS !== false;
      $('#optExtraArgs').value = s.extraArgs || '';
      $('#autoRestart').checked = !!s.autoRestart;
      $('#restartCooldown').value = s.restartCooldown || 10;
    } catch (e) { toast(e.message, 'error'); }
  }
  async function saveRuntimeSettings() {
    try {
      const patch = {
        installDir: $('#installDir').value,
        port: parseInt($('#optPort').value, 10),
        players: parseInt($('#optPlayers').value, 10),
        publicIp: $('#optPublicIp').value,
        publicPort: $('#optPublicPort').value ? parseInt($('#optPublicPort').value, 10) : '',
        logFormat: $('#optLogFormat').value,
        workerThreads: parseInt($('#optWorkerThreads').value, 10) || 0,
        publicLobby: $('#optPublicLobby').checked,
        usePerfThreads: $('#optUsePerf').checked,
        noAsyncLoadingThread: $('#optNoAsync').checked,
        useMultithreadForDS: $('#optUseMtDS').checked,
        extraArgs: $('#optExtraArgs').value,
        autoRestart: $('#autoRestart').checked,
        restartCooldown: parseInt($('#restartCooldown').value, 10) || 10,
      };
      const s = await API.post('/settings/runtime', patch);
      toast('运行时设置已保存', 'success');
      currentStatus = Object.assign({}, currentStatus, { settings: s });
      updateStatusUI(currentStatus);
      // 同时检测可执行文件
      await detectInstallPath();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function detectInstallPath() {
    try {
      const dir = $('#installDir').value.trim();
      if (!dir) {
        const auto = await API.get('/install-dir/detect');
        if (auto) $('#installDir').value = auto;
      }
      await refreshInstallInfo();
    } catch (e) { /* ignore */ }
  }
  async function refreshInstallInfo() {
    try {
      const status = await API.get('/status');
      updateStatusUI(status);
    } catch (_) {}
  }

  // ============== RCON ==============
  let rconConfig = null;
  async function loadRconConfig() {
    try {
      rconConfig = await API.get('/settings/rcon');
      $('#rconHost').value = rconConfig.host || '127.0.0.1';
      $('#rconPort').value = rconConfig.port || 25575;
      $('#rconPassword').value = rconConfig.password || '';
    } catch (_) {}
  }
  async function saveRconConfig() {
    try {
      rconConfig = await API.post('/settings/rcon', {
        host: $('#rconHost').value,
        port: parseInt($('#rconPort').value, 10),
        password: $('#rconPassword').value,
        enabled: true,
      });
      toast('RCON 配置已保存', 'success');
    } catch (e) { toast(e.message, 'error'); }
  }
  async function rconConnect() {
    try {
      await saveRconConfig();
      const r = await API.post('/rcon/connect');
      $('#rconState').textContent = r.connected ? '已连接' : '未连接';
      toast(r.connected ? 'RCON 已连接' : '连接失败', r.connected ? 'success' : 'error');
    } catch (e) { toast(e.message, 'error'); }
  }
  async function rconDisconnect() {
    try {
      await API.post('/rcon/disconnect');
      $('#rconState').textContent = '未连接';
      toast('已断开', 'info');
    } catch (e) { toast(e.message, 'error'); }
  }
  function rconAppendOutput(text) {
    const box = $('#rconOutput');
    box.textContent += `[${new Date().toLocaleTimeString()}] ${text}\n`;
    box.scrollTop = box.scrollHeight;
  }
  async function rconExec(cmd) {
    if (!cmd) return;
    try {
      const out = await API.post('/rcon/exec', { command: cmd });
      rconAppendOutput('> ' + cmd);
      rconAppendOutput(out || '(空响应)');
    } catch (e) {
      rconAppendOutput('> ' + cmd);
      rconAppendOutput('[ERROR] ' + e.message);
      toast(e.message, 'error');
    }
  }
  async function announceAction() {
    showModal({
      title: '全服广播',
      body: `<div class="form-row"><label>广播内容（将以"小明："为前缀）</label><input type="text" class="form-control" id="announceText" placeholder="要广播给全服的消息" /></div>`,
      onOk: async () => {
        const text = $('#announceText').value.trim();
        if (!text) throw new Error('内容不能为空');
        await API.post('/rcon/announce', { message: text });
        toast('广播已发送', 'success');
      },
    });
  }
  async function kickAction() {
    showModal({
      title: '踢出玩家',
      body: `<div class="form-row"><label>玩家 UserID</label><input type="text" class="form-control" id="kickUserId" placeholder="可填 userId 或 name" /></div>
             <div class="form-row"><label>原因（可选）</label><input type="text" class="form-control" id="kickMsg" /></div>`,
      onOk: async () => {
        const u = $('#kickUserId').value.trim();
        const m = $('#kickMsg').value.trim();
        if (!u) throw new Error('请输入玩家 ID');
        await rconExec(`KickPlayer ${u} ${m}`.trim());
      },
    });
  }
  async function shutdownAction() {
    showModal({
      title: '倒计时关服',
      body: `<div class="form-row"><label>延迟秒数</label><input type="number" class="form-control" id="shutWait" value="30" min="5" max="600" /></div>
             <div class="form-row"><label>广播内容（可选）</label><input type="text" class="form-control" id="shutMsg" placeholder="服务器将在 N 秒后关闭" /></div>`,
      onOk: async () => {
        const w = parseInt($('#shutWait').value, 10) || 30;
        const m = $('#shutMsg').value.trim();
        await rconExec(`Shutdown ${w} ${m}`.trim());
      },
    });
  }
  async function backupAction() {
    try {
      const r = await API.post('/backups', { name: $('#backupName').value });
      toast('备份已创建: ' + (r.name || r.id), 'success');
      loadBackups();
    } catch (e) { toast(e.message, 'error'); }
  }

  // ============== 存档 ==============
  async function loadSaves() {
    try {
      const list = await API.get('/saves');
      const box = $('#savesList');
      box.innerHTML = '';
      if (!list.length) {
        box.innerHTML = '<div class="text-sm text-slate-400 col-span-full">暂无存档，请先启动一次服务端。</div>';
        return;
      }
      list.forEach((s) => {
        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-title">${escapeHtml(s.id)} <span class="badge ${s.hasLevel ? 'badge-on' : 'badge-off'}">${s.hasLevel ? '有 Level' : '缺 Level'}</span></div>
          <div class="item-meta">玩家: ${s.playerCount}  |  WorldOption: ${s.hasWorldOption ? '有' : '无'}  |  ${formatTime(s.modified)}</div>
          <div class="item-actions">
            <button class="btn btn-sm btn-primary" data-act="backup-this" data-id="${s.id}">📦 备份此存档</button>
          </div>
        `;
        box.appendChild(card);
      });
      box.querySelectorAll('[data-act="backup-this"]').forEach((b) => {
        b.onclick = () => API.post('/backups', { name: 'backup-' + b.dataset.id }).then(() => { toast('备份已创建', 'success'); loadBackups(); }).catch((e) => toast(e.message, 'error'));
      });
    } catch (e) { toast(e.message, 'error'); }
  }
  async function loadBackups() {
    try {
      const list = await API.get('/backups');
      const box = $('#backupList');
      box.innerHTML = '';
      if (!list.length) {
        box.innerHTML = '<div class="text-sm text-slate-400 col-span-full">暂无备份</div>';
        return;
      }
      list.forEach((b) => {
        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-title">${escapeHtml(b.name)}</div>
          <div class="item-meta">存档: ${escapeHtml(b.saveId || '-')}<br/>时间: ${formatTime(b.createdAt)}<br/>${escapeHtml(b.note || '')}</div>
          <div class="item-actions">
            <button class="btn btn-sm btn-primary" data-act="restore" data-id="${b.id}">恢复</button>
            <button class="btn btn-sm btn-danger" data-act="delete" data-id="${b.id}">删除</button>
          </div>
        `;
        box.appendChild(card);
      });
      box.querySelectorAll('[data-act="restore"]').forEach((b) => {
        b.onclick = () => showModal({
          title: '恢复存档',
          body: '<p>恢复操作将覆盖当前同名存档。是否继续？</p>',
          onOk: async () => {
            try {
              await API.post('/backups/' + b.dataset.id + '/restore', { force: true });
              toast('已恢复', 'success');
            } catch (e) { toast(e.message, 'error'); }
          }
        });
      });
      box.querySelectorAll('[data-act="delete"]').forEach((b) => {
        b.onclick = () => showModal({
          title: '删除备份',
          body: '<p>确认删除该备份？</p>',
          onOk: async () => {
            try { await API.delete('/backups/' + b.dataset.id); toast('已删除', 'success'); loadBackups(); }
            catch (e) { toast(e.message, 'error'); }
          }
        });
      });
    } catch (e) { toast(e.message, 'error'); }
  }

  // ============== MOD ==============
  async function loadMods() {
    try {
      const list = await API.get('/mods');
      const box = $('#modList');
      box.innerHTML = '';
      if (!list.length) {
        box.innerHTML = '<div class="text-sm text-slate-400 col-span-full">未安装任何 MOD</div>';
        return;
      }
      list.forEach((m) => {
        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-title">${escapeHtml(m.name)} <span class="badge ${m.enabled ? 'badge-on' : 'badge-off'}">${m.enabled ? '已启用' : '已禁用'}</span></div>
          <div class="item-meta">文件: ${m.fileCount} 个  |  ${formatTime(m.modified)}</div>
          <div class="item-actions">
            ${m.enabled
              ? `<button class="btn btn-sm btn-warning" data-act="disable" data-name="${escapeHtml(m.name)}">禁用</button>`
              : `<button class="btn btn-sm btn-primary" data-act="enable" data-name="${escapeHtml(m.name)}">启用</button>`}
            <button class="btn btn-sm btn-danger" data-act="del" data-name="${escapeHtml(m.name)}">删除</button>
          </div>
        `;
        box.appendChild(card);
      });
      box.querySelectorAll('[data-act="enable"]').forEach((b) => {
        b.onclick = async () => { try { await API.post('/mods/' + encodeURIComponent(b.dataset.name) + '/enable'); toast('已启用', 'success'); loadMods(); } catch (e) { toast(e.message, 'error'); } };
      });
      box.querySelectorAll('[data-act="disable"]').forEach((b) => {
        b.onclick = async () => { try { await API.post('/mods/' + encodeURIComponent(b.dataset.name) + '/disable'); toast('已禁用', 'success'); loadMods(); } catch (e) { toast(e.message, 'error'); } };
      });
      box.querySelectorAll('[data-act="del"]').forEach((b) => {
        b.onclick = () => showModal({
          title: '删除 MOD',
          body: `<p>确认删除 MOD "${escapeHtml(b.dataset.name)}"？</p>`,
          onOk: async () => {
            try { await API.delete('/mods/' + encodeURIComponent(b.dataset.name)); toast('已删除', 'success'); loadMods(); }
            catch (e) { toast(e.message, 'error'); }
          }
        });
      });
    } catch (e) { toast(e.message, 'error'); }
  }

  // ============== 日志 ==============
  async function loadLogList() {
    try {
      const list = await API.get('/logs');
      const sel = $('#logFileSelect');
      sel.innerHTML = '';
      list.forEach((f) => {
        const o = document.createElement('option');
        o.value = f; o.textContent = f;
        sel.appendChild(o);
      });
      if (list.length > 0) {
        sel.value = list[0];
        loadLogContent();
      }
    } catch (e) { /* ignore */ }
  }
  async function loadLogContent() {
    try {
      const file = $('#logFileSelect').value;
      if (!file) return;
      const maxLines = parseInt($('#logMaxLines').value, 10) || 500;
      const r = await API.get('/logs/' + encodeURIComponent(file), { maxLines });
      $('#logContentViewer').textContent = r.content || '';
    } catch (e) { toast(e.message, 'error'); }
  }
  async function clearLog() {
    showModal({
      title: '清空当前日志',
      body: '<p>确认清空该日志文件？</p>',
      onOk: async () => {
        try {
          const file = $('#logFileSelect').value;
          if (!file) return;
          await API.delete('/logs/' + encodeURIComponent(file));
          toast('已清空', 'success');
          loadLogContent();
        } catch (e) { toast(e.message, 'error'); }
      }
    });
  }

  // ============== 事件绑定 ==============
  function bindEvents() {
    // 页面切换
    $$('.nav-item').forEach((b) => b.addEventListener('click', () => switchPage(b.dataset.page)));

    // 服务器控制
    $('#btnStart').addEventListener('click', startServer);
    $('#btnStop').addEventListener('click', stopServer);
    $('#btnRestart').addEventListener('click', restartServer);
    $('#btnSaveInstall').addEventListener('click', saveRuntimeSettings);
    $('#btnDetect').addEventListener('click', detectInstallPath);

    // 快捷操作
    $$('.quick-card').forEach((c) => c.addEventListener('click', () => {
      const act = c.dataset.action;
      if (act === 'announce') announceAction();
      else if (act === 'save') rconExec('Save');
      else if (act === 'backup') backupAction();
      else if (act === 'shutdown') shutdownAction();
    }));

    // 日志
    $('#btnClearLog').addEventListener('click', () => { $('#logViewer').innerHTML = ''; logBuffer.length = 0; });

    // 配置
    $('#btnLoadConfig').addEventListener('click', loadConfig);
    $('#btnResetConfig').addEventListener('click', resetConfig);
    $('#btnSaveConfig').addEventListener('click', saveConfig);

    // 设置
    $('#btnSaveRunSettings').addEventListener('click', saveRuntimeSettings);
    $('#btnReloadRunSettings').addEventListener('click', loadRuntimeSettings);

    // RCON
    $('#btnRconConnect').addEventListener('click', rconConnect);
    $('#btnRconDisconnect').addEventListener('click', rconDisconnect);
    $('#btnRconSaveCfg').addEventListener('click', saveRconConfig);
    $('#btnRconSend').addEventListener('click', () => {
      const v = $('#rconCustomCmd').value.trim();
      if (v) { rconExec(v); $('#rconCustomCmd').value = ''; }
    });
    $$('button[data-cmd]').forEach((b) => {
      b.addEventListener('click', () => {
        const cmd = b.dataset.cmd;
        if (cmd === 'announce') announceAction();
        else if (cmd === 'kick') kickAction();
        else rconExec(cmd);
      });
    });

    // 存档
    $('#btnCreateBackup').addEventListener('click', backupAction);
    $('#btnRefreshBackups').addEventListener('click', loadBackups);

    // 定时任务
    initScheduleUI();

    // MOD
    $('#modUploadForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const r = await API.upload('/mods/install', fd);
        toast('安装成功: ' + r.name, 'success');
        e.target.reset();
        loadMods();
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#btnRefreshMods').addEventListener('click', loadMods);

    // 历史日志
    $('#btnRefreshLogs').addEventListener('click', loadLogList);
    $('#btnClearSelectedLog').addEventListener('click', clearLog);
    $('#logFileSelect').addEventListener('change', loadLogContent);
    $('#logMaxLines').addEventListener('change', loadLogContent);
  }

  // ============== 初始化 ==============
  async function init() {
    bindEvents();
    SocketClient.init();
    SocketClient.on('log', appendLog);
    SocketClient.on('status', updateStatusUI);
    SocketClient.on('config', (cfg) => {
      if (cfg && cfg.params) ParamEditor.init('paramEditor', cfg.params);
    });
    SocketClient.on('disconnect', () => { $('#stateText').textContent = '面板已断开'; });

    // 初始状态
    try {
      const status = await API.get('/status');
      updateStatusUI(status);
    } catch (e) { toast(e.message, 'error'); }
    await loadRuntimeSettings();
    await loadRconConfig();
    // 默认进入仪表盘
    switchPage('dashboard');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

/* ============================================================
 *  定时任务 / 系统安全  UI
 * ============================================================ */
async function initScheduleUI() {
  const $ = (id) => document.getElementById(id);

  async function load() {
    try {
      const r = await API.get('/schedule');
      if (!r) return;
      const { schedule, memoryGuard } = r;
      $('schedDailyEnabled').checked = !!schedule.enabled;
      $('schedHour').value = schedule.hour;
      $('schedMinute').value = schedule.minute;
      $('schedLead').value = (schedule.leadMinutes || [5, 1]).join(',');

      $('schedMemEnabled').checked = !!memoryGuard.enabled;
      $('schedMemThreshold').value = memoryGuard.threshold;
      $('schedMemDebounce').value = memoryGuard.debounceSec;

      // 状态展示
      const parts = [];
      if (schedule.enabled) {
        const next = schedule.nextRunAt ? new Date(schedule.nextRunAt) : null;
        const min = schedule.nextRunIn != null ? Math.round(schedule.nextRunIn / 60) : null;
        parts.push(`每日 ${pad2(schedule.hour)}:${pad2(schedule.minute)} 重启${next ? `（下次 ${next.toLocaleString()}, 约 ${min} 分钟后）` : ''}`);
      }
      if (memoryGuard.enabled) {
        parts.push(`内存 ≥ ${memoryGuard.threshold}% 持续 ${memoryGuard.debounceSec}s 触发（当前 ${memoryGuard.currentUsage || 0}%）`);
      }
      $('scheduleStatus').textContent = parts.length ? parts.join('  |  ') : '未启用任何任务';

      if (schedule.enabled && schedule.nextRunAt) {
        const next = new Date(schedule.nextRunAt);
        $('schedDailyInfo').textContent = `下次执行：${next.toLocaleString()}（约 ${Math.round(schedule.nextRunIn / 60)} 分钟后）`;
      } else {
        $('schedDailyInfo').textContent = '未启用';
      }
      $('schedMemInfo').textContent = memoryGuard.enabled
        ? `当前系统内存 ${memoryGuard.currentUsage || 0}% / 阈值 ${memoryGuard.threshold}%`
        : '未启用';
    } catch (e) {
      console.warn('加载定时任务配置失败', e);
    }
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function parseLead(v) {
    return String(v || '')
      .split(/[,，\s]+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 60)
      .sort((a, b) => b - a);
  }

  $('btnSaveSchedule').addEventListener('click', async () => {
    try {
      const body = {
        schedule: {
          enabled: $('schedDailyEnabled').checked,
          hour: parseInt($('schedHour').value, 10) || 0,
          minute: parseInt($('schedMinute').value, 10) || 0,
          leadMinutes: parseLead($('schedLead').value),
        },
        memoryGuard: {
          enabled: $('schedMemEnabled').checked,
          threshold: parseInt($('schedMemThreshold').value, 10) || 90,
          debounceSec: parseInt($('schedMemDebounce').value, 10) || 10,
          leadMinutes: parseLead($('schedLead').value),
        },
      };
      await API.post('/schedule', body);
      toast('定时任务配置已保存', 'success');
      load();
    } catch (e) {
      toast('保存失败: ' + e.message, 'error');
    }
  });

  $('btnTriggerSchedule').addEventListener('click', async () => {
    showModal({
      title: '立即执行带公告的重启',
      body: `<div class="form-row">
        <p class="text-sm text-slate-600 mb-2">将以当前配置的"提前公告"时间发公告后重启 PalServer。是否继续？</p>
        <label class="text-sm">输入确认文字 <code>CONFIRM</code> 以启用：</label>
        <input type="text" class="form-control mt-1" id="schedConfirm" placeholder="输入 CONFIRM" />
      </div>`,
      onOk: async () => {
        const c = ($('schedConfirm').value || '').trim();
        if (c !== 'CONFIRM') throw new Error('请输入 CONFIRM 确认');
        await API.post('/schedule/trigger', { reason: '手动触发', leadMinutes: parseLead($('schedLead').value) });
        toast('已启动带公告的重启流程', 'success');
      },
    });
  });

  // 初次加载 + 每 5 秒刷新状态
  load();
  setInterval(load, 5000);

  // 窗口控制（Electron 模式）
  if (window.electronAPI) {
    const btnMinimize = $('btnMinimize');
    const btnClose = $('btnClose');
    if (btnMinimize) {
      btnMinimize.addEventListener('click', () => {
        window.electronAPI.minimizeWindow();
      });
    }
    if (btnClose) {
      btnClose.addEventListener('click', () => {
        window.electronAPI.closeWindow();
      });
    }
  }
}
