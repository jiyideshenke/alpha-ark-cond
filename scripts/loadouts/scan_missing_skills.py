#!/usr/bin/env python3
"""List the skill ids the four skill loadouts need that the Rust engine never mentions (absent / todo-only).

Example:
  python scripts/loadouts/scan_missing_skills.py
"""
import json, os, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA = pathlib.Path(os.environ["SH_DATA_DIR"]) if os.environ.get("SH_DATA_DIR") else ROOT / "data/stronghold-protocol/act3autochess-v3_1_1"
chess = json.loads((DATA / "chess.json").read_text(encoding="utf-8"))
src = ROOT / "engine/src"
texts = {p: p.read_text(encoding="utf-8", errors="ignore") for p in src.rglob("*.rs")}
required = {}
for tag in ("all_s1","all_s2","all_s3","rotate"):
    lo = json.loads((ROOT / f"data/loadouts/{tag}.json").read_text(encoding="utf-8"))
    ids = set()
    for cid, row in lo.items():
        c = chess.get(cid)
        if not c: continue
        sk = c.get("skills") or []
        idx = max(0, min(int(row.get("skill",0)), len(sk)-1))
        if sk: ids.add(sk[idx]["skillId"])
    required[tag] = ids
all_required = set().union(*required.values())
missing = {}
for sid in sorted(all_required):
    hits = [(p,t) for p,t in texts.items() if sid in t]
    if not hits:
        missing[sid] = "absent"
    else:
        occurrences = [f"{p.relative_to(ROOT)}:{line.strip()}" for p, t in hits for line in t.splitlines() if sid in line]
        implemented = [line for line in occurrences if not any(marker in line for marker in ("todo!", "not yet implemented", "unimplemented!"))]
        if not implemented:
            missing[sid] = "todo-only"
print(json.dumps({"required": {k:len(v) for k,v in required.items()}, "missing": missing}, ensure_ascii=False, indent=2))
