import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createSecureContext } from 'node:tls';
import { ModelRegistry, discoverCheckpoints } from './model-registry.mjs';
import { AkLiveReader, resolveAkLiveRecordsDir } from './aklive.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const trimLine = (line) => String(line).replace(/(authorization\s*[:=]\s*bearer\s+)\S+/ig, '$1[redacted]').slice(0, 1600);
const redactRemoteLine = (line) => trimLine(line).replace(/(?:[A-Za-z]:\\|\\\\)[^\s"']+/g, '[local-path]').replace(/\/(?:Users|home|mnt)\/[^\s"']+/g, '[local-path]');
const safePort = (value, fallback) => Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 65535 ? Number(value) : fallback;
const defaultNetPathFor = (modelRepoRoot, workspaceRoot) => {
  const candidates = [
    path.join(modelRepoRoot, 'models', 'econ-v0.3.1-cond', 'cur'),
    path.join(modelRepoRoot, 'models', 'econ-v0.3.1'),
    path.join(modelRepoRoot, 'models', 'econ-v0.3.0-cond', 'cur'),
    path.join(workspaceRoot, 'alpha-ark-v031', 'models', 'econ-v0.3.1'),
  ];
  return candidates.find((candidate) => existsSync(`${candidate}.json`)) || candidates[0];
};
const defaultConfig = ({ workspaceRoot, modelRepoRoot, spRepo }) => ({
  modelRepoRoot,
  spRepo,
  apiPort: 18787,
  hubUrl: 'http://127.0.0.1:8765',
  channel: 'http',
  hubRoot: '',
  lanEnabled: false,
  gatewayPort: 18778,
  tlsKeyPath: '',
  tlsCertPath: '',
  akLiveRecordsDir: '',
});

export class ClientController extends EventEmitter {
  constructor({ projectRoot, dataDir, nodePath = process.execPath, workspaceRoot }) {
    super();
    this.projectRoot = path.resolve(projectRoot);
    this.workspaceRoot = path.resolve(workspaceRoot || path.join(this.projectRoot, '..'));
    this.dataDir = path.resolve(dataDir);
    this.nodePath = nodePath;
    this.modelRepoRoot = existsSync(path.join(this.workspaceRoot, 'live', 'server.mjs'))
      ? this.workspaceRoot
      : path.join(this.workspaceRoot, 'publish', 'alpha-ark-cond');
    this.spRepoDefault = path.join(this.workspaceRoot, 'Stronghold-Protocol');
    if (!existsSync(this.spRepoDefault) && existsSync(path.join(this.workspaceRoot, 'live', 'server.mjs'))) {
      this.spRepoDefault = path.resolve(this.workspaceRoot, '..', '..', 'Stronghold-Protocol');
    }
    this.configPath = path.join(this.dataDir, 'client-settings.json');
    this.config = defaultConfig({ workspaceRoot: this.workspaceRoot, modelRepoRoot: this.modelRepoRoot, spRepo: this.spRepoDefault });
    this.registry = new ModelRegistry({ dataDir: this.dataDir, defaultNetPath: defaultNetPathFor(this.modelRepoRoot, this.workspaceRoot) });
    this.akLive = new AkLiveReader();
    this.apiChild = null;
    this.bridgeChild = null;
    this.apiInfo = null;
    this.session = { state: 'stopped', mode: null, armed: false, since: null, lastError: null };
    this.logs = [];
    this.seq = 0;
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      const saved = JSON.parse(await fs.readFile(this.configPath, 'utf8'));
      this.config = { ...this.config, ...saved };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    this.config.apiPort = safePort(this.config.apiPort, 18787);
    this.config.gatewayPort = safePort(this.config.gatewayPort, 18778);
    await this.registry.init();
    const active = this.registry.getActive() || this.registry.list()[0];
    if (active) {
      try { await this.activateModel(active.id, { startup: true }); }
      catch (error) { this.#log('error', `模型服务启动失败：${error.message}`); }
    } else {
      this.#log('warn', '未发现可加载模型，请在 Models 页面导入兼容的 attention checkpoint。');
    }
    return this;
  }

  #log(level, message, source = 'client') {
    const entry = { id: ++this.seq, at: new Date().toISOString(), level, source, message: trimLine(message) };
    this.logs.push(entry);
    if (this.logs.length > 500) this.logs.shift();
    this.emit('event', entry);
  }

  #emitState() {
    this.emit('state', this.status({ includeLocal: false }));
  }

  #persistConfig() {
    const temp = `${this.configPath}.tmp`;
    return fs.writeFile(temp, JSON.stringify(this.config, null, 2), 'utf8').then(() => fs.rename(temp, this.configPath));
  }

  #nodeEnv(source) {
    const env = { ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) };
    // The host owns loopback authentication. Inherited LIVE_TOKEN would make its own
    // health checks fail; inherited LIVE_BRIDGE_DRY would silently disable live mode.
    delete env.LIVE_TOKEN;
    if (source === 'bridge') delete env.LIVE_BRIDGE_DRY;
    return env;
  }

  #spawn(scriptPath, args, source) {
    const child = spawn(this.nodePath, [scriptPath, ...args], {
      cwd: this.config.modelRepoRoot,
      env: { ...this.#nodeEnv(source), SP_REPO: this.config.spRepo },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let pending = { stdout: '', stderr: '' };
    const consume = (kind, chunk) => {
      pending[kind] += chunk.toString('utf8');
      const lines = pending[kind].split(/\r?\n/);
      pending[kind] = lines.pop() || '';
      for (const line of lines) if (line.trim()) {
        this.#log(kind === 'stderr' ? 'warn' : 'info', line, source);
        if (source === 'bridge' && /decision failed|API unreachable|fail-closed/i.test(line)) {
          this.session.state = 'needs_attention';
          this.session.lastError = redactRemoteLine(line);
          this.#emitState();
        }
      }
    };
    child.stdout?.on('data', (chunk) => consume('stdout', chunk));
    child.stderr?.on('data', (chunk) => consume('stderr', chunk));
    child.on('error', (error) => this.#log('error', error.message, source));
    child.on('exit', (code, signal) => {
      for (const kind of ['stdout', 'stderr']) if (pending[kind].trim()) this.#log(kind === 'stderr' ? 'warn' : 'info', pending[kind], source);
      this.#log(code === 0 ? 'info' : 'error', `进程退出 code=${code} signal=${signal || 'none'}`, source);
      if (child === this.apiChild) {
        this.apiChild = null;
        this.apiInfo = null;
        this.session.lastError = '模型 API 进程已退出';
        if (this.session.state === 'running' || this.session.state === 'dry-run') this.session.state = 'needs_attention';
      }
      if (child === this.bridgeChild) {
        this.bridgeChild = null;
        if (this.session.state === 'running' || this.session.state === 'dry-run') this.session.state = 'needs_attention';
      }
      this.#emitState();
    });
    return child;
  }

  async #stopChild(child) {
    if (!child || child.exitCode !== null || child.killed) return;
    await new Promise((resolve) => {
      const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} resolve(); }, 3500);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
      try { child.kill('SIGTERM'); } catch { clearTimeout(timer); resolve(); }
    });
  }

  async #requestJson(url, options = {}, timeoutMs = 1200) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { json = null; }
    return { response, text, json };
  }

  async #waitForModel(profile) {
    const startedAt = Date.now();
    let lastError = 'API 尚未就绪';
    while (Date.now() - startedAt < 25_000) {
      if (!this.apiChild || this.apiChild.exitCode !== null) throw new Error(`模型 API 启动失败：${lastError}`);
      try {
        const health = await this.#requestJson(`http://127.0.0.1:${this.config.apiPort}/health`, {}, 900);
        if (health.response.ok && health.json?.ok === true) {
          const infoReply = await this.#requestJson(`http://127.0.0.1:${this.config.apiPort}/v1/info`, {}, 1500);
          if (!infoReply.response.ok || !infoReply.json) throw new Error('读取 /v1/info 失败');
          const info = infoReply.json;
          if (info.wire !== 1) throw new Error(`wire 版本不兼容：${info.wire}`);
          if (info.net?.dyn !== info.DYN) throw new Error(`动态特征不兼容：模型 ${info.net?.dyn}，运行时 ${info.DYN}`);
          const smoke = await this.#requestJson(`http://127.0.0.1:${this.config.apiPort}/v1/decide`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
              v: 1, match: {}, round: 1, funds: 0, lp: 20, deployCap: 8,
              hand: Array(10).fill(null), temp: Array(5).fill(null), board: [],
              shop: { level: 1, upgradePrice: 4, refreshPrice: 1, freeRefreshes: 0, frozen: false, slots: Array(6).fill(null) },
              layers: {}, top: 1,
            }),
          }, 5000);
          if (!smoke.response.ok || !smoke.json?.action?.kind) throw new Error(`模型决策 smoke test 失败：${smoke.text.slice(0, 240)}`);
          if (info.net?.path && path.resolve(info.net.path) !== path.resolve(profile.netPath)) throw new Error('API 实际加载路径与所选模型不一致');
          return info;
        }
      } catch (error) { lastError = error.message; }
      await wait(300);
    }
    throw new Error(`等待模型 API 超时：${lastError}`);
  }

  async activateModel(id, { startup = false } = {}) {
    if (!startup && this.bridgeChild) throw Object.assign(new Error('请先停止或暂停 bridge，再切换模型'), { code: 'SESSION_ACTIVE' });
    const candidate = this.registry.get(id);
    if (!candidate) throw Object.assign(new Error('找不到模型版本'), { code: 'MODEL_NOT_FOUND' });
    if (this.session.state === 'running' || this.session.state === 'armed') throw Object.assign(new Error('真实会话已 arm，不能切换模型'), { code: 'SESSION_ACTIVE' });
    const previous = this.registry.getActive();
    if (this.apiChild) await this.#stopChild(this.apiChild);
    this.apiChild = null;
    this.apiInfo = null;
    const script = path.join(this.config.modelRepoRoot, 'live', 'server.mjs');
    try {
      await fs.access(script);
      this.apiChild = this.#spawn(script, ['--host', '127.0.0.1', '--port', String(this.config.apiPort), '--net', candidate.netPath], 'model-api');
      this.#log('info', `加载模型 ${candidate.name} (${candidate.version})`, 'model-api');
      this.apiInfo = await this.#waitForModel(candidate);
      await this.registry.setActive(id);
      this.session.lastError = null;
      this.#log('info', `模型已就绪：${candidate.name} · ${candidate.version}`, 'model-api');
      this.#emitState();
      return this.apiInfo;
    } catch (error) {
      if (this.apiChild) await this.#stopChild(this.apiChild);
      this.apiChild = null;
      this.apiInfo = null;
      this.#log('error', `候选模型加载失败：${error.message}`, 'model-api');
      if (previous) {
        try {
          this.apiChild = this.#spawn(script, ['--host', '127.0.0.1', '--port', String(this.config.apiPort), '--net', previous.netPath], 'model-api');
          this.apiInfo = await this.#waitForModel(previous);
          this.#log('warn', `已回滚至 ${previous.name} · ${previous.version}`, 'model-api');
        } catch (rollbackError) {
          this.apiInfo = null;
          this.session.lastError = `候选模型和回滚模型均未能启动：${rollbackError.message}`;
          this.#log('error', this.session.lastError, 'model-api');
        }
      } else this.session.lastError = error.message;
      this.#emitState();
      throw error;
    }
  }

  async importModel(input) {
    if (this.bridgeChild || this.session.state === 'armed' || this.session.state === 'running') throw Object.assign(new Error('请先停止会话再导入模型'), { code: 'SESSION_ACTIVE' });
    const profile = await this.registry.importModel(input);
    this.#log('info', `已导入 ${profile.name} · ${profile.version} (${profile.hash.slice(0, 12)})`, 'model');
    this.#emitState();
    return profile;
  }

  async inspectModelSource(id) {
    return this.registry.inspectSource(id);
  }

  async discoverModels() {
    const dirs = new Set([
      path.join(this.config.modelRepoRoot, 'models'),
      path.join(this.workspaceRoot, 'alpha-ark-v031', 'models'),
      path.join(this.workspaceRoot, 'models'),
    ]);
    for (const dir of String(process.env.CLIENT_MODEL_DIRS || '').split(path.delimiter)) if (dir && dir.trim()) dirs.add(path.resolve(dir.trim()));
    const discovered = await discoverCheckpoints([...dirs]);
    const existing = this.registry.list();
    const activeId = this.registry.getActive()?.id || null;
    return discovered.map((item) => {
      const stem = path.basename(item.netPath);
      const parent = path.basename(path.dirname(item.netPath));
      const suggestedName = parent === 'models' ? stem : parent;
      const known = existing.find((profile) => profile.hash === item.hash);
      return {
        netPath: item.netPath,
        hash: item.hash,
        bytes: item.bytes,
        metadata: item.metadata,
        suggestedName,
        suggestedVersion: 'workspace',
        alreadyImported: known ? { id: known.id, name: known.name, version: known.version, active: known.id === activeId } : null,
      };
    });
  }

  async removeModel(id) {
    if (this.bridgeChild || this.session.state === 'armed' || this.session.state === 'running') throw Object.assign(new Error('请先停止会话再删除模型版本'), { code: 'SESSION_ACTIVE' });
    const profile = await this.registry.remove(id);
    this.#log('info', `已删除模型版本 ${profile.name} · ${profile.version}`, 'model');
    this.#emitState();
    return profile;
  }

  async updateSettings(patch) {
    const allowed = ['modelRepoRoot', 'spRepo', 'apiPort', 'hubUrl', 'channel', 'hubRoot', 'lanEnabled', 'gatewayPort', 'tlsKeyPath', 'tlsCertPath', 'akLiveRecordsDir'];
    const next = { ...this.config };
    for (const key of allowed) if (Object.hasOwn(patch || {}, key)) next[key] = patch[key];
    next.modelRepoRoot = path.resolve(String(next.modelRepoRoot || this.modelRepoRoot));
    next.spRepo = path.resolve(String(next.spRepo || this.spRepoDefault));
    next.apiPort = safePort(next.apiPort, 18787);
    next.gatewayPort = safePort(next.gatewayPort, 18778);
    next.channel = next.channel === 'file' ? 'file' : 'http';
    next.hubUrl = String(next.hubUrl || '').trim();
    next.hubRoot = String(next.hubRoot || '').trim();
    next.lanEnabled = next.lanEnabled === true;
    next.tlsKeyPath = String(next.tlsKeyPath || '').trim();
    next.tlsCertPath = String(next.tlsCertPath || '').trim();
    next.akLiveRecordsDir = String(next.akLiveRecordsDir || '').trim();
    if (next.lanEnabled && (!next.tlsKeyPath || !next.tlsCertPath)) throw new Error('启用 LAN 前必须配置受信任的 TLS 证书和私钥');
    if (next.lanEnabled) {
      try {
        const [key, cert] = await Promise.all([fs.readFile(next.tlsKeyPath), fs.readFile(next.tlsCertPath)]);
        createSecureContext({ key, cert, minVersion: 'TLSv1.2' });
      } catch (error) { throw new Error(`TLS 证书或私钥不可用：${error.message}`); }
    }
    if (next.channel === 'file' && !next.hubRoot) throw new Error('file channel 需要 hubRoot');
    if (next.channel === 'http') {
      const u = new URL(next.hubUrl);
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('hubUrl 必须是无凭据的 HTTP(S) URL');
    }
    const previous = this.config;
    const modelChanged = previous.modelRepoRoot !== next.modelRepoRoot || previous.spRepo !== next.spRepo || previous.apiPort !== next.apiPort;
    const bridgeChanged = previous.hubUrl !== next.hubUrl || previous.channel !== next.channel || previous.hubRoot !== next.hubRoot;
    if (this.bridgeChild && (modelChanged || bridgeChanged)) throw Object.assign(new Error('请先停止 bridge，再修改模型或 hub 配置'), { code: 'SESSION_ACTIVE' });
    if (modelChanged && (this.session.state === 'armed' || this.session.state === 'running')) throw Object.assign(new Error('真实会话已 arm，不能在会话中切换模型或运行目录'), { code: 'SESSION_ACTIVE' });
    const activeId = this.registry.getActive()?.id || null;
    if (modelChanged && this.apiChild) await this.#stopChild(this.apiChild);
    this.apiChild = modelChanged ? null : this.apiChild;
    if (modelChanged) this.apiInfo = null;
    this.config = next;
    await this.#persistConfig();
    if (previous.modelRepoRoot !== next.modelRepoRoot) {
      this.registry = new ModelRegistry({ dataDir: this.dataDir, defaultNetPath: defaultNetPathFor(next.modelRepoRoot, this.workspaceRoot) });
      await this.registry.init();
    }
    if (modelChanged) {
      const active = (activeId && this.registry.get(activeId)) || this.registry.getActive() || this.registry.list()[0];
      if (active) await this.activateModel(active.id, { startup: true });
    }
    this.#log('info', modelChanged ? '设置已保存，模型服务已按新配置重启并验证' : '设置已保存');
    this.#emitState();
    return this.settings({ includeLocal: true });
  }

  settings({ includeLocal = false } = {}) {
    const result = { ...this.config };
    if (!includeLocal) {
      result.spRepo = undefined;
      result.modelRepoRoot = undefined;
      result.hubRoot = undefined;
      result.tlsKeyPath = undefined;
      result.tlsCertPath = undefined;
      result.akLiveRecordsDir = undefined;
    }
    return result;
  }

  status({ includeLocal = false } = {}) {
    const active = this.registry.getActive();
    const model = active ? {
      id: active.id,
      name: active.name,
      version: active.version,
      hash: active.hash,
      metadata: active.metadata,
      bytes: active.bytes,
      sourceChanged: null,
      ...(includeLocal ? { netPath: active.netPath, sourcePath: active.sourcePath } : {}),
    } : null;
    const info = this.apiInfo ? JSON.parse(JSON.stringify(this.apiInfo)) : null;
    if (info && !includeLocal) {
      delete info.repo;
      if (info.net) delete info.net.path;
    }
    const logs = this.logs.slice(-80).map((entry) => includeLocal ? entry : { ...entry, message: redactRemoteLine(entry.message) });
    return {
      model,
      modelApi: { running: !!this.apiChild && this.apiChild.exitCode === null, port: this.config.apiPort, info, error: this.session.lastError ? (includeLocal ? this.session.lastError : redactRemoteLine(this.session.lastError)) : null },
      bridge: { running: !!this.bridgeChild && this.bridgeChild.exitCode === null },
      session: { ...this.session, ...(includeLocal ? {} : { lastError: this.session.lastError ? redactRemoteLine(this.session.lastError) : null }) },
      settings: this.settings({ includeLocal }),
      logs,
      devices: this.auth?.listDevices?.() || [],
    };
  }

  akLiveRecordsDir() {
    return resolveAkLiveRecordsDir({ configured: this.config.akLiveRecordsDir });
  }

  async akLiveStatus({ includeLocal = false } = {}) {
    return this.akLive.scan(this.akLiveRecordsDir(), { includeLocal });
  }

  attachAuth(auth) { this.auth = auth; }

  async startSession({ mode = 'dry-run' } = {}) {
    if (this.bridgeChild) throw Object.assign(new Error('bridge 已经运行'), { code: 'SESSION_ACTIVE' });
    if (!this.apiChild || !this.apiInfo) throw new Error('模型 API 尚未就绪');
    if (mode !== 'dry-run' && mode !== 'live') throw new Error('未知的会话模式');
    if (mode === 'live' && !this.session.armed) throw Object.assign(new Error('真实执行前请先在 PC 上显式确认 arm'), { code: 'ARM_REQUIRED' });
    const bridgePath = path.join(this.config.modelRepoRoot, 'live-exec', 'bridge.mjs');
    await fs.access(bridgePath);
    const args = ['--api', `http://127.0.0.1:${this.config.apiPort}`, '--channel', this.config.channel, '--poll', '1', '--verbose', '--fail-closed'];
    if (this.config.channel === 'file') args.push('--hub-root', this.config.hubRoot);
    else args.push('--hub', this.config.hubUrl);
    if (mode === 'dry-run') args.push('--dry');
    this.bridgeChild = this.#spawn(bridgePath, args, 'bridge');
    this.session = { state: mode === 'dry-run' ? 'dry-run' : 'running', mode, armed: mode === 'live', since: new Date().toISOString(), lastError: null };
    this.#log('info', mode === 'dry-run' ? 'dry-run 已启动；不会回填计划' : 'bridge 已 arm 并启动；游戏执行由外部 hub 控制', 'session');
    this.#emitState();
    return this.status({ includeLocal: false });
  }

  armSession() {
    if (!this.apiChild || !this.apiInfo) throw new Error('模型 API 未就绪，不能 arm');
    if (this.bridgeChild) throw new Error('请先停止 bridge，再 arm');
    this.session = { state: 'armed', mode: 'live', armed: true, since: new Date().toISOString(), lastError: null };
    this.#log('warn', 'PC 已显式确认真实执行 arm；启动 live bridge 前请确认外部 hub 的设备与局面', 'session');
    this.#emitState();
    return this.status({ includeLocal: false });
  }

  async pauseSession() {
    if (this.bridgeChild) await this.#stopChild(this.bridgeChild);
    this.bridgeChild = null;
    this.session = { state: 'paused', mode: this.session.mode, armed: false, since: this.session.since, lastError: 'decision bridge 已暂停；外部 hub 需单独检查/停止' };
    this.#log('warn', 'bridge 已暂停。此操作不会自动停止外部 hub 或游戏内动作', 'session');
    this.#emitState();
    return this.status({ includeLocal: false });
  }

  async resumeSession() {
    const mode = this.session.mode || 'dry-run';
    if (mode === 'live') throw Object.assign(new Error('真实会话恢复前必须重新 arm'), { code: 'ARM_REQUIRED' });
    this.session.state = 'stopped';
    return this.startSession({ mode: 'dry-run' });
  }

  async stopSession() {
    if (this.bridgeChild) await this.#stopChild(this.bridgeChild);
    this.bridgeChild = null;
    this.session = { state: 'stopped', mode: null, armed: false, since: null, lastError: null };
    this.#log('info', 'bridge 已停止；外部 hub 未被关闭', 'session');
    this.#emitState();
    return this.status({ includeLocal: false });
  }

  async shutdown() {
    await this.stopSession();
    if (this.apiChild) await this.#stopChild(this.apiChild);
    this.apiChild = null;
    this.apiInfo = null;
  }
}
