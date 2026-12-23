// live/test_server.mjs — the API's own checks, no client needed: a state is extracted from a running reference game,
// POSTed to a running server, and the reply's winner is checked against the same decide() called in-process (the server
// must reproduce it bit for bit); a filtered legal list must return one of the legal candidates and must not move the
// others' logits. usage: node live/test_server.mjs [--port 18787]
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { HERE, ROOT, open, inject, extract, decide } from './refenv.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d; };
const PORT = +arg('--port', 18787);
const NET = path.resolve(arg('--net', path.join(ROOT, 'models', 'econ-v0.3.1-cond', 'cur')));
const BAND = process.env.ECON_BAND || 'band_bonus';

const post = (p, body) => new Promise((ok, no) => {
  const data = JSON.stringify(body);
  const req = http.request({ host: '127.0.0.1', port: PORT, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (res) => {
    const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => { try { ok({ code: res.statusCode, json: JSON.parse(Buffer.concat(c).toString()) }); } catch (e) { no(e); } });
  });
  req.on('error', no); req.end(data);
});
const get = (p) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port: PORT, path: p }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => ok({ code: res.statusCode, json: JSON.parse(Buffer.concat(c).toString()) })); }).on('error', no));

const env = await open();
const R = (p) => pathToFileURL(path.join(env.REPO, p)).href;
const B = await import(R('server/match/bot.js'));
const { defineBotStrategy, LEGACY_BOT } = await import(R('server/match/botStrategyContract.js'));
const { runMatch } = await import(R('tools/ai/run-match.mjs'));
const net = env.loadAttn(NET);

const health = await get('/health');
const inf = await get('/v1/info');
let bad = 0;
const fail = (m) => { bad++; console.error('FAIL:', m); };
if (health.code !== 200 || health.json.ok !== true) fail(`health: ${health.code} ${JSON.stringify(health.json)}`);
if (inf.json.condition.loadoutId !== 0) fail(`info: loadoutId ${inf.json.condition.loadoutId}`);

// a reference game to round 9; every prep's mid-econ state goes through the API
let cur = null; const sent = [];
const legacyPrep = B.createBotPrepSteps({});
const strategy = defineBotStrategy({
  id: 'live-server-test', base: LEGACY_BOT,
  pickBand(m, ps) { return m.gd.bandIds().includes(BAND) && !m.bandTaken(BAND, ps.playerId) ? BAND : B.botPickBand(m, ps); },
  *prepBegin(m, ps, o) { return yield* legacyPrep.prepBegin(m, ps, o); },
  *prepEnd(m, ps, job) {
    if (cur && m.round <= 9 && m.round >= 3) {
      const obs = JSON.parse(JSON.stringify(extract(env, cur, { st: { refreshes: 1, buys: 2, sells: 0, steps: 3 }, extra: {}, score: null })));
      obs.top = 6; obs.debug = false;
      sent.push({ round: m.round, obs });
    }
    const res = yield* legacyPrep.prepEnd(m, ps, job);
    if (cur && m.round >= 9) cur.stop = true;
    return res;
  },
});
const box = env.newMatch({ seed: 9200000, strategy });
cur = box; cur.stop = false;
try { await runMatch(box.m, () => cur.stop || box.summary() != null, { maxSteps: 5e6 }); } catch (e) { fail(`reference game: ${String(e?.stack || e).slice(0, 200)}`); }
box.dispose(); cur = null;
if (!sent.length) fail('no state was sampled');

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const { round, obs } of sent) {
  const local = decide(env, net, obs, { top: 6 });
  const r = await post('/v1/decide', obs);
  if (r.code !== 200) { fail(`r${round}: HTTP ${r.code} ${JSON.stringify(r.json)}`); continue; }
  const j = r.json;
  for (const k of ['action', 'text', 'logit', 'prob', 'value', 'n_candidates', 'n_scored', 'tokens']) if (!same(j[k], local[k])) fail(`r${round}: ${k}: server ${JSON.stringify(j[k])} vs local ${JSON.stringify(local[k])}`);
  if (!same(j.ranked.map((x) => [x.action, x.logit]), local.ranked.map((x) => [x.action, x.logit]))) fail(`r${round}: ranked differs`);
  // a filtered legal list (when the hand is empty there is nothing to filter down to and the server must refuse);
  // the winner must be legal and no kept candidate's logit may move
  const legalSell = obs.hand.filter(Boolean).map((p) => ({ kind: 'sell', uid: p.uid }));
  if (!legalSell.length) { console.log(`r${round}: no sells legal, filtered check skipped`); continue; }
  const r2 = await post('/v1/decide', { ...obs, legal: legalSell });
  if (r2.code !== 200) fail(`r${round} filtered: HTTP ${r2.code} ${JSON.stringify(r2.json)}`);
  else {
    const j2 = r2.json;
    if (j2.action.kind !== 'sell' || !legalSell.some((L) => L.uid === j2.action.uid)) fail(`r${round} filtered: winner ${JSON.stringify(j2.action)} is not a legal sell`);
    if (j2.n_candidates !== local.n_candidates) fail(`r${round} filtered: candidate count moved (${j2.n_candidates} vs ${local.n_candidates})`);
    for (const w of j2.ranked) {
      const m = local.ranked.find((x) => same(x.action, w.action));
      if (m && !Object.is(w.logit, m.logit)) fail(`r${round} filtered: ${JSON.stringify(w.action)} logit moved ${w.logit} → ${m.logit}`);
    }
    if (local.ranked[0].action.kind === 'sell' && legalSell.some((L) => same(L, local.ranked[0].action)) && !same(j2.action, local.ranked[0].action)) fail(`r${round} filtered: the unfiltered winner was legal but the filtered one differs`);
  }
  console.log(`r${round}: ${local.action.kind} ${JSON.stringify(local.action)} p=${local.prob.toFixed(3)} v=${local.value.toFixed(2)} scored ${local.n_scored}/${local.n_candidates} in ${local.ms} ms; server ok`);
}
// bad input → a clean 400
const rBad = await post('/v1/decide', { v: 1, round: 1, hand: 'no' });
if (rBad.code !== 400) fail(`bad input: HTTP ${rBad.code}`);
const rBad2 = await post('/v1/decide', { v: 99, round: 1 });
if (rBad2.code !== 400) fail(`bad wire: HTTP ${rBad2.code}`);
const t0 = performance.now();
await post('/v1/decide', sent[0].obs);
console.log(`latency (one decide over HTTP, warm): ${(performance.now() - t0).toFixed(1)} ms`);
console.log(bad === 0 ? 'SERVER_OK' : `SERVER_FAIL (${bad})`);
process.exit(bad === 0 ? 0 : 2);
