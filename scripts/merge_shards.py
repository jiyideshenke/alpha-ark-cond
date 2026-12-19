#!/usr/bin/env python3
"""Merge shard rollout directories (from --shard i/n) into one rollout directory."""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT / "alpha-ark" if (ROOT / "alpha-ark").is_dir() else ROOT
sys.path.insert(0, str(REPO / "training/econ/full/attn"))
from multi_condition import aggregate_info, merge_dirs  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("parts", nargs="+", type=Path)
    args = ap.parse_args()
    merged = merge_dirs(args.out, args.parts)
    info = aggregate_info(merged)
    info.update(out=str(args.out), parts=len(args.parts), N=merged["N"], K=merged["K"])
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
