#!/usr/bin/env node
// E 域增量审计 · 地图同步扫点静态核查（tools/checks/ux_map_scan_audit.mjs）
//
// 背景：src/map.ts 的地形底图 / 小地图 / 文明地标扫描是否在主循环里做同步全量扫描。
// 本脚本不启动浏览器、不跑帧率测量（性能矩阵归 B/C 锁定窗口）；只做源码静态核查，
// 输出每个扫点的：行段、采样网格规模、调用入口、是否同步、是否有缓存/过期取消/异步下沉。
//
// 用法：node tools/checks/ux_map_scan_audit.mjs
// 产物：test/artifacts/round-2026-12-05/E/map-scan-audit.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const src = fs.readFileSync(path.join(root, 'src', 'map.ts'), 'utf8');
const lines = src.split(/\r?\n/);

// 静态登记的扫点（行号口径对应当前工作树；脚本同时回读该行文本做交叉验证）
const scanPoints = [
  {
    id: 'MAP-BASE',
    symbol: 'ensureMapBase',
    line: 187,
    entry: '打开地图 / 平移超阈值 / 切缩放档位（drawMap:300-301、mapScaleBtn、mapFollowBtn、toggleMap）',
    grid: '256×256 = 65536 格；每格 heightAt()，着色通道复用 hgrid，另查 overworldBiomeAt()',
    sync: true,
    cache: 'mapBase 位图 + hgrid 跨两次通道复用；平移/缩放失效后整表重建',
    cancellation: '无（无任务令牌 / 版本号，旧结果不可取消）',
    async: '无（未下沉 Worker / 未分片让出主线程）',
  },
  {
    id: 'MINI-TERRAIN',
    symbol: 'refreshMiniTerrain',
    line: 75,
    entry: 'drawHUDNavigation 每 100ms 节流；玩家移动 64 格刷新',
    grid: '64×64 = 4096 格；每格 heightAt() + overworldBiomeAt()',
    sync: true,
    cache: 'miniBase 位图；按移动距离失效',
    cancellation: '无',
    async: '无',
  },
  {
    id: 'CIV-SITES',
    symbol: 'scanCivSites / refreshCivSites',
    line: 122,
    entry: '地图打开时 refreshCivSites（4000ms / 1024 格节流）；scheduleCivScan 延时 80ms',
    grid: '环形外扩扫描，上限 maxRadius=16384；每环每格调 def.center(rx,rz)；cachedCivCenter 2s 缓存',
    sync: true,
    cache: 'civCenterCache（>32768 条清空）',
    cancellation: '无（setTimeout 回调不可取消）',
    async: '无',
  },
  {
    id: 'LANDMARK-SCAN',
    symbol: 'listLandmarks',
    line: 245,
    entry: 'drawMap 内随地图绘制枚举 12 类结构中心（village/sky/pyramid/...）',
    grid: '每类按各自单元格尺寸在 ±radius(≤300) 内循环；结构中心查询',
    sync: true,
    cache: '无独立缓存（每帧随绘制重算，受 33ms 绘制节流约束）',
    cancellation: '无',
    async: '无',
  },
];

function lineText(n) { return lines[n - 1]?.trim() ?? ''; }

const report = {
  domain: 'E 玩法/动画/体验',
  checkedAt: new Date().toISOString(),
  sourceFile: 'src/map.ts',
  sourceLines: lines.length,
  keywords: {
    worker: /Worker|new Worker|postMessage/.test(src),
    asyncChunk: /requestIdleCallback|setTimeout\(\s*\(\)\s*=>|await\s+new\s+Promise/.test(src),
    cancelToken: /token|cancellation|stale|cancel/i.test(src),
    rAF: /requestAnimationFrame/.test(src),
  },
  scanPoints: scanPoints.map((p) => ({ ...p, sourceLine: lineText(p.line) })),
  observations: [
    'ensureMapBase 在主循环 drawMap 内同步重建 65536 格高度/群系采样；首开地图与每次缩放/大平移都可能阻塞主线程。',
    '小地图 4096 格采样受 100ms 节流；文明地标扫描受 4s/1024 格节流。',
    '迷雾层已按粗格降采样（step>2 起 fogCellChunks 递增），是既有的主线程减负措施。',
    '本轮未持 DUT 锁、未跑帧耗时测量；可观测钩子：window.__mcFrameCpuMs（main.ts:554）、__frameProfile（main.ts:158-162）。',
  ],
  feasibility: {
    incrementalTiling: '按 (区块格, mapScaleIndex) 缓存已采样地形瓦片；平移只补新落入视口的瓦片，缩放复用同档瓦片。代价：缓存内存与编辑/探索失效同步。',
    staleCancel: '每次扫描携带递增令牌；回调落地前比对令牌，过期结果丢弃。代价：少量废算，避免旧地图覆盖新视野。',
    asyncOffload: '高度/群系采样下沉 Worker；主线程只提交视口范围、回贴位图。代价：采样接口需可序列化、与存档/世界编辑的一致性保证；属跨域（D/B）改动，需单独评估。',
  },
};

const outDir = path.join(root, 'test', 'artifacts', 'round-2026-12-05', 'E');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'map-scan-audit.json');
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(`[ux-map-audit] wrote ${path.relative(root, outFile)}`);
console.log(`[ux-map-audit] sync scan points: ${scanPoints.length}; worker=${report.keywords.worker} cancelToken=${report.keywords.cancelToken}`);
