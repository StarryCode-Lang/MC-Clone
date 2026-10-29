import assert from 'node:assert/strict';
import * as B from '../src/blocks';
import { blockLoot, canHarvest, miningSeconds } from '../src/mining';
import { tileUV, quadTileOrigins, ATLAS_COLS, ATLAS_ROWS } from '../src/tileuv';
import { genChunkData, SPAWN, crystalCenter, ringCenter } from '../src/worldgen';
import { _setFantasyWorld } from '../src/config';
import * as M from '../src/mobrules';
import * as P from '../src/pathfind';
import * as A from '../src/armor';
import * as X from '../src/experience';
import * as E from '../src/enchants';
import * as BR from '../src/brew_rules';
import * as SD from '../src/savedata';

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const tool = (id: number) => B.ITEMS[id];
check(!canHarvest(B.STONE), 'bare hands cannot harvest stone');
check(blockLoot(B.STONE, tool(B.IT_PICK_W))[0].type === B.COBBLE, 'stone drops cobblestone');
check(blockLoot(B.COAL_ORE, tool(B.IT_PICK_W)).length === 1, 'coal has no bonus torches/candles');
check(blockLoot(B.COAL_ORE, tool(B.IT_PICK_W))[0].type === B.IT_COAL, 'coal drop');
for (const id of [B.IRON_ORE, B.GOLD_ORE, B.COPPER_ORE, B.DIAMOND_ORE, B.EMERALD_ORE, B.OBSIDIAN])
  check(!canHarvest(id, tool(B.IT_PICK_G)), 'gold pick cannot harvest ' + id);
check(!canHarvest(B.OBSIDIAN, tool(B.IT_PICK_I)), 'iron pick cannot harvest obsidian');
check(canHarvest(B.OBSIDIAN, tool(B.IT_PICK_D)), 'diamond pick harvests obsidian');
check(!canHarvest(B.GOLD_ORE, tool(B.IT_PICK_S)), 'gold ore needs iron');
check(canHarvest(B.COPPER_ORE, tool(B.IT_PICK_S)), 'copper needs stone');
check(miningSeconds(B.OBSIDIAN, tool(B.IT_PICK_D)) === 9.4, 'obsidian diamond mining is 9.4 seconds');
check(miningSeconds(B.STONE, tool(B.IT_PICK_G)) < miningSeconds(B.STONE, tool(B.IT_PICK_D)), 'gold is fast but low tier');
check(miningSeconds(B.DIRT, tool(B.IT_APPLE)) === miningSeconds(B.DIRT), 'food can mine like an empty hand');
check(miningSeconds(B.STONE, tool(B.IT_PICK_D), true) >= miningSeconds(B.STONE, tool(B.IT_PICK_D)) * 4, 'airborne penalty');
check(blockLoot(B.GLASS).length === 0, 'no glass without silk touch');
check(blockLoot(B.SNOW).length === 0 && blockLoot(B.SNOW, tool(B.IT_SHOVEL_W))[0].count === 4, 'snow needs shovel');
check(blockLoot(B.LEAVES, tool(B.IT_SHEARS))[0].type === B.LEAVES, 'shears harvest leaves');
check(blockLoot(B.WHEAT, null, () => 0)[0].type === B.IT_WHEAT, 'wheat drops grain not bread');
check(blockLoot(B.IRON_ORE, tool(B.IT_PICK_S))[0].type === B.IT_RAW_IRON, 'iron drops raw iron');
check(blockLoot(B.COPPER_ORE, tool(B.IT_PICK_S), () => 0)[0].count === 2, 'copper drop lower bound');
check(blockLoot(B.COPPER_ORE, tool(B.IT_PICK_S), () => 0.999)[0].count === 5, 'copper drop upper bound');
// —— 农业：耕地湿度与小麦生长阶段编码（官方 Wiki：耕地 / 小麦种子）——
for (let m = 0; m <= 7; m++) check(B.moistureOf(B.farmlandOf(m)) === m, 'farmland moisture ' + m + ' roundtrip');
check(B.isFarmland(B.FARMLAND) && B.isFarmland(B.FARMLAND_M7) && !B.isFarmland(B.DIRT), 'farmland id range');
check(B.wheatStageOf(B.WHEAT_S0) === 0 && B.wheatStageOf(B.WHEAT) === 7, 'wheat stage 0 and mature 7');
check(B.wheatOfStage(0) === B.WHEAT_S0 && B.wheatOfStage(7) === B.WHEAT, 'wheat stage to id roundtrip');
check(B.isWheatCrop(B.WHEAT) && B.isWheatCrop(B.WHEAT_S6) && !B.isWheatCrop(B.WHEAT_S0 - 1), 'wheat crop id range');
check(blockLoot(B.WHEAT_S0, null, () => 0).length === 1 && blockLoot(B.WHEAT_S0, null, () => 0)[0].type === B.IT_SEEDS, 'immature wheat drops seeds only');
check(blockLoot(B.WHEAT, null, () => 0)[0].type === B.IT_WHEAT && blockLoot(B.WHEAT, null, () => 0)[1].type === B.IT_SEEDS, 'mature wheat drops grain and seeds');
check(blockLoot(B.WHEAT, null, () => 0)[1].count === 1 && blockLoot(B.WHEAT, null, () => 0.999)[1].count === 4, 'mature wheat seeds 1-4');
check(B.canTill(B.DIRT) && B.canTill(B.GRASS) && B.canTill(B.GRASS_SWAMP) && !B.canTill(B.STONE), 'hoe tills dirt/grass only');
// —— 胡萝卜 / 马铃薯：8 个 age、4 个外观阶段、官方收获数量与骨粉推进 ——
for (let s = 0; s <= 7; s++) {
  check(B.cropStageOf(B.cropOfStage(B.CROP_CARROT, s)) === s, 'carrot stage ' + s + ' roundtrip');
  check(B.cropStageOf(B.cropOfStage(B.CROP_POTATO, s)) === s, 'potato stage ' + s + ' roundtrip');
}
check(B.cropKindOf(B.WHEAT) === B.CROP_WHEAT && B.cropKindOf(B.CARROT_S0) === B.CROP_CARROT
  && B.cropKindOf(B.POTATO_S7) === B.CROP_POTATO && B.cropKindOf(B.DIRT) === -1, 'crop kind mapping');
check(B.isCrop(B.WHEAT_S3) && B.isCrop(B.CARROT_S7) && B.isCrop(B.POTATO_S0) && !B.isCrop(B.TALL_GRASS), 'isCrop covers all three families');
check(B.cropOfStage(B.CROP_CARROT, 99) === B.CARROT_S7 && B.cropOfStage(B.CROP_WHEAT, 99) === B.WHEAT, 'stage clamps to mature id');
// 官方外观阶段：age 0-1 / 2-3 / 4-6 / 7 共用贴图
const carrotTiles = [0, 1, 2, 3, 4, 5, 6, 7].map(s => B.BLOCKS[B.CARROT_S0 + s].tiles[0]);
check(carrotTiles[0] === carrotTiles[1] && carrotTiles[2] === carrotTiles[3] && carrotTiles[4] === carrotTiles[6]
  && new Set(carrotTiles).size === 4, 'carrot has 4 visual stages for 8 ages');
