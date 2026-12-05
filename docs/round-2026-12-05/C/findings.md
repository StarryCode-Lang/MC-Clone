# C 域发现清单（画质 / GPU / 渲染链路）

- 域：C（src/render.ts、src/renderer_boot.ts、src/async_recovery.ts、src/drs.ts、src/mesher_materials.ts、src/atlas.ts、src/tileuv.ts、src/lighting_quality.ts、src/weather.ts、src/tsl/）
- 起点 commit：`9235144`；本轮改动分域提交，哈希见交付回复。
- 证据口径：`source: this-round` 为本轮静态复算或新测；历史性能数字未复用。GPU 计时 / 视觉批量对照属阶段二，须持 DUT 锁；被污染轮次标 `interfered`，不进统计。
- 边界：不改 src/main.ts、src/config.ts、src/blocks.ts、src/blocktables.ts、src/types.ts、src/save*、src/cache.ts、src/mesher.ts、src/worldgen*、test/；跨域诉求见 `change-requests.md`。

---

## FND-C-001
- 位置: src/render.ts 木星气态巨行星程序化纹理（修复前 336-355；修复后 340-362）
- 条件: 奇观世界低垂巨行星的 1024×512 等距圆柱条带纹理，经度方向闭环（RepeatWrapping）。
- 影响: 旧算法噪声第一坐标用 `u*7.3`、明暗波纹用 `u*21.0`（21.0 不是 2π 的整数倍），u=0 与 u=1 两侧噪声域不连续，闭环处出现一条纵向接缝；环带在接缝两侧错位。
- 复现: 本轮未引用任务书先验数字，用 Node 探针按 src/noise.ts 逐位复刻 hash2/vnoise/fbm 重算（`node test/c_jupiter_seam_probe.mjs`）。修复前基线：闭环列平均 RGB 通道差 **45.80**，域内相邻列对照 4.10，**376/512** 行接缝差 >20，闭环差为域内邻差的 **11.16×**。
- 最小修复:
  1. 经度噪声改环面映射：`θ=2πu`，`(cx,sx)=(cosθ·K, sinθ·K)`，K=1.5；fbm 第一坐标 `cx+warp`、第二坐标 `sx+(lat·11.5+warp·0.7)`，u=0/1 取到同一组环面坐标。
  2. 明暗波纹改 `sin(θ·3 + flow·5.0)`，3 个整数周期，闭环连续。
  3. 相邻色带按分数位置线性混合（消除 8 段硬调色板在阈值边界的成组跳变）。
- 回归: 修复后探针：闭环平均通道差 **4.31**，域内邻差 4.50，>20 行 **14/512**，闭环/内部比 **0.958**（闭环不再劣于域内邻差）；残留 >20 行为色带阈值附近的量化跳变，域内同样存在，非接缝。极点行（y=0/511）沿经度标准差：pre 38.52/39.88 → post 39.73/41.25，同量级，属等距圆柱投影极点收敛的固有表现，未引入新的纵向接缝。
- 分类: 本轮复现 + 已修复（确定性 / 静态可复核）。
- 证据: `test/artifacts/round-2026-12-05/C/jupiter-seam.json`（含逐行差值、极点标准差、前后统计，确定性探针产物）；视觉复核截图 `fantasy-planet.png`、`fantasy-horizon.png`（`test/artifacts/round-2026-12-05/C/`，q2/WebGPU/seed 1337），可见弧形云带连续，未观察到明显纵向接缝；主证据仍是确定性探针 JSON。
- 复核范围: 昼夜 tint、天气明暗、雾（planet `fog:false`）、建筑主体、透明构件、远景切换均不经过该纹理；环带/极点/昼夜/雾处未见新接缝。

## FND-C-002
- 位置: src/main.ts:189-190（`__mcPlaying` 计算后无条件调用 `drsFrame`）；src/drs.ts 全文无 playing/locked 判定。
- 条件: 菜单停留、首次铺块、标签页后台等非游玩时段出现帧时间尖峰。
- 影响: main.ts:187-188 注释声明「只有真正在玩（锁指针 / 触屏 / `?playing=1` / 探针）时才做质量自适应，菜单与首铺尖峰不进判定」，但 `drsFrame(dt*1000)` 每帧无条件喂给 DRS；暖启动 240 帧之后，菜单/后台尖峰仍可能触发降分辨率，与设计意图不符。
- 复现: 静态可核实：`__mcPlaying` 全局已计算，但 drs.ts 读取链路中无该标记。
- 最小修复: 二选一——(a) main.ts 在 `!__mcPlaying` 时跳过 `drsFrame` 并清空 DRS 样本窗；(b) drs.ts 入口接收 playing 标志，非游玩态只复位样本不做升降档。属主控域门禁参数，见 `change-requests.md` CR-C-01。
- 回归: 待主控改后补浏览器用例：菜单静置 30s 不触发 DRS 降档；进入游玩后尖峰仍能正常降级。
- 分类: 静态可核实（跨域请求，C 不改 main.ts）。
- 证据: 代码位置见上；`docs/round-2026-12-05/C/change-requests.md` CR-C-01。

