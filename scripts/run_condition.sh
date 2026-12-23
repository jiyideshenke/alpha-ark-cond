#!/usr/bin/env bash
# Play one condition (strategy x core group x skill loadout) with sh_env and print the engine's summary line.
#   scripts/run_condition.sh <band> <core> <loadout> <games> <seed0> <jobs> [net] [out]
#     band     a strategy id, e.g. band_bonus (复奏); the 60 ids are listed in scripts/conditions.formal.json
#     core     yanShip sargonShip victoriaShip kjeragShip egirShip siracusaShip kazimierzShip ursusShip iberiaShip lethaniaShip
#     loadout  default | all_s1 | all_s2 | all_s3 | rotate   (data/loadouts)
#     net      weights in sh_env's format, with their .json next to them (default: models/econ-v0.3.1-cond/cur)
#     out      output directory (default: runs/conditions/<band>_<core>_<loadout>)
# The condition is pinned by one process, the way multi_condition.py does it for every condition; hidden cores: all six
# with equal weight, greedy decisions, as in the formal evaluation.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
if [ $# -lt 6 ]; then sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2; fi
BAND=$1 CORE=$2 LOADOUT=$3 GAMES=$4 SEED0=$5 JOBS=$6
NET=${7:-$ROOT/models/econ-v0.3.1-cond/cur}
OUT=${8:-$ROOT/runs/conditions/${BAND}_${CORE}_${LOADOUT}}
# shellcheck source=scripts/train_env.sh
source "$ROOT/scripts/train_env.sh"
[ -x "$ECON_SH_ENV" ] || { echo "engine not built: $ECON_SH_ENV (cd engine && cargo build --release --bin sh_env)" >&2; exit 1; }
[ -f "$NET" ] && [ -f "$NET.json" ] || { echo "weights not found: $NET (+ $NET.json)" >&2; exit 1; }
export SH_CORE_CHOICE=off
export SH_HC_BRANCH=boss_8:0.1666667,boss_9:0.1666667,boss_10:0.1666667,boss_14:0.1666667,boss_15:0.1666667,boss_16:0.1666665
export ECON_BAND=$BAND SH_CORE_GROUP=$CORE
case "$LOADOUT" in
  default)
    export SH_LOADOUT_ID=0 SH_LOADOUT=$ROOT/data/loadout_v3_1_1.json SH_TABLES=$ROOT/engine/tables_v3_1_1.json SH_SIMDATA=$ROOT/data/simdata_v3_1_1_diy_p1.json ;;
  all_s1|all_s2|all_s3|rotate)
    case "$LOADOUT" in all_s1) id=1 ;; all_s2) id=2 ;; all_s3) id=3 ;; rotate) id=4 ;; esac
    export SH_LOADOUT_ID=$id SH_LOADOUT=$ROOT/data/loadouts/$LOADOUT.json SH_TABLES=$ROOT/data/loadouts/generated/$LOADOUT.tables.json SH_SIMDATA=$ROOT/data/loadouts/generated/$LOADOUT.simdata.json ;;
  *) echo "unknown loadout: $LOADOUT (default, all_s1, all_s2, all_s3, rotate)" >&2; exit 2 ;;
esac
echo "condition $BAND | $CORE | $LOADOUT   games=$GAMES seed0=$SEED0 jobs=$JOBS   net=$NET"
"$ECON_SH_ENV" "$OUT" policy "$GAMES" "$SEED0" "$NET" 1 "$JOBS"