// 收获：2 固定 + 3 次 4/7（random 0.5 全中 → 5；random 0.9 全不中 → 2）
check(blockLoot(B.CARROT_S7, null, () => 0.5)[0].count === 5, 'carrot harvest upper half');
check(blockLoot(B.CARROT_S7, null, () => 0.9)[0].count === 2, 'carrot harvest lower bound 2');
check(blockLoot(B.POTATO_S7, null, () => 0.5)[0].type === B.IT_POTATO, 'potato harvest drops potatoes');
check(blockLoot(B.POTATO_S7, null, () => 0.5).length === 1, 'potato has no poisonous drop at 0.5');
check(blockLoot(B.POTATO_S7, null, () => 0.01).some(d => d.type === B.IT_POISONOUS_POTATO), 'potato 2% poisonous chance');
check(blockLoot(B.CARROT_S0, null, () => 0)[0].type === B.IT_CARROT && blockLoot(B.CARROT_S0, null, () => 0)[0].count === 1, 'immature carrot drops one carrot');
check(blockLoot(B.POTATO_S3, null, () => 0)[0].type === B.IT_POTATO, 'immature potato drops one potato');
check(tool(B.IT_POTATO).food === 1 && tool(B.IT_POTATO).sat === 0.6, 'potato restores 1 hunger / 0.6 saturation');
check(tool(B.IT_BAKED_POTATO).food === 5 && tool(B.IT_BAKED_POTATO).sat === 6, 'baked potato restores 5 hunger / 6 saturation');
check(tool(B.IT_CARROT).plant === true && tool(B.IT_CARROT).plantCrop === B.CROP_CARROT, 'carrot is plantable');
check(tool(B.IT_POTATO).plant === true && tool(B.IT_POTATO).plantCrop === B.CROP_POTATO, 'potato is plantable');
check(tool(B.IT_SEEDS).plantCrop === B.CROP_WHEAT, 'seeds plant wheat');
// —— 生长点数与随机刻概率（官方 CropBlock.getGrowthSpeed：1/(floor(25/points)+1)）——
const plot = (wet: boolean, radius: number) => (x: number, y: number, z: number) =>
  (y === -1 && Math.abs(x) <= radius && Math.abs(z) <= radius ? (wet ? B.FARMLAND_M7 : B.FARMLAND) : B.AIR);
check(B.growthPoints(plot(false, 0), 0, 0, 0) === 1, 'dry isolated farmland = 1 point');
check(B.growthPoints(plot(true, 0), 0, 0, 0) === 3, 'hydrated isolated farmland = 3 points');
check(B.growthPoints(plot(true, 1), 0, 0, 0) === 9, 'fully hydrated 3x3 = 9 points');
check(B.growthPoints(() => B.AIR, 0, 0, 0) === 0, 'floating crop has 0 points');
check(Math.abs(B.growthChance(1) - 1 / 26) < 1e-12 && Math.abs(B.growthChance(3) - 1 / 9) < 1e-12
  && Math.abs(B.growthChance(9) - 1 / 3) < 1e-12, 'growth chance 1/26, 1/9, 1/3');
check(B.growthChance(0) === 0, 'zero points never grows');
// —— 熔炉朝向（C02）：正面 = 炉口所在面，放置时朝玩家 ——
check(B.furnaceFacing(0, 1) === B.FURNACE_NZ && B.furnaceFacing(0, -1) === B.FURNACE, 'furnace faces player along z');
check(B.furnaceFacing(1, 0) === B.FURNACE_NX && B.furnaceFacing(-1, 0) === B.FURNACE_PX, 'furnace faces player along x');
check(B.isFurnace(B.FURNACE) && B.isFurnace(B.FURNACE_PX) && B.isFurnace(B.FURNACE_NX)
  && B.isFurnace(B.FURNACE_NZ) && !B.isFurnace(B.STONE), 'isFurnace covers every facing');
check(B.BLOCKS[B.FURNACE_PX].tiles[0] === 48 && B.BLOCKS[B.FURNACE_NX].tiles[1] === 48
  && B.BLOCKS[B.FURNACE_NZ].tiles[5] === 48 && B.BLOCKS[B.FURNACE].tiles[4] === 48, 'furnace front tile follows facing');
check(B.BLOCKS[B.FURNACE_PX].drop === B.FURNACE && blockLoot(B.FURNACE_NZ, tool(B.IT_PICK_W))[0].type === B.FURNACE, 'all facings drop a furnace');
// —— 箱子朝向（C02）：锁扣面朝玩家，四种朝向共用同一容器记录与掉落 ——
check(B.chestFacingId(0, 1) === B.CHEST_NZ && B.chestFacingId(0, -1) === B.CHEST, 'chest faces player along z');
check(B.chestFacingId(1, 0) === B.CHEST_NX && B.chestFacingId(-1, 0) === B.CHEST_PX, 'chest faces player along x');
check(B.isChest(B.CHEST) && B.isChest(B.CHEST_PX) && B.isChest(B.CHEST_NX) && B.isChest(B.CHEST_NZ)
  && !B.isChest(B.FURNACE), 'isChest covers every facing');
check(B.BLOCKS[B.CHEST_PX].tiles[0] === 31 && B.BLOCKS[B.CHEST_NX].tiles[1] === 31
  && B.BLOCKS[B.CHEST_NZ].tiles[5] === 31 && B.BLOCKS[B.CHEST].tiles[4] === 31, 'chest latch tile follows facing');
check(B.chestFrontDir(B.CHEST).join() === '0,1' && B.chestFrontDir(B.CHEST_PX).join() === '1,0'
  && B.chestFrontDir(B.CHEST_NX).join() === '-1,0' && B.chestFrontDir(B.CHEST_NZ).join() === '0,-1', 'chest front direction');
check(blockLoot(B.CHEST_NZ, tool(B.IT_PICK_W))[0].type === B.CHEST, 'all chest facings drop a chest');
// —— 熔炉燃烧态（C02）：点亮 ID 保持朝向、发 13 级光、掉落熔炉本体 ——
for (const id of [B.FURNACE, B.FURNACE_PX, B.FURNACE_NX, B.FURNACE_NZ]) {
  const lit = B.furnaceLitOf(id);
  check(B.isLitFurnace(lit) && B.isFurnace(lit) && !B.isLitFurnace(id), 'lit furnace recognized for facing ' + id);
  check(B.furnaceUnlitOf(lit) === id && B.furnaceUnlitOf(id) === id, 'lit -> unlit roundtrip for facing ' + id);
  check(B.BLOCKS[lit].drop === B.FURNACE, 'lit furnace drops a furnace');
  check(B.EMISSION[lit] === 13, 'lit furnace emits block light 13');
  check(canHarvest(lit, tool(B.IT_PICK_W)) && !canHarvest(lit, tool(B.IT_SWORD_W)), 'lit furnace still needs a pickaxe');
}
check(B.BLOCKS[B.FURNACE_LIT].tiles[4] === 72 && B.BLOCKS[B.FURNACE_LIT_PX].tiles[0] === 72
  && B.BLOCKS[B.FURNACE_LIT_NX].tiles[1] === 72 && B.BLOCKS[B.FURNACE_LIT_NZ].tiles[5] === 72, 'lit mouth tile follows facing');
