// live-exec/bridge.mjs — the bridge between the real-client harness (ArkStronghold hub, MaaFramework) and the
// econ-v0.3.1-cond decision API. GPL-3.0-or-later, part of the alpha-ark-cond live stack.
//
//   hub (--brain relay)  →  debug/relay_state.json  (status "waiting_plan", the shadow env as JSON)
//   this bridge:         →  translate the relay state into the live/ wire v1 → POST /v1/decide
//                        →  translate the answer's descriptors into the hub's action ids
//                        →  debug/relay_plan.json  ({"request_id", "plan": [{"action": id, "reason"}], …})
//   hub (--brain relay)  →  executes the plan (its NativeMaaActions taps the client); the queue replays until the
//                           shop changes, so multi-step plans (buy ×2 → upgrade → refresh → … → end) work as-is.
//
// The relay channel can be the hub's own HTTP API (POST /api/relay/plan) or its JSON files; both speak the same
// schema. This bridge polls either — default: the hub's HTTP (run_web), --channel file to read the debug/ files of a
// CLI run_live.py process on this machine.
//
// usage:
//   node live-exec/bridge.mjs --hub http://127.0.0.1:8765   [--api http://127.0.0.1:8787]
//   node live-exec/bridge.mjs --channel file --hub-root <stronghold_maa dir> [--api …]
// The decision API must already run (publish/alpha-ark-cond/live/server.mjs). --dry prints decisions without
// submitting anything (no writes, no plan files, no HTTP posts to the hub).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d; };
const HUB = arg('--hub', 'http://127.0.0.1:8765').replace(/\/$/, '');
const API = arg('--api', 'http://127.0.0.1:8787').replace(/\/$/, '');
const CHANNEL = arg('--channel', 'http');            // http | file
const HUB_ROOT = arg('--hub-root', '');              // stronghold_maa dir with debug/relay_state.json (file channel)
const POLL = Math.max(0.2, +arg('--poll', 1.0));     // seconds between relay-state polls (http) / file checks (file)
const DRY = process.argv.includes('--dry') || process.env.LIVE_BRIDGE_DRY === '1';
const ONCE = process.argv.includes('--once');            // one decision, print it, exit (diagnostics)
const VERBOSE = process.argv.includes('--verbose');
const FAIL_CLOSED = process.argv.includes('--fail-closed') || process.env.LIVE_BRIDGE_FAIL_CLOSED === '1';

const fetchJson = async (url, opts = {}, timeoutMs = 10000) => {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctl.signal });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { code: res.status, json, text };
  } finally { clearTimeout(t); }
};

// ---------------------------------------------------------------- the hub's covenant names → ids (bonds.json)
const CORE_IDS = ['yanShip', 'sargonShip', 'victoriaShip', 'kjeragShip', 'egirShip', 'siracusaShip', 'kazimierzShip', 'ursusShip', 'iberiaShip', 'lethaniaShip'];
const BONDS_FILE = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'alpha-ark-cond', 'data', 'stronghold-protocol', 'act3autochess-v3_1_1', 'bonds.json');
// (bridge.mjs may live anywhere: also try next to this file, then CWD)
const bondNameToId = new Map();
for (const cand of [BONDS_FILE, path.resolve(process.cwd(), 'data/stronghold-protocol/act3autochess-v3_1_1/bonds.json'), path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'publish/alpha-ark-cond/data/stronghold-protocol/act3autochess-v3_1_1/bonds.json')]) {
  try {
    const b = JSON.parse(fs.readFileSync(cand, 'utf8'));
    for (const [id, r] of Object.entries(b)) bondNameToId.set(r.name, id);
    break;
  } catch {}
}
if (!bondNameToId.size) console.error('[bridge] WARNING: bonds.json not found — covenant names will not resolve');
const covId = (name) => bondNameToId.get(String(name || '').trim()) || null;

