import assert from 'node:assert/strict';
import * as B from '../src/blocks';
import { blockLoot, canHarvest, miningSeconds } from '../src/mining';
import { tileUV, quadTileOrigins, ATLAS_COLS, ATLAS_ROWS } from '../src/tileuv';
import { genChunkData, SPAWN, crystalCenter, ringCenter } from '../src/worldgen';
import { _setFantasyWorld } from '../src/config';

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
_setFantasyWorld(false);
check(crystalCenter(0,0) === null && ringCenter(0,0) === null,'natural world has no fantasy landmarks');
const cx=Math.floor(SPAWN.x/16),cz=Math.floor(SPAWN.z/16);
const natural=genChunkData(cx,cz);
check(Buffer.from(natural).equals(Buffer.from(genChunkData(cx,cz))),'natural generation deterministic');
check(!natural.includes(B.DIAMOND_BLOCK) && !natural.includes(B.GOLD_BLOCK),'natural spawn has no precious-metal altar');
_setFantasyWorld(true);
check(!Buffer.from(natural).equals(Buffer.from(genChunkData(cx,cz))),'legacy sanctuary remains in fantasy world');
console.log(`GAMEPLAY CONTRACTS PASS: ${checks} checks`);