// —— 双格床（C02）：头/脚 × 4 朝向，破坏任一半掉一个床 ——
for (let f = 0; f < 4; f++) for (const head of [false, true]) {
  const id = B.bedOf(f, head);
  check(B.bedFacingOf(id) === f, 'bed facing roundtrip ' + f + '/' + head);
  check(B.bedIsHead(id) === head, 'bed half roundtrip ' + f + '/' + head);
  check(B.isBed(id) && B.BLOCKS[id].drop === B.BED, 'bed id recognized and drops one bed ' + f + '/' + head);
}
check(B.isBed(B.BED) && !B.isBed(B.WOOL_RED), 'isBed covers head and foot ids only');
check(B.BED_DIR[0].join() === '0,1' && B.BED_DIR[1].join() === '1,0'
  && B.BED_DIR[2].join() === '0,-1' && B.BED_DIR[3].join() === '-1,0', 'bed direction table');
check(B.bedFacingFromDir(0.2, 1) === 0 && B.bedFacingFromDir(1, 0.1) === 1
  && B.bedFacingFromDir(0, -1) === 2 && B.bedFacingFromDir(-1, 0) === 3, 'bed facing from look direction');
check(B.BLOCKS[B.BED_HEAD].tiles[2] === 61 && B.BLOCKS[B.BED_PX].tiles[2] === 73, 'head keeps pillow tile, foot uses plain tile');
// —— 食物循环：饥饿值 / 饱和度数值对齐官方 Food/table 与 Hunger 词条 ——
check(B.EAT_SECONDS === 1.6, 'eat duration is 1.6s (32 ticks at 20 tps)');
check(tool(B.IT_APPLE).food === 4 && tool(B.IT_APPLE).sat === 2.4, 'apple restores 4 hunger / 2.4 saturation');
check(tool(B.IT_BREAD).food === 5 && tool(B.IT_BREAD).sat === 6, 'bread restores 5 hunger / 6 saturation');
check(tool(B.IT_PORKCHOP).food === 8 && tool(B.IT_PORKCHOP).sat === 12.8, 'cooked porkchop restores 8 hunger / 12.8 saturation');
check(tool(B.IT_STEAK).food === 8 && tool(B.IT_STEAK).sat === 12.8, 'steak restores 8 hunger / 12.8 saturation');
check(tool(B.IT_CARROT).food === 3 && tool(B.IT_CARROT).sat === 3.6, 'carrot restores 3 hunger / 3.6 saturation');
check(tool(B.IT_COD).food === 2 && tool(B.IT_COD).sat === 0.4, 'raw cod restores 2 hunger / 0.4 saturation');
check(tool(B.IT_COD_COOKED).food === 5 && tool(B.IT_COD_COOKED).sat === 6, 'cooked cod restores 5 hunger / 6 saturation');
check(tool(B.IT_FLESH).food === 4 && tool(B.IT_FLESH).sat === 0.8, 'rotten flesh restores 4 hunger / 0.8 saturation');
check(tool(B.IT_PORK_RAW).sat === 1.8 && tool(B.IT_BEEF_RAW).sat === 1.8, 'raw meat restores 1.8 saturation');
check(tool(B.IT_GAPPLE).food === 4 && tool(B.IT_GAPPLE).sat === 9.6 && tool(B.IT_GAPPLE).alwaysEdible === true,
  'golden apple restores 4 hunger / 9.6 saturation and is edible at full hunger');
for (const id of [B.IT_APPLE, B.IT_BREAD, B.IT_PORKCHOP, B.IT_STEAK, B.IT_CARROT, B.IT_COD, B.IT_COD_COOKED, B.IT_FLESH, B.IT_PORK_RAW, B.IT_BEEF_RAW, B.IT_GAPPLE])
  check(tool(id).food !== undefined && tool(id).sat !== undefined, 'food item ' + id + ' carries both hunger and saturation');
// 进食结算：饱和度上限 = 饥饿值，溢出部分丢弃（官方 Hunger）
const fedFull = B.applyFood(19, 2, tool(B.IT_BREAD));
check(fedFull.hunger === 20 && fedFull.saturation === 8, 'bread at hunger 19 clamps hunger to 20, saturation 2 -> 8');
const fedCap = B.applyFood(8, 0, tool(B.IT_GAPPLE));
check(fedCap.hunger === 12 && fedCap.saturation === 9.6, 'golden apple at hunger 8 keeps saturation under the new hunger cap');
const fedOver = B.applyFood(20, 20, tool(B.IT_STEAK));
check(fedOver.hunger === 20 && fedOver.saturation === 20, 'eating at full hunger wastes both hunger and saturation');
// 进食效果掷骰（官方 Food：生鸡肉 30% 饥饿、腐肉 80% 饥饿、毒马铃薯 60% 中毒 4s、金苹果再生 II + 吸收）
const roll = (id: number, r: number) => B.rollFoodEffects(tool(id), () => r);
check(roll(B.IT_CHICKEN_RAW, 0.1).length === 1 && roll(B.IT_CHICKEN_RAW, 0.5).length === 0, 'raw chicken 30% hunger effect');
check(roll(B.IT_FLESH, 0.7).length === 1 && roll(B.IT_FLESH, 0.9).length === 0, 'rotten flesh 80% hunger effect');
check(roll(B.IT_POISONOUS_POTATO, 0.5)[0]?.id === 'poison' && roll(B.IT_POISONOUS_POTATO, 0.5)[0]?.seconds === 4,
  'poisonous potato 60% poison for 4s');
check(roll(B.IT_POISONOUS_POTATO, 0.7).length === 0, 'poisonous potato can roll no effect');
const gappleFx = roll(B.IT_GAPPLE, 0.99);
check(gappleFx.length === 2 && gappleFx[0].id === 'regeneration' && gappleFx[0].amp === 1 && gappleFx[0].seconds === 5,
  'golden apple always grants regeneration II for 5s');
check(gappleFx[1].id === 'absorption' && gappleFx[1].amp === 0 && gappleFx[1].seconds === 120,
  'golden apple always grants absorption I for 120s');
check(tool(B.IT_CHICKEN_COOKED).effects === undefined && tool(B.IT_MUTTON_COOKED).effects === undefined,
  'cooked food has no effects');

