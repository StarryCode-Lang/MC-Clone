# F 域浏览器发现、能力实测与 Runner 日志通道报告

- 轮次：`round-2026-12-05`；域：F（工具/发布/测试基础设施）
- 被测机器：Windows 11，Node v22.23.2 / npm 10.9.8；CPU i7-11370H（4 核 8 线程 3.30GHz），15.8GB RAM，核显 Intel Iris Xe（0x9A49）
- 证据目录：`test/artifacts/round-2026-12-05/F/`
- 口径边界：本报告不做 CUDA / Vulkan 探测；不跑正式 24 格性能矩阵；不改 `src/`。

## 1. 复现命令

| 目的 | 命令 |
| --- | --- |
| 候选浏览器全量探测 + 四会话能力矩阵（WebGL2 / WebGPU / IndexedDB） | `node tools/browser_capability_probe.mjs [--out DIR] [--modes headless,headed]` |
| 仅跑候选路径分类（人读日志 + JSON） | 探针内部调用 `test/browser_path.mjs` 的 `probeAllBrowsers()`；也可 `node -e "import('./test/browser_path.mjs').then(m=>m.probeAllBrowsers())"` |
| 浏览器用例回归（runner 主通道验证） | `npm test`（即 `node test/run_autotest.mjs`） |

探针页面落在本机临时 http origin（`http://127.0.0.1:<port>/`），避免 `about:blank` 不透明 origin 把 IndexedDB 误判成 SecurityError。

## 2. 浏览器候选发现与探测分类

原始记录：`browser-probe.json`（结构化）、`browser-probe.log`（人读）。共 14 条候选路径，实测分类如下：

| verdict | 可执行文件 | 退出码 | 耗时 | 说明 |
| --- | --- | --- | --- | --- |
| `ok` | `C:\Program Files\Google\Chrome\Application\chrome.exe` | 0 | ~587ms | 系统 Chrome 158.0.8127.108，可 spawn，主用浏览器 |
| `ok` | `…\ms-playwright\chromium_headless_shell-1234\chrome-headless-shell-win64\chrome-headless-shell.exe` | 0 | ~479ms | headless-shell，最短路径兜底 |
| `timeout` | `…\ms-playwright\chromium-1234\chrome-win64\chrome.exe` | — | 12146ms | 完整 Chromium：`--dump-dom about:blank` 探测超时未退出；**CDP 端口方式可连**（能力探针已成功建立 WebSocket 会话），仅 dump-dom 一次性探测路径在该构建上不退出 |
| `missing-exe` | 其余 11 条（Program Files/Program Files(x86)/LocalAppData 下 Chromium、旧 `chrome-win` 目录、mac/linux 路径等） | — | 0ms | 路径下无可执行文件 |

### 发现层修复要点（`test/browser_path.mjs`）

- 旧实现只拼 `chrome-win`，而 Playwright 1234 构建实际目录是 `chrome-win64`，完整 Chromium 永不被发现；现同时收录 `chrome-win64` / `chrome-win32` / `chrome-win` 与 mac/linux 变体。
- `probeCandidate()` 返回结构化记录：`exe / args / exitCode / timedOut / durationMs / verdict / reason / stdoutTail / stderrTail / spawnError`；verdict 分 `ok / missing-exe / spawn-eperm / spawn-error / icu-data / crashpad / nonzero-exit / timeout`。
- `resolveSpawnableBrowser()` 带进程内缓存 + 7 天磁盘缓存（按 cwd 隔离），避免每次 verify 都重跑 ~0.5–1s 的探测；exe 消失或缓存过期会重新探测。
- 超时分支原先没有走 `classifyExit`，verdict 停在默认 `missing-exe`；已在 `finish()` 的 `finalize()` 中补齐超时归类。

## 3. 四会话能力实测矩阵

原始记录：`capability-results.json`、`capability-probe-run.log`。系统 Chrome 与 Playwright Chromium 各跑 headless / headed 两模式。

| 会话 | WebGL2 | WebGPU | IndexedDB |
| --- | --- | --- | --- |
| system-chrome / headless | 可用 | 可用 | 可用（写读往返成功） |
| system-chrome / headed | 可用 | 可用 | 可用（写读往返成功） |
| playwright-chromium / headless | 可用 | 可用 | 可用（写读往返成功） |
| playwright-chromium / headed | 可用 | 可用 | 可用（写读往返成功） |

### 3.1 WebGL2（四会话一致）

- 版本：WebGL 2.0 (OpenGL ES 3.0 Chromium)；着色语言 WebGL GLSL ES 3.00。
- 渲染器：`ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)`。
- 限额：`maxTextureSize=16384`，`maxVertexAttribs=16`，`maxDrawBuffers=8`。

### 3.2 WebGPU（四会话一致）

- `navigator.gpu` 存在，`requestAdapter()` 返回适配器；`adapter.info` 为空对象 `{}`——当前 Chromium 不向 JS 填充 `adapter.info` 字段，不代表适配器不可用。
- 可见特性 21 项（节选）：`core-features-and-limits`、`texture-formats-tier1/tier2`、`texture-compression-bc`、`bgra8unorm-storage`、`float32-filterable`、`float32-blendable`、`shader-f16`、`timestamp-query`、`subgroups`、`clip-distances`、`depth-clip-control` 等。
- 限额：`limits.maxTextureDimension2D=16384`。

### 3.3 IndexedDB

- 四会话均完成 `mcc-capability-probe` 库 → `probe` 仓 `put` → `get` 往返，回读记录 `probe=write-read-roundtrip`。
- 早期版本曾在 Playwright 构建上报 SecurityError；复核为**探针上下文伪影**（见 3.4），复测通过，不构成硬件或浏览器级限制。

