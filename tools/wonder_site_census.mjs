// 奇观世界「独立构筑物」普查：只扫描结构中心，不做方块重放。
// 用途：回答“到底有多少座非自然造物”，与 wonder_civ_count 的“非自然方块数”口径互补。
// 用法：node tools/wonder_site_census.mjs --radii=4096,8192,16384 --seed=1337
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

const reports = [];
for (const radius of RADII) {
  const rows = [];
  let sites = 0, civSites = 0;
  for (const d of STRUCTURES) {
    let n = 0;
    const r0x = Math.floor((cx - radius) / d.cell), r1x = Math.floor((cx + radius) / d.cell);
    const r0z = Math.floor((cz - radius) / d.cell), r1z = Math.floor((cz + radius) / d.cell);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const s = d.center(rx, rz);
      if (!s) continue;
      if (Math.hypot(s.x - cx, s.z - cz) > radius + d.ext) continue;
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
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ seed: SEED, center: { x: cx, z: cz }, reports }, null, 2));
console.log(`[census] wrote ${path.relative(root, OUT)}`);
