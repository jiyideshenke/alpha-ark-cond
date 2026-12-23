// live/test_roundtrip.mjs — the proof that live/'s wire format loses nothing the net reads.
//
// Reference games are played by the remake's own bot (as env_full.mjs's teacher mode does). At three moments of every
// prep — its start, after the bot's economy steps, after its placement — the state is extracted (extract), passed through
// JSON, injected into a *different* match (inject: other seed, other opening draws) and the reference code is run on both:
// the candidates (type, ids, all 92 dynamic features, what each does), the tokens (every int and float column, the
// pointers) and the net's forward (every logit, the value). All of it must be identical.
//
// --dump <file.jsonl> also writes every state in the lines `sh_env attn-check <net> <file>` reads: the Rust engine's own
// forward of econ-v0.3.1-cond against this file's JS forward.
//
// usage: node live/test_roundtrip.mjs [--matches 8] [--rounds 16] [--seed 9200000] [--net <cur>] [--dump <jsonl>]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { HERE, ROOT, open, inject, extract, actOf } from './refenv.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d; };
const MATCHES = +arg('--matches', 8), ROUNDS = +arg('--rounds', 16), SEED0 = +arg('--seed', 9200000);
const NET = path.resolve(arg('--net', path.join(ROOT, 'models', 'econ-v0.3.1-cond', 'cur')));
const DUMP = arg('--dump', null);
const BAND = process.env.ECON_BAND || 'band_bonus';

const env = await open();
const R = (p) => pathToFileURL(path.join(env.REPO, p)).href;
const B = await import(R('server/match/bot.js'));
const { defineBotStrategy, LEGACY_BOT } = await import(R('server/match/botStrategyContract.js'));
const { runMatch } = await import(R('tools/ai/run-match.mjs'));
const net = env.loadAttn(NET);
const C = env.C;

const stat = { matches: 0, states: 0, compared: 0, cands: 0, tokens: 0, byKind: {}, equipCands: 0, linkCands: 0, sellItemCands: 0, itemTokens: 0, goldenUnits: 0, withLinks: 0, withOffers: 0, withOverflow: 0, maxRound: 0, fails: [] };
const dump = DUMP ? fs.openSync(DUMP, 'w') : null;
let bad = 0;

const FAILDIR = arg('--faildir', null);
function fail(msg) {
  if (stat.fails.length < 6) stat.fails.push(msg);
  bad++;
}
/** the state a comparison failed on, for inspection: --faildir <dir> */
function dumpFail(label, obs, cN, cI, inj) {
  if (!FAILDIR || bad > 3) return;
  fs.mkdirSync(FAILDIR, { recursive: true });
  const f = path.join(FAILDIR, `fail_${bad}_${label.replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}.json`);
  const list = (cs, of) => cs.map((c) => ({ id: [c.t, c.A, c.B, c.I, c.Y], act: actOf(c, of), dyn: Array.from(c.dyn) }));
  fs.writeFileSync(f, JSON.stringify({ label, obs, native: list(cN, (u) => u), wire: list(cI, inj.clientOf), warn: inj.warn }, null, 1));
  console.error('failed state written to', f);
}

const sameArr = (a, b) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const bytes = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength);
const sameBytes = (a, b) => a.length === b.length && Buffer.compare(bytes(a), bytes(b)) === 0;

function checkOne(box, label, st, extra, score) {
  // (a throw inside a bot job is the match's to log and swallow: here it is the test's own failure)
  try { checkOneInner(box, label, st, extra, score); } catch (e) { fail(`${label}: ${String(e?.stack || e).slice(0, 400)}`); }
}

