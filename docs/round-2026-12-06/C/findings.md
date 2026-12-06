# C 域 · 渲染与画质 — FND-C-009 资源归因 + 后端回退取证（2026-12-06）

执行域：C（独占可写：`src/render.ts` `src/renderer_boot.ts` `src/drs.ts` `src/lighting_quality.ts` `src/atlas.ts` `src/mesher_materials.ts` `src/fx.ts` `src/horizon.ts`（仅渲染段）、`test/c_render_evidence.mjs`、`test/render_audit.mjs`、`test/fantasy_viewpoints_audit.mjs`）。
`src/main.ts`、`index.html`、`vite.config.ts` 本轮只读；`tools/perf_visual_quality.mjs` 只读。工作树既有改动原样保留，未 commit/checkout/stash/reset/clean；未跑 `npm run build` / `vite build`。

> HEAD 核对：brief 记 `29cbac1`，实际 `git rev-parse HEAD = 008146f619c33cb806c3052cea8b6e7932bae3cb`（`29cbac1` 为其父提交）。探针 `provenance.commitSha` 与实测 HEAD 一致，两份 JSON 均为 `008146f`。

## 0. 本轮三个问题 + 最小有效样本

1. **FND-C-009 切档资源归因**：短切档序列 `q2 基线 → 1 → 0 → 2 → 1 → 2`（5 次 `setVisualQuality`），fantasy 世界、seed 1337、`smaa=1`、`drs=0`、`clouds=2`，按 `info.memoryMap` 构造器/名/尺寸分桶，定位短样本内滞留的纹理与几何归属；归属可控则最小修复 + 修后同参数对照，否则写离线条目。
2. **后端回退与首帧取证**：WebGPU 不可用 / 初始化失败时，能否回退 WebGL2 并出第一帧。三例：默认、`?gl2=1` 强制回退、注入移除 `navigator.gpu` 触发 three 内部 `getFallback()` 自动回退。
3. **单项画质改进**：仅在有测量证据（同机位前后对照）时改美术参数；无证据则只交 ①② 并说明。

探针：`test/c_render_evidence.mjs`（`MODE=legacy|cycle|backend`）；浏览器形态按 `tools/perf_visual_quality.mjs` 那套：spawn `vite preview` + `resolveSpawnableBrowser()`/`browserArgs()` 自开 CDP，Chrome 带 `--enable-gpu --enable-unsafe-webgpu --enable-unsafe-swiftshader` 及防后台节流参数。首帧判据 `window.__mcPlaying !== undefined`（`__mcFrameCpuMs` 仅 `?profile=1`/autotest 下非零，不作首帧判据）。本轮端口：cycle vite 8797 / CDP 9453；backend vite 8797 / CDP 9452。

## 1. FND-C-009 归因与修复

### 1.1 修前实测（pre-fix）

样本：`test/artifacts/round-2026-12-06/C/c-cycle-fantasy-pre-fix.json`（探针 11.572 s，readyMs 3052，consoleErrors=[]）。

5 步切档逐段计数后，终态相对基线增长：`textures +12`、`geometries +7`、`renderTargets +4`。按 `memoryMap` 分桶，滞留成分收敛为两类：

| 滞留桶（终态 − 基线） | 计数 | 归属判定 |
|---|---|---|
| 未命名 `DataTexture` 5×5 | 1 → **5**（+4） | **GTAO 噪声纹理，归属已钉死** |
| 未命名颜色 RT 1600×900 + 未命名 `DepthTexture` 1600×900（成对） | 各 1 → 5（**+4 对**） | **旧代 PassNode/管线残留，身份未钉死** |
| 几何 +2~7（三轮浮动） | — | 世界流式 `mesh_pool` acquire/release churn，**非切档持有**，不计入泄漏 |

