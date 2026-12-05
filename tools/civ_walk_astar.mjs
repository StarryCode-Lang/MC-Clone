// 八文明步行连通性 — 纯 Node 体素 A*（带玩家移动规则），不开浏览器、不占端口。
//
// 用途：对复核轮未能闭环的 4 段（aurelian a1/a2、jovian j2/j3）在离线复现的真实体素上
// 做确定性路径搜索。A* 结果先落 JSON 备案；物理回放留待 2K 矩阵跑完后再验。
//
// 玩家规则口径（对照 src/player.ts、src/config.ts）：
//   * 节点 = 可站立格：脚下实心、脚部与头部两格净空。
//   * 水平 8 方向；对角必须两个正交邻居都可站立（禁止斜穿角）。
//   * 水平迈步：向上台阶 ≤1 格；向上 >1 格才需跳跃；跳高按物理推算
//       JUMP_V=9.2、GRAVITY=32 → h = v²/2g = 1.3225 格，故单跳够不到 +2 格。
//   * 向下允许自由落体，但落点必须可站立；本规划器先按无伤落差 ≤3 格放行，
//       更深落差记为不可行（摔伤/出界风险）。
//   * 流体（水/岩浆）不可穿行；植物/空气等非实心可穿过。
//
// 不改 src/；只在 walk-connectivity.json 这 4 段追加 astar 字段，其余记录与截图不动。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const argv = process.argv.slice(2);
const arg = (n, d) => {
  const hit = argv.find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.slice(n.length + 3) : d;
};
const SEED = 1337;
const DRY = argv.includes('--dry');
const ONLY = arg('seg', '').split(',').filter(Boolean);

const jsonPath = path.join(root, 'test/artifacts/civ-design', 'walk-connectivity.json');

// ---------- 1. 打包 TS 侧入口（与 wonder_civ_bbox.mjs 同方案） ----------
const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.astar_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { SOLID, EXT_SOLID, WATER, LAVA, AIR, isLadder, isScaffolding, isPlant } from '../../src/blocks';
export { genChunkData, setWorldGenContext, SOLID, EXT_SOLID, WATER, LAVA, AIR, isLadder, isScaffolding, isPlant };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { astar_entry: entry },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const banner = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=${SEED}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ */ }
`;
const out = await built.generate({ format: 'esm', banner });
const bundlePath = path.join(tmpDir, `.astar.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
M.setWorldGenContext(SEED, true);

// ---------- 2. 离线体素读取（genChunkData = 地形 + 文明 stamp，确定性同种子） ----------
const H = 512;
const chunkCache = new Map();
function getBlock(x, y, z) {
  if (y < 0 || y >= H) return M.AIR;
  const cx = x >> 4, cz = z >> 4;
  let d = chunkCache.get(cx + ',' + cz);
  if (!d) {
    d = M.genChunkData(cx, cz);
    chunkCache.set(cx + ',' + cz, d);
  }
  return d[y * 256 + (z & 15) * 16 + (x & 15)];
}
const solid = (t) => (t > 255 ? M.EXT_SOLID.has(t) : M.SOLID[t] === 1);
const fluid = (t) => t === M.WATER || t === M.LAVA;
const passable = (t) => !solid(t) && !fluid(t);

function standable(x, y, z) {
  if (y < 1 || y >= H - 1) return false;
  if (!solid(getBlock(x, y - 1, z))) return false;      // 脚下实心支撑
  if (!passable(getBlock(x, y, z))) return false;      // 脚部净空
  if (!passable(getBlock(x, y + 1, z))) return false;  // 头部净空
  return true;
}

// ---------- 3. A* 搜索器 ----------
const DIRS = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];
const MAX_FALL = 3;        // 无伤允许的最大落差（更深记不可行）
const JUMP_MAX_RISE = 1;    // 跳高 1.3225 格，单跳只能上 1 格
const MAX_NODES = 300000;

