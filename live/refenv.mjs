// live/refenv.mjs — a reference match of the game remake (Stronghold-Protocol) that an *observed* state can be put into.
//
// The economy net (training/econ/full/attn) reads a prep step through three pieces of reference code: cands.mjs (the
// legal candidates of the step and their dynamic features), attn.mjs makeTokenizer (the tokens) and attn.mjs forward (the
// net). All three take the remake's own Match (m) and PlayerState (ps) and read the game's formulas from them — prices,
// sell prices, merges, bond counts, the shared pool. live/ does not port those formulas: it puts the observed state into a
// fresh reference match (the objects are plain and open) and calls the reference code itself.
//
//   observed state (JSON) → inject() → m, ps → C.context / C.enumerate / tokens / forward
//
// extract() is the inverse, the state of a running reference match as the same JSON. test_roundtrip.mjs plays reference
// games, extracts every prep state, injects it into another match and checks that the candidates, the tokens and the
// forward's outputs are identical to the native ones: the wire format loses nothing the net reads.
//
// The wire format (version 1; see live/README.md):
//   match:   { band, leader, hiddenBoss, map, coreBonds, disabledAdd, staticInactive?, bannedChess?, loadout? }
//   round, funds, lp, deployCap
//   hand:    up to 10 slots (null = empty)          temp: the 5-slot equipment row, then the overflow
//   board:   [{ r, c, dir?, ...piece }]
//   shop:    { level, upgradePrice, refreshPrice?, freeRefreshes, frozen, slots: [{ kind, id | name, price, frozen, sold } | null] }
//   layers:  { bondId: layers }                     bondCountBonus?: { bondId: n }
//   pool?:   { chessId: copies left } (default: a full pool)   offers?: [...]   bounties?: [...]
//   st:      { refreshes, buys, sells, steps } (this prep's counters)
//   extra:   { frozeThisPrep?, fielded?: [uid], benched?: [uid], linked?: [uid] }
//   phase:   'econ' (default) | 'offer'
//   score?:  { total, dmg, surv, pen } | null       legal?: [descriptor | null] (null: every candidate)
//   A piece: { uid, kind: 'chess' | 'item' | 'token', id | name (+ elite), items?: [{ uid, id | name }], dir?, boughtRound?,
//              poolCopies?, sellPrice?, count?, ownerUid? }  — `uid` is the caller's own id (any number / string)
//   A descriptor (what a candidate does, in the caller's ids): { kind: 'end' | 'refresh' | 'level' | 'freeze' | 'buy' (+ slot)
//              | 'sell' | 'field' | 'bench' | 'destroy' (+ uid) | 'equip' (+ item, target) | 'link' (+ source, target)
//              | 'offer' | 'card' (+ slot) | 'skipOffer' }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const WIRE = 1;
/** the ten core covenants (attn.mjs CORE; global token column 13 = a bit per one in the picked group) */
export const CORE = ['yanShip', 'sargonShip', 'victoriaShip', 'kjeragShip', 'egirShip', 'siracusaShip', 'kazimierzShip', 'ursusShip', 'iberiaShip', 'lethaniaShip'];
const DIRS = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const F_R0 = 9, F_R1 = 12, F_C0 = 2, F_C1 = 10;

let wrs = 0x9e3779b9;                                       // the rules' random draws (bounty coins, …): one seeded stream per match
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const int = (v, d = 0) => Math.trunc(num(v, d));
const str = (v) => (typeof v === 'string' && v !== '' ? v : null);
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : null);

/**
 * The switches econ-v0.3.1-cond was trained and accepted with (scripts/train_env.sh, env.sh). cands.mjs reads ECON_MORPHFEAT
 * when it is imported and makeTokenizer reads SH_LOADOUT / SH_LOADOUT_ID when it is made, so they are set first; an
 * explicit environment value wins.
 */
