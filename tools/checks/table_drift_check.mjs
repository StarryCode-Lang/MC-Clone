// 方块表漂移检查（node 直连，Node 24 类型剥离 import src/blocktables.ts）
// 权威表 = src/blocktables.ts（与 src/wasm/kernel.ts 的表构建语义一致，而 kernel.ts 又以 src/blocks.ts 的
// OPAQUE / EMISSION / lightBlocks / lightExtra 为源）。
// 被检边界：
//   1. src/blocks.ts —— 静态解析源码，验证方块 ID 通过 blocktables 重导出，且 OPAQUE / EMISSION 语义无漂移；
//   2. tools/checks/delta_test.mjs —— 静态解析其硬拷贝的 flags / lb / le / em / lc / IDS，逐项比对。
// 任何漂移 → 明细输出 + 非零退出码。
import fs from 'node:fs';
const nlConst = String.fromCharCode(10);
const slConst = String.fromCharCode(47, 47); // // 行注释前缀
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const BT = await import(new URL('../../src/blocktables.ts', import.meta.url).href);

let failures = 0;
const fail = (msg) => { failures++; console.error('DRIFT: ' + msg); };
const ok = (msg) => console.log('  ok  ' + msg);

/* ---------- 1. src/blocks.ts（源码静态解析） ---------- */
const blocksSrc = fs.readFileSync(path.join(root, 'src', 'blocks.ts'), 'utf8');

