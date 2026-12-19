#!/usr/bin/env python3
"""Rebuild one shard directory from its per-condition cNN subdirs (condition metadata attached).

Used when a sharded formal run finished every condition but was killed during the final merge (e.g. OOM).
Uses the same select_conditions(spec, 0) order as multi_condition.py --shard i/n so each cNN maps to its condition.
"""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT / "alpha-ark" if (ROOT / "alpha-ark").is_dir() else ROOT
sys.path.insert(0, str(REPO / "training/econ/full/attn"))
from multi_condition import aggregate_info, load_spec, merge_dirs, select_conditions  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True, type=Path)
    ap.add_argument("--shard-dir", required=True, type=Path)
    ap.add_argument("--shard", required=True, help="i/n")
    args = ap.parse_args()
    out = args.shard_dir
    i, n = (int(x) for x in args.shard.split("/"))
    spec = load_spec(args.spec)
    spec["shard"] = [i, n]
    conditions = select_conditions(spec, 0)
    dirs = [out / f"c{k:02d}" for k in range(len(conditions))]
    missing = [str(d) for d in dirs if not (d / "games.json").is_file()]
    if missing:
        raise SystemExit(f"missing {len(missing)} condition dirs, first {missing[0]}")
    merged = merge_dirs(out, dirs, conditions)
    info = aggregate_info(merged)
    info.update(out=str(out), parts=len(dirs), N=merged["N"], K=merged["K"])
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