// the hub's map ids (m01…) → our stage ids
const stageOf = (mid) => (mid && /^m\d\d$/.test(mid) ? `act3autochess_${mid}` : null);
// the hub reports the boss by name in prompt_text only; the round → leader table of 规程 20 (attn.mjs BOSSES order is
// by family): the bridge does not guess — the decision API defaults the leader family to 0 when absent, which is
// exactly what the training's tokens.rs does for unknown leaders.
const DIR = { right: 'RIGHT', down: 'DOWN', up: 'UP', left: 'LEFT' };

/**
 * relay state → live/ wire v1. Everything the relay does not carry is left out (the API treats it as unknown /
 * default): positions (relay board entries carry no tiles), the shop's frozen-slot identity beyond names (fine: the
 * frozen flag is per slot in wire order), counters (defaults 0 — the hub resets them per round as the training does).
 */
function relayToWire(relay) {
  const s = relay.state || {};
  const shop = (s.shop || []).slice().sort((a, b) => a.slot - b.slot);
  const wire = {
    v: 1,
    match: {
      band: s.strategy_id || undefined,
      // relay's banned_core lists the core covenants the seat did NOT pick: the wire's coreBonds is the complement
      coreBonds: CORE_IDS.filter((id) => !(s.banned_core || []).map(covId).filter(Boolean).includes(id)),
      disabledAdd: (s.banned_add || []).map(covId).filter(Boolean),
      map: stageOf(s.map_id) || undefined,
    },
    round: s.round, funds: s.money, lp: s.hp, deployCap: s.deploy_cap,
    hand: [], temp: [], board: [],
    shop: {
      level: s.level, upgradePrice: s.upgrade_cost, refreshPrice: s.refresh_cost, freeRefreshes: s.free_refreshes, frozen: s.frozen,
      // the hub's shop kinds: "operator" | "equipment" (its env) — the wire wants 'chess' | 'item'
      // hslot = the relay's own `slot` field (the hub env array index, incl. its empty cards the relay omits)
      slots: shop.map((c) => ({ kind: c.kind === 'operator' ? 'chess' : 'item', name: c.name, price: c.price, sold: !!c.bought, hslot: c.slot, tier: c.tier })),
    },
    layers: Object.fromEntries((s.active_covenants || []).map((c) => [covId(c.name) || c.name, c.layers || 0]).filter(([id]) => CORE_IDS.includes(id) || bondNameToId.size)),
    st: { refreshes: 0, buys: 0, sells: 0, steps: 0 },
    extra: {}, phase: 'econ', score: null,
  };
  // the relay's coreBonds semantics: banned_core lists the group the seat did NOT pick. The picked group is the core
  // set minus those. If the hub published the complement already (its detect step takes it), this stays correct.
  return wire;
}

/**
 * The hub's legal action menu (legal_actions: [{id, desc}]) → wire `legal` descriptors. The hub's equip actions
 * (ACT_EQUIP_DPS/TANK 19/20) and its sell indices (9..18 = bench slot) are coarse; the model's equip/sell descriptors
 * name the caller's uids — the bridge maps bench slot → the wire uid we assigned when building the state.
 */
function legalDescriptors(relay, handUids, wireSlots = []) {
  const out = [];
  for (const { id, desc } of relay.legal_actions || []) {
    if (id === 22 || id === 23 || id === 24) out.push({ kind: 'end' });
    else if (id === 6) out.push({ kind: 'level' });
    else if (id === 7) out.push({ kind: 'refresh' });
    else if (id === 8) out.push({ kind: 'freeze' });
    else if (id >= 0 && id <= 5) {
      // hub action id = ACT_BUY_START + env slot; the wire's candidate `slot` is the wire shop array index —
      // map through the relay's own slot (hslot) the wire entries carry. (The relay array omits empty cards, and a
      // promo shop starts at slot 3, so the two indices are not the same.)
      const i = wireSlots.findIndex((x) => x && x.hslot === id);
      if (i >= 0) out.push({ kind: 'buy', slot: i });
    }
    else if (id >= 9 && id <= 18) { const uid = handUids[id - 9]; if (uid != null) out.push({ kind: 'sell', uid }); }
    // 19/20/21 (equip by role, sell equip) have no model descriptor: the hub decides the target itself. Left out.
  }
  return out.length ? out : null;
}

