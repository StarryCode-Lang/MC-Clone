// delta_light 差分测试（node 直连 wasm，真实异常栈）
// 用法：node tools/checks/delta_test.mjs [--full|--steps=N] [seed] —— 默认 1000 步，--full 为 3000 步深度档，位置参数为随机种子
import fs from 'node:fs';

const SEED = 1337, SEA = 34;
const { instance } = await WebAssembly.instantiate(fs.readFileSync(new URL('../../src/wasm/mcvoxel.wasm', import.meta.url)), {});
const ex = instance.exports;
const offsetsPtr = ex.offsets();
const OFFS = new Int32Array(ex.memory.buffer, offsetsPtr, 22);
const [O_DATA, O_LIGHT, O_RDATA, O_RSKY, O_RBLK, , O_GEN,,,,,,,,,,,,,, O_EMIT, MAX_EMIT] = Array.from(OFFS);
const RW = 48, RC = 2304, H = 512, DSZ = 131072;
const u8 = new Uint8Array(ex.memory.buffer);
const rdata = new Uint16Array(ex.memory.buffer, O_RDATA, RW * RW * H); // 第0波：u16 方块数据
const rsky = new Uint8Array(ex.memory.buffer, O_RSKY, RW * RW * H);
const rblk = new Uint8Array(ex.memory.buffer, O_RBLK, RW * RW * H);

// 表（与 wasm.ts 一致）
const IDS = Array.from({ length: 37 }, (_, i) => i); IDS.push(41, 49, 50, 51, 251, 184, 40, 240, 241, 242, 243, 246, 236, 237, 206, 247, 248, 249, 250, 189, 207); // 41=火把 49/50/51=金/铜/绿宝石矿 251=青金石 42-47=甘蔗/南瓜/四花（Day8 v7）246=雪片（Day26）236=TNT/237=蛛网/206=酿造台/247-250=门（批F）189=西瓜/207=红石矿石（R9-A，顺序=blocktables 权威）
const flags = new Uint32Array(256);
const OPAQUE_SET = new Set([1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 207, 189, 206, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 236, 239, 244, 245, 251, 252, 253, 254, 255, 224, 225, 102, 179, 180, 181, 182, 183, 604, 605, 606, 612, 840, 841, 842, 845, 849, 922, 923, 924, 925, 926, 927, 928, 929, 945, 946, 947, 948, 962, 1081, 1082, 1083, 1084, 1085, 1086, 1087, 1088, 1089, 1090, 1091, 1092, 1093, 1094, 1095, 1096, 1097, 1098, 1099, 1100, 1101, 1102, 1103, 1104, 1105, 1106, 1107, 1108, 1109, 1110, 1111, 1112, 1113, 1114, 1115, 1116, 1117, 1118, 1119, 1120, 1121, 1122, 1123, 1124, 1125, 1126, 1127, 1128, 1129, 1130, 1131, 1132, 1296, 1299, 1302, 1305, 1308, 1311, 1314, 1317, 1320, 1323, 1326, 1327, 1328, 1329, 963, 964, 965, 966, 967, 968, 969, 970, 971, 972, 973, 974, 975, 976, 977, 978, 979, 980, 981, 982, 983, 984, 985, 986, 987, 988, 989, 990, 991, 992, 993, 994, 995, 1330, 1331, 1332, 1333, 1334,
  1943, 1944, 1945, 1946, 1947, 1948, 1949, 1962, 1963, 1964, 1965, 1966, 1967, 1968, 1969,
  1970, 1971, 1972, 1973, 1995, 1996, 1997, 1998, 1999, 2000, 2001, 2002,
  2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023,
  2029, 2031, 2032, 2044, 2045, 2046, 2047,
  996, 997, 998,
  1662, 1663, 1664, 1665, 1666, 1691, 1802, 1700, 1701,
  1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011]); // R92：六树种树叶/霜冰/试炼刷怪笼/宝库/凋灵骷髅笼（整格 EXT_GRID） // 第17波：营火两态整格不透明（1700-1701） // 第16波：细雪/可疑沙/可疑砾整格不透明（996-998） // 第15波：木桶/高炉/切石机/制箭台/紫水晶母岩/滴水石（EXT_GRID 整格） // 第12波：末影箱 1802（整格不透明） // 尾段 604-1329 = 第0波整格 ext 方块 // R85：1331-1334 蘑菇柄/红·棕蘑菇块/竹块（EXT_GRID 整格）（EXT_GRID，blocktables OPAQUE_IDS 同步；R81 地质本体 963-995 + R82 整格段 1081-1132/1296-1329）+ 256 位宽外的 EM 语义由 kernel.ts 2048 全域表承载（>255 的 em/flags 字面量无物理位，账本一致性以本 Set 与全域 ABI 对比守护）；注释不入字面量——漂移解析器逐 token 取数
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
// 权威表（tools/checks/table_drift_check.mjs 静态校验，勿手改偏离 src/blocks.ts）：
// lb = lightBlocks = OPAQUE && t!==LEAVES（树叶透光衰减）
const lb = new Uint8Array(256); OPAQUE_SET.forEach(t => { if (t !== 5) lb[t] = 1; }); // 新树叶 ID >255 不进 256 位宽表（全域 ABI 由 blocktables 守护）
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
u8.fill(0, O_GEN, O_GEN + DSZ * 2); // 第0波：GEN 区按 u16 字节数清零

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
  chunksData.push(new Uint16Array(ex.memory.buffer, O_GEN, DSZ).slice()); // 第0波：u16（DSZ = 格数）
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
 *   node tools/checks/delta_test.mjs              → 默认 1000 步，种子 987654321
 *   node tools/checks/delta_test.mjs --full       → 3000 步（深度档）
 *   node tools/checks/delta_test.mjs --steps=50   → 50 步（显式深度，优先于 --full）
 *   node tools/checks/delta_test.mjs 12345        → 种子 12345（位置参数）
 *   node tools/checks/delta_test.mjs --full 12345 → 3000 步 + 种子 12345 */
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