**GTAO 噪声纹理根因**（源码核对，three 0.185.1）：
- `GTAONode.js:177` `this._noiseNode = texture( generateMagicSquareNoise() )`，每个 GTAO 实例新建一张 5×5 `DataTexture`；
- `GTAONode.js:475–481` `dispose()` 只释放 `_aoRenderTarget.dispose()` 与 `_material.dispose()`，**未释放 `_noiseNode` 包裹的噪声纹理**；
- 每次 `q≥1` 重建管线漏一张，4 次 GTAO 重建 = 4 个滞留。`TextureNode.js:205` `value` getter 返回该纹理对象，可达。

### 1.2 修复（最小改动，`src/render.ts` 239–246）

旧代管线回收的 aoNode disposer 内，在 `aoNode.dispose?.()` 之后补释放噪声纹理：

```ts
if (aoNode) disposers.push(() => {
  aoNode.dispose?.();
  // GTAONode.dispose()（three 0.185.1 addon）只释放 AO RenderTarget 与材质，未释放
  // `_noiseNode` 包裹的 5×5 噪声 DataTexture；旧代管线重建后该 GPU 纹理滞留
  // （c-cycle-fantasy.json 实测每次 GTAO 重建 +1 DataTexture，5×5 未命名）。在此补释放。
  const noiseTex = (aoNode as Record<string, { value?: { dispose?: () => void } } | null>)._noiseNode?.value;
  noiseTex?.dispose?.();
});
```

- 每个 GTAO 实例的噪声纹理独立构造，旧代节点随旧管线回收；disposer 在旧代替换时执行，不触碰新代节点。
- 未改 SSR/Bloom/SMAA/PassNode 任何释放逻辑；未在生产代码留调试副作用。

### 1.3 修后对照（post-fix，同参数 fantasy/seed 1337/smaa=1/drs=0/clouds=2）

样本：`test/artifacts/round-2026-12-06/C/c-cycle-fantasy.json`（探针 11.756 s，readyMs 3119，consoleErrors=[]）。

| 判据 | 修前 | 修后 | 结论 |
|---|---|---|---|
| `DataTexture` 5×5 终态计数 | 5（基线 1，+4） | **1（回到基线）** | 噪声纹理滞留闭合 |
| `textures` growth | +12 | **+8** | 降幅 4，与 4 张噪声纹理吻合 |
| `renderTargets` growth | +4 | +4 | 未命名 RT/深度对滞留未动（见 §5） |
| 未命名颜色 RT / 未命名 DepthTexture | 各 5（+4 对） | 各 5（+4 对） | 归属未钉死，留正式样本 |
| `geometries` growth | +7 | +3 | 两轮均在世界流式 churn 噪声带内，不归因到切档 |
| 5 步切档后管线 | — | `post.ready=true`、无异常、无错误面板 | 释放改动未破坏管线重建 |

## 2. 后端回退与首帧取证

样本：`test/artifacts/round-2026-12-06/C/c-backend.json`（探针 27.1 s，三例，consoleErrors=[]）。首帧判据 `__mcPlaying !== undefined`；后处理 `ready=true`、`hasPipeline=true`。

| 例 | 触发方式 | 后端 / ctor | readyMs | state | playing | callsDelta | 错误面板 | 首帧截图 |
|---|---|---|---|---|---|---|---|---|
| default | 正常启动 | webgpu / `WebGPUBackend` | 4414 | ready | true | 54 | false | `backend-default.png`（623 112 B，1600×900） |
| gl2-forced | URL `?gl2=1`（产品侧强制回退入口，`render.ts:23 forceGL2`） | webgl2 / `WebGLBackend` | 5430 | ready | true | 54 | false | `backend-gl2-forced.png`（762 090 B） |
| gpu-lost-fallback | `Page.addScriptToEvaluateOnNewDocument` 注入移除 `navigator.gpu`，three 内部 `getFallback()` 自动回退 | webgl2 / `WebGLBackend` | 3072 | ready | true | 54 | false | `backend-gpu-lost-fallback.png`（770 500 B） |

