param(
    [string]$Image = "docker.xuanyuan.run/nvidia/cuda:12.1.1-base-ubuntu22.04",
    [string]$CacheRoot = "E:\ark-docker",
    [string]$WorkRoot = (Split-Path -Parent $PSScriptRoot)
)

# Verified 2026-12-17: docker build fails on this machine (corrupt BuildKit store),
# so the Linux toolchain is provisioned inside a plain container instead.
# Caches stay on $CacheRoot; the built Linux binary lands in the workspace.

$ErrorActionPreference = "Stop"

foreach ($d in @("$CacheRoot\pip", "$CacheRoot\cargo", "$CacheRoot\rustup")) {
    New-Item -ItemType Directory -Force -Path $d | Out-Null
}

$args = @(
    "run", "--rm", "--gpus", "all", "--name", "ark-verify",
    "--cpus", "12", "--memory", "48g",
    "-v", "${WorkRoot}:/workspace",
    "-v", "$CacheRoot\pip:/root/.cache/pip",
    "-v", "$CacheRoot\cargo:/usr/local/cargo",
    "-v", "$CacheRoot\rustup:/usr/local/rustup",
    "-w", "/workspace/alpha-ark",
    $Image, "bash", "/workspace/alpha-ark/docker/bootstrap-local.sh"
)

docker @args
if ($LASTEXITCODE -ne 0) { throw "container verification failed with exit code $LASTEXITCODE" }
