/* 可选 CPU 基准入口（?bench=1）。与主循环解耦，避免基准代码常驻 main 的控制流。
 * R65 帧内分段 CPU 计时：profileHot/recordHot/hotTopN 提供「段 → 函数」热点聚合——
 * ?profile=1 的帧分段框架在 main.ts（prof/profFrameEnd → window.__frameProfile，每 30 帧
 * 段平均），本模块补齐它没有的「段内 top-N 热点函数」维度，并把 main 的分段结果与
 * mesher 的流送细分计时（streamPerfSnapshot）合并进 runBench 输出，供审计工件一次取全。
 * 跨模块接线点（main.ts/mesher.ts 本轮白名单外，未接线）：其他模块可经
 * __hotProfileRecord(segment, name, ms) 全局钩子喂样本，hotTopN/runBench 自动聚合。 */
import { params } from './config';
import { heightAt } from './worldgen';
import { chunks, ckey, getChunk } from './world';
import { relightRegion } from './lighting';
import { buildChunkMesh, streamPerfSnapshot } from './mesher';
import { renderer } from './render';
import { W } from './wasm/wasm';

/* ============================================================
   R65 分段热点计时（段 → 函数 → { calls, ms } 聚合）
============================================================ */
export interface HotEntry { name: string; calls: number; ms: number }
const hotAcc = new Map<string, Map<string, { calls: number; ms: number }>>();
/** 记一笔段内耗时样本（非有限 / 负 ms 忽略——NaN 不污染聚合）。 */
export function recordHot(segment: string, name: string, ms: number): void {
  if (!(ms >= 0) || !Number.isFinite(ms)) return;
  let seg = hotAcc.get(segment);
  if (!seg) { seg = new Map(); hotAcc.set(segment, seg); }
  const e = seg.get(name);
  if (e) { e.calls++; e.ms += ms; }
  else seg.set(name, { calls: 1, ms });
}
/** 包裹任意函数调用：结果透传，耗时按 (segment, name) 聚合。 */
export function profileHot<T>(segment: string, name: string, fn: () => T): T {
  const t0 = performance.now();
  try { return fn(); }
  finally { recordHot(segment, name, performance.now() - t0); }
}
/** 段内 top-N 热点（按累计 ms 降序；ms 保留 3 位小数）。 */
export function hotTopN(segment: string, n = 5): HotEntry[] {
  const seg = hotAcc.get(segment);
  if (!seg) return [];
  return [...seg.entries()]
    .map(([name, e]) => ({ name, calls: e.calls, ms: Math.round(e.ms * 1000) / 1000 }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, Math.max(1, n));
}
/** 清空全部热点聚合（新一轮基准前调用）。 */
export function resetHotProfile(): void { hotAcc.clear(); }
(globalThis as Record<string, unknown>).__hotProfileRecord = recordHot;

export function runBench(): void {
  if (params.get('bench') !== '1') return;
  const wall = () => Date.now();
  let acc = 0;
  let t0 = wall();
  profileHot('heightAt', 'heightAt×200k', () => {
    for (let k = 0; k < 200000; k++) acc += heightAt((k * 7919) % 100000 - 50000, (k * 104729) % 100000 - 50000);
  });
  const tHeight = wall() - t0;
  const genN = 12;
  t0 = wall();
  profileHot('gen', 'getChunk×12', () => {
    for (let k = 0; k < genN; k++) getChunk((k - 6) * 4, (k % 5) * 4);
  });
  const tGen = wall() - t0;
  t0 = wall();
  profileHot('light', 'relightRegion×12', () => {
    for (let k = 0; k < genN; k++) {
      const c = chunks.get(ckey((k - 6) * 4, (k % 5) * 4));
      if (c) relightRegion((k - 6) * 4, (k % 5) * 4);
    }
  });
  const tLight = wall() - t0;
  t0 = wall();
  profileHot('mesh', 'buildChunkMesh×12', () => {
    for (let k = 0; k < genN; k++) {
      const c = chunks.get(ckey((k - 6) * 4, (k % 5) * 4));
      if (c) buildChunkMesh(c);
    }
  });
  const tMesh = wall() - t0;
  const d = document.createElement('div');
  d.id = 'bench';
  const backendInfo = (renderer as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend;
  const backend = backendInfo ? (backendInfo.isWebGPUBackend ? 'webgpu' : 'webgl2') : 'webgl';
  // R65 输出扩展：hot = 各段 top-5 热点函数；stream = 流送细分计时快照（读取即清零）；
  // frameProfile = main.ts ?profile=1 的帧分段累计（30 帧窗口，未开启时为 null）
  const frameProfile = (window as unknown as Record<string, unknown>).__frameProfile as Record<string, number> | undefined;
  d.textContent = JSON.stringify({
    backend, wasm: !!W, heightAt200k: +tHeight.toFixed(0), gen12: +tGen.toFixed(0), light12: +tLight.toFixed(0), mesh12: +tMesh.toFixed(0), acc: acc | 0,
    hot: { heightAt: hotTopN('heightAt'), gen: hotTopN('gen'), light: hotTopN('light'), mesh: hotTopN('mesh') },
    stream: streamPerfSnapshot(),
    frameProfile: frameProfile ?? null,
  });
  document.body.appendChild(d);
}
