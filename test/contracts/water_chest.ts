/* 契约测试：水位 flowlevel 渲染 + 双箱贴图 + 潜行放置不合并（Day7 批次）—— node 直跑：node test/contracts/water_chest.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Water #Block_state #Height、/w/Chest，抓取于 2026-10-26）：
 *   1. waterHeightAt：源 0.875（项目沿用 14/16）、流动 (8−L)/9（wiki #Height 表 0→8/9、n→(8−n)/9）、
 *      项目第 8 流动层钳到 wiki 最远层高度 1/9、满柱（水上有水）1.0（wiki："If the block above
 *      the current one also contains water, then the water's height will instead be 1.0 blocks."）
 *   2. waterCornerHeight：角点 = 触角 4 格（本格 + 两正交 + 对角）水面高平均（官方 getCornerHeight
 *      语义）；非水邻按本格高度计入（岸线不向地形塌陷）
 *   3. reconstructFlowLevels：根 = 水上有水（层 9），4 邻 BFS 到层 8，未触及 = 源（0）
 *   4. JS↔WASM 水面面集合一致：真实 mcvoxel.wasm（node WebAssembly 实例化）vs mesher.ts JS 水路
 *      的参考实现，斜坡/海面/瀑布满柱/跨区块边界 4 个场景按「单位面多重集」对拍（Day6 方法）
 *   5. 双箱正面：左半无锁扣（图块 103）/ 右半带锁扣（31）/ 单箱 31；wasm 侧逐格箱体输出 UV 对拍；
 *      rust 硬编码图块 103 的图集单元格 (7,3)-(8,4) 与 tileuv.ts 换算一致
 *   6. 潜行放置不合并：chestPartner 尊重标记（两侧互不合并）、序列化第 28 元素往返
 *
 * 运行方式说明（自打包，同 lapis.ts/bed_geometry.ts）：src 业务模块以无扩展名说明符互相引用，
 * config.ts 顶层访问 location/localStorage —— Node 原生 import 无法解析，用项目自带 rolldown
 * 打包为单文件 ESM 再 import。fluid/chest 的浏览器依赖（world/chest_lid/inventory/creative/
 * input/audio/fx/player）以桩模块替换；被测符号（fluid 纯函数、chest 合并判定与序列化）走真实代码；
 * WASM 侧加载真实 mcvoxel.wasm（构建产物），内核表由本文件按 src/wasm/kernel.ts 同式构建。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'water_chest_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as F from '../../src/fluid';
import * as C from '../../src/chest';
import { tileCell, tileUV, ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
import { GEN_IDS } from '../../src/blocktables';
import { WORLDGEN_VERSION } from '../../src/config';
export { B, F, C, tileCell, tileUV, ATLAS_COLS, ATLAS_ROWS, GEN_IDS, WORLDGEN_VERSION };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；chest.ts 顶层取容器 DOM 元素并挂 mousemove）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null,
  addEventListener() {}, removeEventListener() {} };
`;

/* —— 浏览器依赖桩：world 用 Map 兜底（chestPartner/序列化可端到端测）；其余置空 —— */
const STUB_SOURCE: Record<string, string> = {
  world: 'const m = new Map();\n' +
    'globalThis.__contractWorld = m;\n' +
    'export function getBlock(x, y, z) { return m.get(x + "," + y + "," + z) ?? 0; }\n' +
    'export function setBlock(x, y, z, t) { m.set(x + "," + y + "," + z, t); }',
  chest_lid: 'export function showChestLid() {} export function hideChestLid() {} export function updateChestLid() {}',
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {}',
  creative: 'export function iconFor() { return null; }\nexport function showToast() {}',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndChest() {} export function sndClick() {}',
  fx: 'export function spawnDrop() {}',
  player: 'export const keys = {}; export const player = { pos: { x: 0, y: 0, z: 0 } };',
};
const uiStubs = {
  name: 'water-chest-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    if (!source.startsWith('./') && !source.startsWith('../')) return null;
    const base = source.replace(/\\/g, '/').split('/').pop();
    return STUB_SOURCE[base] ? 'stub:' + base : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { water_chest: entryPath },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'water_chest.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, F, C, tileCell, tileUV, ATLAS_COLS, ATLAS_ROWS, GEN_IDS, WORLDGEN_VERSION } = M as {
  B: typeof import('../../src/blocks');
  F: typeof import('../../src/fluid');
  C: typeof import('../../src/chest');
  tileCell: (t: number) => [number, number];
  tileUV: (t: number) => [number, number, number, number];
  ATLAS_COLS: number; ATLAS_ROWS: number;
  GEN_IDS: number[];
  WORLDGEN_VERSION: number;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }


