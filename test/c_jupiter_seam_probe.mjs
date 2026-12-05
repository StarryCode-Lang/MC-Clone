// C 域：木星气态巨行星程序化纹理的经度接缝探针。
//
// 背景：src/render.ts:330-374 在奇观世界生成一张 1024×512 等距圆柱条带纹理贴到低垂球体。
// 旧算法的噪声第一坐标用 `u*7.3`、明暗波纹用 `u*21.0`（非 2π 整数倍周期），u=0 与 u=1
// 两侧噪声域不连续，球体经度闭环处出现一条纵向接缝。
//
// 口径：本探针在 Node 内按 src/noise.ts 逐行复刻 hash2/vnoise/fbm，再分别按
//   - pre  : 当前 src/render.ts:340-355 的旧公式（基线复算，不直接引用报告数字）
//   - post : 周期连续公式（sin/cos 环面映射经度 + 整数周期明暗波纹）
// 重算两张 1024×512 纹理，输出接缝统计。大红斑为局部椭圆（x∈[250,480]），不跨经度闭环，
// 不参与接缝统计。
//
// 用法：
//   node test/c_jupiter_seam_probe.mjs --out test/artifacts/round-2026-12-05/C/jupiter-seam.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const OUT = path.resolve(root, arg('out', 'test/artifacts/round-2026-12-05/C/jupiter-seam.json'));
const SEED = Number(arg('seed', '1337')) >>> 0;
const W = 1024, H = 512;

// —— 复刻 src/noise.ts（保持逐位一致：同一 hash 常量、同一 fade、同一 octave 翻倍）——
function hash2(x, z, s) {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ (s | 0)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function fade(t) { return t * t * t * (t * (6 - 15) + 10); }
function vnoise(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = fade(xf), v = fade(zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s);
  const c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function fbm(x, z, oct, s) {
  let sum = 0, amp = 1, tot = 0;
  for (let i = 0; i < oct; i++) { sum += vnoise(x, z, s + i * 1013) * amp; tot += amp; amp *= 0.5; x *= 2; z *= 2; }
  return sum / tot;
}

const BANDS = [
  [236, 219, 190], [212, 175, 132], [176, 121, 82], [126, 79, 58], [232, 213, 181],
  [198, 149, 104], [154, 96, 66], [224, 202, 168],
];

// pre：src/render.ts 现行公式（基线）
function layerPre() {
  const img = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const lat = y / H;
    const warp = fbm(31.7, lat * 9.2, 3, SEED ^ 0x6a71) * 2.6;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const flow = fbm(u * 7.3 + warp, lat * 11.5 + warp * 0.7, 4, SEED ^ 0x6a72);
      const band = 0.5 + 0.5 * Math.sin(lat * 26.0 + flow * 2.4 + warp);
      const pick = BANDS[((Math.floor(band * BANDS.length) + BANDS.length) % BANDS.length)];
      const shade = 0.86 + 0.14 * Math.sin(u * 21.0 + flow * 5.0);
      const k = (y * W + x) * 3;
      img[k] = Math.min(255, pick[0] * shade);
      img[k + 1] = Math.min(255, pick[1] * shade);
      img[k + 2] = Math.min(255, pick[2] * shade);
    }
  }
  return img;
}

// post：周期连续公式（环面 sin/cos 映射经度；明暗波纹取 3 个整数周期；相邻色带按分数混合消阈值跳变）
function layerPost() {
  const img = new Uint8Array(W * H * 3);
  const K = 1.5; // 环面噪声空间尺度
  for (let y = 0; y < H; y++) {
    const lat = y / H;
    const warp = fbm(31.7, lat * 9.2, 3, SEED ^ 0x6a71) * 2.6;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const th = 2 * Math.PI * u;
      const cx = Math.cos(th) * K, sx = Math.sin(th) * K;
      const flow = fbm(cx + warp, sx + (lat * 11.5 + warp * 0.7), 4, SEED ^ 0x6a72);
      const band = 0.5 + 0.5 * Math.sin(lat * 26.0 + flow * 2.4 + warp);
      const bf = band * BANDS.length;
      const bi = Math.floor(bf), fz = bf - bi;
      const A = BANDS[((bi % BANDS.length) + BANDS.length) % BANDS.length];
      const B = BANDS[(((bi + 1) % BANDS.length) + BANDS.length) % BANDS.length];
      const pick = [0, 1, 2].map((c) => A[c] * (1 - fz) + B[c] * fz);
      const shade = 0.86 + 0.14 * Math.sin(th * 3 + flow * 5.0);
      const k = (y * W + x) * 3;
      img[k] = Math.min(255, pick[0] * shade);
      img[k + 1] = Math.min(255, pick[1] * shade);
      img[k + 2] = Math.min(255, pick[2] * shade);
    }
  }
  return img;
}

