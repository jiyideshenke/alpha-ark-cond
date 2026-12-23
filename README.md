# AlphaArk 通用条件模型 · 卫戍协议 AI（v0.3.1 运行时）

《明日方舟》季节性玩法「卫戍协议：盟约」的强化学习 AI，是 [AlphaArk](https://github.com/Archettto/alpha-ark) 的分支，引擎、训练代码与游戏数据已升级到上游 **v0.3.1**。
上游的模型只会打「复奏」一个策略，技能是写死的；本仓库提供用**一个网络**适配 60 个策略 × 5 套技能/模组 loadout × 10 个核心盟约组（共 3000 个条件）的通用条件模型：

- **`econ-v0.3.1-cond`**（当前主模型，旧名 `econ-v0.3.1-train375-net254`）：在官方 `econ-v0.3.1` 上训练，配套本仓库 main 的 v0.3.1 运行时与 `placement-v0.2.0.genrs`。
- **`econ-v0.3.0-cond`**（历史模型，旧名 `kl05-final`）：在官方 `econ-v0.3.0` 上训练，配套 v0.3.0 时代的运行时（旧 tag `kl05-final` 保留）与 `placement-v0.1.0.genrs`。

克隆这个仓库就有了运行当前模型需要的全部东西：引擎源码、游戏数据、loadout 及其生成的数据、两套权重和站位生成器。

> [!IMPORTANT]
> - 本项目是**非官方同人作品**，与上海鹰角网络科技有限公司（Hypergryph）、Yostar 及其关联方**没有任何关系**，未获其授权或认可。
> - 《明日方舟》及「卫戍协议」相关的名称、角色、文本与数据，版权归原权利人所有，**不适用**本仓库的任何开源许可证。
> - 代码 GPL-3.0-or-later；模型权重和报告 CC BY-NC 4.0（署名、**非商用**）。
> - 权利人如认为本项目侵犯其权益，请通过 Issue 联系，我们会立即删除相关内容。完整条款见 [NOTICE.md](NOTICE.md)。

## 鸣谢

特别感谢上游开源项目 **[AlphaArk](https://github.com/Archettto/alpha-ark)**！本仓库的引擎、网络结构、训练流程、数据与基线模型都来自它：`econ-v0.3.1-cond` 是在它的 `econ-v0.3.1` 上续训得到的，`econ-v0.3.0-cond` 由其 `econ-v0.3.0` 续训得到。衷心感谢作者 [Archettto](https://github.com/Archettto) 和参与开发、维护的贡献者（[lucy1405](https://github.com/lucy1405) 等）。

AlphaArk 构建在同人复刻版 **[Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol)** 之上：卫戍协议的规则、数据格式和战斗模拟都来自这个项目。感谢 [sganggs](https://github.com/sganggs) 和所有贡献者（ForkKILLET、Flotiarenor、Siornya、Xinglan233、IceCodeNew、zasx77771、kanomahoro1224、isomerpoi 等）。

最早的 JS 经济环境和观测编码来自 **[GarrisonFarm](https://github.com/UnknownGlyph/GarrisonFarm)**（[UnknownGlyph](https://github.com/UnknownGlyph)）。

感兴趣的朋友也欢迎关注和支持这些原项目！

## 模型版本与命名

| 模型名 | 旧名 | 起始基线 | 配套运行时 / 站位生成器 | 仓库内权重 | Releases | 状态 |
|---|---|---|---|---|---|---|
| `econ-v0.3.1-cond` | `econ-v0.3.1-train375-net254` | 官方 `econ-v0.3.1` | main（v0.3.1 运行时）/ `placement-v0.2.0.genrs` | `models/econ-v0.3.1-cond/cur`、`net_254.pt` | 新 tag `econ-v0.3.1-cond` | **当前主模型**，默认运行 |
| `econ-v0.3.0-cond` | `kl05-final` | 官方 `econ-v0.3.0` | v0.3.0 时代运行时（旧 tag `kl05-final`）/ `placement-v0.1.0.genrs` | `models/econ-v0.3.0-cond/cur`、`net_007.pt`、`state.pt` | 新 tag `econ-v0.3.0-cond`；旧 tag `kl05-final` 保留 | 历史 / 兼容，不作默认 |

- 两个模型共用同一套网络结构与条件 token 规范（17 个 int 列、参数量 1,620,866），区别在起始基线、训练数据与配套运行时。
- **重命名说明**：`kl05-final` → `econ-v0.3.0-cond`；`econ-v0.3.1-train375-net254` → `econ-v0.3.1-cond`。旧 tag `kl05-final` 不删除，仍指向 v0.3.0 时代的完整仓库快照，供精确复现；新 Release 使用新名称。
- **不要混用运行时**：main 的 `env.sh`、`scripts/run_condition.sh` 与验收脚本默认使用 v0.3.1 游戏数据、`SH_MAP_FEAT=1` 和 `placement-v0.2.0.genrs`，默认模型为 `econ-v0.3.1-cond`。运行 `econ-v0.3.0-cond` 请使用旧 tag `kl05-final` 的仓库与 `placement-v0.1.0.genrs`。
- 细节见 [MODEL.md](MODEL.md)、[`models/econ-v0.3.1-cond/MODEL_CARD.md`](models/econ-v0.3.1-cond/MODEL_CARD.md)、[`reports/`](reports/)。

## 快速开始

需要 Rust（stable，在 1.100.1 上测过）和 C 编译器（gcc / clang）；按条件评估的脚本还需要 Python 3 和 numpy。只有训练才需要 PyTorch。运行引擎与验收不需要 Node.js，不用另外拉取上游复刻版，也不用下载基线权重。

```bash
git clone https://github.com/jiyideshenke/alpha-ark-cond.git
cd alpha-ark-cond
(cd engine && cargo build --release --bin sh_env)          # v0.3.1 引擎
scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8
```

最后一行用「复奏 × 莱塔尼亚核心盟约组 × 默认 loadout」打 20 局，打印引擎的汇总（默认权重 `models/econ-v0.3.1-cond/cur`，站位生成器 `models/placement-v0.2.0.genrs`）。输出形如：

```json
{"out":"runs/conditions/band_bonus_lethaniaShip_default","mode":"policy","games":20,"errors":0,"N":9926,"K":363052,"D":2350,"R":20,"median":20,"dmg":1821.458,"surv":6.906,"sec":6,"dead":0,"faWin":1,"hidden":1,"hcClear":1,"fa":1,"hc":1,"gen":{"picks":300,"changed":298,"applied":298,"fallback":0,"errors":0},"diy5":0.45,"diy6":0,"diyNone":0.55}
```

上面是本次发布前用合并后的源码重新编译的 `sh_env` 实跑输出（冒烟时把 `out` 指向临时目录，默认输出到 `runs/conditions/band_bonus_lethaniaShip_default`）。`R` = 10 ×（`fa` + `hc`），满分 20；`fa` 是突袭通过率，`hc` 是隐藏核心通过率（每局 6 个隐藏核心分支的平均），`dead` 是突袭前阵亡率，`errors` 必须是 0。脚本需要 Bash；Windows 上用 Git Bash 或 WSL。

## 条件

| 维度 | 取值 | 环境变量 |
|---|---|---|
| 策略 | 单人「规程 20」可用的 60 个策略，id 见 [`scripts/conditions.formal.json`](scripts/conditions.formal.json)（复奏是 `band_bonus`） | `ECON_BAND` |
| 核心盟约组 | 10 个：yan、sargon、victoria、kjerag、egir、siracusa、kazimierz、ursus、iberia、lethania | `SH_CORE_GROUP` |
| 技能 loadout | `default`（AlphaArk 原来的固定配装）、`all_s1` / `all_s2` / `all_s3`（全体干员用第 1 / 2 / 3 个技能）、`rotate`（按干员顺序轮换）；模组不变 | `SH_LOADOUT`、`SH_TABLES`、`SH_SIMDATA`、`SH_LOADOUT_ID` |

模型从输入里新增的 5 个条件列得知当前是哪个策略、哪个核心盟约组、哪套 loadout，见 [MODEL.md](MODEL.md)。技能由 loadout 决定，模型不在局内选技能。61 个策略的类型和效果键一览见 [`docs/策略支持矩阵.csv`](docs/策略支持矩阵.csv)。

换一个条件只要换参数：`scripts/run_condition.sh band_bond victoriaShip all_s2 20 9200000 8`。完整参数说明见 `scripts/run_condition.sh`。

## 评估

正式验收：每个条件 2 局，在 A / B / C 三组固定种子（9,200,000、10,200,000、11,200,000）上各打一遍，贪心决策。全部 3000 个条件是 18,000 局。

```bash
scripts/acceptance.sh models/econ-v0.3.1-cond/cur econ-v0.3.1-cond scripts/conditions.formal.json 8      # 末尾的 8 是线程数
```

结果在 `runs/formal_conditions/econ-v0.3.1-cond/`：`A/`、`B/`、`C/` 是逐局数据，`summary.json` 是总体、按策略 / 核心盟约 / loadout / 条件的汇总和最差组。机器多的时候用 `SHARD=i/n` 只跑第 i 片（`i` 从 0 到 `n − 1`），跑完合并、汇总：

```bash
for i in 0 1 2 3; do SHARD=$i/4 scripts/acceptance.sh models/econ-v0.3.1-cond/cur econ-v0.3.1-cond scripts/conditions.formal.json 8; done
for run in A B C; do python scripts/merge_shards.py --out runs/formal_conditions/econ-v0.3.1-cond/$run runs/formal_conditions/econ-v0.3.1-cond/$run/shard_{0,1,2,3}; done
python scripts/summarize_conditions.py runs/formal_conditions/econ-v0.3.1-cond/{A,B,C} --spec scripts/conditions.formal.json --tokens --out runs/formal_conditions/econ-v0.3.1-cond/summary.json
```

和官方基线逐局配对（`econ-v0.3.1` 从 AlphaArk 的 v0.3.1 发行版下载，脚本会校验 SHA-256）：

```bash
scripts/get_models.sh                                                      # 官方 econ-v0.3.1 → models/
scripts/acceptance.sh models/econ-v0.3.1 v031-baseline scripts/conditions.formal.json 8
python scripts/compare_condition_runs.py runs/formal_conditions/v031-baseline runs/formal_conditions/econ-v0.3.1-cond \
    --out runs/formal_conditions/compare.json
```

## 模型成绩

两次正式验收都是 3000 条件 × 2 局 × 3 组种子 = **18,000 局**、贪心决策、0 错误，与各自基线逐局配对。R = 10 ×（突袭份额 + 隐藏核心份额），满分 20。

| 模型 | 基线 | R 基线 | R 模型 | 配对 ΔR（95% CI） | 突袭前阵亡 | 已知回撤 |
|---|---|---|---|---|---|---|
| `econ-v0.3.1-cond` | `econ-v0.3.1` | 17.529 | 18.168 | **+0.639** [+0.545, +0.733] | 0.0569 → 0.0322 | 10/60 band、3/10 核心显著低于基线；种子组 A 为负（−0.577） |
| `econ-v0.3.0-cond` | `econ-v0.3.0` | 16.087 | 16.687 | **+0.600** [+0.486, +0.714] | 0.131 → 0.114 | 提升不均匀；种子组 B 为负（−0.83） |

### `econ-v0.3.1-cond`（当前主模型）

- 逐局胜 / 负 / 平：3220 / 2490 / 12290；`fa` 0.9237 → 0.9557，`hc` 0.8292 → 0.8611，dead 率约减半。
- 按种子组 ΔR：A **−0.577**、B +0.620、C +1.874；总体增益主要来自 B、C 两组，**A 组为负**。
- 按 loadout（各 3600 局）全部显著为正：`rotate` +0.425、`all_s3` +0.577、`all_s2` +0.601、`default` +0.758、`all_s1` +0.835。
- **显著回退的 10/60 个 band**：`band_cannot` −1.863、`band_high` −1.670、`band_prepfin` −1.072、`band_siracusa` −1.054、`band_equipment` −1.008、`band_copy` −0.963、`band_smith` −0.950、`band_sarkazb` −0.784、`band_kjerag` −0.675、`band_upgrade` −0.656（32 个 band 显著高于基线，18 个为负）。
- **显著回退的 3/10 个核心**：`yanShip` −0.588、`siracusaShip` −0.587、`ursusShip` −0.345；`kazimierzShip` +1.87、`kjeragShip` +1.87、`iberiaShip` +1.84 等显著提升。
- 3000 个条件中 1626 个正 / 1076 个负 / 298 个平；单条件只有 6 局，排名噪声大。候选 `net_239` 的 ΔR 仅 +0.011（CI 跨 0），已淘汰。
- 完整数据：[`models/econ-v0.3.1-cond/MODEL_CARD.md`](models/econ-v0.3.1-cond/MODEL_CARD.md)、[`reports/econ-v0.3.1-cond/FINAL-REPORT.md`](reports/econ-v0.3.1-cond/FINAL-REPORT.md)、`compare.json`、`summary.json`、`summary-baseline.json`、训练日志与 `training/cond_log.jsonl`。

**如实说明**：整体显著优于 `econ-v0.3.1` 基线，但均值掩盖了上述最差条件组的回撤；按「不以均值掩盖最差条件组」的严格要求，该模型仍有已知弱点，发布时接受并披露这些弱点。

### `econ-v0.3.0-cond`（历史 / 兼容）

- 逐局胜 / 负 / 平：3350 / 2560 / 12090；`fa` 0.854 → 0.874，`hc` 0.755 → 0.795，dead 率 0.131 → 0.114。
- 按种子组：A +1.05、B −0.83、C +1.58；按 loadout：`all_s3` +0.89、`rotate` +0.60、`default` +0.58、`all_s2` +0.54、`all_s1` +0.39。
- 按核心盟约：victoria +1.91、egir +1.58、kjerag +1.43、iberia +1.31、kazimierz +0.99；其余 5 个在 −0.29 到 −0.20 之间。
- 提升最大的策略：bond +4.68、jesica +4.59、pudd +4.51、treasure +4.16、sarkazb +3.80；回退最大的策略：ursus −4.15、yan −2.98、prepfin −2.94、clementia −2.93、random −2.76。
- 完整数据：[`reports/econ-v0.3.0-cond/`](reports/econ-v0.3.0-cond/)。该模型在复奏配默认 loadout 时与 `econ-v0.3.0` 同为满分 20.0，其余 4 套 loadout 平均 −0.83。

## 训练

### `econ-v0.3.1-cond`（v0.3.1 全条件课程）

- 初始化官方 `econ-v0.3.1`，PPO 续训 **375 轮**（iter 0–374），每轮 8 个条件 × 100 局 = 800 局，共 **300,000 局**。
- 条件规格 `scripts/conditions.all.json`：375 轮 × 8 个条件槽 = 3000，训练日志 `cond_log.jsonl` 显示 3000 个条件各被抽到一次（每个条件训练 100 局）。全程 0 错误。
- 超参：KL-to-init 系数 0.5、lr 3e-5、3 个 epoch、minibatch 128、BF16、`ECON_DIY=1`；本机 RTX 4070 Laptop 8 GiB（Linux 容器）训练。每 15 轮评估一次并保存 `net_<迭代>.pt` 快照（`ECON_EVAL_EVERY=15`；`ECON_SAVE_EVERY=1` 每轮保存 `state.pt`），最终经候选筛选与 18,000 局正式验收选定 `net_254`。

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

参数依次是初始权重、输出目录、轮数、每轮局数、线程数。每轮结束会导出当前网络到输出目录的 `cur` / `cur.json`；要单独导出某一轮：`python training/econ/full/attn/export.py runs/full375/net_254.pt runs/full375/exported`。

### `econ-v0.3.0-cond`（历史配方）

初始化 `econ-v0.3.0`，PPO 续训 8 轮、每轮 32 个条件 × 25 局（6,400 局），KL-to-init 系数 0.5，条件规格 `scripts/conditions.kl32x25.json`：

```bash
source scripts/train_env.sh
export ECON_KLC=0.5 ECON_CONDITIONS=scripts/conditions.kl32x25.json
export ECON_EVAL_GAMES=100 ECON_EVAL_EVERY=4 ECON_ROLL_RM=1
python training/econ/full/attn/ppo_attn.py models/econ-v0.3.0.pt runs/kl05 8 800 <jobs>
```

在该权重上继续训练会退化（18,000 局验收 ΔR −0.325），原因和对照见 `reports/econ-v0.3.0-cond/FINAL-REPORT.md`。

## 仓库结构

| 目录 / 文件 | 内容 |
|---|---|
| `engine/` | Rust 引擎 `sh_env`（v0.3.1）：对局规则、战斗模拟、站位生成器与网络 CPU 推理，内置 60 个策略，并含上游 v0.3.1 的联合模拟 / 队伍 / 指令相关模块 |
| `training/` | 训练与评估代码：`econ/full/attn/` 是注意力经济模型、多条件采集（`multi_condition.py`）和 PPO；其余与上游 v0.3.1 相同 |
| `data/` | `stronghold-protocol/` 是引擎读取的 V3_1_1 游戏数据（16 个 JSON）；`loadouts/` 是 4 套技能 loadout 及其生成的 tables / simdata；`strategy_ids.json` 是策略编号表；其余是运行数据、自选池与对复刻版的补丁 |
| `models/` | `econ-v0.3.1-cond/`（当前权重）、`econ-v0.3.0-cond/`（历史权重）、`placement-v0.2.0.genrs`（v0.3.1 运行必需的站位生成器）、`placement-v0.1.0.genrs`（v0.3.0 时代配套） |
| `scripts/` | 运行、评估、训练用的脚本，三份条件规格，策略编号检查与 loadout 工具（`scripts/loadouts/`） |
| `reports/econ-v0.3.1-cond/` | 当前模型 18,000 局验收与训练的完整数据 |
| `reports/econ-v0.3.0-cond/` | 历史模型 18,000 局验收与训练的完整数据 |
| `docs/` | 设计笔记、上游更新应对方案、策略效果键一览、上游 AlphaArk 的 README |
| `live/` | 实机决策 API：观察局面 JSON → 候选/分词/前向（参考实现）→ 动作，默认加载 `models/econ-v0.3.1-cond/cur` |
| `live-exec/` | 实机执行端桥接：把决策 API 接到 MaaFramework 类外部执行器（hub）的接力通道；不包含 hub 代码 |
| `client/` | 自有 PC 客户端与手机 Companion：模型发现/导入/切换/校验/删除、dry-run/arm、HTTPS 配对、日志、只读查看 `arknights-live` 对局记录 |
| `docker/` | 本地 Docker 构建与运行辅助脚本（Rust + CUDA 镜像） |
| `env.sh` | 对局设置（v0.3.1 数据路径、规则开关、默认 `NET` 与站位生成器） |
| `MODEL.md` | 两个模型的模型卡与条件 token 规范 |
| `NOTICE.md` | 非官方声明、上游关系与许可说明 |

### 常用脚本与文件

| 脚本 | 用途 |
|---|---|
| `scripts/run_condition.sh` | 打一个条件，打印汇总（默认 `models/econ-v0.3.1-cond/cur`） |
| `scripts/acceptance.sh` | 按规格做正式验收（可分片），出 `summary.json` |
| `scripts/get_models.sh` | 下载上游 v0.3.1 基线 `econ-v0.3.1`（`--all` 连 `placement-v0.2.0.pt` 一起），校验 SHA-256 |
| `scripts/compare_condition_runs.py` | 两次验收逐局配对，出 `compare.json` |
| `scripts/merge_shards.py`、`merge_condition_shard.py` | 合并分片 |
| `scripts/generate_conditions.py` | 生成条件规格；`strategy_ids.py --check` 校验策略编号表 |
| `scripts/conditions.formal.json` | 正式验收规格（60 bands × 5 loadouts × 10 cores = 3000 条件） |
| `scripts/conditions.all.json` | 每轮 8 个条件 × 100 局（`econ-v0.3.1-cond` 训练课程） |
| `scripts/conditions.kl32x25.json` | 历史 `econ-v0.3.0-cond` 训练规格（每轮 32 个条件 × 25 局） |
| `scripts/loadouts/` | 生成和校验技能 loadout：`generate_loadouts.py`（重新生成需要先运行 `scripts/fetch_upstream.sh`，并装 Node.js 22+）、`validate_strategy_data.py`、`scan_missing_skills.py` |
| `scripts/test_condition_compat.py` | 17 列网络在条件列与条件嵌入行为 0 时与官方 `econ-v0.3.1` 输出完全一致 |
| `scripts/token_check_stream.py` | 校验采集到的条件 token 与请求的条件一致 |
| `SHA256SUMS` | 当前 `econ-v0.3.1-cond` Release 资产校验和；历史资产校验和见 `models/econ-v0.3.0-cond/SHA256SUMS` |

## 实机决策（live/ 与 live-exec/）与客户端（client/）

训练好的模型可以接到**真实观察到的局面**上：`live/` 是一个 HTTP 决策 API——把识别出的局面（手牌、商店、场上、盟约层数、卡池等，JSON，可给中文名）注入一局参考对局，用本仓库训练时的参考实现枚举候选、分词、前向，返回动作。公式零移植，一致性有测试背书。详见 [`live/README.md`](live/README.md)。默认权重为 `models/econ-v0.3.1-cond/cur`，需要 Node.js ≥ 22、`Stronghold-Protocol` 检出（`SP_REPO`，可用 `scripts/fetch_upstream.sh` 拉取）以及配套数据路径。

`live-exec/` 是实机侧桥接：通过 MaaFramework 类执行器（如 bombomdragon/arknights-stronghold-hub，自备）的接力指挥通道接入电脑模拟器或手机，执行器负责截图识别与点击，本仓库只做决策。详见 [`live-exec/README.md`](live-exec/README.md)。**注意：实机自动化违反游戏用户协议，有封号风险，风险自担。**

`client/` 提供自有 Windows PC 客户端和手机 Companion：启动后自动管理模型 API，可发现/导入/校验/切换/删除兼容模型版本；默认 dry-run，真实执行需在 PC 端显式 arm；手机通过 HTTPS 局域网 Gateway 配对，只能查看状态/日志并暂停或停止，不能启动/arm/管理模型/改设置。客户端还可只读查看 `arknights-live` 的旁路对局记录（`records/*.jsonl`，默认 `%APPDATA%\arknights-live\records`，可用 `AK_RECORDS_DIR` / `AK_DATA_DIR` 或设置覆盖），不读取也不执行其中的操作。详见 [`client/README.md`](client/README.md)。

## 与上游 AlphaArk 的不同

- **已升级到上游 v0.3.1**：引擎、训练代码、数据与默认站位生成器对齐 AlphaArk `v0.3.1`（引擎加入 `coop.rs`、`team.rs`、`command.rs` 等；默认站位生成器为 `placement-v0.2.0.genrs`；`SH_MAP_FEAT=1` 等规则开关；联合模拟 `ECON_MODE=mode_multi_abyss`）。
- **条件层（本分支既有改动）**：60 个策略的 Rust 规则移植（`engine/src/band.rs`、`band_c1.rs` …），`Act::Command` 指令动作；模型输入 int 列从 12 个增加到 17 个，新增 6 个嵌入段，参数量 1,088,898 → 1,620,866；旧权重加载时补零行，零条件列时输出与旧架构完全一致。
- **训练**：`training/econ/full/attn/multi_condition.py` 每个条件一个进程采集（`ECON_BAND`、`SH_CORE_GROUP`、`SH_LOADOUT` …），再合并成一个 rollout；`ppo_attn.py` 的 `ECON_CONDITIONS` 模式按规格抽样条件，并把每个条件的平均 R 记到 `cond_log.jsonl`。
- **数据**：`data/loadouts/` 与 `data/stronghold-protocol/`（V3_1_1 的 16 个 JSON，上游仓库不附带，需拉取复刻版再打补丁）；`data/strategy_ids.json` 与 `scripts/strategy_ids.py` 固定 61 个策略的编号。
- **模型与命名**：`econ-v0.3.1-cond`（旧名 `econ-v0.3.1-train375-net254`）与 `econ-v0.3.0-cond`（旧名 `kl05-final`）已统一重命名；旧 tag `kl05-final` 保留兼容。上游的 `formal_test.sh` 和上游旧成绩没有改动，上游说明见 [`docs/alpha-ark-readme.md`](docs/alpha-ark-readme.md)。
- **本分支独有**：`live/` 与 `live-exec/` 实机决策链路、`client/` PC/手机客户端（含只读对局记录）、`docker/` 本地辅助脚本，以及 60 策略 × 5 loadout 的条件验收工具与两套模型权重。

## 验证

发布前已做过的检查（历史记录与新验证分开列出）：

- **`econ-v0.3.1-cond` 正式验收**：在 Linux Docker 容器中用 v0.3.1 引擎跑完 3000 条件 × 2 局 × A/B/C 三组种子（18,000 局/候选），基线 `econ-v0.3.1` 与候选均 0 错误；结果已写入 `reports/econ-v0.3.1-cond/`，逐局数据与汇总均已核对。
- **`econ-v0.3.0-cond` 历史验收**：2026-12-23 前的 18,000 局正式验收与报告数据在 `reports/econ-v0.3.0-cond/`；2026-12-19 在 Linux x86_64 容器按使用者步骤重放过其 480 局子集（逐条件一致）并重新生成 `all_s1` loadout/tables/simdata（逐字节相同）。
- **本次发布（2026-12-23）在当前代码上的验证**：
  - 合并后的 `engine/` 在 Linux Docker（`rust:1.100.1-slim-bookworm`）中 `cargo build --release --bin sh_env` 成功（3 分 33 秒，仅编译告警）；用该二进制、v0.3.1 数据、`models/econ-v0.3.1-cond/cur` 与 `models/placement-v0.2.0.genrs` 实跑上面的快速开始 20 局：`errors=0`、`R=20/20`、`dead=0`、站位生成器 `errors=0`。
  - `scripts/test_condition_compat.py` 在 `ark-torch-gpu:local` 容器中用官方 `econ-v0.3.1` 权重通过：`COMPAT_OK`，条件列与条件嵌入为 0 时 17 列网络与官方网络输出完全一致。
  - `client/`：`node --test` 13/13 通过（含默认模型发现与激活 `econ-v0.3.1-cond`、导入 v0.3.1 工作区权重、只读对局记录与权限门控）；`npm run build` 成功；Electron Windows portable 重新打包成功。
  - `live/server.mjs` 以默认 `models/econ-v0.3.1-cond/cur` 启动成功，`GET /health` 返回 `{"ok":true}`。
  - `env.sh` 与 `scripts/*.sh` 做了 `bash -n` 语法检查（仓库内为 LF；Windows 工作区里 `scripts/fetch_upstream.sh` 的 CRLF 是检出换行问题，Linux 检出的脚本正常）。
  - 尚未验证：Windows 上的 Rust 编译、`scripts/fetch_upstream.sh` 的联网克隆、Python 依赖环境下的完整 `acceptance.sh` 重跑，以及完整 18,000 局从零重放（本次只重放 20 局冒烟；正式验收数据来自合并前同一 v0.3.1 引擎）。

没有验证过的：Windows 上的 Rust 编译（本机无 cargo/rustc，仅在 Linux 容器编译）、`scripts/fetch_upstream.sh` 的完整联网克隆、完整 18,000 局从零重放。

## 已知限制

- **`econ-v0.3.1-cond` 提升不均匀且最差组回退**：10/60 个 band、3/10 个核心盟约组显著低于基线，种子组 A 为负（−0.577）；「任何条件组不得显著退化」这条验收线没有达到。
- **每个条件训练量有限**：v0.3.1 课程中 3000 个条件各训练 100 局（每条件仅一次）；验收时每个条件也只有 6 局，单条件排名不可靠。
- **`econ-v0.3.0-cond` 只覆盖过 256 个训练条件**（8 轮 × 32 个条件），验收覆盖全部 3000 个条件不代表训练覆盖；继续训练会退化，原模型主场（复奏 + 默认 loadout）未超过它。
- **两个模型不要混用运行时**：`econ-v0.3.0-cond` 配套 `placement-v0.1.0.genrs` 与 v0.3.0 时代代码（旧 tag `kl05-final`）；main 的 v0.3.1 运行时针对 `econ-v0.3.1-cond` 验收。
- **引擎移植仍有缺口**：部分游戏机制（例如维多利亚 6 人时的装备分享 `items.lendItemEffects`）未移植；60 个策略的 Rust 实现做过启动和确定性检查，但没有与 JS 参考环境做同种子全量对照。
- **实机风险**：实机自动化违反游戏用户协议，有封号风险；只在授权的个人小号上自担风险使用。

## 版本命名与 Releases

| Release / tag | 模型 | 资产 | 说明 |
|---|---|---|---|
| `econ-v0.3.1-cond`（新） | `econ-v0.3.1-cond` | `cur`、`cur.json`、`net_254.pt`、`placement-v0.2.0.genrs`、`MODEL_CARD.md`、`SHA256SUMS.txt` | 配套 main 的 v0.3.1 运行时 |
| `econ-v0.3.0-cond`（新） | `econ-v0.3.0-cond` | `cur`、`cur.json`、`net_007.pt`、`state.pt`、`placement-v0.1.0.genrs`、`SHA256SUMS.txt` | 旧名 `kl05-final` 的兼容发行；旧 tag `kl05-final` 仍保留 |

权重文件与仓库 `models/` 中的同名文件逐字节相同，校验和见根目录 `SHA256SUMS` 与 `models/*/SHA256SUMS`。

## 许可证

- **代码**：GPL-3.0-or-later（见 [LICENSE](LICENSE)）。引擎移植自 GPL-3.0-or-later 的 Stronghold-Protocol，属于其衍生作品。
- **模型权重与报告**：CC BY-NC 4.0（见 [LICENSE-CC-BY-NC-4.0.txt](LICENSE-CC-BY-NC-4.0.txt)）。`econ-v0.3.1-cond` 派生自 CC BY-NC 4.0 的 `econ-v0.3.1`，`econ-v0.3.0-cond` 派生自 CC BY-NC 4.0 的 `econ-v0.3.0`，均不能改用允许商用的许可。
- **游戏数据**：版权归原权利人，不适用以上任何许可证。

详见 [NOTICE.md](NOTICE.md)。

## English

Reinforcement-learning AI for *Stronghold Protocol: Alliance*, a seasonal auto-battler / tower-defence mode of Arknights, and a fork of [AlphaArk](https://github.com/Archettto/alpha-ark) whose engine, training code and data are upgraded to upstream **v0.3.1**. Upstream's model plays only the 复奏 strategy with hand-fixed skills; this repository provides **one network for 60 strategies x 5 skill / module loadouts x 10 core groups (3,000 conditions)** in two renamed checkpoints:

- **`econ-v0.3.1-cond`** (current; former `econ-v0.3.1-train375-net254`): trained from official `econ-v0.3.1`, paired with the v0.3.1 runtime and `placement-v0.2.0.genrs`. Over 18,000 paired formal games: R 17.529 -> 18.168 (**+0.639**, 95% CI +0.545 to +0.733), dead 0.0569 -> 0.0322. Disclosed weaknesses: 10/60 strategy bands and 3/10 core groups regress significantly, and seed group A is negative (-0.577).
- **`econ-v0.3.0-cond`** (legacy; former `kl05-final`): trained from official `econ-v0.3.0`, paired with the v0.3.0-era runtime (old tag `kl05-final` kept for compatibility) and `placement-v0.1.0.genrs`. Over 18,000 paired games against `econ-v0.3.0`: R 16.087 -> 16.687 (**+0.600**, 95% CI +0.486 to +0.714).

- **Quick start**: `git clone`, `cd`, `(cd engine && cargo build --release --bin sh_env)`, then `scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8` (Rust stable, a C compiler; Python 3 + numpy for evaluation; PyTorch only for training; no Node.js for the engine).
- **Evaluation**: `scripts/acceptance.sh models/econ-v0.3.1-cond/cur econ-v0.3.1-cond scripts/conditions.formal.json <threads>`; `scripts/get_models.sh` fetches official `econ-v0.3.1` for paired comparison (`scripts/compare_condition_runs.py`).
- **Live / client**: `live/` serves the model API, `live-exec/` bridges an external MaaFramework-style relay hub, and `client/` is the PC host + mobile companion with model discovery/import/remove, dry-run/arm safety and read-only `arknights-live` match records.
- **Licences**: code GPL-3.0-or-later; model weights and reports CC BY-NC 4.0; game data belongs to its rights holders and is covered by neither. **Unofficial fan work, not affiliated with or endorsed by Hypergryph or Yostar; non-commercial use only.**
- Full model cards and condition-token specification: [MODEL.md](MODEL.md). Upstream AlphaArk's README: [`docs/alpha-ark-readme.md`](docs/alpha-ark-readme.md).
