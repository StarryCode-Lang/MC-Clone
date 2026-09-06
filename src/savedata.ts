/* 我的世界 — 网页版
 * 存档数据编解码（纯函数、零依赖，可被 node 单测直接加载）
 * chunkEdits: Map("cx,cz" → Map(格索引→方块ID)) ⇄ 紧凑 JSON（扁平 [i0,t0,i1,t1,...] 省键名）
 */

/* —— 玩家编辑记录（写档）—— */
export function serializeEdits(edits) {
  const out = {};
  for (const [k, m] of edits) {
    const arr = [];
    for (const [i, t] of m) { arr.push(i, t); }
    out[k] = arr;
  }
  return out;
}
/* —— 玩家编辑记录（读档，返回新 Map）—— */
export function deserializeEdits(obj) {
  const edits = new Map();
  if (!obj || typeof obj !== 'object') return edits;
  for (const k in obj) {
    const arr = obj[k];
    if (!Array.isArray(arr)) continue;
    const m = new Map();
    for (let i = 0; i + 1 < arr.length; i += 2) m.set(arr[i], arr[i + 1]);
    edits.set(k, m);
  }
  return edits;
}
/* —— 物品格子 ⇄ 紧凑数组（[type,count] 或 0=空）—— */
export function serializeSlots(slots) { return slots.map(s => (s ? [s.type, s.count] : 0)); }
export function deserializeSlots(arr, n = 9) {
  const out = new Array(n).fill(null);
  if (Array.isArray(arr)) {
    for (let i = 0; i < Math.min(n, arr.length); i++) {
      const e = arr[i];
      out[i] = e && e.length === 2 ? { type: e[0], count: e[1] } : null;
    }
  }
  return out;
}
/* —— 熔炉状态 ⇄ 紧凑数组（["x,y,z" → [输入,燃料,产出,进度,燃烧剩余,燃烧总量]]，槽位为 [type,count] 或 0）—— */
export function serializeFurnaces(map) {
  const out = {};
  const r2 = v => Math.round(v * 100) / 100; // 浮点取两位，保持 JSON 稳定
  for (const [k, st] of map) {
    out[k] = [
      st.i ? [st.i.type, st.i.count] : 0,
      st.f ? [st.f.type, st.f.count] : 0,
      st.o ? [st.o.type, st.o.count] : 0,
      r2(st.prog), r2(st.burn), r2(st.burnMax),
    ];
  }
  return out;
}
export function deserializeFurnaces(obj) {
  const map = new Map();
  if (!obj || typeof obj !== 'object') return map;
  const slot = e => (Array.isArray(e) && e.length === 2 ? { type: e[0], count: e[1] } : null);
  for (const k in obj) {
    const a = obj[k];
    if (!Array.isArray(a) || a.length !== 6) continue; // 损坏条目跳过，不抛异常
    map.set(k, { i: slot(a[0]), f: slot(a[1]), o: slot(a[2]), prog: +a[3] || 0, burn: +a[4] || 0, burnMax: +a[5] || 1 });
  }
  return map;
}
/* —— 实体快照 ⇄ 紧凑数组（[type,x,y,z,yaw,health]；村民可选追加 [homeX,homeZ]（长度 8）——
 * home 为可选字段（ver 2 语义不变：缺省/长度 6 的旧条目照常解析），按距 refPos 距离升序截前 cap 只）—— */
export function serializeEntities(mobs, refPos, cap = 64) {
  const list = [];
  for (const m of mobs) {
    if (!m || m.dying !== undefined) continue; // 濒死/死亡中的不保留
    const d2 = refPos ? (m.pos.x - refPos.x) ** 2 + (m.pos.y - refPos.y) ** 2 + (m.pos.z - refPos.z) ** 2 : 0;
    const base = [m.type, Math.round(m.pos.x * 100) / 100, Math.round(m.pos.y * 100) / 100, Math.round(m.pos.z * 100) / 100,
      Math.round(m.yaw * 1000) / 1000, Math.max(1, Math.round(m.health))];
    if (m.home) base.push(Math.round(m.home.x * 100) / 100, Math.round(m.home.z * 100) / 100); // 村民恋家：家坐标（村庄/城堡中心）
    list.push([d2, base]);
  }
  list.sort((a, b) => a[0] - b[0]); // 距玩家近者优先保留
  return list.slice(0, cap).map(e => e[1]);
}
export function deserializeEntities(arr) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const e of arr) {
    if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
    if (e.length !== 6 && e.length !== 8) continue; // 6 = 基本字段（旧档），8 = 含村民 home
    const home = e.length === 8 ? { x: +e[6] || 0, z: +e[7] || 0 } : undefined;
    out.push({ type: e[0], x: +e[1] || 0, y: +e[2] || 0, z: +e[3] || 0, yaw: +e[4] || 0, health: +e[5] || 10, home });
  }
  return out;
}
/* —— 存档脏标记（避免每次 setBlock 都序列化；由 save.ts 的定时器消费）—— */
export let saveDirty = false;
export function markSaveDirty() { saveDirty = true; }
export function clearSaveDirty() { saveDirty = false; }
