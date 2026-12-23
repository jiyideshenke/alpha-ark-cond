#!/usr/bin/env python3
"""Generate a multi-condition specification: every allowed strategy x every skill loadout x every core group.

The loadouts are the ones in data/loadouts (the default loadout plus all_s1 / all_s2 / all_s3 / rotate) unless
--loadout-root points to another directory with the same layout (<tag>.json and generated/<tag>.*.json). Paths inside
this repository are written relative to its root, so the spec keeps working wherever the repository is cloned from;
they are resolved from the working directory, so run from the repository root.

Examples (the two specifications in scripts/):
  python scripts/generate_conditions.py --out scripts/conditions.formal.json --conditions-per-iter 3000 --games-per-condition 2 --parallel 8
  python scripts/generate_conditions.py --out scripts/conditions.kl32x25.json --conditions-per-iter 32 --games-per-condition 25
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import strategy_ids as stable_strategy_ids  # noqa: E402

REPO = Path(__file__).resolve().parents[1]
VERSION = "act3autochess-v3_1_1"
TAGS = ("all_s1", "all_s2", "all_s3", "rotate")
CORES = [
    "yanShip", "sargonShip", "victoriaShip", "kjeragShip", "egirShip",
    "siracusaShip", "kazimierzShip", "ursusShip", "iberiaShip", "lethaniaShip",
]


def read_json(path):
    with open(path, encoding="utf-8-sig") as handle:
        return json.load(handle)


def upstream_version_dir():
    # The remake's data/versions/<version>: data/stronghold-protocol/ (the copy the engine reads), else third_party/
    # after scripts/fetch_upstream.sh.
    for candidate in (REPO / "data/stronghold-protocol" / VERSION,
                      REPO / "third_party/Stronghold-Protocol/data/versions" / VERSION):
        if (candidate / "bands.json").is_file():
            return candidate
    raise SystemExit(f"game data not found: {REPO / 'data/stronghold-protocol' / VERSION}")


def band_data():
    return read_json(upstream_version_dir() / "bands.json")


def allowed_bands(bands=None):
    bands = bands if bands is not None else band_data()
    allowed = sorted(
        key for key, value in bands.items()
        if "mode_single_20" not in (value.get("inactiveModeIds") or [])
        and (not value.get("modeTypeList") or "SINGLE" in value["modeTypeList"])
    )
    if not allowed:
        raise ValueError("no allowed strategy band in bands.json")
    return allowed


def spec_path(path):
    # Paths inside the repository are written relative to its root; anything else stays absolute.
    try:
        return path.resolve().relative_to(REPO.resolve()).as_posix()
    except ValueError:
        return str(path.resolve())


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--loadout-root", type=Path, default=REPO / "data/loadouts",
                    help="directory holding <tag>.json and generated/<tag>.tables.json / .simdata.json (default: data/loadouts)")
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
        "loadout": REPO / "data/loadout_v3_1_1.json",
        "tables": REPO / "engine/tables_v3_1_1.json",
        "simdata": REPO / "data/simdata_v3_1_1_diy_p1.json",
    }]
    for index, tag in enumerate(TAGS, 1):
        loadouts.append({
            "id": index,
            "name": tag,
            "loadout": root / (tag + ".json"),
            "tables": root / "generated" / (tag + ".tables.json"),
            "simdata": root / "generated" / (tag + ".simdata.json"),
        })
    for row in loadouts:
        for key in ("loadout", "tables", "simdata"):
            path = Path(row[key])
            if not path.is_file():
                ap.error("missing " + str(path))
            row[key] = spec_path(path)
    all_bands = band_data()
    bands = allowed_bands(all_bands)
    # Frozen mapping (data/strategy_ids.json): old ids never change, new strategies are appended only.
    strategy_ids = stable_strategy_ids.strategy_ids_for(bands)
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