check(!B.SOLID[B.LAVA], 'lava is not a solid collision cube');
for (const [id, block] of Object.entries(B.BLOCKS)) {
  check(block.tiles.length === 6, id + ' has six face mappings');
  for (const t of block.tiles) {
    const [u0,v0,u1,v1] = tileUV(t);
    check(t >= 0 && t < ATLAS_COLS * ATLAS_ROWS && u0 < u1 && v0 < v1 && u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1, id + ' atlas bounds');
  }
}
for (let tile=0;tile<ATLAS_COLS*ATLAS_ROWS;tile++) {
  const x=tile%ATLAS_COLS,y=(ATLAS_ROWS-1)-Math.floor(tile/ATLAS_COLS);
  const origins=quadTileOrigins([x,y,x+16,y,x+16,y+80,x,y+80]);
  for (let k=0;k<8;k+=2) check(origins[k]===x && origins[k+1]===y, 'long quad keeps tile '+tile);
  // Sample a fragment many blocks into a merged rectangle; tile stays fixed.
  const u=(origins[0]+0.25+0.5*0.5)/ATLAS_COLS, v=(origins[1]+0.25+0.5*0.5)/ATLAS_ROWS;
  check(Math.floor(u*ATLAS_COLS)+(ATLAS_ROWS-1-Math.floor(v*ATLAS_ROWS))*ATLAS_COLS===tile,'fragment maps to original tile '+tile);
}
// —— 战斗：官方 attack speed、蓄力曲线、视线门禁与生物掉落（Zombie / Skeleton / Attack cooldown）——
const swordD = M.attackStats(B.ITEMS[B.IT_SWORD_D]);
check(Math.abs(swordD.cooldown - 1 / 1.6) < 1e-9, 'diamond sword cooldown = 1/1.6');
check(Math.abs(M.attackStats(B.ITEMS[B.IT_AXE_I]).cooldown - 1 / 0.9) < 1e-9, 'iron axe cooldown = 1/0.9');
check(Math.abs(M.attackStats(B.ITEMS[B.IT_PICK_D]).cooldown - 1 / 1.2) < 1e-9, 'pickaxe cooldown = 1/1.2');
check(Math.abs(M.attackStats(null).cooldown - 0.25) < 1e-9, 'bare hand cooldown = 0.25s');
check(M.attackStats(null).damage === 1, 'bare hand damage = 1');
check(Math.abs(M.chargeScale(0) - 0.2) < 1e-9 && Math.abs(M.chargeScale(0.5) - 0.4) < 1e-9 && Math.abs(M.chargeScale(1) - 1) < 1e-9, 'charge curve 0.2 + 0.8c^2');
check(M.chargeProgress(0, 0.625) < 0.1 && M.chargeProgress(10, 0.625) === 1, 'charge progress clamps to 1');
check(M.meleeHitAllowed(1.5, 0, true) && !M.meleeHitAllowed(1.5, 0, false), 'zombie melee needs line of sight');
check(!M.meleeHitAllowed(2.2, 0, true) && !M.meleeHitAllowed(1, 2.5, true), 'zombie melee reach and height limits');
check(M.canShoot(14, true) && !M.canShoot(14, false) && !M.canShoot(16, true), 'skeleton needs LOS and 15 blocks');
// 掉落：官方默认掉落（牛 生牛肉1-3+皮革0-2 / 猪 生猪排1-3 / 鸡 生鸡肉1+羽毛0-2 / 羊 生羊肉1-2+羊毛）
const cowLow = M.mobDrops('cow', () => 0), cowHigh = M.mobDrops('cow', () => 0.999);
check(cowLow[0].type === B.IT_BEEF_RAW && cowLow[0].count === 1 && cowHigh[0].count === 3, 'cow drops 1-3 raw beef');
check(cowLow.length === 1 && cowHigh.length === 2 && cowHigh[1].type === B.IT_LEATHER, 'cow leather rolls 0-2 (0 omitted)');
check(cowHigh[1].type === B.IT_LEATHER && cowHigh[1].count === 2, 'cow drops 0-2 leather');
check(M.mobDrops('pig', () => 0)[0].type === B.IT_PORK_RAW, 'pig drops raw porkchop');
const chickLow = M.mobDrops('chicken', () => 0);
check(chickLow[0].type === B.IT_CHICKEN_RAW && chickLow[0].count === 1, 'chicken drops exactly 1 raw chicken');
check(chickLow.length === 1 && M.mobDrops('chicken', () => 0.999)[1].type === B.IT_FEATHER
  && M.mobDrops('chicken', () => 0.999)[1].count === 2, 'chicken drops 0-2 feathers');
