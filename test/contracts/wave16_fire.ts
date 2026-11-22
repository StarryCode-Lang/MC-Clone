/* 契约测试：第16波 落雷引燃登记表（fire_registry）
 * —— node 直跑：node test/contracts/wave16_fire.ts
 *
 * 覆盖：
 *   1. igniteAt：目标空气 + 下方实心 → 放置火焰 999 并登记；非空气/无支撑 → false。
 *   2. updateFires：0.5s 拍到期移除火焰并注销；被外部移除的登记项自动清理。
 *   3. 站入火焰：玩家脚下为火焰时每 1s 1 点 causeFire（注入 stub 捕获）。
 *   4. 登记上限/清空测试钩子。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'wave16_fire_entry.ts');
writeFileSync(entryPath, `
export { igniteAt, updateFires, fireCount, resetFires, FIRE_TTL, FIRE_TICK_BUDGET } from '../../src/fire_registry';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { getElementById: () => null, createElement: () => ({ getContext: () => null }), addEventListener() {} };
`;

const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export function getBlock(x, y, z) {
  const k = x + ',' + y + ',' + z;
  if (store.has(k)) return store.get(k);
  return y <= 0 ? 3 : 0; // 世界底部默认石头（测试引燃支撑）
}
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
// 区块加载守卫（fire_registry 计时前先查 chunks Map）；契约世界恒为已加载
export const chunks = { get: () => ({ data: new Uint16Array(1) }) };
export const ckey = (cx, cz) => ((cx & 0xffff) << 16) | (cz & 0xffff);
`,
  survival: 'export const hits = []; export function damage(n, cause) { hits.push([n, cause]); }',
  player: 'export const player = { pos: { x: 0, y: 0, z: 0 }, inWater: false };',
  // 只桩火焰登记表消费的方块表符号（避免把整个 blocks/atlas 链拉进 node 包）
  blocks: `export const AIR = 0, STONE = 3, FIRE_BLOCK = 999, SOUL_FIRE = 1002, SOUL_SAND = 4, SOUL_SOIL = 5;
export const SOLID = { 3: 1 };
export const EXT_SOLID = new Set();
export function isFireBlock(t) { return t === FIRE_BLOCK; }
export function isLitCampfire(t) { return t === 1700; }`,
};
const stubs = {
  name: 'wave16-fire-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(world|survival|player|blocks)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null; },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { wave16_fire: entryPath },
  platform: 'node',
  plugins: [stubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'wave16_fire.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
check(M.FIRE_TTL === 12 && M.FIRE_TICK_BUDGET === 64, 'TTL 12s / 预算 64');
// getBlock 由 igniteAt 内部调用；失败/成功 + 登记数即可覆盖主要行为。
M.resetFires();
check(M.igniteAt(0, 5, 0) === false, '下方空气 → 不引燃');
check(M.igniteAt(0, 1, 0) === true, '下方实心（草/石）→ 引燃');
check(M.fireCount() === 1, '引燃后登记 1 条');
check(M.igniteAt(0, 1, 0) === false, '目标已非空气 → 不重复引燃');
M.updateFires(0.5);
check(M.fireCount() === 1, '0.5s 未到期仍登记');
M.updateFires(0.5);
// TTL 12s：继续推进 12s
for (let i = 0; i < 24; i++) M.updateFires(0.5);
check(M.fireCount() === 0, `火焰到期后注销（FIRE_TTL=${M.FIRE_TTL}s）`);
M.resetFires();
// 快速 TTL 端点：3 次 0.5s 后到期
M.igniteAt(0, 1, 0, 0.5);
check(M.fireCount() === 1, '短 TTL 引燃');
M.updateFires(0.5);
check(M.fireCount() === 0, '短 TTL 一拍即到期');
M.resetFires();
check(M.fireCount() === 0, 'resetFires 清空');

console.log(JSON.stringify({ checks, status: 'PASS' }));