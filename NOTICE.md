# NOTICE

## 非官方作品

本项目是玩家自制的非官方同人作品，与上海鹰角网络科技有限公司（Hypergryph）、Yostar 及其关联方没有任何关系，未获其授权或认可。
《明日方舟》及「卫戍协议」相关的名称、角色、文本与数据，版权归原权利人所有。

## 本仓库与上游 AlphaArk 的关系

本仓库是 [AlphaArk](https://github.com/Archettto/alpha-ark)（作者 Archettto，贡献者 lucy1405）的分支，基于它的 `393a6ca`（v0.3.0 之后第 3 个提交），
在上游的提交历史之上加了「通用条件模型」的改动：60 个策略的引擎移植、条件 token、多条件采集与训练（`training/econ/full/attn/multi_condition.py`）、
技能 loadout 及其生成的数据、按条件验收的工具，以及用这些改动训练出的模型 `kl05-final`。
引擎、网络结构、token 化、PPO 训练流程和站位生成器都来自 AlphaArk。

## 各部分的许可

| 内容 | 许可 |
|---|---|
| 代码：`engine/`、`training/`、`scripts/` 中的源码（上游 AlphaArk 的和本分支加的） | GPL-3.0-or-later，见 [LICENSE](LICENSE) |
| 模型权重：`models/kl05-final/`（与 Releases 里的 `cur`、`cur.json`、`net_007.pt`、`state.pt` 相同）和 `models/placement-v0.1.0.genrs`；模型卡与评估报告（`MODEL.md`、`reports/`） | CC BY-NC 4.0 |
| 游戏数据及由其生成的数据：`data/stronghold-protocol/` 下随附的复刻版版本数据；`data/` 下其余的模拟数据、装备与自选池、技能 loadout 及其生成的数据表（`data/loadouts/`）、对上游数据的补丁；`engine/` 下的数据表；`training/econ/` 下的数值表；`training/econ/full/enemy_buffs_single20.json` 和 `enemy_buffs_multi_abyss.json`（按实机每回合敌人增益整理的数值） | 不适用以上任何许可，版权归原权利人 |

`kl05-final` 由 AlphaArk 的 `econ-v0.3.0`（CC BY-NC 4.0）续训得到，所以也只能以 CC BY-NC 4.0 发布，不能改用允许商用的许可。
`placement-v0.1.0.genrs` 是 AlphaArk v0.3.0 发行版里的站位生成器原件（CC BY-NC 4.0，作者 Archettto），运行 `kl05-final` 必须有它，所以随仓库附带了一份，字节与上游发行版相同。

## 上游项目

- **AlphaArk**（https://github.com/Archettto/alpha-ark，GPL-3.0-or-later）：本仓库代码的基础，见上一节。
- **Stronghold-Protocol**（https://github.com/sganggs/Stronghold-Protocol，GPL-3.0-or-later）：本项目的规则实现、数据格式和战斗模拟移植自它。
  上游 AlphaArk 的仓库不包含它的代码和数据，由 `scripts/fetch_upstream.sh` 按 `data/upstream.env` 里的固定版本拉取，再打上
  `data/sp-data.patch`（V3_1_1 数据）和 `data/sp-code.patch`（V3_1_1 需要的代码改动）。本仓库沿用这一做法。
  不同之处只有一处：Rust 引擎只读取其中的 `data/versions/act3autochess-v3_1_1`（16 个 JSON）。这套 V3_1_1 数据就是上面的 `data/sp-data.patch`
  加进复刻版的（固定版本的复刻版里没有它），补丁本身在本仓库的 `data/` 里。为了让克隆下来的仓库不用拉取整个复刻版、再打补丁就能运行，
  本仓库把打完补丁后的这 16 个文件附带在 `data/stronghold-protocol/act3autochess-v3_1_1/`，内容与 `scripts/fetch_upstream.sh` 的结果相同
  （只有 `tuning.json` 的换行符不同），来源见 [data/stronghold-protocol/README.md](data/stronghold-protocol/README.md)。
  它们是对游戏数据的整理，权利归原权利人。
  两个补丁是对 GPL 代码和游戏数据的修改，分别适用上游的许可和上面的游戏数据条款。
- **GarrisonFarm**（https://github.com/UnknownGlyph/GarrisonFarm）：JS 参考环境用到它的 `garrison_sim`。它没有许可证文件，本仓库不包含它的任何文件，
  只在 `scripts/fetch_upstream.sh --garrisonfarm` 时从原仓库拉取。

## 使用限制

仅供学习交流与个人非商业使用，严禁任何形式的盈利（售卖、付费分发、收费服务、广告变现等）。
本项目按「现状」提供，不提供任何担保，使用风险自负。

权利人如认为本项目侵犯其权益，请通过 Issue 联系，我们会立即删除相关内容。