// 1a. ID 常量
const idsFromBlocks = {};
const idLineRe = /export const ([A-Z_0-9]+) = (\d+)([^;\n]*)/g;
let m;
while ((m = idLineRe.exec(blocksSrc))) {
  idsFromBlocks[m[1]] = +m[2];
  const rest = m[3] || '';
  const chainRe = /([A-Z_0-9]+) = (\d+)/g;
  let c;
  while ((c = chainRe.exec(rest))) idsFromBlocks[c[1]] = +c[2];
}
const btIds = { AIR: BT.AIR, GRASS: BT.GRASS, DIRT: BT.DIRT, STONE: BT.STONE, LOG: BT.LOG, LEAVES: BT.LEAVES, WATER: BT.WATER, SAND: BT.SAND, BEDROCK: BT.BEDROCK,
  PLANKS: BT.PLANKS, COBBLE: BT.COBBLE, GLASS: BT.GLASS, BRICKS: BT.BRICKS, GLOWSTONE: BT.GLOWSTONE, GRAVEL: BT.GRAVEL,
  STONE_BRICKS: BT.STONE_BRICKS, SANDSTONE: BT.SANDSTONE, COAL_ORE: BT.COAL_ORE, IRON_ORE: BT.IRON_ORE, DIAMOND_ORE: BT.DIAMOND_ORE,
  TALL_GRASS: BT.TALL_GRASS, DANDELION: BT.DANDELION, POPPY: BT.POPPY, CANDLE: BT.CANDLE,
  SNOW: BT.SNOW, GRASS_SWAMP: BT.GRASS_SWAMP, GRASS_JUNGLE: BT.GRASS_JUNGLE, ICE: BT.ICE, WHEAT: BT.WHEAT, CHEST: BT.CHEST,
  MOSS_COBBLE: BT.MOSS_COBBLE, IRON_BLOCK: BT.IRON_BLOCK, GOLD_BLOCK: BT.GOLD_BLOCK, DIAMOND_BLOCK: BT.DIAMOND_BLOCK, QUARTZ: BT.QUARTZ,
  OBSIDIAN: BT.OBSIDIAN, BOOKSHELF: BT.BOOKSHELF, WOOL_WHITE: BT.WOOL_WHITE, WOOL_RED: BT.WOOL_RED, WOOL_BLUE: BT.WOOL_BLUE, PUMPKIN: BT.PUMPKIN,
  TORCH: BT.TORCH, TORCH_PX: BT.TORCH_PX, TORCH_NX: BT.TORCH_NX, TORCH_PZ: BT.TORCH_PZ, TORCH_NZ: BT.TORCH_NZ,
  BED: BT.BED, FURNACE: BT.FURNACE, LAVA: BT.LAVA, GOLD_ORE: BT.GOLD_ORE, COPPER_ORE: BT.COPPER_ORE,
  EMERALD_ORE: BT.EMERALD_ORE, COPPER_BLOCK: BT.COPPER_BLOCK, EMERALD_BLOCK: BT.EMERALD_BLOCK,
  ENCHANTING_TABLE: BT.ENCHANTING_TABLE, ANVIL: BT.ANVIL, GRINDSTONE: BT.GRINDSTONE,
  LAPIS_ORE: BT.LAPIS_ORE, LAPIS_BLOCK: BT.LAPIS_BLOCK, CRAFTING_TABLE: BT.CRAFTING_TABLE, REDSTONE_ORE: BT.REDSTONE_ORE,
  REDSTONE_BLOCK: BT.REDSTONE_BLOCK, // D433 红石块
  ITEM_FRAME: BT.ITEM_FRAME, NOTE_BLOCK: BT.NOTE_BLOCK, JUKEBOX: BT.JUKEBOX, // Day16/25 预注册
  TNT: BT.TNT, COBWEB: BT.COBWEB, BREWING_STAND: BT.BREWING_STAND, // 批 F（D31-34）
  DOOR_WOOD: BT.DOOR_WOOD, DOOR_WOOD_OPEN: BT.DOOR_WOOD_OPEN, DOOR_IRON: BT.DOOR_IRON, DOOR_IRON_OPEN: BT.DOOR_IRON_OPEN,
  ALLIUM: BT.ALLIUM, CORNFLOWER: BT.CORNFLOWER, AZURE_BLUET: BT.AZURE_BLUET, OXEYE_DAISY: BT.OXEYE_DAISY,
  WOOL_ORANGE: BT.WOOL_ORANGE, WOOL_YELLOW: BT.WOOL_YELLOW, WOOL_LIME: BT.WOOL_LIME, WOOL_GREEN: BT.WOOL_GREEN,
  WOOL_CYAN: BT.WOOL_CYAN, WOOL_LIGHT_BLUE: BT.WOOL_LIGHT_BLUE, WOOL_PURPLE: BT.WOOL_PURPLE, WOOL_MAGENTA: BT.WOOL_MAGENTA,
  WOOL_PINK: BT.WOOL_PINK, WOOL_BROWN: BT.WOOL_BROWN, WOOL_BLACK: BT.WOOL_BLACK, WOOL_GRAY: BT.WOOL_GRAY, WOOL_LIGHT_GRAY: BT.WOOL_LIGHT_GRAY,
  SUGAR_CANE: BT.SUGAR_CANE, BEETROOT_S0: BT.BEETROOT_S0, BEETROOT_S1: BT.BEETROOT_S1, BEETROOT_S2: BT.BEETROOT_S2, BEETROOT_S3: BT.BEETROOT_S3,
  MELON: BT.MELON, MELON_STEM0: BT.MELON_STEM0, MELON_STEM1: BT.MELON_STEM1, MELON_STEM2: BT.MELON_STEM2, MELON_STEM3: BT.MELON_STEM3,
  MELON_STEM4: BT.MELON_STEM4, MELON_STEM5: BT.MELON_STEM5, MELON_STEM6: BT.MELON_STEM6, MELON_STEM7: BT.MELON_STEM7,
  PUMPKIN_STEM0: BT.PUMPKIN_STEM0, PUMPKIN_STEM1: BT.PUMPKIN_STEM1, PUMPKIN_STEM2: BT.PUMPKIN_STEM2, PUMPKIN_STEM3: BT.PUMPKIN_STEM3,
  PUMPKIN_STEM4: BT.PUMPKIN_STEM4, PUMPKIN_STEM5: BT.PUMPKIN_STEM5, PUMPKIN_STEM6: BT.PUMPKIN_STEM6, PUMPKIN_STEM7: BT.PUMPKIN_STEM7,
  RS_WIRE: BT.RS_WIRE, RS_WIRE_END: BT.RS_WIRE_END, RS_WIRE_LEGACY: BT.RS_WIRE_LEGACY, RS_TORCH: BT.RS_TORCH, RS_TORCH_OFF: BT.RS_TORCH_OFF, RS_LAMP: BT.RS_LAMP, RS_LAMP_LIT: BT.RS_LAMP_LIT,
  COMPARATOR_BASE: BT.COMPARATOR_BASE, COMPARATOR_END: BT.COMPARATOR_END,
  TRIPWIRE_HOOK_BASE: BT.TRIPWIRE_HOOK_BASE, TRIPWIRE_HOOK_END: BT.TRIPWIRE_HOOK_END, TRIPWIRE_BASE: BT.TRIPWIRE_BASE, TRIPWIRE_END: BT.TRIPWIRE_END,
  DISPENSER: BT.DISPENSER, DROPPER: BT.DROPPER, HOPPER: BT.HOPPER, OBSERVER: BT.OBSERVER, OBSERVER_ON: BT.OBSERVER_ON,
  RAIL_X: BT.RAIL_X, RAIL_Z: BT.RAIL_Z, RAIL_NX: BT.RAIL_NX, RAIL_NW: BT.RAIL_NW, RAIL_SX: BT.RAIL_SX, RAIL_SW: BT.RAIL_SW,
  AMETHYST_BLOCK: BT.AMETHYST_BLOCK, GLASS_PANE: BT.GLASS_PANE, IRON_BARS: BT.IRON_BARS, LANTERN: BT.LANTERN,
  PRAIL_X_OFF: BT.PRAIL_X_OFF, PRAIL_X_ON: BT.PRAIL_X_ON, PRAIL_Z_OFF: BT.PRAIL_Z_OFF, PRAIL_Z_ON: BT.PRAIL_Z_ON,
  DRAIL_X_OFF: BT.DRAIL_X_OFF, DRAIL_X_ON: BT.DRAIL_X_ON, DRAIL_Z_OFF: BT.DRAIL_Z_OFF, DRAIL_Z_ON: BT.DRAIL_Z_ON,
  LEVER: BT.LEVER, LEVER_ON: BT.LEVER_ON, BUTTON_WOOD: BT.BUTTON_WOOD, BUTTON_WOOD_ON: BT.BUTTON_WOOD_ON,
  BUTTON_STONE: BT.BUTTON_STONE, BUTTON_STONE_ON: BT.BUTTON_STONE_ON,
  FARMLAND: BT.FARMLAND, FARMLAND_M1: BT.FARMLAND_M1, FARMLAND_M2: BT.FARMLAND_M2, FARMLAND_M3: BT.FARMLAND_M3,
  FARMLAND_M4: BT.FARMLAND_M4, FARMLAND_M5: BT.FARMLAND_M5, FARMLAND_M6: BT.FARMLAND_M6, FARMLAND_M7: BT.FARMLAND_M7,
  WHEAT_S0: BT.WHEAT_S0, WHEAT_S1: BT.WHEAT_S1, WHEAT_S2: BT.WHEAT_S2, WHEAT_S3: BT.WHEAT_S3,
  WHEAT_S4: BT.WHEAT_S4, WHEAT_S5: BT.WHEAT_S5, WHEAT_S6: BT.WHEAT_S6,
  CARROT_S0: BT.CARROT_S0, CARROT_S1: BT.CARROT_S1, CARROT_S2: BT.CARROT_S2, CARROT_S3: BT.CARROT_S3,
  CARROT_S4: BT.CARROT_S4, CARROT_S5: BT.CARROT_S5, CARROT_S6: BT.CARROT_S6, CARROT_S7: BT.CARROT_S7,
  POTATO_S0: BT.POTATO_S0, POTATO_S1: BT.POTATO_S1, POTATO_S2: BT.POTATO_S2, POTATO_S3: BT.POTATO_S3,
  POTATO_S4: BT.POTATO_S4, POTATO_S5: BT.POTATO_S5, POTATO_S6: BT.POTATO_S6, POTATO_S7: BT.POTATO_S7,
  FURNACE_PX: BT.FURNACE_PX, FURNACE_NX: BT.FURNACE_NX, FURNACE_NZ: BT.FURNACE_NZ,
  CHEST_PX: BT.CHEST_PX, CHEST_NX: BT.CHEST_NX, CHEST_NZ: BT.CHEST_NZ,
  FURNACE_LIT: BT.FURNACE_LIT, FURNACE_LIT_PX: BT.FURNACE_LIT_PX, FURNACE_LIT_NX: BT.FURNACE_LIT_NX, FURNACE_LIT_NZ: BT.FURNACE_LIT_NZ,
  BED_HEAD: BT.BED_HEAD, BED_HEAD_PX: BT.BED_HEAD_PX, BED_HEAD_NX: BT.BED_HEAD_NX, BED_HEAD_NZ: BT.BED_HEAD_NZ,
  BED_PX: BT.BED_PX, BED_NX: BT.BED_NX, BED_NZ: BT.BED_NZ,
  // 第0波架构重构：整格 ext 方块回归区块网格主通道（OPAQUE 扩容成员，EXT_GRID_IDS）
  AMETHYST_BLOCK: BT.AMETHYST_BLOCK, ANCIENT_DEBRIS_BLOCK: BT.ANCIENT_DEBRIS_BLOCK,
  SLIME_BLOCK: BT.SLIME_BLOCK, HONEY_BLOCK: BT.HONEY_BLOCK,
  NETHERRACK: BT.NETHERRACK, END_STONE: BT.END_STONE, PURPUR: BT.PURPUR, END_STONE_BRICKS: BT.END_STONE_BRICKS,
  POLISHED_BLACKSTONE: BT.POLISHED_BLACKSTONE, BASALT: BT.BASALT, BLACKSTONE_BRICKS: BT.BLACKSTONE_BRICKS,
  SMOOTH_STONE: BT.SMOOTH_STONE, SMOOTH_SANDSTONE: BT.SMOOTH_SANDSTONE, CUT_SANDSTONE: BT.CUT_SANDSTONE, CUT_RED_SANDSTONE: BT.CUT_RED_SANDSTONE,
  CACTUS: BT.CACTUS, SOUL_SAND: BT.SOUL_SAND, CRIMSON_NYLIUM: BT.CRIMSON_NYLIUM, WARPED_NYLIUM: BT.WARPED_NYLIUM, HAY_BLOCK: BT.HAY_BLOCK,
  // R81 地质本体 33 块（963-995 连续段：深板岩系/深层矿石/凝灰岩/方解石/红沙系/泥土系/海晶石砖/骨块/蛙明灯/疣块/菌光体/黑石）
  DEEPSLATE: BT.DEEPSLATE, COBBLED_DEEPSLATE: BT.COBBLED_DEEPSLATE, POLISHED_DEEPSLATE: BT.POLISHED_DEEPSLATE,
  DEEPSLATE_BRICKS: BT.DEEPSLATE_BRICKS, DEEPSLATE_TILES: BT.DEEPSLATE_TILES,
  DEEPSLATE_COAL_ORE: BT.DEEPSLATE_COAL_ORE, DEEPSLATE_IRON_ORE: BT.DEEPSLATE_IRON_ORE, DEEPSLATE_COPPER_ORE: BT.DEEPSLATE_COPPER_ORE,
  DEEPSLATE_GOLD_ORE: BT.DEEPSLATE_GOLD_ORE, DEEPSLATE_REDSTONE_ORE: BT.DEEPSLATE_REDSTONE_ORE, DEEPSLATE_LAPIS_ORE: BT.DEEPSLATE_LAPIS_ORE,
  DEEPSLATE_DIAMOND_ORE: BT.DEEPSLATE_DIAMOND_ORE, DEEPSLATE_EMERALD_ORE: BT.DEEPSLATE_EMERALD_ORE,
  TUFF: BT.TUFF, CALCITE: BT.CALCITE, RED_SAND: BT.RED_SAND, RED_SANDSTONE: BT.RED_SANDSTONE, SMOOTH_RED_SANDSTONE: BT.SMOOTH_RED_SANDSTONE,
  COARSE_DIRT: BT.COARSE_DIRT, PODZOL: BT.PODZOL, MYCELIUM: BT.MYCELIUM, ROOTED_DIRT: BT.ROOTED_DIRT, DIRT_PATH: BT.DIRT_PATH,
  PRISMARINE_BRICKS: BT.PRISMARINE_BRICKS, DARK_PRISMARINE: BT.DARK_PRISMARINE, BONE_BLOCK: BT.BONE_BLOCK,
  FROGLIGHT_OCHRE: BT.FROGLIGHT_OCHRE, FROGLIGHT_VERDANT: BT.FROGLIGHT_VERDANT, FROGLIGHT_PEARLESCENT: BT.FROGLIGHT_PEARLESCENT,
  NETHER_WART_BLOCK: BT.NETHER_WART_BLOCK, WARPED_WART_BLOCK: BT.WARPED_WART_BLOCK, SHROOMLIGHT: BT.SHROOMLIGHT, BLACKSTONE: BT.BLACKSTONE,
  JACK_O_LANTERN: BT.JACK_O_LANTERN, CANDLE_DYE_BASE: BT.CANDLE_DYE_BASE, CONDUIT: BT.CONDUIT, // R82：EMISSION 行解析所需符号（南瓜灯 1329 / 染色蜡烛基址 1139）/ 第6波潮涌核心 1330
  // R85（第7波）农业方块（EMISSION / 契约追加段解析）
  MUSHROOM_STEM: BT.MUSHROOM_STEM, MUSHROOM_RED_BLOCK: BT.MUSHROOM_RED_BLOCK, MUSHROOM_BROWN_BLOCK: BT.MUSHROOM_BROWN_BLOCK,
  BAMBOO_BLOCK: BT.BAMBOO_BLOCK, MUSHROOM_RED: BT.MUSHROOM_RED, MUSHROOM_BROWN: BT.MUSHROOM_BROWN, KELP: BT.KELP,
  COCOA_BASE: BT.COCOA_BASE, BAMBOO: BT.BAMBOO, BAMBOO_SHOOT: BT.BAMBOO_SHOOT, SCAFFOLDING: BT.SCAFFOLDING,
  CAKE_BLOCK_BASE: BT.CAKE_BLOCK_BASE, COMPOSTER_LEVEL_BASE: BT.COMPOSTER_LEVEL_BASE,
  GLOW_VINE: BT.GLOW_VINE, GLOW_VINE_BERRIES: BT.GLOW_VINE_BERRIES, W7_GRID_IDS: BT.W7_GRID_IDS };
