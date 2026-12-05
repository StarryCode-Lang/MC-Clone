// 58 类结构「实例级」覆盖审计探针（范围一）。
//
// 口径：固定种子 + 真实站点坐标，逐类在 Node 侧确定性重放真实 stamp 函数（与生产同一函数、
// 同一门控），合并该站点影响到的全部区块，增量测量：
//   ① blocks        结构自身写入的非空气方块数（空白缓冲重放，不含地形/树/矿）
//   ② reachX/reachZ 水平投影半径（相对站点，含 15 格区块相位余量）
//   ③ yMin/yMax     垂直范围；layerGaps = yMin..yMax 之间整层无方块的断层
//   ④ floatingCols  底部悬空列：列底方块高于地形顶面 1 格以上且列内下方无支撑
//      sparseCols   内部稀疏列：列高跨度远大于方块数（上下脱节/悬浮碎段）
//   ⑤ sealedAir     外壳包围、6 邻域洪泛无法到达外部的封闭空气格（仅小体积围护类执行）
//   ⑥ materials     方块 ID → nameOf → 材料族 计数
//   ⑦ entryCheck    围护类结构在地面层是否存在 1×2 通行开口（门洞/缺口）
//
// 地形支撑判定取 heightAt(x,z)（与生产地形同一 JS 高度函数，确定性同种子），不在探针里
// 生成完整地形区块，避免巨型造物（投影 400+ 格）撑爆内存。
//
// 不修改任何源码；输出只写 --out。取证可追溯：seed/world/站点坐标/源码 commit 写入 meta。
//
// 用法：
//   node tools/structure_instance_audit.mjs --world=fantasy --seed=1337 --out=test/artifacts/structures-audit/instance-fantasy-1337.json
//   node tools/structure_instance_audit.mjs --world=natural --seed=1337 --out=test/artifacts/structures-audit/instance-natural-1337.json
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const SEED = Number(arg('seed', '1337')) | 0;
const WORLD = arg('world', 'fantasy');
const FANTASY = WORLD !== 'natural';
const RADIUS = Math.max(256, Number(arg('radius', '2048')) | 0);
const OUT = path.resolve(root, arg('out', 'test/artifacts/structures-audit/instance-audit.json'));
const CELL = 16, H = 512;