export function setSwitches(env = process.env) {
  const d = {
    ECON_VERSION: 'act3autochess@V3_1_1', SH_MAP_FEAT: '1', SH_BOSSES: '1', SH_LITE: '0', ECON_OFFER_WAIT: '1', SH_ITEM_ROW: '1',
    ECON_ITEM_DESTROY: '0', ECON_OFFER_FEAT: '1', ECON_MERGE_FEAT: '1', ECON_MORPHFEAT: '1', SH_LOADOUT_ID: '0',
    SH_LOADOUT: path.join(ROOT, 'data', 'loadout_v3_1_1.json'), SP_REPO: path.join(ROOT, 'third_party', 'Stronghold-Protocol'),
  };
  for (const [k, v] of Object.entries(d)) if (!env[k]) env[k] = v;
  return env;
}

/** the reference environment: the remake's modules, the econ reference code, the tokenizer. Call once per process. */
export async function open() {
  setSwitches();
  const REPO = path.resolve(process.env.SP_REPO);
  if (!fs.existsSync(path.join(REPO, 'server', 'match', 'Match.js'))) throw new Error(`SP_REPO=${REPO} is not a Stronghold-Protocol checkout (scripts/fetch_upstream.sh fetches the pinned one)`);
  const ECON = path.join(ROOT, 'training', 'econ');
  const R = (p) => pathToFileURL(path.join(REPO, p)).href, E = (p) => pathToFileURL(path.join(ECON, p)).href;
  const quiet = { info() {}, debug() {}, warn() {}, error() {} };
  if (!process.argv.includes('--version')) process.argv.push('--version', process.env.ECON_VERSION);
  await import(R('tools/versions/runtime.mjs'));
  const { getData } = await import(R('server/data.js'));
  const { Match } = await import(R('server/match/Match.js'));
  const { PlayerState } = await import(R('server/match/PlayerState.js'));
  const { VirtualScheduler } = await import(R('server/match/scheduler.js'));
  const { SharedPool, bannedChessForBonds } = await import(R('server/match/pool.js'));
  const { computeBonds } = await import(R('server/match/bondsMeta.js'));
  const { HAND_SIZE, TEMP_SIZE } = await import(R('server/match/player/common.js'));
  const { checkLoadout } = await import(R('shared/protocol.js'));
  const { defineBotStrategy, LEGACY_BOT } = await import(R('server/match/botStrategyContract.js'));
  const rules = await import(E('rules.mjs'));
  const C = await import(E('full/cands.mjs'));
  const { makeTokenizer, loadAttn, forward } = await import(E('full/attn/attn.mjs'));
  const data = getData({ log: quiet });
  rules.install({ Match, PlayerState, garrisons: Array.isArray(data.garrisons) ? data.garrisons : Object.values(data.garrisons || {}), rng: () => ((wrs = (Math.imul(wrs, 1664525) + 1013904223) >>> 0) / 4294967296), forceBondGroup: 0, noBotDiy: true, realBattles: false });
  const V = C.vocab(data);
  const tokens = await makeTokenizer({ REPO, C });
  const probe = new Match({ roomCode: 'EF', mode: 'solo', difficulty: data.config.modes.mode_single_20.difficulty, modeId: 'mode_single_20', seats: [{ seat: 0, playerId: 'ai_0', name: 'AI', isBot: true, connected: true }], seed: 1, data, log: quiet, scheduler: new VirtualScheduler(), botRehearsal: 0, botStrategy: defineBotStrategy({ id: 'live', base: LEGACY_BOT }), botStrategySeats: {}, send: () => true, broadcast: () => {}, onEnd: () => {} });
  const gd = probe.gd;
  probe.dispose();

  // ---- names → ids (the client reads names off the screen)
  const byChess = new Map(), byItem = new Map();
  for (const [id, r] of Object.entries(data.chess || {})) {
    const rec = plain(r); if (!rec || rec.isDiy || !rec.visible || rec.isHidden) continue;
    if (rec.isGolden) continue;
    const e = byChess.get(rec.name) || { normal: rec.baseId || id, golden: rec.goldenId || null };
    byChess.set(rec.name, e);
  }
  const items = Array.isArray(data.items) ? data.items : Object.values(data.items || {});
  // Items: a normal item and its elite copy may carry the same name (维式重锤) or the elite its own (汲取者之镰 =
  // the golden of chess_item_6_10_e_b): every name resolves, to the normal id, the golden id, or the golden's id.
  for (const r of items) {
    const rec = plain(r); if (!rec) continue;
    const e = byItem.get(rec.name);
    if (rec.isGolden) { if (e) { if (!e.golden) e.golden = rec.id; } else byItem.set(rec.name, { normal: rec.id, golden: rec.id }); }
    else if (e) { if (!e.normal) e.normal = rec.id; } else byItem.set(rec.name, { normal: rec.id, golden: rec.goldenId || null });
  }

  const defaultStrategy = defineBotStrategy({ id: 'live', base: LEGACY_BOT });
  /** a started reference match: the remake's own opening draws (bands, core groups, bans, leader, map, hidden core) */
  function newMatch({ seed = 1, strategy = defaultStrategy, mode = 'mode_single_20', log = quiet } = {}) {
    wrs = (Math.imul(seed ^ 0x27d4eb2f, 2246822519) ^ 0x9e3779b9) >>> 0;   // the rules' stream per match, as env_full.mjs seeds it
    let summary = null;
    const m = new Match({
      roomCode: 'EF', mode: 'solo', difficulty: data.config.modes[mode].difficulty, modeId: mode,
      seats: [{ seat: 0, playerId: 'ai_0', name: 'AI', isBot: true, connected: true }],
      seed, data, log, scheduler: new VirtualScheduler(), botRehearsal: 0,
      botStrategy: strategy, botStrategySeats: {}, send: () => true, broadcast: () => {}, onEnd: (s) => { summary = s; },
    });
    m.start();
    return { m, ps: m.order[0], summary: () => summary, dispose: () => m.dispose() };
  }
  /** the operator loadout of SH_LOADOUT as a frozen player loadout (env_full.mjs), {} when there is none */
  const defaultLoadout = (() => {
    let lo = null;
    try { lo = JSON.parse(fs.readFileSync(process.env.SH_LOADOUT || '', 'utf8')); } catch { return Object.freeze({}); }
    if (!lo || !Object.keys(lo).length) return Object.freeze({});
    const res = checkLoadout(lo, (id) => gd.chess(id));
    return res && res.ok ? Object.freeze(Object.fromEntries(Object.entries(res.loadout).map(([id, e]) => [id, Object.freeze({ skill: e.skill, module: e.module ?? null })]))) : Object.freeze({});
  })();
  const info = () => ({
    wire: WIRE, version: process.env.ECON_VERSION, TI: 17, TF: 32, DYN: C.DYN, chess: V.chess.length, items: V.items.length,
    condition: { loadoutId: int(process.env.SH_LOADOUT_ID, 0), loadoutSig: tokenizerSig(), loadoutEntries: Object.keys(defaultLoadout).length },
    switches: Object.fromEntries(['SH_MAP_FEAT', 'SH_BOSSES', 'SH_LITE', 'ECON_OFFER_WAIT', 'SH_ITEM_ROW', 'ECON_ITEM_DESTROY', 'ECON_OFFER_FEAT', 'ECON_MERGE_FEAT', 'ECON_MORPHFEAT'].map((k) => [k, process.env[k]])),
    bands: Object.keys(gd.raw?.bands || {}).sort(), stages: gd.stage ? Object.keys(gd.raw?.stages || {}).sort() : [], repo: REPO,
  });
  /** the two signature columns of the loadout file (attn.mjs: FNV-1a of its bytes) */
  function tokenizerSig() {
    try {
      const bytes = fs.readFileSync(process.env.SH_LOADOUT || ''); let h = 0n; const M = (1n << 64n) - 1n;
      for (const b of bytes) { h ^= BigInt(b); h = ((h * 1099511628211n) & M); }
      h &= M; return [Number((h & 1023n) + 1n), Number(((h >> 10n) & 1023n) + 1n)];
    } catch { return [0, 0]; }
  }

  return { REPO, ECON, data, gd, C, V, tokens, forward, loadAttn, computeBonds, SharedPool, bannedChessForBonds, checkLoadout, HAND_SIZE, TEMP_SIZE, CORE, newMatch, defaultLoadout, defaultStrategy, byChess, byItem, info };
}

