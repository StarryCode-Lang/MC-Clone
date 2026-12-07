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
import * as BR from '../src/rules/brew_rules';
import * as SD from '../src/savedata';
import * as ACH from '../src/achievements';
import * as ST from '../src/stats';
import * as EFX from '../src/rules/effect_rules';
import * as FISH from '../src/fishing';
import * as PR from '../src/rules/painting_rules';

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
// —— R9-A 红石矿石：铁镐门槛 / 4–5 粉 / 时运放大 / 精准采集掉本体 / 1–5 经验 / 只在 y<16 生成 ——
check(!canHarvest(B.REDSTONE_ORE, tool(B.IT_PICK_S)) && canHarvest(B.REDSTONE_ORE, tool(B.IT_PICK_I)), 'redstone ore needs an iron pickaxe');
check(blockLoot(B.REDSTONE_ORE, tool(B.IT_PICK_I), () => 0)[0].count === 4, 'redstone ore drops 4 at low roll');
check(blockLoot(B.REDSTONE_ORE, tool(B.IT_PICK_I), () => 0.999)[0].count === 5, 'redstone ore drops 5 at high roll');
check(blockLoot(B.REDSTONE_ORE, tool(B.IT_PICK_I), () => 0.999, [E.ENCH_FORTUNE, 3])[0].count === 8, 'fortune III: 4-8 redstone (official additive bonus)');
check(blockLoot(B.REDSTONE_ORE, tool(B.IT_PICK_I), () => 0, [E.ENCH_FORTUNE, 1])[0].count === 4, 'fortune I low roll still 4');
check(blockLoot(B.REDSTONE_ORE, tool(B.IT_PICK_I), () => 0, [E.ENCH_SILK_TOUCH, 1])[0].type === B.REDSTONE_ORE, 'silk touch keeps redstone ore');
check(X.blockXp(B.REDSTONE_ORE, () => 0) === 1 && X.blockXp(B.REDSTONE_ORE, () => 0.999) === 5, 'redstone ore gives 1-5 xp');
{
  const chunk = genChunkData(Math.floor(SPAWN.x / 16), Math.floor(SPAWN.z / 16));
  let deep = 0, above = 0;
  for (let y = 0; y < 512; y++) for (let i = 0; i < 256; i++) {
    if (chunk[y * 256 + i] !== B.REDSTONE_ORE) continue;
    if (y < 16) deep++; else above++;
  }
  check(deep > 0 && above === 0, `redstone ore only generates below y=16 (deep ${deep}, above ${above})`);
}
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
// —— D62 酿造：官方酿造树、时长与燃料（D74 起剧毒材料改回官方蜘蛛眼，新增虚弱链）——
{
  check(BR.BREW_SECONDS === 20 && BR.BREW_FUEL_USES === 20, 'brewing takes 20s and 1 blaze powder fuels 20 brews');
  // 配方表按结构拆分校验（第6波扩药水后总数 132：基础 71 + 喷溅 39 + 红石/荧石桶 22——后者含
  // 20 条修饰（12 延长 + 8 增强）+ 水瓶+红石→平凡 + 水瓶+荧石→浓稠两条非修饰配方，按材料分桶口径归入）
  const brewBase = BR.BREW_RECIPES.filter(r => r.ing !== B.IT_GUNPOWDER && r.ing !== B.IT_REDSTONE && r.ing !== B.IT_GLOWSTONE_DUST).length;
  const brewSplash = BR.BREW_RECIPES.filter(r => r.ing === B.IT_GUNPOWDER).length;
  const brewMods = BR.BREW_RECIPES.length - brewBase - brewSplash;
  check(BR.BREW_RECIPES.length === 141 && brewBase === 75 && brewSplash === 42 && brewSplash === BR.SPLASH_OF.size && brewMods === 24,
    `141 brewing recipes (75 base + 42 splash + 24 redstone/glowstone bucket; got ${BR.BREW_RECIPES.length}/${brewBase}/${brewSplash}/${brewMods})`);
  // D103 官方喷溅链路：任意（含修饰后的）药水 + 火药 → 对应喷溅；修饰只在饮用型阶段进行
  check(BR.brewResultOf(B.IT_POTION_SPEED, B.IT_GUNPOWDER) === B.IT_SPLASH_SPEED, 'speed + gunpowder -> splash speed');
  check(BR.brewResultOf(B.IT_POTION_HEAL, B.IT_GUNPOWDER) === B.IT_SPLASH_HEAL, 'heal + gunpowder -> splash heal');
  check(BR.brewResultOf(B.IT_POTION_REGEN, B.IT_GUNPOWDER) === B.IT_SPLASH_REGEN, 'regen + gunpowder -> splash regen');
  check(BR.brewResultOf(B.IT_POTION_STRENGTH, B.IT_GUNPOWDER) === B.IT_SPLASH_STRENGTH, 'strength + gunpowder -> splash strength');
  check(BR.brewResultOf(B.IT_POTION_WEAKNESS, B.IT_GUNPOWDER) === B.IT_SPLASH_WEAKNESS, 'weakness + gunpowder -> splash weakness');
  check(BR.brewResultOf(B.IT_POTION_SPEED_EXT, B.IT_GUNPOWDER) === B.IT_SPLASH_SPEED_EXT, 'extended speed + gunpowder -> extended splash');
  check(BR.brewResultOf(B.IT_POTION_STRENGTH_II, B.IT_GUNPOWDER) === B.IT_SPLASH_STRENGTH_II, 'strength II + gunpowder -> strength II splash');
  check(BR.brewResultOf(B.IT_POTION_HEAL_II, B.IT_GUNPOWDER) === B.IT_SPLASH_HEAL_II, 'heal II + gunpowder -> heal II splash');
  check(BR.brewResultOf(B.IT_SPLASH_POISON, B.IT_REDSTONE) === null, 'splash cannot be modified by redstone (official: modify drinkable first)');
  check(BR.brewResultOf(B.IT_SPLASH_POISON, B.IT_GLOWSTONE_DUST) === null, 'splash cannot be enhanced directly (official)');
  check(BR.brewResultOf(B.IT_SPLASH_SPEED, B.IT_GUNPOWDER) === null, 'splash cannot be re-splashed');
  check(BR.SPLASH_OF.size === 42, `every potion variant has a splash counterpart (got ${BR.SPLASH_OF.size})`);
  // 喷溅效果表与饮用型逐项一致（官方：Splash and drinkable forms have the same duration）
  const splashDef = (id: number) => B.ITEMS[id]?.effects?.[0];
  check(splashDef(B.IT_SPLASH_SPEED)?.id === 'speed' && splashDef(B.IT_SPLASH_SPEED)?.seconds === 180, 'splash speed 180s (same as drinkable)');
  check(splashDef(B.IT_SPLASH_HEAL)?.id === 'heal', 'splash heal instant');
  check(splashDef(B.IT_SPLASH_REGEN)?.seconds === 45, 'splash regen 45s');
  check(splashDef(B.IT_SPLASH_STRENGTH)?.seconds === 180, 'splash strength 180s');
  check(splashDef(B.IT_SPLASH_WEAKNESS)?.seconds === 90, 'splash weakness 90s');
  check(splashDef(B.IT_SPLASH_POISON_EXT)?.seconds === 90, 'splash poison ext 90s');
  check(splashDef(B.IT_SPLASH_POISON_II)?.seconds === 21.6 && splashDef(B.IT_SPLASH_POISON_II)?.amp === 1, 'splash poison II 21.6s amp1');
  check(splashDef(B.IT_SPLASH_SPEED_EXT)?.seconds === 480, 'splash speed ext 480s');
  check(splashDef(B.IT_SPLASH_REGEN_II)?.seconds === 22.5 && splashDef(B.IT_SPLASH_REGEN_II)?.amp === 1, 'splash regen II 22.5s amp1');
  check(splashDef(B.IT_SPLASH_HEAL_II)?.amp === 1, 'splash heal II amp1');
  check(B.ITEMS[B.IT_FIREWORK_ROCKET]?.kind === 'firework', 'firework rocket registered');
  check(BR.brewResultOf(B.IT_WATER_BOTTLE, B.IT_NETHER_WART) === B.IT_POTION_AWKWARD, 'water bottle + nether wart -> awkward');
  const effects: Array<[number, number]> = [
    [B.IT_SUGAR, B.IT_POTION_SPEED], [B.IT_GLISTERING_MELON, B.IT_POTION_HEAL], // D114：官方治疗原料 = 闪烁的西瓜片
    [B.IT_GOLDEN_CARROT, B.IT_POTION_REGEN], [B.IT_BLAZE_POWDER, B.IT_POTION_STRENGTH],
    [B.IT_SPIDER_EYE, B.IT_POTION_POISON], [B.IT_FERMENTED_SPIDER_EYE, B.IT_POTION_WEAKNESS],
  ];
  for (const [ing, out] of effects) {
    check(BR.brewResultOf(B.IT_POTION_AWKWARD, ing) === out, `awkward + ${ing} -> ${out}`);
  }
  check(BR.brewResultOf(B.IT_POTION_AWKWARD, B.IT_FLESH) === null, 'rotten flesh no longer brews poison (official spider eye)');
  check(BR.brewResultOf(B.IT_POTION_POISON, B.IT_GUNPOWDER) === B.IT_SPLASH_POISON, 'poison + gunpowder -> splash poison');
  check(BR.brewResultOf(B.IT_WATER_BOTTLE, B.IT_SUGAR) === B.IT_POTION_MUNDANE, 'water bottle + sugar -> mundane (official)');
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
  // D74 虚弱药水：官方 Weakness 1:30（Awkward + Fermented Spider Eye）
  const weak = B.ITEMS[B.IT_POTION_WEAKNESS];
  check(!!weak && weak.effects?.[0]?.id === 'weakness' && weak.effects[0].seconds === 90 && weak.maxStack === 1,
    'potion of weakness: 1:30 weakness I, stack 1');
  check(!!B.ITEMS[B.IT_NETHER_WART] && !!B.ITEMS[B.IT_BLAZE_POWDER] && !!B.ITEMS[B.IT_POTION_AWKWARD],
    'brewing items registered (nether wart / blaze powder / awkward potion)');
}
// —— D89 药水修饰：红石延长 / 荧石增强（官方 Potion「Modifiers」，两者互斥）——
{
  // 红石粉 = 延长（官方 ×8⁄3）：速度/力量 3:00→8:00、再生/剧毒 0:45→1:30、虚弱 1:30→4:00
  const extPairs: Array<[number, number]> = [
    [B.IT_POTION_SPEED, B.IT_POTION_SPEED_EXT],
    [B.IT_POTION_STRENGTH, B.IT_POTION_STRENGTH_EXT],
    [B.IT_POTION_REGEN, B.IT_POTION_REGEN_EXT],
    [B.IT_POTION_POISON, B.IT_POTION_POISON_EXT],
    [B.IT_POTION_WEAKNESS, B.IT_POTION_WEAKNESS_EXT],
  ];
  for (const [base, ext] of extPairs) {
    check(BR.brewResultOf(base, B.IT_REDSTONE) === ext, `potion + redstone -> extended (${base})`);
    check(BR.potionModifierOf(ext) === 'extended', `extended potion kind (${ext})`);
  }
  // 荧石粉 = 增强（等级 +1、时长减半）：速度/力量/再生/剧毒/治疗
  const enhPairs: Array<[number, number]> = [
    [B.IT_POTION_SPEED, B.IT_POTION_SPEED_II],
    [B.IT_POTION_STRENGTH, B.IT_POTION_STRENGTH_II],
    [B.IT_POTION_REGEN, B.IT_POTION_REGEN_II],
    [B.IT_POTION_POISON, B.IT_POTION_POISON_II],
    [B.IT_POTION_HEAL, B.IT_POTION_HEAL_II],
  ];
  for (const [base, enh] of enhPairs) {
    check(BR.brewResultOf(base, B.IT_GLOWSTONE_DUST) === enh, `potion + glowstone -> enhanced (${base})`);
    check(BR.potionModifierOf(enh) === 'enhanced', `enhanced potion kind (${enh})`);
  }
  // 官方互斥：长效 + 荧石 / 强效 + 红石 都无反应（材料不消耗）
  check(BR.brewResultOf(B.IT_POTION_SPEED_EXT, B.IT_GLOWSTONE_DUST) === null,
    'extended + glowstone does nothing (mutually exclusive)');
  check(BR.brewResultOf(B.IT_POTION_SPEED_II, B.IT_REDSTONE) === null,
    'enhanced + redstone does nothing (mutually exclusive)');
  // 官方边界：虚弱可延长不可增强；治疗是瞬间药水不可延长
  check(BR.brewResultOf(B.IT_POTION_WEAKNESS, B.IT_GLOWSTONE_DUST) === null,
    'weakness cannot be enhanced (wiki)');
  check(BR.brewResultOf(B.IT_POTION_HEAL, B.IT_REDSTONE) === null,
    'instant healing cannot be extended (wiki)');
  // 数值：官方 Potion 效果表（时长秒 / amp = 等级 − 1）
  const secs = (id: number) => B.ITEMS[id]?.effects?.[0]?.seconds;
  const amps = (id: number) => B.ITEMS[id]?.effects?.[0]?.amp ?? 0;
  check(secs(B.IT_POTION_SPEED_EXT) === 480 && secs(B.IT_POTION_STRENGTH_EXT) === 480,
    'extended swiftness/strength last 8:00');
  check(secs(B.IT_POTION_REGEN_EXT) === 90 && secs(B.IT_POTION_POISON_EXT) === 90,
    'extended regeneration/poison last 1:30');
  check(secs(B.IT_POTION_WEAKNESS_EXT) === 240, 'extended weakness lasts 4:00');
  check(secs(B.IT_POTION_SPEED_II) === 90 && amps(B.IT_POTION_SPEED_II) === 1,
    'enhanced swiftness II lasts 1:30 at level II');
  check(secs(B.IT_POTION_REGEN_II) === 22.5 && amps(B.IT_POTION_REGEN_II) === 1,
    'enhanced regeneration II lasts 0:22.5 at level II');
  check(secs(B.IT_POTION_POISON_II) === 21.6 && amps(B.IT_POTION_POISON_II) === 1,
    'enhanced poison II lasts 0:21.6 at level II');
  check(amps(B.IT_POTION_HEAL_II) === 1 && B.ITEMS[B.IT_POTION_HEAL_II]?.effects?.[0]?.id === 'heal',
    'enhanced healing II restores 8 hp (amp 1 → 4×(1+1))');
  // 修饰产物同样可入瓶位
  check(BR.BOTTLE_ITEMS.has(B.IT_POTION_SPEED_EXT) && BR.BOTTLE_ITEMS.has(B.IT_POTION_HEAL_II),
    'modifier potions are accepted in bottle slots');
}
// —— 第三轮 D63+：盾牌 / 钓鱼附魔 / 物品注册 / 成就扩展 / 统计键 ——
{
  // 盾牌物品与官方耐久
  const shield = B.ITEMS[B.IT_SHIELD];
  check(!!shield && shield.kind === 'shield' && shield.durability === 336 && shield.maxStack === 1,
    'shield: kind shield, durability 336 (official), stack 1');
  // 蜘蛛眼：官方食物数值 2/3.2 + 100% 中毒 4s
  const eye = B.ITEMS[B.IT_SPIDER_EYE];
  check(!!eye && eye.food === 2 && eye.sat === 3.2 && eye.effects?.[0]?.id === 'poison' && eye.effects[0].seconds === 4,
    'spider eye: food 2 / sat 3.2, poison 4s (official)');
  // 虚弱惩罚函数（官方 Weakness 近战 −4/级）
  check(EFX.weaknessMeleePenalty(0) === 4 && EFX.weaknessMeleePenalty(1) === 8, 'weakness melee penalty -4 per level');
  // 钓鱼竿附魔（官方 Lure / Luck of the Sea：max III、weight 2、区间 15-65/24-74/33-83）
  const lureDef = E.ENCHANTS.find(e => e.id === E.ENCH_LURE);
  const luckDef = E.ENCHANTS.find(e => e.id === E.ENCH_LUCK_OF_SEA);
  check(!!lureDef && lureDef.max === 3 && lureDef.weight === 2 && lureDef.kinds.includes('rod'), 'lure: max III, weight 2, rod');
  check(!!luckDef && luckDef.max === 3 && luckDef.weight === 2 && luckDef.kinds.includes('rod'), 'luck of the sea: max III, weight 2, rod');
  // 区间两端闭区间、重叠时取最高等级（与 enchantLevelForCost 既有语义一致）：
  // 15 只在 I 档、24 已进 II 档、33 已进 III 档；14 与 84 落在所有区间外。
  check(E.enchantLevelForCost(E.ENCH_LURE, 15) === 1 && E.enchantLevelForCost(E.ENCH_LURE, 23) === 1
    && E.enchantLevelForCost(E.ENCH_LURE, 24) === 2 && E.enchantLevelForCost(E.ENCH_LURE, 32) === 2
    && E.enchantLevelForCost(E.ENCH_LURE, 33) === 3 && E.enchantLevelForCost(E.ENCH_LURE, 83) === 3
    && E.enchantLevelForCost(E.ENCH_LURE, 14) === 0 && E.enchantLevelForCost(E.ENCH_LURE, 84) === 0,
    'lure cost ranges 15-65/24-74/33-83 (official)');
  check(E.enchantabilityOf(B.IT_ROD) === 1, 'fishing rod enchantability 1 (official)');
  // —— D89 弩 + 绊线钩（官方 Crossbow / Tripwire Hook，2026-11 实抓）——
  {
    const cb = B.ITEMS[B.IT_CROSSBOW];
    check(!!cb && cb.kind === 'crossbow' && cb.durability === 465 && cb.maxStack === 1,
      'crossbow: kind crossbow, durability 465 (JE), stack 1');
    check(!!B.ITEMS[B.IT_TRIPWIRE_HOOK] && B.ITEMS[B.IT_TRIPWIRE_HOOK].kind === 'tripwireHook',
      'tripwire hook registered');
    // 附魔注册表：官方 Quick Charge max III / weight 5、Multishot max I / weight 2、Piercing max IV / weight 10
    const qcDef = E.ENCHANTS.find(e => e.id === E.ENCH_QUICK_CHARGE);
    const msDef = E.ENCHANTS.find(e => e.id === E.ENCH_MULTISHOT);
    const prDef = E.ENCHANTS.find(e => e.id === E.ENCH_PIERCING);
    check(!!qcDef && qcDef.max === 3 && qcDef.weight === 5 && qcDef.kinds.includes('crossbow'), 'quick charge: max III, weight 5, crossbow');
    check(!!msDef && msDef.max === 1 && msDef.weight === 2 && msDef.kinds.includes('crossbow'), 'multishot: max I, weight 2, crossbow');
    check(!!prDef && prDef.max === 4 && prDef.weight === 10 && prDef.kinds.includes('crossbow'), 'piercing: max IV, weight 10, crossbow');
    // 官方互斥：Multishot ↔ Piercing
    check(E.enchantsConflict(E.ENCH_MULTISHOT, E.ENCH_PIERCING), 'multishot and piercing are mutually exclusive (official)');
    check(!E.enchantsConflict(E.ENCH_QUICK_CHARGE, E.ENCH_PIERCING), 'quick charge is compatible with piercing');
    // 花费区间（官方 Enchantment/Levels 表）
    check(E.enchantLevelForCost(E.ENCH_MULTISHOT, 20) === 1 && E.enchantLevelForCost(E.ENCH_MULTISHOT, 19) === 0,
      'multishot cost range 20-50');
    check(E.enchantLevelForCost(E.ENCH_PIERCING, 1) === 1 && E.enchantLevelForCost(E.ENCH_PIERCING, 11) === 2
      && E.enchantLevelForCost(E.ENCH_PIERCING, 21) === 3 && E.enchantLevelForCost(E.ENCH_PIERCING, 31) === 4,
      'piercing cost ranges 1-50/11-50/21-50/31-50');
    check(E.enchantLevelForCost(E.ENCH_QUICK_CHARGE, 12) === 1 && E.enchantLevelForCost(E.ENCH_QUICK_CHARGE, 32) === 2
      && E.enchantLevelForCost(E.ENCH_QUICK_CHARGE, 52) === 3, 'quick charge cost ranges 12/32/52');
    // 弩数值：蓄力 1.25s、快速装填 I/II/III → 1/0.75/0.5s
    check(E.CROSSBOW_CHARGE_SECONDS === 1.25, 'crossbow base charge time 1.25s (official)');
    check(E.crossbowChargeTime(0) === 1.25 && E.crossbowChargeTime(1) === 1
      && E.crossbowChargeTime(2) === 0.75 && E.crossbowChargeTime(3) === 0.5,
      'quick charge I/II/III shorten charge to 1 / 0.75 / 0.5s');
    // 箭伤 7–11 HP（官方 JE）：用固定随机源覆盖两端
    check(E.crossbowArrowDamage(() => 0) === 7 && E.crossbowArrowDamage(() => 0.999) === 11,
      'crossbow arrow damage 7..11 hp (official JE)');
    // 多重射击 3 支 / 水平 10°；穿透共 level+1 个实体
    check(E.MULTISHOT_ARROWS === 3 && E.MULTISHOT_SPREAD_DEG === 10, 'multishot: 3 arrows, 10 degrees apart');
    check(E.piercingEntities(0) === 1 && E.piercingEntities(1) === 2 && E.piercingEntities(4) === 5,
      'piercing hits level+1 entities (official)');
    check(E.enchantabilityOf(B.IT_CROSSBOW) === 1, 'crossbow enchantability 1 (official)');
    check(E.applicableEnchants(B.IT_CROSSBOW).every(d => d.kinds.includes('crossbow')),
      'crossbow only receives crossbow enchantments');
  }
  // 新物品段注册（309-315）
  for (const id of [B.IT_SHIELD, B.IT_LEAD, B.IT_MILK_BUCKET, B.IT_SPIDER_EYE, B.IT_FERMENTED_SPIDER_EYE, B.IT_POTION_WEAKNESS]) {
    check(!!B.ITEMS[id], `third-round item registered: ${id}`);
  }
  // 成就注册表扩展（+5 = 20 项）
  check(ACH.ACHIEVEMENTS.length === 76, `76 achievements registered（R9-H … R39 追加后口径） (got ${ACH.ACHIEVEMENTS.length})`);
  check(new Set(ACH.ACHIEVEMENTS.map(a => a.id)).size === ACH.ACHIEVEMENTS.length, 'achievement ids unique（无重复注册条目）');
  // 统计新键
  ST.bumpStat('arrowsShot', 3); ST.bumpStat('shieldBlocks', 2); ST.bumpStat('fishCaught', 1);
  check(ST.stats.arrowsShot === 3 && ST.stats.shieldBlocks === 2 && ST.stats.fishCaught === 1, 'third-round stat keys count');
  ST.stats.arrowsShot = 0; ST.stats.shieldBlocks = 0; ST.stats.fishCaught = 0;
  // —— D63 第三轮：钓鱼（官方 5–30s / 饵钓 / 三档战利品）、狼数值、拴绳配方 ——
  check(FISH.fishingWaitSeconds(0, () => 0) === FISH.FISH_WAIT_MIN
    && Math.abs(FISH.fishingWaitSeconds(0, () => 0.999999) - FISH.FISH_WAIT_MAX) < 0.01,
    'fishing wait 5-30s at lure 0 (official)');
  check(Math.abs(FISH.fishingWaitSeconds(3, () => 0.999999) - 15) < 0.01 && FISH.fishingWaitSeconds(9, () => 0) === FISH.WAIT_FLOOR,
    'lure -5s per level with 0.25s floor');
  check(FISH.fishingTier(0, () => 0.04) === 'treasure' && FISH.fishingTier(0, () => 0.14) === 'junk'
    && FISH.fishingTier(0, () => 0.5) === 'fish', 'loot tiers 5% treasure / 10% junk at luck 0');
  check(FISH.fishingTier(3, () => 0.11) === 'treasure' && FISH.fishingTier(3, () => 0.12) === 'junk'
    && FISH.fishingTier(3, () => 0.5) === 'fish', 'luck of the sea III: 11.3% treasure / 4.15% junk');
  check(FISH.fishingItem('fish', () => 0) === B.IT_COD && FISH.FISHING_TREASURE.includes(B.IT_ENCH_BOOK)
    && FISH.FISHING_JUNK.includes(B.IT_LEATHER), 'fishing pools: cod / enchanted book / leather');
  // 狼：野生 8 HP、驯服 40 HP，野生伤害 3/4/6（官方 Wolf）
  check(M.WOLF.tameHp === 40 && M.mobMeleeDamage('wolf', 1) === 3 && M.mobMeleeDamage('wolf', 2) === 4
    && M.mobMeleeDamage('wolf', 3) === 6, 'wolf: tame 40 HP, wild damage 3/4/6 (official)');
  // 高位物品槽位往返（309-315 段抽查）
  for (const t of [309, 311, 315]) {
    const enc = SD.serializeSlot({ type: t, count: 1 });
    const dec = SD.deserializeSlot(enc);
    check(!!dec && dec.type === t && dec.count === 1, `slot roundtrip keeps item id ${t}`);
  }
}
// —— P0 回归（D62）：ID > 255 的物品必须能通过槽位校验并往返（旧实现写死 255 → 整档被判损坏）——
{
  for (const t of [274, 282, 291, 294, 305, 308]) {
    const enc = SD.serializeSlot({ type: t, count: 1 });
    const dec = SD.deserializeSlot(enc);
    check(!!dec && dec.type === t && dec.count === 1, `slot roundtrip keeps item id ${t} (> 255)`);
  }
  check(SD.deserializeSlot([2048, 1]) === null, 'ids above the 2047 slot bound are still rejected');
  check(SD.deserializeSlot([1, 0]) === null, 'count 0 rejected');
}
// —— D88：画（Painting）纯规则 / 铁傀儡伤害区间 / 有效光照门禁 ——
{
  // 尺寸表：官方 9 种画布（1×1/1×2/2×1/2×2/3×3/3×4/4×2/4×3/4×4），从大到小、每种尺寸的图案索引合法
  check(PR.PAINTING_SIZES.length === 9, 'painting: nine official canvas sizes');
  check(PR.PAINTING_SIZES.every((s, i, a) => i === 0 || (s.w * s.h) <= (a[i - 1].w * a[i - 1].h)), 'painting: sizes ordered largest first');
  check(PR.PAINTING_SIZES.every(s => s.motifs.every(m => m >= 0 && m < PR.PAINTING_MOTIF_COUNT)), 'painting: motifs in range');
  check(PR.PAINTING_MOTIF_SIZE.every((m, i) => {
    const owner = PR.PAINTING_SIZES.find(s => s.motifs.includes(i));
    return !!owner && owner.w === m.w && owner.h === m.h;
  }), 'painting: motif aspect matches its size');
  // 官方 9 种尺寸集合（minecraft.wiki/w/Painting「Canvases」）
  const CANVASES = [[1, 1], [1, 2], [2, 1], [2, 2], [3, 3], [3, 4], [4, 2], [4, 3], [4, 4]];
  check(PR.PAINTING_SIZES.length === CANVASES.length
    && CANVASES.every(c => PR.PAINTING_SIZES.some(s => s.w === c[0] && s.h === c[1])), 'painting: official canvas set matches wiki');
  check(PR.PAINTING_MAX_SPAN === 4, 'painting: max span is 4 (largest official canvas)');
  // 空间选择：按「中心点四周可用空间」挑最大可放尺寸
  const big = PR.paintingMaxSizes({ left: 3, right: 3, down: 3, up: 3 });
  check(big.length === 1 && big[0].w === 4 && big[0].h === 4, 'painting: 4x4 chosen in a roomy wall');
  const wide = PR.paintingMaxSizes({ left: 1, right: 1, down: 1, up: 1 });
  check(wide.length === 1 && wide[0].w === 3 && wide[0].h === 3, 'painting: 3x3 chosen in a 3x3 gap');
  const sq2 = PR.paintingMaxSizes({ left: 1, right: 1, down: 0, up: 0 });
  check(sq2.length === 1 && sq2[0].w === 2 && sq2[0].h === 1, 'painting: 2x1 chosen in a 2-wide single row');
  // 只有中心格可用（四周无空间）→ 仍可放 1×1，但放不下任何更大的画布
  const zero = PR.paintingMaxSizes({ left: 0, right: 0, down: 0, up: 0 });
  check(zero.length === 1 && zero[0].w === 1 && zero[0].h === 1,
    'painting: 1x1 fits when only the centre cell is available');
  check(PR.paintingSizesInSpace({ left: 0, right: 0, down: 0, up: 0 }).length === 1,
    'painting: no canvas larger than 1x1 fits without surrounding room');
  // 朝向：四面合法，天花板/地面/斜向非法
  check(PR.paintingFacingOf(1, 0, 0) === 0 && PR.paintingFacingOf(-1, 0, 0) === 1
    && PR.paintingFacingOf(0, 0, 1) === 2 && PR.paintingFacingOf(0, 0, -1) === 3, 'painting: four wall facings');
  check(PR.paintingFacingOf(0, 1, 0) === null && PR.paintingFacingOf(0, -1, 0) === null, 'painting: floor/ceiling rejected');
  // 占用格与墙格：2×2 朝 +X → 4 格空气 + 4 格墙（x-1）
  const cells = PR.paintingCells(10, 20, 30, 0, 2, 2);
  check(cells.length === 4 && cells.every(c => c[0] === 10 && (c[1] === 20 || c[1] === 21)
    && (c[2] === 30 || c[2] === 29)), 'painting: 2x2 cells on +X wall');
  const walls = PR.paintingWallCells(10, 20, 30, 0, 2, 2);
  check(walls.every(c => c[0] === 9), 'painting: wall cells one block behind');
  // 锚点：偶数尺寸以点击格为中心做上下/左右镜像（最多 4 个候选）
  const a22 = PR.paintingAnchors(5, 5, 5, 2, 2, 2);
  check(a22.length === 4, 'painting: 2x2 yields four mirrored anchors');
  check(a22.some(a => a[0] === 4 && a[1] === 4) && a22.some(a => a[0] === 5 && a[1] === 4)
    && a22.some(a => a[0] === 4 && a[1] === 5) && a22.some(a => a[0] === 5 && a[1] === 5),
  'painting: 2x2 anchors cover both mirrors around the clicked cell');
  const a12 = PR.paintingAnchors(5, 5, 5, 2, 1, 2);
  check(a12.length === 2 && a12[0][1] === 4 && a12[1][1] === 5, 'painting: 1x2 mirrors vertically only');
  // AABB：厚度 0.1，宽高覆盖整格
  const box = PR.paintingBox({ x: 10, y: 20, z: 30, f: 0, w: 2, h: 2 });
  check(Math.abs((box.maxX - box.minX) - 0.1) < 1e-9 && box.minY === 20 && box.maxY === 22
    && Math.abs((box.maxZ - box.minZ) - 2) < 1e-9, 'painting: box is a thin 2x2 slab');
  // 射线：正对命中、背向不命中
  check(PR.rayPainting(8, 21, 29.5, 1, 0, 0, box, 8) !== null, 'painting: ray hits the canvas');
  check(PR.rayPainting(8, 21, 29.5, -1, 0, 0, box, 8) === null, 'painting: ray behind misses');
  // 物品：画已注册（配方断言在 crafting_grid 契约，那里带 DOM 桩）
  check(B.ITEMS[B.IT_PAINTING]?.kind === 'painting', 'painting item registered');
  // 铁傀儡伤害区间（官方 7.5–21.5 普通档；端点可测）
  check(M.golemAttackDamage(2, () => 0) === 7.5 && M.golemAttackDamage(2, () => 1) === 21.5, 'golem damage normal 7.5-21.5');
  check(M.golemAttackDamage(1, () => 0) === 4.75 && M.golemAttackDamage(1, () => 1) === 11.75
    && M.golemAttackDamage(3, () => 1) === 32.25, 'golem damage scales with difficulty');
  // 有效光照：白天天空光 15 → 15；夜晚 15×0.2 = 3；方块光直接生效
  check(M.skyLightFactor(6000) === 1 && M.skyLightFactor(18000) === 0.2, 'sky light factor day/night');
  check(M.effectiveLight(15, 0, 6000) === 15 && M.effectiveLight(15, 0, 18000) === 3, 'effective light scales sky at night');
  check(M.effectiveLight(0, 12, 18000) === 12, 'block light is not scaled');
  check(M.spiderNeutralLight(15, 0, 6000) && !M.spiderNeutralLight(15, 0, 18000), 'spider neutral in daylight, hostile at night');
  check(M.spiderNeutralLight(0, 12, 18000), 'spider neutral under torch light >= 12');
  // 失眠计时常量：3 游戏日 = 3600s
  check(M.PHANTOM.insomniaSeconds === 3600, 'phantom insomnia threshold = 3 game days');
  // 新字段的存档校验
  check(SD.validateSaveData({
    ver: 3, seed: 1, inv: [], player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 },
    paintings: [[10, 20, 30, 0, 2, 2, 1]], leashKnots: [[1, 64, 2]], rest: 120,
  }), 'save accepts paintings / leashKnots / rest');
  check(SD.validateSaveData({
    ver: 3, seed: 1, inv: [], player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 },
    paintings: [[10, 20, 30, 0, 4, 4, 9], [12, 20, 30, 2, 3, 4, 6]],
  }), 'save accepts large official canvases (4x4 / 3x4)');
  check(!SD.validateSaveData({
    ver: 3, seed: 1, inv: [], player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 },
    paintings: [[10, 20, 30, 4, 2, 2, 1]],
  }), 'save rejects invalid painting facing');
  check(!SD.validateSaveData({
    ver: 3, seed: 1, inv: [], player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 },
    paintings: [[10, 20, 30, 0, 3, 2, 5]],
  }), 'save rejects non-official canvas 3x2');
  check(!SD.validateSaveData({
    ver: 3, seed: 1, inv: [], player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 },
    paintings: [[10, 20, 30, 0, 4, 4, 10]],
  }), 'save rejects motif index above the motif table');
}

