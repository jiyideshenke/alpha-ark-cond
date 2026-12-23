#!/usr/bin/env python3
"""The 17-column condition net must reproduce econ-v0.3.1 exactly while the 5 condition columns and their embedding
rows are zero (the econ-v0.3.1-cond training started from econ-v0.3.1). Needs PyTorch and the upstream baseline weights
in models/ (econ-v0.3.1.json, econ-v0.3.1.pt: scripts/get_models.sh).

Example:
  python scripts/test_condition_compat.py
"""
import json, sys
from pathlib import Path
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "training/econ/full/attn"))
import model as M

cfg = json.load(open(ROOT / "models/econ-v0.3.1.json", encoding="utf-8"))
sd = torch.load(ROOT / "models/econ-v0.3.1.pt", map_location="cpu", weights_only=False)["net"]
kwargs = dict(d=cfg["d"], layers=cfg["layers"], heads=cfg["heads"], ffn=cfg["ffn"], dyn=cfg["dyn"])

# Instantiate the pre-condition architecture (TI=12, old sections only).
old_secs, old_map, old_ti = M.SECS, M.MAP, M.TI
M.SECS, M.MAP, M.TI = old_secs[:-6], {k:v for k,v in old_map.items() if k[1] < 12}, 12
old = M.AttnNet(**kwargs)
old.load_state_dict(sd, strict=True)
old.eval()

# Instantiate the new architecture and pad the old checkpoint with zero rows.
M.SECS, M.MAP, M.TI = old_secs, old_map, old_ti
new = M.AttnNet(**kwargs)
new.load_state_dict(M.pad_emb(dict(sd), new), strict=True)
new.eval()

# The appended condition embedding rows must be exactly zero.
first_new = new.sec_off["strategy"]
assert torch.count_nonzero(new.emb.weight[first_new:]).item() == 0

torch.manual_seed(0)
B,T,K = 2,8,5
ti12 = torch.zeros(B,T,12,dtype=torch.long)
ti12[:,0,0] = 0
ti12[:,1,0] = 1; ti12[:,1,1] = 1
ti12[:,2,0] = 2; ti12[:,2,1] = 2
ti12[:,3,0] = 3; ti12[:,3,1] = 3
ti12[:,4,0] = 4; ti12[:,4,1] = 4
tf = torch.randn(B,T,32)
tmask = torch.ones(B,T,dtype=torch.bool)
ct = torch.randint(0,12,(B,K))
cA = torch.randint(0,5,(B,K)); cB = torch.randint(0,5,(B,K)); cI = torch.randint(0,5,(B,K))
cY = torch.randint(0,10,(B,K)); cd = torch.randn(B,K,cfg["dyn"])
cp = torch.randint(0,T,(B,K,2)); cmask = torch.ones(B,K,dtype=torch.bool)
b12 = dict(ti=ti12,tf=tf,tmask=tmask,ct=ct,cA=cA,cB=cB,cI=cI,cY=cY,cd=cd,cp=cp,cmask=cmask)
ti17 = torch.cat([ti12, torch.zeros(B,T,5,dtype=torch.long)], dim=2)
b17 = dict(b12, ti=ti17)
with torch.no_grad():
    lg12,v12 = old(b12)
    lg17,v17 = new(b17)
assert torch.equal(lg12,lg17), (lg12-lg17).abs().max()
assert torch.equal(v12,v17), (v12-v17).abs().max()

# Non-zero condition columns are also ignored while their embedding rows are zero.
ti17_cond = ti17.clone()
ti17_cond[:,0,12:17] = torch.tensor([1,2,3,4,5])
ti17_cond[:,1,12:14] = torch.tensor([2,7])
with torch.no_grad():
    lgc,vc = new(dict(b17, ti=ti17_cond))
    assert torch.equal(lg17,lgc)
    assert torch.equal(v17,vc)
print("COMPAT_OK", tuple(lg17.shape), float(v17[0]), "new_emb_rows_zero", True)