// ---------------------------------------------------------------- the caller's pieces → the reference's
class Bad extends Error {}
const need = (c, msg) => { if (!c) throw new Bad(msg); };

function resolveId(env, kind, p) {
  const id = str(p.id);
  if (id) {
    if (kind === 'chess') need(env.gd.chess(id), `unknown chess id ${id}`);
    else if (kind === 'item') need(env.gd.item(id), `unknown item id ${id}`);
    else if (env.gd.token && !env.gd.token(id)) throw new Bad(`unknown token id ${id}`);
    return id;
  }
  const name = str(p.name);
  need(name, `a ${kind} without id or name`);
  const e = kind === 'item' ? env.byItem.get(name) : kind === 'chess' ? env.byChess.get(name) : null;
  const wantGolden = !!(p.elite || p.golden);
  if (e) return wantGolden && e.golden ? e.golden : e.normal;
  // 选择自编 (自选) operators are picked by the client's real name (e.g. "Stormeye" = char_611_acnipe); this data
  // set has no record of them — only the generic diy slot ids chess_char_<tier>_diyN_{a,b} ("甄选干员"). With the
  // card's tier on the wire the piece maps to a tier-N diy slot (its stats stay the slot's; the model saw diy
  // slots as such in training).
  if (kind === 'chess' && Number.isInteger(p.tier) && p.tier >= 1 && p.tier <= 6) {
    const slot = `chess_char_${p.tier}_diy1_${wantGolden ? 'b' : 'a'}`;
    if (env.gd.chess(slot)) return slot;
  }
  throw new Bad(`unknown ${kind} name ${name}`);
}

