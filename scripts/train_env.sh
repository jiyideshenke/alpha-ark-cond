#!/bin/bash
# Source from a batch job (after loading the toolchain modules), or from scripts/acceptance.sh: the engine path and the
# rule switches that training and evaluation share. Works from any directory.
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
source ./env.sh
export ECON_SH_ENV=$ROOT/engine/target/release/sh_env
export SH_MAP_FEAT=1 SH_BOSSES=1
# PPO needs candidate features; SH_LITE=1 deliberately leaves cd.f16 empty.
export SH_LITE=0
export ECON_NO_ITEM_SELL=1 ECON_OFFER_WAIT=1 SH_ITEM_ROW=1 ECON_ITEM_DESTROY=0
export ECON_OFFER_FEAT=1 ECON_MERGE_FEAT=1
export SH_COCOON_FIX=1 SH_NO_AUTOSELL=1 SH_DEV_FIXES=all SH_OFFER_LOCK=1 SH_LIVE_LAYERS=all SH_REAL_FIXES=all
# Training uses two random hidden-core branches; formal evaluation overrides this with all six.
export SH_HC_BRANCH=${SH_HC_BRANCH:-random:2}
export OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 PYTHONUNBUFFERED=1
# Pilot defaults: keep memory and optional kernels off until measured.
export ECON_GPU_ROLL=0 ECON_BF16=0 ECON_OVERLAP=0 ECON_REF_CACHE=0 ECON_COMPILE= ECON_COMPILE_LOSS=0 ECON_FUSED_ADAM=0
export ECON_MB=512 ECON_EPOCHS=3 ECON_LR=3e-5 ECON_ENT=0.001 ECON_KLC=0.002
# Formal evaluation keeps the 1000/1/10 defaults; a smoke run may override them before sourcing.
export ECON_EVAL_GAMES=${ECON_EVAL_GAMES:-1000} ECON_EVAL_GREEDY=${ECON_EVAL_GREEDY:-1} ECON_EVAL_EVERY=${ECON_EVAL_EVERY:-10} ECON_ROLL_RM=${ECON_ROLL_RM:-1}
