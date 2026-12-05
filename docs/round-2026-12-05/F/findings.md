# F 域发现条目（工具/发布/测试基础设施）

- 轮次：`round-2026-12-05`；基线 commit `9235144`
- 字段口径：位置 / 条件 / 影响 / 复现 / 修复 / 回归 / 分类 / 证据（绝对路径或仓库相对路径）
- 分类：`bug`（运行/逻辑缺陷）、`hardening`（可信度/加固）、`observation`（现象记录，不在 F 域修复范围）、`test-gap`（覆盖边界）

---

## FND-F-001 Playwright 完整 Chromium 因目录名不匹配永不被发现

- **位置**：`test/browser_path.mjs` `playwrightCandidates()`（旧版仅拼 `chrome-win`）
- **条件**：本机 Playwright 1234 构建实际安装目录为 `chromium-1234\chrome-win64\chrome.exe`；旧候选列表只写 `chrome-win`。
- **影响**：完整 Chromium 永远走不到可启动探测；headless-shell 成为唯一 Playwright 兜底，浏览器发现层对安装目录演进不兼容。
- **复现**：旧代码下列出 `ms-playwright\chromium-1234\` 下候选，`chrome-win64\chrome.exe` 不在其中；`fs.existsSync` 全部 false。
- **修复**：候选路径同时收录 `chrome-win64` / `chrome-win32` / `chrome-win` 及 mac/linux 变体；`probeCandidate()` 返回结构化 verdict（`ok / missing-exe / spawn-eperm / spawn-error / icu-data / crashpad / nonzero-exit / timeout`）。
- **回归**：`probeAllBrowsers()` 实测 14 条路径，系统 Chrome 与 headless-shell 判 `ok`，完整 Chromium 判 `timeout`（dump-dom 探测不退出，CDP 可连），其余判 `missing-exe`。
- **分类**：`bug`
- **证据**：`test/artifacts/round-2026-12-05/F/browser-probe.json`、`browser-probe.log`；`test/browser_path.mjs`

## FND-F-002 Runner stderr 快路径在 Chrome 158 收不到页面 console，每次回退 dump-dom 付等待成本

- **位置**：`test/run_autotest.mjs`（旧 `runLogged()` 通道；现主通道 `runCdp()`）
- **条件**：Chrome 158.0.8127.108 + 生产构建 http origin；`--enable-logging=stderr --v=0` 的日志继承链在多进程真实页面上不稳定，运行器收不到页面 `console.log`。
- **影响**：每次 `npm test` 都从 stderr 快路径失败，回退 `--dump-dom --virtual-time-budget` 路径；快路径省等待的设计落空，且虚拟时间预算会锁住动态分包（见 FND-M-001）。
- **复现**：基线日志原文 `stderr 日志驱动失败，回退 dump-dom: 未从 stderr 捕获到页面 console 输出`；基线 104/0 但走 dump-dom 兜底。
- **修复**：新增 CDP 事件驱动主通道 `runCdp()`：`--remote-debugging-port` 起服务，轮询 `/json` 挑 page target，连 WebSocket，`Runtime.enable` 后订阅 `Runtime.consoleAPICalled` / `Runtime.exceptionThrown`；摘除 `--virtual-time-budget`，真实时间驱动。兜底链：CDP → stderr 日志路由 → dump-dom。
- **回归**：两轮 CDP 回归均 104 pass / 0 fail / TEST:DONE=true；`channel=cdp`。墙钟 `pageRun` 12.702s → 12.120s / 13.750s；页内 TIMING total 7010ms（虚拟时间口径）→ 10410ms / 12018ms（真实时间口径），口径不同不可直接比大小。
- **分类**：`bug` / `hardening`
- **证据**：`test/artifacts/round-2026-12-05/F/baseline-npm-test.log`、`after-cdp-npm-test.log`、`after-cdp-npm-test-2.log`；`docs/round-2026-12-05/F/browser-report.md` 第 4 节

## FND-F-003 浏览器 profile 目录同毫秒同名，导致分片重复跑同一段用例

- **位置**：`test/run_autotest.mjs` 三个通道函数（`runLogged` / `runCdp` / `runDumpDom`）的 `--user-data-dir`
- **条件**：4 个分片进程在同一毫秒生成 profile 目录，旧命名只含 `pid`，分片间目录撞名；Chrome 对同一 profile 加锁，后启动的分片复用/串到先启动分片的会话。
- **影响**：分片 2/3/4 重复跑 seg1，用例归属与覆盖统计失真；偶发 profile 锁残留。
- **复现**：并发分片时观察 TEMP 下 `mc-autotest-*-<pid>-*` 目录同名；分片结果与 shard 参数不对应。
- **修复**：三条通道的 profile 目录统一加 `SHARD` 段 + 随机后缀（`mc-autotest-cdp-<pid>-<shard>-<rand>` 等），消除并发撞名。
- **回归**：CDP 两轮 4 分片回归 104/0；`verify --browser-only` 93.4s exit 0。
- **分类**：`bug`
- **证据**：`test/run_autotest.mjs` `runLogged/runCdp/runDumpDom`；`test/artifacts/round-2026-12-05/F/verify-browser-only.log`

## FND-F-004 verify 单池短路：浏览器用例失败会牵连全部 Node 用例被中止

- **位置**：`test/verify.mjs`（旧单作业池；现 nodePool / browserPool 双池）
- **条件**：旧实现所有用例进同一并发池，池内任一作业失败即短路，尚未跑的 Node 契约/工具用例被连带 abort。
- **影响**：浏览器后端问题污染纯 Node 回归；分段定位能力缺失；被排除用例也计入失败。
- **复现**：旧池内一个浏览器用例失败后，后续 Node 作业状态为 `aborted after earlier failure`。
- **修复**：拆 Node 池 / 浏览器池双池，分段内失败只短路本池；被分段排除的用例记 `BLOCKED` 不计失败；新增 `--node-only`、`--browser-only`、`--help`，保留 `--quick` / `--full` / `--contracts-only`；浏览器后端标签集合 `BROWSER_BACKED_LABELS`。
- **回归**：`--node-only` 30.3s / 111 项 exit 0；`--browser-only` 93.4s / 3 项 exit 0；`--quick` 13.3s / 14 项 exit 0；`--contracts-only` 16.1s / 96 项 exit 0。
- **分类**：`bug` / `hardening`
- **证据**：`test/artifacts/round-2026-12-05/F/verify-node-only.log`、`verify-browser-only.log`、`verify-quick.log`；`test/verify.mjs`

## FND-F-005 性能矩阵旧产物按 key 复用，参数/内容漂移会混入历史结果

- **位置**：`tools/perf_matrix_run.mjs`（升级 1.1.0）
- **条件**：旧逻辑按单元格 key 复用已有产物；runner 版本、工作区 diff、世界参数、采样时长、后端设备等变化时，未校验产物是否仍匹配；JSON 落盘非原子，中断可能留下半截文件。
- **影响**：跨版本/跨配置的历史指标可能被当作本轮结果复用，矩阵数字可信度不足；smoke 产物可能污染正式目录。
- **复现**：旧格目录 `test/artifacts/perf-matrix/cells/` 存在 9 个历史格与干扰标记；无哈希/指纹校验即可被读取复用。
- **修复**：
  - 每次运行独立输出目录；identity 绑定 runner 版本 / commit / 工作区 diff 指纹 / 世界参数 / 采样时长 / 模式 / 后端设备 / Node 版本；
  - 每轮记 `artifactHash`（results.json sha256）与 `roundContentHash`（指标子集 sha256）；复用仅当 exit=0 且参数 + 产物哈希 + 内容指纹全匹配；
  - 所有 JSON 走 tmp + rename 原子落盘；smoke 产物隔离到 `F/perf-smoke`，不写正式目录；历史旧格只读对照、不改写。
- **回归**：smoke 两轮通过——首轮 1 格 1 轮 exit 0；次轮命中「复用已校验」未拉起浏览器。
- **分类**：`hardening`
- **证据**：`test/artifacts/round-2026-12-05/F/perf-smoke/manifest.json`、`perf-smoke-run.log`、`perf-smoke-run-2.log`；`tools/perf_matrix_run.mjs`

## FND-F-006 sw.js 过度清理他人缓存，且非 2xx 响应入缓存污染离线 shell

- **位置**：`public/sw.js`
- **条件**：旧 activate 阶段清理范围过大；fetch 缓存不校验响应状态码；开发源 / autotest / 跨源直连未绕过。
- **影响**：清缓存可能波及其他应用；错误/重定向响应进缓存后离线 shell 被污染；本地开发与测试请求混入 SW 缓存层。
- **复现**：旧策略 activate 遍历 caches 清除；`cache.put` 不检查 `response.ok`。
- **修复**：
  - activate 只清 `mcc-` 前缀的本应用历史缓存，他人缓存不动；
  - 仅 2xx 响应入缓存，非 2xx 透传不污染离线 shell；
  - localhost / 127.0.0.1 开发源、`?autotest`、跨源直连绕过缓存；
  - 新增 `test/sw_policy_test.mjs`：伪造 SW 全局环境加载 sw.js，11 条断言全 PASS。
- **回归**：`node test/sw_policy_test.mjs` exit 0（`SW_POLICY PASS`）。
- **覆盖边界（test-gap）**：离线重启、双标签并发、版本升级迁移、子路径部署等生命周期场景**未做真实浏览器验证**；当前结论只由 Node 决策测试 + 策略设计保证，需要后续在真实浏览器补生命周期回归。
- **分类**：`hardening` / `test-gap`
- **证据**：`test/artifacts/round-2026-12-05/F/sw-policy-test.log`；`public/sw.js`、`test/sw_policy_test.mjs`

## FND-F-007 探针上下文竞态：在 about:blank 空 origin 上 evaluate，导致 IDB/WebGPU 能力误判

- **位置**：`tools/browser_capability_probe.mjs` `evaluateOnChrome()`
- **条件**：CDP 选中 target 后默认帧仍是 `about:blank`（`location.origin=null`），立即 `Runtime.evaluate`；IndexedDB 在空 origin 抛 SecurityError，`navigator.gpu` 读取时机过早。
- **影响**：能力矩阵会把上下文限制误报成浏览器/硬件能力缺失；早期 Playwright 构建 IDB SecurityError、WebGPU 接口缺失均为该伪影。
- **复现**：调试会话里 target URL 已是 http origin，但 `location.href` 仍为 `about:blank`、`origin=null`。
- **修复**：`Page.enable` 后显式 `Page.navigate({ url: originUrl })`，订阅 `Page.loadEventFired`，加载完成再跑能力表达式；10s 未提交报错。
- **回归**：四会话（system-chrome / playwright-chromium × headless / headed）WebGL2 / WebGPU / IndexedDB 全部可用，写读往返成功。
- **分类**：`bug`
- **证据**：`test/artifacts/round-2026-12-05/F/capability-results.json`；`docs/round-2026-12-05/F/browser-report.md` 第 3.4 节

## FND-F-008 `tools/save_idb_probe.mjs` 断言全过但进程 exit 13（顶层 await 未 settle）——A 域 WIP，F 域未修复

- **位置**：`tools/save_idb_probe.mjs:150`（`withBrowser(...)` 顶层 await）
- **条件**：脚本内 13 条 IDB 断言全部 `PASS`（批量回滚、跨家族拒绝、家族键隔离、缓存往返等），但浏览器 harness 未收干净，Node 报 `Detected unsettled top-level await`，退出码 13。
- **影响**：若登记进 verify 浏览器分段，会因非零退出污染整段；当前未登记进自动用例集。
- **复现**：`node tools/save_idb_probe.mjs` → 末尾 `IDB PROBE ALL PASS`，`EXIT=13`，`Warning: Detected unsettled top-level await`。
- **修复**：**不在 F 域修复范围**；根因待 A 域在 `withBrowser` 浏览器实例/端口释放路径上定位。修复退出码后再由 F 登记进 verify 浏览器池。
- **回归**：本轮仅记录现象，未改动该脚本。
- **分类**：`observation`（跨域 WIP）
- **证据**：本轮终端记录；`tools/save_idb_probe.mjs`

## FND-F-009 verify 分段回归被其他域在途导出缺口牵连，Node 池短路（非 F 域缺陷）

- **位置**：`src/survival.ts:12` 引用 `./player` 的 `resetPlayerTransient`；`src/player.ts` 尚未导出该符号
- **条件**：并行改动中 `src/player.ts` / `src/survival.ts` 处于未对齐状态；契约打包时报 `[MISSING_EXPORT] "resetPlayerTransient" is not exported by "stub:player"`。
- **影响**：`--node-only` 池在首个契约组失败后短路，后续新登记的 3 项 Node 用例未在 verify 链路内跑到（独立直跑均 exit 0）。
- **复现**：`node test/verify.mjs --node-only` → `FAIL 契约:r59_deco`，连带 72 项 abort；单跑契约组复现 `MISSING_EXPORT`。
- **处置**：F 域不改 `src/`；待主控/E 域对齐导出后重跑 `--node-only` 全量。3 项新 Node 用例独立结果见 FND-F-004 与证据日志。
- **分类**：`observation`（跨域在途状态）
- **证据**：`test/artifacts/round-2026-12-05/F/verify-node-only-r2.log`；`test/contracts/r59_deco.ts:117`

## FND-F-010 CI 未纳入本轮新 Node 用例；CI Node 版本与本地口径存在差异（观察项）

- **位置**：`.github/workflows/verify.yml` static job
- **条件**：CI static job 跑 typecheck / build / 一批工具测试与契约，但未引用 `test/sw_policy_test.mjs` 等新 Node 用例；CI 固定 `node-version: '26'`，本机为 Node v22.23.2。
- **影响**：SW 策略等纯 Node 决策测试在 CI 上不执行；本地与 CI 的 Node 主版本差需要在排障时区分口径。
- **处置**：本轮未改 CI（共享工作流，避免扩大范围）；建议下一轮把 `node test/sw_policy_test.mjs` 补进 static job，并复核 Node 26 与本地 v22 的行为差。
- **分类**：`observation` / `test-gap`
- **证据**：`.github/workflows/verify.yml`；本机 `node -v` = v22.23.2
