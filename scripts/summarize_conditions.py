#!/usr/bin/env python3
"""Summarize AlphaArk multi-condition formal results with worst-group reporting."""
import argparse
from array import array
import json
import os
from pathlib import Path
import statistics
import sys

CORE_BITS = [
    "yanShip", "sargonShip", "victoriaShip", "kjeragShip", "egirShip",
    "siracusaShip", "kazimierzShip", "ursusShip", "iberiaShip", "lethaniaShip",
]


def load_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def game_metrics(game):
    real = game.get("real") or {}
    final = game.get("final") or {}
    return {
        "R": float(game.get("R", 0.0)),
        "dmg": float(final.get("dmg", 0.0)),
        "dead": 1.0 if real.get("dead") else 0.0,
        "fa": float(real.get("fa", 0.0) or 0.0),
        "hc": float(real.get("hc", 0.0) or 0.0),
        "err": 1.0 if game.get("err") else 0.0,
    }


def summarize(games):
    rows = [game_metrics(g) for g in games]
    n = len(rows)
    if not n:
        return {"n": 0}
    return {
        "n": n,
        "errors": int(sum(r["err"] for r in rows)),
        "R": statistics.fmean(r["R"] for r in rows),
        "Rmedian": statistics.median(r["R"] for r in rows),
        "dmg": statistics.fmean(r["dmg"] for r in rows),
        "dead": statistics.fmean(r["dead"] for r in rows),
        "fa": statistics.fmean(r["fa"] for r in rows),
        "hc": statistics.fmean(r["hc"] for r in rows),
    }


def grouped(games, keyfunc):
    out = {}
    for game in games:
        key = keyfunc(game)
        out.setdefault(key, []).append(game)
    return {str(key): summarize(value) for key, value in sorted(out.items(), key=lambda item: str(item[0]))}


def token_coverage(directory, spec=None):
    path = Path(directory)
    tok_path = path / "tok.json"
    ti_path = path / "ti.i16"
    tn_path = path / "tn.u8"
    if not (tok_path.is_file() and ti_path.is_file() and tn_path.is_file()):
        return {"available": False}
    tok = load_json(tok_path)
    ti = array("h")
    with open(ti_path, "rb") as handle:
        ti.frombytes(handle.read())
    tn = array("B")
    with open(tn_path, "rb") as handle:
        tn.frombytes(handle.read())
    if sys.byteorder != "little":
        ti.byteswap()
    if len(ti) != int(tok["T"]) * int(tok["TI"]) or len(tn) != int(tok["N"]):
        raise ValueError(f"{path}: token array shape mismatch")
    masks = {}
    strategy_ids = {}
    loadout_ids = {}
    offset = 0
    for count in tn:
        base = offset * int(tok["TI"])
        mask = int(ti[base + 13])
        sid = int(ti[base + 12])
        lid = int(ti[base + 14])
        masks[mask] = masks.get(mask, 0) + 1
        strategy_ids[sid] = strategy_ids.get(sid, 0) + 1
        loadout_ids[lid] = loadout_ids.get(lid, 0) + 1
        offset += count
    bits = {name: sum(count for mask, count in masks.items() if mask & (1 << index))
            for index, name in enumerate(CORE_BITS)}
    result = {
        "available": True,
        "steps": int(tok["N"]),
        "core_mask_counts": {str(k): v for k, v in sorted(masks.items())},
        "core_bits": bits,
        "strategy_id_counts": {str(k): v for k, v in sorted(strategy_ids.items())},
        "loadout_id_counts": {str(k): v for k, v in sorted(loadout_ids.items())},
    }
    if spec:
        band_to_id = spec.get("strategy_ids")
        mismatches = []
        requested_core = {core: {"games": 0, "present": 0} for core in CORE_BITS}
        games = load_json(path / "games.json")["games"]
        tn_arr = tn
        offsets = []
        total = 0
        for count in tn_arr:
            offsets.append(total)
            total += count
        for game in games:
            condition = game.get("condition") or {}
            start = int(game.get("start", 0))
            if start < 0 or start >= len(offsets):
                mismatches.append({"seed": game.get("seed"), "reason": "bad start"})
                continue
            base = offsets[start] * int(tok["TI"])
            core = condition.get("core")
            if core in requested_core:
                requested_core[core]["games"] += 1
                if int(ti[base + 13]) & (1 << CORE_BITS.index(core)):
                    requested_core[core]["present"] += 1
            want_sid = band_to_id.get(condition.get("band")) if band_to_id is not None else None
            want_lid = condition.get("loadout_id")
            if band_to_id is not None and want_sid is not None and int(ti[base + 12]) != want_sid:
                mismatches.append({"seed": game.get("seed"), "reason": "strategy_id",
                                   "want": want_sid, "got": int(ti[base + 12])})
            if want_lid is not None and int(ti[base + 14]) != int(want_lid):
                mismatches.append({"seed": game.get("seed"), "reason": "loadout_id",
                                   "want": want_lid, "got": int(ti[base + 14])})
        result["condition_token_mismatches"] = mismatches[:50]
        result["condition_token_mismatch_count"] = len(mismatches)
        result["strategy_id_validation"] = "ok" if band_to_id is not None else "skipped (no strategy_ids)"
        result["requested_core_coverage"] = requested_core
    return result