/**
 * Put an observed state into a fresh reference match. Returns { m, ps, toClient, clientOf, extra, st, phase, score, warn, dispose }:
 * toClient maps the reference uids back to the caller's (`clientOf(uid)` is null for a piece the caller did not send).
 */
export function inject(env, obs) {
  need(obs && typeof obs === 'object', 'no state');
  const box = env.newMatch();
  const { m, ps } = box, warn = [];
  try {
    const match = plain(obs.match) || {};
    // ---- the match's fixed draws
    const knownCores = Array.isArray(match.coreBonds);
    const cores = knownCores ? match.coreBonds.filter((b) => env.CORE.includes(b)) : [];
    if (match.coreBonds != null && !knownCores) warn.push('match.coreBonds is not a list: no core covenant marked');
    const badCores = knownCores ? match.coreBonds.filter((b) => !env.CORE.includes(b)) : [];
    if (badCores.length) warn.push(`not core covenants, ignored: ${badCores.join(', ')}`);
    const inactive = env.CORE.filter((b) => !cores.includes(b));
    const add = (Array.isArray(match.disabledAdd) ? match.disabledAdd : []).filter((b) => !env.CORE.includes(b));
    m.bondChoice = { groups: [cores, inactive], picked: 0 };
    m.disabledBonds = [...new Set([...add, ...inactive])];
    if (Array.isArray(match.staticInactive)) m.staticInactiveBonds = match.staticInactive.slice();
    m.bannedChess = Array.isArray(match.bannedChess) ? match.bannedChess.slice() : env.bannedChessForBonds(m.gd, m.disabledBonds, m.staticInactiveBonds);
    m.pool = new env.SharedPool(m.gd, { banned: m.bannedChess });
    const pool = plain(obs.pool);
    if (pool) for (const [id, left] of Object.entries(pool)) { const e = m.pool.entries.get(id); if (e) e.left = Math.max(0, Math.min(e.cap, int(left))); }
    m.round = int(obs.round, 1);
    if (match.leader != null) m.bossId = str(match.leader);
    if (match.hiddenBoss != null) m.hiddenBossId = str(match.hiddenBoss);
    if (str(match.map)) { m.stageId = match.map; m.mapFeatUnknown = false; } else m.mapFeatUnknown = true;
    // ---- the player
    ps.bandId = str(match.band) || null;
    ps.funds = Math.max(0, int(obs.funds));
    ps.lp = int(obs.lp);
    if (Number.isFinite(num(obs.deployCap, NaN))) { ps.deployCapBonus = int(obs.deployCap) - ps.gd.deployCap; ps.deployCapMin = 0; }
    const lo = match.loadout === undefined ? env.defaultLoadout : !match.loadout || !Object.keys(match.loadout).length ? Object.freeze({}) : (() => { const r = env.checkLoadout(match.loadout, (id) => ps.gd.chess(id)); return r && r.ok ? Object.freeze(Object.fromEntries(Object.entries(r.loadout).map(([id, e]) => [id, Object.freeze({ skill: e.skill, module: e.module ?? null })]))) : Object.freeze({}); })();
    ps.loadout = lo;

    const toClient = new Map(), clientInner = new Map();   // reference uid → the caller's, the caller's → the reference's
    const mapUid = (refUid, clientUid) => { if (clientUid !== undefined && clientUid !== null) { toClient.set(refUid, clientUid); clientInner.set(clientUid, refUid); } };
    const pieces = [];
    const build = (p, where, i) => {
      if (p === null || p === undefined) return null;
      const o = plain(p); need(o, `${where}[${i}]: not a piece`);
      const kind = o.kind === 'item' ? 'item' : o.kind === 'token' ? 'token' : 'chess';
      const id = resolveId(env, kind, o);
      const piece = ps.newPiece(kind, id, { boughtRound: Number.isInteger(o.boughtRound) ? o.boughtRound : m.round, poolCopies: int(o.poolCopies, kind === 'chess' ? 1 : 0) });
      mapUid(piece.uid, o.uid);
      if (kind === 'chess') for (const [j, it] of (Array.isArray(o.items) ? o.items : []).entries()) {
        const io = plain(it); need(io && (io.id || io.name), `${where}[${i}].items[${j}]: an item needs an id or a name`);
        const ip = ps.newPiece('item', resolveId(env, 'item', io)); mapUid(ip.uid, io.uid); piece.items.push(ip);
      }
      if (DIRS.includes(o.dir)) piece.dir = o.dir;
      if (Number.isFinite(num(o.sellPrice, NaN))) piece.meta.sellPrice = int(o.sellPrice);
      if (kind === 'token') { piece.count = int(o.count, 1); pieces.push({ piece, owner: o.ownerUid }); } else pieces.push({ piece });
      return piece;
    };
    need(Array.isArray(obs.hand), 'hand must be a list');
    need(obs.hand.length <= env.HAND_SIZE, `hand has ${obs.hand.length} slots, the row holds ${env.HAND_SIZE}`);
    ps.hand = new Array(env.HAND_SIZE).fill(null);
    obs.hand.forEach((p, i) => { ps.hand[i] = build(p, 'hand', i); });
    need(obs.temp === undefined || Array.isArray(obs.temp), 'temp must be a list');
    const temp = Array.isArray(obs.temp) ? obs.temp : [];
    ps.temp = new Array(Math.max(env.TEMP_SIZE, temp.length)).fill(null);
    temp.forEach((p, i) => { ps.temp[i] = build(p, 'temp', i); });
    ps.board = new Map();
    need(obs.board === undefined || Array.isArray(obs.board), 'board must be a list');
    for (const [i, b] of (Array.isArray(obs.board) ? obs.board : []).entries()) {
      const o = plain(b); need(o, `board[${i}]: not a piece`);
      const r = int(o.r, -1), c = int(o.c, -1);
      need(r >= F_R0 && r <= F_R1 && c >= F_C0 && c <= F_C1, `board[${i}]: tile ${r},${c} is outside the deployable field`);
      need(!ps.board.has(`${r},${c}`), `board[${i}]: tile ${r},${c} is taken twice`);
      const piece = build({ ...o, dir: o.dir || 'RIGHT' }, 'board', i);
      if (piece) ps.board.set(`${r},${c}`, piece);
    }
    for (const { piece, owner } of pieces) if (owner !== undefined) { piece.ownerUid = clientInner.get(owner); need(Number.isInteger(piece.ownerUid), `token ${piece.id}: ownerUid ${JSON.stringify(owner)} is not a piece on the board`); }

    const sh = plain(obs.shop) || {};
    ps.shop.level = int(sh.level, ps.shop.level);
    ps.shop.upgradePrice = Math.max(0, int(sh.upgradePrice, ps.shop.upgradePrice));
    if (sh.refreshPrice !== undefined) ps.shop.refreshPrice = Math.max(0, int(sh.refreshPrice, 1));
    ps.shop.freeRefreshes = Math.max(0, int(sh.freeRefreshes));
    ps.shop.frozen = !!sh.frozen;
    need(sh.slots === undefined || Array.isArray(sh.slots), 'shop.slots must be a list');
    ps.shop.slots = (Array.isArray(sh.slots) ? sh.slots : []).map((s, i) => {
      if (s === null || s === undefined) return null;
      const o = plain(s); need(o, `shop.slots[${i}]: not a slot`);
      const kind = o.kind === 'item' ? 'item' : 'chess';
      const id = resolveId(env, kind, o);
      const table = kind === 'chess' ? ps.gd.chessPrice(id) : ps.gd.itemPrice(id);
      return { kind, id, basePrice: Math.max(0, int(o.price, table)), frozen: !!o.frozen, sold: !!o.sold };
    });
    ps.layers = { ...(plain(obs.layers) || {}) };
    ps.bondCountBonus = { ...(plain(obs.bondCountBonus) || {}) };
    ps.offers = (Array.isArray(obs.offers) ? obs.offers : []).map((o, i) => {
      const off = plain(o) || {};
      return { tier: int(off.tier), source: str(off.source), label: str(off.label), slots: (Array.isArray(off.slots) ? off.slots : []).map((s) => s ? { kind: s.kind === 'item' ? 'item' : 'chess', id: resolveId(env, s.kind === 'item' ? 'item' : 'chess', s), price: int(s.price), sold: !!s.sold } : null) };
    });
    const nBounty = Array.isArray(obs.bounties) ? obs.bounties.length : int(obs.bounties);
    ps.bounties = Array.from({ length: nBounty }, (_, i) => ({ id: `bounty_${i}`, card: null, roundsLeft: 0, chooser: null }));
    ps.effects = []; ps.personalChoice = null; ps.pendingFunds = 0;
    ps._econLinks = new Map();
    // A link may point at a piece the caller no longer holds (sold during the prep): it stays in the map and keeps
    // the count (global float column 28) while touching no unit token — a piece-less reference id preserves both.
    for (const [s, t] of Array.isArray(obs.links) ? obs.links : []) {
      const a = clientInner.get(s) ?? m.nextUid(); if (!clientInner.has(s)) mapUid(a, s);
      const b = clientInner.get(t) ?? m.nextUid(); if (!clientInner.has(t)) mapUid(b, t);
      ps._econLinks.set(a, b);
    }
    const observed = new Map();
    for (const s of ps.shop.slots) if (s) observed.set(s, s.basePrice);
    const priceOf0 = Object.getPrototypeOf(ps).priceOf;
    ps.priceOf = (slot) => { const p = slot && observed.get(slot); return p !== undefined ? p : priceOf0 ? priceOf0.call(ps, slot) : 0; };
    ps.bonds = env.computeBonds(ps.gd, ps);
    // ---- the step's own arguments
    const sx = plain(obs.st) || {};
    const st = { refreshes: Math.max(0, int(sx.refreshes)), buys: Math.max(0, int(sx.buys)), sells: Math.max(0, int(sx.sells)), steps: Math.max(0, int(sx.steps)) };
    const ex = plain(obs.extra) || {};
    const uids = (xs) => new Set((Array.isArray(xs) ? xs : []).map((u) => clientInner.get(u)).filter(Number.isInteger));
    const extra = { frozeThisPrep: !!ex.frozeThisPrep, fielded: uids(ex.fielded), benched: uids(ex.benched), linked: uids(ex.linked) };
    const sc = plain(obs.score);
    const score = sc ? { total: num(sc.total), dmg: num(sc.dmg), surv: num(sc.surv), pen: num(sc.pen) } : null;
    const phase = obs.phase === 'offer' ? 'offer' : 'econ';   // the client settles 机变 cards itself: no 'card' phase here
    if (phase === 'offer') need(obs.offers?.length >= 1, "phase 'offer' needs offers[0]");
    const clientOf = (uid) => (toClient.has(uid) ? toClient.get(uid) : null);
    return { m, ps, toClient, clientOf, st, extra, score, phase, warn, dispose: box.dispose };
  } catch (e) { box.dispose(); throw e; }
}

