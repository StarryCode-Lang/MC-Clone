import assert from 'node:assert/strict';
import * as B from '../src/blocks';
import { blockLoot, canHarvest, miningSeconds } from '../src/mining';
import { tileUV, quadTileOrigins } from '../src/tileuv';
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
check(!B.SOLID[B.LAVA], 'lava is not a solid collision cube');
for (const [id, block] of Object.entries(B.BLOCKS)) {
  check(block.tiles.length === 6, id + ' has six face mappings');
  for (const t of block.tiles) {
    const [u0,v0,u1,v1] = tileUV(t);
    check(t >= 0 && t < 64 && u0 < u1 && v0 < v1 && u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1, id + ' atlas bounds');
  }
}
for (let tile=0;tile<64;tile++) {
  const x=tile%8,y=7-Math.floor(tile/8);
  const origins=quadTileOrigins([x,y,x+16,y,x+16,y+80,x,y+80]);
  for (let k=0;k<8;k+=2) check(origins[k]===x && origins[k+1]===y, 'long quad keeps tile '+tile);
  // Sample a fragment many blocks into a merged rectangle; tile stays fixed.
  const u=(origins[0]+0.25+0.5*0.5)/8, v=(origins[1]+0.25+0.5*0.5)/8;
  check(Math.floor(u*8)+(7-Math.floor(v*8))*8===tile,'fragment maps to original tile '+tile);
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