function checkOneInner(box, label, st, extra, score) {
  const { m, ps } = box;
  const ctxN = C.context(m, ps), cN = C.enumerate(m, ps, ctxN, 'econ', extra);
  const tN = env.tokens(m, ps, ctxN, st, 'econ', score, cN);
  const oN = env.forward(net, tN.ti, tN.tf, tN.ptr, cN);
  if (process.env.LIVE_TEST_TRACE) console.error(`${label}: hand=${ps.hand.filter(Boolean).length} board=${ps.board.size} temp=${ps.temp.filter(Boolean).length} funds=${ps.funds} slots=${ps.shop.slots.length} cands=${cN.map((c) => c.act.kind).join(',')}`);
  stat.states++; stat.cands += cN.length; stat.tokens += tN.ti.length / 17; stat.maxRound = Math.max(stat.maxRound, m.round);
  for (const c of cN) { const k = c.act.kind + (c.act.kind === 'sell' && !c.A && c.I ? 'Item' : ''); stat.byKind[k] = (stat.byKind[k] || 0) + 1; }
  stat.itemTokens += tN.ti.length / 17 - 1 - ps.allChess().length - Math.min(8, ps.shop.slots.length) - C.BONDS.length;
  stat.goldenUnits += ps.allChess().filter((p) => ps.gd.isGolden(p.id)).length;
  if (ps._econLinks?.size) stat.withLinks++;
  if (ps.offers?.length) stat.withOffers++;
  if (ps.temp.length > env.TEMP_SIZE) stat.withOverflow++;
  if (dump && cN.length > 1 && !bad) fs.writeSync(dump, JSON.stringify({ ti: Array.from(tN.ti), tf: Array.from(tN.tf), ptr: tN.ptr, cands: cN.map((c) => [c.t, c.A, c.B, c.I, c.Y, ...c.dyn]), lg: Array.from(oN.logits), v: oN.value }) + '\n');

  const obs = JSON.parse(JSON.stringify(extract(env, box, { st, extra, score })));
  const inj = inject(env, obs);
  try {
    const ctxI = C.context(inj.m, inj.ps), cI = C.enumerate(inj.m, inj.ps, ctxI, inj.phase, inj.extra);
    const tI = env.tokens(inj.m, inj.ps, ctxI, inj.st, inj.phase, inj.score, cI);
    const oI = env.forward(net, tI.ti, tI.tf, tI.ptr, cI);
    if (cN.length !== cI.length) { fail(`${label}: ${cN.length} native candidates, ${cI.length} after the wire`); dumpFail(label, obs, cN, cI, inj); return; }
    for (let k = 0; k < cN.length; k++) {
      const a = cN[k], b = cI[k];
      const id = (c) => `t${c.t} A${c.A} B${c.B} I${c.I} Y${c.Y}`;
      if (id(a) !== id(b)) { fail(`${label}: candidate ${k}: ${id(a)} → ${id(b)}`); break; }
      const aD = JSON.stringify(actOf(a, (u) => u)), bD = JSON.stringify(actOf(b, inj.clientOf));
      if (aD !== bD) { fail(`${label}: candidate ${k}: ${aD} → ${bD}`); break; }
      const j = a.dyn.findIndex((x, i) => !Object.is(x, b.dyn[i]));
      if (j >= 0) { fail(`${label}: candidate ${k} (${a.act.kind}) dyn[${j}]: ${a.dyn[j]} → ${b.dyn[j]}`); dumpFail(label, obs, cN, cI, inj); break; }
    }
    stat.compared++;
    if (!bad) {
      if (!sameBytes(tN.ti, tI.ti)) { const i = [...tN.ti].findIndex((x, q) => x !== tI.ti[q]); return fail(`${label}: ti[${i}] (token ${(i / 17) | 0}, column ${i % 17}): ${tN.ti[i]} → ${tI.ti[i]}`); }
      if (!sameBytes(tN.tf, tI.tf)) { const i = [...tN.tf].findIndex((x, q) => !Object.is(x, tI.tf[q])); return fail(`${label}: tf[${i}] (token ${(i / 32) | 0}, column ${i % 32}): ${tN.tf[i]} → ${tI.tf[i]}`); }
      if (!sameArr(tN.ptr.flat(), tI.ptr.flat())) return fail(`${label}: pointers differ`);
      if (!sameBytes(oN.logits, oI.logits) || !Object.is(oN.value, oI.value)) return fail(`${label}: the forward differs`);
    }
  } finally { inj.dispose(); }
}

