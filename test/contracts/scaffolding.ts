/* 契约测试：R90 脚手架顶面站立与无支撑掉落 —— node 直跑：
 *   node test/contracts/scaffolding.ts
 *
 * 官方口径（minecraft.wiki/w/Scaffolding，2026-11-22 抓取）：
 *   - 只有顶面碰撞：侧面/下方可穿过；从上方落下停在顶面，从内部/下方上穿不碰撞；
 *   - 支撑：下方实心或脚手架，或水平四邻有脚手架；否则整块掉落。
 * 本项目简化：无 falling-block 实体，掉落 =「移除方块 + spawnDrop(SCAFFOLDING)」。
 *
 * 覆盖：
 *   1. scaffoldSupported：下方实心 / 下方脚手架 / 水平四邻（±x/±z）/ 悬空 false /
 *      下方非实心液体 false / 仅水平实心 false / 对角不算支撑。
 *   2. scaffoldLanding：向下且从上方 true（含 1e-4 容差）；向下但从内部/下方穿越 false；
 *      向上/水平 delta ≥ 0 false；未达该格顶面 false。
 *   3. updateScaffolding：Map 世界 + 桩 spawnDrop/setBlock —— 有支撑（下方实心 / 水平邻接）
 *      的保留，悬空移除并掉落；拍内预算轮转（多拍扫完整圈）；动态抽掉下方支撑后移除；
 *      未加载区块跳过（不误判、不触发按需生成）。
 *   4. 集成锁定：scaffold_rules 注册 __mcScaffoldLanding 钩子；player.ts 的 moveAxis 与
 *      groundBelow 消费脚手架语义；main.ts sim 段调用 updateScaffolding(dt)。
 *
 * 运行方式（自打包，同 bed_geometry/r81）：src 以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage，故用项目 rolldown 打包为单文件 ESM。world/fx/player 以桩替换
 * （Map 世界 + 掉落数组 + 可变玩家坐标），blocks/config/scaffold_rules 走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'scaffolding_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as W from '../../src/world';
import * as FX from '../../src/fx';
import { player } from '../../src/player';
import * as SR from '../../src/scaffold_rules';
export { B, W, FX, player, SR };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩：Map 世界（isChunkDataLoaded 可逐区块关闭）/ 掉落收集 / 可变玩家坐标 —— */
const STUB_SOURCE: Record<string, string> = {
  world: `
const cells = new Map();
const key = (x, y, z) => x + ',' + y + ',' + z;
export const unloaded = new Set(); // "cx,cz"：显式标记为未加载的区块
export function getBlock(x, y, z) { return cells.get(key(x, y, z)) ?? 0; }
export function setBlock(x, y, z, t) { cells.set(key(x, y, z), t); }
export function isChunkDataLoaded(cx, cz) { return !unloaded.has(cx + ',' + cz); }
export function __clear() { cells.clear(); unloaded.clear(); }
`,
  fx: `
export const drops = [];
export function spawnDrop(x, y, z, type) { drops.push({ x, y, z, type }); }
`,
  player: `
export const player = { pos: { x: 0.5, y: 64, z: 0.5 } };
// STONE = 3（blocktables），仅更新换代用；纯函数用例各自注入 isSolidFn
export function isSolid(t) { return t === 3; }
`,
};