## FND-C-003
- 位置: 全 src 检索 `contextlost/contextrestored/deviceLost/lost event` 无命中；src/renderer_boot.ts 仅覆盖 `renderer.init` 初始化失败路径。
- 条件: 运行期 WebGPU 设备丢失（驱动重置、显卡断电、长挂后恢复）或 WebGL2 上下文丢失。
- 影响: 没有事件登记 → 不会触发管线重建、用户提示或后端回退；页面可能静默黑屏 / 继续渲染空帧，且旧 GPU 资源无明确回收路径。当前启动期后端不可用已有 WebGL2 回退（renderer_boot.ts），但运行期丢失不在覆盖内。
- 复现: 静态可核实（grep 无命中）；真实上下文丢失回归需专门注入用例，本轮未执行。
- 最小修复: renderer 就绪后登记后端 lost 事件 / canvas `webglcontextlost`（preventDefault）+ `webglcontextrestored`；统一接入 async_recovery 的失败标记与 `ensurePostProcessing` 重建链路。启动序列在 main.ts，见 `change-requests.md` CR-C-02。
- 回归: 待补：浏览器注入上下文丢失 → 页面进入明确失败态 / 可重建，不泄漏 RT 与材质。
- 分类: 待复核（静态缺口确认；运行时路径未实测）。
- 证据: 代码检索记录；`docs/round-2026-12-05/C/change-requests.md` CR-C-02。

## FND-C-004
- 位置: src/render.ts:263-273；src/async_recovery.ts 状态机。
- 条件: 可选后处理模块（TSL/SMAA/GTAO/Bloom/SSR）一次加载失败（弱网、解析错误、瞬时资源失败）。
- 影响: `result === 'failed'` 后置 `ready=false`；30ms 退避重试只在 `loading` 态调度（render.ts:147-148），failed 态不再自动重试，要等下一次 `setVisualQuality/setSmaa` 才重建。弱网偶发失败会长期停在直接渲染路径，无自愈。
- 复现: 静态可核实：failed 分支只 `console.warn`，无重试登记。
- 最小修复: failed 态登记有上限的退避重试（如 30s→60s，最多 N 次），或在页面 `visibilitychange` 回前台时重试；C 域可改 render.ts 调度，不碰 main。
- 回归: 待补：注入模块加载失败 → 观察到退避重试与最终恢复；不重复堆积管线。
- 分类: 静态可核实。
- 证据: src/render.ts:263-273；src/async_recovery.ts。

## FND-C-005
- 位置: src/render.ts:193-205（SSR 全局 `roughnessNode=0.55`、`metalnessNode=0.15`）；src/mesher_materials.ts 无 per-block 金属度/粗糙度通道。
- 条件: 金属块、铜/铜氧化、宝石、玻璃与石土/木材同屏参与 SSR。
- 影响: 反射强弱与高光不按材质区分——金属应更高反射、宝石/玻璃应有不同透反射，当前全部走同一组全局常数；这是 WebGPU/WebGL2 管线可落地的近似光追占位，不冒充硬件光追。
- 复现: 静态可核实。
- 处理: 本轮不改 ABI（需 mesher 增加材质属性通道并在 TSL 读取，跨 B 域）；列入后续路线。材质现状逐类登记见 `materials-coverage.md`。
- 回归: 待 B 域通道落地后，按金属/铜/玻璃/石土分组对比反射强度。
- 分类: 设计限制 / 待复核。
- 证据: src/render.ts:193-205；src/mesher_materials.ts。

## FND-C-006
- 位置: src/render.ts:449-462（云层 256² 纹理）。
- 条件: 云纹理 `fbm(x*0.03, y*0.03)` 配 `RepeatWrapping`、repeat 8×8。
- 影响: 与 FND-C-001 同类的非周期噪声平铺：闭环两侧噪声不连续，接缝在 8×8 平铺中重复 64 次。云层高度高、alpha 软过渡，视觉上不显眼，但属同类未闭合项。
- 复现: 静态可核实；本轮未改（可用同一环面手法处理）。
- 最小修复: 经度/纬度同样改环面映射，或降低平铺频率并做边缘羽化。
- 分类: 待复核（次要不闭合项）。
- 证据: src/render.ts:449-462。

## FND-C-007
- 位置: src/atlas.ts 画布 2048×5760；src/tileuv.ts；test/contracts/atlas_capacity.ts。
- 条件: 图集 16 列 ×45 行 = 720 槽；契约账本实测 `firstFree=715`、`maxUsed=714`，仅剩 5 个空闲槽。
- 影响:
  - 显存：RGBA8 单层 `2048×5760×4 = 47,185,920 B ≈ 45.0 MiB`；含完整 mipmap ≈ **60.0 MiB**。Iris Xe 为共享内存，需与帧缓冲 / 后处理 RT 争用。契约注释（atlas_capacity.ts:10）只给「11.8M 像素可忽略」，未折算字节，口径偏乐观。
  - 布局变更代价：若要改图集布局，必须一次贯通 tileuv / atlas / kernel.ts UVT / Rust mesher.rs ATLAS_ROWS / far_lod 行翻转 / LOD / 物品图标 / mip 边距 / 设备上限（WebGPU maxTextureDimension 8192，当前 5760 余量 2432）；并与 B 域交叉复核 ABI 与生成指纹。本轮未改布局。
