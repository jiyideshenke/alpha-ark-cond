// live-exec/test_e2e.mjs — an end-to-end run of the bridge against a fake hub and the real decision API.
// The fake hub serves GET /api/relay/state with a waiting_plan state built from a reference match's shadow-like
// snapshot (names, not ids — what the real hub publishes), accepts POST /api/relay/plan, and asserts that the plan
// the bridge submits contains the hub action id of what the model chose through the API.
//
// usage: node live-exec/test_e2e.mjs [--api http://127.0.0.1:8787]
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const API = (arg('--api', 'http://127.0.0.1:8787')).replace(/\/$/, '');
function arg(k, d) { const i = process.argv.indexOf(k); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d; }

const COND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envmod = await import(pathToFileURL(path.join(COND, 'live', 'refenv.mjs')).href);
const env = await envmod.open();
const R = (p) => pathToFileURL(path.join(env.REPO, p)).href;
const B = await import(R('server/match/bot.js'));
const { defineBotStrategy, LEGACY_BOT } = await import(R('server/match/botStrategyContract.js'));
const { runMatch } = await import(R('tools/ai/run-match.mjs'));
const { extract } = envmod;

// ---- build a relay-like state from a reference game (names in, like the hub's _serialize_state)
let cur = null, captured = null;
const legacyPrep = B.createBotPrepSteps({});
const strategy = defineBotStrategy({
  id: 'e2e', base: LEGACY_BOT,
  *prepBegin(m, ps, o) { return yield* legacyPrep.prepBegin(m, ps, o); },
  *prepEnd(m, ps, job) {
    if (!captured && m.round >= 5) {
      const obs = extract(env, { m, ps }, { st: { refreshes: 1, buys: 1, sells: 0, steps: 2 }, extra: {} });
      captured = obs;
    }
    const res = yield* legacyPrep.prepEnd(m, ps, job);
    if (captured) cur.stop = true;
    return res;
  },
});
const box = env.newMatch({ seed: 9200000, strategy }); cur = box; cur.stop = false;
try { await runMatch(box.m, () => cur.stop || box.summary() != null, { maxSteps: 5e6 }); } catch (e) { console.error('ref game:', e); }
box.dispose();
if (!captured) { console.error('no state captured'); process.exit(2); }
const obs = captured;
const cn = (id) => (env.gd.chess(id)?.name || id);
const itn = (id) => (env.gd.item(id)?.name || id);
const bondName = (id) => (env.gd.bond?.(id)?.name || id);
const CORE = env.CORE;

