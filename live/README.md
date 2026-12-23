# live/ — econ-v0.3.1-cond 的实机决策 API

把训练好的条件模型（`models/econ-v0.3.1-cond/`，17 列条件版注意力网络）接到"真实观察到
的局面"上：一个 HTTP 服务接收**观察局面 JSON**，用本仓库训练/验收时的参考实现
（复刻版游戏环境 + `training/econ/full/cands.mjs` + `attn.mjs`）自己完成
候选枚举 → 分词 → 前向，返回模型选择的动作。

## 为什么不移植公式

`enumerate` / `tokens` 读的都是游戏公式（价格、卖价、合并、盟约计数、共享卡池、
变形同构体配对……）。移植等于再实现一遍游戏，且必然漂移。`live/` 的做法是把观察
局面**注入**一局真实的参考对局（复刻版的 `Match` / `PlayerState` 是普通 JS 对象，
可直接赋值），然后原封不动地调用参考代码本身。一致性由测试证明：

- `live/test_roundtrip.mjs`（提取→过 JSON→注入另一局→重算）：12 局参考对局、
  507 个休整状态、11,782 个候选（含卖出 / 下场 / 装备 / 连结 / 精英干员 / 挂起奖励
  报价），候选、全部 92 维动态特征、全部 17+32 列 token、指针、前向 logits/value
  **逐位一致**；
- `sh_env attn-check`（Rust 引擎对同一批导出行）：max |Δlogit| 1.7e-5、
  |Δvalue| 4.3e-6 —— 纯浮点舍入，与 `training/econ/full/attn/DESIGN.md` 记录的
  JS/Rust 移植精度一致；
- `live/test_server.mjs`（HTTP 往返）：服务端结果与进程内 `decide()` 完全一致，
  `legal` 过滤只裁剪候选、不移动其余 logit；热请求约 40–70 ms/步（单核 CPU、
  1280 token/92 候选量级）。

前两项的一致性计数在 `econ-v0.3.0-cond` 权重上测得；换用 `econ-v0.3.1-cond` 权重后，2026-12-23 在本机复测
`live/test_server.mjs` 通过（`SERVER_OK`），服务端与进程内结果逐位一致、`legal` 过滤未移动其余候选的 logit，
热请求约 48 ms/步。

## 运行

```bash
# 依赖：Node ≥ 22（用了 Math.f16round 前向的 f16 口径）；游戏数据在
# data/stronghold-protocol/…（env.sh 同款）；复刻版 checkout 由 SP_REPO 指向
# （scripts/fetch_upstream.sh 拉取固定提交，或指向你本机的 Stronghold-Protocol 工作树）
export SP_REPO=/path/to/Stronghold-Protocol
node live/server.mjs --port 8787            # 默认权重 models/econ-v0.3.1-cond/cur
# LIVE_TOKEN=secret 可要求 Authorization: Bearer secret；LIVE_HOST=0.0.0.0 供局域网
```

```text
GET  /health                → { ok: true }
GET  /v1/info               → 网络结构、数据版本、条件列取值（loadout id / 签名）、开关
POST /v1/decide             → 一次决策（见下）
```

## 观察局面（wire v1）

服务端根据 `match` 字段重建对局的固定抽签（策略 / 核心盟约组 / 禁用盟约 / 干员
禁用 / 领袖与隐藏核心 / 地图），把玩家状态、商店、手牌、整备区、装备区、卡池余量、
盟约层数等写进参考对局，然后枚举这一步的合法候选。所有条目都可以给 **id 或名字**
（名字按数据表解析，中文可；**选择自编（自选）干员**用客户端真名给——如 `Stormeye`
不在数据表里，连同 `tier` 一起给即落到该阶的 `chess_char_<tier>_diy1_<a|b>` 槽位
（数据里自选干员按槽位建模、统一叫"甄选干员"））；价格给**观察到的实际价格**
（注入的 `priceOf` 直接返回它——参考对局不会重算折扣，避免双重结算）。