/** the state of a reference match as the wire format (ids, not names) — the inverse of inject() */
export function extract(env, box, { st = { refreshes: 0, buys: 0, sells: 0, steps: 0 }, extra = {}, score = null, phase = 'econ', legal = null, pool = true } = {}) {
  const { m, ps } = box;
  const piece = (p) => {
    const o = { uid: p.uid, kind: p.kind, id: p.id };
    if (p.items?.length) o.items = p.items.map((it) => ({ uid: it.uid, id: it.id }));
    if (p.dir) o.dir = p.dir;
    if (Number.isFinite(p.boughtRound)) o.boughtRound = p.boughtRound;
    if (p.poolCopies) o.poolCopies = p.poolCopies;
    if (Number.isFinite(p.meta?.sellPrice)) o.sellPrice = p.meta.sellPrice;
    if (p.kind === 'token') { o.count = p.count || 1; o.ownerUid = p.ownerUid; }
    return o;
  };
  const group = m.bondChoice?.groups?.[m.bondChoice.picked] || [];
  return {
    v: WIRE,
    match: {
      band: ps.bandId, leader: m.bossId ?? null, hiddenBoss: m.hiddenBossId ?? null, map: m.mapFeatUnknown ? null : m.stageId,
      coreBonds: group.slice(), disabledAdd: (m.disabledBonds || []).filter((b) => !env.CORE.includes(b)), staticInactive: (m.staticInactiveBonds || []).slice(),
      bannedChess: m.bannedChess ? m.bannedChess.slice() : null, loadout: { ...ps.loadout },
    },
    round: m.round, funds: ps.funds, lp: ps.lp, deployCap: ps.deployCap,
    hand: ps.hand.map((p) => (p ? piece(p) : null)), temp: ps.temp.map((p) => (p ? piece(p) : null)),
    board: [...ps.board].map(([k, p]) => { const [r, c] = k.split(',').map(Number); return { r, c, ...piece(p) }; }),
    shop: { level: ps.shop.level, upgradePrice: Math.max(0, ps.shop.upgradePrice), ...(ps.shop.refreshPrice !== undefined ? { refreshPrice: ps.shop.refreshPrice } : {}), freeRefreshes: ps.shop.freeRefreshes, frozen: !!ps.shop.frozen,
      slots: ps.shop.slots.map((s) => (s ? { kind: s.kind, id: s.id, price: ps.priceOf(s), frozen: !!s.frozen, sold: !!s.sold } : null)) },
    layers: { ...ps.layers }, bondCountBonus: { ...ps.bondCountBonus },
    pool: pool && m.pool?.entries ? Object.fromEntries([...m.pool.entries].map(([id, e]) => [id, e.left])) : undefined,
    offers: (ps.offers || []).map((o) => ({ tier: o.tier, source: o.source, label: o.label, slots: (o.slots || []).map((s) => (s ? { kind: s.kind, id: s.id, price: int(s.price), sold: !!s.sold } : null)) })),
    bounties: (ps.bounties || []).length,
    links: [...(ps._econLinks || [])],
    st: { ...st }, extra: { frozeThisPrep: !!extra.frozeThisPrep, fielded: [...(extra.fielded || [])], benched: [...(extra.benched || [])], linked: [...(extra.linked || [])] },
    phase, score: score ? { ...score } : null, legal,
  };
}

