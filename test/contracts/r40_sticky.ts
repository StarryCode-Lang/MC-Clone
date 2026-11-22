/* 契约测试：R40 粘液块 / 蜂蜜块 —— node 直跑：node test/contracts/r40_sticky.ts
 *
 * 依据 2026-11-14 实抓：
 *   https://r.jina.ai/https://minecraft.wiki/w/Slime_Block
 *   https://r.jina.ai/https://minecraft.wiki/w/Honey_Block
 *   https://r.jina.ai/https://minecraft.wiki/w/Piston
 *
 * 覆盖：
 *   1. 号段：840/841 不与任何已注册物品撞号；EXT_SOLID 收录；BLOCKS 条目 + tiles 在 352 槽内
 *   2. 纯规则 stickyGroupPlan：单链回退、2×2×2 整组、slime↔honey 不粘连、带釉陶瓦忽略、
 *      不可移动方块忽略、可移动被挡 → blocked、12 格上限、越界、链中间粘性块、液体不阻挡
 *   3. 落地/移动纯规则：slime 免伤+反弹(潜行 0)、honey ×0.2、行走/跳跃系数、侧面限速
 *   4. 全局钩子 __mcStickyRules 已注册且字段齐全
 *   配方断言见 crafting_grid.ts（那里已打包 RECIPES，避免把 DOM 链拉进本契约）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r40_sticky_entry.ts');
writeFileSync(entryPath, `
export * from '../../src/sticky_rules';
export {
  SLIME_BLOCK, HONEY_BLOCK, isSlimeBlock, isHoneyBlock, isStickyStructureBlock,
  IT_SLIME_BALL, IT_HONEY_BOTTLE, BLOCKS, ITEMS,
} from '../../src/blocks';
export {
  GLAZED_TERRACOTTA_BASE, GLAZED_TERRACOTTA_END, isGlazedTerracotta, EXT_SOLID,
} from '../../src/blocktables';
export { GLAZED_BASE } from '../../src/wonder_r39_fam_terracotta';
export { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { r40: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r40_sticky.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  SLIME_BLOCK, HONEY_BLOCK, isSlimeBlock, isHoneyBlock, isStickyStructureBlock,
  GLAZED_TERRACOTTA_BASE, GLAZED_TERRACOTTA_END, isGlazedTerracotta, EXT_SOLID,
  IT_SLIME_BALL, IT_HONEY_BOTTLE, BLOCKS, ITEMS, GLAZED_BASE,
  ATLAS_COLS, ATLAS_ROWS,
  stickyGroupPlan, stickyAdheres, stickyIgnored, stickyFallFactor, stickyWalkFactor,
  stickyJumpFactor, slimeBounceVelocity, SLIME_BOUNCE_RATIO, SLIME_BOUNCE_CAP,
  HONEY_FALL_FACTOR, SLIME_WALK_FACTOR, HONEY_WALK_FACTOR, HONEY_JUMP_FACTOR,
  HONEY_SLIDE_MAX_FALL, STICKY_PUSH_LIMIT, STICKY_RULES_HOOK_KEY,
} = M;

/* ===== 1. 号段与注册 ===== */
check(SLIME_BLOCK === 840 && HONEY_BLOCK === 841, 'ext 号段 840/841');
check(isSlimeBlock(SLIME_BLOCK) && !isSlimeBlock(HONEY_BLOCK), 'isSlimeBlock');
check(isHoneyBlock(HONEY_BLOCK) && !isHoneyBlock(SLIME_BLOCK), 'isHoneyBlock');
check(isStickyStructureBlock(SLIME_BLOCK) && isStickyStructureBlock(HONEY_BLOCK), 'isStickyStructureBlock');
check(!isStickyStructureBlock(0), '空气不是粘性结构块');
check(ITEMS[SLIME_BLOCK] === undefined && ITEMS[HONEY_BLOCK] === undefined,
  '840/841 未与物品撞号（nameOf 优先取 ITEMS）');
check(BLOCKS[SLIME_BLOCK]?.name === '粘液块' && BLOCKS[HONEY_BLOCK]?.name === '蜂蜜块',
  'BLOCKS 条目已注册（缺了会让合成界面/创造库取 tiles 崩页）');
check(BLOCKS[SLIME_BLOCK].tiles.length === 6 && BLOCKS[HONEY_BLOCK].tiles.length === 6, '六面 tiles');
const tileMax = Math.max(...BLOCKS[SLIME_BLOCK].tiles, ...BLOCKS[HONEY_BLOCK].tiles);
check(tileMax === 321 && ATLAS_COLS * ATLAS_ROWS === 720 && ATLAS_ROWS === 90,
  `图集槽 320/321 在 8×44=352 槽内（tileMax=${tileMax}）`);
