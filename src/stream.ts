/* Worker 池与流送调度：gen（地形+结构+tops）与 mesh（网格属性）移出主线程
 * - 主线程保留同步回退（getChunk / buildChunkMesh）：worker 未就绪或结果未及时到达时照旧工作
 * - 网格结果带版本号：编辑使版本变化时丢弃过期结果
 * - 传输全部走 transferable（零拷贝移交）
 */
import { chunks, ckey, chunkEdits } from './world';
import { markFarDirty, NEAR_R, applyMeshResult } from './mesher';
import { player } from './player';

const NUM = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));

export const stream = {
  ready: false,
  workers: [] as any[],
  inflightGen: new Set<string>(),
  meshVer: new Map<string, number>(), // key → 派发时的版本
  genDone: [] as string[],            // gen 完成、待补光+网格的近景区块
  meshQueue: [] as string[],          // 网格派发失败（邻域未就绪）的重试队列
  meshQueued: new Set<string>(),
  stats: { gen: 0, mesh: 0, dropped: 0 },
};

let rr = 0; // 轮询指针

export function initStream(seed: number, sea: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Worker === 'undefined') { resolve(false); return; }
    let readyN = 0, failN = 0, finished = false;
    const done = () => { if (finished) return; finished = true; stream.ready = readyN > 0; resolve(stream.ready); };
    for (let i = 0; i < NUM; i++) {
      const w = new Worker(new URL('./wasm/worker.ts', import.meta.url), { type: 'module' });
      w.onerror = () => { failN++; if (readyN + failN === NUM) done(); };
      w.onmessage = (e: MessageEvent) => onWorkerMessage(w, e.data);
      w.onmessageerror = () => { failN++; };
      w.postMessage({ type: 'init', seed, sea });
      // ready 信号异步到达
      const waitReady = (ev: MessageEvent) => {
        if (ev.data.type === 'ready') { readyN++; stream.workers.push(w); w.removeEventListener('message', waitReady); if (readyN + failN === NUM) done(); }
        else if (ev.data.type === 'initfail') { failN++; w.removeEventListener('message', waitReady); if (readyN + failN === NUM) done(); }
      };
      w.addEventListener('message', waitReady);
    }
    // 兜底：worker 迟迟不响应（虚拟时间/环境异常）时无条件放行——readyN>0 则用 worker，否则走同步回退
    setTimeout(() => done(), 3000);
  });
}

function idleWorker(): any {
  // 轮询取一个 worker（不做占用跟踪：消息队列天然缓冲，v8 侧任务堆积代价可接受）
  if (!stream.workers.length) return null;
  const w = stream.workers[rr % stream.workers.length];
  rr++;
  return w;
}

// —— 请求入口（updateChunks 每帧调用；内部限速） ——
export function requestGen(cx: number, cz: number) {
  const key = ckey(cx, cz);
  if (stream.inflightGen.has(key) || chunks.has(key)) return;
  stream.inflightGen.add(key);
  const w = idleWorker();
  if (w) w.postMessage({ type: 'gen', cx, cz });
  else { stream.inflightGen.delete(key); } // 无可用 worker：主线程同步路径兜底
}

export function requestMesh(c: any, id: number) {
  // 3×3 邻域数据必须已在主线程（缺失则本帧跳过，下帧重试）
  const DSZ = 16 * 16 * 512;
  const data: ArrayBuffer[] = [], light: ArrayBuffer[] = [], my: number[] = [], ll: number[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    if (!ch || !ch.data) return false;
    data.push(ch.data.slice().buffer); // 拷贝后 transfer（主线程保留原件）
    light.push(ch.light ? ch.light.slice().buffer : new ArrayBuffer(DSZ));
    my.push(ch.maxY || 0); ll.push(ch.light ? ch.light.length : 0);
  }
  const w = idleWorker();
  if (!w) return false;
  stream.meshVer.set(ckey(c.cx, c.cz), id);
  w.postMessage({ type: 'mesh', id, cx: c.cx, cz: c.cz, ytop: Math.min(512, (c.maxY || 0) + 1), my, ll, data, light },
    [...data, ...light]);
  return true;
}

// —— 结果处理 ——
function onWorkerMessage(w: any, m: any) {
  if (m.type === 'gen') {
    const key = ckey(m.cx, m.cz);
    stream.inflightGen.delete(key);
    if (chunks.has(key)) { stream.stats.dropped++; return; } // 主线程已同步生成：丢弃
    const c: any = { cx: m.cx, cz: m.cz,
      data: new Uint8Array(m.data), light: null, mesh: null, wmesh: null,
      maxY: m.maxY, tops: new Int16Array(m.tops), topType: new Uint8Array(m.topType),
      bots: new Int16Array(m.bots), botType: new Uint8Array(m.botType),
      lodFar: false, dataFreed: false, meshVer: 0, emitters: [] };
    // 玩家编辑回放（数据释放重建同路径）
    const em = chunkEdits.get(key);
    if (em) for (const [i, t] of em) c.data[i] = t;
    chunks.set(key, c);
    // 远/近归类：远景区块由合并组网格负责（lodFar 置位），近景进入补光+网格队列
    const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
    const near = Math.max(Math.abs(m.cx - pcx), Math.abs(m.cz - pcz)) <= NEAR_R;
    c.lodFar = !near;
    stream.stats.gen++;
    if (near) stream.genDone.push(key);
    markFarDirty(m.cx, m.cz);
    return;
  }
  if (m.type === 'mesh') {
    const c = chunks.get(ckey(m.cx, m.cz));
    if (!c) return;
    if (m.fail) return; // 容量超限：主线程同步重建
    const ver = stream.meshVer.get(ckey(m.cx, m.cz)) || 0;
    if ((c.meshVer || 0) !== ver) { stream.stats.dropped++; return; } // 编辑已使结果过期
    applyMeshResult(c, {
      pos: new Float32Array(m.pos), shade: new Float32Array(m.shade), skyl: new Float32Array(m.skyl),
      blockl: new Float32Array(m.blockl), uv: new Float32Array(m.uv), ind: new Uint32Array(m.ind),
      wpos: new Float32Array(m.wpos), wshade: new Float32Array(m.wshade), wskyl: new Float32Array(m.wskyl),
      wblockl: new Float32Array(m.wblockl), wuv: new Float32Array(m.wuv), wind: new Uint32Array(m.wind),
    });
    stream.stats.mesh++;
  }
}

// 供 updateChunks 的派发决策
export function streamReady() { return stream.ready; }
export function inflightGenCount() { return stream.inflightGen.size; }

// gen 完成队列取空
export function drainGenDone(): string[] {
  const d = stream.genDone.slice();
  stream.genDone.length = 0;
  return d;
}
// 网格派发失败入重试队列
export function meshQueuePush(key: string) {
  if (!stream.meshQueued.has(key)) { stream.meshQueued.add(key); stream.meshQueue.push(key); }
}
// 每帧重试网格派发（邻域数据到齐后成功）
export function pumpMeshQueue(maxN: number) {
  let n = 0;
  const keep: string[] = [];
  while (stream.meshQueue.length && n < maxN) {
    const key = stream.meshQueue.shift() as string;
    stream.meshQueued.delete(key);
    const c = chunks.get(key);
    if (!c || !c.data || c.mesh || c.wmesh) continue; // 已卸载/已建
    if (requestMesh(c, c.meshVer || 0)) n++;
    else keep.push(key);
  }
  for (const k of keep) { if (!stream.meshQueued.has(k)) { stream.meshQueued.add(k); stream.meshQueue.push(k); } }
}
