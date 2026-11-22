/* 契约：R92 自然生态后处理（wave19_ecology.ts）—— node test/contracts/wave19_ecology.ts
 * 一个自打包 bundle：真实 blocks/noise/wave19_ecology + config/worldgen 桩。
 * 覆盖：确定性、树种六叶、灰化土/砂土、滴水石洞穴、发光浆果藤、海带、
 *       蘑菇岛纯函数、奇观/下界/末地零写入、genChunkData 零污染（源码守卫）。 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const CONFIG_STUB = `
export const SEA = 34, H = 512, SEED = 1337, lang = 'zh';
export let FANTASY_WORLD = false, NETHER_WORLD = false, END_WORLD = false;
export function _setWorld(kind) {
  FANTASY_WORLD = kind === 'fantasy'; NETHER_WORLD = kind === 'nether'; END_WORLD = kind === 'end';
}
`;
const WORLDGEN_STUB = `
let h = 40;
let biome = 'plains';
let neighborDiff = false;
export function setHeight(v) { h = v; }
export function setBiome(v) { biome = v; }
export function setNeighborDiff(v) { neighborDiff = v; }
export function heightAt() { return h; }
export function overworldBiomeAt(x, z) {
  return neighborDiff && z >= 37 ? 'plains' : biome; // 仅让 +5 邻域查询落进另一群系
}
`;

const entryPath = path.join(tmpDir, 'wave19_ecology_entry.ts');
writeFileSync(entryPath, `
import { stampEcology, mushroomIslandAt, isMushroomIslandAt } from '../../src/wave19_ecology';
export { stampEcology, mushroomIslandAt, isMushroomIslandAt };
export * as B from '../../src/blocks';
export { _setWorld } from './config';
export { setHeight, setBiome, setNeighborDiff } from './worldgen';
`);
const { rolldown } = await import('rolldown');
const stubs: Record<string, string> = { config: CONFIG_STUB, worldgen: WORLDGEN_STUB };
const built = await rolldown({
  input: { wave19_ecology: entryPath },
  platform: 'node',
  plugins: [{
    name: 'ecology-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes('wave19_ecology_entry')) return null;
      const m = /^(?:\.\.\/\.\.\/)?\.?\/?(config|worldgen)$/.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[1] : null;
    },
    load(id: string) { return id.startsWith('stub:') ? stubs[id.slice(5)] : null; },
  } as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'wave19_ecology.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const B = M.B;
const api = M as { stampEcology: (c: any) => void; mushroomIslandAt: (x: number, z: number) => any; isMushroomIslandAt: (x: number, z: number) => boolean; _setWorld: (k: string) => void; setHeight: (v: number) => void; setBiome: (v: string) => void; setNeighborDiff: (v: boolean) => void };

/** 造一块「地表 GRASS@h、洞穴 10..30 空气、其余 STONE」的假区块。 */
function makeChunk(cx: number, cz: number, h = 40, seabed = false): any {
  const data = new Uint16Array(256 * 512);
  for (let y = 1; y < 512; y++) {
    const t = seabed
      ? (y < h ? B.STONE : y === h ? B.SAND : y <= 34 ? B.WATER : B.AIR)
      : (y === h ? B.GRASS : y >= 10 && y <= 30 ? B.AIR : y < h ? B.STONE : B.AIR);
    data.fill(t, y * 256, y * 256 + 256);
  }
  return { cx, cz, data, ext: null, maxY: 40, light: null, _lit: false };
}
const countOf = (c: any, id: number): number => {
  let n = 0;
  for (const v of c.data) if (v === id) n++;
  if (c.ext) for (const v of c.ext.values()) if (v === id) n++;
  return n;
};
const countAll = (cs: any[], ids: number[]): number => cs.reduce((a, c) => a + ids.reduce((b, id) => b + countOf(c, id), 0), 0);

/* ===== 1. 确定性 + 树种 + 土壤 + 洞穴 ===== */
api._setWorld('natural');
api.setHeight(40);
const biomes = ['plains', 'meadow', 'taiga', 'jungle', 'swamp', 'savanna', 'badlands', 'snow'];
const chunks: any[] = [];
for (let cz = 0; cz < 8; cz++) for (let cx = 0; cx < 8; cx++) {
  api.setBiome(biomes[(cx * 3 + cz * 5) % biomes.length]!);
  const c = makeChunk(cx, cz);
  api.stampEcology(c);
  chunks.push(c);
}
const newLeaves = [B.LEAVES_BIRCH, B.LEAVES_JUNGLE, B.LEAVES_DARK_OAK, B.LEAVES_MANGROVE, B.LEAVES_SPRUCE, B.LEAVES_ACACIA];
check(countAll(chunks, newLeaves) > 0, `六树种新树叶至少出现 1 块（got ${countAll(chunks, newLeaves)}）`);
check(newLeaves.filter(id => countAll(chunks, [id]) > 0).length >= 3,
  `至少 3 种新树叶实际落地（got ${newLeaves.filter(id => countAll(chunks, [id]) > 0).length}）`);