/* ============================================================
   1. waterHeightAt：层 → 高度（wiki Water #Height）
============================================================ */
const lvlAt = (m: Record<string, number>) => (x: number, y: number, z: number) => m[x + ',' + y + ',' + z] ?? -1;
check(F.WATER_SOURCE_HEIGHT === 0.875, 'source surface height = 0.875 (14/16, project baseline)');
for (let L = 1; L <= 7; L++) {
  check(F.waterHeightAt(lvlAt({ '0,0,0': L }), 0, 0, 0) === (8 - L) / 9,
    `flowing level ${L} height = (8-${L})/9 = ${(8 - L) / 9}`);
}
check(Math.abs(F.waterHeightAt(lvlAt({ '0,0,0': 1 }), 0, 0, 0) - 7 / 9) < 1e-12, 'level 1 (adjacent to source) = 7/9');
check(F.waterHeightAt(lvlAt({ '0,0,0': 8 }), 0, 0, 0) === 1 / 9, 'level 8 (project extension beyond wiki 7) clamps to 1/9');
check(F.waterHeightAt(lvlAt({ '0,0,0': 9 }), 0, 0, 0) === 1.0, 'full column (water above) = 1.0 (wiki Height rule)');
check(F.waterHeightAt(lvlAt({ '0,0,0': 0 }), 0, 0, 0) === 0.875, 'level 0 = source = 0.875');
check(F.waterHeightAt(lvlAt({}), 0, 0, 0) === 0, 'non-water (-1) = 0');
check(F.WATER_FLOW_MIN_HEIGHT === 1 / 9, 'flowing minimum height = 1/9');

/* —— 2. waterCornerHeight：触角 4 格平均（含对角），非水邻按本格高 —— */
{
  // 本格 = 源(0.875)；+x 邻 = 层 2（6/9）；+z 邻 = 源；对角 (+x,+z) = 层 4（4/9）；第四触角 = 非水
  const m: Record<string, number> = {
    '1,0,0': 2, '0,0,1': 0, '1,0,1': 4,
  };
  // 角 (1,1)：触角 = 本格(0.875) + (1,0,0)=6/9 + (0,0,1)=0.875 + (1,0,1)=4/9 → 平均
  const h = F.waterCornerHeight(lvlAt(m), 0, 0, 0, 1, 1, 0.875);
  const expect = (0.875 + 6 / 9 + 0.875 + 4 / 9) / 4;
  check(Math.abs(h - expect) < 1e-12, 'corner averages self + 2 orthogonal + diagonal water heights');
  // 角 (0,0)：触角含 3 个非水格 → 非水按本格高 selfHeight 计入
  const h2 = F.waterCornerHeight(lvlAt(m), 0, 0, 0, 0, 0, 0.875);
  const expect2 = (0.875 * 4) / 4;
  check(Math.abs(h2 - expect2) < 1e-12, 'non-water touching cells contribute self height (shoreline stays flat)');
  // 对角低于本格的斜坡：触角平均严格介于两者之间
  const m3: Record<string, number> = { '1,0,1': 7 };
  const h3 = F.waterCornerHeight(lvlAt(m3), 0, 0, 0, 1, 1, 0.875);
  check(h3 > 1 / 9 && h3 < 0.875, 'diagonal-only lower neighbor produces a ramp between the two heights');
}

/* —— 3. reconstructFlowLevels：满柱根 + BFS 2..8 + 未触及 = 源 —— */
{
  // 3×3 水域（y=0），中央格上方有水（y=1）→ (1,0,1) 为满柱根；BFS 环 2..3；(4,0,4) 孤水不可达 = 源
  const water = new Set<string>();
  for (let z = 0; z <= 2; z++) for (let x = 0; x <= 2; x++) water.add(x + ',0,' + z);
  water.add('1,1,1');
  water.add('4,0,4');
  const isW = (x: number, y: number, z: number) => water.has(x + ',' + y + ',' + z);
  const lv = new Map<string, number>();
  F.reconstructFlowLevels(-2, 4, 0, 1, -2, 4, isW,
    (x, y, z) => lv.get(x + ',' + y + ',' + z) ?? 0,
    (x, y, z, l) => { lv.set(x + ',' + y + ',' + z, l); });
  check(lv.get('1,0,1') === 9, 'column cell with water above marked 9 (full column)');
  check(lv.get('0,0,1') === 2 && lv.get('2,0,1') === 2 && lv.get('1,0,0') === 2 && lv.get('1,0,2') === 2,
    'first ring from the column = level 2 (sim: landing 1 + spread 1)');
  check(lv.get('0,0,0') === 3 && lv.get('2,0,2') === 3 && lv.get('2,0,0') === 3 && lv.get('0,0,2') === 3,
    'second ring = level 3');
  check((lv.get('4,0,4') ?? 0) === 0, 'unreached water stays 0 (rendered as source)');
}

