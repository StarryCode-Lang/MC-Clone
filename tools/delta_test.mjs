// delta_light 差分测试（node 直连 wasm，真实异常栈）
// 用法：node tools/delta_test.mjs [--full|--steps=N] [seed] —— 默认 1000 步，--full 为 3000 步深度档，位置参数为随机种子
import fs from 'node:fs';

const SEED = 1337, SEA = 34;
const { instance } = await WebAssembly.instantiate(fs.readFileSync(new URL('../src/wasm/mcvoxel.wasm', import.meta.url)), {});
const ex = instance.exports;
const offsetsPtr = ex.offsets();
const OFFS = new Int32Array(ex.memory.buffer, offsetsPtr, 22);
const [O_DATA, O_LIGHT, O_RDATA, O_RSKY, O_RBLK, , O_GEN,,,,,,,,,,,,,, O_EMIT, MAX_EMIT] = Array.from(OFFS);
const RW = 48, RC = 2304, H = 512, DSZ = 131072;
const u8 = new Uint8Array(ex.memory.buffer);
const rdata = new Uint8Array(ex.memory.buffer, O_RDATA, RW * RW * H);
const rsky = new Uint8Array(ex.memory.buffer, O_RSKY, RW * RW * H);
const rblk = new Uint8Array(ex.memory.buffer, O_RBLK, RW * RW * H);

// 表（与 wasm.ts 一致）
const IDS = Array.from({ length: 37 }, (_, i) => i); IDS.push(41, 49, 50, 51, 251, 184, 40, 240, 241, 242, 243, 246, 236, 237, 206, 247, 248, 249, 250, 189, 207); // 41=火把 49/50/51=金/铜/绿宝石矿 251=青金石 42-47=甘蔗/南瓜/四花（Day8 v7）246=雪片（Day26）236=TNT/237=蛛网/206=酿造台/247-250=门（批F）189=西瓜/207=红石矿石（R9-A，顺序=blocktables 权威）
const flags = new Uint32Array(256);
const OPAQUE_SET = new Set([1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 207, 189, 206, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 236, 239, 244, 245, 251, 252, 253, 254, 255, 224, 225, 102, 179, 180, 181, 182, 183]); // 102→255 迁移 + 工作台 239 + 羊毛 13 色 + 西瓜 189（2026-10-26）+ 红石灯 224/225（Day11）+ 音符盒/唱片机 244/245（Day25）+ TNT 236/酿造台 206（批F）+ 红石矿石 207（R9-A）
for (let t = 0; t < 256; t++) {
  let f = 0;
  if (OPAQUE_SET.has(t)) f |= 1;
  if (t >= 20 && t <= 22 || t === 28 || (t >= 62 && t <= 68) || t === 184 || (t >= 151 && t <= 166) || t === 221 || (t >= 222 && t <= 228) || t === 238 || t === 237 || (t >= 167 && t <= 178)) f |= 2;
  if ((t >= 151 && t <= 166) || t === 221 || (t >= 222 && t <= 231) || t === 246 || t === 206 || (t >= 247 && t <= 250) || (t >= 135 && t <= 150)) f |= 128; // FLAG_DETAIL(bit7)：红石元件（D434 比较器 135-150 / D437 线强度 151-166）+ 雪片 + 酿造台/门（批F）
  if (t >= 41 && t <= 45) f |= 4;
  if (t === 13) f |= 8;
  if (t === 6) f |= 16;
  if (t === 11) f |= 32;
  if (t === 23) f |= 64;
  flags[t] = f;
}
const uv = new Float32Array(256 * 6 * 4);
// 权威表（tools/table_drift_check.mjs 静态校验，勿手改偏离 src/blocks.ts）：
// lb = lightBlocks = OPAQUE && t!==LEAVES（树叶透光衰减）
const lb = new Uint8Array(256); OPAQUE_SET.forEach(t => { if (t !== 5) lb[t] = 1; });
// le = lightExtra：树叶(5)=1，水(6)=2
const le = new Uint8Array(256); le[5] = 1; le[6] = 2;
const em = new Uint8Array(256); em[13] = 15; em[23] = 3; em[41] = 14; em[42] = em[43] = em[44] = em[45] = 14; em[48] = 15; // 48=熔岩（镜像 blocks.ts EMISSION）
em[91] = em[92] = em[93] = em[94] = 13; // 91-94 燃烧中的熔炉（官方方块光 13）
em[222] = 7; // 红石火把（官方方块光 7）
em[225] = 15; // 点亮红石灯（官方 15）
const lc = new Float32Array(16); for (let i = 0; i < 16; i++) lc[i] = Math.pow(0.8, 15 - i);
new Int32Array(ex.memory.buffer, O_GEN, IDS.length).set(IDS);
new Uint32Array(ex.memory.buffer, O_GEN + IDS.length * 4, 256).set(flags);
new Float32Array(ex.memory.buffer, O_GEN + (IDS.length + 256) * 4, uv.length).set(uv);
const lbOff = O_GEN + (IDS.length + 256) * 4 + uv.length * 4;
u8.set(lb, lbOff); u8.set(le, lbOff + 256); u8.set(em, lbOff + 512);
new Float32Array(ex.memory.buffer, lbOff + 768, 16).set(lc);
ex.init(SEED, SEA, O_GEN, IDS.length, O_GEN + IDS.length * 4, O_GEN + (IDS.length + 256) * 4, lbOff, lbOff + 256, lbOff + 512, lbOff + 768);
u8.fill(0, O_GEN, O_GEN + DSZ);

