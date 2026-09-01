/* 我的世界 — 网页版
 * 创造模式物品库 + 像素图标工具
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { T, _setCreative, _setFlying, creative, dead, flying } from './config';
import { BEDROCK, BOOKSHELF, BRICKS, CANDLE, CHEST, COAL_ORE, COBBLE, DANDELION, DIAMOND_BLOCK, DIAMOND_ORE, DIRT, GLASS, GLOWSTONE, GOLD_BLOCK, GRASS, GRAVEL, ICE, IRON_BLOCK, IRON_ORE, ITEMS, IT_APPLE, IT_AXE_D, IT_AXE_I, IT_BOW, IT_BREAD, IT_BUCKET, IT_BUCKET_W, IT_CARROT, IT_CHESTPLATE, IT_COAL, IT_COD, IT_EGG, IT_FEATHER, IT_GAPPLE, IT_HELMET, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_PICK_I, IT_PICK_S, IT_PICK_W, IT_PORKCHOP, IT_ROD, IT_SEEDS, IT_SHEARS, IT_SHOVEL_D, IT_SHOVEL_I, IT_SNOWBALL, IT_STEAK, IT_SWORD_D, IT_SWORD_G, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, LEAVES, LOG, MOSS_COBBLE, OBSIDIAN, PLANKS, POPPY, PUMPKIN, QUARTZ, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TALL_GRASS, TORCH, WATER, WHEAT, WOOL_BLUE, WOOL_RED, WOOL_WHITE, isItem, nameOf } from './blocks';
import { keys } from './player';
import { makeIcon, selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, lockPointer, locked, mouseL, mouseR, overlayEl } from './input';
import { sndClick } from './audio';


/* ============================================================
   创造模式物品库 + 提示气泡
============================================================ */
const toastEl = document.getElementById('toast');
let toastTimer = 0;
export function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 2200);
}

const invPanel = document.getElementById('invPanel');
const invGrid = document.getElementById('invGrid');
export let invOpen = false;
/* —— 物品（剑/镐/头盔/苹果/种子）精细像素图标（12x12 多层次明暗）—— */
const ITEM_MAPS = {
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
};
const ITEM_TONES = {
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
};
function itemTone(it) {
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
function makeItemIcon(id) {
  const it = ITEMS[id];
  const map = ITEM_MAPS[it.kind];
  const base = makePixIcon(map, itemTone(it), false, 3);
  const c = document.createElement('canvas');
  c.width = 48; c.height = 48;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(base, (48 - base.width) >> 1, (48 - base.height) >> 1);
  return c;
}
export function iconFor(type) { return isItem(type) ? makeItemIcon(type) : makeIcon(type); }
/* —— 手持物品的像素贴图（与物品栏图标完全一致，最近邻采样保持锐利）—— */
const spriteTexCache = new Map();
function itemSpriteTexture(id) {
  let t = spriteTexCache.get(id);
  if (!t) {
    t = new THREE.CanvasTexture(iconFor(id));
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    spriteTexCache.set(id, t);
  }
  return t;
}
export function itemSpriteMaterial(id) {
  return new THREE.MeshBasicMaterial({ map: itemSpriteTexture(id), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
}
const CREATIVE_ITEMS = [GRASS, DIRT, STONE, COBBLE, MOSS_COBBLE, STONE_BRICKS, SANDSTONE, OBSIDIAN, COAL_ORE, IRON_ORE, DIAMOND_ORE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, QUARTZ, PLANKS, LOG, LEAVES, BOOKSHELF, GLASS, BRICKS, GLOWSTONE, SAND, GRAVEL, SNOW, ICE, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, WATER, BEDROCK, CANDLE, TORCH, TALL_GRASS, DANDELION, POPPY, WHEAT, CHEST, IT_SWORD_W, IT_SWORD_S, IT_SWORD_I, IT_SWORD_G, IT_SWORD_D, IT_PICK_W, IT_PICK_S, IT_PICK_I, IT_PICK_G, IT_PICK_D, IT_AXE_I, IT_AXE_D, IT_SHOVEL_I, IT_SHOVEL_D, IT_HELMET, IT_CHESTPLATE, IT_APPLE, IT_GAPPLE, IT_BREAD, IT_PORKCHOP, IT_STEAK, IT_CARROT, IT_COD, IT_COAL, IT_FEATHER, IT_SNOWBALL, IT_EGG, IT_PEARL, IT_SHEARS, IT_ROD, IT_BUCKET, IT_BUCKET_W, IT_SEEDS, IT_BOW];
for (const id of CREATIVE_ITEMS) {
  const d = document.createElement('div');
  d.className = 'invSlot';
  d.title = nameOf(id);
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(iconFor(id), 0, 0);
  d.appendChild(cv);
  d.addEventListener('click', () => {
    slots[selIdx] = { type: id, count: 64 };
    updateHotbar(); updateHeld(); sndClick();
  });
  invGrid.appendChild(d);
}
export function openInventory() {
  if (invOpen) return;
  invOpen = true;
  invPanel.classList.add('open');
  for (const k in keys) keys[k] = false;
  _setMouseL(_setMouseR(false));
  if (document.pointerLockElement) document.exitPointerLock();
}
export function closeInventory(showPause) {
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
export function setCreative(on) {
  _setCreative(on);
  if (!creative) _setFlying(false);
  showToast(creative ? T('toastCreative') : T('toastSurvival'));
  sndClick();
}

export function makePixIcon(map, colors, half?, scale?) {
  const h = map.length, w = map[0].length, s = scale || 2;
  const cv = document.createElement('canvas');
  cv.width = w * s + 2; cv.height = h * s + 2;
  const g = cv.getContext('2d');
  const offs = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]];
  for (const [ox, oy] of offs) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = map[y][x];
      if (ch === '.') continue;
      if (half && x >= Math.ceil(w / 2)) continue;
      g.fillStyle = (ox === 0 && oy === 0) ? colors[ch] : '#1c1c1c';
      g.fillRect(1 + x * s + ox, 1 + y * s + oy, s, s);
    }
  }
  return cv;
}