const sheepLow = M.mobDrops('sheep', () => 0), sheepHigh = M.mobDrops('sheep', () => 0.999);
check(sheepLow[0].type === B.IT_MUTTON_RAW && sheepLow[0].count === 1 && sheepHigh[0].count === 2, 'sheep drops 1-2 raw mutton');
check(sheepLow[1].type === B.WOOL_WHITE && sheepLow[1].count === 1, 'unsheared sheep drops 1 wool');
check(M.mobDrops('sheep', () => 0.5, false, true).every(d => d.type !== B.WOOL_WHITE), 'sheared sheep drops no wool');
// 烧死掉熟肉（官方：死于火焰掉熟肉）
check(M.mobDrops('cow', () => 0, true)[0].type === B.IT_STEAK, 'burned cow drops steak');
check(M.mobDrops('pig', () => 0, true)[0].type === B.IT_PORKCHOP, 'burned pig drops cooked porkchop');
check(M.mobDrops('chicken', () => 0, true)[0].type === B.IT_CHICKEN_COOKED, 'burned chicken drops cooked chicken');
check(M.mobDrops('sheep', () => 0, true)[0].type === B.IT_MUTTON_COOKED, 'burned sheep drops cooked mutton');
check(M.mobDrops('zombie', () => 0.999)[0].count === 2, 'zombie drops 0-2 rotten flesh');
check(M.mobDrops('skeleton', () => 0).length === 0, 'skeleton can drop nothing');
const skelDrops = M.mobDrops('skeleton', () => 0.999);
check(skelDrops.length === 2 && skelDrops[0].type === B.IT_BONE && skelDrops[1].type === B.IT_ARROW, 'skeleton drops bones and arrows');
check(M.mobDrops('villager', () => 0.5).length === 0, 'villager drops nothing');
check(M.mobBody('zombie').w > 0 && M.mobBody('cow').w > M.mobBody('chicken').w, 'mob body widths ordered');
// —— A* 寻路（pathfind.ts 纯函数）：平地直连、绕墙、封闭无路、不可站立目标、预算耗尽 ——
{
  const flat = (x: number, y: number, z: number) => y === 0 && x >= -6 && x <= 6 && z >= -6 && z <= 6;
  const straight = P.findPath(flat, { x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 4 });
  check(!!straight && straight.length > 0, 'path exists on flat ground');
  check(straight!.at(-1)!.x === 4 && straight!.at(-1)!.z === 4, 'path ends at goal');
  check(straight!.length <= 6, 'diagonal moves keep the path short');
  // 竖直一堵墙（x=2 整列，2 格高）：必须绕到 z 两端之外
  const walled = (x: number, y: number, z: number) => flat(x, y, z) && !(x === 2 && Math.abs(z) <= 1);
  const around = P.findPath(walled, { x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 });
  check(!!around && around!.every(n => !(n.x === 2 && Math.abs(n.z) <= 1)), 'path routes around a wall');
  check(!!around && around!.at(-1)!.x === 4, 'detour still reaches the goal');
  // 目标四周封死 → 无路
  const boxed = (x: number, y: number, z: number) => flat(x, y, z) && !(x === 4 && Math.abs(z) <= 1);
  check(P.findPath(boxed, { x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }) === null, 'no path through a closed wall');
  check(P.findPath(flat, { x: 0, y: 0, z: 0 }, { x: 0, y: 5, z: 0 }) === null, 'unreachable goal returns null');
  check(P.findPath(flat, { x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 4 }, 1) === null, 'node budget exhaustion returns null');
  check(P.findPath(flat, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })?.length === 0, 'same start and goal yields empty path');
  // 上跳 1 格与下落 3 格都在邻居范围内
  const step = (x: number, y: number, z: number) => y >= 0 && y <= 1 && x >= 0 && x <= 2 && z === 0;
  const climb = P.findPath(step, { x: 0, y: 0, z: 0 }, { x: 2, y: 1, z: 0 });
  check(!!climb && climb!.at(-1)!.y === 1, 'one-block step up is pathable');
}
// 剪羊毛：官方 1-3 个、剪后 60-120s 长回
check(M.shearWool(() => 0) === 1 && M.shearWool(() => 0.999) === 3, 'shearing yields 1-3 wool');
const graze = M.grazeDelay(() => 0.5);
check(graze >= M.GRAZE_MIN && graze <= M.GRAZE_MAX, 'sheared sheep re-grazes within 6-16 seconds');
// 新食物数值（官方 Template:Food table）
check(tool(B.IT_MUTTON_RAW).food === 2 && tool(B.IT_MUTTON_RAW).sat === 1.2, 'raw mutton restores 2 hunger / 1.2 saturation');
check(tool(B.IT_MUTTON_COOKED).food === 6 && tool(B.IT_MUTTON_COOKED).sat === 9.6, 'cooked mutton restores 6 hunger / 9.6 saturation');
check(tool(B.IT_CHICKEN_RAW).food === 2 && tool(B.IT_CHICKEN_RAW).sat === 1.2, 'raw chicken restores 2 hunger / 1.2 saturation');
check(tool(B.IT_CHICKEN_COOKED).food === 6 && tool(B.IT_CHICKEN_COOKED).sat === 7.2, 'cooked chicken restores 6 hunger / 7.2 saturation');
check(tool(B.IT_LEATHER).food === undefined && tool(B.IT_LEATHER).maxStack !== 1, 'leather is a stackable material, not food');

/* ============ 护甲（官方 Armor 词条） ============ */
// 护甲点数（件）与全套总和：皮革 7 / 金 11 / 铁 15 / 钻石 20
check(tool(B.IT_LEATHER_HELMET).armor === 1 && tool(B.IT_LEATHER_CHESTPLATE).armor === 3
  && tool(B.IT_LEATHER_LEGGINGS).armor === 2 && tool(B.IT_LEATHER_BOOTS).armor === 1, 'leather set = 1/3/2/1 armor points');
check(tool(B.IT_HELMET).armor === 2 && tool(B.IT_CHESTPLATE).armor === 6
  && tool(B.IT_IRON_LEGGINGS).armor === 5 && tool(B.IT_IRON_BOOTS).armor === 2, 'iron set = 2/6/5/2 armor points');
check(tool(B.IT_GOLD_HELMET).armor === 2 && tool(B.IT_GOLD_CHESTPLATE).armor === 5
  && tool(B.IT_GOLD_LEGGINGS).armor === 3 && tool(B.IT_GOLD_BOOTS).armor === 1, 'golden set = 2/5/3/1 armor points');
check(tool(B.IT_DIAMOND_HELMET).armor === 3 && tool(B.IT_DIAMOND_CHESTPLATE).armor === 8
  && tool(B.IT_DIAMOND_LEGGINGS).armor === 6 && tool(B.IT_DIAMOND_BOOTS).armor === 3, 'diamond set = 3/8/6/3 armor points');
check(tool(B.IT_DIAMOND_HELMET).tough === 2 && tool(B.IT_HELMET).tough === undefined, 'only diamond armor has toughness');
// 耐久（官方 Armor 统计表）
check(tool(B.IT_LEATHER_HELMET).durability === 55 && tool(B.IT_LEATHER_CHESTPLATE).durability === 80
  && tool(B.IT_LEATHER_LEGGINGS).durability === 75 && tool(B.IT_LEATHER_BOOTS).durability === 65, 'leather durability 55/80/75/65');
check(tool(B.IT_HELMET).durability === 165 && tool(B.IT_CHESTPLATE).durability === 240
  && tool(B.IT_IRON_LEGGINGS).durability === 225 && tool(B.IT_IRON_BOOTS).durability === 195, 'iron durability 165/240/225/195');
check(tool(B.IT_GOLD_HELMET).durability === 77 && tool(B.IT_GOLD_CHESTPLATE).durability === 112
  && tool(B.IT_GOLD_LEGGINGS).durability === 105 && tool(B.IT_GOLD_BOOTS).durability === 91, 'golden durability 77/112/105/91');
check(tool(B.IT_DIAMOND_HELMET).durability === 363 && tool(B.IT_DIAMOND_CHESTPLATE).durability === 528
  && tool(B.IT_DIAMOND_LEGGINGS).durability === 495 && tool(B.IT_DIAMOND_BOOTS).durability === 429, 'diamond durability 363/528/495/429');
// 装备槽匹配（头 0 / 胸 1 / 腿 2 / 脚 3）
check(A.armorSlotOf(B.IT_DIAMOND_HELMET) === 0 && A.armorSlotOf(B.IT_LEATHER_CHESTPLATE) === 1
  && A.armorSlotOf(B.IT_IRON_LEGGINGS) === 2 && A.armorSlotOf(B.IT_GOLD_BOOTS) === 3, 'armor pieces map to the four slots');
