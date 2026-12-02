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

## 四、待办候选（未实测）

下列方向尚未在本机实测，不代表已有收益；实施前先按 [perf-optimization.md](perf-optimization.md) 的方法做判决性实验：

- `stampWorldgenExt`（含生态盖章噪声采样）仍在主线程，下沉 worker 需先拆分主线程登记表。
- 红石 ext 热路径的字符串坐标解析：可考虑写时缓存坐标（`cellKey` 是 ext_registry/meshes/syncSweep 的共享 ABI，迁移前需评估）。
- 自动动态分辨率（DRS）、天空/云层 overdraw、地形 aniso 单价、流送 light 切片缓冲池化：详见 perf 文档「候选方向」。
- 真机触控：模拟视口已覆盖多组窄屏与横屏断言，真机触控手感仍待用户复测（模拟视口 ≠ 真机）。
- ~~村民职业名英文模式残留中文~~ **第 12 轮已修**：`PROFESSION_NAMES_EN` + 交易面板按 `lang` 取值（`src/village_rules.ts`、`src/trading.ts:212`）。
- 「减弱动效」目前只作用镜头摆动/粒子/雨雪/光柱/UI 过渡（`fx.ts:1097`、`weather.ts:180`、`wonder_fx.ts:299`），未覆盖贴图 UV 滚动等低幅 shader 动效。

> 第 12 轮总账（每条编号、状态与证据）见 [open-work-ledger.md](open-work-ledger.md)。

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