// R85：blocks.ts 出现多个 `export {...} from './blocktables'` 块（主表 + 第7波追加段）——
// 逐块合并解析，追加段导出的新 ID 也可参与 ID/EMISSION 校验。
const reexportMatches = [...blocksSrc.matchAll(/export\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/blocktables['"]/g)];
for (const reexportMatch of reexportMatches) {
  // 剥离行尾注释后再拆名（CRLF 下「注释行 + 换行 + 名字」会让名字前缀粘上注释文本）
  const cleanedNames = reexportMatch[1].split(nlConst).map(l => l.slice(0, l.indexOf(slConst) < 0 ? l.length : l.indexOf(slConst))).join(nlConst).split(',').map(sx => sx.trim()).filter(Boolean);
  for (const name of cleanedNames) {
    if (name in btIds) idsFromBlocks[name] = btIds[name];
    // 第13波：追加段可能新增 EMISSION 引用的 ext 常量（如 RS_TORCH_WALL_BASE）——
    // btIds 白名单不再手抄，直接回退到 blocktables 的同名导出。
    else if (Object.prototype.hasOwnProperty.call(BT, name) && typeof BT[name] === 'number') idsFromBlocks[name] = BT[name];
  }
}
console.log('[1] src/blocks.ts ID 常量 vs src/blocktables.ts');
const idNames = Object.keys(btIds);
const missing = idNames.filter(n => !(n in idsFromBlocks));
if (missing.length) fail(`blocks.ts 缺少 ID 常量: ${missing.join(',')}`);
for (const n of idNames.filter(n => n in idsFromBlocks)) {
  if (idsFromBlocks[n] !== btIds[n]) fail(`blocks.ts ${n}=${idsFromBlocks[n]} ≠ blocktables ${btIds[n]}`);
}
if (!failures) ok(`${idNames.length} 个块 ID 全部一致`);

// 1b. OPAQUE 列表
const opqMatch = blocksSrc.match(/for \(const id of \[([^\]]+)\]\) OPAQUE\[id\] = 1;/);
if (!opqMatch) { fail('blocks.ts OPAQUE 列表解析失败'); }
else {
  const names = opqMatch[1].split(',').map(s => s.trim());
  // R81：支持 `...NAME` 展开语法（blocks.ts OPAQUE 数组可引用 blocktables 的 ID 数组常量——
  // GEO_CUBE_IDS 等号段数组；展开值取自 BT 权威，避免手抄 33 个字面量漂移）
  const ids = [];
  for (const n of names) {
    const spread = /^\.\.\.([A-Z_0-9]+)$/.exec(n);
    if (spread) ids.push(...(BT[spread[1]] ?? []));
    else ids.push(idsFromBlocks[n]);
  }
  const btSet = new Set(BT.OPAQUE_IDS);
  const onlyBlocks = ids.filter(t => !btSet.has(t));
  const onlyBt = [...btSet].filter(t => !ids.includes(t));
  console.log('[2] blocks.ts OPAQUE vs blocktables OPAQUE_IDS');
  if (onlyBlocks.length || onlyBt.length) {
    const name = t => Object.entries(btIds).find(([, v]) => v === t)?.[0] || ('#' + t);
    if (onlyBlocks.length) fail(`仅在 blocks.ts OPAQUE: ${onlyBlocks.map(name).join(',')}`);
    if (onlyBt.length) fail(`仅在 blocktables OPAQUE_IDS: ${onlyBt.map(name).join(',')}`);
  } else ok(`${ids.length} 个不透明块一致`);
}

// 1c. EMISSION
const btEm = Object.fromEntries(Object.entries(BT.EMISSION_TABLE).map(([k, v]) => [+k, v]));
const emBlocks = {};
const emRe = /EMISSION\[([A-Z_0-9]+)\]( = EMISSION\[([A-Z_0-9]+)\])* = (\d+);/g;
const emChainRe = /EMISSION\[([A-Z_0-9]+)\](?:\s*=\s*EMISSION\[([A-Z_0-9]+)\])*\s*=\s*(\d+);/g;
// 解析链式赋值行：EMISSION[A] = EMISSION[B] = ... = N;
for (const line of blocksSrc.split('\n')) {
  if (!line.includes('EMISSION[')) continue;
  const names = [...line.matchAll(/EMISSION\[([A-Z_0-9]+)\]/g)].map(x => x[1]);
  const val = line.match(/=\s*(\d+)\s*;/);
  if (val) for (const n of names) emBlocks[idsFromBlocks[n]] = +val[1];
  // R82：循环枚举行（for (let i = 0; i < N; i++) EMISSION[BASE + i] = V;）——btIds 权威展开
  const loopEm = line.match(/for \(let i = 0; i < (\d+); i\+\+\) EMISSION\[([A-Z_0-9]+) \+ i\] = (\d+);/);
  if (loopEm) {
    const base = idsFromBlocks[loopEm[2]];
    if (base !== undefined) for (let i = 0; i < +loopEm[1]; i++) emBlocks[base + i] = +loopEm[3];
  }
}
console.log('[3] blocks.ts EMISSION vs blocktables EMISSION_TABLE');
{
  const keys = new Set([...Object.keys(emBlocks).map(Number), ...Object.keys(btEm).map(Number)]);
  let bad = 0;
  for (const k of keys) {
    if (emBlocks[k] !== btEm[k]) { fail(`EMISSION[${k}] blocks=${emBlocks[k]} ≠ blocktables=${btEm[k]}`); bad++; }
  }
  if (!bad) ok(`${Object.keys(btEm).length} 个光源等级一致`);
}

/* ---------- 2. tools/checks/delta_test.mjs 硬拷贝 ---------- */
const deltaSrc = fs.readFileSync(path.join(root, 'tools', 'checks', 'delta_test.mjs'), 'utf8');
console.log('[4] tools/checks/delta_test.mjs 硬拷贝 vs blocktables（内核权威）');

// 2a. IDS
const idsLen = deltaSrc.match(/length: (\d+)/), idsPush = deltaSrc.match(/IDS\.push\(([^)]+)\)/);
if (!idsLen || !idsPush) fail('delta_test IDS 解析失败');
else {
  const ids = Array.from({ length: +idsLen[1] }, (_, i) => i);
  ids.push(...idsPush[1].split(',').map(s => Number(s.trim())).filter(Number.isInteger));
  if (JSON.stringify(ids) === JSON.stringify(BT.GEN_IDS)) ok(`GEN_IDS 一致（${ids.length} 项）`);
  else fail(`GEN_IDS 漂移: delta=${JSON.stringify(ids)} vs blocktables=${JSON.stringify(BT.GEN_IDS)}`);
}

// 2b. OPAQUE_SET → flags bit0
const opqSet = deltaSrc.match(/OPAQUE_SET = new Set\(\[([^\]]*)\]\)/);
if (!opqSet) fail('delta_test OPAQUE_SET 解析失败');
else {
  const ids2 = opqSet[1].split(',').map(s => +s.trim()).filter(t => !Number.isNaN(t));
  const btOpq = new Set(BT.OPAQUE_IDS);
  const onlyDelta = ids2.filter(t => !btOpq.has(t));
  const onlyBt = [...btOpq].filter(t => !ids2.includes(t));
  if (onlyDelta.length || onlyBt.length) {
    const name = t => Object.entries(btIds).find(([, v]) => v === t)?.[0] || ('#' + t);
    fail(`flags bit0 (OPAQUE) 漂移 —— delta_test 缺少: ${onlyBt.map(name).join(',') || '无'}；delta_test 多出: ${onlyDelta.map(name).join(',') || '无'}（wasm/kernel.ts 以 blocks.ts OPAQUE 为源，delta_test 硬拷贝已过期）`);
  } else ok('OPAQUE_SET 一致');
}

