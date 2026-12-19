#!/usr/bin/env python3
"""Paired comparison of two multi-condition formal runs (baseline vs trained).

Both runs must have the same A/B/C directories with games.json written by
multi_condition.py --shard i/n (condition metadata attached). Games are paired by
(run letter, band, core, loadout, seed) and R is compared per pair; worst groups
by condition are reported so the mean does not hide failing conditions.
"""
import argparse
import json
import statistics
from pathlib import Path

RUNS = ("A", "B", "C")


def load_games(root):
    out = {}
    root = Path(root)
    for run in RUNS:
        path = root / run / "games.json"
        if not path.is_file():
            raise SystemExit(f"missing {path}")
        meta = json.load(open(path, encoding="utf-8"))
        for game in meta.get("games", []):
            cond = game.get("condition") or {}
            key = (run, cond.get("band"), cond.get("core"), cond.get("loadout"), int(game.get("seed", 0)))
            if key in out:
                raise SystemExit(f"duplicate game key {key} in {path}")
            out[key] = game
    return out


def metrics(game):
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


def summarize_games(games):
    if not games:
        return {"n": 0}
    ms = [metrics(g) for g in games]
    return {
        "n": len(ms),
        "errors": int(sum(m["err"] for m in ms)),
        "R": statistics.fmean(m["R"] for m in ms),
        "Rmedian": statistics.median(m["R"] for m in ms),
        "dmg": statistics.fmean(m["dmg"] for m in ms),
        "dead": statistics.fmean(m["dead"] for m in ms),
        "fa": statistics.fmean(m["fa"] for m in ms),
        "hc": statistics.fmean(m["hc"] for m in ms),
    }


def group_pairs(pairs, keyfunc):
    groups = {}
    for key, base, cand in pairs:
        groups.setdefault(keyfunc(key), []).append((base, cand))
    out = {}
    for name, rows in groups.items():
        deltas = [b["R"] - a["R"] for a, b in rows]
        out[str(name)] = {
            "n": len(rows),
            "base_R": statistics.fmean(a["R"] for a, _ in rows),
            "cand_R": statistics.fmean(b["R"] for _, b in rows),
            "delta_mean": statistics.fmean(deltas),
            "delta_median": statistics.median(deltas),
            "wins": sum(1 for d in deltas if d > 1e-9),
            "losses": sum(1 for d in deltas if d < -1e-9),
            "ties": sum(1 for d in deltas if abs(d) <= 1e-9),
        }
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("base", type=Path)
    ap.add_argument("cand", type=Path)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()
    base = load_games(args.base)
    cand = load_games(args.cand)
    keys = sorted(set(base) & set(cand))
    only_base = sorted(set(base) - set(cand))
    only_cand = sorted(set(cand) - set(base))
    pairs = []
    for key in keys:
        pairs.append((key, metrics(base[key]), metrics(cand[key])))
    deltas = [b["R"] - a["R"] for _, a, b in pairs]
    n = len(pairs)
    mean_d = statistics.fmean(deltas) if n else 0.0
    sd = statistics.stdev(deltas) if n > 1 else 0.0
    se = sd / (n ** 0.5) if n else 0.0
    report = {
        "base_root": str(args.base),
        "cand_root": str(args.cand),
        "pairs": n,
        "only_base": len(only_base),
        "only_cand": len(only_cand),
        "base_overall": summarize_games([base[k] for k in keys]),
        "cand_overall": summarize_games([cand[k] for k in keys]),
        "paired": {
            "delta_mean": mean_d,
            "delta_sd": sd,
            "delta_se": se,
            "ci95_low": mean_d - 1.96 * se,
            "ci95_high": mean_d + 1.96 * se,
            "wins": sum(1 for d in deltas if d > 1e-9),
            "losses": sum(1 for d in deltas if d < -1e-9),
            "ties": sum(1 for d in deltas if abs(d) <= 1e-9),
        },
        "by_run": group_pairs(pairs, lambda k: k[0]),
        "by_band": group_pairs(pairs, lambda k: k[1]),
        "by_core": group_pairs(pairs, lambda k: k[2]),
        "by_loadout": group_pairs(pairs, lambda k: k[3]),
        "by_condition": group_pairs(pairs, lambda k: f"{k[1]}|{k[2]}|{k[3]}"),
    }
    cond = report["by_condition"]
    report["regressions_worst"] = sorted(cond.items(), key=lambda kv: kv[1]["delta_mean"])[:10]
    report["improvements_best"] = sorted(cond.items(), key=lambda kv: -kv[1]["delta_mean"])[:10]
    text = json.dumps(report, ensure_ascii=False, indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text + "\n", encoding="utf-8")
    print(json.dumps({
        "pairs": n,
        "only_base": len(only_base),
        "only_cand": len(only_cand),
        "base_R": report["base_overall"]["R"],
        "cand_R": report["cand_overall"]["R"],
        "delta_mean": mean_d,
        "ci95": [mean_d - 1.96 * se, mean_d + 1.96 * se],
        "wins": report["paired"]["wins"],
        "losses": report["paired"]["losses"],
        "worst_condition": report["regressions_worst"][0] if report["regressions_worst"] else None,
    }, ensure_ascii=False))
    if only_base or only_cand:
        print(f"WARNING unpaired base={len(only_base)} cand={len(only_cand)}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
