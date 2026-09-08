import { IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IT_WHEAT, IT_FLINT, IT_GLOWSTONE_DUST, IT_BOOK, IT_STRING, IT_ARROW } from './blocks';
/* 我的世界 — 网页版
 * 创造模式物品库 + 像素图标工具
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { T, _setCreative, _setFlying, creative, dead, flying } from './config';
import { BED, BEDROCK, BOOKSHELF, BRICKS, CANDLE, CHEST, COAL_ORE, COBBLE, COPPER_BLOCK, COPPER_ORE, DANDELION, DIAMOND_BLOCK, DIAMOND_ORE, DIRT, EMERALD_BLOCK, EMERALD_ORE, FURNACE, GLASS, GLOWSTONE, GOLD_BLOCK, GOLD_ORE, GRASS, GRAVEL, ICE, IRON_BLOCK, IRON_ORE, ITEMS, IT_APPLE, IT_AXE_D, IT_AXE_G, IT_AXE_I, IT_BEEF_RAW, IT_BONE, IT_BOW, IT_BREAD, IT_BUCKET, IT_BUCKET_W, IT_CARROT, IT_CHESTPLATE, IT_COAL, IT_COD, IT_COD_COOKED, IT_COPPER_INGOT, IT_DIAMOND, IT_EGG, IT_EMERALD, IT_FEATHER, IT_FLESH, IT_GAPPLE, IT_GOLD_INGOT, IT_HELMET, IT_IRON_INGOT, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_PICK_I, IT_PICK_S, IT_PICK_W, IT_PORK_RAW, IT_PORKCHOP, IT_ROD, IT_SEEDS, IT_SHEARS, IT_SHOVEL_D, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W, IT_SNOWBALL, IT_STEAK, IT_STICK, IT_SWORD_D, IT_SWORD_G, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, LAVA, LEAVES, LOG, MOSS_COBBLE, OBSIDIAN, PLANKS, POPPY, PUMPKIN, QUARTZ, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TALL_GRASS, TORCH, WATER, WHEAT, WOOL_BLUE, WOOL_RED, WOOL_WHITE, isItem, nameOf } from './blocks';
import { keys } from './player';
import { makeIcon, selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, lockPointer, locked, mouseL, mouseR, overlayEl, releaseGameInput } from './input';
import { sndClick } from './audio';
import type { ItemDefinition } from './blocks';


/* ============================================================
   创造模式物品库 + 提示气泡
============================================================ */
const toastEl = document.getElementById('toast') as HTMLElement;
if (!toastEl) throw new Error('Missing toast element');
let toastTimer = 0;
export function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 2200);
}

