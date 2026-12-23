# AlphaArk 通用条件模型 · 卫戍协议 AI

《明日方舟》季节性玩法「卫戍协议：盟约」的强化学习 AI，是 [AlphaArk](https://github.com/Archettto/alpha-ark) 的分支。
上游的模型只会打「复奏」一个策略，技能是写死的；这里的模型 **`kl05-final` 用一个网络适配 60 个策略 × 5 套技能/模组 loadout × 10 个核心盟约组**
（3000 个条件）。克隆这个仓库就有了运行它需要的全部东西：引擎源码、游戏数据、loadout 及其生成的数据、权重和站位生成器。

> [!IMPORTANT]
> - 本项目是**非官方同人作品**，与上海鹰角网络科技有限公司（Hypergryph）、Yostar 及其关联方**没有任何关系**，未获其授权或认可。
> - 《明日方舟》及「卫戍协议」相关的名称、角色、文本与数据，版权归原权利人所有，**不适用**本仓库的任何开源许可证。
> - 代码 GPL-3.0-or-later；模型权重和报告 CC BY-NC 4.0（署名、**非商用**）。
> - 权利人如认为本项目侵犯其权益，请通过 Issue 联系，我们会立即删除相关内容。完整条款见 [NOTICE.md](NOTICE.md)。

## 鸣谢

特别感谢上游开源项目 **[AlphaArk](https://github.com/Archettto/alpha-ark)**！本仓库的引擎、网络结构、训练流程和基线模型都来自它，
`kl05-final` 是在它的 `econ-v0.3.0` 上续训得到的。衷心感谢作者 [Archettto](https://github.com/Archettto) 和参与开发、维护的贡献者
（[lucy1405](https://github.com/lucy1405)）。

AlphaArk 构建在同人复刻版 **[Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol)** 之上：卫戍协议的规则、数据格式和战斗模拟都来自这个项目。
感谢 [sganggs](https://github.com/sganggs) 和所有贡献者（ForkKILLET、Flotiarenor、Siornya、Xinglan233、IceCodeNew、zasx77771、kanomahoro1224、isomerpoi 等）。

最早的 JS 经济环境和观测编码来自 **[GarrisonFarm](https://github.com/UnknownGlyph/GarrisonFarm)**（[UnknownGlyph](https://github.com/UnknownGlyph)）。

感兴趣的朋友也欢迎关注和支持这些原项目！

## 快速开始

需要 Rust（stable，在 1.100.1 上测过）和 C 编译器（gcc / clang）；按条件评估的脚本还需要 Python 3 和 numpy。只有训练才需要 PyTorch。
不需要 Node.js，不用另外拉取上游复刻版，也不用下载权重。

```bash
git clone https://github.com/jiyideshenke/alpha-ark-cond.git
cd alpha-ark-cond
(cd engine && cargo build --release --bin sh_env)          # 32 核机器上约 3 分钟
scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8
```

最后一行用「复奏 × 莱塔尼亚核心盟约组 × 默认 loadout」打 20 局，打印引擎的汇总（32 核机器上约 9 秒）：

```json
{"out":"runs/conditions/band_bonus_lethaniaShip_default","mode":"policy","games":20,"errors":0,"R":19.5,"median":20,"dead":0,"faWin":1,"hidden":0.95,"hcClear":0.95,"fa":1,"hc":0.95,"gen":{"picks":299,"changed":295,"applied":295,"fallback":0,"errors":0}}
```

（省略了几个诊断字段。）`R` = 10 ×（`fa` + `hc`），满分 20；`fa` 是突袭通过率，`hc` 是隐藏核心通过率（每局 6 个隐藏核心分支的平均），`dead` 是突袭前阵亡率，
`errors` 必须是 0。脚本需要 Bash；Windows 上用 Git Bash 或 WSL。

## 条件

| 维度 | 取值 | 环境变量 |
|---|---|---|
| 策略 | 单人「规程 20」可用的 60 个策略，id 见 [`scripts/conditions.formal.json`](scripts/conditions.formal.json)（复奏是 `band_bonus`） | `ECON_BAND` |
| 核心盟约组 | 10 个：yan、sargon、victoria、kjerag、egir、siracusa、kazimierz、ursus、iberia、lethania | `SH_CORE_GROUP` |
| 技能 loadout | `default`（AlphaArk 原来的固定配装）、`all_s1` / `all_s2` / `all_s3`（全体干员用第 1 / 2 / 3 个技能）、`rotate`（按干员顺序轮换）；模组不变 | `SH_LOADOUT`、`SH_TABLES`、`SH_SIMDATA`、`SH_LOADOUT_ID` |

模型从输入里新增的 5 个条件列得知当前是哪个策略、哪个核心盟约组、哪套 loadout，见 [MODEL.md](MODEL.md)。
技能由 loadout 决定，模型不在局内选技能。61 个策略的类型和效果键一览见 [`docs/策略支持矩阵.csv`](docs/策略支持矩阵.csv)。

换一个条件只要换参数：`scripts/run_condition.sh band_bond victoriaShip all_s2 20 9200000 8`。完整的参数说明：`scripts/run_condition.sh`。

## 评估

正式验收：每个条件 2 局，在 A / B / C 三组固定种子（9,200,000、10,200,000、11,200,000）上各打一遍，贪心决策。全部 3000 个条件是 18,000 局。

```bash
scripts/acceptance.sh models/kl05-final/cur kl05-final scripts/conditions.formal.json 8      # 末尾的 8 是线程数
```

结果在 `runs/formal_conditions/kl05-final/`：`A/`、`B/`、`C/` 是逐局数据，`summary.json` 是总体、按策略 / 核心盟约 / loadout / 条件的汇总和最差组。
32 线程的机器上每一组种子约 100 分钟。机器多的时候用 `SHARD=i/n` 只跑第 i 片（`i` 从 0 到 `n − 1`），跑完合并、汇总：

```bash
for i in 0 1 2 3; do SHARD=$i/4 scripts/acceptance.sh models/kl05-final/cur kl05-final scripts/conditions.formal.json 8; done
for run in A B C; do python scripts/merge_shards.py --out runs/formal_conditions/kl05-final/$run runs/formal_conditions/kl05-final/$run/shard_{0,1,2,3}; done
python scripts/summarize_conditions.py runs/formal_conditions/kl05-final/{A,B,C} --spec scripts/conditions.formal.json --tokens --out runs/formal_conditions/kl05-final/summary.json
```

和上游基线逐局配对（`econ-v0.3.0` 从 AlphaArk 的发行版下载，脚本会校验 SHA-256）：

```bash
scripts/get_models.sh                                                      # 上游 econ-v0.3.0 → models/
scripts/acceptance.sh models/econ-v0.3.0 v03-baseline scripts/conditions.formal.json 8
python scripts/compare_condition_runs.py runs/formal_conditions/v03-baseline runs/formal_conditions/kl05-final \
    --out runs/formal_conditions/compare.json
```

## 模型 `kl05-final`

在 `econ-v0.3.0` 上用 PPO 续训 8 轮（6,400 局）。验收 18,000 局、0 错误，与 `econ-v0.3.0` 逐局配对：

| 指标 | econ-v0.3.0 | kl05-final | 差 |
|---|---|---|---|
| R | 16.087 | 16.687 | **+0.600**（95% CI +0.486 ~ +0.714） |
| 突袭通过份额 | 0.854 | 0.874 | +2.0 pt |
| 隐藏核心份额 | 0.755 | 0.795 | +4.0 pt |
| 突袭前阵亡 | 0.131 | 0.114 | −1.7 pt |

提升不均匀，在原模型的主场（复奏配默认 loadout）没有超过它，见[已知限制](#已知限制)。网络结构、训练配方、分组成绩和已知限制都在 [MODEL.md](MODEL.md)，
完整数据在 [`reports/kl05-final/`](reports/kl05-final/)。

## 训练

`kl05-final` 的配方（初始化 `econ-v0.3.0`，每轮 32 个条件 × 25 局，KL-to-init 系数 0.5）：

```bash
scripts/get_models.sh                                      # 初始化用的 econ-v0.3.0
source scripts/train_env.sh
export ECON_KLC=0.5 ECON_CONDITIONS=scripts/conditions.kl32x25.json
export ECON_EVAL_GAMES=100 ECON_EVAL_EVERY=4 ECON_ROLL_RM=1
python training/econ/full/attn/ppo_attn.py models/econ-v0.3.0.pt runs/kl05 8 800 <jobs>
```

参数依次是初始权重、输出目录、轮数、每轮局数、线程数。每轮结束会保存 `net_<轮次>.pt`（第 8 轮是 `net_007.pt`）和 `state.pt`，并把当前网络导出成
输出目录里的 `cur` / `cur.json`。`ECON_CONDITIONS` 指定的条件规格决定每轮抽哪些条件：`scripts/conditions.kl32x25.json` 是
`kl05-final` 用的，`scripts/conditions.all.json` 是每轮 8 个条件 × 100 局的规格；用 `scripts/generate_conditions.py` 可以生成别的。
要单独导出某一轮：`python training/econ/full/attn/export.py runs/kl05/net_007.pt runs/kl05/cur`。
在这个权重上继续训练会退化（18,000 局验收 ΔR −0.325），原因和对照见 `reports/kl05-final/FINAL-REPORT.md`。

从 `state.pt` 续训：把第一个参数换成 `models/kl05-final/state.pt`。

## 仓库结构

| 目录 | 内容 |
|---|---|
| `engine/` | Rust 引擎 `sh_env`：对局规则、战斗模拟、站位生成器和网络的 CPU 推理，内置 60 个策略 |
| `training/` | 训练与评估代码：`econ/full/attn/` 是注意力经济模型、多条件采集（`multi_condition.py`）和 PPO；其余与上游相同 |
| `data/` | `stronghold-protocol/` 是引擎读取的游戏数据（16 个 JSON）；`loadouts/` 是 4 套技能 loadout 及其生成的 tables / simdata；其余是上游 AlphaArk 原有的运行数据和对复刻版的补丁 |
| `models/` | `kl05-final/`（权重）和 `placement-v0.1.0.genrs`（运行必需的站位生成器，上游 v0.3.0 发行版的原件） |
| `scripts/` | 运行、评估、训练用的脚本，三份条件规格，loadout 工具（`scripts/loadouts/`） |
| `reports/kl05-final/` | 验收和训练的完整数据 |
| `docs/` | 设计笔记、上游更新应对方案、策略效果键一览、上游 AlphaArk 的 README |
| `live/` | 实机决策 API：观察局面 JSON → 候选/分词/前向（参考实现）→ 动作 |
| `live-exec/` | 实机执行端桥接：接入 MaaFramework 类执行器（模拟器 / 手机）的接力通道 |
| `client/` | 自有 PC 客户端与手机 Companion：模型版本管理、加载验证、dry-run/arm、HTTPS 配对与运行日志 |
| `env.sh` | 对局设置（规则开关、数据路径） |
| `MODEL.md` | 模型卡 |

仓库约 130 MB，其中权重 41 MB、loadout 生成的数据 39 MB。

### 常用脚本

| 脚本 | 用途 |
|---|---|
| `scripts/run_condition.sh` | 打一个条件，打印汇总 |
| `scripts/acceptance.sh` | 按规格做正式验收（可分片），出 `summary.json` |
| `scripts/get_models.sh` | 下载上游 `econ-v0.3.0`（`--all` 连站位生成器和打分器一起），校验 SHA-256 |
| `scripts/compare_condition_runs.py` | 两次验收逐局配对 |
| `scripts/merge_shards.py`、`merge_condition_shard.py` | 合并分片 |
| `scripts/generate_conditions.py` | 生成条件规格 |
| `scripts/loadouts/` | 生成和校验技能 loadout：`generate_loadouts.py`（重新生成需要先运行 `scripts/fetch_upstream.sh`，并装 Node.js 22+）、`validate_strategy_data.py`、`scan_missing_skills.py` |
| `scripts/test_condition_compat.py` | 17 列的网络在条件列为 0 时与 `econ-v0.3.0` 输出完全一致 |
| `scripts/token_check_stream.py` | 校验采集到的条件 token 与请求的条件一致 |

## 实机决策（live/ 与 live-exec/）

训练好的模型可以接到**真实观察到的局面**上：`live/` 是一个 HTTP 决策 API——把识别出的局面
（手牌、商店、场上、盟约层数、卡池等，JSON，可给中文名）注入一局参考对局，用本仓库训练时的
参考实现枚举候选、分词、前向，返回动作。公式零移植，一致性有测试背书（507 状态 / 11,782 候选
提取→注入→逐位一致；Rust 引擎交叉核对 |Δlogit| ≤ 1.7e-5）。详见 [`live/README.md`](live/README.md)。

`live-exec/` 是实机侧桥接：通过 MaaFramework 类执行器（如 bombomdragon/arknights-stronghold-hub，
自备）的接力指挥通道接入电脑模拟器或手机，执行器负责截图识别与点击，本仓库只做决策。详见
[`live-exec/README.md`](live-exec/README.md)。注意：实机自动化违反游戏用户协议，风险自担。

`client/` 提供自有 Windows PC 客户端和手机 Companion：启动后自动管理模型 API，可导入、校验、切换和回滚兼容模型版本；默认 dry-run，真实执行需在 PC 端显式 arm。手机通过 HTTPS 局域网 Gateway 配对，只能查看状态/日志并暂停或停止，不能直接访问模型 API 或 hub。详见 [`client/README.md`](client/README.md)。

## 与上游 AlphaArk 的不同

- **引擎**：60 个策略的规则移植（`engine/src/band.rs`、`band_c1.rs` … `band_c4.rs`），`Act::Command` 指令动作。
- **模型输入**：int 列从 12 个增加到 17 个，新增 6 个嵌入段；参数量 1,088,898 → 1,620,866。旧权重加载时补零行，输出与原来完全一致。
- **训练**：`training/econ/full/attn/multi_condition.py` 每个条件一个进程采集（`ECON_BAND`、`SH_CORE_GROUP`、`SH_LOADOUT` …），再合并成一个 rollout；
  `ppo_attn.py` 的 `ECON_CONDITIONS` 模式按规格抽样条件，并把每个条件的平均 R 记到 `cond_log.jsonl`。
- **数据**：`data/loadouts/`、`data/stronghold-protocol/`。后者是引擎读取的游戏数据，上游仓库不附带它（要用 `scripts/fetch_upstream.sh` 拉取整个复刻版再打补丁）；
  这套 V3_1_1 数据本来就是上游 AlphaArk 用 `data/sp-data.patch` 加进复刻版的，这里放的只是打完补丁后的那 16 个文件。
- **模型**：`models/kl05-final/`。上游的 `formal_test.sh` 和 v0.3.0 的成绩没有改动，上游的说明见 [`docs/alpha-ark-readme.md`](docs/alpha-ark-readme.md)。
- **没有并入上游 v0.3.1**：本仓库基于 v0.3.0 之后的 `393a6ca`。v0.3.1 改了引擎、默认站位生成器和配装，不要混用。

## 从零验证

发布前在 Linux x86_64 容器里按使用者的步骤走了一遍（2026-12-19）：

1. 解包仓库，`cargo build --release --bin sh_env`（rustc 1.100.1，gcc 12.2）：3 分 04 秒。
2. 快速开始里的命令：20 局，0 错误。
3. `scripts/acceptance.sh` 重放正式验收的第 0、1 片（每片 20 个条件），`kl05-final` 和 `econ-v0.3.0` 各 240 局，0 错误；
   `merge_shards.py`、`summarize_conditions.py`、`compare_condition_runs.py`、`test_condition_compat.py`、`token_check_stream.py` 都通过。
4. **`kl05-final` 重放出的 40 个条件 × 3 组种子，与已发布的 `reports/kl05-final/summary.json` 逐条件一致**：R、伤害、阵亡、突袭、隐藏核心等
   全部字段 0 处不符（伤害是带十几位小数的浮点数）。也就是说，用现在的源码、数据和权重重新编译后，结果和当初验收时相同。
5. 随附的游戏数据与「固定版本 `3af8a38` + 上游两个补丁」逐字节相同（只有 `tuning.json` 的换行符不同）。
6. 用复刻版的代码重新生成 `all_s1` 的 loadout、tables 和 simdata，与仓库里的文件逐字节相同。

7. `scripts/get_models.sh`：已有文件时跳过；下载后校验、内容不符、文件缺失三种情况都按预期处理（下载和校验的逻辑是对着本地服务器验证的；
  在 Windows 上用系统自带的 curl 从上游发行版实际下载过小文件，并确认大文件能校验通过）。

没有验证过的：Windows 上的编译和运行、`scripts/fetch_upstream.sh` 的联网克隆（本次用的是同一提交的源码包），以及完整 18,000 局的重放
（只重放了其中 480 局）。

## 已知限制

- **只在 256 个条件上训练过。** 验收覆盖了全部 3000 个条件，不代表训练覆盖。
- **提升不均匀。** 基线弱的策略平均 +1.80，基线强的策略平均 −0.32；B 组种子整体退化（−0.83）。「任何条件组不得显著退化」这条验收线没有达到。
- **在原模型的主场没有超过它。** 复奏配默认 loadout 时两者都是满分 20.0；复奏配其余 4 套 loadout 时平均 −0.83。
- **继续训练会退化。** KL 锚定更弱或轮数更多的配方都是负的。
- **单条件的排名不可靠。** 每个条件在验收里只有 6 局。
- **引擎不完整。** 维多利亚 6 人时的装备分享（`items.lendItemEffects`）没有移植。60 个策略的 Rust 实现做过启动和确定性检查，但没有和 JS 参考环境做同种子对照。

## 许可证

- **代码**：GPL-3.0-or-later（见 [LICENSE](LICENSE)）。引擎移植自 GPL-3.0-or-later 的 Stronghold-Protocol，属于其衍生作品。
- **模型权重与报告**：CC BY-NC 4.0（见 [LICENSE-CC-BY-NC-4.0.txt](LICENSE-CC-BY-NC-4.0.txt)）。`kl05-final` 派生自 CC BY-NC 4.0 的 `econ-v0.3.0`，不能改用允许商用的许可。
- **游戏数据**：版权归原权利人，不适用以上任何许可证。

详见 [NOTICE.md](NOTICE.md)。

## English

Reinforcement-learning AI for *Stronghold Protocol: Alliance*, a seasonal auto-battler / tower-defence mode of Arknights, and a fork of
[AlphaArk](https://github.com/Archettto/alpha-ark) (based on its commit `393a6ca`, after v0.3.0 and before v0.3.1). Upstream's model plays only
the 复奏 strategy with hand-fixed skills; **`kl05-final` is one network for 60 strategies x 5 skill / module loadouts x 10 core groups (3,000 conditions)**,
continued from upstream's `econ-v0.3.0` with PPO. The repository holds everything needed to run it: the engine, the game data, the loadouts and
their generated data, the weights and the placement generator.

- **Quick start**: `git clone`, `cd`, `(cd engine && cargo build --release --bin sh_env)`, then
  `scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8` (Rust stable, a C compiler; Python 3 + numpy for the evaluation scripts;
  PyTorch only for training; no Node.js, no upstream checkout, no separate downloads).
- **Evaluation**: `scripts/acceptance.sh models/kl05-final/cur <tag> scripts/conditions.formal.json <threads>` plays every condition twice on three
  fixed seed groups (18,000 games) and writes `summary.json`; `scripts/get_models.sh` fetches upstream's `econ-v0.3.0` for the paired comparison
  (`scripts/compare_condition_runs.py`). `SHARD=i/n` splits a run across machines.
- **Results** (18,000 paired games, 0 errors; R = 10 x (Final Assault share + hidden-core share), max 20): R 16.087 → 16.687 (**+0.600**,
  95% CI +0.486 to +0.714) against `econ-v0.3.0`; Final Assault 0.854 → 0.874, hidden core 0.755 → 0.795, eliminated before the Final Assault
  0.131 → 0.114. Gains are uneven and it does not beat `econ-v0.3.0` on 复奏 with the default loadout; see [MODEL.md](MODEL.md).
- **Checked from scratch** (Linux x86_64): a fresh build of the engine replays the formal acceptance bit for bit against the published per-condition
  data; the bundled game data equals the remake's pinned commit with AlphaArk's patches; the loadout data regenerates byte for byte.
- **Licences**: code GPL-3.0-or-later; model weights and reports CC BY-NC 4.0; game data belongs to its rights holders and is covered by neither.
  **Unofficial fan work, not affiliated with or endorsed by Hypergryph or Yostar; non-commercial use only.**
- Upstream AlphaArk's own README (engine, training code, model v0.3.0) is kept at [`docs/alpha-ark-readme.md`](docs/alpha-ark-readme.md).