// 发行 ABI 容量边界：超过 4096 个光源时必须截断，且不能覆盖紧邻的 offsets 表。
const abiBefore = new Uint8Array(ex.memory.buffer, offsetsPtr, 22 * 4).slice();
rdata.fill(0);
rdata.fill(13, 0, MAX_EMIT + 904);
const capacityCount = ex.relight(0, 0, 3);
const abiAfter = new Uint8Array(ex.memory.buffer, offsetsPtr, 22 * 4);
if (capacityCount !== MAX_EMIT || !abiBefore.every((v, i) => abiAfter[i] === v)) {
  throw new Error(`emitter ABI overflow: count=${capacityCount}/${MAX_EMIT}, tableStable=${abiBefore.every((v, i) => abiAfter[i] === v)}`);
}
const lastEmitter = new DataView(ex.memory.buffer, O_EMIT + (MAX_EMIT - 1) * 20, 20);
if (lastEmitter.getUint32(0, true) > 8 || lastEmitter.getUint32(4, true) !== 13
  || !Number.isFinite(lastEmitter.getFloat32(8, true)) || !Number.isFinite(lastEmitter.getFloat32(12, true))
  || !Number.isFinite(lastEmitter.getFloat32(16, true))) throw new Error('last emitter ABI entry invalid');
console.log(`emitter capacity=${capacityCount} guard=stable last=valid`);
rdata.fill(0);

// 生成 3×3 区块地形并装配 rdata（0,0 为中心）
const chunksData = [];
for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
  ex.gen_terrain(dx, dz);
  chunksData.push(new Uint8Array(ex.memory.buffer, O_GEN, DSZ).slice());
}
function assemble() {
  for (let ci = 0; ci < 9; ci++) {
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    const d = chunksData[ci];
    for (let y = 0; y < 80; y++) for (let z = 0; z < 16; z++) {
      const s = z * 16 + y * 256;
      rdata.set(d.subarray(s, s + 16), bx + (bz + z) * RW + y * RC);
    }
  }
}
assemble();
const HMAX = 80;
ex.relight(0, 0, HMAX);

// 中心区块数据引用（编辑写入 chunksData[4] + rdata）
const center = chunksData[4];
const bidx = (x, y, z) => x + z * 16 + y * 256;

/* —— 运行深度分层（对齐 npm run verify / verify:quick / verify:full 的分档口径）——
 * 每步 = 一次「delta 增量解 == 全量 relight 解」的逐字节比对；步数 = 编辑序列的前缀长度。
 * 默认 1000 步 ≈ 9s（原 3000 步 ≈ 26.4s，是 npm run verify 关键路径上的最长项）。
 *   截断只砍掉尾部编辑，不改变任何已执行步骤的判定（见下方「前缀不变式」），
 *   故默认档与 --full 覆盖的是同一条不变量的同一条编辑前缀，只是深度不同。
 * --full：恢复 3000 步原始深度（发布/提交前门禁）。--steps=N：显式指定深度（调试/复现）。 */
const STEPS_DEFAULT = 1000;
const STEPS_FULL = 3000;