const invPanel = document.getElementById('invPanel') as HTMLElement;
const invGrid = document.getElementById('invGrid') as HTMLElement;
if (!invPanel || !invGrid) throw new Error('Missing inventory panel elements');
export let invOpen = false;
/* —— 物品（剑/镐/头盔/苹果/种子）精细像素图标（12x12 多层次明暗）—— */
type PixelMap = string[];
const ITEM_MAPS: Record<string, PixelMap> = {
  sword: [
    '..........Xx',
    '.........XXx',
    '........XXxo',
    '.......XXxo.',
    '......XXxo..',
    '.....XXxo...',
    '.G..XXxo....',
    '.GG.XXo.....',
    '..HGXo......',
    '..HHG.......',
    '.HHH........',
    '.HH.........',
  ],
  pick: [
    '...XXXXXX...',
    '.XXxxxxxXX..',
    'XX..ooo.xXXX',
    'X...oHo..xxX',
    '....oH...xX.',
    '...oH.....X.',
    '..oH........',
    '.oH.........',
    'oHo.........',
    '.H..........',
  ],
  axe: [
    '..XXXXX.....',
    '.XXXXXXX....',
    '.XXxxxXX....',
    '.XX..oXX....',
    '.XX..oH.....',
    '....oH......',
    '...oH.......',
    '..oH........',
    '.oH.........',
    'oH..........',
  ],
  shovel: [
    '.........XX.',
    '........XXXX',
    '.......HXXXx',
    '......H.XXo.',
    '.....H......',
    '....H.......',
    '...H........',
    '..H.........',
    '.H..........',
    'H...........',
  ],
  helmet: [
    '...XXXXXX...',
    '..XXXXXXXX..',
    '.XXXXXXXXXX.',
    '.XXxxxxXXXx.',
    '.XXXooooXXX.',
    '.XXo....oXX.',
    '.XX......XX.',
  ],
  apple: [
    '.....H......',
    '....HH..L...',
    '.....H.LL...',
    '..XX.HXXX...',
    '.XXXXXXXXX..',
    '.XxXXXXXXX..',
    'XxXXXXXXXXX.',
    'XxXXXXXXXXX.',
    'XXXXXXXXXXX.',
    '.XXXXXXXXX..',
    '..XXXXXXX...',
    '...XX.XX....',
  ],
  seeds: [
    '..X...X.....',
    '.x.X.x.X.X..',
    '..X...X...X.',
    '.X..X...X...',
    '...X..X..X..',
    '.X...X..X.x.',
    '..X...X...X.',
  ],
  bow: [
    '........XS..',
    '...XXX..S...',
    '.XXX....S...',
    '.XX.....S...',
    'XX......S...',
    'X.......S...',
    'X.......S...',
    'XX......S...',
    '.XX.....S...',
    '...XXX..S...',
    '........XS..',
    '............',
  ],
  /* —— 扩展物品（官方 Wiki 分类）—— */
  coal: [
    '............',
    '....XXX.....',
    '...XxXXX....',
    '..XXXXXXx...',
    '..XXxXXXX...',
    '..XXXXXXX...',
    '...XXxXXx...',
    '...XXXXXX...',
    '....XxXX....',
    '.....XX.....',
    '............',
    '............',
  ],
  bread: [
    '............',
    '.......XX...',
    '.....XXxXX..',
    '....XxHXXX..',
    '...XXHXXXXo.',
    '..XXXXXXXXo.',
    '..XXXXXXXo..',
    '.oXXXXXXo...',
    '.oXXXXXo....',
    '..ooooo.....',
    '............',
    '............',
  ],
  meat: [
    '............',
    '...XXXXX....',
    '..XXxxxXX...',
    '.XXxHHxXXX..',
    '.XXxxHxxxxo.',
    '.XXxxxXXXXo.',
    '..XXxXXXXo..',
    '...XXXXXo...',
    '............',
    '............',
    '............',
    '............',
  ],
  gapple: [
    '......L.....',
    '.....LL.....',
    '....XXXX....',
    '...XxXXXX...',
    '..XXxXXXXX..',
    '..XXXXXXXX..',
    '..XXXXXXXX..',
    '..XXxXXXXX..',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
  ],
  carrot: [
    '............',
    '.......LL...',
    '......LXL...',
    '.....XX.....',
    '....XXx.....',
    '...XXx......',
    '..XXx.......',
    '..XX........',
    '.XX.........',
    '.X..........',
    '............',
    '............',
  ],
  fish: [
    '............',
    '............',
    '...XXXXX....',
    '..XKXXXXXX..',
    '.XXXXXXXXXK.',
    '.XXXXXXXXXK.',
    '..XxXXXXXX..',
    '...XXXXX....',
    '............',
    '............',
    '............',
    '............',
  ],
  snowball: [
    '............',
    '....XXX.....',
    '...XxXXX....',
    '..XXxXXXX...',
    '..XXXXXXX...',
    '..XXXXXXXx..',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
    '............',
    '............',
  ],
  egg: [
    '............',
    '.....Xx.....',
    '....XxX.....',
    '....XXXX....',
    '...XXxXXX...',
    '...XXXXXX...',
    '...XXxXXX...',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
    '............',
  ],
  pearl: [
    '............',
    '....XXXX....',
    '...XxXXXK...',
    '..XXxXXXXK..',
    '..XXXXXXXK..',
    '..XXxXXXXK..',
    '..XXXXXXXK..',
    '...XXXXXK...',
    '....XXXX....',
    '............',
    '............',
    '............',
  ],
  feather: [
    '..........X.',
    '.........Xx.',
    '.......XXx..',
    '.....XXxx...',
    '....XXxx....',
    '...XXxx.....',
    '..XXxx......',
    '.XXx........',
    '.XG.........',
    'G...........',
    '............',
    '............',
  ],
  shears: [
    '............',
    '.XX.....XX..',
    '.XXX...XXX..',
    '..XXX.XXX...',
    '...XX.XX....',
    '...XX.XX....',
    '..HH...HH...',
    '..HH...HH...',
    '............',
    '............',
    '............',
    '............',
  ],
  rod: [
    '............',
    '.........XX.',
    '........XX..',
    '.......XX...',
    '......XX....',
    '.....XX.....',
    '..S.XX......',
    '...SX.......',
    '...S........',
    '...S........',
    '...SK.......',
    '............',
  ],
  bucket: [
    '............',
    '.XXXXXXXXXX.',
    '.Xo......Xx.',
    '.XX.....XX..',
    '..XX...XX...',
    '..XX...XX...',
    '...XX.XX....',
    '...XX.XX....',
    '....XXX.....',
    '....XXX.....',
    '............',
    '............',
  ],
  bucketW: [
    '............',
    '.XXXXXXXXXX.',
    '.XoWWWWWWXx.',
    '.XXWWWWWWX..',
    '..XX...XX...',
    '..XX...XX...',
    '...XX.XX....',
    '...XX.XX....',
    '....XXX.....',
    '....XXX.....',
    '............',
    '............',
  ],
  chestplate: [
    '............',
    '.XXX....XXX.',
    '.XXXX..XXXX.',
    '.XXX....XXX.',
    '.XXXXXXXXXX.',
    '.XXxXXXXxXX.',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '..XXXXXXXX..',
    '..XXXXXXX...',
    '............',
    '............',
  ],
  bone: [
    '..........X.',
    '.........XX.',
    '.XX.....XXx.',
    '.XXX...XXXx.',
    '..XXX.XXXx..',
    '...XXXXXx...',
    '....XXXx....',
    '...XXXXXx...',
    '..XXX.XXXx..',
    '.XX.....Xx..',
    '............',
    '............',
  ],
  /* —— 熔炉配套物品 —— */
  ingot: [
    '............',
    '............',
    '............',
    '...XXXXXX...',
    '..XxXXXXXX..',
    '.XXXXXXXXXo.',
    '.XXXXXXXXo..',
    '..XXXXXXo...',
    '..ooooooo...',
    '............',
    '............',
    '............',
  ],
  stick: [
    '..........X.',
    '.........XX.',
    '........Xx..',
    '.......XX...',
    '......XX....',
    '.....Xx.....',
    '....XX......',
    '...XX.......',
    '..Xx........',
    '.XX.........',
    '.X..........',
    '............',
  ],
  meatRaw: [
    '............',
    '...XXXXX....',
    '..XXxxxXX...',
    '.XXxHHxXXX..',
    '.XXxxHxxxxo.',
    '.XXxxxXXXXo.',
    '..XXxXXXXo..',
    '...XXXXXo...',
    '............',
    '............',
    '............',
    '............',
  ],
  fishCooked: [
    '............',
    '............',
    '...XXXXX....',
    '..XKXXXXXX..',
    '.XXXXXXXXXK.',
    '.XXXXXXXXXK.',
    '..XxXXXXXX..',
    '...XXXXX....',
    '............',
    '............',
    '............',
    '............',
  ],
  /* —— 矿物材料（钻石 / 绿宝石宝石切面）—— */
  gem: [
    '............',
    '....XXXX....',
    '...XxXXXo...',
    '..XXxXXXXo..',
    '.XXXXXXXXXo.',
    '..XXXXXXXo..',
    '...XXXXXo...',
    '....XXXo....',
    '.....Xo.....',
    '............',
    '............',
    '............',
  ],
};
// 同图异色：金锭/铜锭复用锭形，绿宝石复用宝石切面
ITEM_MAPS.ingotG = ITEM_MAPS.ingot;
ITEM_MAPS.ingotC = ITEM_MAPS.ingot;
ITEM_MAPS.emerald = ITEM_MAPS.gem;
Object.assign(ITEM_MAPS, {
  bone: ['.........XX.','........XXX.','........Xx..','.......Xx...','......Xx....','.....Xx.....','....Xx......','...Xx.......','.XXXx.......','.XX.........','............','............'],
  rawIron: ITEM_MAPS.coal, rawGold: ITEM_MAPS.coal, rawCopper: ITEM_MAPS.coal,
  flint: ITEM_MAPS.coal, glowDust: ITEM_MAPS.seeds,
  wheatItem: ['..X.X.X.....','..xXxXx.....','...XXX......','..XxXxX.....','...XXX......','....H.......','....H.......','...HH.......','...H........','...H........','............','............'],
  book: ['............','...XXXXXX...','..XXXXXXX...','.XXXXXXXX...','.XSSSSSSX...','.XSSSSSSX...','.XSSSSSSX...','.XSSSSSSX...','.XXXXXXXX...','..XXXXXXX...','............','............'],
  string: ['............','...XXXX.....','..X....X....','..X.XX.X....','..X.X..X....','...X..X.....','......X.....','.....X......','...XX.......','..X.........','............','............'],
  arrow: ['.........XXX','.........XX.','........X.X.','.......H....','......H.....','.....H......','....H.......','.S.H........','..SH........','.HS.........','S..S........','............'],
});
const ITEM_TONES: Record<string, Record<string, string>> = {
  rawIron: { X: '#bba18c', x: '#e1c6aa' },
  rawGold: { X: '#c99b37', x: '#f7d265' },
  rawCopper: { X: '#b47350', x: '#6ca68b' },
  flint: { X: '#3d3d42', x: '#77777d' },
  glowDust: { X: '#cda33a', x: '#f4d36c' },
  wheatItem: { X: '#b59535', x: '#ddc25b', H: '#827d2d' },
  book: { X: '#825132', S: '#e2d8ad' },
  string: { X: '#e1ded4' },
  arrow: { X: '#b5b7ba', H: '#86643d', S: '#e5e2d9' },
  wood: { X: '#9a6b39', x: '#c49a5f', o: '#6e4a24', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  stone: { X: '#8f8f8f', x: '#b8b8b8', o: '#646464', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  diamond: { X: '#3dd6c4', x: '#9ff8ec', o: '#1f9e90', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  gold: { X: '#f2c53d', x: '#ffe98a', o: '#b8912a', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  iron: { X: '#d8d8d8', x: '#f4f4f4', o: '#9a9a9a', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  seeds: { X: '#5a9e2a', x: '#8fd44f', o: '#3d7a1c', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  /* —— 扩展物品配色（键须覆盖对应 ITEM_MAPS 用到的所有字母）—— */
  coal: { X: '#2e2e33', x: '#4c4c54' },
  bread: { X: '#c88a3a', x: '#e8b86a', H: '#f0e2b4', o: '#8a5a24' },
  meat: { X: '#a04828', x: '#c87a4a', H: '#e8d0b0', o: '#6a2a14' },
  gapple: { X: '#f2c53d', x: '#fff0a0', L: '#5a9e2a' },
  carrot: { X: '#e87a1a', x: '#ffa040', L: '#4a8f2a' },
  fish: { X: '#8aa8c8', x: '#b8d0e8', K: '#2a3a4a' },
  snowball: { X: '#e8eef8', x: '#ffffff' },
  egg: { X: '#e8dcc8', x: '#f8f0e0' },
  pearl: { X: '#2a8a7a', x: '#5ad0b8', K: '#123c38' },
  feather: { X: '#f0f0f0', x: '#ffffff', G: '#8a8a8a' },
  shears: { X: '#d8d8d8', H: '#d84848' },
  rod: { X: '#9a6b39', S: '#e8e2d0', K: '#7a7a7a' },
  bucket: { X: '#d8d8d8', x: '#f4f4f4', o: '#8a8a8a' },
  bucketW: { X: '#d8d8d8', x: '#f4f4f4', o: '#8a8a8a', W: '#3a6ad0' },
  chestplate: { X: '#d8d8d8', x: '#f4f4f4' },
  bone: { X: '#e8e4d8', x: '#f8f4e8' },
  /* —— 熔炉配套物品配色（铁锭 / 生肉 / 熟鱼 / 木棍）—— */
  ingot: { X: '#d8d8d8', x: '#f4f4f4', o: '#9a9a9a' },
  meatRaw: { X: '#e08a7a', x: '#f4b8a8', H: '#f4d8c8', o: '#b85a48' },
  fishCooked: { X: '#c8863a', x: '#e8ac5c', K: '#6a4218' },
  stick: { X: '#9a6b39', x: '#c49a5f' },
  /* —— 矿物材料 / 新工具配色 —— */
  gem: { X: '#4aedd9', x: '#aef8ec', o: '#1f9e90' },
  emerald: { X: '#2ac14a', x: '#8af08a', o: '#1a8a30' },
  ingotG: { X: '#f2c53d', x: '#ffe98a', o: '#b8912a' },
  ingotC: { X: '#e08040', x: '#f4b084', o: '#a05828' },
};
function itemTone(it: ItemDefinition): Record<string, string> {
  if (ITEM_TONES[it.kind]) return ITEM_TONES[it.kind]; // 扩展物品按种类直接配色
  if (it.kind === 'seeds') return ITEM_TONES.seeds;
  if (it.kind === 'helmet') return ITEM_TONES.iron;
  if (it.kind === 'apple') return { X: '#e03030', x: '#ff9a9a', o: '#a01818', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f' };
  const c = it.col;
  if (c === 0x9a6b39) return ITEM_TONES.wood;
  if (c === 0x8f8f8f) return ITEM_TONES.stone;
  if (c === 0x4aedd9) return ITEM_TONES.diamond;
  if (c === 0xf2c53d) return ITEM_TONES.gold;
  return ITEM_TONES.iron;
}
function makeItemIcon(id: number) {
  const it = ITEMS[id];
  const map = ITEM_MAPS[it.kind];
  const base = makePixIcon(map, itemTone(it), false, 3);
  const c = document.createElement('canvas');
  c.width = 48; c.height = 48;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for item icon');
  g.imageSmoothingEnabled = false;
  g.drawImage(base, (48 - base.width) >> 1, (48 - base.height) >> 1);
  return c;
}
const uiIconCache = new Map<number, HTMLCanvasElement>();
export function iconFor(type: number) {
  const cached = uiIconCache.get(type);
  if (cached) return cached;
  const icon = isItem(type) ? makeItemIcon(type) : makeIcon(type);
  uiIconCache.set(type, icon);
  return icon;
}
/* —— 手持物品的像素贴图（与物品栏图标完全一致，最近邻采样保持锐利）—— */
const spriteTexCache = new Map<number, THREE.CanvasTexture>();
function itemSpriteTexture(id: number) {
  let t = spriteTexCache.get(id);
  if (!t) {
    t = new THREE.CanvasTexture(iconFor(id));
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    spriteTexCache.set(id, t);
  }
  return t;
}
const spriteMatCache = new Map<number, THREE.MeshBasicMaterial>();
export function itemSpriteMaterial(id: number) {
  if (!spriteMatCache.has(id)) spriteMatCache.set(id, new THREE.MeshBasicMaterial({
    map: itemSpriteTexture(id), alphaTest: 0.5, side: THREE.DoubleSide,
  }));
  return spriteMatCache.get(id);
}
const spriteGeoCache = new Map<number, THREE.BufferGeometry>();
// Extrude the opaque silhouette so tools remain visible edge-on. Shared by
// first-person hands, third-person hands and dropped item entities.
export function itemSpriteGeometry(id: number) {
  if (spriteGeoCache.has(id)) return spriteGeoCache.get(id);
  const cv = iconFor(id), w = cv.width, h = cv.height;
  const context = cv.getContext('2d');
  if (!context) throw new Error('2D canvas context unavailable for sprite geometry');
  const pixels = context.getImageData(0, 0, w, h).data;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const quad = (corners: number[][], tex: number[][]) => {
    const v = positions.length / 3;
    for (const c of corners) positions.push(...c);
    for (const t of tex) uvs.push(...t);
    indices.push(v, v+1, v+2, v, v+2, v+3);
  };
  const depth = 1 / 32;
  for (const z of [-depth, depth]) quad([[-0.5,-0.5,z],[0.5,-0.5,z],[0.5,0.5,z],[-0.5,0.5,z]], [[0,0],[1,0],[1,1],[0,1]]);
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && pixels[(y*w+x)*4+3] >= 128;
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    if (!opaque(x,y)) continue;
    const x0=x/w-0.5,x1=(x+1)/w-0.5,y0=0.5-(y+1)/h,y1=0.5-y/h;
    const tex = Array.from({length:4},()=>[(x+0.5)/w,1-(y+0.5)/h]);
    if (!opaque(x-1,y)) quad([[x0,y0,-depth],[x0,y0,depth],[x0,y1,depth],[x0,y1,-depth]],tex);
    if (!opaque(x+1,y)) quad([[x1,y0,depth],[x1,y0,-depth],[x1,y1,-depth],[x1,y1,depth]],tex);
    if (!opaque(x,y-1)) quad([[x0,y1,depth],[x1,y1,depth],[x1,y1,-depth],[x0,y1,-depth]],tex);
    if (!opaque(x,y+1)) quad([[x0,y0,-depth],[x1,y0,-depth],[x1,y0,depth],[x0,y0,depth]],tex);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(indices); geo.computeVertexNormals();
  spriteGeoCache.set(id,geo);
  return geo;
}
const CREATIVE_ITEMS = [IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IT_WHEAT, IT_FLINT, IT_GLOWSTONE_DUST, IT_BOOK, IT_STRING, IT_ARROW, GRASS, DIRT, STONE, COBBLE, MOSS_COBBLE, STONE_BRICKS, SANDSTONE, OBSIDIAN, COAL_ORE, IRON_ORE, COPPER_ORE, GOLD_ORE, DIAMOND_ORE, EMERALD_ORE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, COPPER_BLOCK, EMERALD_BLOCK, QUARTZ, PLANKS, LOG, LEAVES, BOOKSHELF, GLASS, BRICKS, GLOWSTONE, SAND, GRAVEL, SNOW, ICE, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, WATER, LAVA, BEDROCK, CANDLE, TORCH, TALL_GRASS, DANDELION, POPPY, WHEAT, CHEST, FURNACE, BED, IT_SWORD_W, IT_SWORD_S, IT_SWORD_I, IT_SWORD_G, IT_SWORD_D, IT_PICK_W, IT_PICK_S, IT_PICK_I, IT_PICK_G, IT_PICK_D, IT_AXE_I, IT_AXE_G, IT_AXE_D, IT_SHOVEL_W, IT_SHOVEL_S, IT_SHOVEL_I, IT_SHOVEL_G, IT_SHOVEL_D, IT_HELMET, IT_CHESTPLATE, IT_APPLE, IT_GAPPLE, IT_BREAD, IT_PORK_RAW, IT_PORKCHOP, IT_BEEF_RAW, IT_STEAK, IT_CARROT, IT_COD, IT_COD_COOKED, IT_FLESH, IT_BONE, IT_COAL, IT_IRON_INGOT, IT_GOLD_INGOT, IT_COPPER_INGOT, IT_DIAMOND, IT_EMERALD, IT_STICK, IT_FEATHER, IT_SNOWBALL, IT_EGG, IT_PEARL, IT_SHEARS, IT_ROD, IT_BUCKET, IT_BUCKET_W, IT_SEEDS, IT_BOW];
for (const id of CREATIVE_ITEMS) {
  const d = document.createElement('div');
  d.className = 'invSlot';
  d.title = nameOf(id);
  d.setAttribute('role', 'button'); d.tabIndex = 0; d.setAttribute('aria-label', nameOf(id));
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for pixel icon');
  g.imageSmoothingEnabled = false;
  g.drawImage(iconFor(id), 0, 0);
  d.appendChild(cv);
  const choose = () => {
    slots[selIdx] = { type: id, count: 64 };
    updateHotbar(); updateHeld(); sndClick();
  };
  d.addEventListener('click', choose);
  d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
  invGrid.appendChild(d);
}
export function openInventory() {
  if (invOpen) return;
  invOpen = true;
  releaseGameInput(false);
  invPanel.classList.add('open');
  for (const k in keys) keys[k] = false;
  _setMouseR(false); _setMouseL(false);
}
export function closeInventory(showPause: boolean) {
  if (!invOpen) return;
  invOpen = false;
  invPanel.classList.remove('open');
  if (showPause) overlayEl.style.display = 'flex';
  else {
    lockPointer();
    // 若指针锁定被浏览器冷却拒绝，则回退到暂停菜单（避免卡在无光标状态）
    setTimeout(() => { if (!locked && !invOpen && !dead) overlayEl.style.display = 'flex'; }, 350);
  }
}
export function setCreative(on: boolean) {
  _setCreative(on);
  if (!creative) _setFlying(false);
  showToast(creative ? T('toastCreative') : T('toastSurvival'));
  sndClick();
}

export function makePixIcon(map: string[], colors: Record<string, string>, half = false, scale = 2) {
  const h = map.length, w = map[0].length, s = scale;
  const cv = document.createElement('canvas');
  cv.width = w * s + 2; cv.height = h * s + 2;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for pixel icon');
  const offs = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]];
  for (const [ox, oy] of offs) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = map[y][x];
      if (!ch || ch === '.') continue;
      if (half && x >= Math.ceil(w / 2)) continue;
      g.fillStyle = (ox === 0 && oy === 0) ? (colors[ch] || '#1c1c1c') : '#1c1c1c';
      g.fillRect(1 + x * s + ox, 1 + y * s + oy, s, s);
    }
  }
  return cv;
}
