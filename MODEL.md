# 模型卡 · AlphaArk 通用条件模型 `kl05-final`

在 [AlphaArk](https://github.com/Archettto/alpha-ark) 的 `econ-v0.3.0` 上续训得到的注意力经济模型。原模型只会打「复奏」一个策略，技能是写死的；这个模型用**一个网络**适配 60 个策略 × 5 套技能/模组 loadout × 10 个核心盟约组（共 3000 个条件）。技能由外部 loadout 指定，模型不在局内选技能。

> 运行方法见 [README · 快速开始](README.md#快速开始)。
>
> 权重和报告以 [CC BY-NC 4.0](LICENSE-CC-BY-NC-4.0.txt) 发布，与上游 AlphaArk 的权重相同：署名、非商用。非官方同人作品，与鹰角网络、Yostar 无关，详见 [NOTICE.md](NOTICE.md)。

## 文件

权重在仓库的 `models/kl05-final/` 里，[Releases](https://github.com/jiyideshenke/alpha-ark-cond/releases) 的 `kl05-final` 里是同一组文件，校验和见 [SHA256SUMS](SHA256SUMS)。

| 文件 | 内容 | 大小 |
|---|---|---|
| `cur`、`cur.json` | `sh_env` 直接加载的导出格式和网络规格，必须成对使用 | 6.2 MB |
| `net_007.pt` | PyTorch 权重（`{'net': state_dict}`），第 8 轮 | 6.2 MB |
| `state.pt` | 训练状态（网络、优化器、轮次），可续训 | 18.6 MB |

## 模型

| 项 | 值 |
|---|---|
| 网络 | 3 层 Transformer（d 128、4 头、FFN 512，pre-norm）+ 候选 pointer cross-attention；value 头吃 global token 和 unit token 的均值 |
| 参数量 | 1,620,866（`econ-v0.3.0` 是 1,088,898，多出来的全部是新增的嵌入行） |
| token | 每次决策 1 个 global、最多 20 个 unit、5 个 shop、26 个 bond、最多 6 个 item；int 列 17 个，float 列 32 个 |
| 与 v0.3.0 的关系 | 在 12 个 int 列之后追加 5 列、6 个嵌入段。旧行权重不动，所以训练前的输出与 v0.3.0 完全一致（`scripts/test_condition_compat.py`） |

追加的 int 列：

| token | 列 | 内容 |
|---|---|---|
| global | 12 | 策略编号（全部 61 个策略按 id 排序后的序号 + 1） |
| global | 13 | 核心盟约组掩码（10 个核心盟约的位掩码） |
| global | 14 | loadout 编号（`SH_LOADOUT_ID`，0–1023） |
| global | 15、16 | loadout 文件哈希的两段 |
| unit、shop | 12 | 技能序号 + 1 |
| unit、shop | 13 | 模组 id 的哈希 |

## 成绩

验收协议：3000 个条件 × 2 局 × 3 个固定种子（A/B/C）= **18,000 局**，贪心决策，与 `econ-v0.3.0` 逐局配对，0 错误。R = 10 ×（突袭份额 + 隐藏核心份额），满分 20。

| 指标 | econ-v0.3.0 | kl05-final | 差 |
|---|---|---|---|
| R | 16.087 | 16.687 | **+0.600**（95% CI +0.486 ~ +0.714） |
| 突袭通过份额 | 0.854 | 0.874 | +2.0 pt |
| 隐藏核心份额 | 0.755 | 0.795 | +4.0 pt |
| 突袭前阵亡 | 0.131 | 0.114 | −1.7 pt |
| 逐局 | | | 3350 胜 / 2560 负 / 12090 平 |

- 按种子组：A +1.05、B −0.83、C +1.58。
- 按 loadout：all_s3 +0.89、rotate +0.60、default +0.58、all_s2 +0.54、all_s1 +0.39。
- 按核心盟约：victoria +1.91、egir +1.58、kjerag +1.43、iberia +1.31、kazimierz +0.99；其余 5 个在 −0.29 到 −0.20 之间。
- 提升最大的策略：bond +4.68、jesica +4.59、pudd +4.51、treasure +4.16、sarkazb +3.80。
- 回退最大的策略：ursus −4.15、yan −2.98、prepfin −2.94、clementia −2.93、random −2.76。

完整数据在 [`reports/kl05-final/`](reports/kl05-final/)：

| 文件 | 内容 |
|---|---|
| `FINAL-REPORT.md` | 结论和与其余 7 个配方的对照 |
| `compare.json` | 按种子组、策略、核心盟约、loadout 分组的配对结果 |
| `summary.json` | 逐组、逐条件汇总和最差组 |
| `tokens.json` | 条件 token 与请求条件的一致性校验，0 处不符 |
| `training/log.txt`、`training/cond_log.jsonl` | 每轮训练指标和每轮抽到的条件 |

报告里的路径已改成仓库里的路径，训练机上的目录路径替换为 `$HOME`。

## 训练配方

- 初始化 `econ-v0.3.0`，PPO 续训 8 轮，每轮 32 个条件 × 25 局 = 800 局，共 6,400 局。
- KL-to-init 系数 0.5（上游默认 0.002），lr 3e-5，3 个 epoch，其余沿用 AlphaArk 的默认值。
- 每轮的条件按固定种子（170000000）的随机排列抽取，8 轮共覆盖 3000 个条件里的 256 个。条件规格是 [`scripts/conditions.kl32x25.json`](scripts/conditions.kl32x25.json)。
- 引擎是本仓库的源码（AlphaArk `393a6ca` 加通用条件模型的改动）。验收时用的是从它编出的静态二进制，SHA-256 以 `99d01846d6298d8b` 开头；用现在的源码在 Linux 上重新编译后重放验收里的条件，结果与上表的数据一致（见 README 的「从零验证」）。
- 游戏数据是 `act3autochess@V3_1_1`（规程·序列Ⅰ 12-02 调整）；上游 [Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol) 固定在 `3af8a38`，加 AlphaArk 的两个补丁。

## 已知限制

- **只在 256 个条件上训练过。** 验收覆盖了全部 3000 个条件，不代表训练覆盖。
- **提升不均匀。** 基线弱的策略（R < 16）平均 +1.80，基线强的策略（R ≥ 16）平均 −0.32。B 组（关键盟约被禁）整体退化。「任何条件组不得显著退化」这条验收线没有达到。
- **在原模型的主场没有超过它。** 复奏配默认 loadout 时两者都是满分 20.0；复奏配其余 4 套 loadout 时平均 −0.83。
- **继续训练会退化。** 在这个权重上再训 8 轮，ΔR −0.325。KL 锚定更弱或轮数更多的配方都是负的，见 `FINAL-REPORT.md` 第 5 节。
- **单条件的排名不可靠。** 每个条件在验收里只有 6 局。
- **引擎不完整。** 维多利亚 6 人时的装备分享（`items.lendItemEffects`）没有移植。60 个策略的 Rust 实现做过启动和确定性检查，但没有和 JS 参考环境做同种子对照。
- **没有并入上游 v0.3.1。** 本仓库基于 v0.3.0 之后的 `393a6ca`。不要和上游 v0.3.1 起的引擎混用：那一版改了引擎、默认站位生成器和配装。

## 使用

```bash
scripts/run_condition.sh <策略> <核心盟约组> <loadout> <局数> <起始种子> <线程数>
```

例如 `scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8`。引擎的用法和 AlphaArk 相同：`sh_env <out> policy <games> <seed0> <net> [greedy] [jobs]`，`<net>` 指向 `models/kl05-final/cur`。条件通过环境变量指定，一个条件一个进程：

| 变量 | 内容 |
|---|---|
| `ECON_BAND` | 策略 id，例如 `band_bonus`（复奏） |
| `SH_CORE_GROUP` | 核心盟约组 |
| `SH_LOADOUT`、`SH_LOADOUT_ID` | loadout 文件和它的编号（default 0、all_s1 1、all_s2 2、all_s3 3、rotate 4） |
| `SH_TABLES`、`SH_SIMDATA` | 与 loadout 配套的 tables 和 simdata |

还必须带站位生成器 `placement-v0.1.0.genrs`（`ECON_GEN_RS`），在 `models/` 里，是 [AlphaArk v0.3.0](https://github.com/Archettto/alpha-ark/releases/tag/v0.3.0) 发行版的原件。

在 Python 里加载：

```python
import torch
net = torch.load("models/kl05-final/net_007.pt", map_location="cpu", weights_only=True)["net"]   # 69 个张量，1,620,866 个参数
```
