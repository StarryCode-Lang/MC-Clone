/* 契约测试：R41 活塞移动动画 + 实体推挤 —— node 直跑：node test/contracts/r41_piston_anim.ts
 *
 * 依据 2026-11-15 实抓 https://r.jina.ai/https://minecraft.wiki/w/Piston（移动方块实体 2gt）：
 *   官方活塞伸出/收回时头与被移方块作为移动方块实体在 2 游戏刻（0.1s）内匀速滑动；
 *   /w/Slime_Block 推动弹射前方实体 20 格/秒；粘液/蜂蜜块顶部实体随块移动。
 *
 * 覆盖：
 *   1. piston_anim 纯规则：时长 0.1s、进度 0→1 截断、匀速插值、空 cells 返回 null、
 *      animCellKeys 覆盖源/目标格、headAnimCell 伸出/收回方向
 *   2. pistonEntityEffect：slime 推入实体格 → 弹射 20 格/秒（优先于随块）、
 *      顶部随块（slime/honey 皆可）、非粘液不弹射、收回拉回的 carry
 * 渲染层（redstone_ext 临时网格插值）依赖 three/world，走浏览器 autotest 覆盖。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r41_piston_anim_entry.ts');
writeFileSync(entryPath, `
export * from '../../src/piston_anim';
export { pistonEntityEffect, SLIME_LAUNCH_SPEED, STICKY_PUSH_LIMIT } from '../../src/sticky_rules';
export { SLIME_BLOCK, HONEY_BLOCK } from '../../src/blocks';
export { PISTON_DIRS } from '../../src/blocktables';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { r41: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r41_piston_anim.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  PISTON_ANIM_SECONDS, beginAnim, animProgress, animDone, animCellPosition, animCellKeys, headAnimCell,
  pistonEntityEffect, SLIME_LAUNCH_SPEED, SLIME_BLOCK, HONEY_BLOCK, STICKY_PUSH_LIMIT, PISTON_DIRS,
} = M;

/* ===== 1. piston_anim 纯规则 ===== */
check(PISTON_ANIM_SECONDS === 0.1, '官方 2 游戏刻 = 0.1s');
check(STICKY_PUSH_LIMIT === 12 && PISTON_DIRS.length === 6, '粘性规则常量未被本模块破坏');

const cells = [
  { from: [1, 10, 0] as const, to: [2, 10, 0] as const, t: 3 },
  { from: [1, 11, 0] as const, to: [1, 12, 0] as const, t: 840 },
];
check(beginAnim([], 5) === null, '空 cells → null（无可动画内容）');
const job = beginAnim(cells, 10)!;
check(!!job && job.dur === PISTON_ANIM_SECONDS, '默认时长 0.1s');
check(animProgress(job, 9.5) === 0, '开始前进度 0');
const near = (v: number, e: number) => Math.abs(v - e) < 1e-9;
check(near(animProgress(job, 10.05), 0.5), '中途线性匀速（0.05s/0.1s ≈ 0.5）');
check(animProgress(job, 10.1) === 1 && animProgress(job, 11) === 1, '结束后进度恒为 1（截断）');
check(animDone(job, 10.0999) === false && animDone(job, 10.1) === true, 'animDone 边界');
const pos0 = animCellPosition(job, 10.05, 0);
check(near(pos0[0], 1.5) && pos0[1] === 10 && pos0[2] === 0, '第 0 格 0.5 时刻插值到 1.5');
const pos1 = animCellPosition(job, 10.05, 1);
check(near(pos1[1], 11.5), '第 1 格独立插值（slime 沿 +y）');
check(job.cells[1].t === 840, 'cells 保留方块 ID（渲染层取几何）');
check(beginAnim(cells, 10, 0).dur > 0, 'dur=0 被钳到最小正时长（避免除零）');

const keys = animCellKeys(job);
check(keys.length === 4 && keys.includes('1,10,0') && keys.includes('1,12,0'),
  'animCellKeys 覆盖全部源格与目标格');