const stubPlugin = {
  name: 'scaffolding-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const m = /^(?:\.\.\/\.\.\/src\/|\.\/)([a-z_]+)$/.exec(source);
    if (m && STUB_SOURCE[m[1]] !== undefined) return 'stub:' + m[1];
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { scaffolding: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'scaffolding.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  B: typeof import('../../src/blocks');
  W: { getBlock: (x: number, y: number, z: number) => number; setBlock: (x: number, y: number, z: number, t: number) => void; unloaded: Set<string>; __clear: () => void };
  FX: { drops: Array<{ x: number; y: number; z: number; type: number }> };
  player: { pos: { x: number; y: number; z: number } };
  SR: typeof import('../../src/scaffold_rules');
};
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

const { B, W, FX, player, SR } = M;
let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ===== 1. scaffoldSupported（纯函数） ===== */
const isStone = (t: number) => t === B.STONE;
const worldOf = (cells: Array<[number, number, number, number]>) => {
  const m = new Map<string, number>();
  for (const [x, y, z, t] of cells) m.set(`${x},${y},${z}`, t);
  return (x: number, y: number, z: number) => m.get(`${x},${y},${z}`) ?? B.AIR;
};
check(SR.scaffoldSupported(worldOf([[0, 63, 0, B.STONE]]), isStone, 0, 64, 0),
  '下方实心（石头）→ 有支撑');
check(SR.scaffoldSupported(worldOf([[0, 63, 0, B.SCAFFOLDING]]), isStone, 0, 64, 0),
  '下方脚手架 → 有支撑');
check(SR.scaffoldSupported(worldOf([[1, 64, 0, B.SCAFFOLDING]]), isStone, 0, 64, 0), '水平 +x 邻接脚手架 → 有支撑');
check(SR.scaffoldSupported(worldOf([[-1, 64, 0, B.SCAFFOLDING]]), isStone, 0, 64, 0), '水平 -x 邻接脚手架 → 有支撑');
check(SR.scaffoldSupported(worldOf([[0, 64, 1, B.SCAFFOLDING]]), isStone, 0, 64, 0), '水平 +z 邻接脚手架 → 有支撑');
check(SR.scaffoldSupported(worldOf([[0, 64, -1, B.SCAFFOLDING]]), isStone, 0, 64, 0), '水平 -z 邻接脚手架 → 有支撑');
check(!SR.scaffoldSupported(worldOf([]), isStone, 0, 64, 0), '悬空（下方空气、四邻空气）→ 无支撑');
check(!SR.scaffoldSupported(worldOf([[0, 63, 0, B.WATER]]), isStone, 0, 64, 0), '下方水（非实心）→ 无支撑');
check(!SR.scaffoldSupported(worldOf([[1, 64, 0, B.STONE]]), isStone, 0, 64, 0),
  '仅水平实心（官方口径只认脚手架邻接）→ 无支撑');
check(!SR.scaffoldSupported(worldOf([[1, 63, 1, B.SCAFFOLDING]]), isStone, 0, 64, 0), '对角脚手架不算支撑');

/* ===== 2. scaffoldLanding（纯函数） ===== */
check(SR.scaffoldLanding(65, 64, -0.2), '向下且移动前脚底在顶面（65 ≥ 64+1）→ 落地');
check(SR.scaffoldLanding(65.5, 64, -0.5), '从更高处向下落到顶面 → 落地');
check(SR.scaffoldLanding(64 + 1 - 1e-5, 64, -0.1), '1e-4 容差内的贴面 → 落地');
check(!SR.scaffoldLanding(64.99, 64, -0.1), '移动前脚底已低于顶面（从内部/下方穿越）→ 不碰撞');
check(!SR.scaffoldLanding(64.5, 64, -0.1), '从脚手架内部下落 → 不碰撞');
check(!SR.scaffoldLanding(65, 64, 0.2), '向上移动 → 不碰撞（内部可攀爬）');
check(!SR.scaffoldLanding(65, 64, 0), '无竖直位移 → 不碰撞');
check(!SR.scaffoldLanding(64.9, 64, -0.1), '脚底在顶面下方（差 0.1）→ 不碰撞');
check(!SR.scaffoldLanding(65, 65, -0.1), '脚底低于目标格顶面（该格 y=65）→ 不碰撞');

/* ===== 3. updateScaffolding（Map 世界 + 桩 spawnDrop/setBlock） ===== */
W.__clear();
FX.drops.length = 0;
player.pos.x = 0.5; player.pos.y = 64; player.pos.z = 0.5;
const seed: Array<[number, number, number, number]> = [
  // 有支撑：下方实心
  [2, 63, 0, B.STONE], [2, 64, 0, B.SCAFFOLDING],
  // 水平支撑：B 下方实心，A 靠 B 水平邻接
  [5, 63, 0, B.STONE], [5, 64, 0, B.SCAFFOLDING], [4, 64, 0, B.SCAFFOLDING],
  // 悬空两块（低层 / 高层，验证高→低与多拍覆盖）
  [-2, 64, 0, B.SCAFFOLDING],
  [0, 68, 0, B.SCAFFOLDING],
];
for (const [x, y, z, t] of seed) W.setBlock(x, y, z, t);

SR.resetScaffoldRuntime();
// 0.25s 未到 0.5s 拍：不应处理任何格
SR.updateScaffolding(0.25);
check(FX.drops.length === 0 && W.getBlock(-2, 64, 0) === B.SCAFFOLDING, '不足 0.5s 拍不结算');
// 一圈 4913 格 / 每拍 512 格 ≈ 10 拍；跑 22 拍确保覆盖完整
for (let i = 0; i < 22; i++) SR.updateScaffolding(0.5);
check(W.getBlock(-2, 64, 0) === B.AIR, '悬空脚手架被移除（低层）');
check(W.getBlock(0, 68, 0) === B.AIR, '悬空脚手架被移除（高层）');
check(W.getBlock(2, 64, 0) === B.SCAFFOLDING, '下方实心的脚手架保留');
check(W.getBlock(4, 64, 0) === B.SCAFFOLDING && W.getBlock(5, 64, 0) === B.SCAFFOLDING,
  '水平邻接 + 一端有支撑 → 两块都保留');
check(FX.drops.length === 2, `掉落数 = 2（got ${FX.drops.length}）`);
const dropKey = (d: { x: number; y: number; z: number; type: number }) => `${d.x},${d.y},${d.z},${d.type}`;
const dropSet = new Set(FX.drops.map(dropKey));
check(dropSet.has(`-1.5,64.5,0.5,${B.SCAFFOLDING}`), '掉落坐标 = 方块中心（-2,64,0 → -1.5,64.5,0.5）');
check(dropSet.has(`0.5,68.5,0.5,${B.SCAFFOLDING}`), '掉落坐标 = 方块中心（0,68,0 → 0.5,68.5,0.5）');

/* —— 动态抽掉下方支撑：下一圈内移除 —— */
W.setBlock(2, 63, 0, B.AIR);
SR.resetScaffoldRuntime();
for (let i = 0; i < 22; i++) SR.updateScaffolding(0.5);
check(W.getBlock(2, 64, 0) === B.AIR, '抽掉下方支撑后脚手架掉落');
check(FX.drops.length === 3, `掉落数累计 = 3（got ${FX.drops.length}）`);

/* —— 悬空塔：本拍内整棵连锁移除（不逐圈逐层掉） —— */
W.__clear();
FX.drops.length = 0;
player.pos.x = 0.5; player.pos.y = 64; player.pos.z = 0.5;
for (const y of [64, 65, 66, 67]) W.setBlock(3, y, 3, B.SCAFFOLDING);
SR.resetScaffoldRuntime();
let towerTick = -1;
for (let i = 0; i < 30 && towerTick < 0; i++) {
  SR.updateScaffolding(0.5);
  if (FX.drops.length > 0) towerTick = i;
}
check(towerTick >= 0, '悬空塔在预算圈内被发现');
check([64, 65, 66, 67].every((y) => W.getBlock(3, y, 3) === B.AIR),
  '悬空塔 4 块在同一拍内连锁移除（整块掉落，不等下一圈）');
check(FX.drops.length === 4, `悬空塔掉落 4 份（got ${FX.drops.length}）`);

/* —— 未加载区块：跳过（不误判无支撑，也不触发 getBlock） —— */
W.__clear();
FX.drops.length = 0;
player.pos.x = 16.5; player.pos.z = 0.5; // 以区块 (1,0) 为中心
W.setBlock(17, 64, 0, B.SCAFFOLDING);     // 悬空，位于区块 (1,0)
W.unloaded.add('1,0');
SR.resetScaffoldRuntime();
for (let i = 0; i < 22; i++) SR.updateScaffolding(0.5);
check(W.getBlock(17, 64, 0) === B.SCAFFOLDING && FX.drops.length === 0,
  '未加载区块内的脚手架本拍跳过（不误判、不生成）');
W.unloaded.delete('1,0');
SR.resetScaffoldRuntime();
for (let i = 0; i < 22; i++) SR.updateScaffolding(0.5);
check(W.getBlock(17, 64, 0) === B.AIR && FX.drops.length === 1,
  '区块加载后同一脚手架按无支撑移除并掉落');

/* ===== 4. 集成锁定（钩子 + player/main 源码） ===== */
check(SR.SCAFFOLD_LANDING_HOOK_KEY === '__mcScaffoldLanding', '钩子键名 = __mcScaffoldLanding');
const hook = (globalThis as Record<string, unknown>)[SR.SCAFFOLD_LANDING_HOOK_KEY] as
  ((prevFeetY: number, blockY: number, delta: number) => boolean) | undefined;
check(typeof hook === 'function' && hook!(65, 64, -0.1) === true && hook!(64.5, 64, -0.1) === false,
  '钩子已注册且与 scaffoldLanding 同语义（player.ts 消费路径）');
const playerSrc = readFileSync(path.join(root, 'src', 'player.ts'), 'utf8');
check(playerSrc.includes('__mcScaffoldLanding') && playerSrc.includes('scaffoldLandingFn(prevFeetY, vy, delta)'),
  'player.ts moveAxis 经钩子调用 scaffoldLanding（脚底置 vy+1）');
const groundBelowSrc = /function groundBelow\(\)[\s\S]{0,400}?isScaffolding\(b\)/.exec(playerSrc);
check(groundBelowSrc !== null, 'player.ts groundBelow 把脚手架算作边缘保护支撑');
const mainSrc = readFileSync(path.join(root, 'src', 'main.ts'), 'utf8');
check(mainSrc.includes('updateScaffolding(dt)'), 'main.ts sim 段调用 updateScaffolding(dt)');

console.log(JSON.stringify({ checks, status: 'PASS', scaffoldId: B.SCAFFOLDING }));