function rowDiff(img, xa, xb, y) {
  const ka = (y * W + xa) * 3, kb = (y * W + xb) * 3;
  let s = 0;
  for (let c = 0; c < 3; c++) s += Math.abs(img[ka + c] - img[kb + c]);
  return s / 3;
}

function stats(img, label) {
  let seamSum = 0, adjSum = 0, over20 = 0, maxRow = 0;
  let internalAdjSum = 0, internalPops = 0, internalPairs = 0;
  const perRow = [];
  for (let y = 0; y < H; y++) {
    const seam = rowDiff(img, 0, W - 1, y);   // 经度闭环两侧（col0 ↔ col1023）
    const adj = (rowDiff(img, 0, 1, y) + rowDiff(img, W - 2, W - 1, y)) / 2; // 域内相邻列对照
    seamSum += seam; adjSum += adj;
    if (seam > 20) over20++;
    if (seam > maxRow) maxRow = seam;
    perRow.push(Number(seam.toFixed(3)));
    // 域内相邻列跳变统计（调色板阈值 popping 的基线）
    for (let x = 0; x < W - 1; x++) {
      const d = rowDiff(img, x, x + 1, y);
      internalAdjSum += d; internalPairs++;
      if (d > 20) internalPops++;
    }
  }
  // 极点行（y=0 / y=511）沿经度的纵向标准差：周期纹理极点不应出现条带跳变
  const poleStd = (yy) => {
    let mean = 0; const v = [];
    for (let x = 0; x < W; x++) { const k = (yy * W + x) * 3; v.push((img[k] + img[k + 1] + img[k + 2]) / 3); }
    for (const q of v) mean += q / W;
    let sd = 0; for (const q of v) sd += (q - mean) ** 2;
    return Math.sqrt(sd / W);
  };
  return {
    label,
    seamMeanChannelDiff: Number((seamSum / H).toFixed(3)),
    adjacentControlMeanChannelDiff: Number((adjSum / H).toFixed(3)),
    rowsSeamGt20: over20,
    rowsTotal: H,
    seamMaxRowDiff: Number(maxRow.toFixed(3)),
    poleRowStd: { top: Number(poleStd(0).toFixed(3)), bottom: Number(poleStd(H - 1).toFixed(3)) },
    internalAdjMeanChannelDiff: Number((internalAdjSum / internalPairs).toFixed(3)),
    internalAdjPairsGt20: internalPops,
    internalAdjPairsTotal: internalPairs,
    seamToInternalRatio: Number((seamSum / H / (internalAdjSum / internalPairs)).toFixed(3)),
    seamRows: perRow,
  };
}

const pre = stats(layerPre(), 'pre');
const post = stats(layerPost(), 'post');

const report = {
  generatedAt: new Date().toISOString(),
  seed: SEED,
  texture: { width: W, height: H, source: 'src/render.ts:330-374' },
  pre,
  post,
  delta: {
    seamMeanChannelDiff: Number((post.seamMeanChannelDiff - pre.seamMeanChannelDiff).toFixed(3)),
    rowsSeamGt20: post.rowsSeamGt20 - pre.rowsSeamGt20,
  },
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`[c-jupiter-seam] pre seamMean=${pre.seamMeanChannelDiff} adj=${pre.adjacentControlMeanChannelDiff} rows>20=${pre.rowsSeamGt20}/${pre.rowsTotal}; post seamMean=${post.seamMeanChannelDiff} adj=${post.adjacentControlMeanChannelDiff} rows>20=${post.rowsSeamGt20}`);
console.log(`[c-jupiter-seam] evidence: ${OUT}`);
