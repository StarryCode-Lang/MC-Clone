/* 契约测试：经验球实体（Day5 批次）—— node 直跑：node test/contracts/orbs.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Experience 的 Orb / Orb sizes / Dropping orbs 小节，2026-10 实抓）：
 *   1. splitOrbs 总和守恒（0/1/2/3/5/16/17/36/73/100/247/1000/1237/2477/12345/32767，
 *      另含负数与小数入参）、取值只落在官方 11 档基准集合、贪心序非递增
 *   2. 官方拆分形状：1000 → [617, 307, 73, 3]（wiki 原文示例）；
 *      247 → [149, 73, 17, 7, 1]（任务简报的示例数组合计只有 245 且违反"大值优先"，
 *      以 wiki 算法为准 —— 贪心必然先取 149）
 *   3. orbRadiusOf / orbSizeOf 按 wiki 11 档分档（同档相等、相邻档严格递增、<3 取最小档）
 *   4. orbStep 磁性运动：2.5 格内加速飞向玩家、超距仅重力、收集半径 0.9 边界、
 *      注入地面的弹性反弹与静止、吸引收敛到收集
 *   5. 池生命周期（渲染半区走 stub）：spawnOrbs 拆分入池 → updateOrbs 收集入账走真实
 *      experience.addXp、Mesh 回池零churn；5 分钟到寿消亡；容量封顶复用最旧；
 *      clearOrbsForTest 全量回池（有界缓存）
 *   6. 死亡掉落纯数值：xpDeathDrop = 7×等级（上限 100，官方 Experience）
 *
 * 运行方式说明（为什么自打包）：同 test/contracts/lapis.ts —— src 业务模块以无扩展名说明符互相
 * 引用，config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析；用项目自带的 rolldown
 * 打包为单文件 ESM 再 import。orbs.ts 的渲染依赖（render/player/world/fx/audio）以桩模块替换
 * （桩经 globalThis.__orbStubPlayer 暴露玩家位置句柄，供用例移动玩家）；experience/blocks/
 * enchants/armor/config/savedata 全部走真实代码 —— 收集入账、经验修补、创造模式判定都是真实现。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'orbs_contracts_entry.ts');
writeFileSync(entryPath, `
import { splitOrbs, orbSizeOf, orbRadiusOf, orbStep, spawnOrbs, updateOrbs, orbStats, clearOrbsForTest,
  ORB_BASE_VALUES, ORB_ATTRACT_RADIUS, ORB_COLLECT_RADIUS, ORB_LIFETIME, ORB_BOUNCE, ORB_REST, ORB_MERGE_RADIUS } from '../../src/orbs';
import { xpDeathDrop, setXpTotal, xpTotal, mobXp } from '../../src/experience';
import { LAVA, WATER } from '../../src/blocks';
const getXpTotal = () => xpTotal;
export { splitOrbs, orbSizeOf, orbRadiusOf, orbStep, spawnOrbs, updateOrbs, orbStats, clearOrbsForTest,
  ORB_BASE_VALUES, ORB_ATTRACT_RADIUS, ORB_COLLECT_RADIUS, ORB_LIFETIME, ORB_BOUNCE, ORB_REST, ORB_MERGE_RADIUS,
  xpDeathDrop, setXpTotal, getXpTotal, mobXp, LAVA, WATER };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 渲染依赖桩：orbs.ts 的 render/player/world/fx/audio 置空（node 无 WebGL/世界）。
 *  player 桩经 globalThis.__orbStubPlayer 暴露 live 对象，用例可直接移动玩家位置；
 *  camera.position 带 isVector3 标记（three 的 lookAt 走 Vector3.copy 分支，只需 x/y/z）。 —— */
