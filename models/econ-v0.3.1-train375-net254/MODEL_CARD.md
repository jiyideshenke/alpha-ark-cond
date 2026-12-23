# econ-v0.3.1-train375-net254 · 模型卡

本机 RTX 4070 Laptop（8 GiB）在官方基线 `econ-v0.3.1` 之上，用 375 轮全条件 PPO 课程（8 条件 × 100 局/轮，KLC 0.5、LR 3e-5、3 epochs、MB 128、BF16、`ECON_DIY=1`）训练得到的第 254 轮快照（`net_254.pt`）。课程 iter 0–374 全部完成、全程 err 0；`net_254` 经本地快速选优与 18,000 局正式分条件验收后选定。

## 文件

| 文件 | 内容 | 大小 |
|---|---|---|
| `cur`、`cur.json` | `sh_env` / `live/server.mjs` 直接加载的导出格式（与 `models/kl05-final/` 相同网络规格：d128、3 层、4 heads、dyn 92） | 6.2 MB |
| `net_254.pt` | PyTorch 快照（`{'net': state_dict}`），第 254 轮 | 6.2 MB |
| `SHA256SUMS` | 上述文件的 SHA-256 | — |

## 正式验收（18,000 局逐局配对，基线 `models/kl05-final` 之外以官方 `econ-v0.3.1` 为基线）

协议：`scripts/conditions.formal.json` 的 3000 条件（60 bands × 5 loadouts × 10 cores，每条件 2 局）× 种子组 A/B/C（9200000/10200000/11200000），greedy、`SH_CORE_CHOICE=off`、六个隐藏核心等权、`ECON_DIY=1`；两候选各 18,000 局、0 错误。

| 指标 | econ-v0.3.1 基线 | net_254 | 变化 |
|---|---|---|---|
| R 均值 | 17.529 | 18.168 | **+0.639**（95% CI +0.545 ~ +0.733） |
| 逐局胜/负/平 | — | — | 3220 / 2490 / 12290 |
| dead 率 | 0.0569 | **0.0322** | -0.0247（约减半） |
| fa / hc | 0.9237 / 0.8292 | 0.9557 / 0.8611 | +0.032 / +0.032 |
| dmg 均值 | 390.45 | 381.48 | -8.97 |

按种子组 ΔR：A -0.577、B +0.620、C +1.874。按 loadout：rotate +0.425、all_s3 +0.577、all_s2 +0.601、default +0.758、all_s1 +0.835（全部显著为正）。

### 最差条件组（均值不能掩盖的回撤，如实披露）

- **10/60 band 显著低于基线**：band_cannot -1.86、band_high -1.67、band_prepfin -1.07、band_siracusa -1.05、band_equipment -1.01、band_copy -0.96、band_smith -0.95、band_sarkazb -0.78、band_kjerag -0.68、band_upgrade -0.66（共 18 个 band 为负；32 个 band 显著高于基线）。
- **3/10 核心显著低于基线**：yanShip -0.588、siracusaShip -0.587、ursusShip -0.345（kazimierzShip +1.87、kjeragShip +1.87、iberiaShip +1.84 等显著提升）。
- 3000 条件：1626 正 / 1076 负 / 298 平；最差单条件 -6.67（每条件 6 局，噪声较大）。
- 对比候选 `net_239`：ΔR +0.011（CI 跨 0）、19/60 band 显著退化，未采用。

## 使用

```bash
scripts/run_condition.sh band_bonus lethaniaShip default 20 9200000 8 models/econ-v0.3.1-train375-net254/cur
node live/server.mjs --port 8787 --net models/econ-v0.3.1-train375-net254/cur
```

客户端 `client/` 的“发现工作区模型”会自动扫描 `models/` 下的此目录。

校验：

```bash
cd models/econ-v0.3.1-train375-net254 && sha256sum -c SHA256SUMS
```

## 许可

代码 GPL-3.0-or-later；模型权重与报告 CC BY-NC 4.0（署名、非商业）。非官方同人作品，与鹰角网络/Yostar 无关；仅限学习研究，禁止任何商业或盈利使用。