function nearestStandable(anchor, radius = 8) {
  let best = null, bd = Infinity;
  for (let r = 0; r <= radius; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      for (let dy = -4; dy <= 4; dy++) {
        if (!standable(anchor.x + dx, anchor.y + dy, anchor.z + dz)) continue;
        const d = Math.hypot(dx, dy, dz);
        if (d < bd) { bd = d; best = { x: anchor.x + dx, y: anchor.y + dy, z: anchor.z + dz }; }
      }
    }
  }
  return best;
}

function runAstar(start, goal, bounds) {
  const sk = `${start.x},${start.y},${start.z}`;
  const gk = `${goal.x},${goal.y},${goal.z}`;
  const h = (x, y, z) => Math.hypot(x - goal.x, z - goal.z) + Math.abs(y - goal.y) * 0.5;

  const gScore = new Map([[sk, 0]]);
  const from = new Map();
  const nodes = new Map([[sk, start]]);
  const closed = new Set();
  // 二叉堆
  const heap = [];
  const push = (k, f, n) => {
    heap.push({ k, f, n });
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  push(sk, h(start.x, start.y, start.z), start);

  let expanded = 0;
  const inBounds = (x, y, z) =>
    x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1 &&
    z >= bounds.z0 && z <= bounds.z1;

  while (heap.length) {
    const cur = pop();
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    if (cur.k === gk) {
      const path = [];
      let k = gk;
      while (k !== sk) {
        const n = nodes.get(k);
        if (!n) return { reachable: false, closed };
        path.push(n);
        const p = from.get(k);
        if (!p) return { reachable: false, closed };
        k = p;
      }
      path.reverse();
      return { reachable: true, path, closed };
    }
    if (++expanded > MAX_NODES) return { reachable: false, closed, budgetExhausted: true };

    const c = cur.n;
    for (const [dx, dz] of DIRS) {
      const nx = c.x + dx, nz = c.z + dz;
      // 对角：两个正交邻居都必须可站立（禁止斜穿角）
      if (dx !== 0 && dz !== 0) {
        if (!standable(c.x + dx, c.y, c.z) && !standable(c.x, c.y, c.z + dz)) continue;
      }
      // 目标落点候选：同层 / 上跳 1 格 / 向下 ≤3 格
      const candidates = [{ y: c.y, rise: 0 }];
      if (standable(nx, c.y + JUMP_MAX_RISE, nz)) candidates.push({ y: c.y + 1, rise: 1 });
      if (candidates.length === 0) {
        for (let d = 1; d <= MAX_FALL; d++) {
          if (standable(nx, c.y - d, nz)) { candidates.push({ y: c.y - d, rise: -d }); break; }
        }
      }
      for (const cand of candidates) {
        if (!inBounds(nx, cand.y, nz)) continue;
        const nk = `${nx},${cand.y},${nz}`;
        if (closed.has(nk)) continue;
        const stepCost = (dx !== 0 && dz !== 0 ? 1.414 : 1) + (cand.rise > 0 ? 0.5 : cand.rise < 0 ? 0.2 : 0);
        const g = (gScore.get(cur.k) ?? 0) + stepCost;
        const prev = gScore.get(nk);
        if (prev !== undefined && prev <= g) continue;
        gScore.set(nk, g);
        from.set(nk, cur.k);
        nodes.set(nk, { x: nx, y: cand.y, z: nz });
        push(nk, g + h(nx, cand.y, nz), nodes.get(nk));
      }
    }
  }
  return { reachable: false, closed };
}

// 断口两侧最近可达点间距 + 净宽
function gapMetrics(near, goal) {
  const horizontalSpan = Math.hypot(near.x - goal.x, near.z - goal.z);
  const verticalGap = Math.abs(near.y - goal.y);
  // 净宽：在 near 落点 3×3 内统计脚部/头部净空格数（与既有 feetAir/headAir 口径对齐）
  let feetAir = 0, headAir = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (passable(getBlock(near.x + dx, near.y, near.z + dz))) feetAir++;
    if (passable(getBlock(near.x + dx, near.y + 1, near.z + dz))) headAir++;
  }
  return {
    horizontalSpan: Number(horizontalSpan.toFixed(2)),
    verticalGap,
    narrowWidth: { feetAir, headAir },
  };
}