/* ============================================================
   4. JS↔WASM 水面面集合对拍（真实 mcvoxel.wasm）+ 5. 双箱贴图 wasm 侧
============================================================ */
type Quad = { corners: number[][]; tile: number; shade: number; skyl: number; blockl: number };

/* —— wasm 内核装载（表构建与 src/wasm/kernel.ts 同式）—— */
const wasmBytes = readFileSync(path.join(root, 'src', 'wasm', 'mcvoxel.wasm'));
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports as unknown as {
  memory: WebAssembly.Memory; offsets(): number; init(...a: number[]): void; mesh_chunk(...a: number[]): number;
};
const DSZ_CELLS = 16 * 16 * 512;
const DSZ = DSZ_CELLS * 2; // 第0波：DATA 区 u16 字节数（LIGHT 区仍按格 1 字节）
const off = new Int32Array(ex.memory.buffer, ex.offsets(), 22);
const [O_DATA, O_LIGHT, , , , , O_GEN, , , , , , , O_WPOS, O_WSHADE, O_WSKYL, O_WBLOCKL, O_WUV, O_WIND, O_COUNTS, , ] = Array.from(off);
{
  // 表：IDS/FLAGS/UVT/LBLOCKS/LEXTRA/EMISSION/LC_T → GEN scratch → init()
  const mem = ex.memory.buffer;
  let o = O_GEN;
  new Int32Array(mem, o, GEN_IDS.length).set(GEN_IDS); o += GEN_IDS.length * 4;
  const flags = new Uint32Array(256);
  for (let t = 0; t < 256; t++) {
    let f = 0;
    if (B.OPAQUE[t]) f |= 1;
    if (B.isPlant(t)) f |= 2;
    if (B.isTorch(t)) f |= 4;
    if (t === B.GLOWSTONE) f |= 8;
    if (t === B.WATER) f |= 16;
    if (t === B.GLASS) f |= 32;
    if (t === B.CANDLE) f |= 64;
    flags[t] = f;
  }
  new Uint32Array(mem, o, 256).set(flags); o += 256 * 4;
  const uv = new Float32Array(256 * 6 * 4);
  for (let t = 0; t < 256; t++) {
    const def = B.BLOCKS[t];
    if (!def || !def.tiles) continue;
    for (let f = 0; f < 6; f++) {
      const tt = def.tiles[f] ?? 0;
      const cx = tt % ATLAS_COLS, cy = (tt / ATLAS_COLS) | 0;
      const b = (t * 6 + f) * 4;
      uv[b] = cx; uv[b + 1] = ATLAS_ROWS - 1 - cy; uv[b + 2] = cx + 1; uv[b + 3] = ATLAS_ROWS - cy;
    }
  }
  new Float32Array(mem, o, 256 * 6 * 4).set(uv); o += 256 * 6 * 4;
  const lb = new Uint8Array(256), le = new Uint8Array(256), em = new Uint8Array(256);
  for (let t = 0; t < 256; t++) { lb[t] = B.lightBlocks(t) ? 1 : 0; le[t] = B.lightExtra(t) | 0; em[t] = B.EMISSION[t] | 0; }
  new Uint8Array(mem, o, 256).set(lb); o += 256;
  new Uint8Array(mem, o, 256).set(le); o += 256;
  new Uint8Array(mem, o, 256).set(em); o += 256;
  new Float32Array(mem, o, 16).set(new Float32Array(B.LC_T));
  const idsPtr = O_GEN, flagsPtr = idsPtr + GEN_IDS.length * 4, uvPtr = flagsPtr + 256 * 4;
  const lbPtr = uvPtr + 256 * 6 * 4, lePtr = lbPtr + 256, emPtr = lePtr + 256, lcPtr = emPtr + 256;
  ex.init(1337, 34, idsPtr, GEN_IDS.length, flagsPtr, uvPtr, lbPtr, lePtr, emPtr, lcPtr);
}

