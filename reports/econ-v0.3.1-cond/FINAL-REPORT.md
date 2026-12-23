# econ-v0.3.1-cond 正式分条件验收报告（18,000 局）

日期：2026-12-23
候选：`net_254`（`models/econ-v0.3.1-cond/net_254.pt`，已导出为 sh_env 格式 `models/econ-v0.3.1-cond`）
基线：官方 `models/econ-v0.3.1`（`scripts/get_models.sh` 下载到 `models/econ-v0.3.1`）

## 协议
- 规格：`scripts/conditions.formal.json`：60 bands × 5 loadouts × 10 cores = 3000 条件，每条件 2 局
- 种子组：A=9200000、B=10200000、C=11200000；合计 18,000 局/候选
- 决策与环境：greedy、`SH_CORE_CHOICE=off`、六个隐藏核心等权（boss_8/9/10/14/15/16）、`SH_LITE=0 SH_TOK=1 SH_MAP_FEAT=1 SH_BOSSES=1`、`ECON_DIY=1`、`SH_REAL_FIXES=all` 等（与 `scripts/acceptance.sh` / `train_env.sh` 一致）
- 工具：`scripts/acceptance.sh`（逐条件直连 sh_env；也可用 `multi_condition.py`），汇总 `summarize_conditions.py`，配对对比 `compare_condition_runs.py`
- 结果：两候选均 18,000 局、0 错误；逐局按 (run, band, core, loadout, seed) 配对

## 总体（18,000 对）
| 指标 | 基线 | net_254 | 变化 |
|---|---|---|---|
| R 均值 | 17.529 | 18.168 | **+0.639**，95% CI [+0.545, +0.733] |
| 逐局胜/负/平 | — | — | 3220 / 2490 / 12290 |
| dead 率 | 0.0569 | 0.0322 | **-0.0247（约减半）** |
| fa | 0.9237 | 0.9557 | +0.0320 |
| hc | 0.8292 | 0.8611 | +0.0319 |
| dmg 均值 | 390.45 | 381.48 | -8.97 |

## 按种子组
| 种子组 | 基线 R | net_254 R | 配对 ΔR | 基线 dead | net_254 dead |
|---|---|---|---|---|---|
| A (9200000) | 19.544 | 18.967 | **-0.577** | 0.007 | 0.016 |
| B (10200000) | 18.524 | 19.144 | +0.620 | 0.017 | 0.005 |
| C (11200000) | 14.519 | 16.393 | +1.874 | 0.147 | 0.076 |

注意：总体增益主要来自 C 组与 B 组，**A 组 net_254 反而低于基线 0.58**。

## 按主核心（各 1800 局）
| 核心 | 配对 ΔR | 95% CI | 胜/负 |
|---|---|---|---|
| yanShip | **-0.588** | [-0.857, -0.320] | 260/312 |
| siracusaShip | **-0.587** | [-0.855, -0.320] | 264/312 |
| ursusShip | **-0.345** | [-0.599, -0.092] | 258/286 |
| lethaniaShip | -0.138 | [-0.407, +0.131] | 228/235 |
| sargonShip | +0.105 | [-0.148, +0.359] | 226/209 |
| victoriaShip | +1.167 | [+0.832, +1.501] | 406/303 |
| egirShip | +1.200 | [+0.899, +1.502] | 306/189 |
| iberiaShip | +1.839 | [+1.498, +2.179] | 496/286 |
| kjeragShip | +1.866 | [+1.555, +2.178] | 384/186 |
| kazimierzShip | +1.872 | [+1.564, +2.180] | 392/172 |

**3 个核心显著低于基线**（yanShip、siracusaShip、ursusShip），3 个核心显著高于基线。

## 按 loadout（各 3600 局）
| loadout | 配对 ΔR | 95% CI |
|---|---|---|
| rotate | +0.425 | [+0.207, +0.642] |
| all_s3 | +0.577 | [+0.361, +0.792] |
| all_s2 | +0.601 | [+0.404, +0.797] |
| default | +0.758 | [+0.536, +0.979] |
| all_s1 | +0.835 | [+0.641, +1.028] |

5 个 loadout 全部显著为正。

## 按 band（60 个，各 300 局）
- 显著高于基线（CI 下界>0）：**32** 个；显著低于基线（CI 上界<0）：**10** 个；ΔR<0 共 18 个
- **显著退化的 10 个 band**：

| band | 配对 ΔR | 95% CI | 胜/负 |
|---|---|---|---|
| band_cannot | **-1.863** | [-2.382, -1.345] | 15/70 |
| band_high | **-1.670** | [-2.414, -0.925] | 40/65 |
| band_prepfin | **-1.072** | [-1.786, -0.359] | 40/70 |
| band_siracusa | **-1.054** | [-1.663, -0.445] | 20/45 |
| band_equipment | **-1.008** | [-1.610, -0.405] | 35/45 |
| band_copy | **-0.963** | [-1.741, -0.185] | 35/50 |
| band_smith | **-0.950** | [-1.459, -0.441] | 15/50 |
| band_sarkazb | **-0.784** | [-1.350, -0.218] | 60/60 |
| band_kjerag | **-0.675** | [-1.148, -0.202] | 30/40 |
| band_upgrade | **-0.656** | [-1.277, -0.035] | 15/55 |

- 提升最大的 band：band_mech +3.28、band_gain +3.19、band_transfer +2.74、band_takecare +2.62、band_weakness +2.48、band_mess +2.38、band_pith +2.37、band_evolve +1.90

## 按条件（3000 个，各 6 局）
- ΔR>0：1626 个；ΔR<0：1076 个；ΔR=0：298 个
- 最差条件（n=6，噪声大）：band_harold|yanShip|default -6.67、band_mlynar|siracusaShip|default -6.67、band_mlynar|yanShip|default -6.67、band_copy|siracusaShip|default -6.58、band_copy|victoriaShip|default -6.58、band_copy|yanShip|default -6.58 等

## 结论
1. **整体显著优于基线**：18,000 局配对 ΔR +0.639（CI [+0.545,+0.733]），dead 率 0.057→0.032（约减半），fa/hc 提升，5 个 loadout 全正。
2. **但均值确实掩盖了最差条件组**：10/60 个 band 显著低于基线（最差 band_cannot -1.86、band_high -1.67），3/10 个核心显著低于基线（yanShip、siracusaShip 约 -0.59，ursusShip -0.35），且种子组 A 为负（-0.577）。
3. 因此按“整体优于基线且不以均值掩盖最差条件组”的严格要求，**net_254 目前不算完全达标**：整体达标、最差组未达标，需要决定是再验 net_239、针对弱组定向补训/调参，还是接受带已知回撤的版本并如实记录。

## 产物
- `runs/formal_conditions/v031-baseline/{A,B,C}/games.json` 与 `runs/formal_conditions/econ-v0.3.1-cond/{A,B,C}/games.json`（各 6000 局）
- `compare.json`（18,000 对完整配对统计，含 by_band/by_core/by_loadout/by_condition、regressions_worst、improvements_best）
- `summary.json`（本模型 A/B/C 分组汇总）、`summary-baseline.json`（官方基线）
- 训练日志：`training/log.txt`、`training/cond_log.jsonl`