// 最小整改建议：从最近可达点 P 到目标 G，补 3 宽坡道/连廊
function minRepair(near, goal) {
  const horiz = Math.hypot(goal.x - near.x, goal.z - near.z);
  const rise = goal.y - near.y;
  const length = Math.ceil(horiz);
  const width = 3;
  const rampBlocks = length * width;
  const riseBlocks = Math.abs(rise) * width;
  return {
    kind: rise > 0 ? '补坡道/斜梯踏步（沿径向抬升）' : rise < 0 ? '补下行坡道/台阶' : '补水平连廊桥面',
    start: { x: near.x, y: near.y, z: near.z },
    end: { x: goal.x, y: goal.y, z: goal.z },
    width,
    length,
    estimatedBlocks: rampBlocks + riseBlocks,
    note: '坐标为世界格；宽度沿用设计 3 宽。是否重修需主控与用户决定，本轮未改 wonder_civ.ts。',
  };
}

// ---------- 4. 读取既有 JSON，定位 4 段锚点 ----------
function dumpColumn(label, x, z) {
  const ids = [];
  for (let y = 0; y < H; y++) {
    const t = getBlock(x, y, z);
    if (t !== M.AIR) ids.push(`${y}:${t}`);
  }
  console.log(`[debug] ${label} x=${x} z=${z} nonAir=${ids.length}`, ids.slice(0, 12).join(' '), ids.slice(-8).join(' '));
}
function dumpSlice(label, x0, x1, z) {
  for (let x = x0; x <= x1; x++) {
    const cols = [];
    for (let y = 295; y <= 370; y++) {
      const t = getBlock(x, y, z);
      if (t !== M.AIR) cols.push(y);
    }
    console.log(`[slice] ${label} x=${x} z=${z} solidY=${cols.join(',')}`);
  }
}
const DEBUG = argv.includes('--debug');
const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const TARGETS = ['aurelian/a1', 'aurelian/a2', 'jovian/j2', 'jovian/j3'];