const headExt = headAnimCell([0, 10, 0], 0, 900, false); // dir 0 = +x
check(headExt.from[0] === 0 && headExt.to[0] === 1 && headExt.t === 900, '伸出：头从体格滑向头格');
const headRet = headAnimCell([0, 10, 0], 0, 900, true);
check(headRet.from[0] === 1 && headRet.to[0] === 0, '收回：头从头格滑回体格');
const headUp = headAnimCell([0, 10, 0], 2, 900, false); // dir 2 = +y
check(headUp.to[1] === 11, '朝向沿 PISTON_DIRS（+y）');

/* ===== 2. pistonEntityEffect ===== */
check(SLIME_LAUNCH_SPEED === 20, '官方弹射初速 20 格/秒');
const eq = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// 2.1 slime 被推入玩家身体格 → 弹射（dir 0 = +x，速度 +20）
const mvSlime = { from: [1, 10, 0] as const, to: [2, 10, 0] as const, t: SLIME_BLOCK };
let eff = pistonEntityEffect([mvSlime], 0, [[2, 10, 0], [2, 11, 0]], [1, 9, 0]);
check(eff.launch && !eff.carry && eff.dx === 20 && eff.dy === 0 && eff.dz === 0, 'slime 推入身体格 → +x 弹射 20');
eff = pistonEntityEffect([mvSlime], 2, [[2, 10, 0], [2, 11, 0]], null);
check(eff.launch && eff.dy === 20 && eff.dx === 0, '向上推入 → +y 弹射 20');
check(eq(PISTON_DIRS[0], [1, 0, 0]) && eq(PISTON_DIRS[2], [0, 1, 0]), 'PISTON_DIRS 语义（0=+x, 2=+y）');

// 2.2 非粘液块推入身体格 → 不弹射（普通方块推挤实体为边界，官方亦无 20 格/秒弹射）
eff = pistonEntityEffect([{ from: [1, 10, 0] as const, to: [2, 10, 0] as const, t: 3 }], 0, [[2, 10, 0]], null);
check(!eff.launch && !eff.carry, '普通方块推入 → 无效果');

// 2.3 站在被移块顶部 → 随块移动（slime / honey 都 carry）
eff = pistonEntityEffect([mvSlime], 0, [[5, 5, 5]], [1, 10, 0]);
check(eff.carry && eff.dx === 1 && eff.dy === 0 && eff.dz === 0, 'slime 顶部 → 随块 +1 格');
eff = pistonEntityEffect([{ from: [1, 10, 0] as const, to: [1, 11, 0] as const, t: HONEY_BLOCK }], 2, [[5, 5, 5]], [1, 10, 0]);
check(eff.carry && eff.dy === 1, 'honey 顶部 → 随块上升 1 格');

// 2.4 弹射优先于随块（slime 既推入身体格又站在上面 → 只弹射）
eff = pistonEntityEffect([mvSlime], 0, [[2, 10, 0]], [1, 10, 0]);
check(eff.launch && !eff.carry, '弹射优先于随块');

// 2.5 收回拉回：carry 不弹射（拉回块顶上的实体随块移回）
eff = pistonEntityEffect([{ from: [2, 10, 0] as const, to: [1, 10, 0] as const, t: SLIME_BLOCK }], 0, [[5, 5, 5]], [2, 10, 0]);
check(eff.carry && eff.dx === -1 && !eff.launch, '收回拉回：顶部实体随块 -1 格（拉语义不弹射）');

// 2.6 身体格匹配 slime 的目标格优先于另一格 carry 来源
eff = pistonEntityEffect([mvSlime], 0, [[2, 10, 0]], [1, 10, 0]);
check(eff.launch, '身体格命中 slime 目标 → 弹射（即使同时站在其上）');

console.log(JSON.stringify({ checks, status: 'PASS' }));
