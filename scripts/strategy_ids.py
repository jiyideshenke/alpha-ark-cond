#!/usr/bin/env python3
"""Stable band -> strategy_id mapping (global token int column 12).

data/strategy_ids.json freezes the mapping for the existing strategies (v3.1.1:
sorted bands.json keys, ids 1..61). Existing ids are never changed; a strategy
added to the game data later is appended at next_id (sorted by name), then
next_id grows. The Rust engine (engine/src/econ/tokens.rs), the JS tokenizer
(attn.mjs) and scripts/generate_conditions.py all read the same file.

  python scripts/strategy_ids.py --check [--bands bands.json] [--map data/strategy_ids.json]
  python scripts/strategy_ids.py --sync  [--bands bands.json] [--map data/strategy_ids.json]
"""
import argparse
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
VERSION = "act3autochess-v3_1_1"
DEFAULT_MAP = REPO / "data" / "strategy_ids.json"


def find_bands(repo=REPO, version=VERSION):
    candidates = [
        repo / "data" / "stronghold-protocol" / version / "bands.json",
        repo / "third_party" / "Stronghold-Protocol" / "data" / "versions" / version / "bands.json",
        repo.parent / "Stronghold-Protocol" / "data" / "versions" / version / "bands.json",
    ]
    for path in candidates:
        if path.is_file():
            return path
    raise SystemExit("bands.json not found; pass --bands PATH")


def load_mapping(path=DEFAULT_MAP):
    path = Path(path)
    data = json.loads(path.read_text(encoding="utf-8"))
    ids = {str(k): int(v) for k, v in (data.get("ids") or {}).items()}
    max_id = max(ids.values()) if ids else 0
    next_id = int(data.get("next_id") or max_id + 1)
    if next_id <= max_id:
        next_id = max_id + 1
    return data, ids, next_id


def save_mapping(path, data, ids, next_id):
    out = dict(data)
    out["ids"] = {k: ids[k] for k in sorted(ids, key=lambda k: (ids[k], k))}
    out["next_id"] = next_id
    Path(path).write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def sync(bands, path=DEFAULT_MAP):
    """Append ids for bands missing from the mapping; existing ids never change."""
    data, ids, next_id = load_mapping(path)
    added = {}
    for band in sorted(b for b in bands if b not in ids):
        ids[band] = next_id
        added[band] = next_id
        next_id += 1
    if added:
        save_mapping(path, data, ids, next_id)
    return added, ids, next_id


def strategy_ids_for(bands, path=DEFAULT_MAP):
    """{band: id} using the frozen mapping; fails if a band has no id yet."""
    _, ids, _ = load_mapping(path)
    missing = [b for b in bands if b not in ids]
    if missing:
        raise SystemExit(
            "strategy_ids: missing " + ", ".join(missing[:8]) +
            ("..." if len(missing) > 8 else "") +
            " in " + str(path) + " — run: python scripts/strategy_ids.py --sync")
    return {b: ids[b] for b in bands}


def validate(bands, path=DEFAULT_MAP):
    _, ids, next_id = load_mapping(path)
    problems = []
    if len(set(ids.values())) != len(ids):
        problems.append("duplicate ids in mapping")
    if ids and next_id <= max(ids.values()):
        problems.append("next_id is not above the largest id")
    return {
        "map": str(path),
        "bands": len(bands),
        "mapped": len(ids),
        "next_id": next_id,
        "missing": sorted(b for b in bands if b not in ids),
        "extra_bands_not_in_data": sorted(k for k in ids if k not in bands),
        "problems": problems,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--sync", action="store_true")
    ap.add_argument("--bands", type=Path, default=None)
    ap.add_argument("--map", type=Path, default=DEFAULT_MAP)
    ap.add_argument("--version", default=VERSION)
    args = ap.parse_args()
    bands_path = args.bands or find_bands(version=args.version)
    bands = sorted(json.loads(bands_path.read_text(encoding="utf-8-sig")).keys())
    if args.sync:
        added, ids, next_id = sync(bands, args.map)
        print(json.dumps({"map": str(args.map), "added": added, "next_id": next_id, "mapped": len(ids)}, ensure_ascii=False))
    report = validate(bands, args.map)
    print(json.dumps(report, ensure_ascii=False))
    if report["missing"] or report["problems"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