check(A.armorSlotOf(B.IT_SWORD_I) === -1 && !A.isArmor(B.IT_APPLE), 'non-armor items have no armor slot');
// 减伤公式：min(20, max(armor/5, armor − 4d/(t+8))) / 25
check(A.armorReduction(5, 0, 0) === 0, 'no armor means no reduction');
check(Math.abs(A.armorReduction(1, 20, 0) - 0.78) < 1e-9, '20 armor vs 1 damage = 78% (toughness 0)');
check(Math.abs(A.armorReduction(8, 20, 8) - 0.72) < 1e-9, '20 armor + 8 toughness vs 8 damage = 72%');
check(Math.abs(A.armorReduction(100, 20, 0) - 0.16) < 1e-9, 'huge damage falls back to the armor/5 floor');
check(A.armorReduction(8, 20, 8) > A.armorReduction(8, 20, 0), 'toughness slows the reduction decay');
check(A.damageAfterArmor(8, 20, 8) === 2.2, 'damage after armor keeps 0.1 precision');
// 耐久消耗：每 4 点伤害 1 点，最低 1
check(A.armorDurabilityCost(1) === 1 && A.armorDurabilityCost(4) === 1
  && A.armorDurabilityCost(8) === 2 && A.armorDurabilityCost(15) === 3, 'armor loses 1 durability per 4 damage (min 1)');
// 溺水与饥饿不被护甲减免
check(!A.armorApplies('causeDrown') && !A.armorApplies('causeStarve')
  && A.armorApplies('causeZombie') && A.armorApplies('causeFall'), 'armor does not block drowning/starvation');

/* ============ 繁殖（官方 Breeding） ============ */
check(M.isBreedFood('cow', B.IT_WHEAT) && !M.isBreedFood('cow', B.IT_CARROT), 'cows breed with wheat only');
check(M.isBreedFood('sheep', B.IT_WHEAT), 'sheep breed with wheat');
check(M.isBreedFood('pig', B.IT_CARROT) && M.isBreedFood('pig', B.IT_POTATO) && !M.isBreedFood('pig', B.IT_WHEAT), 'pigs eat carrots/potatoes');
check(M.isBreedFood('chicken', B.IT_SEEDS) && !M.isBreedFood('chicken', B.IT_WHEAT), 'chickens eat seeds');
check(!M.isBreedFood('zombie', B.IT_WHEAT), 'hostile mobs have no breeding food');
check(M.canEnterLove('cow', 0, false) && !M.canEnterLove('cow', 10, false) && !M.canEnterLove('zombie', 0, true), 'love requires cooldown over and a passive mob');
check(M.canPair({ type: 'cow', loveT: 5 }, { type: 'cow', loveT: 5 }, 7), 'same-type pair in love within 8 blocks');
check(!M.canPair({ type: 'cow', loveT: 5 }, { type: 'pig', loveT: 5 }, 7), 'different species cannot pair');
check(!M.canPair({ type: 'cow', loveT: 5 }, { type: 'cow', loveT: 0 }, 7), 'one-sided love does not breed');
check(!M.canPair({ type: 'cow', loveT: 5 }, { type: 'cow', loveT: 5 }, 9), 'pairing needs to be within 8 blocks');
check(M.LOVE_SECONDS === 30 && M.BREED_COOLDOWN === 300 && M.BABY_GROW_SECONDS === 1200 && M.BABY_SCALE === 0.5, 'breeding timings match vanilla');

/* ============ 经验与等级（官方 Experience / Smelting） ============ */
// 升级所需：0–15 级 2L+7、16–30 级 5L−38、31+ 级 9L−158
check(X.xpToNext(0) === 7 && X.xpToNext(15) === 37, 'level cost 2L+7 for levels 0-15');
check(X.xpToNext(16) === 42 && X.xpToNext(30) === 112, 'level cost 5L-38 for levels 16-30');
check(X.xpToNext(31) === 121 && X.xpToNext(40) === 202, 'level cost 9L-158 for levels 31+');
// 累计：0–16 级 L²+6L、17–31 级 2.5L²−40.5L+360、32+ 级 4.5L²−162.5L+2220
check(X.xpForLevel(0) === 0 && X.xpForLevel(1) === 7 && X.xpForLevel(16) === 352, 'cumulative xp levels 0-16');
check(X.xpForLevel(17) === 394 && X.xpForLevel(31) === 1507, 'cumulative xp levels 17-31');
check(X.xpForLevel(32) === 1628 && X.xpForLevel(40) === 2920, 'cumulative xp levels 32+');
// 反解与累计必须互为逆：到级边界正好升级，边界前 1 点仍是上一级
for (let L = 0; L <= 40; L++) {
  check(X.levelFromXp(X.xpForLevel(L)) === L, 'levelFromXp at boundary ' + L);
  if (L > 0) check(X.levelFromXp(X.xpForLevel(L) - 1) === L - 1, 'levelFromXp just below level ' + L);
}
check(X.levelFromXp(0) === 0 && X.levelFromXp(-5) === 0, 'no xp is level 0');
{
  const p = X.levelProgress(X.xpForLevel(12) + 5);
  check(p.level === 12 && p.into === 5 && p.need === X.xpToNext(12), 'level progress reports into/need');
}
// 死亡掉落 7×等级，上限 100
check(X.xpDeathDrop(0) === 0 && X.xpDeathDrop(5) === 35 && X.xpDeathDrop(14) === 98, 'death drops 7 per level');
check(X.xpDeathDrop(15) === 100 && X.xpDeathDrop(60) === 100, 'death drop caps at 100 points');
// 挖矿经验：煤矿 0–2、钻石/绿宝石矿 3–7，铁/金/铜矿挖矿不给经验
check(X.blockXp(B.COAL_ORE, () => 0) === 0 && X.blockXp(B.COAL_ORE, () => 0.999) === 2, 'coal ore gives 0-2 xp');
check(X.blockXp(B.DIAMOND_ORE, () => 0) === 3 && X.blockXp(B.DIAMOND_ORE, () => 0.999) === 7, 'diamond ore gives 3-7 xp');
check(X.blockXp(B.EMERALD_ORE, () => 0) === 3 && X.blockXp(B.EMERALD_ORE, () => 0.999) === 7, 'emerald ore gives 3-7 xp');
check(X.blockXp(B.IRON_ORE) === 0 && X.blockXp(B.GOLD_ORE) === 0 && X.blockXp(B.COPPER_ORE) === 0,
  'iron/gold/copper ore give xp when smelted, not mined');
check(X.blockXp(B.STONE) === 0 && X.blockXp(B.COBBLE) === 0, 'plain blocks give no xp');
// 击杀经验：敌对 5、被动 1–3、幼崽 0
check(X.mobXp('zombie') === 5 && X.mobXp('skeleton') === 5, 'hostile mobs give 5 xp');
check(X.mobXp('cow', false, () => 0) === 1 && X.mobXp('cow', false, () => 0.999) === 3, 'passive mobs give 1-3 xp');
check(X.mobXp('cow', true) === 0 && X.mobXp('zombie', true) === 0, 'baby animals give no xp');
// 熔炼经验：矿物→锭 0.7/1.0、食物 0.35、其它 0.1
check(X.smeltXp(B.IT_RAW_IRON) === 0.7 && X.smeltXp(B.IT_IRON_INGOT) === 0 && X.smeltXp(B.IRON_ORE) === 0.7,
  'iron smelting gives 0.7 xp');