```jsonc
{
  "v": 1,
  "match": {
    "band": "band_bonus",            // 策略 id（bands.json 的键；61 选 1）
    "coreBonds": ["kjeragShip", "…"], // 本局点亮的 5 个核心盟约（写掩码列）
    "disabledAdd": ["…"],            // 灰置的附加盟约
    "bannedChess": ["…"],            // 本局禁用的干员 id（不给则按禁用盟约推导）
    "leader": "boss_13",             // 本回合领袖（boss 家族；未知则不给）
    "hiddenBoss": "boss_14",         // 隐藏核心（隐藏核心回合起）
    "map": "act3autochess_m05",      // 地图（SH_MAP_FEAT 列；未知则不给）
    "loadout": { … }                 // 可选：按干员的 { skill, module }；默认 data/loadout_v3_1_1.json
  },
  "round": 8, "funds": 12, "lp": 18, "deployCap": 8,
  "hand":  [ null, null, …, { "uid": 5, "kind": "chess", "id": "chess_char_1_17_a", "items": [], "boughtRound": 6 } ],  // 10 槽
  "temp":  [ null, … ],              // 5 槽装备行；溢出续接在后面
  "board": [ { "r": 12, "c": 4, "dir": "DOWN", "uid": 8, "kind": "chess", "id": "chess_char_1_07_a", "tier": 3, "items": [ { "uid": 19, "id": "chess_item_4_10_e_a" } ] } ],
  //     `tier`（1..6）仅在名字不在数据表时用作 DIY 槽位回退；场上单位没有真实格子时调用方可自行占位（见 live-exec）
  "shop": { "level": 4, "upgradePrice": 11, "refreshPrice": 1, "freeRefreshes": 0, "frozen": false,
            "slots": [ { "kind": "chess", "id": "chess_char_1_12_a", "price": 2, "frozen": false, "sold": false },
                       { "kind": "item", "id": "chess_item_3_13_e_a", "price": 2, "sold": false }, null ] },
  "layers": { "kjeragShip": 5, "preciShip": 8 },   // 盟约层数
  "pool":   { "chess_char_1_01_a": 12, … },        // 共享卡池余量（不给 = 满池）
  "offers": [ { "tier": 5, "slots": [ … ] } ],     // 挂起的奖励报价（phase: "offer" 时必给）
  "links":  [ [5, 8] ],                            // 已建立的连结（源 uid → 目标 uid）
  "st":     { "refreshes": 1, "buys": 2, "sells": 0, "steps": 3 },   // 本休整已做过的操作
  "extra":  { "frozeThisPrep": false, "fielded": [8], "benched": [], "linked": [5] }, // 本休整内已做过，防重复
  "phase":  "econ",                  // "econ"（默认）| "offer"
  "score":  { "total": 41, "dmg": 30, "surv": 8, "pen": 1.5 },       // 可选：上次阵容评分
  "legal":  [ { "kind": "buy", "slot": 0 }, … ],     // 可选：只在这些描述符里选（见下）
  "top": 8, "sample": false, "debug": false
}
```

`uid` 是调用方自己的编号（任意数字），原样出现在答案的动作里；不给则从 1 顺排。

## 应答

```jsonc
{
  "action": { "kind": "buy", "slot": 3 },   // 描述符，uid/slot 都是调用方的编号
  "text": "买 斩服小小的结（2 阶，1 资金）",   // 参考代码 describe() 的可读描述
  "logit": 2.31, "prob": 0.716, "value": 2.36,
  "n_candidates": 23, "n_scored": 21,       // n_scored = legal 过滤 + 卖装备剔除后真正打分的数
  "dropped": { "sellItem": 2, "notLegal": 0 },
  "ranked": [ { "action": …, "logit": …, "prob": …, "text": … }, … ],   // 前 top 名
  "tokens": 45, "ms": 41.2, "warnings": []
}
```

动作描述符（`kind` ∈）：`end` / `refresh` / `level` / `freeze` / `buy`（+`slot`）/
`sell`、`field`、`bench`、`destroy`（+`uid`）`equip`（+`item`,`target`）`link`
（+`source`,`target`）`offer`（+`slot`）`skipOffer`。

两点注意：

- **卖装备候选被剔除**（`dropped.sellItem`）：训练时 `ECON_NO_ITEM_SELL=1`，Rust
  引擎不枚举它们（游戏也不允许卖装备），服务端同样不把这类候选交给网络；
- **机变卡牌（card 阶段）不在这里决策**：实机流程里机变卡的挑选/结算由执行端自己
  完成，API 只做 `econ` / `offer` 两个阶段。

`legal` 每项是动作描述符，写出的字段必须匹配（`{ "kind": "buy", "slot": 2 }`
只匹配 2 号槽的购买；`{ "kind": "sell" }` 匹配任何卖出）。打分逐候选独立，
过滤**不影响**其余候选的 logit——服务端只是从答案里选。

## 已知边界（相对训练环境）

- 训练/验收在 Rust 引擎里跑全 15 回合；这里只注入"观察到的"玩家侧状态。游戏不
  公开的量（其他玩家的场、具体卡池消耗）由调用方尽力给出：卡池余量给 `pool`，
  不给按满池算——对盟约 token 的 `live/tot` 比例列有影响，模型在满池假设下训练
  的大部分情形不受影响。
- 战斗结果、隐藏核心选择、策略指令类动作（如复奏的指令）不在本 API 范围。

## 文件

- `refenv.mjs` —— 参考对局工厂 + 注入/提取 + `decide()`（本目录核心）；
- `server.mjs` —— HTTP 封装（无第三方依赖，node:http）；
- `test_roundtrip.mjs` —— 注入一致性测试（`--dump` 导出 Rust `attn-check` 行）；
- `test_server.mjs` —— HTTP 往返测试。
