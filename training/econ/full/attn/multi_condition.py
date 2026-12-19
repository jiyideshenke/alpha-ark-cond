"""Multi-condition rollout collection and merging for AlphaArk PPO.

A condition fixes one strategy (ECON_BAND), one preferred main core
(SH_CORE_GROUP), and one external skill loadout (SH_LOADOUT/SH_TABLES/
SH_SIMDATA/SH_LOADOUT_ID).  Conditions are collected sequentially so a
single DCU/CPU allocation is not oversubscribed, then merged into the same
SH_TOK layout consumed by ppo_attn.py.

Default ppo_attn.py behaviour is unchanged unless ECON_CONDITIONS points at
a JSON specification produced by generate_conditions.py.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import traceback

import numpy as np

CORE_IDS = [
    "yanShip", "sargonShip", "victoriaShip", "kjeragShip", "egirShip",
    "siracusaShip", "kazimierzShip", "ursusShip", "iberiaShip", "lethaniaShip",
]

ARRAYS = {
    "tn.u8": (np.uint8, 1), "ti.i16": (np.int16, 2), "tf.f16": (np.float16, 2),
    "kc.i32": (np.int32, 1), "ct.u8": (np.uint8, 1), "cA.u16": (np.uint16, 1),
    "cB.u16": (np.uint16, 1), "cI.u16": (np.uint16, 1), "cY.u8": (np.uint8, 1),
    "cd.f16": (np.float16, 2), "cp.i16": (np.int16, 2), "lg.f32": (np.float32, 1),
    "a.i16": (np.int16, 1), "logp.f32": (np.float32, 1), "value.f32": (np.float32, 1),
    "round.i16": (np.int16, 1), "phi.f32": (np.float32, 1),
}


def _read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def _write_json(path, value):
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, ensure_ascii=False, separators=(",", ":"))
        handle.write("\n")


def load_spec(path):
    """Load and validate a condition specification; resolve paths immediately."""
    spec = _read_json(path)
    bands = spec.get("bands")
    loadouts = spec.get("loadouts")
    cores = spec.get("cores")
    if not isinstance(bands, list) or not bands or not all(isinstance(x, str) and x for x in bands):
        raise ValueError("conditions: bands must be a non-empty string list")
    if len(set(bands)) != len(bands):
        raise ValueError("conditions: duplicate band")
    if not isinstance(loadouts, list) or not loadouts:
        raise ValueError("conditions: loadouts must be a non-empty list")
    normalized = []
    ids = set()
    for row in loadouts:
        name = str(row.get("name") or "").strip()
        lid = int(row.get("id", 0))
        if not name or lid in ids or not 0 <= lid <= 1023:
            raise ValueError(f"conditions: bad loadout name/id: {row}")
        ids.add(lid)
        item = {"id": lid, "name": name}
        for key in ("loadout", "tables", "simdata"):
            value = row.get(key)
            if not isinstance(value, str) or not value:
                raise ValueError(f"conditions: loadout {name} missing {key}")
            item[key] = str(Path(value).expanduser().resolve())
        normalized.append(item)
    if not isinstance(cores, list) or not cores or not all(isinstance(x, str) and x for x in cores):
        raise ValueError("conditions: cores must be a non-empty string list")
    if len(set(cores)) != len(cores):
        raise ValueError("conditions: duplicate core")
    explicit = spec.get("conditions")
    explicit_rows = None
    if explicit is not None:
        if not isinstance(explicit, list) or not explicit:
            raise ValueError("conditions: explicit conditions must be a non-empty list")
        by_name = {row["name"]: row for row in normalized}
        by_id = {row["id"]: row for row in normalized}
        explicit_rows = []
        seen = set()
        for row in explicit:
            if not isinstance(row, dict):
                raise ValueError(f"conditions: bad explicit condition: {row}")
            band, core = row.get("band"), row.get("core")
            if band not in bands:
                raise ValueError(f"conditions: explicit band not in bands: {band!r}")
            if core not in cores:
                raise ValueError(f"conditions: explicit core not in cores: {core!r}")
            ref = row.get("loadout")
            if isinstance(ref, dict):
                loadout = by_name.get(ref.get("name")) or by_id.get(ref.get("id"))
            elif isinstance(ref, int) and not isinstance(ref, bool):
                loadout = by_id.get(ref)
            else:
                loadout = by_name.get(str(ref)) if ref is not None else None
            if loadout is None:
                raise ValueError(f"conditions: explicit loadout unknown: {ref!r}")
            key = (band, core, loadout["name"])
            if key in seen:
                raise ValueError(f"conditions: duplicate explicit condition {key}")
            seen.add(key)
            item = {"band": band, "core": core, "loadout": loadout}
            if "split" in row:
                item["split"] = row["split"]
            explicit_rows.append(item)
        total = len(explicit_rows)
    else:
        total = len(bands) * len(normalized) * len(cores)
    per_iter = int(spec.get("conditions_per_iter", 1))
    games_per = int(spec.get("games_per_condition", 0))
    parallel = int(spec.get("parallel", 1))
    shard = spec.get("shard")
    if shard is not None:
        if (not isinstance(shard, list) or len(shard) != 2 or not 0 <= int(shard[0]) < int(shard[1]) <= 64):
            raise ValueError("conditions: shard must be [i, n] with 0 <= i < n <= 64")
        shard = [int(shard[0]), int(shard[1])]
    if not 1 <= parallel <= 64:
        raise ValueError("conditions: parallel must be in [1, 64]")
    if not 1 <= per_iter <= total:
        raise ValueError(f"conditions: conditions_per_iter must be in [1, {total}]")
    if games_per < 0:
        raise ValueError("conditions: games_per_condition must be >= 0")
    return {
        "schemaVersion": int(spec.get("schemaVersion", 1)),
        "bands": list(bands),
        "loadouts": normalized,
        "cores": list(cores),
        "conditions_per_iter": per_iter,
        "games_per_condition": games_per,
        "parallel": parallel,
        "shard": shard,
        "seed": int(spec.get("seed", 170000000)),
        "path": str(Path(path).expanduser().resolve()),
        "total": total,
        "conditions": explicit_rows,
        "_explicit": explicit_rows is not None,
    }


def _all_conditions(spec):
    if spec.get("_explicit"):
        return list(spec["conditions"])
    return [
        {"band": band, "core": core, "loadout": loadout}
        for band in spec["bands"]
        for loadout in spec["loadouts"]
        for core in spec["cores"]
    ]


def select_conditions(spec, iteration):
    """Deterministic shuffled cycle; every condition appears once per cycle."""
    order = spec.get("_order")
    rows = _all_conditions(spec)
    if order is None:
        if spec.get("_explicit"):
            # explicit specs are authored as an ordered schedule (focused/replay blocks): preserve it
            order = np.arange(len(rows))
        else:
            order = np.random.default_rng(spec["seed"]).permutation(len(rows))
        spec["_order"] = order
    shard = spec.get("shard")
    if shard is not None:
        i, parts = shard
        return [copy.deepcopy(rows[int(order[k])]) for k in range(len(order)) if k % parts == i]
    n = spec["conditions_per_iter"]
    start = (int(iteration) * n) % len(order)
    return [copy.deepcopy(rows[int(order[(start + j) % len(order)])]) for j in range(n)]


def _expected_len(name, meta, tok):
    n, k, t = int(meta["N"]), int(meta["K"]), int(tok["T"])
    if name in ("tn.u8", "kc.i32", "a.i16", "logp.f32", "value.f32", "round.i16", "phi.f32"):
        return n
    if name == "ti.i16":
        return t * int(tok["TI"])
    if name == "tf.f16":
        return t * int(tok["TF"])
    if name == "cd.f16":
        return k * int(meta["DYN"])
    if name == "cp.i16":
        return k * 2
    return k


def merge_dirs(out, dirs, conditions=None):
    """Merge SH_TOK rollout directories, validating shapes and game offsets."""
    dirs = [Path(d) for d in dirs]
    out = Path(out)
    if conditions is not None and len(conditions) != len(dirs):
        raise ValueError("conditions/dirs length mismatch")
    metas = [_read_json(d / "games.json") for d in dirs]
    toks = [_read_json(d / "tok.json") for d in dirs]
    for key in ("D", "DYN", "mode"):
        if len({m[key] for m in metas}) != 1:
            raise ValueError(f"mismatched {key}")
    for key in ("TI", "TF", "ext", "ban", "diy"):
        if len({t[key] for t in toks}) != 1:
            raise ValueError(f"mismatched {key}")
    for d, m, t in zip(dirs, metas, toks):
        if int(m["N"]) != int(t["N"]) or int(m["K"]) != int(t["K"]):
            raise ValueError(f"{d}: games/tok N or K mismatch")
        for name, (dtype, _) in ARRAYS.items():
            path = d / name
            if not path.is_file():
                raise ValueError(f"missing {path}")
            got = path.stat().st_size // np.dtype(dtype).itemsize
            want = _expected_len(name, m, t)
            if got != want:
                raise ValueError(f"{path}: {got} values, expected {want}")
    out = Path(out)
    dirs = [Path(d) for d in dirs]
    nested = any(d.resolve().is_relative_to(out.resolve()) for d in dirs)
    target = out.with_name(out.name + ".merge") if nested else out
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    n_off = k_off = 0
    games = []
    for index, (d, m, condition) in enumerate(zip(dirs, metas, conditions or [None] * len(dirs))):
        for original in m.get("games", []):
            game = copy.deepcopy(original)
            game["start"] = int(game.get("start", 0)) + n_off
            game["kstart"] = int(game.get("kstart", 0)) + k_off
            for branch in (game.get("br") or {}).get("x", []):
                branch["start"] = int(branch.get("start", 0)) + n_off
                branch["kstart"] = int(branch.get("kstart", 0)) + k_off
            if condition is not None:
                game["condition"] = {
                    "band": condition["band"],
                    "core": condition["core"],
                    "loadout": condition["loadout"]["name"],
                    "loadout_id": condition["loadout"]["id"],
                }
            games.append(game)
        n_off += int(m["N"])
        k_off += int(m["K"])
    for name in ARRAYS:
        # Every array is a contiguous 1-D little-endian buffer and merging is concatenation along axis 0:
        # stream the raw bytes in bounded chunks so large shards never load all parts into RAM.
        with open(target / name, "wb") as fo:
            for d in dirs:
                with open(d / name, "rb") as fi:
                    shutil.copyfileobj(fi, fo, 8 * 1024 * 1024)
    merged = {key: metas[0][key] for key in ("D", "DYN", "mode")}
    merged.update(N=n_off, K=k_off, games=games)
    _write_json(target / "games.json", merged)
    tok = {key: toks[0][key] for key in ("TI", "TF", "ext", "ban", "diy")}
    tok.update(T=sum(int(t["T"]) for t in toks), N=n_off, K=k_off)
    _write_json(target / "tok.json", tok)
    if nested:
        shutil.rmtree(out)
        os.replace(target, out)
    return merged


def aggregate_info(meta):
    games = meta.get("games", [])
    rewards = [float(g.get("R", 0.0)) for g in games]
    damages = [float((g.get("final") or {}).get("dmg", 0.0)) for g in games]
    return {
        "games": len(games),
        "errors": sum(bool(g.get("err")) for g in games),
        "R": float(np.mean(rewards)) if rewards else 0.0,
        "median": float(np.median(rewards)) if rewards else 0.0,
        "dmg": float(np.mean(damages)) if damages else 0.0,
    }


def run_collect(spec, out, games, seed0, greedy, net_path, jobs, sh_env, cwd, base_env, iteration=0):
    """Run each selected condition in its own process, then merge the rollouts.

    parallel=1 gives every sh_env the full jobs allocation (PPO default).
    parallel>1 splits the allocation across concurrent one-condition processes
    (formal coverage runs), so total CPU use stays at jobs.
    """
    out = Path(out)
    conditions = select_conditions(spec, iteration)
    per_condition = spec["games_per_condition"] or max(1, int(games) // len(conditions))
    parallel = max(1, min(int(spec.get("parallel", 1)), len(conditions)))
    per_jobs = max(1, int(jobs) // parallel)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    started = time.time()

    def run_one(index, condition):
        loadout = condition["loadout"]
        for key in ("loadout", "tables", "simdata"):
            if not Path(loadout[key]).is_file():
                raise FileNotFoundError(loadout[key])
        cdir = out / f"c{index:02d}"
        cdir.mkdir()
        env = dict(base_env)
        env.update({
            "ECON_BAND": condition["band"],
            "SH_CORE_GROUP": condition["core"],
            "SH_LOADOUT": loadout["loadout"],
            "SH_TABLES": loadout["tables"],
            "SH_SIMDATA": loadout["simdata"],
            "SH_LOADOUT_ID": str(loadout["id"]),
            "SH_TOK": "1",
            "SH_LITE": "0",
        })
        cmd = [sh_env, str(cdir), "policy", str(per_condition), str(seed0), net_path,
               "1" if greedy else "0", str(per_jobs)]
        print(f"[conditions] {index + 1}/{len(conditions)} {condition['band']} "
              f"{condition['core']} {loadout['name']} games={per_condition} jobs={per_jobs}", flush=True)
        with open(out / f"c{index:02d}.stdout", "w", encoding="utf-8") as fo, \
             open(out / f"c{index:02d}.stderr", "w", encoding="utf-8") as fe:
            rc = subprocess.run(cmd, cwd=cwd, env=env, stdout=fo, stderr=fe).returncode
        if rc != 0:
            tail = (out / f"c{index:02d}.stderr").read_text(encoding="utf-8", errors="replace")[-2000:]
            raise RuntimeError(f"condition {index} exited {rc}: {tail}")
        meta = _read_json(cdir / "games.json")
        bad = [g for g in meta.get("games", []) if g.get("err") or int(g.get("n", 0)) <= 0]
        if bad:
            first = bad[0]
            raise RuntimeError(f"condition {index} produced {len(bad)} invalid game(s); seed={first.get('seed')} err={first.get('err')}")
        return cdir

    if parallel == 1:
        dirs = [run_one(index, condition) for index, condition in enumerate(conditions)]
    else:
        results = {}
        with ThreadPoolExecutor(max_workers=parallel) as pool:
            futures = [pool.submit(run_one, index, condition) for index, condition in enumerate(conditions)]
            for future in as_completed(futures):
                cdir = future.result()
                results[int(cdir.name[1:])] = cdir
        dirs = [results[index] for index in range(len(conditions))]
    merged = merge_dirs(out, dirs, conditions)
    for cdir in dirs:
        if cdir.exists():
            shutil.rmtree(cdir)
    info = aggregate_info(merged)
    info["conditions"] = len(conditions)
    info["_sec"] = time.time() - started
    return info


class MultiHandle:
    """Synchronous handle with the small interface finish_collect() needs."""
    def __init__(self, spec, out, games, seed0, greedy, net_path, jobs, sh_env, cwd, env, iteration):
        self.args = (spec, out, games, seed0, greedy, net_path, jobs, sh_env, cwd, env, iteration)
        self.out = str(out)
        self._rc = None

    def wait(self):
        if self._rc is not None:
            return self._rc
        try:
            info = run_collect(*self.args)
            with open(self.out + ".stdout", "w", encoding="utf-8") as handle:
                handle.write(json.dumps(info, ensure_ascii=False, separators=(",", ":")) + "\n")
            self._rc = 0
        except Exception:
            with open(self.out + ".stderr", "w", encoding="utf-8") as handle:
                traceback.print_exc(file=handle)
            self._rc = 1
        return self._rc

    def poll(self):
        return self._rc


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--spec", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--games", type=int, default=2, help="total games when the spec has no games_per_condition")
    ap.add_argument("--seed", type=int, default=9700000)
    ap.add_argument("--net", required=True)
    ap.add_argument("--jobs", type=int, default=2)
    ap.add_argument("--parallel", type=int, default=None, help="override the spec's concurrent condition count")
    ap.add_argument("--shard", default=None, help="i/n: run only shard i of n (splits a full-condition spec across jobs)")
    ap.add_argument("--sh-env", default=os.environ.get("ECON_SH_ENV"))
    ap.add_argument("--cwd", default=os.getcwd())
    ap.add_argument("--iteration", type=int, default=0)
    ap.add_argument("--greedy", action="store_true")
    args = ap.parse_args()
    if not args.sh_env:
        ap.error("--sh-env or ECON_SH_ENV is required")
    spec = load_spec(args.spec)
    if args.shard:
        i, parts = args.shard.split("/")
        spec["shard"] = [int(i), int(parts)]
    if args.parallel is not None:
        spec["parallel"] = args.parallel
    info = run_collect(spec, args.out, args.games, args.seed, args.greedy, args.net,
                       args.jobs, args.sh_env, args.cwd, dict(os.environ), args.iteration)
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