function checkOneOffer(box, label) {
  const { m, ps } = box;
  const ctxN = C.context(m, ps), cN = C.enumerate(m, ps, ctxN, 'offer', {});
  const tN = env.tokens(m, ps, ctxN, { refreshes: 0, buys: 0, sells: 0, steps: 1 }, 'offer', null, cN);
  const oN = env.forward(net, tN.ti, tN.tf, tN.ptr, cN);
  stat.states++; stat.compared++; stat.cands += cN.length; stat.tokens += tN.ti.length / 17; stat.withOffers++;
  if (dump && cN.length > 1 && !bad) fs.writeSync(dump, JSON.stringify({ ti: Array.from(tN.ti), tf: Array.from(tN.tf), ptr: tN.ptr, cands: cN.map((c) => [c.t, c.A, c.B, c.I, c.Y, ...c.dyn]), lg: Array.from(oN.logits), v: oN.value }) + '\n');
  const obs = JSON.parse(JSON.stringify(extract(env, box, { st: { refreshes: 0, buys: 0, sells: 0, steps: 1 }, extra: {}, phase: 'offer' })));
  const inj = inject(env, obs);
  try {
    const ctxI = C.context(inj.m, inj.ps), cI = C.enumerate(inj.m, inj.ps, ctxI, inj.phase, inj.extra);
    const tI = env.tokens(inj.m, inj.ps, ctxI, inj.st, inj.phase, inj.score, cI);
    const oI = env.forward(net, tI.ti, tI.tf, tI.ptr, cI);
    if (cN.length !== cI.length) return fail(`${label}: ${cN.length} native candidates, ${cI.length} after the wire`);
    for (let k = 0; k < cN.length; k++) { const j = cN[k].dyn.findIndex((x, i) => !Object.is(x, cI[k].dyn[i])); if (j >= 0 || cN[k].t !== cI[k].t) return fail(`${label}: candidate ${k} differs at dyn[${j}]`); }
    if (!sameBytes(tN.ti, tI.ti)) { const i = [...tN.ti].findIndex((x, q) => x !== tI.ti[q]); return fail(`${label}: ti[${i}]: ${tN.ti[i]} → ${tI.ti[i]}`); }
    if (!sameBytes(tN.tf, tI.tf)) { const i = [...tN.tf].findIndex((x, q) => !Object.is(x, tI.tf[q])); return fail(`${label}: tf[${i}]: ${tN.tf[i]} → ${tI.tf[i]}`); }
    if (!sameArr(tN.ptr.flat(), tI.ptr.flat())) return fail(`${label}: pointers differ`);
    if (!sameBytes(oN.logits, oI.logits) || !Object.is(oN.value, oI.value)) return fail(`${label}: the forward differs`);
  } finally { inj.dispose(); }
}

const stFor = (r, k) => ({ refreshes: (r + k) % 4, buys: (2 * r + k) % 6, sells: (r + 2 * k) % 3, steps: (3 * r + 5 * k) % 14 });
const scoreFor = (r) => (r % 2 ? { total: 40 + r * 3.5, dmg: 20 + r, surv: 5 + r * 0.5, pen: r * 0.25 } : null);
const extraFor = (ps, k) => {
  if (k !== 2) return {};
  const board = [...ps.board.values()].find((p) => p.kind === 'chess'), bench = ps.hand.find((p) => p && p.kind === 'chess');
  const link = ps._econLinks ? [...ps._econLinks.keys()][0] : null;
  return { frozeThisPrep: ps.m.round % 3 === 0, fielded: new Set(board ? [board.uid] : []), benched: new Set(bench ? [bench.uid] : []), linked: new Set(link != null ? [link] : []) };   // cands.mjs reads Sets
};