/* —— 3×3 区块场景 —— */
type Region = Uint16Array[]; // 第0波：u16 方块数据
const makeRegion = (): Region => Array.from({ length: 9 }, () => new Uint16Array(DSZ_CELLS));
const rSet = (r: Region, wx: number, wy: number, wz: number, t: number) => {
  const k = ((wx >> 4) + 1) + ((wz >> 4) + 1) * 3;
  r[k][(wx & 15) + (wz & 15) * 16 + wy * 256] = t;
};
const rGet = (r: Region, wx: number, wy: number, wz: number): number => {
  if (wy < 0 || wy >= 512) return 0;
  const k = ((wx >> 4) + 1) + ((wz >> 4) + 1) * 3;
  return r[k][(wx & 15) + (wz & 15) * 16 + wy * 256] ?? 0;
};
const rFill = (r: Region, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, t: number) => {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) rSet(r, x, y, z, t);
};
function centerMaxY(r: Region): number {
  let my = 0;
  const data = r[4];
  for (let y = 511; y >= 0; y--) {
    for (let i = 0; i < 256; i++) if (data[i + y * 256]) { my = Math.max(my, y); }
    if (my > y) break;
  }
  return my;
}
function runWasm(r: Region, yTop: number) {
  const mem = ex.memory.buffer;
  for (let k = 0; k < 9; k++) new Uint16Array(mem, O_DATA + k * DSZ, DSZ_CELLS).set(r[k]);
  new Uint8Array(mem, O_LIGHT, 9 * DSZ_CELLS).fill(0); // 无光照数组 → 与内核 ll=0 路径一致（get_l = 0xF0）
  const my = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 0; k < 9; k++) my[k] = k === 4 ? yTop - 1 : 32;
  const rc = ex.mesh_chunk(0, 0, yTop, my[0], my[1], my[2], my[3], my[4], my[5], my[6], my[7], my[8], 0, 0, 0, 0, 0, 0, 0, 0, 0);
  if (rc !== 0) throw new Error('mesh_chunk rc=' + rc);
  const counts = new Int32Array(ex.memory.buffer, O_COUNTS, 4);
  const readQuads = (vCount: number, fCount: number, posOff: number, shadeOff: number, skylOff: number, blkOff: number, uvOff: number, indOff: number): Quad[] => {
    const pos = new Float32Array(ex.memory.buffer, posOff, vCount * 3);
    const sh = new Float32Array(ex.memory.buffer, shadeOff, vCount);
    const sk = new Float32Array(ex.memory.buffer, skylOff, vCount);
    const bl = new Float32Array(ex.memory.buffer, blkOff, vCount);
    const uv = new Float32Array(ex.memory.buffer, uvOff, vCount * 2);
    const ind = new Uint32Array(ex.memory.buffer, indOff, fCount * 6);
    const out: Quad[] = [];
    for (let q = 0; q < fCount; q++) {
      const v = [ind[q * 6], ind[q * 6 + 1], ind[q * 6 + 2], ind[q * 6 + 5]]; // 两种绕向都是四角的循环旋转
      const us: number[] = [], vs: number[] = [];
      for (const vi of v) { us.push(uv[vi * 2]); vs.push(uv[vi * 2 + 1]); }
      const col = Math.floor(Math.min(...us) + 1e-4);
      const row = Math.floor(Math.min(...vs) + 1e-4);
      out.push({
        corners: v.map(vi => [pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]]),
        tile: col + (ATLAS_ROWS - 1 - row) * ATLAS_COLS,
        shade: sh[v[0]], skyl: sk[v[0]], blockl: bl[v[0]],
      });
    }
    return out;
  };
  return {
    water: readQuads(counts[2], counts[3], O_WPOS, O_WSHADE, O_WSKYL, O_WBLOCKL, O_WUV, O_WIND),
    opaque: readQuads(counts[0], counts[1], Array.from(off)[7], Array.from(off)[8], Array.from(off)[9], Array.from(off)[10], Array.from(off)[11], Array.from(off)[12]),
  };
}

/* —— JS 参考水面发射器（mesher.ts buildChunkMeshJS 水路的镜像；高度/角点/层重建走真实 fluid.ts）—— */
const FACES: Array<{ n: [number, number, number]; s: number; c: Array<[number, number, number]> }> = [
  { n: [1, 0, 0], s: 0.6, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], s: 0.6, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], s: 1.0, c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], s: 0.5, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], s: 0.8, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], s: 0.8, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