// —— 打包 TS 侧入口（与 stamp_seam_probe.mjs 同方案）——
const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.struct_audit_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { STRUCTURES, setWorldGenContext, SPAWN, heightAt, stampScaleCue, CIV_DISABLED } from '../../src/worldgen';
import { nameOf } from '../../src/blocks';
import { CIV_STRUCTURES, civAirspaceAt } from '../../src/wonder_civ';
export { STRUCTURES, setWorldGenContext, SPAWN, heightAt, stampScaleCue, CIV_DISABLED, nameOf, CIV_STRUCTURES, civAirspaceAt };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { struct_audit: entry },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const banner = `
globalThis.location = new URL('http://localhost/?world=${WORLD}&seed=${SEED}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ */ }
`;
const out = await built.generate({ format: 'esm', banner });
const bundlePath = path.join(tmpDir, `.struct_audit.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);

M.setWorldGenContext(SEED, FANTASY);
const SPAWN = M.SPAWN;

const SCALE_CUE_KINDS = new Set([
  'citadel', 'colossus', 'wonder', 'ziggurat', 'continent', 'crystal',
  'giza', 'babel', 'gardens', 'obelisk', 'parthenon', 'pantheon', 'colosseum', 'aqueduct', 'helios',
  'cathedral', 'greatwall', 'skycastle', 'windmills', 'lighthouse', 'factory', 'bridge', 'airship',
  'megatower', 'elevator', 'orbital', 'inverted',
  'aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph',
]);

// 围护类（有墙/外壳，理论上应有入口开口）；露天遗迹/巨构外观类不参与门洞判定。
const ENCLOSED_HINT = new Set([
  'desertTemple', 'jungleTemple', 'igloo', 'witchHut', 'outpost',
  'wizard', 'trialChamber', 'ruinedPortal', 'mansion', 'camp',
]);
// 地下结构：入口靠挖掘/天然溶洞，地面层门洞判定不适用。
const UNDERGROUND = new Set(['dungeon', 'stronghold', 'monument', 'mineshaft']);

// 天生悬空/高空造物：底部不贴地形是设计语义，悬空列只记录不判缺陷。
const SKYBORNE = new Set(['sky', 'skycastle', 'airship', 'orbital', 'inverted', 'ring', 'crystal', 'wonder']);

// —— 材料族分类（按 nameOf 中文名关键字；范围二矩阵沿用同一套口径）——
function familyOf(id, name) {
  if (id === 0) return 'air';
  const n = name || '';
  if (/铁|金|铜|青金|绿宝石|金属|栏杆|锁链/.test(n)) return 'metal';
  if (/玻璃|玻璃板/.test(n)) return 'glass';
  if (/紫水晶|水晶|石英|晶簇|水晶块|钻石块/.test(n)) return 'crystal';
  if (/羊毛|地毯|织物|床(?!头)/.test(n)) return 'fabric';
  if (/萤石|荧石|蜡烛|灯|火把|菌光体|灯笼|照明|火焰|营火|篝火/.test(n)) return 'light';
  if (/书架|木箱|箱子|工作台|讲台|椅子|桌子|床|熔炉|高炉|烟熏|锻造|切石|石匠|制图|织布|堆肥|鞍|花盆|酿造台|砂轮|铁砧|附魔台/.test(n)) return 'furniture';
  if (/发射器|漏斗|观测器|投掷器|活塞|分配器|机器|TNT|炸弹/.test(n)) return 'machine';
  if (/红石|红石线|拉杆|按钮|中继|比较器|侦测|引线|绊线/.test(n)) return 'redstone';
  if (/剑|镐|斧|锹|锄|弓|箭|钓竿|铲|头盔|胸甲|护腿|靴子|盔甲|护甲|盾|食物|苹果|面包|锭|珠|珍珠|药水|卷轴|书/.test(n)) return 'gear';
  if (/原木|木材|木板|木|栅栏|门|船|桶|砧板|标志|牌|陶|瓦/.test(n)) return 'wood';
  if (/叶|树苗|花|草|藤|菌|茎|秆|芦苇|庄稼|小麦|胡萝卜|土豆|南瓜|西瓜|灌木|珊瑚/.test(n)) return 'plant';
  if (/沙|土|泥|雪|冰|水|岩浆|砾|沙砾|黏土|陶瓦|地|基岩|地狱岩|灵魂沙|菌岩/.test(n)) return 'terrain';
  if (/石|砖|砂岩|沙岩|深板岩|凝灰岩|安山岩|闪长岩|花岗岩|石灰岩|灰岩|砌/.test(n)) return 'rock';
  return 'other';
}

function chunkRange(s, d) {
  return {
    cxLo: Math.ceil((s.x - d.margin[1]) / CELL), cxHi: Math.floor((s.x - d.margin[0]) / CELL),
    czLo: Math.ceil((s.z - d.margin[3]) / CELL), czHi: Math.floor((s.z - d.margin[2]) / CELL),
  };
}

function replay(d, s, onCell) {
  const { cxLo, cxHi, czLo, czHi } = chunkRange(s, d);
  for (let cz = czLo; cz <= czHi; cz++) for (let cx = cxLo; cx <= cxHi; cx++) {
    const blank = new Uint16Array(CELL * CELL * H);
    d.stamp(blank, cx, cz, s);
    if (SCALE_CUE_KINDS.has(d.name)) M.stampScaleCue(blank, cx, cz, s, d.ext);
    for (let i = 0; i < blank.length; i++) {
      const id = blank[i];
      if (id === 0) continue;
      const y = Math.floor(i / 256), rem = i % 256, lz = Math.floor(rem / 16), lx = rem % 16;
      onCell(cx * 16 + lx, y, cz * 16 + lz, id);
    }
  }
}

function analyze(d, s) {
  let blocks = 0, reachX = 0, reachZ = 0;
  let yMin = H, yMax = -1;
  const layerCount = new Int32Array(H);
  const idTally = new Map();
  const cols = new Map(); // x,z -> {minY,maxY,count,ground}
  const enclosed = ENCLOSED_HINT.has(d.name) || UNDERGROUND.has(d.name);
  // 围护/地下类小体积：收集坐标做封闭空气洪泛；大体积跳过（标注 n/a）
  const cells = enclosed ? [] : null;

  replay(d, s, (x, y, z, id) => {
    blocks++;
    reachX = Math.max(reachX, Math.abs(x - s.x), Math.abs(x - s.x - 15));
    reachZ = Math.max(reachZ, Math.abs(z - s.z), Math.abs(z - s.z - 15));
    yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
    layerCount[y]++;
    idTally.set(id, (idTally.get(id) || 0) + 1);
    const ck = `${x},${z}`;
    let col = cols.get(ck);
    if (!col) { col = { minY: y, maxY: y, count: 0, ground: M.heightAt(x, z) }; cols.set(ck, col); }
    col.minY = Math.min(col.minY, y); col.maxY = Math.max(col.maxY, y); col.count++;
    if (cells) cells.push(x, y, z);
  });

  if (blocks === 0) return { blocks: 0, note: 'stamp 未写入任何方块' };

  // 层间断层
  const layerGaps = [];
  for (let y = yMin; y <= yMax; y++) if (layerCount[y] === 0) layerGaps.push(y);

  // 悬空 / 稀疏列。坡度支撑：列底高于地面，但四邻存在不低于底-1 的列（斜坡/台阶相连）即视为落地。
  let floatingCols = 0, sparseCols = 0;
  const floatingSamples = [];
  const neighOff = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [ck, col] of cols) {
    const [x, z] = ck.split(',').map(Number);
    let slopeSupported = false;
    for (const [dx, dz] of neighOff) {
      const nb = cols.get(`${x + dx},${z + dz}`);
      if (nb && nb.maxY >= col.minY - 1) { slopeSupported = true; break; }
    }
    if (col.minY > col.ground + 1 && !slopeSupported) {
      floatingCols++;
      if (floatingSamples.length < 6) floatingSamples.push({ x, y: col.minY, z, ground: col.ground, count: col.count });
    }
    if (col.count > 1 && (col.maxY - col.minY + 1) > col.count * 1.8) sparseCols++;
  }

  // 封闭空气洪泛（仅围护类；体积超限跳过）
  let sealedAir = 'n/a';
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const ck of cols.keys()) {
    const [x, z] = ck.split(',').map(Number);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const vol = (maxX - minX + 1) * (maxZ - minZ + 1) * (yMax - yMin + 1);
  if (enclosed && vol <= 200000) {
    const W = maxX - minX + 1, D = maxZ - minZ + 1, Hh = yMax - yMin + 1;
    const solid = new Uint8Array(W * D * Hh);
    const idx = (x, y, z) => (x - minX) + (z - minZ) * W + (y - yMin) * W * D;
    for (let k = 0; k < cells.length; k += 3) solid[idx(cells[k], cells[k + 1], cells[k + 2])] = 1;
    const passable = (x, y, z) => x < minX || x > maxX || z < minZ || z > maxZ || y < yMin || y > yMax || solid[idx(x, y, z)] === 0;
    const seen = new Uint8Array(W * D * Hh);
    const queue = [];
    // 边界空气入队
    for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) for (let y = yMin; y <= yMax; y++) {
      if (solid[idx(x, y, z)] === 0 && (x === minX || x === maxX || z === minZ || z === maxZ || y === yMin || y === yMax)) {
        seen[idx(x, y, z)] = 1; queue.push(x, y, z);
      }
    }
    const neigh = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    while (queue.length) {
      const z = queue.pop(), y = queue.pop(), x = queue.pop();
      for (const [dx, dy, dz] of neigh) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (nx < minX || nx > maxX || nz < minZ || nz > maxZ || ny < yMin || ny > yMax) continue;
        const ii = idx(nx, ny, nz);
        if (seen[ii] || solid[ii] === 1) continue;
        seen[ii] = 1; queue.push(nx, ny, nz);
      }
    }
    let unreachable = 0;
    for (let i = 0; i < solid.length; i++) if (solid[i] === 0 && seen[i] === 0) unreachable++;
    sealedAir = unreachable;
  } else if (enclosed) {
    sealedAir = 'skipped-large';
  }

  // 门洞/开口判定（仅地表围护类；地下结构 n/a）
  let entry = 'n/a';
  if (ENCLOSED_HINT.has(d.name)) {
    const gy = s.h ?? s.gy ?? s.y ?? 0;
    let gap = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let off = 2; off <= 32; off++) {
        const x = s.x + dx * off, z = s.z + dz * off;
        // 门洞两格高（dy1、dy2）；dy0 为地板/地基，允许实心。
        const open = [1, 2].every((dy) => {
          const col = cols.get(`${x},${z}`);
          return !(col && col.minY <= gy + dy && col.maxY >= gy + dy);
        });
        if (open) { gap++; break; }
      }
    }
    entry = gap > 0 ? 'open' : 'sealed';
  }

  // 材料族汇总
  const familyTally = new Map();
  const idBreakdown = [];
  for (const [id, count] of idTally) {
    const name = M.nameOf(id);
    const fam = familyOf(id, name);
    familyTally.set(fam, (familyTally.get(fam) || 0) + count);
    idBreakdown.push({ id, name, family: fam, count });
  }
  idBreakdown.sort((a, b) => b.count - a.count);

  const topBlocks = layerCount[yMax] || 0;
  const topCols = [...cols.values()].filter((c) => c.maxY === yMax).length;

  return {
    blocks, reachX, reachZ, yMin, yMax,
    layerGaps: layerGaps.slice(0, 12), layerGapCount: layerGaps.length,
    floatingCols, sparseCols, floatingSamples, skyborne: SKYBORNE.has(d.name),
    sealedAir, entry,
    topBlocks, topPlateauRatio: blocks ? +(topBlocks / blocks).toFixed(3) : 0,
    topColRatio: cols.size ? +(topCols / cols.size).toFixed(3) : 0,
    columns: cols.size,
    familyTally: [...familyTally.entries()].sort((a, b) => b[1] - a[1]),
    idBreakdown: idBreakdown.slice(0, 12),
  };
}

// 门控过严（深海/稀有）导致半径内无真实站点时，用固定夹具坐标直接重放真实 stamp 函数取证；
// 仅绕过站点门控，stamp 几何/体量/材料测量口径与真实站点一致。
const FIXTURE_SITES = { monument: { x: 0, z: 0, h: 30, fixture: true } };

function findSite(d) {
  const r0x = Math.floor((SPAWN.x - RADIUS) / d.cell), r1x = Math.floor((SPAWN.x + RADIUS) / d.cell);
  const r0z = Math.floor((SPAWN.z - RADIUS) / d.cell), r1z = Math.floor((SPAWN.z + RADIUS) / d.cell);
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
    const s = d.center(rx, rz);
    if (!s) continue;
    if (Math.hypot(s.x - SPAWN.x, s.z - SPAWN.z) < 220) continue;
    return s;
  }
  return null;
}

const report = {
  meta: {
    seed: SEED, world: WORLD, fantasy: FANTASY, radius: RADIUS,
    generatedAt: new Date().toISOString(), node: process.version,
    structureCount: M.STRUCTURES.length,
    commitSha: (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })(),
  },
  rows: [],
};

for (const d of M.STRUCTURES) {
  const row = { name: d.name, cell: d.cell, ext: d.ext, margin: d.margin };
  let s = null;
  try { s = findSite(d); } catch (e) { row.error = `center: ${String(e && e.message || e)}`; }
  if (!s) {
    const fx = FIXTURE_SITES[d.name];
    if (fx) s = { ...fx };
  }
  if (!s) {
    row.site = null;
    row.note = 'scan radius 内无真实站点（可能世界限定或概率过低）';
    report.rows.push(row);
    console.log(`[audit] ${d.name.padEnd(18)} NO SITE`);
    continue;
  }
  if (s.fixture) row.fixture = true;
  row.site = { x: s.x, z: s.z, h: s.h ?? s.gy ?? s.y ?? null };
  try {
    const m = analyze(d, s);
    Object.assign(row, m);
    console.log(`[audit] ${d.name.padEnd(18)} blocks=${String(m.blocks).padStart(7)} cols=${m.columns} reach=${m.reachX}x${m.reachZ} y=${m.yMin}..${m.yMax} float=${m.floatingCols} sparse=${m.sparseCols} sealed=${m.sealedAir} entry=${m.entry}`);
  } catch (e) {
    row.error = `stamp/analyze: ${String(e && e.stack || e)}`;
    console.log(`[audit] ${d.name.padEnd(18)} ERROR ${row.error.slice(0, 120)}`);
  }
  report.rows.push(row);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`[audit] wrote ${path.relative(root, OUT)} rows=${report.rows.length}`);