let cur = null;
const legacyPrep = B.createBotPrepSteps({});
const strategy = defineBotStrategy({
  id: 'live-test', base: LEGACY_BOT,
  pickBand(m, ps) { return m.gd.bandIds().includes(BAND) && !m.bandTaken(BAND, ps.playerId) ? BAND : B.botPickBand(m, ps); },
  *prepBegin(m, ps, o) {
    if (cur && m.round >= 8 && m.round <= 12 && !ps.offers?.length && ps.shop.slots.filter(Boolean).length >= 3 && !checkOneOffer.done) {
      // a pending offer deferral: exactly the state a client that cannot hold the reward sends (the offer waits for
      // room). Build one from the shop's chess, then take the offer phase through the wire.
      checkOneOffer.done = true;
      const slots = ps.shop.slots.filter((s) => s && s.kind === 'chess').slice(0, 3).map((s) => ({ kind: 'chess', id: s.id, price: s.basePrice, sold: false }));
      if (slots.length === 3) {
        const saved = ps.offers; ps.offers = [{ tier: 5, source: 'test', label: '合成奖励', slots }];
        checkOneOffer(cur.box, `seed ${cur.seed} r${m.round} offerPhase`);
        ps.offers = saved;
      }
    }
    if (cur && m.round <= ROUNDS) checkOne(cur.box, `seed ${cur.seed} r${m.round} begin`, stFor(m.round, 0), extraFor(ps, 0), scoreFor(m.round));
    const res = yield* legacyPrep.prepBegin(m, ps, o);
    if (cur && m.round <= ROUNDS) checkOne(cur.box, `seed ${cur.seed} r${m.round} econ`, stFor(m.round, 1), extraFor(ps, 1), scoreFor(m.round));
    return res;
  },
  *prepEnd(m, ps, job) {
    const res = yield* legacyPrep.prepEnd(m, ps, job);
    try { C.autoLinks(m, ps); } catch (e) { if (cur) fail(`seed ${cur.seed} r${m.round}: autoLinks: ${String(e?.stack || e).slice(0, 300)}`); }
    if (cur) {
      if (m.round <= ROUNDS) checkOne(cur.box, `seed ${cur.seed} r${m.round} placed`, stFor(m.round, 2), extraFor(ps, 2), scoreFor(m.round));
      if (m.round >= ROUNDS) cur.stop = true;
    }
    return res;
  },
});

const t0 = Date.now();
for (let g = 0; g < MATCHES && !bad; g++) {
  const box = env.newMatch({ seed: SEED0 + g, strategy, log: process.env.LIVE_TEST_TRACE ? { info() {}, debug() {}, warn: (x) => console.error('[match warn]', x), error: (x) => console.error('[match error]', x) } : undefined });
  if (Object.keys(env.defaultLoadout).length) box.ps.loadout = env.defaultLoadout;
  cur = { box, seed: SEED0 + g, stop: false };
  try { await runMatch(box.m, () => cur.stop || box.summary() != null, { maxSteps: 5e6 }); } catch (e) { fail(`seed ${SEED0 + g}: the reference game stopped: ${String(e?.stack || e).slice(0, 300)}`); }
  stat.matches++;
  box.dispose(); cur = null;
}
if (dump != null) fs.closeSync(dump);
if (stat.compared !== stat.states) { bad++; stat.fails.push(`${stat.states - stat.compared} states were not compared`); }
if (!stat.states) { bad++; stat.fails.push('no state was sampled'); }
const out = { ok: bad === 0, ...stat, fails: stat.fails, net: NET, sec: +((Date.now() - t0) / 1000).toFixed(1) };
console.log(JSON.stringify(out, null, 1));
console.log(bad === 0 ? 'PARITY_OK' : `PARITY_FAIL (${bad})`);
process.exit(bad === 0 ? 0 : 2);
