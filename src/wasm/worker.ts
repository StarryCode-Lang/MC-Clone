/* 体素内核 worker：地形生成（wasm 地形 + JS 结构盖章）与网格化
 * 协议：init{seed,sea} → ready | initfail
 *      gen{cx,cz} → gen{cx,cz,data,tops,topType,bots,botType,maxY}（transfer）
 *      mesh{cx,cz,ytop,my,ll,data[9],light[9],id} → mesh{id,ov,ofc,wv,wfc,12×buffer}（transfer）| mesh{id,fail}
 */
import { loadKernel } from './kernel';
import { setW, getW } from './registry';
import { computeTops, genChunkData } from '../worldgen';

let ready = false;
const sw = self as any;

sw.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'init') {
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
    const K = getW();
    K.ensureViews();
    const DSZ = 16 * 16 * 512;
    for (let k = 0; k < 9; k++) {
      K.data.set(new Uint8Array(m.data[k]), k * DSZ);
      if (m.light[k]) K.light.set(new Uint8Array(m.light[k]), k * DSZ);
      else K.light.fill(0, k * DSZ, (k + 1) * DSZ);
    }
    const rc = K.meshChunk(m.cx, m.cz, m.ytop, m.my, m.ll);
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
  }
};