/**
 * A decision descriptor → hub action ids. Returns a list: an `end` maps to one of the hub's three end postures
 * (22 balanced, 23 frontpush, 24 turtle) — the model does not see posture (the hub forces it by round anyway), so 22.
 * Equip descriptors are executable by the hub only through its own target choice, so a chosen equip is submitted as
 * the hub's role-based id by the hub itself — the bridge leaves it out of the plan and marks it for the caller.
 */
function toHubIds(action, benchSlotOf, shopByWireIdx = null) {
  const a = action;
  switch (a.kind) {
    case 'end': case 'skipOffer': return [{ action: 22 }];
    case 'level': return [{ action: 6 }];
    case 'refresh': return [{ action: 7 }];
    case 'freeze': return [{ action: 8 }];
    // The relay state omits the hub's empty shop cards, so the relay array order is NOT the hub env array
    // index its buy ids use (ACT_BUY_START + card.slot; the first run bought the wrong card through that).
    // The wire's shop entries carry `hslot` = the relay's own slot field = that env index; map through it.
    case 'buy': {
      const e = shopByWireIdx?.[a.slot];
      if (e && Number.isInteger(e.hslot)) return [{ action: 0 + e.hslot, name: e.name }];
      return Number.isInteger(a.slot) && a.slot >= 0 && a.slot <= 5 ? [{ action: 0 + a.slot }] : [];
    }
    case 'sell': case 'field': case 'bench': {
      const slot = benchSlotOf(a.uid);
      return slot != null ? [{ action: 9 + slot }] : [];
    }
    default: return [];
  }
}

// ---------------------------------------------------------------- the loop
let stopped = false;
process.on('SIGINT', () => { stopped = true; console.log('\n[bridge] bye'); process.exit(0); });

let lastReq = null, lastPlanSig = null, decisions = 0, lastFailed = false, lastFailAt = 0;
console.log(`bridge: hub ${HUB} (${CHANNEL} channel), api ${API}${DRY ? ', DRY (no writes/posts)' : ''}`);

async function hubState() {
  if (CHANNEL === 'http') {
    const r = await fetchJson(`${HUB}/api/relay/state`, {}, 8000).catch(() => null);
    return r && r.code === 200 && r.json && r.json.status === 'waiting_plan' ? r.json : null;
  }
  const p = path.join(HUB_ROOT, 'debug', 'relay_state.json');
  try {
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    return d && d.status === 'waiting_plan' ? d : null;
  } catch { return null; }
}

async function submitPlan(reqId, plan, note) {
  const body = { request_id: reqId, plan, strategy_note: note, placement_engine: 'alpha_ark', placements: [] };
  if (CHANNEL === 'http') {
    const r = await fetchJson(`${HUB}/api/relay/plan`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 8000).catch((e) => ({ code: 0, error: String(e) }));
    if (VERBOSE || r.code !== 200) console.log(`  plan → hub http ${r.code} ${JSON.stringify(r.json || r.error || {}).slice(0, 200)}`);
    return r.code === 200;
  }
  const p = path.join(HUB_ROOT, 'debug', 'relay_plan.json');
  fs.writeFileSync(p + '.tmp', JSON.stringify(body), 'utf8'); fs.renameSync(p + '.tmp', p);
  return true;
}