function referenceWater(r: Region, yTop: number): Quad[] {
  const wx0 = 0, wz0 = 0;
  const getB = (wx: number, wy: number, wz: number) => rGet(r, wx, wy, wz); // 区域外 = AIR（与内核 get_b 一致）
  const wRegion = (bx: number, by: number, bz: number): number => {
    const lx = bx - wx0 + 16, lz = bz - wz0 + 16;
    return lx >= 0 && lx <= 47 && lz >= 0 && lz <= 47 && by >= 0 && by < 512 ? lx + lz * 48 + by * 2304 : -1;
  };
  const lvl = new Int8Array(48 * 48 * 512);
  F.reconstructFlowLevels(wx0 - 16, wx0 + 31, 0, yTop - 1, wz0 - 16, wz0 + 31,
    (bx, by, bz) => wRegion(bx, by, bz) >= 0 && getB(bx, by, bz) === B.WATER,
    (bx, by, bz) => lvl[wRegion(bx, by, bz)],
    (bx, by, bz, l) => { lvl[wRegion(bx, by, bz)] = l; });
  const lvlOf = (bx: number, by: number, bz: number): number => {
    const i = wRegion(bx, by, bz);
    return i < 0 || getB(bx, by, bz) !== B.WATER ? -1 : lvl[i];
  };
  const wTile = (f: number) => B.BLOCKS[B.WATER].tiles[f];
  const skyV = B.LC_T[15], blkV = B.LC_T[0]; // 无光照数组：getL = 0xF0 → 天空 15 / 方块 0（与内核 get_l 一致）
  const quads: Quad[] = [];
  for (let y = 0; y < yTop; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const wx = wx0 + x, wz = wz0 + z;
    if (getB(wx, y, wz) !== B.WATER) continue;
    const own = F.waterHeightAt(lvlOf, wx, y, wz);
    const ch = [
      F.waterCornerHeight(lvlOf, wx, y, wz, 0, 0, own), // (0,0) → 索引 dz*2+dx = 0
      F.waterCornerHeight(lvlOf, wx, y, wz, 1, 0, own), // (1,0) → 1
      F.waterCornerHeight(lvlOf, wx, y, wz, 0, 1, own), // (0,1) → 2
      F.waterCornerHeight(lvlOf, wx, y, wz, 1, 1, own), // (1,1) → 3
    ];
    for (let f = 0; f < 6; f++) {
      const Fa = FACES[f];
      if (getB(wx + Fa.n[0], y + Fa.n[1], wz + Fa.n[2]) !== 0) continue; // 水只与空气相邻画
      quads.push({
        corners: Fa.c.map(cc => [x + cc[0], cc[1] === 1 ? y + ch[cc[2] * 2 + cc[0]] : y, z + cc[2]]),
        tile: wTile(f), shade: Fa.s, skyl: skyV, blockl: blkV,
      });
    }
    for (const f of [0, 1, 4, 5]) {
      const Fa = FACES[f];
      const nx = wx + Fa.n[0], nz = wz + Fa.n[2];
      if (getB(nx, y, nz) !== B.WATER) continue;
      const isX = Fa.n[0] !== 0;
      const plX = x + (isX ? (Fa.n[0] > 0 ? 1 : 0) : 0);   // 共享边平面（局部坐标）
      const plZ = z + (isX ? 0 : (Fa.n[2] > 0 ? 1 : 0));
      const c1x = isX ? plX : x, c1z = isX ? z : plZ;
      const c2x = isX ? plX : x + 1, c2z = isX ? z + 1 : plZ;
      const ownN = F.waterHeightAt(lvlOf, nx, y, nz);
      const eA0 = ch[(c1z - z) * 2 + (c1x - x)], eA1 = ch[(c2z - z) * 2 + (c2x - x)];
      const eB0 = F.waterCornerHeight(lvlOf, nx, y, nz, (c1x - x - Fa.n[0]) as 0 | 1, (c1z - z - Fa.n[2]) as 0 | 1, ownN);
      const eB1 = F.waterCornerHeight(lvlOf, nx, y, nz, (c2x - x - Fa.n[0]) as 0 | 1, (c2z - z - Fa.n[2]) as 0 | 1, ownN);
      const sa = eA0 + eA1, sb = eB0 + eB1;
      if ((eA0 === eB0 && eA1 === eB1) || !(sa > sb || (sa === sb && eA0 > eB0))) continue;
      const b0 = Math.min(eA0, eB0), t0 = Math.max(eA0, eB0);
      const b1 = Math.min(eA1, eB1), t1 = Math.max(eA1, eB1);
      quads.push({
        corners: isX
          ? [[plX, y + b0, c1z], [plX, y + b1, c2z], [plX, y + t1, c2z], [plX, y + t0, c1z]]
          : [[c1x, y + b0, plZ], [c2x, y + b1, plZ], [c2x, y + t1, plZ], [c1x, y + t0, plZ]],
        tile: wTile(f), shade: Fa.s, skyl: skyV, blockl: blkV,
      });
    }
  }
  return quads;
}

