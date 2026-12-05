# 剩余问题与刻意简化

本文区分：**by-design 简化**（当前有意不做，不是缺陷）、**本轮已修复项**（附证据）、**并发/时序敏感项**（隔离通过但未判产品回归）与**待办候选**（尚未实测，不作为收益承诺）。历史轮次的修复流水与旧基线指标不在本文保留；原版对齐的完整边界清单见 [minecraft-alignment.md](minecraft-alignment.md)。

## 一、刻意简化（by design，不是缺陷）

- **信标选择不落档**：会话内 Map，重载回落默认速度（避免为 UI 状态扩存档 schema）。
- **霜冰单阶段融化**：官方 4–7s 分档渐融，本项目统一 5s 一次融回水，无 4 个年龄状态与裂纹贴图。
- **试炼波次口径**：3 波 × 3 只、40s 超时、60s 冷却、战利品表为项目近似；不含不祥试炼钥匙/不祥宝库、宝库开锁逐帧动画（用 ID 切换 + 掉落喷出近似）。
- **世界生成**：`heightAt` 不可改写（parity 约束）；蘑菇岛落在既有浅滩/海岸列而非生成新陆地；巨型菌沿用固定 5×5 冠、玄武岩柱固定高度；红树气生根用原木近似；KELP 单 ID 柱状复用，无独立 KELP_PLANT。
- **光照**：旁表光源通道是 JS 侧二次 BFS，不是内核旁表光源 ABI（不改 wasm 光源表结构）；树叶六树种共用整格立方几何，无 fancy/快速 graphics 双面渲染差异。
- **既有历史边界**：床侧面不分床架/被面、箱子大箱接缝贴图、配方书无解锁进度、雪屋地下室/前哨站笼子/沉船多船型等结构细节仍为项目简化（详见 [minecraft-alignment.md](minecraft-alignment.md)「仍简化 / 边界」）。
- **存档边界**：信标/讲台页号/垂滴叶倾斜等运行时侧表状态不落档；命名长度上限、掉落实体不保留染色/附魔等既有边界与对齐文档一致。

## 二、本轮已修复（r95-candidate 证据）

下列缺陷已在当前工作树最小修复，证据见 `test/artifacts/r95-candidate/` 与 `artifacts/tools-final-fix-report.json`、`artifacts/tools-final-fix-2-report.json`：

- **极速飞行 toast/active 态反转**：`src/input.ts`、`src/touch.ts` 切换时先捕获旧值 `was`，再 `_setFastFlight(!was)`，toast 与 active 类按旧值播报；验收驱动键盘 X 开/关与触屏 `#tBtnFast` 均断言文案与状态一致。
- **`tools/merge_wonder_save.mjs` 孤儿进程**：浏览器解析上移到首个 spawn 之前，vite/chrome 全部纳入 try/finally，子进程句柄空安全回收；失败注入场景 A/B 退出后端口释放、无残留子进程。
- **`tools/local_server.mjs` 导入缺失**：补齐 `dirname` 命名导入，消除未声明的 `path` 命名空间引用；隔离端口 8799 静态冒烟（首页 200、wasm MIME、HEAD 无响应体、404/403 分支、gzip 缓存）通过，收尾端口与子进程无残留。
- **`test/contracts/r69_r70.ts` 随机源未固定**：击杀路径断言前后固定 `Math.random=0.5`（不触发远程 despawn 阈值），段末恢复真实随机源；属契约确定性缺口，非实体运行时回归。

## 三、并发/时序敏感项（隔离单跑通过，未判产品回归）

以下项在隔离环境单跑均通过，但在高争抢并发下仍有边际超时可能；当前证据**不支持判定为产品回归，也不视为稳定通过保证**，建议后续在专用 CI 或降并发环境复测：

- **batchd 编解码吞吐地板**：100 次 u16 往返守卫阈值 3000ms；6 路并发争抢下曾到 3075ms（超 75ms）。隔离单跑 4 次全 PASS，本机基线 113–130ms（约阈值 1/25）；阈值未放宽。
- **深审核心区收敛窗口**：奇观视角审计 30s 等待 9×9 区块 mesh/wmesh 齐备；深审阶段共享 Chrome、前序审计累积堆与网格压力时，单块网格可能迟到出窗口。独立单跑 11 视点 coreMissing 全 0、全 converged；等待窗口未调整。
- **冷启动瞬时敏感**：浏览器/worker 启动与预热期存在瞬时帧时间波动；探针墙钟含 vite/浏览器启动，不作为游戏帧时间或耗时结论。

## 四、待办候选（2026-12-02 已全部判决，0 条遗留）