/* —— 第四轮批次 A（D104-108）：三叉戟 / 忠诚 / 药水箭 / 附魔金苹果 / 打火石（官方数值对拍）—— */
{
  // 三叉戟：官方 /w/Trident —— 近战/投掷 8 伤害、耐久 250、攻击速度 1.1、附魔能力 10
  const trident = B.ITEMS[B.IT_TRIDENT];
  check(!!trident && trident.kind === 'trident' && trident.dmg === 9 && trident.durability === 250
    && trident.atkSpeed === 1.1 && trident.maxStack === 1, 'trident: dmg 9（第5波官方校准）/ durability 250 / atkSpeed 1.1');
  const loy = E.enchantDef(E.ENCH_LOYALTY);
  check(!!loy && loy.max === 3 && loy.weight === 2 && loy.kinds.join() === 'trident', 'loyalty: max III / weight 2 / trident only（官方 /w/Loyalty）');
  check(E.enchantDef(E.ENCH_UNBREAKING)!.kinds.includes('trident')
    && E.enchantDef(E.ENCH_MENDING)!.kinds.includes('trident'), 'unbreaking/mending apply to trident');
  // 药水箭：16 对、效果与颜色复制对应喷溅药水、id 唯一、kind tippedArrow
  check(B.TIPPED_OF_SPLASH.length === 19, '19 tipped arrow variants (one per splash potion; R9-F +3 slowness)');
  check(new Set(B.TIPPED_OF_SPLASH.map(x => x[1])).size === 19, 'tipped arrow ids are unique');
  for (const [splash, tipped] of B.TIPPED_OF_SPLASH) {
    const s = B.ITEMS[splash], t = B.ITEMS[tipped];
    check(!!s && !!t && t.kind === 'tippedArrow' && t.col === s.col
      && JSON.stringify(t.effects) === JSON.stringify(s.effects),
      `tipped arrow ${tipped} copies ${splash} effects/color`);
  }
  // 附魔金苹果：官方 /w/Golden_Apple（Enchanted）——食物 4/9.6、吸收 IV 2:00、再生 II 0:20、抗火 5:00、抗性 5:00
  const ea = B.ITEMS[B.IT_ENCH_GOLDEN_APPLE];
  const ef = (id: string) => ea?.effects?.find(e => e.id === id);
  check(!!ea && ea.food === 4 && ea.sat === 9.6 && ea.alwaysEdible === true, 'enchanted golden apple: food 4 / sat 9.6 / always edible');
  check(ef('absorption')?.seconds === 120 && ef('absorption')?.amp === 3, 'enchanted apple absorption IV 2:00');
  check(ef('regeneration')?.seconds === 20 && ef('regeneration')?.amp === 1, 'enchanted apple regen II 0:20');
  check(ef('fireres')?.seconds === 300 && ef('resistance')?.seconds === 300, 'enchanted apple fireres/resistance 5:00');
  // 打火石：官方耐久 64（/w/Flint_and_Steel）
  const fl = B.ITEMS[B.IT_FLINT_AND_STEEL];
  check(!!fl && fl.kind === 'flintSteel' && fl.durability === 64, 'flint and steel: durability 64');
  // 钓鱼宝藏池：含三叉戟（溺水尸替代来源）
  check(FISH.FISHING_TREASURE.includes(B.IT_TRIDENT), 'fishing treasure pool includes trident');
  check(FISH.FISHING_TREASURE.length === 8, 'treasure pool: 6 + trident + nautilus shell（第6波）');
}