/* —— 单位面多重集（Day6 方法）：排序角点（斜坡面四角各自高度，无恒定轴）+ 贴图 + 明暗 —— */
function quadKey(q: Quad): string {
  const qs = q.corners.map(c => c.map(v => Math.round(v * 1e4) / 1e4));
  const sorted = [...qs].sort((p, r) => p[0] - r[0] || p[1] - r[1] || p[2] - r[2]);
  return [q.tile, sorted.map(c => c.join(',')).join(';'),
    q.shade.toFixed(4), q.skyl.toFixed(4), q.blockl.toFixed(4)].join('|');
}
function multiset(quads: Quad[]): string[] { return quads.map(quadKey).sort(); }
function diffKeys(a: string[], b: string[]): { onlyA: string[]; onlyB: string[] } {
  const setB = new Map<string, number>();
  for (const k of b) setB.set(k, (setB.get(k) ?? 0) + 1);
  const onlyA: string[] = [];
  for (const k of a) {
    const n = setB.get(k) ?? 0;
    if (n > 0) setB.set(k, n - 1); else onlyA.push(k);
  }
  const onlyB: string[] = [];
  for (const [k, n] of setB) for (let i = 0; i < n; i++) onlyB.push(k);
  return { onlyA, onlyB };
}

/* —— 场景 —— */
const parity: Record<string, { js: number; wasm: number; diffs: number }> = {};
function parityScene(name: string, r: Region, yTop: number) {
  const ref = referenceWater(r, yTop);
  const w = runWasm(r, yTop).water;
  const { onlyA, onlyB } = diffKeys(multiset(ref), multiset(w));
  parity[name] = { js: ref.length, wasm: w.length, diffs: onlyA.length + onlyB.length };
  check(onlyA.length === 0 && onlyB.length === 0,
    `${name}: JS↔WASM water face multisets equal (js=${ref.length} wasm=${w.length}, onlyJS=${onlyA.length} onlyWASM=${onlyB.length})`
    + (onlyA.length + onlyB.length ? '\n  sample onlyJS: ' + onlyA.slice(0, 2).join('\n  ') + '\n  sample onlyWASM: ' + onlyB.slice(0, 2).join('\n  ') : ''));
}

{
  // 场景 A「倒水斜坡」：地面 y=9 + 倒水柱 (8,10..13,8) + y=10 菱形环（曼哈顿距离 ≤ 6）
  const r = makeRegion();
  rFill(r, -16, 31, 9, 9, -16, 31, B.STONE);
  rFill(r, 8, 8, 10, 13, 8, 8, B.WATER); // 倒水柱（顶格 y=13 无水上 → 源）
  for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
    if (Math.abs(dx) + Math.abs(dz) > 6 || (dx === 0 && dz === 0)) continue;
    rSet(r, 8 + dx, 10, 8 + dz, B.WATER);
  }
  parityScene('A_pour_ramp', r, centerMaxY(r) + 1);
}
{
  // 场景 B「海面 + 岸线」：全源水域（z<20）→ 平铺 0.875；岸壁侧面照常
  const r = makeRegion();
  rFill(r, -16, 31, 8, 8, -16, 31, B.STONE);
  rFill(r, -16, 31, 9, 9, -16, 19, B.WATER);
  parityScene('B_ocean_flat', r, centerMaxY(r) + 1);
}
{
  // 场景 C「瀑布满柱入湖」：湖面 y=10（x ≤ 9）+ 满柱 (12, 10..13, 5)（10..12 有水上 → 1.0）
  const r = makeRegion();
  rFill(r, -16, 31, 9, 9, -16, 31, B.STONE);
  rFill(r, -16, 9, 10, 10, -16, 31, B.WATER);
  rFill(r, 12, 12, 10, 13, 5, 5, B.WATER);
  parityScene('C_waterfall_full_column', r, centerMaxY(r) + 1);
}
{
  // 场景 D「跨区块边界」：水柱骑在 x=15/16 区块缝上 + 环跨缝 → 层图裁剪两侧一致
  const r = makeRegion();
  rFill(r, -16, 31, 9, 9, -16, 31, B.STONE);
  rFill(r, 15, 15, 10, 12, 3, 3, B.WATER);
  rFill(r, 16, 16, 10, 13, 3, 3, B.WATER);
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (Math.abs(dx) + Math.abs(dz) > 4) continue;
    rSet(r, 15 + dx, 10, 3 + dz, B.WATER);
    rSet(r, 16 + dx, 10, 3 + dz, B.WATER);
  }
  parityScene('D_chunk_border', r, centerMaxY(r) + 1);
}

