#!/usr/bin/env python3
"""Stream token checks (no full ti.i16 load): strategy_id/loadout_id/core coverage."""
import argparse, json
from pathlib import Path
import numpy as np

CORE_BITS = ["yanShip","sargonShip","victoriaShip","kjeragShip","egirShip","siracusaShip","kazimierzShip","ursusShip","iberiaShip","lethaniaShip"]

def check_dir(d, spec):
    tok = json.load(open(d/"tok.json", encoding="utf-8"))
    meta = json.load(open(d/"games.json", encoding="utf-8"))
    ti = np.memmap(d/"ti.i16", dtype="<i2", mode="r")
    tn = np.memmap(d/"tn.u8", dtype="u1", mode="r")
    TI = int(tok["TI"])
    offs = np.concatenate([[0], np.cumsum(tn.astype(np.int64))])
    want_sid = (spec or {}).get("strategy_ids") or {}
    masks, sids, lids, mism = {}, {}, {}, []
    req = {c: [0,0] for c in CORE_BITS}
    for g in meta.get("games", []):
        start = int(g.get("start", 0))
        cond = g.get("condition") or {}
        if start < 0 or start >= len(offs):
            mism.append({"seed": g.get("seed"), "reason": "bad start"}); continue
        base = int(offs[start]) * TI
        mask = int(ti[base+13]); sid = int(ti[base+12]); lid = int(ti[base+14])
        masks[mask] = masks.get(mask,0)+1; sids[sid] = sids.get(sid,0)+1; lids[lid] = lids.get(lid,0)+1
        core = cond.get("core")
        if core in req:
            req[core][1]+=1
            if mask & (1 << CORE_BITS.index(core)): req[core][0]+=1
        ws = want_sid.get(cond.get("band"))
        if ws is not None and sid != ws: mism.append({"seed": g.get("seed"), "reason":"strategy_id", "want":ws, "got":sid})
        wl = cond.get("loadout_id")
        if wl is not None and lid != int(wl): mism.append({"seed": g.get("seed"), "reason":"loadout_id", "want":wl, "got":lid})
    return {"dir": str(d), "games": len(meta.get("games",[])), "mismatch_count": len(mism), "mismatches": mism[:20],
            "core_mask_counts": {str(k):v for k,v in sorted(masks.items())}, "strategy_id_counts": {str(k):v for k,v in sorted(sids.items())},
            "loadout_id_counts": {str(k):v for k,v in sorted(lids.items())}, "requested_core_coverage": {k:{"present":v[0],"games":v[1]} for k,v in req.items()}}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dirs", nargs="+", type=Path)
    ap.add_argument("--spec", type=Path)
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    spec = json.load(open(a.spec, encoding="utf-8")) if a.spec else None
    res = {str(d): check_dir(d, spec) for d in a.dirs}
    txt = json.dumps(res, ensure_ascii=False, indent=2)
    if a.out: a.out.write_text(txt+"\n", encoding="utf-8")
    print(json.dumps({k:{"games":v["games"],"mismatch":v["mismatch_count"],"core_ok":all(x["present"]==x["games"] for x in v["requested_core_coverage"].values())} for k,v in res.items()}, ensure_ascii=False))

if __name__ == "__main__":
    main()
