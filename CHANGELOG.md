# 更新记录

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；日期均为本地时间。

## 2026-12-23 · `econ-v0.3.1-cond` 与仓库 v0.3.1 升级

### 新增

- 当前主模型 **`econ-v0.3.1-cond`**（旧名 `econ-v0.3.1-train375-net254`）：从官方 `econ-v0.3.1` 续训的 375 轮全条件 PPO 课程（每轮 8 条件 × 100 局，共 300,000 局；3000 个条件各训练一次 100 局），选用 `net_254.pt`。
- Release [`econ-v0.3.1-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.1-cond)：`cur`、`cur.json`、`net_254.pt`、`placement-v0.2.0.genrs`、`MODEL_CARD.md`、`SHA256SUMS.txt`。
- Release [`econ-v0.3.0-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.0-cond)：原 `kl05-final` 权重的兼容发行（`cur`、`cur.json`、`net_007.pt`、`state.pt`、`placement-v0.1.0.genrs`、`SHA256SUMS.txt`）。
- `models/placement-v0.2.0.genrs`（与上游 AlphaArk v0.3.1 发行版逐字节相同的站位生成器）。
- `reports/econ-v0.3.1-cond/`：18,000 局正式验收的 `FINAL-REPORT.md`、`compare.json`、`summary.json`、`summary-baseline.json` 与训练日志。
- `models/econ-v0.3.1-cond/MODEL_CARD.md`、`docs/发布与验证.md`、`CHANGELOG.md`。

### 变更

- 合并上游 AlphaArk **v0.3.1** 到条件分支：引擎、训练代码、数据与默认站位生成器对齐上游 v0.3.1（含 `coop.rs`、`team.rs`、`command.rs` 等）。
- 统一模型命名：`kl05-final` → `econ-v0.3.0-cond`；`econ-v0.3.1-train375-net254` → `econ-v0.3.1-cond`。目录、脚本默认值、`live/`、`client/` 与文档全部同步；旧 tag `kl05-final` 保留兼容。
- `env.sh`、`scripts/run_condition.sh`、`scripts/acceptance.sh`、`live/server.mjs` 与客户端默认模型切换到 `econ-v0.3.1-cond` / `placement-v0.2.0.genrs`。
- `scripts/get_models.sh` 改为下载上游 v0.3.1 基线（`econ-v0.3.1` 及配套 `placement-v0.2.0.*`），校验 SHA-256。
- `scripts/test_condition_compat.py` 以官方 `econ-v0.3.1` 权重验证 17 列网络在零条件列时输出逐位一致。
- 重写 `README.md`、`MODEL.md`、`NOTICE.md`，补充两模型对照、已知回撤披露、仓库结构与许可说明。
- 客户端：新增只读 `arknights-live` 对局记录页，默认模型/示例改为新名称，重新打包 Windows portable 客户端。

### 结果摘要

- `econ-v0.3.1-cond` 对官方 `econ-v0.3.1`：18,000 局逐局配对，R 17.529 → 18.168（ΔR **+0.639**，95% CI +0.545 ~ +0.733），阵亡率 0.0569 → 0.0322。
- 已知回撤：10/60 个 band、3/10 个核心盟约组显著低于基线，种子组 A 为负（−0.577）；详见 `reports/econ-v0.3.1-cond/FINAL-REPORT.md`。
- 发布前验证：引擎在 Linux 容器从源码编译成功；20 局快速开始 `R=20`、`errors=0`；兼容性测试 `COMPAT_OK`；客户端测试 13/13 通过；live API `SERVER_OK`。完整记录见 [docs/发布与验证.md](docs/发布与验证.md)。

## 2026-12-19 · `kl05-final`（现 `econ-v0.3.0-cond`）

- 发布 `kl05-final`：AlphaArk 通用条件模型（60 策略 × 5 loadout × 10 核心盟约组），含自包含仓库、Rust 引擎、游戏数据、权重与验收脚本。
- 在官方 `econ-v0.3.0` 上 PPO 续训 8 轮（每轮 32 条件 × 25 局，共 6,400 局）；18,000 局配对 ΔR **+0.600**（95% CI +0.486 ~ +0.714）。
- 该版本保留为旧 tag `kl05-final` 与 Release `econ-v0.3.0-cond`，配套 `placement-v0.1.0.genrs`。