/* 参数解析：先滤掉命名 flag（以 -- 开头），剩余的第一个 token 作为随机种子
 * —— 保持原 argv[2] 的位置参数语义，向后兼容：
 *   node tools/delta_test.mjs              → 默认 1000 步，种子 987654321
 *   node tools/delta_test.mjs --full       → 3000 步（深度档）
 *   node tools/delta_test.mjs --steps=50   → 50 步（显式深度，优先于 --full）
 *   node tools/delta_test.mjs 12345        → 种子 12345（位置参数）
 *   node tools/delta_test.mjs --full 12345 → 3000 步 + 种子 12345 */
const argv = process.argv.slice(2);
let fullFlag = false, stepsArg = null, seedArg = null;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--full') { fullFlag = true; continue; }
  if (a.startsWith('--steps=')) { stepsArg = a.slice('--steps='.length); continue; }
  if (a === '--steps') { stepsArg = argv[++i]; continue; }
  if (!a.startsWith('--') && seedArg === null) seedArg = a;
}
let steps, mode;
if (stepsArg !== null) {
  steps = Number(stepsArg);
  if (!Number.isInteger(steps) || steps < 1) { console.error(`[delta] --steps 需要正整数，收到 "${stepsArg}"`); process.exit(1); }
  mode = `steps=${steps}`;
} else if (fullFlag) { steps = STEPS_FULL; mode = 'full'; }
else { steps = STEPS_DEFAULT; mode = 'default'; }

let seedN = Number(seedArg) || 987654321;
const seedInit = seedN;
const R = () => (seedN = (seedN * 1664525 + 1013904223) | 0, ((seedN >>> 8) & 0xffffff) / 0x1000000);
const choices = [0, 3, 13, 23, 41, 6, 1]; // AIR STONE GLOWSTONE CANDLE TORCH WATER GRASS
console.log(`[delta] mode=${mode} steps=${steps} seed=${seedInit}`);

/* 前缀不变式（步数截断安全，深度切换不改变已跑步的语义）：
 *   1) LCG 每轮固定抽 4 次（lx / lz / 高度偏移 / 方块类型）；`t === oldT` 的 continue 发生在
 *      4 次抽样之后，故第 N 步的抽样与总步数无关；
 *   2) 高度 top 由 rdata 决定，而 rdata 只被前序编辑改写 ⇒ 第 N 步的编辑位置/方块与总步数无关；
 *   3) 每步末尾的 relight 整体重算 rsky/rblk（lighting.rs:218 起 fill(0) 后全量重算），
 *      故第 N 步 delta_light 的输入（当前全量解）也是前序编辑的纯函数。
 *   ⇒ 把步数从 3000 降到 N，第 1..N 步的编辑与判定与 3000 步完全一致，只是尾部编辑不再执行。 */

