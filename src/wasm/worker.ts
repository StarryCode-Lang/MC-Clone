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
import { setW, getW } from './registry';
import { computeTops, genChunkData } from '../worldgen';

let ready = false;
const sw = self as any;
const DSZ = 16 * 16 * 512;
const RW = 48, RC = RW * RW; // 3×3 区块合并区域（与 lighting.ts 一致）

// —— worker 本地区块缓存：key → { data, light, ver }；LRU 上限防内存膨胀 ——
const CACHE_CAP = 160;
const cache = new Map(); // "cx,cz" → { data: Uint8Array, light: Uint8Array|null, ver: number }
function cacheGet(cx: number, cz: number): any {
  const k = cx + ',' + cz;
  const e = cache.get(k);
  if (e) { cache.delete(k); cache.set(k, e); } // 触碰即刷新 LRU 顺序
  return e;
}
function cachePut(cx: number, cz: number, e: any) {
  const k = cx + ',' + cz;
  if (cache.has(k)) cache.delete(k);
  cache.set(k, e);
  const evicted: string[] = [];
  while (cache.size > CACHE_CAP) {
    const first = cache.keys().next().value as string;
    cache.delete(first);
    evicted.push(first);
  }
  if (evicted.length) sw.postMessage({ type: 'evict', keys: evicted });
}
// 派发负载写入缓存：data[k] 非空 → 覆盖；为空 → 必须已有同版本条目（缺失时占位零块防崩溃）
function applyCacheUpdate(cx: number, cz: number, vers: number[], data: any[], light: any[]) {
  let k = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, k++) {
    if (data[k]) {
      cachePut(cx + dx, cz + dz, {
        data: new Uint8Array(data[k]),
        light: light[k] ? new Uint8Array(light[k]) : null,
        ver: vers[k],
      });
    } else if (!cacheGet(cx + dx, cz + dz)) {
      cachePut(cx + dx, cz + dz, { data: new Uint8Array(DSZ), light: null, ver: vers[k] });
    }
  }
}
// 缓存 → wasm 9 槽 data/light 视图（worker 内 memcpy，无结构化克隆开销）
function fillK(K: any, cx: number, cz: number, ll: number[]) {
  let k = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, k++) {
    const e = cacheGet(cx + dx, cz + dz);
    K.data.set(e.data, k * DSZ);
    if (e.light) K.light.set(e.light, k * DSZ);
    else K.light.fill(0, k * DSZ, (k + 1) * DSZ);
    ll[k] = e.light ? e.light.length : 0;
  }
}

sw.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'init') {
    _setFantasyWorld(!!m.fantasy);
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
    const c: any = { data, maxY: 0, tops: null, topType: null, bots: null, botType: null };
    computeTops(c);
    sw.postMessage({ type: 'gen', cx: m.cx, cz: m.cz, maxY: c.maxY,
      data: data.buffer, tops: c.tops.buffer, topType: c.topType.buffer,
      bots: c.bots.buffer, botType: c.botType.buffer },
      [data.buffer, c.tops.buffer, c.topType.buffer, c.bots.buffer, c.botType.buffer]);
    return;
  }
  if (m.type === 'mesh') {
    try {
      const K = getW();
      K.ensureViews();
      applyCacheUpdate(m.cx, m.cz, m.vers, m.data, m.light);
      const ll = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      fillK(K, m.cx, m.cz, ll);
      const rc = K.meshChunk(m.cx, m.cz, m.ytop, m.my, ll);
      if (rc !== 0) { sw.postMessage({ type: 'mesh', id: m.id, fail: true }); return; }
      const ov = K.counts[0], ofc = K.counts[1], wv = K.counts[2], wfc = K.counts[3];
      const pos = K.oPos.slice(0, ov * 3), shade = K.oShade.slice(0, ov), skyl = K.oSkyl.slice(0, ov);
      const blockl = K.oBlockl.slice(0, ov), uvA = K.oUv.slice(0, ov * 2), ind = K.oInd.slice(0, ofc * 6);
      const wpos = K.wPos.slice(0, wv * 3), wshade = K.wShade.slice(0, wv), wskyl = K.wSkyl.slice(0, wv);
      const wblockl = K.wBlockl.slice(0, wv), wuv = K.wUv.slice(0, wv * 2), wind = K.wInd.slice(0, wfc * 6);
      sw.postMessage({ type: 'mesh', id: m.id, cx: m.cx, cz: m.cz, ov, ofc, wv, wfc,
        pos: pos.buffer, shade: shade.buffer, skyl: skyl.buffer, blockl: blockl.buffer, uv: uvA.buffer, ind: ind.buffer,
        wpos: wpos.buffer, wshade: wshade.buffer, wskyl: wskyl.buffer, wblockl: wblockl.buffer, wuv: wuv.buffer, wind: wind.buffer },
        [pos.buffer, shade.buffer, skyl.buffer, blockl.buffer, uvA.buffer, ind.buffer,
          wpos.buffer, wshade.buffer, wskyl.buffer, wblockl.buffer, wuv.buffer, wind.buffer]);
    } catch (err) {
      sw.postMessage({ type: 'mesh', id: m.id, fail: true, err: String(err) });
    }
    return;
  }
  if (m.type === 'light') {
    try {
      const K = getW();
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
        const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
        for (let y = 0; y < hmax; y++) for (let z = 0; z < 16; z++) {
          const s = z * 16 + y * 256;
          K.rdata.set(e.data.subarray(s, s + 16), bx + (bz + z) * RW + y * RC);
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
        if (e) e.light = arr;
        lightBufs.push(arr.buffer);
      }
      const emit = new Uint8Array(n * 20);
      emit.set(K.emit.subarray(0, n * 20));
      sw.postMessage({ type: 'light', id: m.id, cx: m.cx, cz: m.cz, hmax, light: lightBufs, emit: emit.buffer },
        [...lightBufs, emit.buffer]);
    } catch (err) {
      sw.postMessage({ type: 'light', id: m.id, cx: m.cx, cz: m.cz, fail: true, err: String(err) });
    }
    return;
  }
};
