import { _setFantasyWorld } from '../config';
/* 体素内核 worker：地形生成（wasm 地形 + JS 结构盖章）、网格化与 3×3 全量补光
 * 协议：init{seed,sea} → ready | initfail
 *      gen{cx,cz} → gen{cx,cz,data,tops,topType,bots,botType,maxY}（transfer）
 *      mesh{id,cx,cz,ytop,vers[9],my[9],data[9],light[9]} → mesh{id,ov,ofc,wv,wfc,12×buffer}（transfer）| mesh{id,fail}
 *        data/light 仅传版本过期（主线程 _cver 不匹配）的槽位；其余由 worker 本地缓存补齐（消除每次派发 9×区块克隆）
 *      light{id,cx,cz,vers[9],my[9],data[9],light[9]} → light{id,cx,cz,hmax,light[9],emit}（transfer）| light{id,fail}
 *        worker 用本地缓存数据装配 rdata → wasm 全量 relight → 回传 9 份稀疏光照 + 光源列表
 *      evict{keys} → worker 本地缓存驱逐通知（主线程据此清除 _cver，下次派发重发数据）
 */
import { loadKernel } from './kernel';
import { setW, requireW } from './registry';
import { computeTops, genChunkData, setWorldGenContext } from '../worldgen';
import type { TopSummary, VoxelKernel, WorkerRequest } from '../types';

let ready = false;
interface WorkerHost {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
}
const sw = self as unknown as WorkerHost;
const DSZ = 16 * 16 * 512;
const RW = 48, RC = RW * RW; // 3×3 区块合并区域（与 lighting.ts 一致）
const EMITTER_STRIDE = 20;

// —— worker 本地区块缓存：key → { data, light, ver }；LRU 上限防内存膨胀 ——
const CACHE_CAP = 256; // LRU 上限：太小会让主线程的版本记录与 worker 实际缓存频繁失步
                         // （失步 → worker 抛 cache miss → 整个建网/补光请求作废 → 主线程兜底重建
                         //   → 1.3ms 级帧尖峰）。缓存条目已按 maxY 截断（~53KB/块）。
interface WorkerChunkCache {
  data: Uint16Array<ArrayBufferLike>; // 第0波：u16 方块数据
  light: Uint8Array<ArrayBufferLike> | null;
  ver: number;
}
const cache = new Map<number, WorkerChunkCache>(); // 数值区块键 → { data, light, ver }
function cacheGet(cx: number, cz: number): WorkerChunkCache | undefined {
  const k = ((cx & 0xffff) << 16) | (cz & 0xffff); // 第0波：数值区块键（evict 回传同键型）
  const e = cache.get(k);
  if (e) { cache.delete(k); cache.set(k, e); } // 触碰即刷新 LRU 顺序
  return e;
}
function cachePut(cx: number, cz: number, e: WorkerChunkCache) {
  const k = ((cx & 0xffff) << 16) | (cz & 0xffff); // 第0波：数值区块键（evict 回传同键型）
  if (cache.has(k)) cache.delete(k);
  cache.set(k, e);
  const evicted: number[] = [];
  while (cache.size > CACHE_CAP) {
    const first = cache.keys().next().value as number;
    cache.delete(first);
    evicted.push(first);
  }
  if (evicted.length) sw.postMessage({ type: 'evict', keys: evicted });
}
// 派发负载写入缓存：data[k] 非空 → 覆盖；为空 → 必须已有同版本条目。
// A missing/stale neighbour is a protocol error, never a synthetic zero chunk.
function applyCacheUpdate(cx: number, cz: number, vers: number[], data: (ArrayBuffer | null)[], light: (ArrayBuffer | null)[]) {
  let k = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, k++) {
    const dataBuf = data[k];
    const lightBuf = light[k];
    if (dataBuf) {
      cachePut(cx + dx, cz + dz, {
        data: new Uint16Array(dataBuf),
        light: lightBuf ? new Uint8Array(lightBuf) : null,
        ver: vers[k],
      });
    } else {
      const cached = cacheGet(cx + dx, cz + dz);
      if (!cached || cached.ver !== vers[k]) {
        throw new Error(`worker cache miss at ${cx + dx},${cz + dz}: have ${cached?.ver ?? 'none'}, need ${vers[k]}`);
      }
      // 只带光照的更新（数据命中缓存）：就地更新缓存条目的光照
      if (lightBuf) { cached.light = new Uint8Array(lightBuf); cachePut(cx + dx, cz + dz, cached); }
    }
  }
}
// 缓存 → wasm 9 槽 data/light 视图（worker 内 memcpy，无结构化克隆开销）
function fillK(K: VoxelKernel, cx: number, cz: number, ll: number[]) {
  let k = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, k++) {
    const e = cacheGet(cx + dx, cz + dz);
    if (!e) throw new Error(`worker cache unavailable at ${cx + dx},${cz + dz}`);
    // 缓存条目可能只带「用得到的高度」（主线程按 maxY 截断发送）→ 槽位尾部必须补零，
    // 否则会残留上一次填充该槽位的数据（面剔除/光照全错）。
    K.data.set(e.data, k * DSZ);
    if (e.data.length < DSZ) K.data.fill(0, k * DSZ + e.data.length, (k + 1) * DSZ);
    if (e.light) {
      K.light.set(e.light, k * DSZ);
      if (e.light.length < DSZ) K.light.fill(0, k * DSZ + e.light.length, (k + 1) * DSZ);
    } else K.light.fill(0, k * DSZ, (k + 1) * DSZ);
    ll[k] = e.light ? e.light.length : 0;
  }
}