/** what a candidate does, in the caller's ids */
export function actOf(c, clientOf) {
  const a = c.act, u = (x) => (x === undefined || x === null ? undefined : clientOf(x));
  switch (a.kind) {
    case 'end': case 'skipOffer': case 'refresh': case 'level': case 'freeze': return { kind: a.kind };
    case 'buy': case 'offer': case 'card': return { kind: a.kind, slot: a.idx };
    case 'sell': case 'destroy': case 'field': case 'bench': return { kind: a.kind, uid: u(a.uid) };
    case 'equip': return { kind: a.kind, item: u(a.item), target: u(a.target) };
    case 'link': return { kind: a.kind, source: u(a.source), target: u(a.target) };
    default: return { kind: String(a.kind) };
  }
}

/** does `d` satisfy the caller's legal entry `L`? (an entry names the fields it requires; `uid: null` is anything) */
export function matches(d, L) {
  if (!L || typeof L !== 'object' || d.kind !== L.kind) return false;
  for (const [k, v] of Object.entries(L)) {
    if (k === 'kind') continue;
    if (d[k] === undefined || d[k] === null) return false;
    if (d[k] !== v) return false;
  }
  return true;
}

/**
 * One decision for an observed state. Returns the chosen descriptor with its logit and probability, the net's value, the
 * ranking with the reference code's own descriptions, and what was dropped: the item sells (the training switch
 * ECON_NO_ITEM_SELL=1 leaves them out of the Rust engine's candidate list) and every candidate outside `obs.legal`.
 * Candidates are scored one by one (a logit never depends on the other candidates), so dropping some changes no other's.
 */