### 3.4 探针上下文缺陷与本轮修复（重要）

第一版探针在 CDP 选中 target 后立即 `Runtime.evaluate`。headless=new 下 target 列表先出现 URL 条目，但默认帧仍是 `about:blank`（空 origin，`location.origin=null`），导致：

- IndexedDB 在空 origin 上抛 SecurityError（上下文限制，不是浏览器能力缺失）；
- `navigator.gpu` 读取时机过早，接口状态被误判。

修复方式（`tools/browser_capability_probe.mjs` `evaluateOnChrome()`）：

1. `Page.enable` 后显式 `Page.navigate({ url: originUrl })`；
2. 订阅 `Page.loadEventFired`，等真实加载完成再执行能力表达式；10s 未加载到目标 origin 则报错。

复测后四会话结论全部稳定（见上表）。

## 4. Runner 日志通道改造：前后 TIMING 对照

### 4.1 对照表

| 阶段 | 通道 | 墙钟 `pageRun` | 页内 `TIMING total` | 用例结果 | 证据日志 |
| --- | --- | --- | --- | --- | --- |
| 改造前基线（HEAD 9235144） | stderr 快路径失败 → dump-dom 兜底（挂 `--virtual-time-budget`） | 12702ms | 7010ms（**虚拟时间口径**） | 104 pass / 0 fail / TEST:DONE=true | `baseline-npm-test.log` |
| 改造后回归 r1 | CDP 事件驱动（`channel=cdp`） | 12120ms | 10410ms（**真实时间口径**） | 104 pass / 0 fail / TEST:DONE=true | `after-cdp-npm-test.log` |
| 改造后回归 r2 | CDP 事件驱动（`channel=cdp`） | 13750ms | 12018ms（**真实时间口径**） | 104 pass / 0 fail / TEST:DONE=true | `after-cdp-npm-test-2.log` |
| 改造后回归 r3 | CDP 事件驱动（`channel=cdp`） | 11914ms | 10144ms（**真实时间口径**） | 104 pass / 0 fail / TEST:DONE=true | `after-cdp-npm-test-3.log` |

### 4.2 计时口径说明（避免误读为变慢）

- `TIMING total` 7010ms → 10410ms **不是性能回退**：基线挂虚拟时间预算，页内计时器被 Chrome 快进；改造后摘除 `--virtual-time-budget`，计时器走真实墙钟，两个 total 口径不同，不可直接比大小。
- 墙钟口径看 `pageRun`：12.702s → 12.120s（r1）/ 13.750s（r2）/ 11.914s（r3），没有增加固定等待；旧 dump-dom 路径要等虚拟时间预算耗尽才退出，CDP 通道读到 `TEST:DONE` 即结束进程树。

### 4.3 Chrome 158 上日志开关到底走哪条路

**旧 stderr 路由（保留为兜底，非主通道）**：`--enable-logging=stderr --v=0` 期望把页面 `console.log` 以 `INFO:CONSOLE:<line>] "<text>"` 行实时写到 stderr。实测在 Chrome 158.0.8127.108 + 生产构建（http origin）场景下，浏览器/渲染进程的日志继承链不稳定，运行器收不到页面 console（基线日志原文：`stderr 日志驱动失败，回退 dump-dom: 未从 stderr 捕获到页面 console 输出`）。在 data URL / about:blank 简化场景下 `INFO:CONSOLE` 行可以出，说明开关本身被识别，但多进程真实页面不可靠。

**现主通道：CDP 事件驱动**（`test/run_autotest.mjs` `runCdp()`）：

1. 启动参数加 `--remote-debugging-port=<9440 起顺延>`，**不再挂** `--virtual-time-budget`；
2. 轮询 `http://localhost:<port>/json`，挑 `type=page` 的 target；
3. 连 `webSocketDebuggerUrl`，`Runtime.enable` 后订阅：
   - `Runtime.consoleAPICalled` → 取 `params.args` 拼文本，识别 `TEST:<name>:PASS|FAIL` 与 `TEST:DONE`；
   - `Runtime.exceptionThrown` → 记入页面异常，口径与 dump-dom 路径的 `PAGEERROR/REJECTION` 对齐；
4. 读到 `TEST:DONE` 或子进程退出即 `killTree` 结束浏览器进程树。

**兜底链**：CDP → stderr 日志路由（`runLogged`）→ dump-dom（`runDumpDom`，旧实现最终兜底）。环境变量 `AUTOTEST_STDERR=0` 可跳过前两条、直接 dump-dom 排障。

### 4.4 对代码分割（动态 import()）的解锁意义

CDP 主通道是真实时间驱动，不依赖虚拟时间预算，后续主控重放 FND-M-001 的 61.9 kB 按需加载试验（`src/main.ts` 改动态 `import('./autotest')`）时，动态分包不会再被虚拟时间机制锁死在 `await import(...)` 处。

## 5. 覆盖边界与未决项

- sw.js 的离线重启 / 双标签 / 版本升级 / 子路径部署等生命周期场景，本轮只在 Node 伪造 SW 全局环境下做策略决策测试（`test/sw_policy_test.mjs`，11 条断言全 PASS），未做真实浏览器验证；详见 `findings.md`。
- Playwright 1234 完整 Chromium 的 dump-dom 一次性探测超时（12s）仍在；CDP 直连不受影响，若后续需要把它作为默认探测浏览器，应改用 CDP 就绪判断替代 `--dump-dom` 退出判断。
- 本机为 Iris Xe 核显环境，WebGPU 适配器能力与独显/其他 GPU 机器不可直接外推；本报告结论只覆盖上述四个实测会话。
