# 性能：测量方法、当前策略与候选方向

本文件记录**可复现的测量方法**、**当前代码里已经落地的性能策略**、**r95-candidate 最终实测基线**，以及**尚未实测、暂缓实施的候选方向**。历史优化轮次的前后对比数字不在本文保留；未实测的候选不得写成收益。

## 测量与复现

### 帧时间 / 分段 CPU 探针

探针在真实浏览器里测量帧时间分布、分段 CPU 预算、渲染负载与流送细分：

```text
# 采集基线
node tools/perf_probe.mjs --out test/artifacts/perf/baseline.json

# 与基线对比
node tools/perf_probe.mjs --baseline test/artifacts/perf/baseline.json --out test/artifacts/perf/after.json
```

可选透传：`--pr <像素比>`、`--rd <视距>`。

采集场景：

- **idle** —— 玩家静止，核心区收敛后连续采样（测稳定态帧预算）；
- **fly** —— 创造飞行前进，连续采样（测流送压力：生成/补光/建网/远景交接）；
- **bench** —— 页面内 CPU 基准（`heightAt×200k` / 生成×12 / 光照×12 / 网格×12）。

口径约定：

- 帧率类指标取多次连续测量的中位数；CPU 分段耗时是直接计量的 CPU 时间，噪声更小。
- 报告会标注 renderer 字符串与 software 标记：头显浏览器在无 GPU 时走 SwiftShader 软件渲染，render 段数值会远大于真实显卡；CPU 段（physics/camera/sky/streaming/fx/hud/sim）在两种渲染器下都可比。
- 机器负载会影响绝对值；GPU 敏感测量应独占端口、串行执行，避免并行浏览器争用同一调试端口与集显造成假回归。

## 最终实测基线（r95-candidate，n=3）

环境：同一探针 `tools/perf_probe.mjs`，同机 headless Chrome，渲染器 ANGLE Intel Iris Xe D3D11（真实 GPU，非软件渲染），natural 世界、rd=18、场景 idle/fly/bench；两侧各 3 轮，中位数对比。证据：`test/artifacts/r95-candidate/perf-comparison-computed.json`、`performance-and-size-report.json`。

| 指标（中位数） | 基线 | 候选 | 变化 |
| --- | --- | --- | --- |
| idle FPS | 85.84 | 88.23 | +2.78%（1.028×） |
| fly FPS | 76.98 | 78.15 | +1.52%（1.015×） |
| idle 平均帧时间 | 11.65 ms | 11.33 ms | 0.973× |
| fly 平均帧时间 | 12.99 ms | 12.79 ms | 0.985× |
| bench mesh×12 | 29 ms | 19 ms | 0.655×（页内 CPU 基准，非实时帧预算） |

同合同页内基准另测：heightAt×200k 163→150ms、gen×12 69→49ms、light×12 337→244ms。

**统计边界**：n=3，本环境无 bootstrap/benchstat 等区间工具，未产出置信区间；两侧样本区间重叠（fly FPS 基线 75.18–80.95、候选 77.00–82.49）。帧率/帧时间为**弱正向、未达统计确认**，既不能判定为可靠改善，也不能判定为回归。

**目标口径判定（均无证据支持）**：

- **五倍速度（5× 吞吐/帧率）**：不支持。fly FPS 比 1.015×、idle 1.028×，页内基准最快的 mesh×12 吞吐约 1.53×，距 5× 差距很大。
- **帧时间减半**：不支持。平均帧时间 idle 0.973×、fly 0.985×，p50 两侧均为 11.1ms，p95 基本持平，远未到 0.5×。
- **测试耗时减半**：不支持。基线 `verify:full` 退出码 1（失败/短路），无同合同完整成功基线轮；候选成功轮墙钟不能与 aborted 轮比较。
- **内存**：仅 JS 堆单次快照（不含 GPU 显存、worker 堆与进程基线）；idle 堆中位 −33.4MB、fly 堆中位 +18.3MB，波动在样本噪声范围内。

### 其他复验入口

| 目的 | 命令 |
| --- | --- |
| 世界生成单区块耗时（genChunkData + stampWorldgenExt 的 p50/p95/max） | `node tools/gen_cost_probe.mjs` |
| 真实时钟基准：JS 实现 vs WASM 内核 | `node tools/bench_node.mjs` |
| 样本顶点/四边形数与光照 BFS 队列峰值 | `node tools/mesh_stats.mjs` |
| 生产构建下 JS 堆/帧率平台值 | `node tools/prod_memory_probe.mjs` |
| 长时探索内存/流送观察 | `npm run test:long`（`tools/long_exploration_probe.mjs`） |

