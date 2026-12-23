#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

echo "== apt (aliyun mirror) =="
sed -i -e 's|http://archive.ubuntu.com|http://mirrors.aliyun.com|g' \
       -e 's|http://security.ubuntu.com|http://mirrors.aliyun.com|g' /etc/apt/sources.list
apt-get update -qq
apt-get install -y --no-install-recommends \
    build-essential ca-certificates curl git pkg-config libssl-dev \
    python3 python3-pip python3-dev
rm -rf /var/lib/apt/lists/*

echo "== CUDA PyTorch =="
python3 -m pip install --progress-bar off --cache-dir /root/.cache/pip \
    --index-url https://download.pytorch.org/whl/cu121 \
    --extra-index-url https://pypi.org/simple \
    torch==2.1.0+cu121 numpy==1.26.4

echo "== Rust 1.100.1 =="
export RUSTUP_HOME=/usr/local/rustup
export CARGO_HOME=/usr/local/cargo
export PATH=/usr/local/cargo/bin:$PATH
export RUSTUP_DIST_SERVER=https://rsproxy.cn
export RUSTUP_UPDATE_ROOT=https://rsproxy.cn/rustup
if [ ! -x /usr/local/cargo/bin/cargo ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
    | sh -s -- -y --profile minimal --default-toolchain 1.100.1
fi
mkdir -p /usr/local/cargo
cat > /usr/local/cargo/config.toml <<'EOF'
[source.crates-io]
replace-with = "rsproxy-sparse"

[source.rsproxy-sparse]
registry = "sparse+https://rsproxy.cn/index/"
EOF
rustc --version
cargo --version

echo "== verify =="
bash /workspace/alpha-ark/docker/verify-local.sh
