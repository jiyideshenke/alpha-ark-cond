# AlphaArk 通用条件模型 — 最终训练与分条件验收报告

日期：2026-12-18
最终交付模型：**KLC=0.5、32 条件×25 局随机课程、8 轮、初始化 v0.3.0**
（本报告只描述最终权重与验证结果；早期失败配方在 §5 对照中列出）

## 1. 最终结果

- 正式验收：`conditions.formal.json` 全 3000 条件 × 2 局 × A/B/C 三 seed = **18,000 局，0 错误**。
- 总体：R **16.087 → 16.687**，配对 **ΔR +0.600**（95% CI **+0.486 ~ +0.714**），胜/负/平 **3350 / 2560 / 12090**。
- 风险指标改善：dead **0.131 → 0.114**，fa **0.854 → 0.874**，hc **0.755 → 0.795**，平均伤害 **318.25 → 325.58**。
- 分 run：A **+1.05**（17.53→18.57）、B **−0.83**（19.08→18.26）、C **+1.58**（11.65→13.23）。
- 分主盟约（每 1800 对）：egir **+1.58**、victoria **+1.91**、kjerag **+1.43**、iberia **+1.31**、kazimierz **+0.99**；lethania −0.29、sargon −0.27、siracusa −0.24、ursus −0.20、yan −0.23。
- 分 loadout：all_s3 +0.89、rotate +0.60、default +0.58、all_s2 +0.54、all_s1 +0.39（全部为正）。
- 验证：token 检查 **0 mismatch**，三 seed 每个请求核心盟约 **600/600 局命中（100%）**。

### 策略/条件亮点与风险
- 提升最大的 band：bond +4.68、jesica +4.59、pudd +4.51、treasure +4.16、sarkazb +3.80、fang +3.46。
- 回退最大的 band：ursus −4.15、yan −2.98、prepfin −2.94、clementia −2.93、random −2.76。
- 最差条件组：`band_yan|kazimierzShip|all_s2` −9.58、`band_yan|iberiaShip|all_s2` −9.07、`band_yan|iberiaShip|rotate` −9.07、`band_yan|kazimierzShip|rotate` −9.07、`band_clementia|iberiaShip|all_s1` −8.93。
- 最好条件组：`band_pudd|victoriaShip|all_s3` +10.57、`band_yan2|kazimierzShip|all_s3` +10.18、`band_jesica|iberiaShip|default` +9.78、`band_damaztic|iberiaShip|all_s1` +9.24、`band_sarkazb|kazimierzShip|all_s1` +9.17。
- **不能只用 +0.600 的总体均值**：仍有策略/条件组明显回退，尤其是高基线 band 与 yan/ursus 系；这是后续课程/BC 的主要目标。

## 2. 最终权重与用法

- `models/econ-v0.3.0-cond/cur`（sh_env 导出格式，6,483,464 B）
- `models/econ-v0.3.0-cond/cur.json`（网络规格，2,982 B）
- `models/econ-v0.3.0-cond/state.pt`（训练状态，19,518,554 B，可续训）
- `models/econ-v0.3.0-cond/net_007.pt`（第 8 轮 torch state_dict，6,506,567 B）

用法（在仓库根目录；`models/econ-v0.3.0-cond/` 下是同一组文件）：
```bash
scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8                        # 单个条件
scripts/acceptance.sh models/econ-v0.3.0-cond/cur econ-v0.3.0-cond scripts/conditions.formal.json 8     # 3000 个条件的正式验收
python training/econ/full/attn/ppo_attn.py models/econ-v0.3.0-cond/state.pt runs/<new_run> <iters> <games> <jobs>   # 续训
```

## 3. 训练配方与规模