let mismatches = 0, edits = 0;
for (let step = 0; step < steps; step++) {
  const lx = (R() * 16) | 0, lz = (R() * 16) | 0;
  // 高度：从 rdata 列顶附近取（地表 ±6）
  let top = 0;
  for (let y = HMAX - 1; y >= 0; y--) { if (rdata[lx + 16 + (lz + 16) * RW + y * RC]) { top = y; break; } }
  const y = Math.max(1, Math.min(HMAX - 2, top + ((R() * 8) | 0) - 4));
  const oldT = center[bidx(lx, y, lz)];
  const t = choices[(R() * choices.length) | 0];
  if (t === oldT) continue;
  // 编辑：中心数据 + rdata
  center[bidx(lx, y, lz)] = t;
  rdata[16 + lx + (16 + lz) * RW + y * RC] = t;
  edits++;
  if (step >= 556 && step <= 560) {
    const ci = 16 + lx + (16 + lz) * RW + y * RC;
    console.log(`step=${step} edit(${lx},${y},${lz}) oldT=${oldT}→t=${t} rdata[ci]=${rdata[ci]} blk_before=${rblk[ci]} sky_before=${rsky[ci]}`);
  }
  // delta：装入当前光照（从上一次全量解 —— rsky/rblk 就是），跑 delta
  const rc = ex.delta_light(0, 0, HMAX, lx, y, lz); // wx=lx（cx=0）
  if (step >= 556 && step <= 560) {
    const ci = 16 + lx + (16 + lz) * RW + y * RC;
    console.log(`  after delta: blk=${rblk[ci]} sky=${rsky[ci]}`);
  }
  if (rc !== 0) { console.log('delta rc', rc, 'step', step); process.exit(1); }
  // 差分：全量重算到临时缓冲？relight 直接覆盖 rsky/rblk —— 先快照 delta 结果
  const snapSky = rsky.slice(0, HMAX * RC), snapBlk = rblk.slice(0, HMAX * RC);
  ex.relight(0, 0, HMAX); // 全量（rdata 已是编辑后）
  let bad = -1;
  for (let i = 0; i < HMAX * RC; i++) {
    if (snapSky[i] !== rsky[i] || snapBlk[i] !== rblk[i]) { bad = i; break; }
  }
  if (bad >= 0) {
    mismatches++;
    const by = (bad / RC) | 0, rem = bad - by * RC, bx2 = rem % RW, bz2 = (rem / RW) | 0;
    console.log(`MISMATCH step=${step} edits=${edits} @region(${bx2},${bz2},${by}) delta=(${snapSky[bad]},${snapBlk[bad]}) full=(${rsky[bad]},${rblk[bad]})`);
    // 转储 y 层 9×9 邻域：rdata / delta_blk / full_blk
    const line = (arr, dy) => {
      const rows = [];
      for (let z = bz2 - 4; z <= bz2 + 4; z++) {
        let r = '';
        for (let x = bx2 - 4; x <= bx2 + 4; x++) r += arr[x + z * RW + (by + dy) * RC].toString(16).padStart(2, '0');
        rows.push(r);
      }
      return rows.join('\n');
    };
    console.log('--- rdata@y ---\n' + line(rdata, 0));
    for (const dy of [-1, 0, 1]) {
      console.log(`--- blk delta@y${dy >= 0 ? '+' : ''}${dy} ---\n` + line(snapBlk, dy));
      console.log(`--- blk full @y${dy >= 0 ? '+' : ''}${dy} ---\n` + line(rblk, dy));
    }
    console.log('--- 光源（半径10，y±4） ---');
    for (let y = Math.max(0, by - 4); y <= Math.min(79, by + 4); y++) for (let z = Math.max(0, bz2 - 10); z <= bz2 + 10; z++) for (let x = Math.max(0, bx2 - 10); x <= bx2 + 10; x++) {
      const v = rdata[x + z * RW + y * RC];
      if (v === 13 || v === 23 || (v >= 41 && v <= 45)) console.log(`  src t=${v} @(${x},${z},${y})`);
    }
    // 梯度路径追踪：从失配格沿 (邻格值 = 当前值+1) 爬到光源
    const trace = (arr, label) => {
      let cx2 = bx2, cz3 = bz2, cy = by;
      const path = [`(${cx2},${cz3},${cy})=${arr[cx2 + cz3 * RW + cy * RC]}`];
      for (let hop = 0; hop < 30; hop++) {
        const cur = arr[cx2 + cz3 * RW + cy * RC];
        let found = null;
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          const nx = cx2 + dx, ny = cy + dy, nz = cz3 + dz;
          if (nx < 0 || nx >= RW || nz < 0 || nz >= RW || ny < 0 || ny >= 80) continue;
          if (arr[nx + nz * RW + ny * RC] === cur + 1) { found = [nx, ny, nz]; break; }
        }
        if (!found) break;
        cx2 = found[0]; cy = found[1]; cz3 = found[2];
        path.push(`(${cx2},${cz3},${cy})=${arr[cx2 + cz3 * RW + cy * RC]}`);
      }
      console.log(`  ${label}: ${path.join(' → ')}  末端 rdata=${rdata[cx2 + cz3 * RW + cy * RC]}`);
    };
    trace(snapSky, 'delta sky路径');
    trace(rsky, 'full sky路径 ');
    console.log('--- 失配列纵向 (y: t dSky fSky) ---');
    for (let y = HMAX - 1; y >= 0; y--) {
      const idx = bx2 + bz2 * RW + y * RC;
      if (rdata[idx] === 0 && snapSky[idx] === 0 && rsky[idx] === 0) continue;
      console.log(`  y=${y}: t=${rdata[idx]} dSky=${snapSky[idx]} fSky=${rsky[idx]}`);
    }
    if (mismatches >= 1) break;
  }
}
console.log(`steps=${steps} edits=${edits} mismatches=${mismatches} mode=${mode} → ${mismatches === 0 ? 'PARITY OK' : 'FAILED'}`);
process.exit(mismatches === 0 ? 0 : 1);
