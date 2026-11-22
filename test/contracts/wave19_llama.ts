/* 契约：R92 羊驼储物 + 存档扩展 —— node test/contracts/wave19_llama.ts
 * Bundle A：llama_inventory 真实 + chest 桩（DOM 隔离），测装箱/格数/UI/右键优先级。
 * Bundle B：savedata 真实（零依赖），测 16/18/19/21 行校验与旧档兼容。
 * Bundle C：mob_save 真实 + entities/player/mob_models/mobrules/village_rules 桩，测物品往返。 */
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
async function bundle(name: string, entry: string, stubs: Record<string, string>, re: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entry);
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath }, platform: 'node',
    plugins: [{
      name: name + '-stubs',
      resolveId(source: string, importer: string | undefined) {
        if (!importer) return null;
        const imp = importer.replace(/\\/g, '/');
        if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
        const m = re.exec(source.replace(/^\.\//, ''));
        return m ? 'stub:' + m[1] : null;
      },
      load(id: string) { return id.startsWith('stub:') ? stubs[id.slice(5)] : null; },
    } as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const file = path.join(tmpDir, name + '.mjs');
  writeFileSync(file, gen.output[0].code);
  const M = await import(pathToFileURL(file).href) as Record<string, any>;
  try { rmSync(file, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}
let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ==================== A. 羊驼储物数据层 ==================== */
const A = await bundle('w19_llama', `
import { llamaSlotCount, llamaStorage, equipLlamaChest, openLlamaInventory, tryUseLlama, LLAMA_INVENTORY_TITLE, LLAMA_MAX_SLOTS } from '../../src/llama_inventory';
import { CHEST } from '../../src/blocks';
import { chestCalls } from './chest';
export const L = { llamaSlotCount, llamaStorage, equipLlamaChest, openLlamaInventory, tryUseLlama, LLAMA_INVENTORY_TITLE, LLAMA_MAX_SLOTS };
export { CHEST, chestCalls };
`, {
  chest: `export const chestCalls = [];
export function openChest(x, y, z, blockId, storage, title) {
  chestCalls.push({ x, y, z, blockId, storage, title });
  return true;
}`,
}, /^(?:\.\.\/\.\.\/)?\.?\/?(chest)$/);
{
  const L = A.L, CHEST = A.CHEST, calls = A.chestCalls;
  const mob = (strength: number, extra: any = {}) => ({ type: 'llama', strength, baby: false, dying: undefined, pos: { x: 5.5, y: 64, z: 7.5 }, ...extra });
  check(L.llamaSlotCount(mob(1)) === 3 && L.llamaSlotCount(mob(5)) === 15 && L.llamaSlotCount(mob(3)) === 9,
    '强度 1/3/5 → 3/9/15 格（官方 strength×3）');
  check(L.LLAMA_MAX_SLOTS === 27 && L.LLAMA_INVENTORY_TITLE === '羊驼', '容器上界 27 / 标题「羊驼」');

  const m = mob(5);
  check(L.llamaStorage(m) === null, '未装箱返回 null');
  check(L.equipLlamaChest(m) === true, '手持箱子装箱成功');
  check(L.equipLlamaChest(m) === false, '重复装箱拒绝（不重置既有内容）');
  const st = L.llamaStorage(m);
  check(Array.isArray(st) && st.length === 15, '装箱后 15 格');
  st[0] = { type: 999, count: 3 }; st[2] = { type: 1000, count: 1 };
  check(L.llamaStorage(m)![0].count === 3, 'storage 惰性补齐不丢既有物品');

  check(L.tryUseLlama(mob(2), { type: CHEST, count: 1 }, false) === true, '右键手持箱子 → 事件被消耗');
  check(L.tryUseLlama(m, { type: 44, count: 1 }, false) === false, '手持地毯 → 交回骑乘分支');
  check(L.tryUseLlama(m, null, false) === true, '已装箱空手 → 打开界面');
  check(L.tryUseLlama(m, { type: 1, count: 1 }, true) === true, '潜行 + 任意手持物 → 打开界面');
  check(calls.length === 2 && calls[0].title === '羊驼' && calls[0].blockId === 0 && calls[0].storage === st,
    'UI 复用 chest 面板：外部 storage + 标题 + 非方块容器');
  check(L.tryUseLlama(mob(1, { baby: true }), { type: CHEST, count: 1 }, false) === false, '幼年羊驼不可装箱');
  check(L.tryUseLlama(mob(1, { dying: 0 }), { type: CHEST, count: 1 }, false) === false, '濒死羊驼不可交互');
  check(L.equipLlamaChest({ ...mob(2), type: 'horse' }) === false, '非羊驼不可装箱');
}

/* ==================== B. 存档校验：新行长 ==================== */
const B = await bundle('w19_savedata', `
export { validateSaveData } from '../../src/savedata';
export { serializeSlots, deserializeSlots } from '../../src/savedata';
`, {}, /^(?:\.\.\/\.\.\/)?\.?\/?(never)$/);
{
  const V = B.validateSaveData as (d: unknown) => boolean;
  const base = (n: number, tail?: unknown): number[] => {
    const row: any[] = ['llama', 1, 64, 1, 0, 20, 0, 0, 0, 30, 700, 0, 11, 0, 0];
    while (row.length < n - (tail === undefined ? 0 : 1)) row.push(0);
    if (tail !== undefined) row.push(tail);
    return row;
  };
  const mkSave = (entities: unknown[]) => ({ ver: 4, seed: 1337,
    player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 300 },
    inv: [], entities });
  check(V(mkSave([base(16, JSON.stringify(B.serializeSlots([{ type: 999, count: 3 }, null, null])))])), '长度 16（15 列扩展行 + 羊驼储物 JSON）被接受');
  const named21 = base(21, JSON.stringify(B.serializeSlots([{ type: 1, count: 1 }]))) as any[];
  named21[named21.length - 2] = 'Rex'; // 名字（剥离储物尾后成为命名行最后一项）
  named21[named21.length - 3] = 0;     // color 槽
  check(V(mkSave([named21])), '长度 21（命名+拴绳桩+储物）被接受');
  check(V(mkSave([['zombie', 1, 64, 1, 0, 20]])), '旧档长度 6 仍被接受');
  check(!V(mkSave([base(16, 'not-json')])), '行尾非 JSON 被拒绝');
  check(!V(mkSave([base(16, JSON.stringify([]))])), '空储物数组被拒绝');
  check(!V(mkSave([base(16, JSON.stringify(new Array(28).fill(0)))])), '超过 27 格被拒绝');
  const s = B.serializeSlots([{ type: 999, count: 3 }, null]);
  const d = B.deserializeSlots(s, 2);
  check(d[0]?.type === 999 && d[0]?.count === 3 && d[1] === null, 'serializeSlots / deserializeSlots 往返');
}

/* ==================== C. mob_save 往返 ==================== */
const C = await bundle('w19_mobsave', `
import { serializeMobs, restoreMobs } from '../../src/mob_save';
import { mobs, setMobs } from './entities';
export { serializeMobs, restoreMobs, setMobs };
export { mobs };
`, {
  player: `export const player = { pos: { x: 0, y: 64, z: 0 } };`,
  entities: `export const mobs = [];
export function setMobs(arr) { mobs.length = 0; mobs.push(...arr); }
export const leashKnots = new Map();
export function knotKeyOf(x, y, z) { return x + ',' + y + ',' + z; }
export function spawnMobAt(x, z, type) {
  const m = { type, pos: { x: x + 0.5, y: 64, z: z + 0.5, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
    group: { scale: { setScalar() {} }, position: { copy() {}, set() {} }, visible: true }, name: undefined, health: 20 };
  mobs.push(m); return m;
}
export function disposeMob() {}`,
  mob_models: `export function applyCollarColor() {}
export function applyShearedLook() {}
export function applyHelmet() {}
export function applyWolfVariant() {}
export function applyHorseArmor() {}
export function applyLlamaCarpet() {}
export function applyW9Variant() {}
export function applyWolfArmor() {}`,
  mobrules: `export const BABY_GROW_SECONDS = 1200, BABY_SCALE = 0.5;
export function sheepColorIndex(v) { return v; }
export function llamaChestSlots(s) { return s * 3; }`,
  village_rules: `export const PROFESSIONS = ['armorer', 'butcher', 'cartographer', 'cleric', 'farmer', 'fisherman', 'fletcher', 'leatherworker', 'librarian', 'mason', 'shepherd', 'toolsmith', 'weaponsmith'];`,
  blocks: `export function woolColorIndexOfBlock(v) { return v % 16; }
export function woolBlockOfColorIndex(v) { return 100 + v; }
export const IT_WOLF_ARMOR = 1846;`,
}, /^(?:\.\.\/\.\.\/)?\.?\/?(player|entities|mob_models|mobrules|village_rules|blocks)$/);
{
  const { serializeMobs, restoreMobs, setMobs, mobs } = C;
  const llama: any = { type: 'llama', strength: 4, baby: false, yaw: 0, pos: { x: 5.5, y: 64, z: 7.5 }, health: 20,
    group: { scale: { setScalar() {} }, position: { copy() {} } }, llamaInv: [{ type: 999, count: 3 }, null, { type: 1000, count: 7 }] };
  setMobs([llama]);
  const snap = serializeMobs();
  check(Array.isArray(snap) && snap.length === 1, 'serializeMobs 产出 1 行');
  check(typeof snap[0][snap[0].length - 1] === 'string', '行尾为羊驼储物 JSON 字符串');
  check(snap[0].length === 16, `行长度 16（got ${snap[0].length}）`);
  setMobs([]);
  const plain = restoreMobs([['llama', 5.5, 64, 7.5, 0, 20, 0, 0, 0, 0, 0, 0, 0, 6, 0]] as any);
  check(plain === 1, `对照：纯 15 列扩展行可恢复（got ${plain}）`);
  setMobs([]);
  const n = restoreMobs(snap as any);
  check(n === 1 && mobs.length === 1, 'restoreMobs 恢复 1 只羊驼');
  const r = mobs[0];
  check(Array.isArray(r.llamaInv) && r.llamaInv.length === 3, '储物数组恢复');
  check(r.llamaInv[0]?.type === 999 && r.llamaInv[0]?.count === 3 && r.llamaInv[2]?.count === 7, '物品 id/count 逐一相等');
  check(r.strength === 4, '强度随扩展行一并恢复');
  // 旧档（无储物行）不报错
  setMobs([]);
  const legacy = [['llama', 5.5, 64, 7.5, 0, 20]];
  check(restoreMobs(legacy as any) === 1 && mobs[0].llamaInv === undefined, '旧档读取无储物字段且零异常');
}

const saveSrc = readFileSync(path.join(root, 'src', 'mob_save.ts'), 'utf8');
check(/withLlamaInv|stripLlamaInv/.test(saveSrc), 'mob_save 含羊驼储物序列化/恢复通道');
console.log(JSON.stringify({ checks, status: 'PASS' }));