sw.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const m = e.data;
  if (m.type === 'init') {
    _setFantasyWorld(!!m.fantasy);
    setWorldGenContext(m.seed, !!m.fantasy);
    try {
      const K = await loadKernel(m.seed, m.sea);
      setW(K);
      ready = true;
      sw.postMessage({ type: 'ready' });
    } catch (err) {
      sw.postMessage({ type: 'initfail', err: String(err) });
    }
    return;
  }
  if (!ready) return;
  if (m.type === 'gen') {
    const data = genChunkData(m.cx, m.cz);
    const c: TopSummary = { data, maxY: 0, tops: null, topType: null, bots: null, botType: null };
    computeTops(c);
    if (!c.tops || !c.topType || !c.bots || !c.botType) throw new Error('worker top summary unavailable');
    sw.postMessage({ type: 'gen', rid: m.rid, cx: m.cx, cz: m.cz, maxY: c.maxY,
      data: data.buffer, tops: c.tops.buffer, topType: c.topType.buffer,
      bots: c.bots.buffer, botType: c.botType.buffer },
      [data.buffer, c.tops.buffer, c.topType.buffer, c.bots.buffer, c.botType.buffer]);
    return;
  }
  if (m.type === 'mesh') {
    try {
      const K = requireW();
      K.ensureViews();
      applyCacheUpdate(m.cx, m.cz, m.vers, m.data, m.light);
      const ll = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      fillK(K, m.cx, m.cz, ll);
      const rc = K.meshChunk(m.cx, m.cz, m.ytop ?? 0, m.my, ll);
      if (rc !== 0) { sw.postMessage({ type: 'mesh', id: m.id, rid: m.rid, cx: m.cx, cz: m.cz, fail: true }); return; }
      const ov = K.counts[0], ofc = K.counts[1], wv = K.counts[2], wfc = K.counts[3];
      const pos = K.oPos.slice(0, ov * 3), shade = K.oShade.slice(0, ov), skyl = K.oSkyl.slice(0, ov);
      const blockl = K.oBlockl.slice(0, ov), uvA = K.oUv.slice(0, ov * 2), ind = K.oInd.slice(0, ofc * 6);
      const wpos = K.wPos.slice(0, wv * 3), wshade = K.wShade.slice(0, wv), wskyl = K.wSkyl.slice(0, wv);
      const wblockl = K.wBlockl.slice(0, wv), wuv = K.wUv.slice(0, wv * 2), wind = K.wInd.slice(0, wfc * 6);
      sw.postMessage({ type: 'mesh', id: m.id, rid: m.rid, cx: m.cx, cz: m.cz, ov, ofc, wv, wfc,
        pos: pos.buffer, shade: shade.buffer, skyl: skyl.buffer, blockl: blockl.buffer, uv: uvA.buffer, ind: ind.buffer,
        wpos: wpos.buffer, wshade: wshade.buffer, wskyl: wskyl.buffer, wblockl: wblockl.buffer, wuv: wuv.buffer, wind: wind.buffer },
        [pos.buffer, shade.buffer, skyl.buffer, blockl.buffer, uvA.buffer, ind.buffer,
          wpos.buffer, wshade.buffer, wskyl.buffer, wblockl.buffer, wuv.buffer, wind.buffer]);
    } catch (err) {
      sw.postMessage({ type: 'mesh', id: m.id, rid: m.rid, fail: true, err: String(err) });
    }
    return;
  }
  if (m.type === 'light') {
    try {
      const K = requireW();
      K.ensureViews();
      applyCacheUpdate(m.cx, m.cz, m.vers, m.data, m.light);
      // Hmax：与 lighting.ts gatherRegion 一致（各区块 maxY+2 取最大，封顶 512）
      let hmax = 2;
      for (let k = 0; k < 9; k++) hmax = Math.max(hmax, (m.my[k] || 0) + 2);
      hmax = Math.min(512, hmax);
      // 装配 rdata（与 lighting.ts assembleRdata 相同的 48×48 区域布局）
      let ci = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, ci++) {
        const e = cacheGet(m.cx + dx, m.cz + dz);
        if (!e) throw new Error(`worker cache unavailable at ${m.cx + dx},${m.cz + dz}`);
        const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
        // 缓存条目只带「用得到的高度」（主线程按 maxY 截断发送）→ 之上必须显式清零，
        // 否则 rdata 会残留上一次填充该槽位的数据（光照全错 → 网格缺失）。
        const nY = Math.min(hmax, e.data.length >> 8);
        for (let y = 0; y < nY; y++) for (let z = 0; z < 16; z++) {
          const s = z * 16 + y * 256;
          K.rdata.set(e.data.subarray(s, s + 16), bx + (bz + z) * RW + y * RC);
        }
        for (let y = nY; y < hmax; y++) {
          const rowBase = y * RC;
          for (let z = 0; z < 16; z++) {
            const o = bx + (bz + z) * RW + rowBase;
            for (let x = 0; x < 16; x++) K.rdata[o + x] = 0; // 空气
          }
        }
      }
      const n = K.relight(m.cx, m.cz, hmax);
      // 提取 9 份稀疏光照（sky<<4|block 合并），并同步进本地缓存（下次 mesh 派发零传输）
      const lightBufs: ArrayBuffer[] = [];
      ci = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, ci++) {
        const arr = new Uint8Array(256 * hmax);
        const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
        for (let y = 0; y < hmax; y++) for (let z = 0; z < 16; z++) {
          const src = bx + (bz + z) * RW + y * RC;
          const dst = z * 16 + y * 256;
          for (let x = 0; x < 16; x++) arr[dst + x] = (K.rsky[src + x] << 4) | K.rblk[src + x];
        }
        const e = cacheGet(m.cx + dx, m.cz + dz);
        if (!e) throw new Error(`worker cache unavailable at ${m.cx + dx},${m.cz + dz}`);
        // Keep the worker cache owner alive. Transferring arr.buffer would
        // detach the cached view and make the next mesh use an empty buffer.
        e.light = arr;
        lightBufs.push(arr.slice().buffer);
      }
      const emit = new Uint8Array(n * EMITTER_STRIDE);
      emit.set(K.emit.subarray(0, n * EMITTER_STRIDE));
      sw.postMessage({ type: 'light', id: m.id, rid: m.rid, cx: m.cx, cz: m.cz, hmax, light: lightBufs, emit: emit.buffer },
        [...lightBufs, emit.buffer]);
    } catch (err) {
      sw.postMessage({ type: 'light', id: m.id, rid: m.rid, cx: m.cx, cz: m.cz, fail: true, err: String(err) });
    }
    return;
  }
};
