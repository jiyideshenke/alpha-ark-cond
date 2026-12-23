import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';

const CONTENT_TYPE = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json; charset=utf-8',
};
const json = (res, status, body) => {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text), 'cache-control': 'no-store' });
  res.end(text);
};
const readBody = (req, limit = 1 << 20) => new Promise((resolve, reject) => {
  const parts = []; let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > limit) { reject(Object.assign(new Error('请求过大'), { status: 413 })); req.destroy(); return; }
    parts.push(chunk);
  });
  req.on('end', () => {
    if (!parts.length) return resolve({});
    try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); }
    catch { reject(Object.assign(new Error('请求体不是有效 JSON'), { status: 400 })); }
  });
  req.on('error', reject);
});
const sendError = (res, error) => json(res, error.status || 400, { error: String(error.message || error), code: error.code || 'REQUEST_FAILED' });
const secureHeaders = (res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('content-security-policy', "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
};
const localIps = () => Object.values(os.networkInterfaces()).flatMap((list) => list || []).filter((x) => !x.internal && x.family === 'IPv4').map((x) => x.address);

export function createGateway({ controller, auth, staticRoot }) {
  let server = null;
  let listenHost = '127.0.0.1';
  let scheme = 'http';
  const staticDir = path.resolve(staticRoot);

  const bind = async () => {
    const settings = controller.settings({ includeLocal: true });
    listenHost = settings.lanEnabled ? '0.0.0.0' : '127.0.0.1';
    scheme = settings.lanEnabled ? 'https' : 'http';
    let createServer = http.createServer;
    let options;
    if (settings.lanEnabled) {
      const [key, cert] = await Promise.all([fs.readFile(settings.tlsKeyPath), fs.readFile(settings.tlsCertPath)]);
      options = { key, cert, minVersion: 'TLSv1.2' };
      createServer = (handler) => https.createServer(options, handler);
    }
    server = createServer(handler);
    await new Promise((resolve, reject) => {
      const onError = (error) => { server.off('listening', onListen); reject(error); };
      const onListen = () => { server.off('error', onError); resolve(); };
      server.once('error', onError);
      server.once('listening', onListen);
      server.listen(settings.gatewayPort, listenHost);
    });
    return { host: listenHost, port: settings.gatewayPort, scheme };
  };

  const reconfigure = async () => {
    if (server) await new Promise((resolve) => server.close(() => resolve()));
    server = null;
    return bind();
  };

  async function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { return false; }
    const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.resolve(staticDir, requested);
    if (file !== staticDir && !file.startsWith(staticDir + path.sep)) return false;
    let body;
    try { body = await fs.readFile(file); }
    catch {
      if (path.extname(requested)) return false;
      try { body = await fs.readFile(path.join(staticDir, 'index.html')); }
      catch { return false; }
    }
    res.writeHead(200, { 'content-type': CONTENT_TYPE[path.extname(file)] || 'application/octet-stream', 'cache-control': path.basename(file).startsWith('assets-') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    if (req.method === 'HEAD') res.end(); else res.end(body);
    return true;
  }

  async function handler(req, res) {
    secureHeaders(res);
    const base = `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host || 'localhost'}`;
    const url = new URL(req.url || '/', base);
    if (!url.pathname.startsWith('/api/')) {
      if (await serveStatic(req, res, url)) return;
      return json(res, 404, { error: 'not found' });
    }

    const origin = req.headers.origin;
    let crossOrigin = false;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const capacitorOrigin = controller.settings({ includeLocal: true }).lanEnabled && ['https://localhost', 'http://localhost'].includes(origin);
        if (originHost !== req.headers.host) {
          if (!capacitorOrigin) return json(res, 403, { error: 'origin not allowed' });
          crossOrigin = true;
          res.setHeader('access-control-allow-origin', origin);
          res.setHeader('vary', 'Origin');
        }
      } catch { return json(res, 403, { error: 'origin not allowed' }); }
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-max-age': '600',
      });
      res.end();
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/pair') {
      try {
        if (scheme !== 'https' && req.socket.remoteAddress !== '127.0.0.1' && req.socket.remoteAddress !== '::1' && !String(req.socket.remoteAddress || '').endsWith('127.0.0.1')) throw Object.assign(new Error('远程配对需要 TLS'), { status: 403 });
        const body = await readBody(req);
        const paired = await auth.pair(body.code, body.name);
        return json(res, 200, paired);
      } catch (error) { return sendError(res, error); }
    }

    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const principal = auth.authenticate(token);
    if (!principal) return json(res, 401, { error: '需要有效的客户端 token' });
    const localOnly = () => principal.role === 'local';
    if (req.method === 'GET' && url.pathname === '/api/status') return json(res, 200, controller.status({ includeLocal: localOnly() }));
    if (req.method === 'GET' && url.pathname === '/api/models') return json(res, 200, { models: controller.registry.list().map((m) => ({ ...m, ...(localOnly() ? {} : { sourcePath: undefined, netPath: undefined }) })) });
    if (req.method === 'GET' && url.pathname === '/api/aklive') {
      try { return json(res, 200, await controller.akLiveStatus({ includeLocal: localOnly() })); }
      catch (error) { return sendError(res, error); }
    }
    if (req.method === 'GET' && url.pathname === '/api/settings') {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可查看设置' });
      return json(res, 200, controller.settings({ includeLocal: true }));
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可修改设置' });
      try {
        const body = await readBody(req);
        const settings = await controller.updateSettings(body);
        res.writeHead(202, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ settings, gatewayRestarting: true }));
        setTimeout(() => reconfigure().catch((error) => controller.emit('event', { at: new Date().toISOString(), level: 'error', source: 'gateway', message: `网关重启失败：${error.message}` })), 150);
        return;
      } catch (error) { return sendError(res, error); }
    }
    if (req.method === 'POST' && url.pathname === '/api/models/import') {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可导入模型' });
      try { return json(res, 201, { model: await controller.importModel(await readBody(req)) }); }
      catch (error) { return sendError(res, error); }
    }
    if (req.method === 'GET' && url.pathname === '/api/models/discover') {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可发现本地模型' });
      try { return json(res, 200, { candidates: await controller.discoverModels() }); }
      catch (error) { return sendError(res, error); }
    }
    const modelItemRoute = url.pathname.match(/^\/api\/models\/([A-Za-z0-9-]+)$/);
    if (req.method === 'DELETE' && modelItemRoute) {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可删除模型版本' });
      try { return json(res, 200, { ok: true, removed: await controller.removeModel(modelItemRoute[1]) }); }
      catch (error) { return sendError(res, error); }
    }
    const modelRoute = url.pathname.match(/^\/api\/models\/([A-Za-z0-9-]+)\/(activate|inspect)$/);
    if (req.method === 'POST' && modelRoute) {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可切换/验证模型' });
      try {
        const [, id, action] = modelRoute;
        if (action === 'activate') return json(res, 200, { info: await controller.activateModel(id) });
        return json(res, 200, { inspection: await controller.inspectModelSource(id) });
      } catch (error) { return sendError(res, error); }
    }
    if (req.method === 'GET' && url.pathname === '/api/pairing') {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可生成配对码' });
      const settings = controller.settings({ includeLocal: true });
      if (!settings.lanEnabled || scheme !== 'https') return json(res, 409, { error: '请先启用 HTTPS LAN Gateway' });
      return json(res, 200, { devices: auth.listDevices(), pairing: null, ips: localIps(), port: settings.gatewayPort });
    }
    if (req.method === 'POST' && url.pathname === '/api/pairing') {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可生成配对码' });
      const settings = controller.settings({ includeLocal: true });
      if (!settings.lanEnabled || scheme !== 'https') return json(res, 409, { error: '请先启用 HTTPS LAN Gateway' });
      const pair = auth.createPairing();
      const ip = localIps()[0];
      if (!ip) return json(res, 503, { error: '没有可用的局域网 IPv4 地址' });
      const pairingUrl = `${scheme}://${ip}:${settings.gatewayPort}/#pair=${pair.code}`;
      return json(res, 200, { pairingUrl, expiresAt: pair.expiresAt, devices: auth.listDevices() });
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/api/devices/')) {
      if (!localOnly()) return json(res, 403, { error: '仅 PC 可解除设备配对' });
      await auth.removeDevice(decodeURIComponent(url.pathname.slice('/api/devices/'.length)));
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' });
      res.write(`event: state\ndata: ${JSON.stringify(controller.status({ includeLocal: localOnly() }))}\n\n`);
      const onEvent = (entry) => res.write(`event: log\ndata: ${JSON.stringify(entry)}\n\n`);
      const onState = (state) => res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
      controller.on('event', onEvent); controller.on('state', onState);
      const heartbeat = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => { clearInterval(heartbeat); controller.off('event', onEvent); controller.off('state', onState); });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/session/arm') {
      if (!localOnly()) return json(res, 403, { error: 'arm 只能在 PC 上确认' });
      try { return json(res, 200, controller.armSession()); } catch (error) { return sendError(res, error); }
    }
    if (req.method === 'POST' && url.pathname === '/api/session/start') {
      if (!localOnly()) return json(res, 403, { error: '启动会话只能在 PC 上确认' });
      try { return json(res, 200, await controller.startSession(await readBody(req))); } catch (error) { return sendError(res, error); }
    }
    if (req.method === 'POST' && url.pathname === '/api/session/pause') {
      try { return json(res, 200, await controller.pauseSession()); } catch (error) { return sendError(res, error); }
    }
    if (req.method === 'POST' && url.pathname === '/api/session/stop') {
      try { return json(res, 200, await controller.stopSession()); } catch (error) { return sendError(res, error); }
    }
    if (req.method === 'POST' && url.pathname === '/api/session/resume') {
      if (!localOnly()) return json(res, 403, { error: '恢复会话只能在 PC 上确认' });
      try { return json(res, 200, await controller.resumeSession()); } catch (error) { return sendError(res, error); }
    }
    return json(res, 404, { error: 'not found' });
  }

  return {
    start: bind,
    reconfigure,
    address: () => ({ host: listenHost, scheme, port: controller.config.gatewayPort }),
    close: async () => { if (server) await new Promise((resolve) => server.close(resolve)); server = null; },
  };
}
