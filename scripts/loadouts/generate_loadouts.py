#!/usr/bin/env python3
"""Generate multi-skill loadouts and smoke-check their tables/simdata.

S1/S2/S3 are zero-based skill indices 0/1/2. rotate cycles indices over
sorted chess IDs. Indices are clamped to each record's skills list; modules
are copied unchanged from the default loadout.

The loadouts go to data/loadouts/<tag>.json, their tables and simdata to
data/loadouts/generated/. Generating needs the remake's code in third_party/
(scripts/fetch_upstream.sh) and Node.js 22+; --skip-generate only re-validates
the committed artifacts and rewrites the manifests.

Example:
  python scripts/loadouts/generate_loadouts.py [--only all_s1] [--skip-generate]
"""
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DEFAULT = ROOT / "training/econ/versions/v3_1_1/loadout.json"
TABLES = ROOT / "engine/tools/gen_tables.mjs"
SIMDATA = ROOT / "engine/tools/gen_simdata.mjs"
DIY = ROOT / "engine/diy_v3_1_1.json"
SP_REPO = ROOT / "third_party/Stronghold-Protocol"
DATA_VERSION = "act3autochess-v3_1_1"
VERSION = "act3autochess@V3_1_1"
TAGS = ("all_s1", "all_s2", "all_s3", "rotate")
LOADOUTS = ROOT / "data/loadouts"
GENERATED = LOADOUTS / "generated"


def version_dir():
    """The remake's data/versions/<version>: SH_DATA_DIR, else data/stronghold-protocol/ (the copy the engine reads)."""
    override = os.environ.get("SH_DATA_DIR")
    return Path(override) if override else ROOT / "data/stronghold-protocol" / DATA_VERSION


CHESS = version_dir() / "chess.json"
TOKENS = version_dir() / "tokens.json"


def read_json(path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline=chr(10)) as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write(chr(10))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def info(path):
    return {"path": path.resolve().relative_to(ROOT).as_posix(),
            "sha256": digest(path), "bytes": path.stat().st_size}


def count_skills(chess, chess_id):
    skills = chess.get(chess_id, {}).get("skills")
    if not isinstance(skills, list) or not skills:
        raise ValueError(chess_id + ": missing non-empty skills list")
    return len(skills)


def build(tag, default, chess):
    loadout, details = {}, {}
    for index, chess_id in enumerate(sorted(default)):
        count = count_skills(chess, chess_id)
        wanted = index if tag == "rotate" else TAGS.index(tag)
        skill = min(wanted, count - 1)
        entry = copy.deepcopy(default[chess_id])
        entry["skill"] = skill
        loadout[chess_id] = entry
        details[chess_id] = {"skill": skill, "skillCount": count,
                             "module": entry.get("module")}
    return loadout, details


def generate(script, output, loadout, extra):
    if not (SP_REPO / "server").is_dir():
        raise ValueError("generating needs the remake's code: run scripts/fetch_upstream.sh first "
                         "(or pass --skip-generate to validate the committed artifacts)")
    command = ["node", str(script), str(output), "--version", VERSION,
               "--loadout", str(loadout)] + extra
    env = os.environ.copy()
    env["SP_REPO"] = str(SP_REPO)
    print("+ " + " ".join(command), flush=True)
    subprocess.run(command, cwd=ROOT, env=env, check=True)


def check(condition, message):
    if not condition:
        raise ValueError(message)