以下方向均已用探针判决，不再作为「未实测候选」挂账；逐条证据见 [open-work-ledger.md](open-work-ledger.md)「一、本轮新结案」：

- `stampWorldgenExt` 下沉 worker：**不采用**——确定性纯盖章，下沉需跨 worker 复制 ext 登记表，无帧时间证据支持（P5）。
- 红石 ext 热路径字符串坐标解析：`cellKey` 是 ext_registry/meshes/syncSweep 共享 ABI，改动面大于收益；GPU 2.79ms/11.1ms 预算说明瓶颈不在该处（P4/P6 同口径）。
- DRS / 云层 overdraw / aniso 单价 / light 切片池化：**DRS 已落地；其余判决为不采用**（无云 90.12、单层云 90.15、双层 86.66 fps；aniso=1 反而 84.8/70.9）。`?clouds=0|1|2`、`?aniso=1..16` 留作按机器调。
- 真机触控：模拟视口已覆盖窄屏与横屏断言，真机手感需用户确认（硬约束 P7，不阻塞）。
- 村民职业名英文残留：**第 12 轮已修**（`PROFESSION_NAMES_EN`、`trading.ts:212`）。
- 「减弱动效」覆盖：**已补齐**——云层 UV 漂移改用累加器，`reducedMotion()` 开启时冻结、关闭后原位继续（镜头摆动/粒子/雨雪/光柱/UI 过渡此前已覆盖）。
- **`/fill`、`/clone` 逐格写盘**：**已修**——批量会话把列摘要与光照重算降到每区块一次，2048 格 9229.7ms → 8.5ms（R9）。

> 全量总账（56 条编号、四种终态与证据）见 [open-work-ledger.md](open-work-ledger.md)。

## 五、复验命令

```bash
npm run typecheck                        # 主 tsc
npm run test:contracts                   # 纯 node 契约集（91 个契约 / 5 组，清单为 test/contracts_manifest.mjs）
npm run verify                           # 收官门（typecheck + 契约 + node 步骤 + 奇偶分片 + 浏览器 autotest 104 例）
npm run verify:full                      # 深档（delta 3000 步 + 双渲染冒烟 + 远景/奇观/视点/触屏/窄屏审计）
npm run verify:quick                      # 日常快验
node tools/table_drift_check.mjs         # 内核表一致性
node tools/save_roundtrip_test.mjs       # 存档编解码往返
node tools/save_segment_test.mjs         # 分段存档切分/拼回/分片/哈希
node tools/save_compat_test.mjs          # 浏览器内 IndexedDB 旧档兼容迁移
node tools/structure_parity_check.mjs --baseline tools/parity_baseline.json
node tools/build_wasm.mjs                 # 改 mesher.rs 后重建 wasm
```

契约清单的事实源是 `test/contracts_manifest.mjs`；浏览器用例事实源是 `test/autotest_manifest.mjs`。

既有遗留（沿用前序报告，不在本轮范围）：`tools/mesh_stats.mjs` 中心坐标待复算；跨探针 CDP 样板未抽公共 helper；ws 异常关闭时在途 CDP Promise 未统一 reject。浏览器验收与探针均使用隔离临时 profile，真实日常 profile 的存档合并链路未单独压测。

## 六、v41 阶段在途项（2026-12-05，非终态缺陷）

下列事项属跨执行体 / phase2 收口范围，未在本轮判决为产品回归；逐条状态与归属见 [open-work-ledger.md](open-work-ledger.md) 第七节（O1–O8），验收骨架见 `test/artifacts/acceptance-matrix.md`。

- 八文明步行连通性：**F1 已收口**（17 段：5 通 / 1 候选缺陷 m2 / 4 未闭环经 A* 定性为 3 不可达 + 1 可达 / 7 设计不连）；遗留 j2 物理回放（O6）与三段缺口是否重修（O7）。原「8 不通」结论作废。
- 动画根因：**F2 已收口**，四条假设证伪、归因取证路径错位，游戏内表现正常；遗留悬空列坐标对账（O8）。
- 性能矩阵（24 格 + 长途探索）：待 E 独占窗口；本轮不预写任何 fps / 帧时间结论。
- G phase2 浏览器段（autotest、深层审计、四存档槽往返）：待指令。
- 四类世界方块总量：无现成 Node 口径，未覆盖，待先定脚本口径。

本轮已收口项（Node 侧构建 / typecheck / quick 14 项 / 契约 96 项 / parity 5 区 / 普查 / 抽查 / bbox 8 类 / 存档兼容 / 渲染回归；F1 录像与步行 A* 定性；F2 动画六项序列与根因证伪）的实测数字与证据路径，均以上述矩阵为准。