check(X.smeltXp(B.GOLD_ORE) === 1 && X.smeltXp(B.IT_RAW_GOLD) === 1, 'gold smelting gives 1.0 xp');
check(X.smeltXp(B.SAND) === 0.1 && X.smeltXp(B.COBBLE) === 0.1, 'glass/stone smelting gives 0.1 xp');
check(X.smeltXp(B.IT_BEEF_RAW) === 0.35 && X.smeltXp(B.IT_POTATO) === 0.35, 'cooking food gives 0.35 xp');
// 小数经验累加器：10 次 0.1 正好 1 点
X.setXpTotal(0);
let acc = 0;
for (let i = 0; i < 10; i++) acc += X.addXp(0.1);
check(acc === 1 && X.xpTotal === 1, 'fractional smelting xp accumulates to whole points');
check(X.addXp(0) === 0 && X.addXp(-3) === 0, 'non-positive xp is ignored');
X.setXpTotal(0);

// —— 附魔（官方 Enchanting：书架之力、3 个选项、等级消耗 1/2/3、附魔能力与效果公式）——
check(E.enchantabilityOf(B.IT_PICK_W) === 15 && E.enchantabilityOf(B.IT_PICK_S) === 5, 'wood 15 / stone 5 enchantability');
check(E.enchantabilityOf(B.IT_PICK_I) === 14 && E.enchantabilityOf(B.IT_PICK_D) === 10, 'iron 14 / diamond 10 enchantability');
check(E.enchantabilityOf(B.IT_PICK_G) === 22, 'gold 22 enchantability');
check(E.enchantabilityOf(B.IT_LEATHER_HELMET) === 15 && E.enchantabilityOf(B.IT_HELMET) === 9, 'leather 15 / iron armor 9');
check(E.enchantabilityOf(B.IT_GOLD_CHESTPLATE) === 25 && E.enchantabilityOf(B.IT_DIAMOND_CHESTPLATE) === 10, 'gold 25 / diamond armor 10');
check(E.isEnchantable(B.IT_PICK_D) && !E.isEnchantable(B.IT_APPLE) && !E.isEnchantable(B.STONE), 'only tools/armor are enchantable');
check(E.lapisCost(0) === 1 && E.lapisCost(1) === 2 && E.lapisCost(2) === 3, 'lapis cost is 1/2/3 per slot');
check(E.enchantLevelForCost(E.ENCH_SHARPNESS, 11) === 1 && E.enchantLevelForCost(E.ENCH_SHARPNESS, 45) === 5
  && E.enchantLevelForCost(E.ENCH_SHARPNESS, 66) === 0, 'sharpness cost ranges I..V');
check(E.enchantLevelForCost(E.ENCH_EFFICIENCY, 41) === 5 && E.enchantLevelForCost(E.ENCH_PROTECTION, 29) === 4
  && E.enchantLevelForCost(E.ENCH_UNBREAKING, 71) === 3, 'efficiency/protection/unbreaking cost ranges');
check(E.bookshelfPower(0) === 0 && E.bookshelfPower(15) === 15 && E.bookshelfPower(40) === 15, 'bookshelf power caps at 15');
const noShelf = E.rollOffers(B.IT_PICK_D, 0, () => 0.5);
const fullShelf = E.rollOffers(B.IT_PICK_D, 15, () => 0.5);
check(noShelf.length === 3 && noShelf.every((o, i) => o.lapis === i + 1), 'always three offers with lapis 1/2/3');
check(noShelf.map(o => o.cost).join() === '1,4,5' && fullShelf.map(o => o.cost).join() === '6,14,30',
  'slot costs follow the official 1/3, 2/3+1, max(base, 2*bookshelves) rules');
check(fullShelf[2].cost === 30 && fullShelf[2].power === 30, 'third offer is fixed at 30 levels with 15 bookshelves');
check(fullShelf[0].power >= 1 && fullShelf[0].power <= fullShelf[2].power, 'first offer is the weakest');
check(fullShelf.every(o => o.enchants.length > 0), 'diamond pickaxe always gets at least one enchantment');
check(fullShelf.every(o => o.enchants.every(e => e.level >= 1 && e.level <= (E.enchantDef(e.id)?.max ?? 0))), 'enchantment levels clamp to max');
check(fullShelf.every(o => o.enchants.every(e => E.enchantDef(e.id)!.kinds.includes('pick'))), 'pickaxe only rolls pickaxe enchantments');
const armorOffers = E.rollOffers(B.IT_DIAMOND_CHESTPLATE, 15, () => 0.4);
// 护甲池（Day15+24 扩展）：保护系四种（互斥）+ 耐久；摔落缓冲只给靴、水下呼吸只给头盔
const ARMOR_ENCH = new Set([E.ENCH_PROTECTION, E.ENCH_PROTECTION_F, E.ENCH_PROTECTION_B, E.ENCH_PROTECTION_P, E.ENCH_UNBREAKING, E.ENCH_FEATHER_FALL, E.ENCH_RESPIRATION]);
check(armorOffers.every(o => o.enchants.every(e => ARMOR_ENCH.has(e.id))), 'armor only rolls armor enchantments');
check(armorOffers.every(o => o.enchants.filter(e => [E.ENCH_PROTECTION, E.ENCH_PROTECTION_F, E.ENCH_PROTECTION_B, E.ENCH_PROTECTION_P].includes(e.id)).length <= 1),
  'protection family is mutually exclusive');