def summarize_dir(directory, spec=None, tokens=False):
    meta = load_json(Path(directory) / "games.json")
    games = meta.get("games", [])
    result = {
        "overall": summarize(games),
        "by_band": grouped(games, lambda g: (g.get("condition") or {}).get("band", g.get("band", "unknown"))),
        "by_core": grouped(games, lambda g: (g.get("condition") or {}).get("core", "unknown")),
        "by_loadout": grouped(games, lambda g: (g.get("condition") or {}).get("loadout", "unknown")),
        "by_condition": grouped(games, lambda g: (
            (g.get("condition") or {}).get("band", g.get("band", "unknown")),
            (g.get("condition") or {}).get("core", "unknown"),
            (g.get("condition") or {}).get("loadout", "unknown"),
        )),
    }
    for dimension in ("by_band", "by_core", "by_loadout", "by_condition"):
        rows = result[dimension]
        result[dimension + "_worst"] = sorted(rows.items(), key=lambda item: (item[1]["R"], -item[1]["n"]))[:10]
    if tokens:
        result["tokens"] = token_coverage(directory, spec)
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("dirs", nargs="+", type=Path)
    ap.add_argument("--spec", type=Path)
    ap.add_argument("--tokens", action="store_true", help="also scan global condition tokens")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    spec = load_json(args.spec) if args.spec else None
    report = {str(path.resolve()): summarize_dir(path, spec, args.tokens) for path in args.dirs}
    text = json.dumps(report, ensure_ascii=False, indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text + "\n", encoding="utf-8")
    if args.json:
        print(text)
        return
    for directory, entry in report.items():
        overall = entry["overall"]
        print(f"\n{directory}")
        print(f"  overall n={overall.get('n')} err={overall.get('errors')} R={overall.get('R')} "
              f"median={overall.get('Rmedian')} dmg={overall.get('dmg')} dead={overall.get('dead')} "
              f"fa={overall.get('fa')} hc={overall.get('hc')}")
        for dimension in ("by_band", "by_core", "by_loadout", "by_condition"):
            print(f"  worst {dimension}:")
            for key, value in entry[dimension + "_worst"][:5]:
                print(f"    {key}: n={value['n']} R={value['R']:.3f} err={value['errors']} dead={value['dead']:.3f}")
        if "tokens" in entry:
            tokens = entry["tokens"]
            print(f"  tokens available={tokens.get('available')} core_bits={tokens.get('core_bits')} "
                  f"mismatches={tokens.get('condition_token_mismatch_count')}")


if __name__ == "__main__":
    main()
