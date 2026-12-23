# AlphaArk 通用条件模型 · 卫戍协议 AI

[![代码许可](https://img.shields.io/badge/code-GPL--3.0--or--later-blue.svg)](LICENSE)
[![权重许可](https://img.shields.io/badge/weights-CC%20BY--NC%204.0-green.svg)](LICENSE-CC-BY-NC-4.0.txt)
[![当前模型](https://img.shields.io/badge/model-econ--v0.3.1--cond-brightgreen.svg)](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.1-cond)

《明日方舟》季节性玩法「卫戍协议：盟约」的强化学习 AI，是 [AlphaArk](https://github.com/Archettto/alpha-ark) 的分支，引擎、训练代码与游戏数据已升级到上游 **v0.3.1**。

上游模型只会用固定技能打「复奏」一个策略；本仓库提供用**一个网络**适配 60 个策略 × 5 套技能/模组 loadout × 10 个核心盟约组（共 3000 个条件）的通用条件模型：

- **`econ-v0.3.1-cond`**（旧名 `econ-v0.3.1-train375-net254`）：当前主模型，在官方 `econ-v0.3.1` 上训练，配套 main 的 v0.3.1 运行时与 `placement-v0.2.0.genrs`。
- **`econ-v0.3.0-cond`**（旧名 `kl05-final`）：历史模型，在官方 `econ-v0.3.0` 上训练，配套 v0.3.0 时代运行时（旧 tag `kl05-final` 保留）与 `placement-v0.1.0.genrs`。

克隆仓库即可获得运行当前模型所需的全部内容：引擎源码、游戏数据、loadout 及其生成的数据、权重与站位生成器。

> [!IMPORTANT]
> - 本项目是**非官方同人作品**，与上海鹰角网络科技有限公司（Hypergryph）、Yostar 及其关联方**没有任何关系**，未获其授权或认可。
> - 《明日方舟》及「卫戍协议」相关的名称、角色、文本与数据，版权归原权利人所有，**不适用**本仓库的任何开源许可证。
> - 代码采用 GPL-3.0-or-later；模型权重与报告采用 CC BY-NC 4.0（署名、**非商用**）。
> - 权利人如认为本项目侵犯其权益，请通过 Issue 联系，我们会立即删除相关内容。完整条款见 [NOTICE.md](NOTICE.md)。

**目录**：[模型与版本](#模型与版本) · [快速开始](#快速开始) · [条件](#条件) · [评估](#评估) · [模型表现](#模型表现) · [训练](#训练) · [仓库结构](#仓库结构) · [实机与客户端](#实机与客户端) · [与上游的差异](#与上游的差异) · [验证](#验证) · [已知限制](#已知限制) · [Releases 与校验和](#releases-与校验和) · [许可证](#许可证) · [English](#english)

更多文档：[MODEL.md](MODEL.md)（完整模型卡与条件 token 规范）· [NOTICE.md](NOTICE.md)（许可与非官方声明）· [client/README.md](client/README.md)（PC / 手机客户端）· [live/README.md](live/README.md)（实机决策 API）· [CHANGELOG.md](CHANGELOG.md)（更新记录）

## 鸣谢

特别感谢上游开源项目 **[AlphaArk](https://github.com/Archettto/alpha-ark)**。本仓库的引擎、网络结构、训练流程、数据与基线模型都来自它：`econ-v0.3.1-cond` 在它的 `econ-v0.3.1` 上续训，`econ-v0.3.0-cond` 在其 `econ-v0.3.0` 上续训。衷心感谢作者 [Archettto](https://github.com/Archettto) 和参与开发、维护的贡献者（[lucy1405](https://github.com/lucy1405) 等）。

AlphaArk 构建在同人复刻版 **[Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol)** 之上，卫戍协议的规则、数据格式与战斗模拟均来自该项目。感谢 [sganggs](https://github.com/sganggs) 和所有贡献者（ForkKILLET、Flotiarenor、Siornya、Xinglan233、IceCodeNew、zasx77771、kanomahoro1224、isomerpoi 等）。

最早的 JS 经济环境与观测编码来自 **[GarrisonFarm](https://github.com/UnknownGlyph/GarrisonFarm)**（[UnknownGlyph](https://github.com/UnknownGlyph)）。

也欢迎关注和支持这些原项目。

## 模型与版本

| 模型 | 旧名 | 起始基线 | 配套运行时 / 站位生成器 | 仓库内权重 | Release | 状态 |
|---|---|---|---|---|---|---|
| `econ-v0.3.1-cond` | `econ-v0.3.1-train375-net254` | 官方 `econ-v0.3.1` | main（v0.3.1 运行时）/ `placement-v0.2.0.genrs` | `models/econ-v0.3.1-cond/cur`、`net_254.pt` | [`econ-v0.3.1-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.1-cond) | **当前主模型**，默认运行 |
| `econ-v0.3.0-cond` | `kl05-final` | 官方 `econ-v0.3.0` | v0.3.0 时代运行时（旧 tag `kl05-final`）/ `placement-v0.1.0.genrs` | `models/econ-v0.3.0-cond/cur`、`net_007.pt`、`state.pt` | [`econ-v0.3.0-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.0-cond) | 历史 / 兼容，不作默认 |

- **命名**：`kl05-final` → `econ-v0.3.0-cond`，`econ-v0.3.1-train375-net254` → `econ-v0.3.1-cond`。旧 tag `kl05-final` 不删除，仍指向 v0.3.0 时代的完整仓库快照，供精确复现；新 Release 使用新名称。
- **运行时配套**：main 的 `env.sh`、`scripts/run_condition.sh` 与验收脚本默认使用 v0.3.1 游戏数据、`SH_MAP_FEAT=1` 和 `placement-v0.2.0.genrs`，默认模型为 `econ-v0.3.1-cond`。运行 `econ-v0.3.0-cond` 请使用旧 tag `kl05-final` 的仓库与 `placement-v0.1.0.genrs`，不要混用两代运行时。
- **网络结构**：两个模型共用同一套条件 token 规范（17 个 int 列、参数量 1,620,866，`cur.json` 逐字节相同），区别在起始基线、训练数据与运行时。

## 快速开始

需要 Rust（stable，已在 1.100.1 上验证）和 C 编译器（gcc / clang）；按条件评估的脚本还需要 Python 3 与 numpy。只有训练需要 PyTorch。运行引擎与验收不需要 Node.js，也无需另外拉取上游复刻版或下载基线权重。

```bash
git clone https://github.com/jiyideshenke/alpha-ark-cond.git
cd alpha-ark-cond
(cd engine && cargo build --release --bin sh_env)          # 构建 v0.3.1 引擎
scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8
```

最后一行用「复奏 × 莱塔尼亚核心盟约组 × 默认 loadout」打 20 局，默认使用 `models/econ-v0.3.1-cond/cur` 和 `models/placement-v0.2.0.genrs`。实测输出如下（冒烟时把 `out` 指向了临时目录，默认输出到 `runs/conditions/band_bonus_lethaniaShip_default`）：

```json
{"out":"runs/conditions/band_bonus_lethaniaShip_default","mode":"policy","games":20,"errors":0,"N":9926,"K":363052,"D":2350,"R":20,"median":20,"dmg":1821.458,"surv":6.906,"sec":6,"dead":0,"faWin":1,"hidden":1,"hcClear":1,"fa":1,"hc":1,"gen":{"picks":300,"changed":298,"applied":298,"fallback":0,"errors":0},"diy5":0.45,"diy6":0,"diyNone":0.55}
```

其中 `R` = 10 ×（`fa` + `hc`），满分 20；`fa` 为突袭通过率，`hc` 为隐藏核心通过率（每局 6 个隐藏核心分支的平均），`dead` 为突袭前阵亡率，`errors` 必须为 0。脚本需要 Bash；Windows 上建议使用 Git Bash 或 WSL。

## 条件

| 维度 | 取值 | 环境变量 |
|---|---|---|
| 策略 | 单人「规程 20」可用的 60 个策略，id 见 [`scripts/conditions.formal.json`](scripts/conditions.formal.json)（复奏为 `band_bonus`） | `ECON_BAND` |
| 核心盟约组 | 10 个：yan、sargon、victoria、kjerag、egir、siracusa、kazimierz、ursus、iberia、lethania | `SH_CORE_GROUP` |
| 技能 loadout | `default`、`all_s1` / `all_s2` / `all_s3`（全体干员使用第 1 / 2 / 3 个技能）、`rotate`（按干员顺序轮换）；模组不变 | `SH_LOADOUT`、`SH_TABLES`、`SH_SIMDATA`、`SH_LOADOUT_ID` |

loadout 编号 `SH_LOADOUT_ID` 为：`default` 0、`all_s1` 1、`all_s2` 2、`all_s3` 3、`rotate` 4。

模型通过输入中新增的 5 个条件列获知当前策略、核心盟约组与 loadout，见 [MODEL.md](MODEL.md)。技能由外部 loadout 指定，模型不在局内选技能。全部 61 个策略（含单人「规程 20」不可用的 `band_protect`）的类型与效果键见 [`docs/策略支持矩阵.csv`](docs/策略支持矩阵.csv)；[`data/strategy_ids.json`](data/strategy_ids.json) 为这 61 个策略固定编号（1–61），正式条件规格使用其中 60 个。

换一个条件只需换参数：`scripts/run_condition.sh band_bond victoriaShip all_s2 20 9200000 8`。完整参数见 `scripts/run_condition.sh`。

## 评估

正式验收协议：每个条件 2 局，在 A / B / C 三组固定种子（9,200,000、10,200,000、11,200,000）上各打一遍，贪心决策；全部 3000 个条件共 **18,000 局**。

```bash
scripts/acceptance.sh models/econ-v0.3.1-cond/cur econ-v0.3.1-cond scripts/conditions.formal.json 8   # 末尾的 8 是线程数
```

结果写入 `runs/formal_conditions/econ-v0.3.1-cond/`：`A/`、`B/`、`C/` 为逐局数据，`summary.json` 包含总体、按策略 / 核心盟约 / loadout / 条件的分组汇总与最差组。

机器较多时可用 `SHARD=i/n` 只跑第 `i` 片（`i` 从 0 到 `n − 1`），跑完后合并并汇总：

```bash
for i in 0 1 2 3; do SHARD=$i/4 scripts/acceptance.sh models/econ-v0.3.1-cond/cur econ-v0.3.1-cond scripts/conditions.formal.json 8; done
for run in A B C; do python scripts/merge_shards.py --out runs/formal_conditions/econ-v0.3.1-cond/$run runs/formal_conditions/econ-v0.3.1-cond/$run/shard_{0,1,2,3}; done
python scripts/summarize_conditions.py runs/formal_conditions/econ-v0.3.1-cond/{A,B,C} --spec scripts/conditions.formal.json --tokens --out runs/formal_conditions/econ-v0.3.1-cond/summary.json
```

与官方基线逐局配对（脚本会从 AlphaArk v0.3.1 发行版下载基线并校验 SHA-256）：

```bash
scripts/get_models.sh                                                      # 官方 econ-v0.3.1 → models/
scripts/acceptance.sh models/econ-v0.3.1 v031-baseline scripts/conditions.formal.json 8
python scripts/compare_condition_runs.py runs/formal_conditions/v031-baseline runs/formal_conditions/econ-v0.3.1-cond \
    --out runs/formal_conditions/compare.json
```

## 模型表现

两次正式验收均为 3000 条件 × 2 局 × 3 组种子 = **18,000 局**、贪心决策、0 错误，与各自基线逐局配对。R = 10 ×（突袭份额 + 隐藏核心份额），满分 20。

| 模型 | 基线 | 基线 R | 模型 R | 配对 ΔR（95% CI） | 突袭前阵亡 | 已知回撤 |
|---|---|---|---|---|---|---|
| `econ-v0.3.1-cond` | `econ-v0.3.1` | 17.529 | 18.168 | **+0.639** [+0.545, +0.733] | 0.0569 → 0.0322 | 10/60 个 band、3/10 个核心显著低于基线；种子组 A 为 −0.577 |
| `econ-v0.3.0-cond` | `econ-v0.3.0` | 16.087 | 16.687 | **+0.600** [+0.486, +0.714] | 0.131 → 0.114 | 提升不均匀；种子组 B 为 −0.83 |

### `econ-v0.3.1-cond`（当前主模型）

- 逐局胜 / 负 / 平：3220 / 2490 / 12290；`fa` 0.9237 → 0.9557，`hc` 0.8292 → 0.8611，阵亡率约减半。
- 按种子组 ΔR：A **−0.577**、B +0.620、C +1.874；总体增益主要来自 B、C 两组，**A 组为负**。
- 按 loadout（各 3600 局）全部显著为正：`rotate` +0.425、`all_s3` +0.577、`all_s2` +0.601、`default` +0.758、`all_s1` +0.835。
- **10/60 个 band 显著低于基线**：`band_cannot` −1.863、`band_high` −1.670、`band_prepfin` −1.072、`band_siracusa` −1.054、`band_equipment` −1.008、`band_copy` −0.963、`band_smith` −0.950、`band_sarkazb` −0.784、`band_kjerag` −0.675、`band_upgrade` −0.656；另有 32 个 band 显著高于基线，18 个 ΔR 为负。
- **3/10 个核心显著低于基线**：`yanShip` −0.588、`siracusaShip` −0.587、`ursusShip` −0.345；`kazimierzShip` +1.87、`kjeragShip` +1.87、`iberiaShip` +1.84 等显著提升。
- 3000 个条件中 1626 个为正、1076 个为负、298 个持平；单条件只有 6 局，排名噪声较大。候选 `net_239` 的 ΔR 仅 +0.011（CI 跨 0），已淘汰。
- 完整数据：[`models/econ-v0.3.1-cond/MODEL_CARD.md`](models/econ-v0.3.1-cond/MODEL_CARD.md)、[`reports/econ-v0.3.1-cond/FINAL-REPORT.md`](reports/econ-v0.3.1-cond/FINAL-REPORT.md) 及同目录下的 `compare.json`、`summary.json`、`summary-baseline.json`、`training/`。

> **如实说明**：整体显著优于 `econ-v0.3.1`，但均值掩盖了上述最差条件组的回撤。按「不以均值掩盖最差条件组」的严格要求，该模型仍有已知弱点；本次发布选择接受并披露这些弱点。

### `econ-v0.3.0-cond`（历史 / 兼容）

- 逐局胜 / 负 / 平：3350 / 2560 / 12090；`fa` 0.854 → 0.874，`hc` 0.755 → 0.795，阵亡率 0.131 → 0.114。
- 按种子组：A +1.05、B −0.83、C +1.58；按 loadout：`all_s3` +0.89、`rotate` +0.60、`default` +0.58、`all_s2` +0.54、`all_s1` +0.39。
- 按核心盟约：victoria +1.91、egir +1.58、kjerag +1.43、iberia +1.31、kazimierz +0.99；其余 5 个在 −0.29 到 −0.20 之间。
- 提升最大：bond +4.68、jesica +4.59、pudd +4.51、treasure +4.16、sarkazb +3.80；回退最大：ursus −4.15、yan −2.98、prepfin −2.94、clementia −2.93、random −2.76。
- 复奏配默认 loadout 时与 `econ-v0.3.0` 同为满分 20.0，其余 4 套 loadout 平均 −0.83。完整数据见 [`reports/econ-v0.3.0-cond/`](reports/econ-v0.3.0-cond/)。

## 训练

### `econ-v0.3.1-cond`（全条件课程）

- 初始化官方 `econ-v0.3.1`，PPO 续训 **375 轮**（iter 0–374），每轮 8 个条件 × 100 局 = 800 局，共 **300,000 局**。
- 条件规格为 [`scripts/conditions.all.json`](scripts/conditions.all.json)。375 轮 × 8 个条件槽 = 3000，训练日志 `cond_log.jsonl` 显示 3000 个条件各被抽到一次（每个条件训练 100 局）；全程 0 错误。
- 超参：KL-to-init 系数 0.5、lr 3e-5、3 个 epoch、minibatch 128、BF16、`ECON_DIY=1`。在 RTX 4070 Laptop 8 GiB 的 Linux 容器中训练；每 15 轮评估一次并保存 `net_<迭代>.pt`（`ECON_EVAL_EVERY=15`），`ECON_SAVE_EVERY=1` 每轮保存 `state.pt`；最终经候选筛选与 18,000 局正式验收选定 `net_254`。

```bash
scripts/get_models.sh                                      # 起始权重 econ-v0.3.1
source scripts/train_env.sh
export ECON_CONDITIONS=scripts/conditions.all.json          # 每轮 8 个条件 × 100 局
export ECON_KLC=0.5 ECON_LR=3e-5 ECON_EPOCHS=3 ECON_MB=128 ECON_BF16=1 ECON_ENT=0.001
export ECON_EVAL_GAMES=20 ECON_EVAL_EVERY=15 ECON_ROLL_RM=1 ECON_GPU_ROLL=0 ECON_REF_CACHE=0
export ECON_BUCKET=0 ECON_OVERLAP=0 ECON_SAVE_EVERY=1
unset ECON_ROLL_TMP
python training/econ/full/attn/ppo_attn.py models/econ-v0.3.1.pt runs/full375 375 800 <jobs>
```

参数依次为初始权重、输出目录、轮数、每轮局数、线程数。每轮结束会导出当前网络到输出目录的 `cur` / `cur.json`；单独导出某一轮：`python training/econ/full/attn/export.py runs/full375/net_254.pt runs/full375/exported`。训练日志与每轮条件见 [`reports/econ-v0.3.1-cond/training/`](reports/econ-v0.3.1-cond/training/)。

### `econ-v0.3.0-cond`（历史配方）

初始化 `econ-v0.3.0`，PPO 续训 8 轮，每轮 32 个条件 × 25 局（共 6,400 局），KL-to-init 系数 0.5，条件规格为 `scripts/conditions.kl32x25.json`：

```bash
source scripts/train_env.sh
export ECON_KLC=0.5 ECON_CONDITIONS=scripts/conditions.kl32x25.json
export ECON_EVAL_GAMES=100 ECON_EVAL_EVERY=4 ECON_ROLL_RM=1
python training/econ/full/attn/ppo_attn.py models/econ-v0.3.0.pt runs/kl05 8 800 <jobs>
```

在该权重上继续训练会退化（18,000 局验收 ΔR −0.325），原因与对照见 `reports/econ-v0.3.0-cond/FINAL-REPORT.md`。

## 仓库结构

| 目录 / 文件 | 内容 |
|---|---|
| `engine/` | Rust 引擎 `sh_env`（v0.3.1）：对局规则、战斗模拟、站位生成器与网络 CPU 推理，内置 60 个策略，并包含上游 v0.3.1 的联合模拟 / 队伍 / 指令相关模块 |
| `training/` | 训练与评估代码：`econ/full/attn/` 为注意力经济模型、多条件采集（`multi_condition.py`）与 PPO；其余与上游 v0.3.1 相同 |
| `data/` | `stronghold-protocol/`：引擎读取的 V3_1_1 游戏数据（16 个 JSON）；`loadouts/`：4 套技能 loadout 及其生成的 tables / simdata；`strategy_ids.json`：策略编号表；其余为运行数据、自选池与复刻版补丁 |
| `models/` | `econ-v0.3.1-cond/`（当前权重）、`econ-v0.3.0-cond/`（历史权重）、`placement-v0.2.0.genrs`（v0.3.1 运行必需）、`placement-v0.1.0.genrs`（v0.3.0 时代配套） |
| `scripts/` | 运行、评估、训练脚本，条件规格，策略编号检查与 loadout 工具（`scripts/loadouts/`） |
| `reports/econ-v0.3.1-cond/` | 当前模型 18,000 局验收与训练数据 |
| `reports/econ-v0.3.0-cond/` | 历史模型 18,000 局验收与训练数据 |
| `docs/` | 设计笔记、上游更新应对方案、策略效果键一览、上游 AlphaArk README、发布与验证记录 |
| `live/` | 实机决策 API：观察局面 JSON → 候选 / 分词 / 前向（参考实现）→ 动作，默认加载 `models/econ-v0.3.1-cond/cur` |
| `live-exec/` | 实机执行端桥接：把决策 API 接到 MaaFramework 类外部执行器的接力通道；不包含外部执行器代码 |
| `client/` | PC 客户端与手机 Companion：模型发现 / 导入 / 切换 / 校验 / 删除、dry-run / arm、HTTPS 配对、日志、只读对局记录 |
| `docker/` | 本地 Docker 构建与运行辅助脚本（Rust + CUDA 镜像） |
| `env.sh` | 对局设置（v0.3.1 数据路径、规则开关、默认 `NET` 与站位生成器） |
| `MODEL.md` / `NOTICE.md` / `CHANGELOG.md` | 完整模型卡 / 许可与非官方声明 / 更新记录 |

Git 跟踪的文件约 150 MB（数据约 61 MB、两套权重约 61 MB、报告约 6.5 MB）；训练与验收产物（`runs/`、`engine/target/`、`third_party/`、`client/node_modules/` 等）不会提交。

### 常用脚本与文件

| 脚本 / 文件 | 用途 |
|---|---|
| `scripts/run_condition.sh` | 打一个条件并打印汇总（默认 `models/econ-v0.3.1-cond/cur`） |
| `scripts/acceptance.sh` | 按规格做正式验收（支持分片），输出 `summary.json` |
| `scripts/get_models.sh` | 下载上游 v0.3.1 基线 `econ-v0.3.1`（`--all` 另下载 `placement-v0.2.0.pt` 打分器），校验 SHA-256 |
| `scripts/compare_condition_runs.py` | 两次验收逐局配对，输出 `compare.json` |
| `scripts/merge_shards.py`、`merge_condition_shard.py` | 合并分片结果 |
| `scripts/generate_conditions.py`、`scripts/strategy_ids.py` | 生成条件规格 / 校验策略编号（`--check`） |
| `scripts/conditions.formal.json` | 正式验收规格（60 bands × 5 loadouts × 10 cores = 3000 条件） |
| `scripts/conditions.all.json` | 每轮 8 个条件 × 100 局（`econ-v0.3.1-cond` 训练课程） |
| `scripts/conditions.kl32x25.json` | 历史 `econ-v0.3.0-cond` 训练规格（每轮 32 个条件 × 25 局） |
| `scripts/loadouts/` | 生成与校验技能 loadout：`generate_loadouts.py`（重新生成需先运行 `scripts/fetch_upstream.sh` 并安装 Node.js 22+）、`validate_strategy_data.py`、`scan_missing_skills.py` |
| `scripts/test_condition_compat.py` | 验证 17 列网络在条件列与条件嵌入为 0 时与官方 `econ-v0.3.1` 输出完全一致 |
| `scripts/token_check_stream.py` | 校验采集到的条件 token 与请求条件一致 |
| `SHA256SUMS` | 当前 `econ-v0.3.1-cond` Release 资产校验和；历史资产见 `models/econ-v0.3.0-cond/SHA256SUMS` |

## 实机与客户端

- **`live/`（实机决策 API）**：把识别出的局面（手牌、商店、场上、盟约层数、卡池等，JSON，可给中文名）注入一局参考对局，用训练时的参考实现完成候选枚举、分词与前向，返回动作。公式零移植；默认权重 `models/econ-v0.3.1-cond/cur`，需要 Node.js ≥ 22、`Stronghold-Protocol` 检出（`SP_REPO`，可用 `scripts/fetch_upstream.sh` 拉取）以及配套数据。详见 [`live/README.md`](live/README.md)。
- **`live-exec/`（执行端桥接）**：通过 MaaFramework 类执行器（如 bombomdragon/arknights-stronghold-hub，自备）的接力指挥通道接入电脑模拟器或手机；截图识别与点击由外部执行器完成，本仓库只做决策。详见 [`live-exec/README.md`](live-exec/README.md)。
- **`client/`（PC 与手机客户端）**：启动后自动管理模型 API，可发现 / 导入 / 校验 / 切换 / 删除兼容模型版本；默认 dry-run，真实执行需在 PC 端显式 arm；手机通过 HTTPS 局域网 Gateway 配对，只能查看状态 / 日志并暂停或停止，不能启动 / arm / 管理模型 / 改设置。另可只读查看 `arknights-live` 的旁路对局记录（`records/*.jsonl`，默认 `%APPDATA%\arknights-live\records`，可用 `AK_RECORDS_DIR` / `AK_DATA_DIR` 或设置覆盖），不读取也不执行其中的操作。详见 [`client/README.md`](client/README.md)。

**安全提示**：实机自动化违反游戏用户协议，有封号风险，风险自担；外部执行器 hub 无许可证，仅限本地个人使用，请勿再分发。

## 与上游的差异

- **已升级到上游 v0.3.1**：引擎、训练代码、游戏数据与默认站位生成器对齐 AlphaArk `v0.3.1`（引擎加入 `coop.rs`、`team.rs`、`command.rs` 等；默认站位生成器为 `placement-v0.2.0.genrs`；`SH_MAP_FEAT=1` 等规则开关；联合模拟 `ECON_MODE=mode_multi_abyss`）。
- **条件层（本分支既有改动）**：60 个策略的 Rust 规则移植（`engine/src/band.rs`、`band_c1.rs` 等）与 `Act::Command` 指令动作；模型输入 int 列从 12 个增至 17 个，新增 6 个嵌入段，参数量 1,088,898 → 1,620,866；旧权重加载时补零行，零条件列时输出与旧架构完全一致。
- **训练**：`training/econ/full/attn/multi_condition.py` 每个条件一个进程采集（`ECON_BAND`、`SH_CORE_GROUP`、`SH_LOADOUT` 等）再合并为 rollout；`ppo_attn.py` 的 `ECON_CONDITIONS` 模式按规格抽样条件，并将各条件的平均 R 写入 `cond_log.jsonl`。
- **数据**：`data/loadouts/` 与 `data/stronghold-protocol/`（V3_1_1 的 16 个 JSON；上游仓库不附带，需拉取复刻版再打补丁）；`data/strategy_ids.json` 与 `scripts/strategy_ids.py` 固定 61 个策略的编号。
- **模型与命名**：`econ-v0.3.1-cond`（旧名 `econ-v0.3.1-train375-net254`）与 `econ-v0.3.0-cond`（旧名 `kl05-final`）已统一重命名；旧 tag `kl05-final` 保留兼容。上游的 `formal_test.sh` 与上游旧成绩未改动，上游说明见 [`docs/alpha-ark-readme.md`](docs/alpha-ark-readme.md)。
- **本分支新增**：`live/`、`live-exec/`、`client/`、`docker/` 辅助脚本、条件验收工具与两套模型权重及报告。

## 验证

- **正式验收（`econ-v0.3.1-cond`）**：在 Linux Docker 容器中用 v0.3.1 引擎完成 3000 条件 × 2 局 × A/B/C 三组种子（18,000 局 / 候选），基线与候选均 0 错误；结果保存在 `reports/econ-v0.3.1-cond/`。
- **历史验收（`econ-v0.3.0-cond`）**：18,000 局正式验收数据在 `reports/econ-v0.3.0-cond/`；2026-12-19 在 Linux x86_64 容器按使用者步骤重放 480 局子集（逐条件一致），并重新生成 `all_s1` loadout / tables / simdata（逐字节相同）。
- **本次发布校验（2026-12-23）**：
  - 合并后的 `engine/` 在 Linux Docker（`rust:1.100.1-slim-bookworm`）中 `cargo build --release --bin sh_env` 成功（3 分 33 秒，仅编译告警）；用该二进制、v0.3.1 数据、`models/econ-v0.3.1-cond/cur` 与 `models/placement-v0.2.0.genrs` 实跑快速开始 20 局：`errors=0`、`R=20/20`、`dead=0`、站位生成器 `errors=0`。
  - `scripts/test_condition_compat.py` 在 `ark-torch-gpu:local` 容器中用官方 `econ-v0.3.1` 权重通过：`COMPAT_OK`。
  - `client/`：`node --test` 13/13 通过（含默认模型发现与激活、导入 v0.3.1 工作区权重、只读对局记录与权限门控）；`npm run build` 成功；Electron Windows portable 重新打包成功。
  - `live/server.mjs` 以默认 `models/econ-v0.3.1-cond/cur` 启动成功，`GET /health` 返回 `{"ok":true}`，`live/test_server.mjs` 复测通过（`SERVER_OK`）。
  - 全部 Shell 脚本通过 `bash -n` 语法检查；详细记录见 [`docs/发布与验证.md`](docs/发布与验证.md)。
- **尚未验证**：Windows 上的 Rust 编译、`scripts/fetch_upstream.sh` 的联网克隆、Python 依赖环境下的完整 `acceptance.sh` 重跑，以及完整 18,000 局从零重放（本次只重放 20 局快速开始）。

## 已知限制

- **`econ-v0.3.1-cond` 提升不均匀且最差组回退**：10/60 个 band、3/10 个核心盟约组显著低于基线，种子组 A 为负（−0.577）；「任何条件组不得显著退化」的验收线未达到。
- **每个条件训练量有限**：v0.3.1 课程中每个条件训练 100 局（各一次）；验收中每个条件仅 6 局，单条件排名不可靠。
- **`econ-v0.3.0-cond` 仅覆盖 256 个训练条件**（8 轮 × 32 个条件）；验收覆盖全部 3000 个条件不代表训练覆盖，继续训练会退化，原模型主场（复奏 + 默认 loadout）未超过它。
- **两代模型不要混用运行时**：`econ-v0.3.0-cond` 配套 `placement-v0.1.0.genrs` 与 v0.3.0 时代代码（旧 tag `kl05-final`）；main 的 v0.3.1 运行时针对 `econ-v0.3.1-cond` 验收。
- **引擎移植仍有缺口**：部分机制（例如维多利亚 6 人时的装备分享 `items.lendItemEffects`）未移植；60 个策略的 Rust 实现做过启动与确定性检查，但未与 JS 参考环境做同种子全量对照。
- **实机风险**：实机自动化违反游戏用户协议，有封号风险；仅在授权的个人小号上自担风险使用。

## Releases 与校验和

| Release / tag | 模型 | 资产 | 说明 |
|---|---|---|---|
| [`econ-v0.3.1-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.1-cond) | `econ-v0.3.1-cond` | `cur`、`cur.json`、`net_254.pt`、`placement-v0.2.0.genrs`、`MODEL_CARD.md`、`SHA256SUMS.txt` | 配套 main 的 v0.3.1 运行时，当前推荐 |
| [`econ-v0.3.0-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.0-cond) | `econ-v0.3.0-cond` | `cur`、`cur.json`、`net_007.pt`、`state.pt`、`placement-v0.1.0.genrs`、`SHA256SUMS.txt` | 旧名 `kl05-final` 的兼容发行；旧 tag `kl05-final` 仍保留 |

Release 资产与仓库 `models/` 中的同名文件逐字节相同；校验和见根目录 [`SHA256SUMS`](SHA256SUMS)（当前 Release）与 `models/*/SHA256SUMS`。下载资产后可在同一目录执行 `sha256sum -c SHA256SUMS.txt`。

## 更新记录

完整记录见 [`CHANGELOG.md`](CHANGELOG.md)。最近一次更新（2026-12-23）：

- 合并上游 AlphaArk v0.3.1 运行时（引擎、训练代码、数据与 `placement-v0.2.0.genrs`）。
- 新增并发布 `econ-v0.3.1-cond`（375 轮全条件 PPO，`net_254`，18,000 局配对 ΔR +0.639）。
- 统一模型命名为 `econ-v0.3.1-cond` / `econ-v0.3.0-cond`，新建同名 Release 与 tag，旧 tag `kl05-final` 保留兼容。
- 新增 `reports/econ-v0.3.1-cond/`、模型卡与发布验证记录，重写仓库说明与许可文档。
- 客户端 / live 默认模型切换到 `econ-v0.3.1-cond`，客户端新增只读对局记录页并重新打包 Windows portable。

## 许可证

- **代码**：GPL-3.0-or-later（见 [LICENSE](LICENSE)）。引擎移植自 GPL-3.0-or-later 的 Stronghold-Protocol，属于其衍生作品。
- **模型权重与报告**：CC BY-NC 4.0（见 [LICENSE-CC-BY-NC-4.0.txt](LICENSE-CC-BY-NC-4.0.txt)）。`econ-v0.3.1-cond` 派生自 CC BY-NC 4.0 的 `econ-v0.3.1`，`econ-v0.3.0-cond` 派生自 CC BY-NC 4.0 的 `econ-v0.3.0`，均不能改用允许商用的许可。
- **游戏数据**：版权归原权利人，不适用以上任何许可证。

详见 [NOTICE.md](NOTICE.md)。

## English

Reinforcement-learning AI for *Stronghold Protocol: Alliance*, a seasonal auto-battler / tower-defence mode of Arknights, and a fork of [AlphaArk](https://github.com/Archettto/alpha-ark) upgraded to upstream **v0.3.1**. Upstream's model plays only the 复奏 strategy with fixed skills; this repository ships **one network for 60 strategies × 5 skill / module loadouts × 10 core groups (3,000 conditions)** in two renamed checkpoints:

- **`econ-v0.3.1-cond`** (current; formerly `econ-v0.3.1-train375-net254`): trained from official `econ-v0.3.1`, paired with the v0.3.1 runtime and `placement-v0.2.0.genrs`. Across 18,000 paired formal games: R 17.529 → 18.168 (**+0.639**, 95% CI +0.545 to +0.733), death rate 0.0569 → 0.0322. Disclosed weaknesses: 10/60 strategy bands and 3/10 core groups regress significantly, and seed group A is negative (−0.577).
- **`econ-v0.3.0-cond`** (legacy; formerly `kl05-final`): trained from official `econ-v0.3.0`, paired with the v0.3.0-era runtime (old tag `kl05-final` kept for compatibility) and `placement-v0.1.0.genrs`. Across 18,000 paired games against `econ-v0.3.0`: R 16.087 → 16.687 (**+0.600**, 95% CI +0.486 to +0.714).

- **Quick start**: `git clone`, `cd`, `(cd engine && cargo build --release --bin sh_env)`, then `scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8` (Rust stable + C compiler; Python 3 + numpy for evaluation; PyTorch only for training; no Node.js for the engine).
- **Evaluation**: `scripts/acceptance.sh models/econ-v0.3.1-cond/cur econ-v0.3.1-cond scripts/conditions.formal.json <threads>`; `scripts/get_models.sh` fetches official `econ-v0.3.1` for paired comparison via `scripts/compare_condition_runs.py`.
- **Live / client**: `live/` serves the model API, `live-exec/` bridges an external MaaFramework-style relay hub, and `client/` is the PC host + mobile companion with model discovery / import / removal, dry-run / arm safety and read-only `arknights-live` match records.
- **Licences**: code GPL-3.0-or-later; model weights and reports CC BY-NC 4.0; game data belongs to its rights holders and is covered by neither. **Unofficial fan work, not affiliated with or endorsed by Hypergryph or Yostar; non-commercial use only.**
- Model cards and condition-token specification: [MODEL.md](MODEL.md). Upstream AlphaArk README: [`docs/alpha-ark-readme.md`](docs/alpha-ark-readme.md).
