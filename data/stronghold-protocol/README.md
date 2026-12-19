# 随附的游戏数据

`act3autochess-v3_1_1/` 是游戏数据版本 `act3autochess@V3_1_1`（规程·序列Ⅰ 12-02 调整）：16 个 JSON，Rust 引擎运行时读取的全部游戏数据。

## 来源

- 这套数据是上游 AlphaArk 用它的 `data/sp-data.patch` 加到同人复刻版 [Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol)
  里的：固定版本 `3af8a38`（`data/upstream.env` 里的 `SP_COMMIT`）里没有 `act3autochess-v3_1_1` 这个目录。数据取自官方数据表，
  用复刻版自己的版本工具生成（见 AlphaArk 的 README「对复刻版的修改」）。
- `scripts/fetch_upstream.sh` 把 `sp-data.patch` 和 `sp-code.patch` 打到复刻版上，得到 `third_party/Stronghold-Protocol/data/versions/act3autochess-v3_1_1/`。
  这里放的就是那 16 个文件，内容相同；只有 `tuning.json` 的换行符不同（这里是 LF、末尾没有换行符，补丁生成的是 CRLF），JSON 内容一样。
  引擎只读取这一个目录，所以有了这份副本，运行和评估都不需要再拉取复刻版。
- 文件：`backups.json`、`bands.json`、`bonds.json`、`bosses.json`、`chess.json`、`choices.json`、`config.json`、`effects.json`、
  `enemies.json`、`factions.json`、`garrisons.json`、`items.json`、`stages.json`、`tokens.json`、`tuning.json`、`waves.json`

## 怎么用

`env.sh` 把 `SH_DATA_DIR` 指到这里。想用别的数据时，把 `SH_DATA_DIR` 设成另一个含有这 16 个文件的目录。
重新生成 loadout 的数据表和模拟数据（`scripts/loadouts/generate_loadouts.py`）、JS 参考环境需要复刻版的代码，那才要运行 `scripts/fetch_upstream.sh`。

数据更新后，先确认 `scripts/loadouts/validate_strategy_data.py` 通过，再重新生成 tables 和 simdata，并重新做模型验收。

## 许可

这些文件是对游戏数据的整理，来自 AlphaArk 的补丁；游戏数据本身的权利归原权利人，见 [NOTICE.md](../../NOTICE.md)。