check(EXT_SOLID.has(SLIME_BLOCK) && EXT_SOLID.has(HONEY_BLOCK), 'EXT_SOLID 收录（isSolid 旁查）');
check(GLAZED_TERRACOTTA_BASE === GLAZED_BASE && GLAZED_TERRACOTTA_END === 732,
  '带釉陶瓦号段与 R39 族模块同源（717-732）');
check(isGlazedTerracotta(717) && isGlazedTerracotta(732) && !isGlazedTerracotta(716), 'isGlazedTerracotta');
check(Number.isInteger(IT_SLIME_BALL) && Number.isInteger(IT_HONEY_BOTTLE), '粘液球/蜂蜜瓶物品已存在（配方材料）');

/* ===== 2. 粘性组规划 ===== */
const AIR = 0, STONE = 3, OBSIDIAN = 35, WATER = 6;
const replaceable = (t: number) => t === AIR || t === WATER || t === 7; // 空气/水/熔岩
const immovable = (t: number) => t === OBSIDIAN || t === 8;             // 黑曜石/基岩
const world = () => {
  const cells = new Map<string, number>();
  const k = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  return {
    set(x: number, y: number, z: number, t: number) { cells.set(k(x, y, z), t); },
    get: (x: number, y: number, z: number) => cells.get(k(x, y, z)) ?? AIR,
    clear() { cells.clear(); },
  };
};
const W = world();
const plan = (dir = 0, maxY = 128) => stickyGroupPlan(W.get, replaceable, immovable, 0, 10, 0, dir, maxY);

// 2.1 无粘性块 → 回退单链
W.clear(); W.set(1, 10, 0, STONE);
let p = plan();
check(p.ok && !p.grouped && p.moves.length === 0, '单链无粘性块 → grouped=false（原 pistonPlan 语义）');

// 2.2 单个粘液块 + 一个相邻石头 → 2 格一起移动
W.clear(); W.set(1, 10, 0, SLIME_BLOCK); W.set(1, 11, 0, STONE); // +y 相邻
p = plan();
check(p.ok && p.grouped && p.moves.length === 2, `粘液块带动相邻石头（got ${p.moves.length} 格）`);
check(p.moves.every((m: any) => m.to[0] === m.from[0] + 1 && m.to[1] === m.from[1] && m.to[2] === m.from[2]),
  '所有格沿 +x 方向移动 1 格');
check(p.stickyCount === 1, 'stickyCount=1');

// 2.3 2×2×2 粘液块立方体 → 8 格整体
W.clear();
for (let x = 1; x <= 2; x++) for (let y = 10; y <= 11; y++) for (let z = 0; z <= 1; z++) W.set(x, y, z, SLIME_BLOCK);
p = plan();
check(p.ok && p.moves.length === 8 && p.stickyCount === 8,
  `2×2×2 粘液块组由单活塞整体推动（got ${p.moves.length} 格）`);
check(p.moves.every((m: any) => m.to[0] === m.from[0] + 1), '整组沿 +x 平移');
const projs = p.moves.map((m: any) => m.from[0]);
check(projs.every((v: number, i: number) => i === 0 || projs[i - 1] >= v), 'moves 按远端→近端排序');

// 2.4 slime ↔ honey 永不粘连（相邻两种各一块 → 只带前者自己）
W.clear(); W.set(1, 10, 0, SLIME_BLOCK); W.set(1, 11, 0, HONEY_BLOCK);
p = plan();
check(p.ok && p.moves.length === 1 && p.moves[0].t === SLIME_BLOCK,
  `slime 相邻 honey → honey 不被带动（got ${p.moves.length} 格）`);
W.clear(); W.set(1, 10, 0, HONEY_BLOCK); W.set(1, 11, 0, SLIME_BLOCK);
p = plan();
check(p.ok && p.moves.length === 1 && p.moves[0].t === HONEY_BLOCK, 'honey 相邻 slime → 对称不粘连');
check(!stickyAdheres(SLIME_BLOCK, HONEY_BLOCK) && !stickyAdheres(HONEY_BLOCK, SLIME_BLOCK), 'stickyAdheres 互斥');
check(stickyAdheres(SLIME_BLOCK, SLIME_BLOCK) && stickyAdheres(HONEY_BLOCK, HONEY_BLOCK), '同类互粘');
check(stickyAdheres(SLIME_BLOCK, STONE), '普通方块可被带动');

// 2.5 带釉陶瓦被忽略
W.clear(); W.set(1, 10, 0, SLIME_BLOCK); W.set(1, 11, 0, 717);
p = plan();
check(p.ok && p.moves.length === 1 && stickyIgnored(717), '带釉陶瓦被忽略');