/* —— 双箱贴图（wasm 侧逐格箱体 + 纯函数）—— */
{
  const r = makeRegion();
  rFill(r, -16, 31, 9, 9, -16, 31, B.STONE);
  rSet(r, 5, 10, 5, B.CHEST);       // +z 双箱：右向量 (1,0) → x=5 为左半（正面无锁扣 103）
  rSet(r, 6, 10, 5, B.CHEST);       // x=6 为右半（正面 31）
  rSet(r, 12, 10, 5, B.CHEST);      // 单箱 → 31
  rSet(r, 10, 10, 10, B.CHEST_NZ);  // 朝 -z 双箱：右向量 (-1,0) → x=10 为左半、x=9 为右半
  rSet(r, 9, 10, 10, B.CHEST_NZ);
  const { opaque } = runWasm(r, centerMaxY(r) + 1);
  // +z 双箱正面：z=6 平面上 y=10 的两张箱脸，x∈[5,6] → 103、x∈[6,7] → 31
  const fronts = opaque.filter(q => q.corners.every(c => Math.abs(c[2] - 6) < 1e-5)
    && q.corners.every(c => c[1] >= 10 - 1e-5 && c[1] <= 11 + 1e-5)
    && q.corners.every(c => c[0] >= 5 - 1e-5 && c[0] <= 7 + 1e-5));
  check(fronts.length === 2, 'double chest front emits two per-cell quads (not greedy-merged), got ' + fronts.length);
  const left = fronts.find(q => Math.min(...q.corners.map(c => c[0])) < 6 - 1e-5);
  const right = fronts.find(q => Math.min(...q.corners.map(c => c[0])) > 6 - 1e-5);
  check(!!left && left.tile === 103, 'double chest LEFT half front uses latch-less tile 103');
  check(!!right && right.tile === 31, 'double chest RIGHT half front keeps latch tile 31');
  // 单箱正面 z=6、x∈[12,13]
  const single = opaque.find(q => q.corners.every(c => Math.abs(c[2] - 6) < 1e-5)
    && q.corners.every(c => c[0] >= 12 - 1e-5 && c[0] <= 13 + 1e-5) && q.corners.every(c => c[1] >= 10 - 1e-5 && c[1] <= 11 + 1e-5));
  check(!!single && single.tile === 31, 'single chest front keeps latch tile 31');
  // 朝 -z 双箱：正面 z=10 平面，x∈[10,11]（左半）→ 103、x∈[9,10]（右半）→ 31
  const nzFronts = opaque.filter(q => q.corners.every(c => Math.abs(c[2] - 10) < 1e-5)
    && q.corners.every(c => c[1] >= 10 - 1e-5 && c[1] <= 11 + 1e-5) && q.corners.every(c => c[0] >= 9 - 1e-5 && c[0] <= 11 + 1e-5));
  check(nzFronts.length === 2, '-z facing double chest front emits two quads, got ' + nzFronts.length);
  const nzLeft = nzFronts.find(q => Math.min(...q.corners.map(c => c[0])) > 10 - 1e-5);
  const nzRight = nzFronts.find(q => Math.max(...q.corners.map(c => c[0])) < 10 + 1e-5);
  check(!!nzLeft && nzLeft.tile === 103 && !!nzRight && nzRight.tile === 31,
    '-z facing pair: x=10 block is the left half (viewer facing the -z front sees the latch on the right half)');
}

/* —— rust 硬编码图块 103 的图集单元格 = tileuv 换算（防图集扩容漂移）—— */
{
  const [cx, cy] = tileCell(103);
  check(cx === 103 % ATLAS_COLS && cy === Math.floor(103 / ATLAS_COLS),
    `tile 103 cell = (${103 % ATLAS_COLS},${Math.floor(103 / ATLAS_COLS)})（随列数推导，R92 16 列布局）`);
  check(ATLAS_COLS === 16 && ATLAS_ROWS === 45, 'atlas 16x45（R92 WebGPU 8192 限制；rust chest_front_left_uv 按 ATLAS_COLS/ROWS 推导）');
  const [u0, v0, u1, v1] = tileUV(103);
  const row = ATLAS_ROWS - 1 - cy;
  // tileUV 在单元格内还留 32px 边距，故按「落在单元格带内」判定（行列变化时自动跟随）
  check(u0 > cx / ATLAS_COLS && u1 < (cx + 1) / ATLAS_COLS && v0 > row / ATLAS_ROWS && v1 < (row + 1) / ATLAS_ROWS,
    `tileUV(103) lands in atlas cell (${cx},${cy}) in UV space (${ATLAS_COLS}x${ATLAS_ROWS})`);
}

