#!/usr/bin/env python3
"""Check the shape of the strategy (band) data: 61 strategies, 60 of them for solo 规程 20, well-formed skill chains.

Example:
  python scripts/loadouts/validate_strategy_data.py
"""
import json, os, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA = pathlib.Path(os.environ["SH_DATA_DIR"]) if os.environ.get("SH_DATA_DIR") else ROOT / "data/stronghold-protocol/act3autochess-v3_1_1"
bands = json.loads((DATA / "bands.json").read_text(encoding="utf-8"))
allowed = {k:v for k,v in bands.items() if "mode_single_20" not in (v.get("inactiveModeIds") or []) and (not v.get("modeTypeList") or "SINGLE" in v["modeTypeList"])}
skills = [s for b in bands.values() for s in (b.get("skills") or [])]
keys = sorted({bf.get("key") for s in skills for bf in (s.get("buffs") or []) if bf.get("key")})
assert len(bands) == 61, len(bands)
assert len(allowed) == 60, len(allowed)
assert len(skills) == 73, len(skills)
assert len(keys) == 49, len(keys)
for bid, b in bands.items():
    rows = b.get("skills") or []
    ids = {s.get("effectId") for s in rows}
    for s in rows:
        nxt = s.get("next")
        assert nxt is None or nxt in ids, (bid, s.get("effectId"), nxt)
    for s in rows:
        seen = set()
        cur = s
        while cur and cur.get("next"):
            eid = cur.get("effectId")
            assert eid not in seen, (bid, eid)
            seen.add(eid)
            cur = next((x for x in rows if x.get("effectId") == cur.get("next")), None)
print(json.dumps({"bands":len(bands),"allowed_single_20":len(allowed),"skill_rows":len(skills),"effect_keys":len(keys)}, ensure_ascii=False))