const plain = E.rollOffers(B.IT_APPLE, 15, () => 0.5);
check(plain.every(o => o.enchants.length === 0), 'non-enchantable items get empty offers');
// 附魔写入：夹到上限、只升不降、同物品判定
const pick: import('../src/types').ItemStack = { type: B.IT_PICK_D, count: 1, dur: 1561 };
check(E.setEnchant(pick, E.ENCH_EFFICIENCY, 3) && E.enchLevelOf(pick, E.ENCH_EFFICIENCY) === 3, 'set enchant level 3');
check(!E.setEnchant(pick, E.ENCH_EFFICIENCY, 2), 'lower level never overwrites');
check(E.setEnchant(pick, E.ENCH_EFFICIENCY, 9) && E.enchLevelOf(pick, E.ENCH_EFFICIENCY) === 5, 'level clamps to max 5');
check(pick.ench!.length === 2, 'enchantment stored as flat pairs');
check(E.sameItem(pick, { type: B.IT_PICK_D, count: 1, dur: 1561, ench: [E.ENCH_EFFICIENCY, 5] }), 'same item with same enchants');
check(!E.sameItem(pick, { type: B.IT_PICK_D, count: 1, dur: 1561 }), 'plain pickaxe is a different stack');
check(E.enchantLabel([{ id: E.ENCH_EFFICIENCY, level: 3 }]) === '效率 III', 'enchantment label roman numeral');
check(E.enchantLabel([{ id: E.ENCH_SHARPNESS, level: 5 }], true) === 'Sharpness V', 'english enchantment label');
// 效果公式：效率 1+L²、锋利 0.5L+0.5、保护 4%/级上限 80%、耐久 1/(L+1)
check(E.efficiencyMultiplier(0) === 1 && E.efficiencyMultiplier(3) === 10, 'efficiency speed 1 + L^2');
check(E.sharpnessBonus(0) === 0 && E.sharpnessBonus(1) === 1 && E.sharpnessBonus(5) === 3, 'sharpness 1 + 0.5*(L-1)');
check(Math.abs(E.protectionMultiplier([4, 4, 4, 4]) - 0.36) < 1e-9, 'protection IV on four pieces = 64% reduction');
check(Math.abs(E.protectionMultiplier([5, 5, 5, 5]) - 0.2) < 1e-9, 'protection reduction caps at 80%');
check(E.unbreakingSave(0, () => 0) === false, 'no unbreaking without the enchantment');
check(E.unbreakingSave(1, () => 0.4) && !E.unbreakingSave(1, () => 0.6), 'unbreaking I saves 50%');
check(!E.unbreakingSave(3, () => 0.8), 'unbreaking III saves 75%');
// 效率附魔只对正确工具加速
check(miningSeconds(B.STONE, tool(B.IT_PICK_D), false, false, E.efficiencyMultiplier(3))
  < miningSeconds(B.STONE, tool(B.IT_PICK_D)) / 5, 'efficiency V speeds up the right tool');
check(miningSeconds(B.STONE, tool(B.IT_APPLE), false, false, E.efficiencyMultiplier(5))
  === miningSeconds(B.STONE, tool(B.IT_APPLE)), 'efficiency does not help the wrong tool');
// 等级消耗：保留本级进度
X.setXpTotal(X.xpForLevel(10) + 5);
check(X.spendLevels(3) && X.xpLevel() === 7, 'spending 3 levels drops 10 -> 7');
check(X.levelProgress(X.xpTotal).into === 5, 'progress inside the level is preserved');
X.setXpTotal(X.xpForLevel(2));
check(!X.spendLevels(3) && X.xpLevel() === 2, 'not enough levels refuses to spend');
X.setXpTotal(0);

_setFantasyWorld(false);
check(crystalCenter(0,0) === null && ringCenter(0,0) === null,'natural world has no fantasy landmarks');
const cx=Math.floor(SPAWN.x/16),cz=Math.floor(SPAWN.z/16);
const natural=genChunkData(cx,cz);
check(Buffer.from(natural).equals(Buffer.from(genChunkData(cx,cz))),'natural generation deterministic');
check(!natural.includes(B.DIAMOND_BLOCK) && !natural.includes(B.GOLD_BLOCK),'natural spawn has no precious-metal altar');
_setFantasyWorld(true);
check(!Buffer.from(natural).equals(Buffer.from(genChunkData(cx,cz))),'legacy sanctuary remains in fantasy world');
// —— D62 酿造：官方酿造树、时长与燃料 ——
{
  check(BR.BREW_SECONDS === 20 && BR.BREW_FUEL_USES === 20, 'brewing takes 20s and 1 blaze powder fuels 20 brews');
  check(BR.BREW_RECIPES.length === 7, `7 brewing recipes (got ${BR.BREW_RECIPES.length})`);
  check(BR.brewResultOf(B.IT_WATER_BOTTLE, B.IT_NETHER_WART) === B.IT_POTION_AWKWARD, 'water bottle + nether wart -> awkward');
  const effects: Array<[number, number]> = [
    [B.IT_SUGAR, B.IT_POTION_SPEED], [B.IT_MELON_SLICE, B.IT_POTION_HEAL],
    [B.IT_GOLDEN_CARROT, B.IT_POTION_REGEN], [B.IT_BLAZE_POWDER, B.IT_POTION_STRENGTH],
    [B.IT_FLESH, B.IT_POTION_POISON],
  ];
  for (const [ing, out] of effects) {
    check(BR.brewResultOf(B.IT_POTION_AWKWARD, ing) === out, `awkward + ${ing} -> ${out}`);
  }
  check(BR.brewResultOf(B.IT_POTION_POISON, B.IT_GUNPOWDER) === B.IT_SPLASH_POISON, 'poison + gunpowder -> splash poison');
  check(BR.brewResultOf(B.IT_WATER_BOTTLE, B.IT_SUGAR) === null, 'sugar on plain water bottle does nothing');
  check(BR.brewResultOf(B.IT_POTION_HEAL, B.IT_NETHER_WART) === null, 'nether wart on a finished potion does nothing');
  check(BR.isBrewIngredient(B.IT_NETHER_WART) && !BR.isBrewIngredient(B.IT_BREAD), 'ingredient whitelist');
  check(BR.BOTTLE_ITEMS.has(B.IT_WATER_BOTTLE) && BR.BOTTLE_ITEMS.has(B.IT_POTION_AWKWARD)
    && !BR.BOTTLE_ITEMS.has(B.IT_BREAD), 'bottle slot accepts bottles and potions only');
  // 瓶位筛选：只对能反应的瓶位生效（其余瓶不消耗、不变质）
  const slots = [{ type: B.IT_WATER_BOTTLE }, { type: B.IT_POTION_HEAL }, null];
  const act = BR.brewActiveSlots(slots, B.IT_NETHER_WART);
  check(act.length === 1 && act[0] === 0, 'only the water bottle reacts to nether wart');
  // 新物品注册与药水数值（官方剧毒 I 0:45）
  const poison = B.ITEMS[B.IT_POTION_POISON];
  check(!!poison && poison.effects?.[0]?.id === 'poison' && poison.effects[0].seconds === 45 && poison.maxStack === 1,
    'potion of poison: 0:45 poison I, stack 1');
  check(!!B.ITEMS[B.IT_NETHER_WART] && !!B.ITEMS[B.IT_BLAZE_POWDER] && !!B.ITEMS[B.IT_POTION_AWKWARD],
    'brewing items registered (nether wart / blaze powder / awkward potion)');
}
// —— P0 回归（D62）：ID > 255 的物品必须能通过槽位校验并往返（旧实现写死 255 → 整档被判损坏）——
{
  for (const t of [274, 282, 291, 294, 305, 308]) {
    const enc = SD.serializeSlot({ type: t, count: 1 });
    const dec = SD.deserializeSlot(enc);
    check(!!dec && dec.type === t && dec.count === 1, `slot roundtrip keeps item id ${t} (> 255)`);
  }
  check(SD.deserializeSlot([1000, 1]) === null, 'ids above the slot bound are still rejected');
  check(SD.deserializeSlot([1, 0]) === null, 'count 0 rejected');
}
console.log(`GAMEPLAY CONTRACTS PASS: ${checks} checks`);
