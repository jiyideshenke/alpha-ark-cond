#!/usr/bin/env bash
# Build a glibc-independent sh_env (musl static) whose compile-time ECON_DIR / SP_DIR
# match the cluster checkout. Mount the project root at the cluster's parent path:
#   docker run --rm -v <root>:/public/home/scnvpk9v5n ... bash .../build-musl-local.sh
# Override WORKSPACE if the checkout lives elsewhere.
set -euo pipefail

WORKSPACE=${WORKSPACE:-/workspace}
export RUSTUP_HOME=/usr/local/rustup
export CARGO_HOME=/usr/local/cargo
export PATH=/usr/local/cargo/bin:$PATH
export RUSTUP_DIST_SERVER=https://rsproxy.cn
export RUSTUP_UPDATE_ROOT=https://rsproxy.cn/rustup
export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-8}

echo "== workspace =="
echo "$WORKSPACE"
ls -d "$WORKSPACE/alpha-ark/engine" || { echo "no engine at $WORKSPACE/alpha-ark/engine"; exit 2; }

echo "== apt (aliyun mirror) =="
sed -i -e 's|http://archive.ubuntu.com|http://mirrors.aliyun.com|g' \
       -e 's|http://security.ubuntu.com|http://mirrors.aliyun.com|g' /etc/apt/sources.list
apt-get update -qq
apt-get install -y --no-install-recommends \
    build-essential ca-certificates curl pkg-config musl-tools file
rm -rf /var/lib/apt/lists/*

echo "== rustup musl target =="
rustup target add x86_64-unknown-linux-musl
rustc --version

echo "== cargo build (musl, static) =="
cd "$WORKSPACE/alpha-ark/engine"
# env!("CARGO_MANIFEST_DIR") is baked into ECON_DIR/SP_DIR/TABLES_PATH; changing the mount path must
# force a rebuild of this crate even though the sources are identical.
cargo clean -p stronghold_rs --release --target x86_64-unknown-linux-musl || true
LOG="$WORKSPACE/artifacts/sh_env-musl-build.log"
OUT=${OUT_BIN:-$WORKSPACE/artifacts/sh_env-musl}
mkdir -p "$WORKSPACE/artifacts"
set +e
cargo build --release --bin sh_env --target x86_64-unknown-linux-musl >"$LOG" 2>&1
rc=$?
set -e
echo "BUILD_RC=$rc"
tail -n 12 "$LOG"
[ "$rc" -eq 0 ] || exit "$rc"

BIN="$WORKSPACE/alpha-ark/engine/target/x86_64-unknown-linux-musl/release/sh_env"
ls -lh "$BIN"
file "$BIN" || true
cp "$BIN" "$OUT"
echo "artifact: $OUT"
echo MUSL_BUILD_OK
