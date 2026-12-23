#!/usr/bin/env bash
set -euo pipefail

echo '== nvidia-smi =='
nvidia-smi

echo '== Rust toolchain =='
rustc --version
cargo --version

echo '== CUDA PyTorch =='
python3 - <<'PY'
import torch
print('torch:', torch.__version__)
print('cuda:', torch.version.cuda)
print('cuda_available:', torch.cuda.is_available())
assert torch.cuda.is_available(), 'CUDA is not available inside the container'
print('gpu:', torch.cuda.get_device_name(0))
x = torch.randn(1024, 1024, device='cuda')
y = x @ x
assert y.shape == (1024, 1024)
print('cuda_matmul_ok:', y.shape)
PY

echo '== Build sh_env =='
cd /workspace/alpha-ark/engine
cargo build --release --bin sh_env
test -x target/release/sh_env
ls -lh target/release/sh_env

echo 'LOCAL_DOCKER_VERIFY_OK'