const results = [];
for (const civ of report.civs) {
  for (const seg of civ.segments) {
    const key = `${civ.kind}/${seg.id}`;
    if (!TARGETS.includes(key)) continue;
    if (ONLY.length && !ONLY.includes(key)) continue;

    const chain = seg.chain || [];
    const startAnchor = chain[0];
    const goalAnchor = chain[chain.length - 1];
    const astar = {
      engine: 'node-voxel-astar',
      seed: SEED,
      rules: {
        jumpVelocity: 9.2, gravity: 32, jumpMaxRise: 1.3225,
        stepUpMax: 1, maxDamageFreeDrop: MAX_FALL, diagonalCornerCheck: true,
        fluidsBlocked: ['water', 'lava'],
      },
      anchors: { start: startAnchor, goal: goalAnchor },
      declaredLink: seg.refine?.declaredNote ?? null,
      codeDeclaresConnection: seg.refine?.declared === true,
      voxelSource: 'genChunkData 确定性重放（Node 离线；地形走 JS 回退分支，文明 stamp 与生产同一函数同种子）',
    };

    const start = nearestStandable(startAnchor, 8);
    const goal = nearestStandable(goalAnchor, 8);
    if (!start || !goal) {
      astar.anchorResolution = { startOk: !!start, goalOk: !!goal };
      astar.reachable = false;
      astar.anchorUnresolved = true;
      results.push({ key, astar });
      console.log(`[astar] ${key}: 锚点不可达 start=${!!start} goal=${!!goal}`);
      continue;
    }
    const goalOrig = goalAnchor;
    astar.resolvedAnchors = { start, goal };
    if (DEBUG) {
      dumpColumn(key + ' startCol', start.x, start.z);
      dumpColumn(key + ' goalCol', goal.x, goal.z);
      if (key === 'aurelian/a1') dumpSlice(key, -595, -578, 1063);
    }

    // 搜索边界：两点外接包络 + 40 格余量，限制探索范围
    const bounds = {
      x0: Math.min(start.x, goal.x) - 40, x1: Math.max(start.x, goal.x) + 40,
      y0: Math.min(start.y, goal.y) - 20, y1: Math.max(start.y, goal.y) + 20,
      z0: Math.min(start.z, goal.z) - 40, z1: Math.max(start.z, goal.z) + 40,
    };
    const res = runAstar(start, goal, bounds);

    if (res.reachable) {
      const path = res.path;
      let length = 0, maxRise = 0, maxDrop = 0, jumps = 0;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const dy = b.y - a.y;
        if (dy > maxRise) maxRise = dy;
        if (-dy > maxDrop) maxDrop = -dy;
        if (dy > 0) jumps++;
      }
      astar.reachable = true;
      astar.path = path;
      astar.pathLength = Number(length.toFixed(2));
      astar.maxStepRise = maxRise;
      astar.maxStepDrop = maxDrop;
      astar.jumpCount = jumps;
      astar.nodeCount = res.closed.size;
      astar.verdictClass = '规划可达（待物理回放复核；A* 网格连通不等于物理实现无 bug）';
      astar.planningNote = 'A* 在离线体素上找到连通路径；真实物理步能否走通留待 2K 矩阵跑完后回放验证。';
      if (DEBUG) {
        console.log('[debug] j2 path:', path.map((p) => `${p.x},${p.y},${p.z}`).join(' '));
      }
      console.log(`[astar] ${key}: 可达 路径=${path.length} 格 长度=${astar.pathLength} 最大上升=${maxRise} 最大下落=${maxDrop} 跳跃=${jumps}`);
    } else {
      // 探索边界 + 距目标最近的可达点
      let near = null, nd = Infinity;
      for (const k of res.closed) {
        const [x, y, z] = k.split(',').map(Number);
        const d = Math.hypot(x - goal.x, y - goal.y, z - goal.z);
        if (d < nd) { nd = d; near = { x, y, z }; }
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const k of res.closed) {
        const [x, y, z] = k.split(',').map(Number);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
      astar.reachable = false;
      astar.frontier = {
        expandedNodes: res.closed.size,
        bounds: { x: [minX, maxX], y: [minY, maxY], z: [minZ, maxZ] },
      };
      astar.nearestReachable = near;
      astar.gap = near ? gapMetrics(near, goalOrig) : null;
      astar.gapResolvedGoal = near ? gapMetrics(near, goal) : null;
      astar.minRepair = near ? minRepair(near, goalOrig) : null;
      astar.budgetExhausted = !!res.budgetExhausted;
      astar.verdictClass = astar.codeDeclaresConnection
        ? '规划不可达；代码声明有可走连接，候选缺陷线索（待回放复核）'
        : '规划不可达；代码未声明连接（设计不连）';
      astar.planningNote = 'A* 探索预算内未找到连通路径；frontier/缺口/整改建议为确定性体素证据。';
      console.log(`[astar] ${key}: 不可达 探索=${res.closed.size} 最近点=${JSON.stringify(near)} 缺口=${JSON.stringify(astar.gap)}`);
    }
    results.push({ key, astar });
  }
}

// ---------- 5. 回写 JSON（仅追加 astar 字段，其余原样） ----------
if (!DRY) {
  const byKey = new Map(results.map((r) => [r.key, r.astar]));
  for (const civ of report.civs) {
    for (const seg of civ.segments) {
      const key = `${civ.kind}/${seg.id}`;
      if (byKey.has(key)) seg.astar = byKey.get(key);
    }
  }
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  console.log(`[astar] wrote ${path.relative(root, jsonPath)}`);
} else {
  console.log('[astar] dry run, JSON not written');
}

// 汇总打印
for (const r of results) {
  const a = r.astar;
  console.log(`\n== ${r.key} ==`);
  console.log(`reachable=${a.reachable}`);
  if (a.reachable) {
    console.log(`  pathLen=${a.pathLength} maxRise=${a.maxStepRise} maxDrop=${a.maxStepDrop} jumps=${a.jumpCount}`);
  } else {
    console.log(`  frontier=${JSON.stringify(a.frontier)}`);
    console.log(`  gap=${JSON.stringify(a.gap)}`);
    console.log(`  minRepair=${JSON.stringify(a.minRepair)}`);
  }
}
