/* 可选 CPU 基准入口（?bench=1）。与主循环解耦，避免基准代码常驻 main 的控制流。 */
import { params } from './config';
import { heightAt } from './worldgen';
import { chunks, ckey, getChunk } from './world';
import { relightRegion } from './lighting';
import { buildChunkMesh } from './mesher';
import { renderer } from './render';
import { W } from './wasm/wasm';

export function runBench(): void {
  if (params.get('bench') !== '1') return;
  const wall = () => Date.now();
  let t0 = wall(); let acc = 0;
  for (let k = 0; k < 200000; k++) acc += heightAt((k * 7919) % 100000 - 50000, (k * 104729) % 100000 - 50000);
  const tHeight = wall() - t0;
  const genN = 12;
  t0 = wall();
  for (let k = 0; k < genN; k++) getChunk((k - 6) * 4, (k % 5) * 4);
  const tGen = wall() - t0;
  t0 = wall();
  for (let k = 0; k < genN; k++) {
    const c = chunks.get(ckey((k - 6) * 4, (k % 5) * 4));
    if (c) relightRegion((k - 6) * 4, (k % 5) * 4);
  }
  const tLight = wall() - t0;
  t0 = wall();
  for (let k = 0; k < genN; k++) {
    const c = chunks.get(ckey((k - 6) * 4, (k % 5) * 4));
    if (c) buildChunkMesh(c);
  }
  const tMesh = wall() - t0;
  const d = document.createElement('div');
  d.id = 'bench';
  const backendInfo = (renderer as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend;
  const backend = backendInfo ? (backendInfo.isWebGPUBackend ? 'webgpu' : 'webgl2') : 'webgl';
  d.textContent = JSON.stringify({ backend, wasm: !!W, heightAt200k: +tHeight.toFixed(0), gen12: +tGen.toFixed(0), light12: +tLight.toFixed(0), mesh12: +tMesh.toFixed(0), acc: acc | 0 });
  document.body.appendChild(d);
}