def validate(tag, loadout, loadout_path, tables_path, simdata_path, chess, token_data):
    expected = digest(loadout_path)
    tables, simdata = read_json(tables_path), read_json(simdata_path)
    check(tables.get("loadoutSha") == expected, "tables loadoutSha mismatch")
    check(simdata.get("loadoutSha") == expected, "simdata loadoutSha mismatch")
    check(simdata.get("potential") == 1, "simdata potential mismatch")
    for name, obj in (("tables", tables), ("simdata", simdata)):
        check(isinstance(obj.get("chess"), dict), name + " chess missing")
        check(isinstance(obj.get("tokens"), dict), name + " tokens missing")
    check(len(tables["chess"]) == len(chess), "tables chess count mismatch")
    check(len(tables["tokens"]) == len(token_data),
          "tables token count mismatch")
    check(len(chess) <= len(simdata["chess"]) <= 2 * len(chess),
          "simdata chess count unreasonable")
    check(len(simdata["tokens"]) >= len(token_data),
          "simdata token count unreasonable")
    for chess_id, entry in loadout.items():
        skill, module = entry["skill"], entry.get("module")
        check(0 <= skill < count_skills(chess, chess_id), chess_id + ": bad skill")
        table = tables["chess"].get(chess_id, {})
        check(table.get("skillIndex") == skill, chess_id + ": tables skill mismatch")
        check(table.get("moduleId") is None, chess_id + ": normal tables module not null")
        normal = simdata["chess"].get("{}|{}|".format(chess_id, skill), {})
        check(normal.get("loadout", {}).get("skillIndex") == skill,
              chess_id + ": normal simdata skill mismatch")
        check(normal.get("loadout", {}).get("moduleId") is None,
              chess_id + ": normal simdata module not null")
        golden_id = chess[chess_id].get("goldenId")
        if golden_id:
            golden = tables["chess"].get(golden_id, {})
            check(golden.get("skillIndex") == skill,
                  golden_id + ": tables skill mismatch")
            check(golden.get("moduleId") == module,
                  golden_id + ": tables module mismatch")
            key = "{}|{}|{}".format(golden_id, skill, module or "")
            sim = simdata["chess"].get(key, {})
            check(sim.get("loadout", {}).get("skillIndex") == skill,
                  golden_id + ": simdata skill mismatch")
            check(sim.get("loadout", {}).get("moduleId") == module,
                  golden_id + ": simdata module mismatch")
    for chess_id in chess:
        check(chess_id + "|default" in simdata["chess"],
              chess_id + ": simdata default missing")
    for token_id in token_data:
        check(any(key.startswith(token_id + "|") for key in simdata["tokens"]),
              token_id + ": simdata token missing")
    return {"ok": True, "tag": tag, "loadoutSha": expected,
            "tables": {"chessCount": len(tables["chess"]),
                       "tokenCount": len(tables["tokens"])},
            "simdata": {"chessCount": len(simdata["chess"]),
                        "tokenCount": len(simdata["tokens"])}}


def process(tag, default, chess, token_data, skip):
    loadout, details = build(tag, default, chess)
    loadout_path = LOADOUTS / (tag + ".json")
    tables_path = GENERATED / (tag + ".tables.json")
    simdata_path = GENERATED / (tag + ".simdata.json")
    manifest_path = GENERATED / (tag + ".manifest.json")
    write_json(loadout_path, loadout)
    if not skip:
        generate(TABLES, tables_path, loadout_path, [])
        generate(SIMDATA, simdata_path, loadout_path,
                 ["--diy", str(DIY), "--potential", "1"])
    result = validate(tag, loadout, loadout_path, tables_path, simdata_path, chess, token_data)
    manifest = {
        "schemaVersion": 1, "tag": tag, "version": VERSION, "potential": 1,
        "skillPolicy": {"all_s1": "index 0", "all_s2": "index 1",
                        "all_s3": "index 2",
                        "rotate": "cycle indices over sorted chess IDs",
                        "clamp": "min(index, skills.length - 1)",
                        "modules": "unchanged from default"},
        "defaultLoadout": info(DEFAULT),
        "chessData": dict(info(CHESS), chessCount=len(chess),
                          tokenCount=len(token_data)),
        "tokenData": dict(info(TOKENS), tokenCount=len(token_data)),
        "loadout": dict(info(loadout_path), chessCount=len(loadout), skills=details),
        "artifacts": {"tables": dict(info(tables_path), **result["tables"]),
                      "simdata": dict(info(simdata_path), **result["simdata"])},
        "validation": result,
    }
    write_json(manifest_path, manifest)
    print(json.dumps({"tag": tag, "loadoutSha256": result["loadoutSha"],
                      "tablesBytes": tables_path.stat().st_size,
                      "simdataBytes": simdata_path.stat().st_size,
                      "tables": result["tables"], "simdata": result["simdata"],
                      "smoke": "ok"}, ensure_ascii=False), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", choices=TAGS)
    parser.add_argument("--skip-generate", action="store_true",
                        help="validate existing artifacts without running Node")
    args = parser.parse_args()
    for path in (DEFAULT, CHESS, TOKENS, TABLES, SIMDATA, DIY):
        if not path.is_file():
            parser.error("required file not found: " + str(path))
    default, chess = read_json(DEFAULT), read_json(CHESS)
    token_data = read_json(TOKENS)
    check(isinstance(default, dict) and bool(default), "invalid default loadout")
    check(isinstance(chess, dict), "invalid chess data")
    check(isinstance(token_data, dict), "invalid token data")
    LOADOUTS.mkdir(exist_ok=True)
    GENERATED.mkdir(exist_ok=True)
    for tag in ((args.only,) if args.only else TAGS):
        process(tag, default, chess, token_data, args.skip_generate)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print("ERROR: " + str(error), file=sys.stderr)
        sys.exit(1)