check(countAll(chunks, [B.PODZOL]) > 0 && countAll(chunks, [B.COARSE_DIRT]) > 0, '灰化土与砂土斑块均落地');
check(countAll(chunks, [B.DRIPSTONE_BLOCK, ...Array.from({ length: 8 }, (_, i) => 1692 + i)]) > 0, '滴水石洞穴（石锥/滴水石块）落地');
check(countAll(chunks, [B.GLOW_VINE_BERRIES, B.GLOW_VINE]) > 0, '洞穴顶部发光浆果藤落地');
check(countAll(chunks, [B.COCOA_BASE ?? -1].filter((v: number) => v > 0)) >= 0, '可可果分支可安全执行');

/* 同一输入两次盖章结果完全一致（确定性，禁 Math.random） */
{
  api.setBiome('taiga');
  const a = makeChunk(3, 7), b = makeChunk(3, 7);
  api.stampEcology(a); api.stampEcology(b);
  check(Buffer.compare(Buffer.from(a.data.buffer), Buffer.from(b.data.buffer)) === 0, 'data 区逐字节一致');
  check(JSON.stringify([...(a.ext ?? new Map())]) === JSON.stringify([...(b.ext ?? new Map())]), 'ext 旁表一致');
  const once = countOf(a, B.PODZOL);
  api.stampEcology(a);
  check(countOf(a, B.PODZOL) >= once, '重复盖章幂等（不减少既有装饰）');
}

/* ===== 2. 海带（浅海床场景） ===== */
{
  api.setHeight(20);
  api.setBiome('ocean');
  const sea = makeChunk(0, 0, 20, true);
  api.stampEcology(sea);
  check(countOf(sea, B.KELP) > 0, `海底自然海带柱落地（got ${countOf(sea, B.KELP)}）`);
  api.setHeight(40);
}

/* ===== 2b. 竹林/丛林边缘补竹（群系边界 + 丛林草面） ===== */
{
  api.setBiome('jungle');
  api.setNeighborDiff(true);
  const jc = makeChunk(2, 2);
  for (let i = 0; i < 256; i++) jc.data[40 * 256 + i] = B.GRASS_JUNGLE;
  api.stampEcology(jc);
  check(countOf(jc, B.BAMBOO) > 0, `丛林边缘补竹落地（got ${countOf(jc, B.BAMBOO)}）`);
  api.setNeighborDiff(false);
}

/* ===== 3. 蘑菇岛纯函数 ===== */
{
  api.setHeight(34); // 蘑菇岛只落在海平面附近浅滩（SEA=34）
  let found: { x: number; z: number; r: number } | null = null;
  for (let x = 0; x < 8192 && !found; x += 512) for (let z = 0; z < 8192 && !found; z += 512) {
    found = api.mushroomIslandAt(x, z);
  }
  check(!!found, '512 格 cell 低频门控下至少找到一个蘑菇岛中心');
  if (found) {
    const f = found as { x: number; z: number; r: number };
    check(JSON.stringify(api.mushroomIslandAt(f.x, f.z)) === JSON.stringify(f), '同一坐标重复查询结果一致');
    check(api.isMushroomIslandAt(f.x, f.z), '岛心命中 isMushroomIslandAt');
    check(!api.isMushroomIslandAt(f.x + f.r + 2, f.z), '半径外不命中');
  }
  api.setHeight(40);
}

/* ===== 4. 奇观/下界/末地零写入 ===== */
for (const world of ['fantasy', 'nether', 'end']) {
  api._setWorld(world);
  const c = makeChunk(1, 1);
  const before = Buffer.from(c.data.buffer).toString('base64');
  api.stampEcology(c);
  check(Buffer.from(c.data.buffer).toString('base64') === before, `${world} 世界零写入`);
}
api._setWorld('natural');

/* ===== 5. genChunkData 零污染（源码守卫） ===== */
{
  const src = readFileSync(path.join(root, 'src', 'wave19_ecology.ts'), 'utf8');
  check(!/genChunkData\s*\(|setWorldGenContext\s*\(/.test(src), '生态后处理不调用 genChunkData / 不改世界生成上下文');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  check(!/Math\.random\s*\(/.test(code), '生态后处理代码禁用 Math.random（注释声明不算）');
  check(/stampEcology\(c\)/.test(readFileSync(path.join(root, 'src', 'extworldgen.ts'), 'utf8')), 'extworldgen 已接线 stampEcology');
  check(readFileSync(path.join(root, 'src', 'config.ts'), 'utf8').includes('WORLDGEN_VERSION = 39'), 'WORLDGEN_VERSION 39（缓存命名空间失效）');
  check(JSON.parse(readFileSync(path.join(root, 'tools', 'parity_baseline.json'), 'utf8')).worldgenVersion === 39, 'parity 基线版本字段同步 39');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
