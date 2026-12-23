# 模型卡 · AlphaArk 通用条件模型

本仓库提供两个通用条件模型：当前主模型 **`econ-v0.3.1-cond`**（旧名 `econ-v0.3.1-train375-net254`）与历史模型 **`econ-v0.3.0-cond`**（旧名 `kl05-final`）。

上游 AlphaArk 的模型只用固定技能打「复奏」一个策略；这两个模型都用**一个网络**适配 60 个策略 × 5 套技能/模组 loadout × 10 个核心盟约组（共 3000 个条件），技能由外部 loadout 指定，模型不在局内选技能。

相关链接：[README](README.md) · [发布与验证记录](docs/发布与验证.md) · [NOTICE](NOTICE.md)

> 权重与报告以 [CC BY-NC 4.0](LICENSE-CC-BY-NC-4.0.txt) 发布（署名、非商用）。非官方同人作品，与鹰角网络、Yostar 无关；详见 [NOTICE.md](NOTICE.md)。

## 版本与配套

| 模型 | 旧名 | 起始基线 | 配套运行时 / 站位生成器 | 仓库内权重 | Release |
|---|---|---|---|---|---|
| `econ-v0.3.1-cond` | `econ-v0.3.1-train375-net254` | 官方 `econ-v0.3.1` | main（v0.3.1）/ `placement-v0.2.0.genrs` | `models/econ-v0.3.1-cond/` | [`econ-v0.3.1-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.1-cond) |
| `econ-v0.3.0-cond` | `kl05-final` | 官方 `econ-v0.3.0` | v0.3.0 时代代码（旧 tag `kl05-final`）/ `placement-v0.1.0.genrs` | `models/econ-v0.3.0-cond/` | [`econ-v0.3.0-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.0-cond)；旧 tag `kl05-final` 保留 |

- 两个模型共用同一套网络结构与条件 token 规范（`cur.json` 逐字节相同），区别在起始基线、训练数据与配套运行时。
- 两代运行时**不要混用**：main 的 `env.sh` 与验收脚本默认使用 v0.3.1 数据、`SH_MAP_FEAT=1` 和 `placement-v0.2.0.genrs`；`econ-v0.3.0-cond` 请使用旧 tag `kl05-final` 的仓库与 `placement-v0.1.0.genrs`。

## 网络结构与条件 token

| 项 | 值 |
|---|---|
| 网络 | 3 层 Transformer（d 128、4 头、FFN 512，pre-norm）+ 候选 pointer cross-attention；value 头读取 global token 与 unit token 的均值 |
| 参数量 | 1,620,866（两个模型的 `cur.json` 逐字节相同） |
| 输入 token | 每次决策 1 个 global、最多 20 个 unit、5 个 shop、26 个 bond、最多 6 个 item；int 列 17 个，float 列 32 个（`SH_MAP_FEAT=1` 时含地图特征列） |
| 与旧结构的关系 | 在 v0.3.0 的 12 个 int 列后追加 5 个条件列、6 个嵌入段；旧权重加载时补零行，条件列为 0 时输出与旧结构完全一致（`scripts/test_condition_compat.py`） |

追加的 5 个条件列：

| token | 列 | 内容 |
|---|---|---|
| global | 12 | 策略编号（全部 61 个策略按 id 排序后的序号 + 1） |
| global | 13 | 核心盟约组掩码（10 个核心盟约的位掩码） |
| global | 14 | loadout 编号（`SH_LOADOUT_ID`，0–1023） |
| global | 15、16 | loadout 文件哈希的两段 |
| unit、shop | 12 | 技能序号 + 1 |
| unit、shop | 13 | 模组 id 的哈希 |

追加的 6 个嵌入段依次为 `strategy`、`coremask`、`loadout`、`signature`、`skill`、`module`；条件列全为 0 时与 12 列旧网络输出逐位一致。

## `econ-v0.3.1-cond`（当前主模型）

### 文件