- 复现: `node test/contracts/atlas_capacity.ts` → 29 项 PASS，账本 720 / firstFree 715 / maxUsed 714；显存账为手算（见 effects-cost.md §1 图集行）。
- 分类: 静态可核实 / 容量风险。
- 证据: `test/artifacts/round-2026-12-05/C/atlas-capacity-contract.json`；test/contracts/atlas_capacity.ts。

## FND-C-008
- 位置: src/mesher_materials.ts（matWater `DoubleSide` + `depthWrite:false`；彩玻璃/玻璃板 transparent；红石线 alphaTest 裁空）。
- 条件: 水、彩玻璃、玻璃板、叶/藤蔓、云、下界/末地门户同屏交叠。
- 影响: three 按对象距离排序，交叉薄壁（玻璃接水、云遮门户）仍可能出现透明顺序闪面；深度写入关闭的水体不参与遮挡剔除精度判断。本轮静态记录，叠序视觉回归待阶段二截图核对。
- 复现: 静态可核实；运行时叠序未实测。
- 最小修复: 视问题严重度再定：细分 renderOrder、近距透明体单独排序，或评估玻璃恢复 depthWrite。
- 分类: 待复核。
- 证据: src/mesher_materials.ts；materials-coverage.md 透明构件行。

## FND-C-009
- 位置: src/render.ts 管线重建 / dispose 链路（render.ts:230-257 `disposePipeline` 与 disposers 登记）；three.js `info.memory.textures / geometries` 计数观测。
- 条件: 同会话反复切画质档 10 轮（q2→q1→q2→q0→…，每轮 `setVisualQuality` 触发后处理管线重建）。
- 影响: 纹理计数四世界同型单调滞留，10 轮后净增 **+24**（natural 29→53、fantasy/nether/end 30→54）；逐行 q2 峰值逐轮上台阶（32→38→41→47→53），未回收回到基线。几何体增长不稳定：natural +29（156→185）、fantasy +14（174→188）、end +22（82→104）、nether 0（71→71）。长时间反复切档存在 GPU 资源缓慢累积风险；本轮会话时长有限，未判定为泄漏还是惰性缓存。
- 复现: 持 DUT 锁浏览器取证，`test/c_render_evidence.mjs` → `cycleResource`；原始 JSON `test/artifacts/round-2026-12-05/C/c-evidence-<world>.json`。四世界 consoleErrors=0、shaderDiagnostics=0，无渲染报错伴随。
- 最小修复（待定性后排期）:
  1. 先定位滞留身份：逐代打印 disposers 登记的 RT / 材质 / 纹理引用，区分 SMAA edges/weights/blend、SSR/AO/Bloom RT、惰性环境/云纹理三类。
  2. 确认未 dispose 的 GPU 资源后补入旧代 `disposePipeline`；几何体增长需确认是否为 chunk 网格重传（B 域流送）还是残留 ext 几何。
  3. 回归口径：连续 20–30 轮切档后 textures/geometries 应回到首轮基线附近。
- 回归: 待补：长循环（≥30 轮）计数曲线 + 三类资源身份归类；本轮仅 10 轮观测。
- 分类: 本轮实测观察 / 待定性（不预判为泄漏）。
- 证据: `test/artifacts/round-2026-12-05/C/c-evidence-natural.json`、`c-evidence-fantasy.json`、`c-evidence-nether.json`、`c-evidence-end.json`（`cycleResource.before/after/rows/growth`）。

---

## 未覆盖 / 待复核清单（诚实标注）

- 本轮已测（持 DUT 锁，见 effects-cost.md §2/§3/§5）：四世界 q2 整帧 GPU/CPU p50、readyMs、q0/q1/q2 bundle 对照、10 轮切档资源计数、四世界同机位截图。仍未测：逐 pass 单价（无 pass 级 timer）、冷启动内部分段（脚本解析 / 图集构建 / shader 首编无埋点）、SMAA 单独开关对照。主包基线（改动前）：入口 chunk 941.60 kB / gzip 329.42 kB，three.tsl chunk 861.39 kB / gzip 237.42 kB（source=peer，本轮未重复该实验）。
- 运行期设备丢失 / 上下文丢失恢复（FND-C-003）、后处理失败自愈（FND-C-004）需专门浏览器注入用例。
- SSR/GTAO/Bloom/SMAA 的逐 pass 裁剪可见性与复用缓冲，当前管线只暴露整帧 GPU 时间戳（`?gputimer=1` → `__mcGpuMs`），逐 pass 隔离需新增 pass 级计时器，见 effects-cost.md 口径说明。
- 机器口径（source=peer）：i7-11370H / 15.8 GB / Iris Xe 30.0.101.1003；主显示器逻辑 1260×840，原生 2560×1440 不存在；90fps@2K 物理上大概率不可达，报告照实写差距与解锁条件。