链路核对：`Renderer.init()` WebGPUBackend.init 抛错 → `getFallback()` 建 WebGLBackend 再 init；`renderer_boot.ts` 错误面板重试按钮置 `gl2=1` 重载（32–37 行）。三例 `exceptions=[]`，自动回退链路端到端可用，**本轮未发现回退缺陷**。

口径限制：
- 样本为 headless SwiftShader；**真实 GPU adapter 运行中丢失**（非初始化期失效）未覆盖。
- 注入移除 `navigator.gpu` 模拟的是「初始化期 WebGPU 不可用」，不等同运行中 adapter 断连。

## 3. 单项画质改进：本轮未改美术参数

本轮没有可支撑参数改动的测量证据：cycle 探针只采资源计数与首帧状态，未采 fps / 帧时间 / 同机位画面像素差；后端三例截图仅作首帧存在性取证，未做 A/B 画质比对。按纪律「无测量证据支持的美术参数不改」，本轮**未改动**任何颜色、曝光、抗锯齿、云层、贴图参数。

候选（待正式样本测量后再决策，本轮不动）：
- `?aniso=1..16` 各向异性单价（渲染清晰度 vs 采样带宽）；
- q2 色调映射曝光 `toneMappingExposure`（`render.ts:84`）与 Bloom 阈值/强度（`render.ts:222`）；
- 云层等级 `?clouds=0|1|2` overdraw 单价。
所需证据：固定机位、固定 seed/time，同参数 A/B 截图 + 帧时间/带宽采样，覆盖 WebGPU 与 WebGL2 两侧。

## 4. 闸门证据（本轮最小闸门）

- **typecheck**：独立缓存 `node_modules/.tmp/tsc-C.tsbuildinfo`，`--noEmit` 退出码 0，日志 `test/artifacts/round-2026-12-06/C/tsc-C.log`（无错误输出）。
- **契约**：`node test/verify.mjs atlas_capacity` 退出码 0，日志 `test/artifacts/round-2026-12-06/C/contracts-C.log`；主池 40.9 s / 21 项全 PASS，含「渲染恢复」契约 PASS、浏览器 autotest 104 用例 PASS。
- **单场景冒烟**：修后 cycle 探针 5 步切档（q1→q0→q2→q1→q2），`state=ready`、`playing=true`、consoleErrors=[]、错误面板=false；后端三例同口径健康。
- 未做：8 h 长测 / 20 min 长跑 / 堆快照 a/b / 30 轮切档 / 24 格矩阵 / 多轮 A/B。

## 5. 仍缺的正式样本（进后续 8 h 采集 / 离线计划）

1. **未命名全幅 RT + DepthTexture 对滞留（+4 对，归属未钉死）**：最小样本内身份不足。候选来源：旧代 PassNode（scenePass/normalPass）在 disposer 路径下 RT 未被 `_destroyRenderTarget` 回收；或 RenderPipeline 内部输出靶。需：
   - 30 轮切档序列、四世界（fantasy/natural/…）、mn/apply 两侧 A/B；
   - 探针侧对象引用 hook（登记每个 RT 与所属节点实例，按引用而非名字 diff）；生产代码不得留调试副作用。
2. **真实 GPU 运行中 adapter 丢失**：当前只覆盖初始化期 WebGPU 不可用；运行中断连后的重建设备/回退行为需真机样本。
3. **画质 A/B 测量**：§3 候选参数的同机位截图 + 帧时间/带宽矩阵，WebGPU/WebGL2 双侧。
4. **GPU 字节计数**：`renderer.info.memory` 只有 textures/geometries 计数，无 GPUBuffer/RT 字节；正式样本需补 GPU 侧字节口径。

## 6. 逐行审阅记录（C 域可写文件）