权重位于 `models/econ-v0.3.1-cond/`，Release [`econ-v0.3.1-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.1-cond) 中为同一组文件；校验和见 [`models/econ-v0.3.1-cond/SHA256SUMS`](models/econ-v0.3.1-cond/SHA256SUMS) 与根目录 [`SHA256SUMS`](SHA256SUMS)。

| 文件 | 内容 | 大小 |
|---|---|---|
| `cur`、`cur.json` | `sh_env` / `live/server.mjs` 直接加载的导出格式与网络规格，必须成对使用 | 约 6.2 MB |
| `net_254.pt` | PyTorch 权重（`{'net': state_dict}`），第 254 轮快照 | 约 6.2 MB |
| `MODEL_CARD.md` | 简要模型卡（与 Release 资产相同） | 约 3.6 KB |
| `SHA256SUMS` | `cur`、`cur.json`、`net_254.pt` 的 SHA-256 | — |

### 训练

- 在 RTX 4070 Laptop（8 GiB）的 Linux 容器中，从官方 `econ-v0.3.1` 初始化，按 v0.3.1 数据与规则开关（`ECON_DIY=1`、`SH_MAP_FEAT=1`、`SH_REAL_FIXES=all` 等）做 PPO 续训。
- **375 轮全条件课程**：每轮 8 个条件 × 100 局 = 800 局，共 300,000 局。375 轮 × 8 个条件槽 = 3000，训练日志 `cond_log.jsonl` 显示 3000 个条件各被抽到一次（每个条件训练 100 局）；iter 0–374 全部完成、全程 0 错误。
- 超参：KL-to-init 系数 0.5、lr 3e-5、3 个 epoch、minibatch 128、BF16；每 15 轮评估一次并保存 `net_<迭代>.pt`（`ECON_EVAL_EVERY=15`），`ECON_SAVE_EVERY=1` 每轮保存 `state.pt`。
- 快照筛选：候选 `net_239` 在正式验收中 ΔR 仅 +0.011（CI 跨 0），淘汰；`net_254` 经正式 18,000 局验收后选定。
- 训练日志与每轮条件见 [`reports/econ-v0.3.1-cond/training/`](reports/econ-v0.3.1-cond/training/)。

### 正式验收（18,000 局逐局配对）

协议：`scripts/conditions.formal.json` 的 3000 个条件（60 bands × 5 loadouts × 10 cores，每条件 2 局）× 种子组 A/B/C（9200000 / 10200000 / 11200000）；贪心决策、`SH_CORE_CHOICE=off`、六个隐藏核心等权、`SH_LITE=0 SH_TOK=1 SH_MAP_FEAT=1 SH_BOSSES=1`、`ECON_DIY=1`、`SH_REAL_FIXES=all`。基线为官方 `econ-v0.3.1`；两候选各 18,000 局、0 错误。

| 指标 | 基线 `econ-v0.3.1` | `econ-v0.3.1-cond` | 变化 |
|---|---|---|---|
| R 均值 | 17.529 | 18.168 | **+0.639**（95% CI [+0.545, +0.733]） |
| 逐局胜 / 负 / 平 | — | — | 3220 / 2490 / 12290 |
| 阵亡率（dead） | 0.0569 | 0.0322 | **−0.0247**（约减半） |
| `fa` | 0.9237 | 0.9557 | +0.0320 |
| `hc` | 0.8292 | 0.8611 | +0.0319 |
| `dmg` 均值 | 390.45 | 381.48 | −8.97 |

按种子组：

| 种子组 | 基线 R | `net_254` R | 配对 ΔR | 基线 dead | `net_254` dead |
|---|---|---|---|---|---|
| A (9200000) | 19.544 | 18.967 | **−0.577** | 0.007 | 0.016 |
| B (10200000) | 18.524 | 19.144 | +0.620 | 0.017 | 0.005 |
| C (11200000) | 14.519 | 16.393 | +1.874 | 0.147 | 0.076 |

- **按核心盟约（各 1800 局）**：`yanShip` −0.588、`siracusaShip` −0.587、`ursusShip` −0.345 显著低于基线；`lethaniaShip` −0.138、`sargonShip` +0.105；`victoriaShip` +1.167、`egirShip` +1.200、`iberiaShip` +1.839、`kjeragShip` +1.866、`kazimierzShip` +1.872。
- **按 loadout（各 3600 局，全部显著为正）**：`rotate` +0.425、`all_s3` +0.577、`all_s2` +0.601、`default` +0.758、`all_s1` +0.835。
- **最差 band（60 个中各 300 局）**：10 个显著低于基线——`band_cannot` −1.863、`band_high` −1.670、`band_prepfin` −1.072、`band_siracusa` −1.054、`band_equipment` −1.008、`band_copy` −0.963、`band_smith` −0.950、`band_sarkazb` −0.784、`band_kjerag` −0.675、`band_upgrade` −0.656；32 个显著高于基线，18 个 ΔR 为负。
- **按条件（3000 个，各 6 局）**：1626 个为正、1076 个为负、298 个持平；最差单条件约 −6.67（噪声较大）。

完整数据与结论见 [`models/econ-v0.3.1-cond/MODEL_CARD.md`](models/econ-v0.3.1-cond/MODEL_CARD.md) 与 [`reports/econ-v0.3.1-cond/`](reports/econ-v0.3.1-cond/)：

| 文件 | 内容 |
|---|---|
| `FINAL-REPORT.md` | 18,000 局验收报告与结论 |
| `compare.json` | 18,000 对完整配对统计（含 `by_band`、`by_core`、`by_loadout`、`by_condition` 与最差 / 最佳列表） |
| `summary.json`、`summary-baseline.json` | 本模型与官方基线的 A/B/C 分组汇总 |
| `training/log.txt`、`training/cond_log.jsonl` | 375 轮训练指标与每轮抽到的条件 |

### 使用

```bash
scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8 models/econ-v0.3.1-cond/cur
node live/server.mjs --port 8787 --net models/econ-v0.3.1-cond/cur
```

客户端的「发现工作区模型」会自动扫描 `models/` 下的此目录，并将它作为默认模型。校验：

```bash
cd models/econ-v0.3.1-cond && sha256sum -c SHA256SUMS
```

引擎用法与 AlphaArk 相同：`sh_env <out> policy <games> <seed0> <net> [greedy] [jobs]`。条件通过环境变量 `ECON_BAND`、`SH_CORE_GROUP`、`SH_LOADOUT`、`SH_LOADOUT_ID`、`SH_TABLES`、`SH_SIMDATA` 指定，一个条件一个进程；必须带 v0.3.1 站位生成器 `placement-v0.2.0.genrs`（`ECON_GEN_RS`，仓库 `models/` 已附带，与上游 v0.3.1 发行版逐字节相同）。

在 Python 中加载：

```python
import torch
net = torch.load('models/econ-v0.3.1-cond/net_254.pt', map_location='cpu', weights_only=True)['net']   # 1,620,866 个参数
```

## `econ-v0.3.0-cond`（历史 / 兼容）

### 文件

权重位于 `models/econ-v0.3.0-cond/`，Release [`econ-v0.3.0-cond`](https://github.com/jiyideshenke/alpha-ark-cond/releases/tag/econ-v0.3.0-cond) 中为同一组文件（旧 tag `kl05-final` 保留，指向 v0.3.0 时代的完整仓库快照）；校验和见 [`models/econ-v0.3.0-cond/SHA256SUMS`](models/econ-v0.3.0-cond/SHA256SUMS)。

| 文件 | 内容 | 大小 |
|---|---|---|
| `cur`、`cur.json` | `sh_env` 直接加载的导出格式和网络规格，必须成对使用 | 约 6.2 MB |
| `net_007.pt` | PyTorch 权重（`{'net': state_dict}`），第 8 轮 | 约 6.2 MB |
| `state.pt` | 训练状态（网络、优化器、轮次），可续训 | 约 18.6 MB |

### 训练

- 从官方 `econ-v0.3.0` 初始化，PPO 续训 8 轮，每轮 32 个条件 × 25 局 = 800 局，共 6,400 局；条件规格 `scripts/conditions.kl32x25.json`，共覆盖 256 个条件。
- KL-to-init 系数 0.5（上游默认 0.002），lr 3e-5，3 个 epoch，其余沿用 AlphaArk 默认值。
- 游戏数据为 `act3autochess@V3_1_1`（规程·序列Ⅰ 12-02 调整）；配套站位生成器为 `models/placement-v0.1.0.genrs`（AlphaArk v0.3.0 发行版原件）。

### 成绩

验收协议：3000 个条件 × 2 局 × 3 组固定种子（A/B/C）= 18,000 局，贪心决策，与 `econ-v0.3.0` 逐局配对，0 错误。

| 指标 | `econ-v0.3.0` | `econ-v0.3.0-cond` | 差 |
|---|---|---|---|
| R | 16.087 | 16.687 | **+0.600**（95% CI +0.486 ~ +0.714） |
| 突袭通过份额 | 0.854 | 0.874 | +2.0 pt |
| 隐藏核心份额 | 0.755 | 0.795 | +4.0 pt |
| 突袭前阵亡 | 0.131 | 0.114 | −1.7 pt |
| 逐局 | — | — | 3350 胜 / 2560 负 / 12090 平 |

- 按种子组：A +1.05、B −0.83、C +1.58。
- 按 loadout：`all_s3` +0.89、`rotate` +0.60、`default` +0.58、`all_s2` +0.54、`all_s1` +0.39。
- 按核心盟约：victoria +1.91、egir +1.58、kjerag +1.43、iberia +1.31、kazimierz +0.99；其余 5 个在 −0.29 到 −0.20 之间。
- 提升最大的策略：bond +4.68、jesica +4.59、pudd +4.51、treasure +4.16、sarkazb +3.80；回退最大的策略：ursus −4.15、yan −2.98、prepfin −2.94、clementia −2.93、random −2.76。

完整数据见 [`reports/econ-v0.3.0-cond/`](reports/econ-v0.3.0-cond/)：`FINAL-REPORT.md`（结论与其余 7 个配方对照）、`compare.json`（配对统计）、`summary.json`（逐组 / 逐条件汇总）、`tokens.json`（条件 token 一致性校验，0 处不符）、`training/`（每轮指标与条件）。

### 使用与兼容性

`econ-v0.3.0-cond` 配套 v0.3.0 时代代码（旧 tag `kl05-final`）与 `models/placement-v0.1.0.genrs`；main 的 v0.3.1 运行时默认针对 `econ-v0.3.1-cond` 验收，**不要混用**两代运行时设置。

```python
import torch
net = torch.load('models/econ-v0.3.0-cond/net_007.pt', map_location='cpu', weights_only=True)['net']   # 1,620,866 个参数
```

## 已知限制

- **`econ-v0.3.1-cond` 提升不均匀，最差条件组有显著回撤**：10/60 个 band、3/10 个核心显著低于基线，种子组 A 为负（−0.577）。按「整体优于基线且不以均值掩盖最差条件组」的严格要求，它不是完全达标；发布时如实披露这些弱点。
- **训练覆盖**：`econ-v0.3.1-cond` 的 375 轮课程覆盖全部 3000 个条件，但每个条件只训练 100 局；`econ-v0.3.0-cond` 只在 256 个条件上训练过。验收覆盖全部 3000 个条件不代表训练覆盖。
- **原模型主场**：`econ-v0.3.0-cond` 在复奏配默认 loadout 时与 `econ-v0.3.0` 同为满分 20.0，其余 4 套 loadout 平均 −0.83；在其权重上继续训练会退化（ΔR −0.325）。
- **单条件排名不可靠**：验收中每个条件只有 6 局。
- **引擎不完整**：部分机制（例如维多利亚 6 人时的装备分享 `items.lendItemEffects`）未移植；60 个策略的 Rust 实现做过启动与确定性检查，但未与 JS 参考环境做同种子全量对照。
- **运行时配套**：两个模型共用网络结构，但配套数据、规则开关与站位生成器不同，请按版本表使用，不要交叉混用。

## 许可

代码 GPL-3.0-or-later；模型权重与报告 CC BY-NC 4.0（署名、非商业）。两个模型分别派生自 CC BY-NC 4.0 的官方权重 `econ-v0.3.1` / `econ-v0.3.0`，不能改用允许商用的许可。非官方同人作品，与鹰角网络 / Yostar 无关；仅限学习研究，禁止任何商业或盈利使用。详见 [NOTICE.md](NOTICE.md)。
