import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas as QRCode } from 'qrcode.react';
import {
  Activity, AlertTriangle, ArrowDownToLine, Check, ChevronDown, CircleHelp, Clapperboard, Cloud, Cpu, Download,
  FileKey2, Gamepad2, Gauge, HardDrive, KeyRound, Laptop, Link2, LoaderCircle, LockKeyhole,
  LogOut, Logs, Menu, MonitorCog, Network, Pause, Play, Plus, RefreshCw, RotateCcw, ScanLine, Settings2,
  ShieldCheck, Smartphone, Square, Trash2, Upload, Wifi, X,
} from 'lucide-react';

const initialState = { model: null, modelApi: { running: false, port: 18787, info: null }, bridge: { running: false }, session: { state: 'stopped', mode: null, armed: false }, logs: [], devices: [] };
const fmtBytes = (bytes = 0) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e3).toFixed(0)} KB`;
const fmtTime = (value) => value ? new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value)) : '--';
const fmtDateTime = (value) => value ? new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value)) : '--';
const fmtDuration = (ms) => { if (ms === null || ms === undefined) return '—'; const total = Math.max(0, Math.round(Number(ms) / 1000)); return `${Math.floor(total / 60)}分${String(total % 60).padStart(2, '0')}秒`; };
const stateLabel = (value) => ({ stopped: '已停止', 'dry-run': '演练模式', armed: '待启动', running: '真实执行中', paused: '已暂停', needs_attention: '需要检查' }[value] || value || '未知');
const statusTone = (value) => value === 'running' || value === 'dry-run' ? 'good' : value === 'needs_attention' ? 'bad' : value === 'armed' ? 'warn' : 'neutral';

function api(path, { token, body, method = body ? 'POST' : 'GET' } = {}) {
  const base = window.client?.desktop ? '' : localStorage.getItem('alphaark-gateway-base') || location.origin;
  const target = base ? `${base.replace(/\/$/, '')}${path}` : path;
  return fetch(target, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then(async (response) => {
    let payload;
    try { payload = await response.json(); } catch { payload = {}; }
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    return payload;
  });
}

export default function App() {
  const desktop = !!window.client?.desktop;
  const [token, setToken] = useState('');
  const [gatewayBase, setGatewayBase] = useState(() => window.client?.desktop ? '' : localStorage.getItem('alphaark-gateway-base') || (location.protocol.startsWith('http') ? location.origin : ''));
  const [pairCode, setPairCode] = useState('');
  const [pairName, setPairName] = useState('手机 Companion');
  const [pairing, setPairing] = useState(false);
  const [state, setState] = useState(initialState);
  const [models, setModels] = useState([]);
  const [settings, setSettings] = useState({ channel: 'http', hubUrl: 'http://127.0.0.1:8765', apiPort: 18787, gatewayPort: 18778, lanEnabled: false, spRepo: '', modelRepoRoot: '', hubRoot: '', tlsKeyPath: '', tlsCertPath: '', akLiveRecordsDir: '' });
  const [pairingLink, setPairingLink] = useState('');
  const [tab, setTabState] = useState(() => {
    const saved = localStorage.getItem('alphaark-tab') || 'overview';
    return (!desktop && saved === 'settings') || !['overview', 'models', 'session', 'aklive', 'logs', 'settings'].includes(saved) ? 'overview' : saved;
  });
  const [mobileMenu, setMobileMenu] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');
  const [confirmLive, setConfirmLive] = useState(false);
  const [modelForm, setModelForm] = useState({ name: '', version: '', sourcePath: '', notes: '' });
  const [newModelOpen, setNewModelOpen] = useState(false);
  const [inspections, setInspections] = useState({});
  const [discovered, setDiscovered] = useState([]);
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [logLevel, setLogLevel] = useState('all');
  const [akLive, setAkLive] = useState({ detected: false, count: 0, latest: null, recent: [] });
  const tokenRef = useRef('');

  const run = useCallback(async (label, action) => {
    setBusy(label); setError('');
    try { const result = await action(); setNotice({ text: `${label}完成`, tone: 'good' }); return result; }
    catch (reason) { setError(reason.message || String(reason)); setNotice({ text: reason.message || String(reason), tone: 'bad' }); }
    finally { setBusy(''); }
  }, []);

  const refresh = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const [nextState, nextModels, nextAkLive] = await Promise.all([api('/api/status', { token: tokenRef.current }), api('/api/models', { token: tokenRef.current }), api('/api/aklive', { token: tokenRef.current })]);
      setState(nextState); setModels(nextModels.models || []); setAkLive(nextAkLive || { detected: false, count: 0, latest: null, recent: [] });
      if (desktop) {
        const nextSettings = await api('/api/settings', { token: tokenRef.current });
        setSettings((old) => ({ ...old, ...nextSettings }));
      }
      setLinkError('');
    } catch (reason) {
      setLinkError(String(reason.message || reason));
      if (String(reason.message || '').includes('token')) { localStorage.removeItem('alphaark-device-token'); setToken(''); tokenRef.current = ''; }
    }
  }, [desktop]);

  const selectTab = useCallback((next) => {
    setTabState(next);
    localStorage.setItem('alphaark-tab', next);
    setMobileMenu(false);
  }, []);

  const disconnect = useCallback(() => {
    setError(''); setNotice(null); setLinkError('');
    if (desktop) {
      tokenRef.current = '';
      setToken('');
      void window.client?.getLocalToken().then((local) => { if (local) { tokenRef.current = local; setToken(local); } });
      return;
    }
    localStorage.removeItem('alphaark-device-token');
    tokenRef.current = '';
    setToken('');
    setState(initialState); setModels([]); setDiscovered([]);
  }, [desktop]);

  const loadDiscovered = useCallback(async (silent = false) => {
    if (!desktop || !tokenRef.current) return;
    setDiscoverBusy(true);
    try {
      const data = await api('/api/models/discover', { token: tokenRef.current });
      setDiscovered(data.candidates || []);
    } catch (reason) {
      if (!silent) setError(reason.message || String(reason));
    } finally { setDiscoverBusy(false); }
  }, [desktop]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const code = hashParams.get('pair');
      const host = hashParams.get('host');
      if (host && !desktop) {
        setGatewayBase(host.replace(/\/$/, ''));
        localStorage.setItem('alphaark-gateway-base', host.replace(/\/$/, ''));
      }
      if (code && !desktop) {
        setPairCode(code);
        history.replaceState(null, '', `${location.pathname}${location.search}#pair`);
        return;
      }
      const local = desktop ? await window.client.getLocalToken() : '';
      const saved = local || localStorage.getItem('alphaark-device-token') || '';
      if (!cancelled && saved) { tokenRef.current = saved; setToken(saved); }
    }
    boot();
    return () => { cancelled = true; };
  }, [desktop]);

  useEffect(() => {
    if (!token) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, [token, refresh]);

  useEffect(() => {
    if (tab === 'models' && token && desktop) void loadDiscovered();
  }, [tab, token, desktop, loadDiscovered]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [notice]);

  const doPair = async () => {
    setPairing(true); setError('');
    try {
      const normalizedBase = gatewayBase.trim().replace(/\/$/, '');
      if (!desktop && !/^https:\/\//i.test(normalizedBase)) throw new Error('请输入 PC 显示的 HTTPS Gateway 地址');
      if (!desktop) localStorage.setItem('alphaark-gateway-base', normalizedBase);
      const result = await api('/api/pair', { body: { code: pairCode.trim(), name: pairName } });
      localStorage.setItem('alphaark-device-token', result.token);
      tokenRef.current = result.token; setToken(result.token); setPairCode('');
      setNotice({ text: `已连接到 PC：${result.device.name}`, tone: 'good' });
    } catch (reason) { setError(reason.message); }
    finally { setPairing(false); }
  };

  const doAction = async (label, path, body) => run(label, async () => { const result = await api(path, { token, body }); await refresh(); return result; });
  const active = state.model;
  const activeCheck = inspections[active?.id];
  const localUrl = desktop ? `http://127.0.0.1:${settings.gatewayPort || 18778}` : location.origin;
  const hostInfo = state.modelApi?.info;
  const compatible = hostInfo?.wire === 1 && hostInfo?.net?.dyn === hostInfo?.DYN;
  const logCounts = useMemo(() => {
    const logs = state.logs || [];
    return { all: logs.length, attention: logs.filter((entry) => entry.level === 'warn' || entry.level === 'error').length, error: logs.filter((entry) => entry.level === 'error').length };
  }, [state.logs]);
  const visibleLogs = useMemo(() => {
    const logs = (state.logs || []).slice().reverse();
    if (logLevel === 'error') return logs.filter((entry) => entry.level === 'error');
    if (logLevel === 'attention') return logs.filter((entry) => entry.level === 'warn' || entry.level === 'error');
    return logs;
  }, [state.logs, logLevel]);

  const handleImport = async () => {
    if (!modelForm.sourcePath) return setError('请选择一个模型权重文件');
    const profile = await run('导入模型', () => api('/api/models/import', { token, body: modelForm }));
    if (profile?.model) {
      setNewModelOpen(false); setModelForm({ name: '', version: '', sourcePath: '', notes: '' });
      await refresh();
      await loadDiscovered(true);
    }
  };

  const importDiscovered = async (candidate) => {
    await run('导入模型', async () => {
      const result = await api('/api/models/import', { token, body: { name: candidate.suggestedName, version: candidate.suggestedVersion, sourcePath: candidate.netPath, notes: '发现自工作区模型目录' } });
      await refresh();
      await loadDiscovered(true);
      return result;
    });
  };

  const removeModel = async (model) => {
    if (!window.confirm(`删除模型版本「${model.name} · ${model.version}」？客户端存储中的受管副本会一并移除，源文件不受影响。`)) return;
    await run('删除模型版本', async () => {
      await api(`/api/models/${model.id}`, { token, method: 'DELETE' });
      await refresh();
      await loadDiscovered(true);
    });
  };

  const chooseFile = async () => {
    const file = await window.client?.chooseModelFile();
    if (file) setModelForm((old) => ({ ...old, sourcePath: file, name: old.name || file.split(/[\\/]/).slice(-2, -1)[0] || 'model' }));
  };
  const chooseDir = async (key, title) => {
    const dir = await window.client?.chooseDirectory(title);
    if (dir) setSettings((old) => ({ ...old, [key]: dir }));
  };

  const checkSource = async (id) => {
    const result = await run('检查模型文件', async () => {
      const value = await api(`/api/models/${id}/inspect`, { token, body: {} });
      setInspections((old) => ({ ...old, [id]: value.inspection }));
      return value;
    });
    return result;
  };

  const switchModel = async (id) => {
    const profile = models.find((entry) => entry.id === id);
    if (!profile || !window.confirm(`将停止并重新启动本地模型服务，加载「${profile.name} · ${profile.version}」。继续？`)) return;
    await run('切换模型', async () => { await api(`/api/models/${id}/activate`, { token, body: {} }); await refresh(); });
  };

  const issuePairing = async () => {
    const result = await run('生成手机配对码', async () => {
      const value = await api('/api/pairing', { token, body: {} });
      setPairingLink(value.pairingUrl);
      return value;
    });
    return result;
  };

  const saveSettings = async () => {
    await run('保存设置', async () => {
      const result = await api('/api/settings', { token, body: settings });
      setSettings((old) => ({ ...old, ...result.settings }));
      setTimeout(() => { setToken(''); tokenRef.current = ''; void window.client?.getLocalToken().then((local) => { tokenRef.current = local; setToken(local); }); }, 600);
      return result;
    });
  };

  const navItems = useMemo(() => [
    { id: 'overview', label: '总览', icon: Gauge },
    { id: 'models', label: '模型版本', icon: Cpu },
    { id: 'session', label: '会话控制', icon: Gamepad2 },
    { id: 'aklive', label: '对局记录', icon: Clapperboard },
    { id: 'logs', label: '运行日志', icon: Logs },
    ...(desktop ? [{ id: 'settings', label: '设置与配对', icon: Settings2 }] : []),
  ], [desktop]);

  if (!token) {
    return <div className="pair-screen">
      <div className="pair-glow" />
      <div className="pair-card">
        <div className="brand-mark"><span className="brand-glyph">A</span></div>
        <div className="eyebrow">ALPHAARK COMPANION</div>
        <h1>{desktop ? '正在连接本机服务' : '连接你的 PC 客户端'}</h1>
        <p className="muted">{desktop ? '请检查本机模型服务状态，首次启动可能需要等待一会。' : '用 PC 端生成一次性配对码，连接同一局域网中的模型控制台。'}</p>
        {pairCode || !desktop ? <form className="pair-form" onSubmit={(event) => { event.preventDefault(); void doPair(); }}>
          {!desktop && <label>PC Gateway HTTPS 地址<input value={gatewayBase} onChange={(event) => setGatewayBase(event.target.value)} placeholder="https://192.168.x.x:18778" autoCapitalize="none" autoCorrect="off" /></label>}
          <label>一次性配对码<input autoFocus value={pairCode} onChange={(event) => setPairCode(event.target.value)} placeholder="从 PC 扫码或粘贴配对码" /></label>
          <label>设备名称<input value={pairName} onChange={(event) => setPairName(event.target.value)} /></label>
          {error && <div className="inline-error"><AlertTriangle size={16} />{error}</div>}
          <button className="primary-button full" disabled={!pairCode || pairing}>{pairing ? <LoaderCircle className="spin" size={17} /> : <Link2 size={17} />}配对 PC</button>
        </form> : <div className="loader-line"><LoaderCircle className="spin" size={18} />正在启动 Host Gateway…</div>}
        <div className="pair-note"><LockKeyhole size={15} />配对码 5 分钟内有效，模型 API 与设备 relay 不对手机开放。</div>
      </div>
      <div className="screen-footer">LOCAL-FIRST · PRIVATE BY DEFAULT</div>
    </div>;
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'open' : ''}`}>
      <div className="sidebar-brand">
        <div className="brand-mark small"><span className="brand-glyph">A</span></div>
        <div><strong>AlphaArk</strong><small>MODEL CONTROL</small></div>
        <button className="icon-button mobile-only" onClick={() => setMobileMenu(false)} aria-label="关闭菜单"><X size={19} /></button>
      </div>
      <div className="nav-label">工作台</div>
      <nav>{navItems.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => selectTab(id)}><Icon size={18} /><span>{label}</span>{id === 'logs' && state.logs?.length > 0 && <em>{state.logs.length}</em>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="mini-host-card"><span className={`pulse-dot ${state.modelApi?.running ? 'online' : ''}`} /><div><b>{state.modelApi?.running ? 'Host 在线' : 'Host 未就绪'}</b><small>{desktop ? `本机 · ${state.modelApi?.port || '---'}` : (gatewayBase.replace(/^https?:\/\//, '') || '未配置 Host 地址')}</small></div><Wifi size={16} /></div>
        <button className="sidebar-disconnect" onClick={disconnect}><LogOut size={13} />{desktop ? '重新加载本机令牌' : '断开与 PC 的连接'}</button>
        <div className="version-line"><span>客户端</span><span>v0.1.0</span></div>
      </div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <button className="icon-button mobile-only" onClick={() => setMobileMenu(true)} aria-label="打开菜单"><Menu size={20} /></button>
        <div className="breadcrumb"><span>AlphaArk</span><b>/</b><strong>{navItems.find((item) => item.id === tab)?.label || '总览'}</strong></div>
        <div className="topbar-right"><span className={`status-pill ${statusTone(state.session?.state)}`}><i />{stateLabel(state.session?.state)}</span><button className="icon-button" onClick={() => void refresh()} title="刷新状态"><RefreshCw size={17} /></button></div>
      </header>

      <div className="page-wrap">
        {notice && <div className={`toast ${notice.tone}`}><span>{notice.tone === 'good' ? <Check size={16} /> : <AlertTriangle size={16} />}</span>{notice.text}<button onClick={() => setNotice(null)}><X size={15} /></button></div>}
        {error && !notice && <div className="page-alert"><AlertTriangle size={17} />{error}<button onClick={() => setError('')}><X size={15} /></button></div>}
        {linkError && token && <div className="conn-banner"><AlertTriangle size={15} /><span>与 Host 的连接中断：{linkError}</span><button className="text-button" onClick={() => void refresh()}>重试</button></div>}

        {tab === 'overview' && <>
          <section className="page-heading"><div><div className="eyebrow">CONTROL CENTER</div><h1>运行总览</h1><p>查看模型加载状态与本机执行桥接器。</p></div><button className="secondary-button" onClick={() => void refresh()}><RefreshCw size={16} />刷新状态</button></section>
          <section className="hero-card">
            <div className="hero-main"><div className="hero-icon"><Cpu size={21} /></div><div><div className="hero-overline">当前活动模型</div><h2>{active?.name || '尚未选择模型'}</h2><p>{active ? `${active.version} · ${active.metadata?.kind || 'attention'} · d${active.metadata?.d || '?'} / ${active.metadata?.layers || '?'} 层` : '请先导入或选择兼容模型'}</p></div></div>
            <div className="hero-meta"><span className={`health-label ${state.modelApi?.running && compatible ? 'healthy' : 'unhealthy'}`}><i />{state.modelApi?.running && compatible ? '模型可调用' : '模型服务异常'}</span><div className="hash">SHA256 <code>{active?.hash?.slice(0, 18) || '—'}</code></div></div>
            {activeCheck?.changed && <div className="hero-warning"><AlertTriangle size={17} />原始模型文件已变化。当前服务仍使用导入时的安全副本；请将更新文件重新导入为新版本。</div>}
          </section>
          <section className="stat-grid">
            <StatCard icon={Activity} label="模型 API" value={state.modelApi?.running ? '在线' : '离线'} detail={`127.0.0.1:${state.modelApi?.port || '---'}`} tone={state.modelApi?.running ? 'mint' : 'red'} />
            <StatCard icon={Network} label="Bridge" value={state.bridge?.running ? '运行中' : '已停止'} detail={settings.channel === 'file' ? 'relay · file channel' : 'relay · HTTP channel'} tone={state.bridge?.running ? 'violet' : 'neutral'} />
            <StatCard icon={ShieldCheck} label="执行模式" value={state.session?.mode === 'live' ? (state.session.state === 'running' ? '真实执行' : '已授权') : state.session?.mode === 'dry-run' ? 'dry-run' : '待机'} detail={state.session?.armed ? '需要人工复核设备' : '默认安全状态'} tone={state.session?.mode === 'live' ? 'amber' : 'mint'} />
          </section>
          <div className="two-col">
            <section className="panel"><div className="panel-heading"><div><h3>模型运行信息</h3><p>模型 API 与 wire 兼容性</p></div><span className={`tiny-state ${compatible ? 'good' : 'muted-state'}`}><span />{compatible ? 'COMPATIBLE' : 'CHECK'}</span></div>
              <div className="info-list"><InfoRow label="模型服务" value={hostInfo?.net?.path ? active?.name : state.modelApi?.running ? '运行中' : '未运行'} /><InfoRow label="接口版本" value={hostInfo?.wire ? `wire v${hostInfo.wire}` : '—'} /><InfoRow label="动态特征" value={hostInfo?.net ? `${hostInfo.net.dyn} / ${hostInfo.DYN}` : '—'} /><InfoRow label="游戏数据" value={hostInfo?.version || '等待加载'} /><InfoRow label="Arknights Live" value={akLive.detected ? `旁路记录 ${akLive.count} 局` : '未检测到记录'} /></div>
            </section>
            <section className="panel"><div className="panel-heading"><div><h3>会话控制</h3><p>模型决策桥接到本机 relay</p></div><Gamepad2 size={18} className="panel-muted-icon" /></div>
              <div className="session-callout"><span className={`callout-icon ${statusTone(state.session?.state)}`}><Activity size={18} /></span><div><b>{stateLabel(state.session?.state)}</b><small>{state.session?.lastError || (state.bridge?.running ? 'Bridge 正在轮询 relay 状态' : '未连接执行桥接器')}</small></div></div>
              <div className="button-row">{desktop && <button className="primary-button" disabled={!!busy || state.bridge?.running || !state.modelApi?.running} onClick={() => void doAction('启动 dry-run', '/api/session/start', { mode: 'dry-run' })}><Play size={16} />启动 dry-run</button>}<button className="danger-soft" disabled={!!busy || !state.bridge?.running} onClick={() => void doAction('暂停 bridge', '/api/session/pause', {})}><Pause size={16} />暂停</button></div>
              <div className="subtle-copy"><ShieldCheck size={14} />真实执行必须在 PC 本机显式 arm；暂停不会自动关闭外部 hub。</div>
            </section>
          </div>
          <section className="panel recent-panel"><div className="panel-heading"><div><h3>最近事件</h3><p>来自模型服务与 bridge 的状态消息</p></div><button className="text-button" onClick={() => selectTab('logs')}>查看全部 <ArrowDownToLine size={14} /></button></div><LogTable logs={(state.logs || []).slice(-5).reverse()} /></section>
        </>}

        {tab === 'models' && <>
          <section className="page-heading"><div><div className="eyebrow">MODEL REGISTRY</div><h1>模型版本</h1><p>管理兼容的 attention checkpoint；切换时会重启 API 并做决策检查。</p></div>{desktop && <button className="primary-button" onClick={() => setNewModelOpen(true)}><Plus size={17} />导入模型</button>}</section>
          <div className="model-info-banner"><div className="banner-icon"><HardDrive size={18} /></div><div><b>支持模型更换与后续更新</b><p>选择任意符合当前推理器格式的权重文件。客户端导入后创建不可变副本，并记录权重 + 元数据 SHA-256；更新文件请重新导入为新版本。</p></div></div>
          {desktop && <section className="panel discover-panel"><div className="panel-heading"><div><h3>发现工作区模型</h3><p>自动扫描模型仓库与 v0.3.1 目录中的 attention 权重（需同时存在 .json 规格）；导入后会复制为受管不可变副本并校验 SHA-256。</p></div><button className="outline-button small" disabled={discoverBusy} onClick={() => void loadDiscovered()}><ScanLine size={14} />{discoverBusy ? '扫描中…' : '重新扫描'}</button></div>{discovered.length === 0 ? <div className="discover-empty">{discoverBusy ? '正在扫描模型目录…' : '未发现新的可选模型（已导入的版本不会重复出现）。'}</div> : <div className="discover-list">{discovered.map((candidate) => <div className="discover-row" key={candidate.netPath}><div className="discover-ident"><Cpu size={16} /><div><b>{candidate.suggestedName}</b><small>{`d${candidate.metadata?.d ?? '?'} · ${candidate.metadata?.layers ?? '?'} 层 · dyn ${candidate.metadata?.dyn ?? '?'} · ${fmtBytes(candidate.bytes)} · ${candidate.hash.slice(0, 14)}`}</small><code>{candidate.netPath}</code></div></div><div className="model-actions">{candidate.alreadyImported ? <span className="current-tag"><Check size={12} />已导入 {candidate.alreadyImported.name} · {candidate.alreadyImported.version}</span> : <button className="secondary-button small" disabled={!!busy || discoverBusy} onClick={() => void importDiscovered(candidate)}><Upload size={14} />导入</button>}</div></div>)}</div>}</section>}
          <div className="model-list">{models.length === 0 ? <EmptyState icon={Cpu} title="还没有模型版本" body={desktop ? '导入一个兼容 attention checkpoint 以开始。' : '请在 PC 客户端导入并选择兼容模型。'} action={desktop ? '导入模型' : null} onClick={desktop ? () => setNewModelOpen(true) : undefined} /> : models.map((model) => {
            const check = inspections[model.id];
            return <section className={`model-card ${model.active ? 'selected' : ''}`} key={model.id}>
              <div className="model-card-top"><div className="model-ident"><div className={`model-icon ${model.active ? 'current' : ''}`}><Cpu size={20} /></div><div><div className="model-name-line"><h3>{model.name}</h3>{model.active && <span className="current-tag"><Check size={12} />当前使用</span>}</div><p>{model.version} · 导入于 {new Date(model.importedAt).toLocaleDateString('zh-CN')}</p></div></div><span className="model-bytes">{fmtBytes(model.bytes)}</span></div>
              <div className="model-specs"><Spec label="模型类型" value={model.metadata?.kind || '—'} /><Spec label="结构" value={`d${model.metadata?.d || '?'} · ${model.metadata?.heads || '?'} heads · ${model.metadata?.layers || '?'} 层`} /><Spec label="动态特征" value={String(model.metadata?.dyn ?? '—')} /><Spec label="权重指纹" value={model.hash?.slice(0, 14) || '—'} mono /></div>
              {desktop && <div className="model-card-bottom"><div className={`source-check ${check ? (check.changed ? 'changed' : check.ok ? 'ok' : 'bad') : ''}`}>{check ? <>{check.changed ? <AlertTriangle size={14} /> : check.ok ? <Check size={14} /> : <AlertTriangle size={14} />}{check.changed ? '源文件已更新，副本未变' : check.ok ? '权重与元数据可读' : (check.errors || ['检查失败'])[0]}</> : <span>检查源路径文件是否有更新</span>}</div><div className="model-actions"><button className="outline-button small" disabled={!!busy} onClick={() => void checkSource(model.id)}><ScanLine size={14} />检查文件</button>{model.active ? <button className="outline-button small current-outline" disabled><Check size={14} />活动</button> : <><button className="secondary-button small" disabled={!!busy || !!state.bridge?.running || state.session?.state === 'armed' || state.session?.state === 'running'} onClick={() => void switchModel(model.id)}><RotateCcw size={14} />加载此版本</button><button className="outline-button small danger-outline" disabled={!!busy || !!state.bridge?.running || state.session?.state === 'armed' || state.session?.state === 'running'} onClick={() => void removeModel(model)}><Trash2 size={14} />删除</button></>}</div></div>}
            </section>;
          })}</div>
          <div className="note-card"><CircleHelp size={17} /><p>模型原文件变化不会修改已导入的活动副本。要调用更新后的模型，请导入为新版本，切换后客户端会停止旧 API、加载新权重并验证 `/health`、`/v1/info` 和决策 smoke test；失败时尝试回滚。</p></div>
        </>}

        {tab === 'session' && <>
          <section className="page-heading"><div><div className="eyebrow">SESSION SAFETY</div><h1>会话控制</h1><p>dry-run 只读取 relay 并展示决策；只有 live 模式才会向 hub 提交计划。</p></div><span className={`status-pill ${statusTone(state.session?.state)}`}><i />{stateLabel(state.session?.state)}</span></section>
          <div className="warning-banner"><ShieldCheck size={19} /><div><b>先完成识别自检，再进入真实执行</b><p>模型会根据 relay 提供的 OCR/局面决定动作；错误资金、卡名或阶段可能导致错误决策。真实自动化有账号风险。</p></div></div>
          <div className="session-grid"><div className="panel session-main-panel"><div className="panel-heading"><div><h3>执行桥接</h3><p>API → bridge → 外部 hub relay</p></div><div className={`ring-indicator ${state.bridge?.running ? 'active' : ''}`}><span /></div></div>
              <div className="steps-list"><Step n="01" title="模型 API" detail={state.modelApi?.running ? `就绪 · localhost:${state.modelApi.port}` : '不可用或正在启动'} ok={state.modelApi?.running} /><Step n="02" title="Hub relay" detail={settings.channel === 'file' ? settings.hubRoot || '未配置 hub root' : settings.hubUrl || '未配置 URL'} ok={state.bridge?.running} /><Step n="03" title="游戏执行" detail="由外部 Maa/hub 管理，不会被客户端自动启动" ok={false} /></div>
              {state.session?.state === 'needs_attention' && <div className="inline-error"><AlertTriangle size={16} />{state.session.lastError || '发生错误，请检查运行日志和外部 hub 状态'}</div>}
              <div className="session-actions">
                {!state.bridge?.running ? (desktop ? (state.session?.state === 'paused' && state.session?.mode === 'dry-run' ? <button className="primary-button" disabled={!!busy || !state.modelApi?.running} onClick={() => void doAction('恢复 dry-run', '/api/session/resume', {})}><Play size={16} />恢复 dry-run</button> : <button className="primary-button" disabled={!!busy || !state.modelApi?.running} onClick={() => void doAction('启动 dry-run', '/api/session/start', { mode: 'dry-run' })}><Play size={16} />启动 dry-run</button>) : <div className="readonly-note"><Laptop size={15} /><span>手机端只可暂停或停止 bridge；启动或恢复会话请在 PC 客户端操作。</span></div>) : <button className="danger-soft" disabled={!!busy} onClick={() => void doAction('暂停 bridge', '/api/session/pause', {})}><Pause size={16} />暂停 bridge</button>}
                <button className="outline-button" disabled={!!busy || !state.bridge?.running} onClick={() => void doAction('停止 bridge', '/api/session/stop', {})}><Square size={15} />停止</button>
              </div>
              {desktop && !state.bridge?.running && <div className="live-unlock"><div><b>真实执行</b><small>仅当外部 hub 已确认设备与游戏局面时使用。</small></div><button className="danger-button" disabled={!!busy || !state.modelApi?.running} onClick={() => setConfirmLive(true)}><LockKeyhole size={15} />Arm live</button></div>}
            </div>
            <div className="panel safety-panel"><div className="panel-heading"><div><h3>安全状态</h3><p>客户端默认保护</p></div><ShieldCheck className="panel-muted-icon" size={19} /></div><div className="safety-list"><SafetyRow icon={Check} title="默认 dry-run" detail="不会向 hub 写入计划" /><SafetyRow icon={Check} title="失败 fail-closed" detail="模型 API 失联不提交结束动作" /><SafetyRow icon={Check} title="手机不能 arm" detail="真实执行只允许 PC 本机确认" /><SafetyRow icon={Check} title="重启后暂停" detail="不会自动接续 live 会话" /></div><div className="safety-foot"><AlertTriangle size={14} />暂停 bridge 不等同于停止外部 hub。</div></div></div>
          <div className="panel session-meta"><div className="panel-heading"><div><h3>当前会话</h3><p>客户端控制状态，不代表游戏内状态</p></div><Activity size={17} className="panel-muted-icon" /></div><div className="meta-grid"><InfoRow label="会话状态" value={stateLabel(state.session?.state)} /><InfoRow label="模式" value={state.session?.mode || '—'} /><InfoRow label="启动时间" value={state.session?.since ? new Date(state.session.since).toLocaleString('zh-CN') : '—'} /><InfoRow label="最近错误" value={state.session?.lastError || '无'} /></div></div>
        </>}

        {tab === 'aklive' && <>
          <section className="page-heading"><div><div className="eyebrow">ARKNIGHTS LIVE SIDECAR</div><h1>对局记录</h1><p>只读旁路抓包（arknights-live）落盘的对局 .jsonl；不注入游戏、不读取内存、不执行操作。</p></div><button className="secondary-button" onClick={() => void refresh()}><RefreshCw size={16} />刷新</button></section>
          <div className="warning-banner"><ShieldCheck size={19} /><div><b>旁路信息源 · arknights-live</b><p>arknights-live 通过 Npcap / 系统免驱动 ETW 被动抓包还原实时对局状态（v0.2.8+ 支持 MuMu 12/12.5/NX/5.0 窗口与加速器回环），每局结束保存到 records/*.jsonl。本客户端仅读取这些记录的元数据（时间、座位、版本、帧数、时长），与第一视角 OCR + ADB 自动化互补。</p></div></div>
          <div className="aklive-grid">
            <section className="panel"><div className="panel-heading"><div><h3>旁路抓包状态</h3><p>默认读取 %APPDATA%\arknights-live\records（可用 AK_RECORDS_DIR / AK_DATA_DIR 或下方设置覆盖）</p></div><span className={`tiny-state ${akLive.detected ? 'good' : 'muted-state'}`}><span />{akLive.detected ? 'DETECTED' : 'NOT FOUND'}</span></div>
              <div className="info-list">
                <InfoRow label="记录目录" value={desktop ? (akLive.recordsDir || settings.akLiveRecordsDir || '自动检测') : '仅 PC 可见'} />
                <InfoRow label="记录局数" value={akLive.detected ? `${akLive.count} 局` : '—'} />
                <InfoRow label="最近对局" value={akLive.latest?.createdAt ? fmtDateTime(akLive.latest.createdAt) : '—'} />
                <InfoRow label="最近版本 / 座位" value={akLive.latest ? `${akLive.latest.gameVersion || '未知版本'} · 座位 ${akLive.latest.seat ?? '?'}` : '—'} />
                <InfoRow label="最近时长 / 帧数" value={akLive.latest ? `${fmtDuration(akLive.latest.durationMs)} · ${akLive.latest.frames} 帧` : '—'} />
              </div>
              {!akLive.detected && <div className="readonly-note" style={{ marginTop: '12px' }}><Laptop size={15} /><span>未检测到记录目录：运行 arknights-live（v0.2.8+）并在 Studio 点击「开始使用」；或在 PC 设置中填写已有 records 目录。</span></div>}
            </section>
            <section className="panel"><div className="panel-heading"><div><h3>最近对局</h3><p>{akLive.recent?.length ? `最近 ${akLive.recent.length} 份记录` : '暂无记录'}</p></div><Clapperboard size={18} className="panel-muted-icon" /></div>
              {akLive.recent?.length ? <div className="aklive-list">{akLive.recent.map((rec, idx) => <div className="aklive-row" key={rec.file || `${rec.createdAt || 'record'}-${idx}`}>
                <div><b>{rec.name || `对局 ${akLive.recent.length - idx}`}</b><small>{rec.createdAt ? fmtDateTime(rec.createdAt) : '时间未知'} · {rec.gameVersion || '版本未知'} · 座位 {rec.seat ?? '?'}</small></div>
                <div className="aklive-meta"><span>{fmtDuration(rec.durationMs)}</span><span>{rec.frames} 帧</span><span>{fmtBytes(rec.bytes)}</span>{rec.interrupted && <em>中断</em>}</div>
              </div>)}</div> : <div className="discover-empty">{akLive.detected ? '目录中还没有 .jsonl 记录。' : '在本机运行 arknights-live 并完成一局后，记录会出现在这里。'}</div>}
            </section>
          </div>
        </>}

        {tab === 'logs' && <>
          <section className="page-heading"><div><div className="eyebrow">EVENT STREAM</div><h1>运行日志</h1><p>进程状态和模型加载过程；认证 token 不写入日志。</p></div><button className="secondary-button" onClick={() => void refresh()}><RefreshCw size={16} />刷新</button></section>
          <section className="panel logs-panel"><div className="panel-heading"><div><h3>最近事件</h3><p>{state.logs?.length || 0} 条 · 每 2.5 秒轮询</p></div><div className="log-filters"><button className={`mini-filter ${logLevel === 'all' ? 'active' : ''}`} onClick={() => setLogLevel('all')}>全部 {logCounts.all}</button><button className={`mini-filter ${logLevel === 'attention' ? 'active' : ''}`} onClick={() => setLogLevel('attention')}>警告+ {logCounts.attention}</button><button className={`mini-filter ${logLevel === 'error' ? 'active' : ''}`} onClick={() => setLogLevel('error')}>错误 {logCounts.error}</button></div></div><LogTable logs={visibleLogs} /></section>
        </>}

        {tab === 'settings' && desktop && <>
          <section className="page-heading"><div><div className="eyebrow">HOST CONFIGURATION</div><h1>设置与配对</h1><p>配置模型 API、外部 hub relay 与手机局域网访问。</p></div><button className="primary-button" disabled={!!busy} onClick={() => void saveSettings()}><Check size={16} />保存设置</button></section>
          <div className="settings-layout"><div className="settings-stack">
            <section className="panel settings-card"><div className="panel-heading"><div><h3>本机模型与 relay</h3><p>由 Windows PC 启动并监督</p></div><MonitorCog size={19} className="panel-muted-icon" /></div>
              <label className="field-label">模型仓库路径<div className="path-control"><input value={settings.modelRepoRoot || ''} onChange={(e) => setSettings((old) => ({ ...old, modelRepoRoot: e.target.value }))} /><button className="outline-button small" onClick={() => void chooseDir('modelRepoRoot', '选择 alpha-ark-cond 目录')}>浏览</button></div></label>
              <label className="field-label">Stronghold-Protocol checkout<div className="path-control"><input value={settings.spRepo || ''} onChange={(e) => setSettings((old) => ({ ...old, spRepo: e.target.value }))} /><button className="outline-button small" onClick={() => void chooseDir('spRepo', '选择 Stronghold-Protocol 目录')}>浏览</button></div></label>
              <label className="field-label">模型 API 端口<input type="number" min="1024" max="65535" value={settings.apiPort || 18787} onChange={(e) => setSettings((old) => ({ ...old, apiPort: Number(e.target.value) }))} /></label>
              <div className="field-label">Hub 通道<div className="segmented"><button className={settings.channel !== 'file' ? 'selected' : ''} onClick={() => setSettings((old) => ({ ...old, channel: 'http' }))}>HTTP relay</button><button className={settings.channel === 'file' ? 'selected' : ''} onClick={() => setSettings((old) => ({ ...old, channel: 'file' }))}>本地文件</button></div></div>
              {settings.channel === 'file' ? <label className="field-label">hub root<div className="path-control"><input value={settings.hubRoot || ''} onChange={(e) => setSettings((old) => ({ ...old, hubRoot: e.target.value }))} /><button className="outline-button small" onClick={() => void chooseDir('hubRoot', '选择 stronghold_maa 目录')}>浏览</button></div></label> : <label className="field-label">Hub relay URL<input value={settings.hubUrl || ''} onChange={(e) => setSettings((old) => ({ ...old, hubUrl: e.target.value }))} placeholder="http://127.0.0.1:8765" /></label>}
              <label className="field-label">Arknights Live 记录目录（只读旁路）<div className="path-control"><input value={settings.akLiveRecordsDir || ''} onChange={(e) => setSettings((old) => ({ ...old, akLiveRecordsDir: e.target.value }))} placeholder="留空自动检测（%APPDATA%\\arknights-live\\records）" /><button className="outline-button small" onClick={() => void chooseDir('akLiveRecordsDir', '选择 arknights-live records 目录')}>浏览</button></div></label>
            </section>
            <section className="panel settings-card"><div className="panel-heading"><div><h3>手机 Companion</h3><p>受信任 LAN HTTPS，默认关闭</p></div><Smartphone size={19} className="panel-muted-icon" /></div>
              <label className="toggle-row"><span><b>启用局域网 HTTPS</b><small>只开放窄权限 Gateway；模型 API 与 hub 保持 localhost</small></span><input type="checkbox" checked={settings.lanEnabled === true} onChange={(e) => setSettings((old) => ({ ...old, lanEnabled: e.target.checked }))} /><i className="toggle-ui" /></label>
              <div className="field-grid"><label className="field-label">TLS 证书文件<div className="path-control"><input value={settings.tlsCertPath || ''} onChange={(e) => setSettings((old) => ({ ...old, tlsCertPath: e.target.value }))} /><button className="outline-button small" onClick={async () => { const cert = await window.client.chooseTlsCert(); if (cert) setSettings((old) => ({ ...old, tlsCertPath: cert })); }}>选择</button></div></label><label className="field-label">TLS 私钥文件<div className="path-control"><input value={settings.tlsKeyPath || ''} onChange={(e) => setSettings((old) => ({ ...old, tlsKeyPath: e.target.value }))} /><button className="outline-button small" onClick={async () => { const key = await window.client.chooseTlsKey(); if (key) setSettings((old) => ({ ...old, tlsKeyPath: key })); }}>选择</button></div></label></div>
              <div className="security-inline"><LockKeyhole size={16} /><span>不要把 Gateway 端口转发到公网。跨网访问使用你自己的 VPN；手机首次连接必须信任 TLS 证书。</span></div>
            </section>
          </div>
          <aside className="pairing-side"><section className="panel pairing-panel"><div className="panel-heading"><div><h3>配对手机</h3><p>一次性链接 · 5 分钟有效</p></div><KeyRound size={18} className="panel-muted-icon" /></div>{pairingLink ? <div className="pairing-qr"><QRCode value={pairingLink} size={178} bgColor="#fff" fgColor="#10172a" level="M" /><span>用手机浏览器打开此链接</span><code>{pairingLink}</code><button className="text-button" onClick={() => setPairingLink('')}>关闭链接</button></div> : <div className="pairing-placeholder"><div className="phone-illustration"><Smartphone size={30} /></div><p>{settings.lanEnabled ? '保存 TLS 设置后生成配对二维码。' : '先启用 HTTPS LAN，再生成一次性配对链接。'}</p></div>}<button className="primary-button full" disabled={!settings.lanEnabled || !!busy} onClick={() => void issuePairing()}><Link2 size={16} />生成配对链接</button>
                {state.devices?.length > 0 && <div className="paired-devices"><b>已配对设备</b>{state.devices.map((device) => <div className="device-row" key={device.id}><Smartphone size={15} /><span>{device.name}</span><button title="解除配对" onClick={() => void run('解除设备配对', () => api(`/api/devices/${device.id}`, { token, method: 'DELETE' }).then(refresh))}><X size={14} /></button></div>)}</div>}</section><div className="security-card"><ShieldCheck size={19} /><div><b>访问边界</b><p>手机端只可查看状态、日志并暂停/停止；模型切换、设置和真实执行 arm 保留在 PC 本机。</p></div></div></aside></div>
        </>}
      </div>
      <footer className="mobile-footer"><span><Laptop size={14} />{desktop ? 'PC Host' : 'Companion'}</span><span>{state.model?.name || '未选择模型'}</span></footer>
    </main>

    {newModelOpen && <Modal title="导入模型版本" onClose={() => setNewModelOpen(false)}><p className="modal-intro">选择推理器支持的 `.bin` Float32 权重文件；对应 `.json` 元数据需在同一路径加 `.json`（例如 `cur` + `cur.json`）。</p><div className="form-stack"><label className="field-label">模型名称<input value={modelForm.name} onChange={(e) => setModelForm((old) => ({ ...old, name: e.target.value }))} placeholder="例如 econ-v0.3.1-cond" /></label><label className="field-label">版本标识<input value={modelForm.version} onChange={(e) => setModelForm((old) => ({ ...old, version: e.target.value }))} placeholder="例如 2026-12-22 或 v2" /></label><label className="field-label">权重文件路径<div className="path-control"><input value={modelForm.sourcePath} onChange={(e) => setModelForm((old) => ({ ...old, sourcePath: e.target.value }))} placeholder="模型文件路径" /><button className="outline-button small" onClick={() => void chooseFile()}>选择文件</button></div></label><label className="field-label">备注（可选）<textarea rows="2" value={modelForm.notes} onChange={(e) => setModelForm((old) => ({ ...old, notes: e.target.value }))} /></label></div>{error && <div className="inline-error"><AlertTriangle size={16} />{error}</div>}<div className="modal-actions"><button className="outline-button" onClick={() => setNewModelOpen(false)}>取消</button><button className="primary-button" disabled={!!busy || !modelForm.sourcePath} onClick={() => void handleImport()}>{busy === '导入模型' ? <LoaderCircle className="spin" size={16} /> : <Upload size={16} />}导入并校验</button></div></Modal>}
    {confirmLive && <Modal title="确认 arm 真实执行" onClose={() => setConfirmLive(false)} danger><div className="confirm-copy"><AlertTriangle size={23} /><p>这会允许 bridge 将模型计划写入外部 hub relay，可能在游戏中触发点击。请先确认你已检查 OCR/设备并接受游戏账号风险。</p></div><div className="modal-actions"><button className="outline-button" onClick={() => setConfirmLive(false)}>返回</button><button className="danger-button" onClick={() => { setConfirmLive(false); void run('Arm 并启动 live bridge', async () => { await api('/api/session/arm', { token, body: {} }); const result = await api('/api/session/start', { token, body: { mode: 'live' } }); await refresh(); return result; }); }}><LockKeyhole size={15} />确认并启动</button></div></Modal>}
    {busy && <div className="busy-strip"><LoaderCircle className="spin" size={14} />{busy}…</div>}
  </div>;
}

function StatCard({ icon: Icon, label, value, detail, tone }) { return <article className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={18} /></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-detail">{detail}</div></article>; }
function InfoRow({ label, value }) { return <div className="info-row"><span>{label}</span><b title={String(value)}>{value}</b></div>; }
function Spec({ label, value, mono }) { return <div className="spec"><span>{label}</span><b className={mono ? 'mono' : ''}>{value}</b></div>; }
function Step({ n, title, detail, ok }) { return <div className="step-row"><span className={`step-index ${ok ? 'complete' : ''}`}>{ok ? <Check size={14} /> : n}</span><div><b>{title}</b><small>{detail}</small></div><i className={ok ? 'complete' : ''} /></div>; }
function SafetyRow({ icon: Icon, title, detail }) { return <div className="safety-row"><span><Icon size={15} /></span><div><b>{title}</b><small>{detail}</small></div></div>; }
function LogTable({ logs }) { return logs?.length ? <div className="log-list">{logs.map((log) => <div className="log-row" key={log.id || `${log.at}-${log.message}`}><span className={`log-dot ${log.level}`} /><time>{fmtTime(log.at)}</time><span className="log-source">{log.source}</span><p>{log.message}</p></div>)}</div> : <div className="empty-logs"><Logs size={21} /><span>暂无运行事件</span></div>; }
function EmptyState({ icon: Icon, title, body, action, onClick }) { return <div className="empty-state"><div><Icon size={24} /></div><h3>{title}</h3><p>{body}</p>{action && <button className="primary-button" onClick={onClick}><Plus size={16} />{action}</button>}</div>; }
function Modal({ title, children, onClose, danger = false }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section className={`modal-card ${danger ? 'danger-modal' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={18} /></button></header>{children}</section></div>;
}