- 条件：`scripts/conditions.kl32x25.json`，每轮 32 个条件 × 25 局 = 800 局；8 轮共 **6,400 局**。
- 初始化：`models/econ-v0.3.0.pt`（v0.3.0 基线）。
- 优化：默认 LR 3e-5、EPOCHS=3、**KLC=0.5**（强 KL 锚定初始策略），条件按固定 seed 170000000 的随机排列选取。
- 训练日志：每轮 0 错误；最终 `klBC` 约 0.019（8 轮），策略漂移被明显抑制。
- 训练条件覆盖 256 个条件槽（32×8），不是 3000 条件全量重复；正式验收另覆盖全部 3000 条件 × 3 seed。

## 3.1 长课程的状态

云上训练实例已到期，375 轮的全量课程没有跑完；本模型已定稿。

## 4. 为什么选这个 checkpoint

在 KLC=0.5 的 8 轮 checkpoint 上继续训练 8 轮（`cond-kl5-cont`）虽然训练本身 0 错误，但 18,000 局验收 **ΔR −0.325**（CI −0.439~−0.210），A +1.99 / B −0.15 / C −2.81。说明**继续更新会破坏已获得的收益**，因此最终交付停在 8 轮 KLC5 checkpoint，而不是更长训练。

## 5. 对照过的配方（同一 18,000 局协议）

| 配方 | 总体 ΔR | 说明 |
|---|---:|---|
| **KLC5 8 轮（最终）** | **+0.600** | 32×25，KLC0.5，LR3e-5，EPOCHS3 |
| 低步长 iter1 | +0.112 | 32×25，LR1e-5，KLC0.05，EPOCHS1；仅 1 次更新 |
| 低步长 4 轮 | −0.239 | 同一低步长配方 |
| KL8 iter3 | −0.290 | KLC0.02、32×25 |
| KL8 8 轮 | −0.505 | KLC0.02 |
| 16 轮 pilot | −0.543 | 8×100，KLC0.002 |
| 大批量低步长 8 轮 | −1.129 | 32×50，LR1e-5/KLC0.05/EPOCHS1 |
| KLC5 再延伸 8 轮 | −0.325 | 从最终 checkpoint 继续，反而退化 |

结论：**KLC=0.5 的强锚定 + 8 轮短课程是当前唯一整体正收益的配方**；低 KL 或无锚定的长训练会趋平。

## 6. 已知限制与下一步

1. 训练只覆盖 256 个条件槽，不是 3000 条件全量；正式验收覆盖全部 3000，不代表训练已覆盖全部。
2. 最差条件组仍显著回退（yan/ursus/clementia/random 等），下一步应按策略/核心分层重采样，或对最差组做加权课程。
3. 继续 PPO 会破坏收益；若要扩大训练，应先做 checkpoint 选择/验证集，并可能引入 BC/教师数据，而不是增加轮数。
4. 引擎仍有 `items.lendItemEffects` 未移植（维多利亚 6 人装备分享路径），影响相关条件的一致性。
5. 训练在 CPU 集群（KLC5 原 run）与云上 GPU 实例上验证；云上的重复训练/延伸用于确认配方可复现与边界，不改变最终选型。

## 7. 交付文件

随仓库发布的是 `models/econ-v0.3.0-cond/` 和 `reports/econ-v0.3.0-cond/` 里的文件；下面其余路径是训练机上的目录。

- 权重/状态：`cur`、`cur.json`、`state.pt`、`net_007.pt`
- 验收：`summary.json`（18,000 局汇总）、`compare.json`（与 v0.3.0 基线配对）、`tokens.json`（token 校验）
- 训练：`log.txt`、`cond_log.jsonl`
- 基线：`artifacts/baseline-conditions/v03-baseline-cond-summary.json`
- 其他实验对照：`artifacts/cond-lowstep`、`artifacts/cond-lowstep-big`、`artifacts/cond-kl8`、`artifacts/cond-kl5-cont`

原始 rollout（`runs/formal_conditions/cond-kl5-verify/`）和 KLC5 的训练 run（`runs/cond-kl5-32x25/`）留在训练机上，没有随仓库发布。