export function decide(env, net, obs, { sample = false, rnd = Math.random, top = 8, debug = false } = {}) {
  const t0 = performance.now();
  const inj = inject(env, obs);
  try {
    const { m, ps, st, extra, score, phase, clientOf } = inj;
    const C = env.C;
    const ctx = C.context(m, ps);
    const all = C.enumerate(m, ps, ctx, phase, extra);
    const legal = Array.isArray(obs.legal) ? obs.legal : null;
    const cands = [], acts = [], dropped = { sellItem: 0, notLegal: 0 };
    for (const c of all) {
      const d = actOf(c, clientOf);
      if (c.t === C.T.SELL && !c.A && c.I) { dropped.sellItem++; continue; }
      if (legal && !legal.some((L) => matches(d, L))) { dropped.notLegal++; continue; }
      cands.push(c); acts.push(d);
    }
    need(cands.length, 'no candidate is legal');
    const tk = env.tokens(m, ps, ctx, st, phase, score, cands);
    const out = env.forward(net, tk.ti, tk.tf, tk.ptr, cands);
    const lg = Array.from(out.logits, Number), mx = Math.max(...lg), ex = lg.map((x) => Math.exp(x - mx)), z = ex.reduce((a, b) => a + b, 0);
    let a = 0;
    if (sample) { let u = rnd() * z; for (let i = 0; i < ex.length; i++) { u -= ex[i]; a = i; if (u <= 0) break; } }
    else for (let i = 1; i < lg.length; i++) if (lg[i] > lg[a]) a = i;
    const text = (i) => C.describe(m, ps, cands[i], {});
    const rank = lg.map((x, i) => i).sort((p, q) => lg[q] - lg[p]).slice(0, Math.max(1, top));
    const res = {
      action: acts[a], logit: lg[a], prob: ex[a] / z, value: Number(out.value), text: text(a), phase,
      n_candidates: all.length, n_scored: cands.length, dropped,
      ranked: rank.map((i) => ({ action: acts[i], logit: lg[i], prob: ex[i] / z, text: text(i) })),
      tokens: tk.ti.length / 17, warnings: inj.warn.slice(), ms: +(performance.now() - t0).toFixed(2),
    };
    if (debug) res.raw = { ti: Array.from(tk.ti), tf: Array.from(tk.tf), ptr: tk.ptr, cands: cands.map((c) => [c.t, c.A, c.B, c.I, c.Y]), dyn: cands.map((c) => Array.from(c.dyn)), logits: lg };
    return res;
  } finally { inj.dispose(); }
}