/* ============================================================
   6. 双箱左右半判定纯函数（chest.ts chestFrontTile 为权威参考）
============================================================ */
{
  const world = new Map<string, number>([
    ['5,10,5', B.CHEST], ['6,10,5', B.CHEST],      // +z 双箱（沿 x 相邻）
    ['12,10,5', B.CHEST],                          // 单箱
    ['20,10,5', B.CHEST_PX], ['20,10,4', B.CHEST_PX], // +x 双箱（沿 z 相邻）
    ['30,10,5', B.CHEST], ['31,10,5', B.CHEST_NX], // 朝向不同不构成双箱
  ]);
  const gb = (x: number, y: number, z: number) => world.get(x + ',' + y + ',' + z) ?? 0;
  check(C.CHEST_FRONT_TILE === 31 && C.CHEST_FRONT_LEFT_TILE === 103, 'front tile constants 31/103');
  check(C.chestFrontTile(gb, 5, 10, 5, B.CHEST) === 103, 'left half (viewer-right neighbor is the partner) = 103');
  check(C.chestFrontTile(gb, 6, 10, 5, B.CHEST) === 31, 'right half = 31');
  check(C.chestFrontTile(gb, 12, 10, 5, B.CHEST) === 31, 'single chest = 31');
  check(C.chestFrontTile(gb, 20, 10, 5, B.CHEST_PX) === 103, '+x facing pair: left half = 103');
  check(C.chestFrontTile(gb, 20, 10, 4, B.CHEST_PX) === 31, '+x facing pair: right half = 31');
  check(C.chestFrontTile(gb, 30, 10, 5, B.CHEST) === 31 && C.chestFrontTile(gb, 31, 10, 5, B.CHEST_NX) === 31,
    'different facing neighbors stay single-chest 31');
}

/* ============================================================
   7. 潜行放置不合并（官方 Chest：Sneak-place 不与相邻箱子合并）
   chestPartner 走打包内真实实现，其世界查询由 world 桩（globalThis.__contractWorld）供格。
============================================================ */
{
  const worldMap = (globalThis as unknown as { __contractWorld: Map<string, number> }).__contractWorld;
  assert.ok(worldMap, 'world stub exposes its map via globalThis.__contractWorld');
  worldMap.set('0,5,0', B.CHEST);
  worldMap.set('1,5,0', B.CHEST);
  check(C.chestPartner(0, 5, 0, B.CHEST) !== null, 'unmarked adjacent same-facing chests merge (baseline)');
  check(C.chestPartner(1, 5, 0, B.CHEST) !== null, 'partner lookup works from the other half too');
  C.markChestNoMerge(0, 5, 0); // 潜行放置（模拟 interaction.ts Shift 放置路径）
  check(C.chestPartner(0, 5, 0, B.CHEST) === null, 'sneak-marked chest never merges (self side)');
  check(C.chestPartner(1, 5, 0, B.CHEST) === null, 'the other side does not merge with a marked chest either');
  C.clearChestNoMerge(0, 5, 0);
  check(C.chestPartner(0, 5, 0, B.CHEST) !== null, 'mark clears when the chest is broken (official has no unmark)');
  worldMap.delete('0,5,0'); worldMap.delete('1,5,0');
}
{
  // —— 序列化第 28 元素往返（真实 serializeChests/restoreChests）——
  const arr27: Array<{ type: number; count: number; dur?: number } | null> = new Array(27).fill(null);
  arr27[0] = { type: B.IT_APPLE, count: 3 };
  arr27[2] = { type: B.IT_PICK_D, count: 1, dur: 200 };
  C.chestContents.set('100,5,100', arr27);
  C.markChestNoMerge(100, 5, 100);
  const arrB: Array<{ type: number; count: number } | null> = new Array(27).fill(null);
  arrB[0] = { type: B.IT_BREAD, count: 1 };
  C.chestContents.set('200,5,200', arrB);
  const ser = C.serializeChests();
  check(ser['100,5,100'].length === 28 && ser['100,5,100'][27] === 1, 'marked chest serializes with 28th element = 1');
  check(ser['200,5,200'].length === 27, 'unmarked chest keeps the 27-slot legacy shape');
  C.restoreChests(JSON.parse(JSON.stringify(ser)));
  check(C.isChestNoMerge(100, 5, 100), 'no-merge mark survives save round-trip');
  check(!C.isChestNoMerge(200, 5, 200), 'unmarked chest stays unmarked');
  const restored = C.chestContents.get('100,5,100');
  check(!!restored && restored.length === 27 && restored[0]?.type === B.IT_APPLE && restored[0]?.count === 3
    && restored[2]?.type === B.IT_PICK_D && restored[2]?.dur === 200, 'slots survive round-trip without the marker element');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, parity, status: 'PASS' }));
