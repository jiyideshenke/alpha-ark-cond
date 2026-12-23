// live/server.mjs — the model API: one HTTP POST per prep decision.
//
//   POST /v1/decide   body: the observed state (live/refenv.mjs's wire format, "v": 1)
//                     → { action, text, logit, prob, value, n_candidates, n_scored, dropped, ranked, tokens, ms, warnings }
//   GET  /v1/info     the loaded net, the data version, the condition columns, the switch values
//   GET  /health      → { ok: true }
//
// The net and the reference environment are loaded once at startup (the data set takes ~1 s). Every decide() call builds
// a fresh reference match, injects the observed state, enumerates → tokenizes → forwards with the reference code and
// disposes the match: no state carries between calls. Candidates can be restricted with the request's `legal` (a list of
// descriptors; each may name just a kind, or also its slot / uid / item / target …) — the model then chooses within what
// the caller can execute; scoring is per candidate, so restricting changes no other candidate's logit.
//
// usage: node live/server.mjs [--port 8787] [--host 127.0.0.1] [--net <cur>] [--verbose]
//   LIVE_TOKEN=<secret> requires `Authorization: Bearer <secret>` on every call.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, decide, WIRE } from './refenv.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d; };
const PORT = +arg('--port', +(process.env.LIVE_PORT || 8787));
const HOST = arg('--host', process.env.LIVE_HOST || '127.0.0.1');
const NET = path.resolve(arg('--net', path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'models', 'econ-v0.3.1-cond', 'cur')));
const VERBOSE = arg('--verbose', null) != null || process.env.LIVE_VERBOSE === '1';
const TOKEN = process.env.LIVE_TOKEN || null;
const MAX_BODY = 8 << 20;

const env = await open();
const net = env.loadAttn(NET);
console.log(`live server: net ${NET} (d${net.spec.d} ${net.spec.layers}L, dyn ${net.dynW}), data ${env.info().version}, wire ${WIRE}`);
const info = () => ({ ...env.info(), net: { path: NET, d: net.spec.d, layers: net.spec.layers, heads: net.spec.heads, dyn: net.dynW }, endpoints: ['GET /health', 'GET /v1/info', 'POST /v1/decide'] });

function reply(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (TOKEN) {
    const got = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (got !== TOKEN) return reply(res, 401, { error: 'bad token' });
  }
  if (req.method === 'GET' && url.pathname === '/health') return reply(res, 200, { ok: true });
  if (req.method === 'GET' && url.pathname === '/v1/info') return reply(res, 200, info());
  if (req.method !== 'POST' || url.pathname !== '/v1/decide') return reply(res, 404, { error: `no route ${req.method} ${url.pathname}` });
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { req.destroy(); return; } chunks.push(c); });
  req.on('end', () => {
    let obs;
    try { obs = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return reply(res, 400, { error: `body is not JSON: ${e.message}` }); }
    if (obs.v !== undefined && obs.v !== WIRE) return reply(res, 400, { error: `wire version ${obs.v}, this server speaks ${WIRE}` });
    try {
      const t0 = performance.now();
      const r = decide(env, net, obs, { sample: obs.sample === true, rnd: Math.random, top: +(obs.top ?? 8), debug: obs.debug === true });
      if (VERBOSE) console.log(`[${new Date().toISOString()}] decide r${obs.round} ${obs.phase || 'econ'}: ${(r.action.kind)} ${r.action.slot ?? r.action.uid ?? ''} p=${r.prob.toFixed(3)} v=${r.value.toFixed(2)} (${r.n_scored}/${r.n_candidates} scored, ${r.ms} ms, ${(performance.now() - t0 - r.ms).toFixed(1)} ms http) ${r.warnings.length ? 'warn: ' + r.warnings.join('; ') : ''}`);
      reply(res, 200, r);
    } catch (e) {
      reply(res, 400, { error: String(e?.message || e).slice(0, 500) });
    }
  });
  req.on('error', () => {});
});

server.listen(PORT, HOST, () => console.log(`listening on http://${HOST}:${PORT}  (POST /v1/decide)`));
