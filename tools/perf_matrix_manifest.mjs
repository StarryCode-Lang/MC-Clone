// ============================================================================
// E 包 2K@90 性能矩阵 —— 第二批量测清单（本批不执行，等待收口指令后启用）
//
// 矩阵：4 世界 × 2 模式 × 3 画质 = 24 格；每格 ≥3 轮、每轮 ≥30s 采样（--ms 30000），
//   轮间重启页面（独立子进程）或至少重新预热，避免缓存热态偏差；报中位数与最好值。
// 场景：每格 idle / walk / fly 三种运动（fly 压几何流送上限），可选固定巡游路径。
// 端口编排：本执行体 8796 / 9466；其它执行体 8792/8793/8795、9456/9461/9465，避让。
// ============================================================================

export const WORLDS = ['natural', 'fantasy', 'nether', 'end'];
export const GAMEMODES = ['survival', 'creative'];
export const QUALITIES = [0, 1, 2];
export const MOTIONS = ['idle', 'walk', 'fly'];

// 固定项（口径章节硬事实）
export const FIXED = {
  rd: 16,
  fov: 80,
  seed: 1337,
  drs: 'off',               // URL ?drs=0；原生组 renderScale=1
  nativeRenderScale: 1,
  compatRenderScale: 0.55,  // 兼容档另记（约 1408×792）
  targetHz: 90,
  frameBudgetMs: 1000 / 90, // 11.11ms
  width: 2560,
  height: 1440,
  roundsPerCell: 3,
  sampleMs: 30000,
  warmMs: 12000,
  longExplorationMs: 1_200_000, // ≥20 分钟长途探索（可分段拼接）
};

/** 24 格清单展开：world × gamemode × quality。 */
export function buildCells() {
  const cells = [];
  for (const world of WORLDS) {
    for (const gamemode of GAMEMODES) {
      for (const quality of QUALITIES) {
        cells.push({ world, gamemode, quality, motions: MOTIONS });
      }
    }
  }
  return cells;
}

// 每格必报指标（与探针 results.json 字段对应；探针未覆盖的在报告里写“不可分/未测”）
export const METRICS = {
  fps: '呈现 FPS（presentedFrames ×1000 / 窗口时长）',
  frameTime: ['p50', 'p95', 'p99 帧时间（ms）', '1% low（ms 与 FPS）'],
  overBudgetRatio: 'dt > 11.1ms 的帧比例',
  segments: 'CPU 主线程 / GPU 分段；探针无分段时写“不可分”',
  streamBacklog: 'pending 区块数随时间（streamDiagnostics）',
  coreGaps: '可见核心区缺口四分类：dataPending / meshPending / emptyHandled / meshBuiltNotShown',
  geometry: ['三角形数', 'draw call 数'],
  memory: 'GPU / JS / WASM 内存',
  backend: '实际后端 WebGPU / WebGL2 回退（实测记录，不假设）',
  renderer: 'WEBGL_debug_renderer_info / WebGPU adapter 字符串（headless 与 headed 各记一次）',
};

// 未达 90 的格子必须给出，禁止粉饰：
//   - 实测上限 fps；
//   - 瓶颈归因（CPU 主线程流送 vs GPU vs 呈现）；
//   - 该格子下已知最优配置建议。
export const FAILURE_REPORT_RULES = {
  noEstimate: '不许伪造/估算/外推数字；失败格子标“未测”并说明原因，不用别的格子填充。',
  medianAndBest: '每格报中位数与最好值，不许只挑最好值。',
  longRun: '长途探索只报趋势与最差 1 分钟，不只报平均。',
};
