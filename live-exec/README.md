# live-exec/ — 实机执行端：把 econ-v0.3.1-cond 接到电脑模拟器和手机

实机侧的接入件。**游戏客户端的截图、识别、点击由外部执行器完成**——推荐
[bombomdragon/arknights-stronghold-hub](https://github.com/bombomdragon/arknights-stronghold-hub)
（MaaFramework，跨平台，支持 MuMu/雷电等模拟器和 `--device adb` 的安卓设备），
本目录不复制它的任何代码，只通过它自带的"接力指挥"通道（relay）接入：

```text
hub (--brain relay)          本目录                    模型 API (../live/server.mjs)
───────────────────          ─────────────────────      ─────────────────────────────
识别画面 → 影子环境
debug/relay_state.json  ──→  bridge.mjs
  (waiting_plan, request_id)  翻译成观察局面 wire v1 ──→ POST /v1/decide
                             答案翻译成 hub 动作 id
debug/relay_plan.json   ←──  {"plan":[{"action":6,…}]}
  (request_id 对上即执行)     hub 的 MaaFramework 点击执行
```

hub 的大脑 `relay` 每个休整步骤把影子局面发布到
`GET /api/relay/state`（HTTP）或 `debug/relay_state.json`（文件），阻塞等待
`POST /api/relay/plan` / `debug/relay_plan.json` 里的宏队列；队列在商店没变的
情况下自动连续执行。`bridge.mjs` 轮询该通道、调用模型 API、回填计划——**hub
侧零改动**，手机与模拟器都走 hub 自己的设备层（`--device adb`，USB/Wi-Fi ADB
均可；hub 的"通用 ADB"通道只接受模拟器的回环地址，手机要用 `--device adb`）。

## 三个进程

```bash
# 1) 模型 API（电脑上；SP_REPO 指向复刻版 checkout，scripts/fetch_upstream.sh 可拉）
cd publish/alpha-ark-cond
export SP_REPO=/path/to/Stronghold-Protocol
node live/server.mjs --port 8787 --host 127.0.0.1

# 2) 桥接器（电脑上；hub 与 API 都在本机）
node live-exec/bridge.mjs --hub http://127.0.0.1:8765 --api http://127.0.0.1:8787
#   --dry        只打印决策不回填，持续运行直到 Ctrl+C（先看几回合再放手）
#   --once       处理一个请求即退出（诊断用）
#   --fail-closed 模型 API 失败时不提交“结束休整”fallback，只重试并等待恢复
#   --channel file --hub-root <stronghold_maa 目录>   hub 用命令行 run_live.py 跑时读它的 debug/ 文件

# 3) hub（它的 venv 里；模拟器先开 ADB，进卫戍协议界面）
./start_web.sh                       # Web 作战台 http://127.0.0.1:8765，设备选「通用 ADB」
./start_live.sh --mode auto --brain relay --device adb-generic --adb-address 5555 --no-auto-next
# 手机：adb devices 看到序列号后
./start_live.sh --mode auto --brain relay --device adb --no-auto-next
```

## 翻译规则（bridge.mjs）

- `banned_core`（hub 发布的是**未选中**的那组核心盟约）取补集 → wire 的
  `coreBonds`；盟约中文名 → id 用 `data/stronghold-protocol/.../bonds.json`；
- hub 的地图 id `m01…m12` → `act3autochess_mXX`；
- hub 商店槽 `kind`：`operator` → `chess`、`equipment` → `item`；
- 名字解析：模型 API 端按数据表把中文名解析成棋子/装备 id；
- 动作：模型描述符 → hub 动作 id（买 0–5、升级 6、刷新 7、冻结 8、卖 9–18、
  结束 22）；`field`/`bench`（上/下场）与 `equip`（装备）在 relay 的宏队列里
  没有对应动作 id——hub 的部署/装备走它自己的摆位引擎（relay 计划里
  `placement_engine: "alpha_ark"` 即用它），桥接器只提交它能执行的。

## 已知限制（务必先读）

1. **relay 状态的字段缺口**：hub 的影子环境不把场上干员的格子、本回合的
   刷新/买/卖计数、领袖与隐藏核心、卡池余量写进 relay JSON。桥接器按未知处理
   （模型在满池/无领袖假设下决策），对前中期的经济决策影响很小，但不是训练
   分布的完整复刻。想要完整分布需要 hub 侧补字段（hub 是无许可证仓库，需自行
   fork 修改，本仓库不携带其代码）。
2. **策略指令类动作**（如 复奏 的指令）hub 的 relay 队列不含，模型也不决策；
   hub 自己对 复奏 有一个硬编码宏。
3. **机变卡、奖励三选一**由 hub 的规则引擎挑选，不经过模型。
4. **挂起奖励报价（offer 阶段）**：hub 的 relay 状态不带 offers 队列，桥接器
   固定发 `econ` 阶段。模型对"该不该为报价腾手牌"的判断在 econ 阶段的卖/买
   决策里间接体现。
5. **识别错误即决策错误**：OCR 读错资金/等级/卡名，模型会拿到错的局面。hub
   的 `--mode check` 先自检识别率；跑自动化前务必先看自检报告。

## 测试（不碰游戏）

```bash
node live-exec/test_e2e.mjs --api http://127.0.0.1:8787
# 假 hub（按 relay 协议发布一个参考对局生成的状态）→ 桥接器 → 真 API → 计划回填断言
```

## 安全与合规

- 实机自动化违反《明日方舟》用户协议，有封号风险；请在小号上自担风险使用，
  本仓库作者不对账号损失负责。
- 本目录是 GPL-3.0-or-later（同仓库 LICENSE）；hub/助手类第三方仓库按其各自
  许可证使用（hub 无许可证：仅限本地个人使用，勿再分发）。
