// 奇观世界「独立构筑物」普查：只扫描结构中心，不做方块重放。
// 用途：回答“到底有多少座非自然造物”，与 wonder_civ_count 的“非自然方块数”口径互补。
// 用法：node tools/wonder_site_census.mjs --radii=4096,8192,16384 --seed=1337
//
// 枚举 / 过滤规则（口径不变式）：
//   * 对每类结构 d，先按世界窗口 [普查圆心 ± (radius + d.ext)] 反推 cell 索引区间枚举候选格；
//     再用同一 reach = radius + d.ext 做距离过滤：中心到圆心水平欧氏距离 ≤ reach 才入选。
//   * 不变式：枚举候选集 ⊇ 过滤后入选集。旧版枚举窗口只按 radius 展开，会漏掉落在
//     (radius, radius + d.ext] 环带内的站点；现版枚举与过滤使用同一 reach，环带不再漏。
//   * 本口径不要求 ext ≤ cell：ext > cell 的类型（如 seraph：cell=448、ext=474）由加宽枚举窗口
//     正常覆盖；正确性只依赖「枚举窗口半径 = 过滤阈值 = radius + d.ext」，与 ext/cell 大小无关。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const RADII = arg('radii', '4096,8192,16384').split(',').map((s) => Math.max(256, Number(s) | 0));
const SEED = Number(arg('seed', '1337')) | 0;
const OUT = path.resolve(root, arg('out', 'test/artifacts/wonder-site-census.json'));

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.wonder_site_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { STRUCTURES, wonderSpawnAnchor } from '../../src/worldgen';
export { STRUCTURES, wonderSpawnAnchor };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { wonder_site: entry },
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
const bundlePath = path.join(tmpDir, `.wonder_site.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
const { STRUCTURES } = M;
const anchor = M.wonderSpawnAnchor(8.5, 8.5);
const cx = anchor ? anchor.x : 0, cz = anchor ? anchor.z : 0;

const typeTable = STRUCTURES.map((d) => ({
  name: d.name, cell: d.cell, ext: d.ext, margin: d.margin, extGtCell: d.ext > d.cell,
}));
const reports = [];
for (const radius of RADII) {
  const rows = [];
  let sites = 0, civSites = 0;
  for (const d of STRUCTURES) {
    let n = 0;
    // 枚举窗口与距离过滤使用同一 reach = radius + d.ext，保证枚举集 ⊇ 入选集（环带不漏）。
    const reach = radius + d.ext;
    const r0x = Math.floor((cx - reach) / d.cell), r1x = Math.floor((cx + reach) / d.cell);
    const r0z = Math.floor((cz - reach) / d.cell), r1z = Math.floor((cz + reach) / d.cell);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const s = d.center(rx, rz);
      if (!s) continue;
      if (Math.hypot(s.x - cx, s.z - cz) > reach) continue;
      n++;
    }
    sites += n;
    if (d.name === 'aurelian' || d.name === 'voidchoir' || d.name === 'mycelia' ||
        d.name === 'prism' || d.name === 'titan' || d.name === 'jovian' ||
        d.name === 'seraph' || d.name === 'cloudreef') civSites += n;
    rows.push({ kind: d.name, sites: n });
  }
  reports.push({ radius, sites, civSites, rows });
  console.log(`[census] radius=${radius} sites=${sites} civSites=${civSites}`);
}
const report = {
  seed: SEED, center: { x: cx, z: cz },
  methodology: {
    enumerationRule: 'per type d: enumerate the cell-index window covering world window [center ± (radius + d.ext)]',
    filterRule: 'keep a site iff hypot(site.x - center.x, site.z - center.z) <= radius + d.ext; enumeration and filter use the same reach',
    invariants: [
      'enumerated candidate set ⊇ filtered selected set (no annulus miss in (radius, radius + d.ext])',
      'each center lies inside its own cell slot (x ∈ [rx*cell, rx*cell+cell), z likewise)',
      'no ext <= cell requirement: ext > cell types (e.g. seraph cell=448 ext=474) are covered by the widened window; correctness depends only on enumeration reach == filter threshold',
    ],
    typeTable,
  },
  reports,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`[census] wrote ${path.relative(root, OUT)}`);