// 2c. lb / le / em
// lb：与 delta_test 一致地由其 OPAQUE_SET 推导（lb = OPAQUE && t!==LEAVES）
const leLines = [...deltaSrc.matchAll(/le\[(\d+)\] = (\d+)/g)];
const emLines = [...deltaSrc.matchAll(/em\[(\d+)\] = (\d+)/g)].map(x => [+x[1], +x[2]]);
const emChain = [...deltaSrc.matchAll(/em\[(\d+)\] = em\[(\d+)\] = em\[(\d+)\] = em\[(\d+)\] = (\d+)/g)];
const emDelta = {};
if (!opqSet) fail('delta_test OPAQUE_SET 解析失败（lb 依赖之）');
else {
  const deltaOpqIds = opqSet[1].split(',').map(s => +s.trim()).filter(t => !Number.isNaN(t));
  const btLb = new Set(BT.LIGHT_BLOCK_IDS); // R92：树叶族全部透光（衰减 1），不再是单一 LEAVES
  const deltaLb = new Set(deltaOpqIds.filter(t => !BT.isLeavesBlock(t)));
  const onlyBt = [...btLb].filter(t => !deltaLb.has(t));
  const onlyDelta = [...deltaLb].filter(t => !btLb.has(t));
  if (onlyBt.length || onlyDelta.length) {
    const name = t => Object.entries(btIds).find(([, v]) => v === t)?.[0] || ('#' + t);
    fail(`lb（透光衰减块）漂移 —— kernel(lightBlocks) 含 ${onlyBt.length} 块未列入 delta_test；delta_test 多出: ${onlyDelta.map(name).join(',')}`);
  } else ok('lb 一致');
}
if (!leLines.length) fail('delta_test le 解析失败');
else {
  // 权威 le = lightExtra：水(WATER)=2、树叶(LEAVES)=1
  const btLe = new Uint8Array(256); btLe[BT.LEAVES] = 1; btLe[BT.WATER] = 2;
  const deltaLe = new Uint8Array(256); for (const [, t, v] of leLines) deltaLe[+t] = +v;
  let bad = 0;
  for (let t = 0; t < 256; t++) if (deltaLe[t] !== btLe[t]) { fail(`le[${t}] delta=${deltaLe[t]} ≠ 权威=${btLe[t]}（lightExtra: WATER=2, LEAVES=1）`); bad++; }
  if (!bad) ok('le 一致');
}
if (!emLines.length) fail('delta_test em 解析失败');
else {
  const deltaEm = {};
  for (const [a, v] of emLines) deltaEm[a] = v;
  for (const chain of emChain) for (const g of [1, 2, 3, 4]) deltaEm[+chain[g]] = +chain[5];
  let bad = 0, checked = 0;
  for (const [t, v] of Object.entries(BT.EMISSION_TABLE)) {
    if (+t >= 256) continue; // delta_test em 表物理位宽 256（Uint8Array(256)）——>255 的 EM 语义由 [5] 段 BT.EM 2048 全域 ABI 对比守护（R81 蛙明灯/菌光体等）
    checked++;
    if (deltaEm[t] !== v) { fail(`em[${t}] delta=${deltaEm[t]} ≠ blocktables=${v}`); bad++; }
  }
  if (!bad) ok(`em 一致（256 位宽内 ${checked} 项；全域由 ABI 段守护）`);
}