while (!stopped) {
  let relay = null;
  try { relay = await hubState(); } catch {}
  if (!relay) { if (VERBOSE) console.log('… waiting for a waiting_plan state'); await new Promise((r) => setTimeout(r, POLL * 1000)); continue; }
  const reqId = relay.request_id;
  if (!reqId) { await new Promise((r) => setTimeout(r, POLL * 1000)); continue; }
  if (reqId === lastReq) {
    // answered: wait for the hub to move on. Failed: retry after 3 s (the hub keeps waiting_plan until its timeout).
    if (!lastFailed || Date.now() - lastFailAt < 3000) { await new Promise((r) => setTimeout(r, POLL * 1000)); continue; }
  }

  // ---- translate → decide → translate back
  const wire = relayToWire(relay);
  const handUids = (relay.state?.bench || []).map((u, i) => `bench${i}`);    // bridge uid convention: benchN
  wire.hand = (relay.state?.bench || []).map((u, i) => ({ uid: `bench${i}`, kind: 'chess', name: u.name, elite: !!u.elite, tier: u.tier }));
  wire.temp = (relay.state?.equip_bag || []).map((e, i) => ({ uid: `eq${i}`, kind: 'item', name: e.name, elite: !!e.elite, tier: e.tier }));
  // The relay's board entries carry no tiles (positions are not read by the hub): place the units on the deploy
  // region (rows 9-12, cols 2-10) in the order the relay lists them, facing the default RIGHT. The model then
  // sees which operators are fielded and their equips (bond counts / active tiers recompute from the board);
  // only the per-tile features (cell token column, map special tiles, tile floats) are placeholder.
  wire.board = (relay.state?.board || []).map((b, i) => {
    const r = 12 - Math.floor(i / 9), c = 2 + (i % 9);
    return { uid: `board${i}`, r, c, kind: 'chess', name: b.name, elite: !!b.elite, tier: b.tier,
             items: (b.equips || []).map((eq, j) => ({ uid: `board${i}eq${j}`, kind: 'item', name: eq })) };
  });
  wire.legal = legalDescriptors(relay, handUids, wire.shop.slots);
  const benchSlotOf = (uid) => (typeof uid === 'string' && uid.startsWith('bench') ? +uid.slice(5) : null);

  let res = null, err = null;
  try {
    const r = await fetchJson(`${API}/v1/decide`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(wire) }, 30000);
    if (r.code !== 200) err = `API ${r.code}: ${JSON.stringify(r.json || r.text || '').slice(0, 300)}`;
    else res = r.json;
  } catch (e) { err = `API unreachable: ${e.message}`; }

  if (!res) {
    console.error(`[bridge] ${reqId}: decision failed (${err}) — 将重试`);
    lastReq = reqId; lastFailed = true; lastFailAt = Date.now();
    if (!DRY && CHANNEL === 'http' && FAIL_CLOSED) {
      console.error(`  fail-closed: no hub plan submitted; waiting for recovery`);
    } else if (!DRY && CHANNEL === 'http') {
      await submitPlan(reqId, [{ action: 22, reason: `模型不可用，结束休整 (${String(err).slice(0, 60)})` }], 'bridge fallback').catch(() => {});
    }
    await new Promise((r) => setTimeout(r, POLL * 1000));
    continue;
  }
  lastReq = reqId; lastFailed = false;

  const plan = toHubIds(res.action, benchSlotOf, wire.shop?.slots);
  decisions++;
  const sig = JSON.stringify([res.action, res.n_scored, res.text]);
  console.log(`[bridge] ${reqId}: model=${res.action.kind} ${JSON.stringify(res.action)} → hub ${JSON.stringify(plan.map((p) => p.action))} | p=${res.prob.toFixed(3)} v=${res.value.toFixed(2)} | ${res.text} | ${res.n_scored}/${res.n_candidates} scored in ${res.ms} ms`);
  if (res.warnings?.length) console.log(`  warnings: ${res.warnings.join('; ')}`);
  if (plan.length) {
    if (!DRY) await submitPlan(reqId, plan, `alpha-ark-cond econ-v0.3.1-cond: ${res.text}`.slice(0, 120));
    lastPlanSig = sig;
  } else console.error('  (no executable hub action for the model choice — nothing submitted)');
  if (ONCE) break;
  await new Promise((r) => setTimeout(r, POLL * 1000));
}