| 文件 | 总行数 | 已审阅行段 | 缺口 |
|---|---|---|---|
| `src/render.ts` | 486 | 1–486 全文：renderer/场景/相机、后处理构建与 disposer 登记、SSR/GTAO/Bloom/SMAA 释放、DRS 钩子、云层贴图、canvasTarget 深度附件重建；本轮改动 239–246 | — |
| `src/renderer_boot.ts` | 37 | 1–37 全文：`rendererState`、异步初始化恢复、错误面板与 `gl2=1` 重试 | — |
| `src/drs.ts` | 145 | 1–145 全文：动态分辨率缩放状态与重置 | — |
| `src/lighting_quality.ts` | 33 | 1–33 全文：亮度/质量档位映射 | — |
| `src/mesher_materials.ts` | 186 | 1–186 全文：材质/图集绑定与通道 | — |
| `src/atlas.ts` | 2115 | 头尾段（图集纹理创建/参数、导出边界） | 中间图集绘制数据段未逐行 |
| `src/fx.ts` | 1166 | grep 创建/释放关键点（粒子/掉落/箭矢/贴图） | 主体未逐行 |
| `src/horizon.ts` | 782 | 渲染段关键点 grep | 组缓存/远景构建细节未逐行 |
| `test/c_render_evidence.mjs` | — | 自写探针全文：legacy/cycle/backend 三模式、资源快照与分桶、console 收集、GPU 注入 | — |
| `test/render_audit.mjs` | — | 头部 | 主体未读 |
| `test/fantasy_viewpoints_audit.mjs` | — | 头部 | 主体未读 |
| 只读邻接 `src/tsl/SSRNode.patched.js` | — | dispose 1317–1333、RT/材质字段、history texture 路径 | 其余着色段未逐行 |

未覆盖（非本轮范围）：three 内部 RenderObject/程序缓存、GPUBuffer 字节、GPU 驱动 SwiftShader 以外路径、worker 堆。

## 7. 交付清单

1. **改动文件 + 行段**：
   - `src/render.ts`：239–246（aoNode disposer 补释放 GTAO 噪声 DataTexture，净 +7 行）。
   - `test/c_render_evidence.mjs`：本轮新增 `MODE/OUT_DIR/CHROME_FLAGS`、`preparePage`、`snapResources`、`diffByName`、`collectConsole`、`runCycle`、`runBackend`；legacy 默认行为不变。
2. **证据绝对路径**（根 `C:\Users\Saturn\Desktop\Minecraft Clone\`）：
   - `test\artifacts\round-2026-12-06\C\c-backend.json`
   - `test\artifacts\round-2026-12-06\C\backend-default.png` / `backend-gl2-forced.png` / `backend-gpu-lost-fallback.png`
   - `test\artifacts\round-2026-12-06\C\c-cycle-fantasy-pre-fix.json` / `c-cycle-fantasy.json`
   - `test\artifacts\round-2026-12-06\C\backend-probe.log` / `cycle-probe.log` / `cycle-probe-post-fix.log` / `tsc-C.log` / `contracts-C.log`
3. **修前/修后判据**：5×5 DataTexture 终态 5→1（回基线）；textures growth +12→+8；renderTargets growth 维持 +4（未闭合，§5-1）；几何增长在流式 churn 噪声带内；修后 5 步切档管线 ready、无异常。
4. **耗时**：后端三例探针 27.1 s；cycle 修前 11.572 s / 修后 11.756 s；typecheck 与契约见 §4 日志；全部浏览器探针 ≤30 s 单轮。
5. **仍缺正式样本**：见 §5 第 1–4 项（未命名 RT 对归属、真实 GPU 运行中丢失、画质 A/B 矩阵、GPU 字节口径）。
6. **共享文件触碰**：无。`main.ts` / `index.html` / `vite.config.ts` 只读；`tools/perf_visual_quality.mjs` 只读未改；本轮 `src/` 仅 `render.ts` 一处改动，探针在独占的 `test/c_render_evidence.mjs`。