// 2d. lc 曲线（数值比对）
{
  let same = true;
  for (let i = 0; i < 16; i++) {
    const expect = Math.pow(0.8, 15 - i);
    if (Math.abs(BT.LC[i] - expect) > 1e-6 * Math.max(1, expect)) { same = false; fail(`LC[${i}] 异常`); } // Float32 精度容差
  }
if (same) ok('lc 亮度曲线一致（0.8^(15-l)）');
}

/* ---------- 3. 全部 0..KERNEL_ID_COUNT ABI 表项（第0波：u16 ID 全域索引） ---------- */
// 第0波：位宽随 KERNEL_ID_COUNT（u16 方块 ID 全域索引），不再写死 256
const N = BT.FLAGS?.length;
console.log('[5] blocktables 0..' + N + ' flags/lighting ABI domains');
if (!(BT.FLAGS instanceof Uint32Array) || N !== BT.KERNEL_ID_COUNT) fail(`FLAGS 长度异常: ${N}（应为 KERNEL_ID_COUNT=${BT.KERNEL_ID_COUNT}）`);
if (!(BT.LB instanceof Uint8Array) || BT.LB.length !== N) fail(`LB 长度异常: ${BT.LB?.length}`);
if (!(BT.LE instanceof Uint8Array) || BT.LE.length !== N) fail(`LE 长度异常: ${BT.LE?.length}`);
if (!(BT.EM instanceof Uint8Array) || BT.EM.length !== N) fail(`EM 长度异常: ${BT.EM?.length}`);
let abiBad = 0;
for (let t = 0; t < N; t++) {
  const expected = (BT.OPAQUE_SET.has(t) ? BT.FLAG_OPAQUE : 0)
    | (t >= BT.TALL_GRASS && t <= BT.POPPY || t === BT.SUGAR_CANE || (t >= BT.RS_WIRE && t <= BT.RS_WIRE_END) || t === BT.RS_WIRE_LEGACY || (t >= BT.RS_TORCH && t <= BT.BUTTON_STONE) || t === BT.ITEM_FRAME || t === BT.COBWEB || BT.isCrop(t) || BT.isTripwireHook(t) || BT.isTripwire(t) || BT.isGlowVine(t) || BT.isR83Plant(t) || BT.isEndRod(t) || BT.isFireBlock(t) ? BT.FLAG_CROSS : 0)
    | (t >= BT.TORCH && t <= BT.TORCH_NZ ? BT.FLAG_TORCH : 0)
    | (t === BT.GLOWSTONE ? BT.FLAG_LIGHT : 0)
    | (t === BT.WATER ? BT.FLAG_WATER : 0)
    | (t === BT.GLASS ? BT.FLAG_GLASS : 0)
    | (t === BT.CANDLE ? BT.FLAG_CANDLE : 0)
    | (BT.isRedstoneDetail(t) || t === BT.SNOW_LAYER || t === BT.BREWING_STAND || BT.isDoor(t) ? BT.FLAG_DETAIL : 0);
  if (BT.FLAGS[t] !== expected) { if (abiBad++ < 5) fail(`FLAGS[${t}]=${BT.FLAGS[t]} ≠ ${expected}`); }
  const expectedLb = BT.OPAQUE_SET.has(t) && !BT.isLeavesBlock(t) ? 1 : 0;
  const expectedLe = BT.isLeavesBlock(t) ? 1 : t === BT.WATER ? 2 : 0; // R92：六树种树叶族同 LEAVES 衰减 1
  const expectedEm = BT.EMISSION_TABLE[t] || 0;
  if (BT.LB[t] !== expectedLb || BT.LE[t] !== expectedLe || BT.EM[t] !== expectedEm) {
    if (abiBad++ < 5) fail(`lighting table mismatch at ${t}`);
  }
}
if (!abiBad) ok(N + ' 项 flags/LB/LE/EM 全部一致');

console.log(failures === 0 ? 'TABLE DRIFT CHECK: OK' : `TABLE DRIFT CHECK: ${failures} 处漂移（见上）`);
process.exit(failures === 0 ? 0 : 1);
