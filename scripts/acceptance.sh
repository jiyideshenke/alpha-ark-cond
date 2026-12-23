#!/usr/bin/env bash
# Formal per-condition evaluation: every condition of the spec x games_per_condition games, on each of the three fixed
# seed groups A/B/C (9200000 + 1000000 * offset), greedy, then the grouped summary. This is how the published numbers of
# econ-v0.3.1-cond were measured (scripts/conditions.formal.json: 3000 conditions x 2 games x 3 seed groups = 18,000 games).
#   scripts/acceptance.sh <net> <tag> <spec> [jobs=8] [runs="A B C"]
#     net    weights in sh_env's format: models/econ-v0.3.1-cond/cur, or models/econ-v0.3.1 (scripts/get_models.sh)
#     tag    results go to runs/formal_conditions/<tag>/ (A/ B/ C/, summary.json)
#   SHARD=i/n runs only shard i of n into <tag>/<run>/shard_<i>; merge with
#     python scripts/merge_shards.py --out runs/formal_conditions/<tag>/A runs/formal_conditions/<tag>/A/shard_0 ...
# A seed group that already has games.json is skipped. Needs python3 with numpy; games only play, nothing is trained.
# Paired comparison of two evaluations:
#   python scripts/compare_condition_runs.py runs/formal_conditions/<baseline> runs/formal_conditions/<candidate> --out compare.json
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
if [ $# -lt 3 ]; then sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 2; fi
NET=$1 TAG=$2 SPEC=$3 JOBS=${4:-8} RUNS=${5:-A B C}
# shellcheck source=scripts/train_env.sh
source "$ROOT/scripts/train_env.sh"
[ -x "$ECON_SH_ENV" ] || { echo "engine not built: $ECON_SH_ENV (cd engine && cargo build --release --bin sh_env)" >&2; exit 1; }
PY=${PYTHON:-$(command -v python3 || command -v python)}
OUT=${OUT:-$ROOT/runs/formal_conditions/$TAG}
SEED0=${SEED0:-9200000}
SHARD=${SHARD:-}
mkdir -p "$OUT"
# Formal evaluation: condition tokens in the rollouts, no core choice, all six hidden cores with equal weight.
export SH_LITE=0 SH_TOK=1 SH_CORE_CHOICE=off
export SH_HC_BRANCH=boss_8:0.1666667,boss_9:0.1666667,boss_10:0.1666667,boss_14:0.1666667,boss_15:0.1666667,boss_16:0.1666665
for run in $RUNS; do
  case "$run" in A) off=0 ;; B) off=1 ;; C) off=2 ;; *) echo "bad seed group: $run (A, B or C)" >&2; exit 2 ;; esac
  seed=$((SEED0 + off * 1000000))
  RUN_OUT=$OUT/$run; SHARD_ARG=""
  if [ -n "$SHARD" ]; then RUN_OUT=$OUT/$run/shard_${SHARD%%/*}; SHARD_ARG="--shard $SHARD"; fi
  if [ -s "$RUN_OUT/games.json" ]; then echo "skip $run: $RUN_OUT/games.json is there"; continue; fi
  echo "run $run: seed $seed, jobs $JOBS -> $RUN_OUT"
  "$PY" training/econ/full/attn/multi_condition.py --spec "$SPEC" --out "$RUN_OUT" --games 1 --seed "$seed" \
      --net "$NET" --jobs "$JOBS" --sh-env "$ECON_SH_ENV" --cwd "$ROOT" --greedy $SHARD_ARG
done
if [ -z "$SHARD" ] && [ -s "$OUT/A/games.json" ] && [ -s "$OUT/B/games.json" ] && [ -s "$OUT/C/games.json" ]; then
  "$PY" scripts/summarize_conditions.py "$OUT/A" "$OUT/B" "$OUT/C" --spec "$SPEC" --tokens --out "$OUT/summary.json"
fi
echo "results: $OUT"
