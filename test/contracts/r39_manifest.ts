/* R39 总验收契约：180 条目 manifest —— node 直跑：node test/contracts/r39_manifest.ts
 *
 * 断言：各族模块的条目总和 ≥180（方块 ext 700-831 / 物品 648-659+822 / 附魔 34-36 / 成就 19 条 / 生物 14 type），
 * 且抽样条目在 blocks.ts 注册（挂接后）。各族分契约见 r39a-r39f。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r39_manifest_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { ENCHANTS } from '../../src/enchants';
import { ACHIEVEMENTS } from '../../src/achievements';
import { TERRACOTTA_FAMILY_BLOCKS, TERRACOTTA_TILE_JOBS } from '../../src/wonder_r39_fam_terracotta';
import { GLASS_CARPET_FAMILY_BLOCKS } from '../../src/wonder_r39_fam_glass_carpet';
import { STONE_FAMILY_BLOCKS } from '../../src/wonder_r39_fam_stone';
import { WORLD_FAMILY_BLOCKS } from '../../src/wonder_r39_fam_world';
import { DYE_FAMILY_ITEMS, MISC_FAMILY_ITEMS } from '../../src/wonder_r39_fam_items';
import { CREATURES, ENCH_R39_DEFS, ACHV19 } from '../../src/wonder_r39_fam_creatures';
import { QUARTZ_FAMILY_BLOCKS } from '../../src/wonder_r39_fam_quartz';
export { B, ENCHANTS, ACHIEVEMENTS, TERRACOTTA_FAMILY_BLOCKS, GLASS_CARPET_FAMILY_BLOCKS, STONE_FAMILY_BLOCKS, WORLD_FAMILY_BLOCKS, DYE_FAMILY_ITEMS, MISC_FAMILY_ITEMS, CREATURES, ENCH_R39_DEFS, ACHV19, QUARTZ_FAMILY_BLOCKS };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({ input: { p: entryPath }, platform: 'node', transform: { typescript: { onlyRemoveTypeImports: true } } });
const out = await built.generate({ format: 'esm', banner: BANNER });
const bundlePath = path.join(tmpDir, `r39_manifest_bundle.${process.pid}.mjs`);
import('node:fs').then(async fsm => {
  fsm.writeFileSync(bundlePath, out.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href);
  // 临时 bundle 清理尽力而为：safe-delete shim 达批量阈值会 fail-closed，不能让契约假失败。
  try { fsm.rmSync(bundlePath, { force: true }); } catch { /* 残留临时文件无副作用 */ }
  run(M);
});

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string) => { checks++; assert.ok(ok, msg); };

  const dyed = M.TERRACOTTA_FAMILY_BLOCKS.length + M.GLASS_CARPET_FAMILY_BLOCKS.length; // 陶瓦 17 + 带釉 16 + 染玻璃 16 + 地毯 16
  const stone = M.STONE_FAMILY_BLOCKS.length; // 石 9 + 砂 6 + 砖 4 + 冰雪 3
  const world = M.WORLD_FAMILY_BLOCKS.length; // 海 8 + 下界 8 + 末地 3 + 木 12
  const quartz = M.QUARTZ_FAMILY_BLOCKS.length; // 石英 9
  const items = M.DYE_FAMILY_ITEMS.length + M.MISC_FAMILY_ITEMS.length; // 染料 1 + 杂 12
  const creatures = M.CREATURES.length; // 生物 14
  const ench = M.ENCH_R39_DEFS.length; // 附魔 3
  const achv = M.ACHV19.length; // 成就 19

  const total = dyed + stone + world + quartz + items + creatures + ench + achv;
  check(total >= 180, `总条目 ${total} ≥ 180（方块 ${dyed}+${stone}+${world}+${quartz}=${dyed + stone + world + quartz} / 物品 ${items} / 生物 ${creatures} / 附魔 ${ench} / 成就 ${achv}）`);

  // 方块段抽样注册（挂接后）
  const samples = [700, 732, 748, 764, 786, 817, 821, 831];
  for (const id of samples) check(M.B.BLOCKS[id] !== undefined, `BLOCKS[${id}] 已注册`);
  // 物品段抽样
  for (const id of [648, 659, 822]) check(M.B.ITEMS[id] !== undefined, `ITEMS[${id}] 已注册`);
  // 附魔抽样
  check(M.ENCHANTS.some((e: any) => e.id === 34), 'ENCH_FROST_WALKER 已挂入 ENCHANTS');
  check(M.ENCHANTS.some((e: any) => e.id === 36), 'ENCH_SOUL_SPEED 已挂入 ENCHANTS');
  // 成就抽样
  check(M.ACHIEVEMENTS.some((a: any) => a.id === 'stoneAge'), '成就 stoneAge 已挂入');
  check(M.ACHIEVEMENTS.some((a: any) => a.id === 'weNeedToGoDeeper'), '成就 weNeedToGoDeeper 已挂入');

  console.log(`R39 MANIFEST CONTRACTS PASS: ${checks} checks（总条目 ${total} ≥ 180）`);
}