## 当前落地的性能策略

机制细节见 [architecture.md](architecture.md)「性能与内存策略」「渲染层级」，这里只列与性能相关的设计要点：

- **对象池化**：Mesh、顶点缓冲、粒子、掉落物、投掷物、生物模型固定容量池化，稳态零分配。
- **帧预算分批**：流送、远景/地平线重建、网格重建、流体/作物 tick 在帧预算内分批，自适应泵按帧时长 EMA 缩放吞吐。
- **脏检查**：HUD 状态条/经验条/名牌/罗盘按状态键跳过重绘；网格只在数据变化时重建。
- **组网格**：近景 4×4 区块合并为组网格，区块自身 Mesh 不进场景；组缓冲槽位式增量更新，变化段局部上传。
- **worker 亲和与去重**：补光/建网优先派给已持有该区块 3×3 邻域的 worker；同版本网格请求在途时不重复派发；worker 缓存失步时清版本记录后重派（带数据），不走主线程兜底重建。
- **载荷裁剪**：邻域按 `maxY+1` 截断发送；worker 端槽位尾部与光照装配区显式清零。
- **去分配**：红石洪泛用扁平栈、线指向用位掩码；存档指纹用 64 位结构哈希，不做全量 JSON 序列化；音频/相机/远景等每帧空分配路径已做复用或早退。
- **画质自适应（弱机兜底）**：帧时间分布 p90 持续超出垂直同步周期 ×1.5 时关闭 SMAA，p90 回落并连续多次判定后恢复；判定用 p90 而非均值/EMA，避免阈值附近反复开关。

## 存档写入：分段增量落盘

- **结构**（`src/save_segments.ts`）：存档拆成固定段 + 每区块分片两层。固定段逐段单独存记录，用段级指纹判断是否重写；区块编辑按分片单独存记录，只写变动分片；备份同样走分段。
- **兼容与迁移**：读档先读分段清单，清单缺失或任一层指纹不符 → 回退旧版单条大记录；首次分段写入成功后在同一事务里删除旧记录（干净迁移）；`restoreBackup` / `importWorldBackup` / `clearSave` 同时覆盖新旧两种格式。
- **回归测试**：`tools/save_segment_test.mjs`（段切分/拼回/分片/哈希口径）、`tools/save_compat_test.mjs`（浏览器内真实 IndexedDB：旧档 → 迁移 → 逐字段一致 → 备份 → 恢复 → 清档）、`tools/save_roundtrip_test.mjs`（编解码往返）。

## 候选方向（未实测，暂缓；不作为收益承诺）

以下方向是审计中提出的候选，**尚未在本机实测**，不代表已有收益；实施前需用上面的探针做判决性实验：

- **自动动态分辨率（DRS）**：帧时间驱动、宽裕时回到原生分辨率；手动兜底开关 `?pr=<像素比>` 已保留（`src/config.ts` 的 `effRes()` 支持 URL 覆盖，探针 `--pr` 透传）。自动 DRS 需与 SMAA 联动，收益量级待实测。
- **GPU 侧测量基建**：three r185 支持 `trackTimestamp: true` + `resolveTimestampsAsync('render')` 读取真实 GPU 帧时间（缺能力时返回 undefined，需判空），用于区分主循环 CPU 瓶颈与 GPU/合成侧瓶颈。
- **天空/云层 overdraw**：天空穹顶全屏先画、两层超大云面的冗余绘制，需配合截图与帧时间实测再决定是否后置或缩幅。
- **地形各向异性采样单价**：16× aniso 的 GPU 单价待实测。
- **流送 light 切片缓冲池化**：涉及 worker 消息协议改动，风险收益比待评估。
- **`stampWorldgenExt` 下沉 worker**：含生态盖章噪声采样，需先拆分主线程登记表。

## 边界说明

- 集显/集显级 GPU 上，剩余帧尾可能落在 GPU 提交、合成或浏览器侧，而不是主循环 JS；继续压主循环 CPU 的边际收益需以实测归因为准。
- 本文不记录「每处执行必须提升若干倍」之类的目标口径；优化是否成立以探针复测与回归门禁为准。
