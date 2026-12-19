#!/usr/bin/env python3
"""Generate an AlphaArk multi-condition PPO specification.

Example:
  python generate_conditions.py --loadout-root ~/multi_loadout       --out ~/alpha-ark/scripts/conditions.all.json       --conditions-per-iter 8 --games-per-condition 100
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT / "alpha-ark" if (ROOT / "alpha-ark").is_dir() else ROOT
UPSTREAM = ROOT / "Stronghold-Protocol" if (ROOT / "Stronghold-Protocol").is_dir() else REPO / "third_party/Stronghold-Protocol"
TAGS = ("all_s1", "all_s2", "all_s3", "rotate")
CORES = [
    "yanShip", "sargonShip", "victoriaShip", "kjeragShip", "egirShip",
    "siracusaShip", "kazimierzShip", "ursusShip", "iberiaShip", "lethaniaShip",
]


def read_json(path):
    with open(path, encoding="utf-8-sig") as handle:
        return json.load(handle)


def band_data():
    path = UPSTREAM / "data/versions/act3autochess-v3_1_1/bands.json"
    return read_json(path)


def allowed_bands(bands=None):
    bands = bands if bands is not None else band_data()
    allowed = sorted(
        key for key, value in bands.items()
        if "mode_single_20" not in (value.get("inactiveModeIds") or [])
        and (not value.get("modeTypeList") or "SINGLE" in value["modeTypeList"])
    )
    if len(allowed) != 60:
        raise ValueError(f"expected 60 allowed bands, got {len(allowed)}")
    return allowed


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--loadout-root", required=True, type=Path,
                    help="directory containing loadouts/ and generated/")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--conditions-per-iter", type=int, default=8)
    ap.add_argument("--games-per-condition", type=int, default=100)
    ap.add_argument("--parallel", type=int, default=1)
    ap.add_argument("--seed", type=int, default=170000000)
    args = ap.parse_args()
    root = args.loadout_root.expanduser().resolve()
    loadouts = [{
        "id": 0,
        "name": "default",
        "loadout": str(REPO / "data/loadout_v3_1_1.json"),
        "tables": str(REPO / "engine/tables_v3_1_1.json"),
        "simdata": str(REPO / "data/simdata_v3_1_1_diy_p1.json"),
    }]
    for index, tag in enumerate(TAGS, 1):
        loadouts.append({
            "id": index,
            "name": tag,
            "loadout": str(root / "loadouts" / (tag + ".json")),
            "tables": str(root / "generated" / (tag + ".tables.json")),
            "simdata": str(root / "generated" / (tag + ".simdata.json")),
        })
    for row in loadouts:
        for key in ("loadout", "tables", "simdata"):
            path = Path(row[key])
            if not path.is_file():
                ap.error("missing " + str(path))
    all_bands = band_data()
    bands = allowed_bands(all_bands)
    strategy_ids = {band: index + 1 for index, band in enumerate(sorted(all_bands)) if band in set(bands)}
    total = len(bands) * len(loadouts) * len(CORES)
    if not 1 <= args.conditions_per_iter <= total:
        ap.error(f"conditions-per-iter must be in [1, {total}]")
    if args.games_per_condition < 0:
        ap.error("games-per-condition must be >= 0")
    if not 1 <= args.parallel <= 64:
        ap.error("parallel must be in [1, 64]")
    spec = {
        "schemaVersion": 1,
        "bands": bands,
        "strategy_ids": strategy_ids,
        "loadouts": loadouts,
        "cores": CORES,
        "conditions_per_iter": args.conditions_per_iter,
        "games_per_condition": args.games_per_condition,
        "parallel": args.parallel,
        "seed": args.seed,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(spec, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(json.dumps({
        "out": str(args.out), "bands": len(bands), "loadouts": len(loadouts),
        "cores": len(CORES), "conditions": total,
        "conditions_per_iter": args.conditions_per_iter,
        "games_per_condition": args.games_per_condition,
        "parallel": args.parallel,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