const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  player: 'const player = { pos: { x: 0, y: 0, z: 0 } };\n' +
    '(globalThis).__orbStubPlayer = player;\n' +
    'export function isSolid() { return false; }\nexport { player };',
  world: 'export function getBlock(x, y, z) { return globalThis.__orbStubBlock ? globalThis.__orbStubBlock(x, y, z) : 0; }',
  fx: 'export function burst() {}',
  audio: 'export function playTone() {}',
};
const renderStubs = {
  name: 'orbs-contracts-render-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/orbs')) return null;
    const m = /^\.\/(render|player|world|fx|audio)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { orbs_contracts: entryPath },
  platform: 'node',
  plugins: [renderStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'orbs_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { splitOrbs, orbSizeOf, orbRadiusOf, orbStep, spawnOrbs, updateOrbs, orbStats, clearOrbsForTest,
  ORB_BASE_VALUES, ORB_COLLECT_RADIUS, ORB_LIFETIME, ORB_REST, ORB_MERGE_RADIUS, LAVA,
  xpDeathDrop, setXpTotal, getXpTotal } = M as {
  splitOrbs: typeof import('../../src/orbs')['splitOrbs'];
  orbSizeOf: typeof import('../../src/orbs')['orbSizeOf'];
  orbRadiusOf: typeof import('../../src/orbs')['orbRadiusOf'];
  orbStep: typeof import('../../src/orbs')['orbStep'];
  spawnOrbs: typeof import('../../src/orbs')['spawnOrbs'];
  updateOrbs: typeof import('../../src/orbs')['updateOrbs'];
  orbStats: typeof import('../../src/orbs')['orbStats'];
  clearOrbsForTest: typeof import('../../src/orbs')['clearOrbsForTest'];
  ORB_BASE_VALUES: readonly number[];
  ORB_COLLECT_RADIUS: number;
  ORB_LIFETIME: number;
  ORB_REST: number;
  ORB_MERGE_RADIUS: number;
  LAVA: number;
  xpDeathDrop: typeof import('../../src/experience')['xpDeathDrop'];
  setXpTotal: typeof import('../../src/experience')['setXpTotal'];
  getXpTotal: () => number;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const stubPlayer = (globalThis as { __orbStubPlayer?: { pos: { x: number; y: number; z: number } } }).__orbStubPlayer;
check(!!stubPlayer, 'player stub exposes a live position handle');

/* —— 1. splitOrbs：总和守恒 + 官方集合 + 贪心序 —— */
const TOTALS = [0, 1, 2, 3, 5, 16, 17, 36, 73, 100, 247, 1000, 1237, 2477, 12345, 32767];
for (const t of TOTALS) {
  const orbs = splitOrbs(t);
  check(orbs.reduce((a, b) => a + b, 0) === t, `splitOrbs(${t}) sum conserved (got ${orbs.join(',')})`);
  check(orbs.every(v => ORB_BASE_VALUES.includes(v)), `splitOrbs(${t}) values all in official base set`);
  for (let i = 1; i < orbs.length; i++) check(orbs[i - 1]! >= orbs[i]!, `splitOrbs(${t}) greedy order non-increasing`);
}
check(splitOrbs(-5).length === 0 && splitOrbs(0).length === 0, 'non-positive totals split to nothing');
check(splitOrbs(0.7).length === 0, 'fractional totals floor (0.7 -> 0 orbs)');

/* —— 2. 官方拆分形状（wiki Dropping orbs 原文示例）—— */
check(JSON.stringify(splitOrbs(1000)) === JSON.stringify([617, 307, 73, 3]),
  'wiki example: 1000 -> [617, 307, 73, 3] ("Higher values are chosen first")');
check(JSON.stringify(splitOrbs(247)) === JSON.stringify([149, 73, 17, 7, 1]),
  '247 -> [149, 73, 17, 7, 1] (greedy must take 149 first; the brief example array only sums to 245)');
check(JSON.stringify(splitOrbs(5)) === JSON.stringify([3, 1, 1]), '5 -> [3, 1, 1]');
check(JSON.stringify(splitOrbs(100)) === JSON.stringify([73, 17, 7, 3]), '100 -> [73, 17, 7, 3]');
check(splitOrbs(1).length === 1 && splitOrbs(1)[0] === 1, '1 -> [1]');

/* —— 3. orbRadiusOf / orbSizeOf：官方 11 档 —— */
const TIERS: Array<[number, number]> = [[1, 2], [3, 6], [7, 16], [17, 36], [37, 72], [73, 148], [149, 306], [307, 616], [617, 1236], [1237, 2476], [2477, 32767]];
let prevRadius = -1;
for (const [lo, hi] of TIERS) {
  check(orbRadiusOf(lo) === orbRadiusOf(hi), `orbRadiusOf tier equal across ${lo}..${hi}`);
  check(orbRadiusOf(lo) > prevRadius, `orbRadiusOf strictly increasing at tier boundary ${lo}`);
  prevRadius = orbRadiusOf(lo)!;
}
check(orbRadiusOf(0) === orbRadiusOf(1) && orbRadiusOf(-1) === orbRadiusOf(2), 'values < 3 use the smallest tier (official fn note)');
check(orbSizeOf(1) === 0 && orbSizeOf(3) === 1 && orbSizeOf(7) === 2 && orbSizeOf(17) === 3
  && orbSizeOf(37) === 4 && orbSizeOf(73) === 5 && orbSizeOf(149) === 6 && orbSizeOf(307) === 7
  && orbSizeOf(617) === 8 && orbSizeOf(1237) === 9 && orbSizeOf(2477) === 10, 'orbSizeOf maps the 11 official tiers 0..10');

/* —— 4. orbStep：磁性 / 重力 / 收集边界 / 弹性落地 —— */
{
  // 4a. 吸引半径内（官方 7.25 格，集成时已对齐）：速度获得指向玩家的分量，距离缩短
  const pos = { x: 2.5, y: 1, z: 0 }, vel = { x: 0, y: 0, z: 0 }, pl = { x: 0, y: 1, z: 0 };
  const d0 = Math.hypot(pos.x - pl.x, pos.y - pl.y, pos.z - pl.z);
  const collected = orbStep(pos, vel, pl, 0.05);
  const d1 = Math.hypot(pos.x - pl.x, pos.y - pl.y, pos.z - pl.z);
  check(!collected && vel.x < 0 && d1 < d0, 'within attract radius: velocity toward player, distance shrinks');
}
{
  // 4b. 超距：只有重力（水平速度保持 0）
  const pos = { x: 8, y: 2, z: 6 }, vel = { x: 0, y: 0, z: 0 }; // 距离 10.2 > 7.25 吸引半径
  orbStep(pos, vel, { x: 0, y: 0, z: 0 }, 0.1);
  check(Math.hypot(pos.x, pos.y, pos.z) > 7.25 && vel.x === 0 && vel.z === 0 && vel.y < 0, 'beyond attract radius: gravity only (official 7.25)');
}
{
  // 4c. 收集半径边界（官方从玩家脚底中心到球心测距）
  const pl = { x: 0, y: 0, z: 0 };
  check(orbStep({ x: ORB_COLLECT_RADIUS, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, pl, 0.05) === true,
    'collects at ORB_COLLECT_RADIUS boundary');
  check(orbStep({ x: ORB_COLLECT_RADIUS + 0.001, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, pl, 1e-6) === false,
    'just outside ORB_COLLECT_RADIUS not collected');
  check(orbStep({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, pl, 0.05) === true, 'coincident position collects');
}
{
  // 4d. 注入地面的弹性反弹 + 静止
  const pos = { x: 0, y: 0.5, z: 0 }, vel = { x: 0, y: -10, z: 0 }, pl = { x: 99, y: 99, z: 99 };
  const collected = orbStep(pos, vel, pl, 0.1, 0);
  check(!collected && pos.y === ORB_REST && vel.y > 0 && vel.y < 10,
    'bounces off injected ground with damped upward velocity at rest height');
  for (let i = 0; i < 60; i++) orbStep(pos, vel, pl, 0.05, 0);
  check(pos.y === ORB_REST && vel.y === 0, 'orb comes to rest on the ground');
}
{
  // 4e. 吸引收敛：从 2.4 格出发必被收集（磁性把球送进拾取半径）
  const pos = { x: 2.4, y: 0, z: 0 }, vel = { x: 0, y: 0, z: 0 }, pl = { x: 0, y: 0, z: 0 };
  let collected = false;
  for (let i = 0; i < 60 && !collected; i++) collected = orbStep(pos, vel, pl, 0.05);
  check(collected, 'attracted orb converges into the collect radius');
}

/* —— 5. 池生命周期（渲染依赖走 stub；experience 为真实代码）—— */
{
  setXpTotal(0);
  stubPlayer!.pos.x = 0; stubPlayer!.pos.y = 0; stubPlayer!.pos.z = 0;
  clearOrbsForTest();
  spawnOrbs(0.2, 0.5, 0, 100); // 拆分 [73, 17, 7, 3] = 4 颗
  const s1 = orbStats();
  check(s1.count === 4 && s1.totalValue === 100, 'spawnOrbs(100) pools 4 orbs worth 100 (split [73,17,7,3])');
  updateOrbs(0.05); // 玩家在收集半径内 → 全收
  const s2 = orbStats();
  check(s2.count === 0 && getXpTotal() === 100, 'collected orbs credit the real addXp (100 points)');
  check(s2.pool >= s1.count, 'released meshes return to the shared pool (no churn)');
}
{
  // 5b. 5 分钟到寿消亡（官方 "not collected within 5 minutes … despawns"）
  stubPlayer!.pos.x = 500; stubPlayer!.pos.y = 500; stubPlayer!.pos.z = 500; // 远离玩家
  clearOrbsForTest();
  spawnOrbs(5, 5, 5, 1);
  check(orbStats().count === 1, 'orb spawned for the despawn test');
  updateOrbs(ORB_LIFETIME + 0.1);
  check(orbStats().count === 0, 'orb despawns after its 5-minute lifetime');
}
{
  // 5c. 容量封顶：超出后接管最旧（稳态零新建），清场全量回池且缓存有界
  clearOrbsForTest();
  for (let i = 0; i < 250; i++) spawnOrbs(1 + i * 2, 1, 1, 1); // 拉开间距，避免同值合并干扰容量断言
  const s = orbStats();
  check(s.count === s.cap && s.cap >= 128, 'pool capped at ORB_CAP (>= 128) with oldest reuse');
  updateOrbs(0.05);
  check(orbStats().count === s.cap, 'steady state at cap: no mesh churn');
  clearOrbsForTest();
  const s2 = orbStats();
  check(s2.count === 0 && s2.pool > 0 && s2.pool <= 64, 'clearOrbsForTest returns all meshes to the bounded pool');
}
{
  // 5d. 同值合并（官方：只累加 Count，不产生更高价值的球）+ 多次拾取 + 岩浆销毁
  clearOrbsForTest(); setXpTotal(0);
  stubPlayer!.pos.x = 500; stubPlayer!.pos.y = 500; stubPlayer!.pos.z = 500;
  spawnOrbs(0, 1, 0, 3);
  spawnOrbs(0.1, 1, 0, 3);
  check(orbStats().count === 2 && orbStats().totalValue === 6, 'two same-value orbs spawned separately');
  updateOrbs(0.3); // 合并节拍（每 0.25s 一次；合并半径内）
  const m = orbStats();
  check(m.count === 1 && m.totalValue === 6, 'same-value orbs merge into one entity (value unchanged, count 2)');
  check(ORB_MERGE_RADIUS > 0 && ORB_MERGE_RADIUS < 1, 'merge radius is a sub-block distance');
  stubPlayer!.pos.x = 0; stubPlayer!.pos.y = 1; stubPlayer!.pos.z = 0;
  updateOrbs(0.01);
  check(orbStats().count === 1 && getXpTotal() === 3, 'merged orb pays out once and stays');
  updateOrbs(0.01);
  check(orbStats().count === 0 && getXpTotal() === 6, 'merged orb pays out the second time then depletes');
  // 岩浆销毁（官方 fire/lava/explosions/cacti；本项目只有岩浆方块）
  setXpTotal(0);
  (globalThis as { __orbStubBlock?: (x: number, y: number, z: number) => number }).__orbStubBlock =
    (_x, y) => (y === 5 ? LAVA : 0);
  spawnOrbs(3.5, 5.5, 3.5, 7);
  updateOrbs(0.01);
  check(orbStats().count === 0 && getXpTotal() === 0, 'lava destroys orbs without granting XP');
  (globalThis as { __orbStubBlock?: unknown }).__orbStubBlock = undefined;
}

/* —— 6. 死亡掉落纯数值：7×等级，上限 100（官方 Experience）—— */
check(M.mobXp('villager') === 0, 'villager kills give 0 XP (official; regression guard for orb scene leak)');
check(xpDeathDrop(7) === 49, 'death drop 7 x level 7 = 49');
check(xpDeathDrop(20) === 100, 'death drop capped at 100 points');
check(xpDeathDrop(0) === 0 && xpDeathDrop(-3) === 0, 'death drop 0 at level 0 / negative');
check(JSON.stringify(splitOrbs(xpDeathDrop(20))) === JSON.stringify([73, 17, 7, 3]),
  'death drop of a level-20 player splits into 4 orbs worth 100');

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
