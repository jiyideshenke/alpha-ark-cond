# NOTICE

## 非官方作品

本项目是玩家自制的非官方同人作品，与上海鹰角网络科技有限公司（Hypergryph）、Yostar 及其关联方没有任何关系，未获其授权或认可。
《明日方舟》及「卫戍协议」相关的名称、角色、文本与数据，版权归原权利人所有。

## 与上游 AlphaArk 的关系

本仓库是 [AlphaArk](https://github.com/Archettto/alpha-ark)（作者 Archettto，贡献者 lucy1405）的分支。引擎、训练代码、数据与默认站位生成器已对齐上游 **v0.3.1**；更早的分支历史基于上游 `393a6ca`（v0.3.0 之后）。

在上游提交历史之上，本仓库保留了「通用条件模型」的改动，并新增了实机与客户端相关目录：

- 60 个策略的引擎移植、条件 token、多条件采集与训练（`training/econ/full/attn/multi_condition.py`）、技能 loadout 及其生成数据、按条件验收的工具；
- 由这些改动训练出的两个模型：`econ-v0.3.1-cond`（旧名 `econ-v0.3.1-train375-net254`，基于 `econ-v0.3.1`）与 `econ-v0.3.0-cond`（旧名 `kl05-final`，基于 `econ-v0.3.0`）；
- `live/`、`live-exec/`、`client/`、`docker/` 等本分支新增的实机与客户端工具。

引擎、网络结构、token 化、PPO 训练流程与站位生成器均来自 AlphaArk。

## 许可一览

### 代码（GPL-3.0-or-later，见 [LICENSE](LICENSE)）

`engine/`、`training/`、`scripts/`、`live/`、`live-exec/`、`client/`、`docker/` 中的源码，包括上游 AlphaArk 与本分支新增的部分。引擎移植自 GPL-3.0-or-later 的 Stronghold-Protocol，属于其衍生作品。

### 模型权重、模型卡与报告（CC BY-NC 4.0，见 [LICENSE-CC-BY-NC-4.0.txt](LICENSE-CC-BY-NC-4.0.txt)）

- `models/econ-v0.3.1-cond/`（与 Release `econ-v0.3.1-cond` 的 `cur`、`cur.json`、`net_254.pt`、`MODEL_CARD.md` 相同）；
- `models/econ-v0.3.0-cond/`（与 Release `econ-v0.3.0-cond` 的 `cur`、`cur.json`、`net_007.pt`、`state.pt` 相同）；
- 站位生成器 `models/placement-v0.2.0.genrs`、`models/placement-v0.1.0.genrs`；
- `MODEL.md`、`reports/`、`models/econ-v0.3.1-cond/MODEL_CARD.md`。

`econ-v0.3.1-cond` 由 AlphaArk 的 `econ-v0.3.1`（CC BY-NC 4.0）续训得到，`econ-v0.3.0-cond` 由其 `econ-v0.3.0`（CC BY-NC 4.0）续训得到，因此两个模型都只能以 CC BY-NC 4.0 发布，不能改用允许商用的许可。

`placement-v0.2.0.genrs` 是 AlphaArk v0.3.1 发行版中的站位生成器原件（CC BY-NC 4.0，作者 Archettto），运行 `econ-v0.3.1-cond` 必须有它；`placement-v0.1.0.genrs` 是 AlphaArk v0.3.0 发行版中的原件，配套 `econ-v0.3.0-cond` 与旧 tag `kl05-final`。两份文件均随仓库附带，字节与对应上游发行版相同。

### 游戏数据及衍生物（版权归原权利人，不适用以上许可证）

包括：`data/stronghold-protocol/` 下随附的复刻版版本数据；`data/` 下其余的模拟数据、装备与自选池、技能 loadout 及其生成的数据表（`data/loadouts/`）、对上游数据的补丁；`engine/` 下的数据表；`training/econ/` 下的数值表；`training/econ/full/enemy_buffs_single20.json` 与 `enemy_buffs_multi_abyss.json`（按实机每回合敌人增益整理的数值）。

## 上游与外部项目

- **AlphaArk**（[GitHub](https://github.com/Archettto/alpha-ark)，GPL-3.0-or-later）：本仓库代码与基线权重的基础。
- **Stronghold-Protocol**（[GitHub](https://github.com/sganggs/Stronghold-Protocol)，GPL-3.0-or-later）：规则实现、数据格式与战斗模拟的来源。上游 AlphaArk 不包含其代码和数据，由 `scripts/fetch_upstream.sh` 按 `data/upstream.env` 的固定版本（`3af8a38`）拉取，再应用 `data/sp-data.patch`（V3_1_1 数据）与 `data/sp-code.patch`（V3_1_1 所需的代码改动）。
  - 本仓库沿用这一做法，唯一不同是：Rust 引擎只读取其中的 `data/versions/act3autochess-v3_1_1`（16 个 JSON）。为使克隆后无需拉取完整复刻版即可运行，仓库把这 16 个打好补丁的文件附带在 `data/stronghold-protocol/act3autochess-v3_1_1/`，内容与 `scripts/fetch_upstream.sh` 的结果相同（仅 `tuning.json` 换行符不同），来源见 [data/stronghold-protocol/README.md](data/stronghold-protocol/README.md)。
  - 它们是对游戏数据的整理，权利归原权利人；两个补丁分别适用上游 GPL 许可与上述游戏数据条款。
- **GarrisonFarm**（[GitHub](https://github.com/UnknownGlyph/GarrisonFarm)）：JS 参考环境使用其 `garrison_sim`。该项目没有许可证文件，本仓库不包含它的任何文件，仅在运行 `scripts/fetch_upstream.sh --garrisonfarm` 时从原仓库拉取。
- **外部实机工具**：`client/` 只读解析 `arknights-live` 生成的记录文件（`records/*.jsonl`）中的摘要字段，不包含也不分发其代码；`live-exec/` 通过外部接力通道（例如 bombomdragon/arknights-stronghold-hub）与执行器协作，不包含其代码。该 hub 同样没有许可证，仅限本地个人使用，请勿再分发。

## 使用限制

仅供学习交流与个人非商业使用，严禁任何形式的盈利（售卖、付费分发、收费服务、广告变现等）。

实机自动化违反游戏用户协议，存在封号风险。本项目按「现状」提供，不提供任何担保，使用风险自负。

权利人如认为本项目侵犯其权益，请通过 Issue 联系，我们会立即删除相关内容。