/* —— 第四轮批次 B（D109-113）：女巫官方掉落池补全 / 经验瓶（官方数值对拍）—— */
{
  // 女巫掉落：官方 /w/Witch —— 玻璃瓶/糖/红石粉/蜘蛛眼/荧石粉/火药 各 0-2（D110 补蜘蛛眼+火药）
  const drops = M.mobDrops('witch', () => 0.999); // 随机数贴近 1 → 每条掉上限，覆盖全部掉落类型
  const types = new Set(drops.map(d => d.type));
  for (const t of [B.IT_GLASS_BOTTLE, B.IT_SUGAR, B.IT_SPIDER_EYE, B.IT_GUNPOWDER, B.IT_REDSTONE, B.IT_GLOWSTONE_DUST])
    check(types.has(t), `witch drop pool includes ${t}`);
  // 幻翼膜（D143）：官方 Phantom Drops 0-1
  check(M.mobDrops('phantom', () => 0.999).some(d => d.type === B.IT_PHANTOM_MEMBRANE), 'phantom drops membrane 0-1');
  // 钓鱼宝藏官方加权（D144）：权重表总和 23（第6波 +鹦鹉螺壳 1）、三叉戟权重 2
  check(FISH.FISHING_TREASURE_WEIGHTS.reduce((a, x) => a + x[1], 0) === 23, 'treasure weights sum 23 (第6波 +鹦鹉螺壳 1)');
  check(FISH.FISHING_TREASURE_WEIGHTS.find(x => x[0] === B.IT_TRIDENT)?.[1] === 2, 'trident treasure weight 2');
  // 兔子（D135）：官方 /w/Rabbit —— HP 3、生兔肉/皮 0-1、兔脚 10%；胡萝卜繁殖
  check(M.mobBody('rabbit').w === 0.42 && M.mobBody('rabbit').h === 0.6, 'rabbit body 0.42x0.6');
  check(M.isBreedFood('rabbit', B.IT_CARROT) && !M.isBreedFood('rabbit', B.IT_WHEAT), 'rabbit breeds with carrot');
  {
    const rd = M.mobDrops('rabbit', () => 0.999);
    const rt = new Set(rd.map(d => d.type));
    check(rt.has(B.IT_RABBIT_RAW) && rt.has(B.IT_RABBIT_HIDE), 'rabbit drops raw + hide');
    const rdMax = M.mobDrops('rabbit', () => 0.999);
    check(M.mobDrops('rabbit', () => 0.9).every(d => d.type !== B.IT_RABBIT_FOOT), 'rabbit foot absent at 90% roll');
    check(rdMax.length >= 2, 'rabbit drops present');
  }
  // 经验瓶：官方 Bottle o' Enchanting（无合成；投掷落地 3-11 经验球）
  const eb = B.ITEMS[B.IT_EXP_BOTTLE];
  check(!!eb && eb.kind === 'expBottle' && eb.food === undefined, 'exp bottle: kind expBottle, not food');
}
console.log(`GAMEPLAY CONTRACTS PASS: ${checks} checks`);