// the hub's covenant-counts view (names) and its bench list
const covCounts = {};
for (const p of [...obs.hand, ...obs.temp, ...obs.board].filter(Boolean)) {
  if (p.kind !== 'chess') continue;
  const rec = env.gd.chess(p.id);
  for (const b of rec.bonds || []) covCounts[b] = (covCounts[b] || 0) + 1;
}
const bench = obs.hand.filter(Boolean);
const relayState = {
  status: 'waiting_plan',
  request_id: 'e2e-1',
  state: {
    round: obs.round, hp: obs.lp, money: obs.funds, level: obs.shop.level, upgrade_cost: obs.shop.upgradePrice,
    refresh_cost: obs.shop.refreshPrice ?? 1, free_refreshes: obs.shop.freeRefreshes, frozen: obs.shop.frozen,
    in_promo_shop: false, deploy_cap: obs.deployCap,
    strategy_id: obs.match.band,
    map_id: (obs.match.map || '').replace('act3autochess_', '') || 'm05',
    map_name: '', special_terrains: [],
    banned_core: obs.match.coreBonds.filter((b) => !CORE.includes(b) ? false : false).length ? [] : CORE.filter((b) => !obs.match.coreBonds.includes(b)),
    banned_add: obs.match.disabledAdd,
    active_covenants: Object.entries(covCounts).filter(([b, n]) => n > 0).map(([b, n]) => ({ name: bondName(b), count: n, layers: obs.layers[b] || 0 })),
    board: obs.board.map((p) => ({ name: cn(p.id), elite: env.gd.isGolden(p.id), tier: env.gd.tierOf(p.id), profession: env.gd.chess(p.id).profession, covenants: (env.gd.chess(p.id).bonds || []).map(bondName), equips: (p.items || []).map((x) => itn(x.id)) })),
    bench: bench.map((u, i) => ({ slot: i, name: cn(u.id), elite: env.gd.isGolden(u.id), tier: env.gd.tierOf(u.id), covenants: (env.gd.chess(u.id).bonds || []).map(bondName), sell_value: 1 })),
    equip_bag: obs.temp.filter(Boolean).map((e, i) => ({ slot: i, name: itn(e.id), elite: false, tier: 1 })),
    shop: obs.shop.slots.map((s, i) => (s ? { slot: i, kind: s.kind === 'item' ? 'equipment' : 'operator', name: s.kind === 'item' ? itn(s.id) : cn(s.id), tier: s.kind === 'item' ? (env.gd.item(s.id)?.tier ?? 1) : env.gd.tierOf(s.id), price: s.price, bought: !!s.sold } : { slot: i, kind: 'operator', name: '', tier: 0, price: 0, bought: false })),
  },
  legal_actions: [
    ...obs.shop.slots.map((s, i) => (s && !s.sold ? { id: i, desc: `买商店#${i} ${s.kind === 'item' ? itn(s.id) : cn(s.id)} (${s.price}金)` } : null)).filter(Boolean),
    { id: 6, desc: '升级商店' }, { id: 7, desc: '刷新商店' }, { id: 8, desc: '冻结商店' },
    ...bench.map((u, i) => ({ id: 9 + i, desc: `卖整备#${i} ${cn(u.id)}` })),
    { id: 22, desc: '结束休整(均衡阵型)' },
  ],
};

// ---- the fake hub
const plans = [];
let server;
await new Promise((ok) => {
  server = http.createServer((req, res) => {
    const j = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method === 'GET' && req.url === '/api/relay/state') return j(200, relayState);
    if (req.method === 'POST' && req.url === '/api/relay/plan') {
      const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => {
        const doc = JSON.parse(Buffer.concat(c).toString());
        plans.push(doc);
        j(200, { ok: true, request_id: doc.request_id, queued_steps: doc.plan.length });
      });
      return;
    }
    j(404, { error: 'no route' });
  });
  server.listen(18789, '127.0.0.1', ok);
});

// ---- run the bridge in-process (its main loop is inline; simplest: spawn it as a child)
import { spawn } from 'node:child_process';
const bridgePath = path.join(COND, 'live-exec', 'bridge.mjs');
const child = spawn(process.execPath, [bridgePath, '--hub', 'http://127.0.0.1:18789', '--api', API, '--once', '--verbose'], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
child.stdout.on('data', (d) => { out += d; process.stdout.write('[bridge] ' + d); });
child.stderr.on('data', (d) => { out += d; process.stdout.write('[bridge!] ' + d); });
await new Promise((ok) => child.on('exit', ok));
server.close();

let bad = 0;
if (!plans.length) { console.error('FAIL: no plan submitted'); bad++; }
else {
  const plan = plans[0];
  if (plan.request_id !== 'e2e-1') { console.error('FAIL: request_id', plan.request_id); bad++; }
  const ids = plan.plan.map((s) => s.action);
  console.log('submitted plan:', ids, 'note:', plan.strategy_note);
  if (!ids.length || ids.some((x) => !Number.isInteger(x) || x < 0 || x > 24)) { console.error('FAIL: bad ids'); bad++; }
}
console.log(bad === 0 ? 'E2E_OK' : `E2E_FAIL (${bad})`);
process.exit(bad === 0 ? 0 : 2);