// 2.6 不可移动方块被忽略（不带动、不阻挡）
W.clear(); W.set(1, 10, 0, SLIME_BLOCK); W.set(1, 11, 0, OBSIDIAN);
p = plan();
check(p.ok && p.moves.length === 1, '相邻黑曜石被忽略（官方：不可移动方块被忽略）');

// 2.7 可移动方块被不可移动方块阻挡 → 整体拒绝
W.clear(); W.set(1, 10, 0, SLIME_BLOCK); W.set(2, 10, 0, STONE); W.set(3, 10, 0, OBSIDIAN);
p = plan();
check(!p.ok && p.reason === 'blocked', `STONE 被黑曜石挡住 → 整体拒绝（got ${p.reason}）`);

// 2.8 12 格上限（13 格粘液块组）
W.clear();
for (let i = 1; i <= STICKY_PUSH_LIMIT + 1; i++) W.set(1, 9 + i, 0, SLIME_BLOCK);
p = plan();
check(!p.ok && p.reason === 'limit', `超 12 格 → limit（got ${p.reason}）`);
check(STICKY_PUSH_LIMIT === 12, '官方 12 格上限');

// 2.9 越界：活塞链在 y=10，粘性块的 +y 邻在 y=11 超出 maxY=11
W.clear(); W.set(1, 10, 0, SLIME_BLOCK);
p = plan(0, 11);
check(!p.ok && p.reason === 'bounds', `越过 maxY → bounds（got ${p.reason}）`);

// 2.10 链中间的粘性块也触发
W.clear(); W.set(1, 10, 0, STONE); W.set(2, 10, 0, SLIME_BLOCK); W.set(2, 11, 0, STONE);
p = plan();
check(p.ok && p.grouped && p.moves.length === 3, `链中间粘性块触发组规划（got ${p.moves.length} 格）`);

// 2.11 液体不阻挡
W.clear(); W.set(1, 10, 0, SLIME_BLOCK); W.set(2, 10, 0, WATER);
p = plan();
check(p.ok && p.moves.length === 1, '目标格为水 → 可推入（液体不移动也不阻挡）');

/* ===== 3. 落地 / 移动纯规则 ===== */
check(stickyFallFactor(SLIME_BLOCK) === 0, '粘液块：完全免摔伤');
check(stickyFallFactor(HONEY_BLOCK) === HONEY_FALL_FACTOR && HONEY_FALL_FACTOR === 0.2, '蜂蜜块：摔伤 -80%');
check(stickyFallFactor(STONE) === 1, '普通方块：无减免');
check(stickyWalkFactor(SLIME_BLOCK) === SLIME_WALK_FACTOR && SLIME_WALK_FACTOR === 0.315, '粘液块顶部 -68.5%');
check(stickyWalkFactor(HONEY_BLOCK) === HONEY_WALK_FACTOR && HONEY_WALK_FACTOR === 0.4, '蜂蜜块顶部 -60%');
check(stickyJumpFactor(HONEY_BLOCK) === HONEY_JUMP_FACTOR && HONEY_JUMP_FACTOR === 0.387, '蜂蜜块跳跃 √h 折算');
check(stickyJumpFactor(SLIME_BLOCK) === 1, '粘液块不抑制跳跃（官方靠反弹）');
check(slimeBounceVelocity(0, false) === 0, '零速不反弹');
check(slimeBounceVelocity(20, false) === 14 && SLIME_BOUNCE_RATIO === 0.7, '反弹 = 入射 ×0.7');
check(slimeBounceVelocity(20, true) === 0, '潜行不反弹（仍免伤由 stickyFallFactor 保证）');
check(slimeBounceVelocity(1000, false) === SLIME_BOUNCE_CAP && SLIME_BOUNCE_CAP === 34, '反弹封顶');
check(HONEY_SLIDE_MAX_FALL === 2, '蜂蜜块侧面下滑限速 2 格/秒');

/* ===== 4. 全局钩子 ===== */
const hook = (globalThis as Record<string, any>)[STICKY_RULES_HOOK_KEY];
check(!!hook && hook.SLIME_BLOCK === 840 && hook.HONEY_BLOCK === 841, '__mcStickyRules 已注册且号段正确');
for (const k of ['stickyFallFactor', 'stickyWalkFactor', 'stickyJumpFactor', 'slimeBounceVelocity']) {
  check(typeof hook[k] === 'function', `钩子字段 ${k}`);
}
check(hook.stickyFallFactor(SLIME_BLOCK) === 0 && hook.slimeBounceVelocity(10, false) === 7, '钩子函数可用');

console.log(JSON.stringify({ checks, status: 'PASS' }));
