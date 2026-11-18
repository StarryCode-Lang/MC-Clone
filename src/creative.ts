import { IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IT_WHEAT, IT_FLINT, IT_GLOWSTONE_DUST, IT_BOOK, IT_STRING, IT_ARROW, IT_LEATHER, IT_MUTTON_RAW, IT_MUTTON_COOKED, IT_CHICKEN_RAW, IT_CHICKEN_COOKED } from './blocks';
/* 我的世界 — 网页版
 * 创造模式物品库 + 像素图标工具
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { T, _setCreative, _setFlying, creative, dead } from './config';
import { IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS, IT_IRON_LEGGINGS, IT_IRON_BOOTS, IT_GOLD_HELMET, IT_GOLD_CHESTPLATE, IT_GOLD_LEGGINGS, IT_GOLD_BOOTS, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS } from './blocks';
import { BED, BEDROCK, BLOCKS, BOOKSHELF, BRICKS, CANDLE, CHEST, ENCHANTING_TABLE, COAL_ORE, COBBLE, COPPER_BLOCK, COPPER_ORE, DANDELION, DIAMOND_BLOCK, DIAMOND_ORE, DIRT, EMERALD_BLOCK, EMERALD_ORE, FARMLAND, FURNACE, GLASS, GLOWSTONE, GOLD_BLOCK, GOLD_ORE, GRASS, GRAVEL, ICE, IRON_BLOCK, IRON_ORE, ITEMS, IT_APPLE, IT_AXE_D, IT_AXE_G, IT_AXE_I, IT_BEEF_RAW, IT_BONE, IT_BONE_MEAL, IT_BOW, IT_BREAD, IT_BUCKET, IT_BUCKET_W, IT_CARROT, IT_POTATO, IT_BAKED_POTATO, IT_CHESTPLATE, IT_COAL, IT_COD, IT_COD_COOKED, IT_COPPER_INGOT, IT_DIAMOND, IT_EGG, IT_EMERALD, IT_FEATHER, IT_FLESH, IT_GAPPLE, IT_GOLD_INGOT, IT_HELMET, IT_HOE_W, IT_IRON_INGOT, IT_LAPIS, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_PICK_I, IT_PICK_S, IT_PICK_W, IT_PORK_RAW, IT_PORKCHOP, IT_ROD, IT_SEEDS, IT_SHEARS, IT_SHOVEL_D, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W, IT_SNOWBALL, IT_STEAK, IT_STICK, IT_SWORD_D, IT_SWORD_G, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, LAPIS_ORE, LAPIS_BLOCK, LAVA, LEAVES, LOG, MOSS_COBBLE, OBSIDIAN, PLANKS, POPPY, PUMPKIN, QUARTZ, REDSTONE_ORE, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TALL_GRASS, TORCH, WATER, WHEAT, WOOL_BLUE, WOOL_RED, WOOL_WHITE, IT_ENCH_BOOK, ANVIL, GRINDSTONE, CRAFTING_TABLE, isBlockItem, isItem, nameOf,
  IT_DYE_RED, IT_DYE_ORANGE, IT_DYE_YELLOW, IT_DYE_LIME, IT_DYE_GREEN, IT_DYE_CYAN, IT_DYE_LIGHT_BLUE, IT_DYE_PURPLE,
  IT_DYE_MAGENTA, IT_DYE_PINK, IT_DYE_BROWN, IT_DYE_BLACK, IT_DYE_GRAY, IT_DYE_LIGHT_GRAY, IT_DYE_BLUE,
  ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY,
  SUGAR_CANE, MELON, IT_SUGAR, IT_PAPER, IT_BEETROOT, IT_BEETROOT_SEEDS, IT_MELON_SLICE, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS,
  WOOL_ORANGE, WOOL_YELLOW, WOOL_LIME, WOOL_GREEN, WOOL_CYAN, WOOL_LIGHT_BLUE, WOOL_PURPLE, WOOL_MAGENTA, WOOL_PINK, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, WOOL_LIGHT_GRAY,
  RS_WIRE, RS_TORCH, RS_LAMP, LEVER, BUTTON_WOOD, BUTTON_STONE, IT_REDSTONE,
  REDSTONE_BLOCK, IT_REPEATER, IT_COMPARATOR, DISPENSER, DROPPER, HOPPER, OBSERVER, IT_MINECART, IT_TOTEM, IT_AMETHYST_SHARD, AMETHYST_BLOCK, CHERRY_LOG, CHERRY_LEAVES, GLASS_PANE, IRON_BARS, LANTERN, IT_COOKIE, DAYLIGHT_SENSOR, TARGET_BLOCK, PISTON_BASE, STICKY_PISTON_BASE, RAIL_X, PRAIL_X_OFF, DRAIL_X_OFF,
  SLIME_BLOCK, HONEY_BLOCK,
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, // R78 下界群系地表：灵魂沙 / 绯红菌岩 / 诡异菌岩（玄武岩三角洲走既有 BASALT）
  RED_STAINED_PANE, BEEHIVE, BANNER_RED, BLUE_STAINED_PANE, YELLOW_STAINED_PANE, GREEN_STAINED_PANE, BANNER_BLUE, BANNER_WHITE, // R54+R55 农业自动化/建筑装饰
  STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS, STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE, STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS, STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ, // R59 建筑装饰 III：楼梯/台阶/墙（ext 888-899）
  STAIRS_WHITE_TERRACOTTA, SLAB_WHITE_TERRACOTTA, WALL_WHITE_TERRACOTTA, STAIRS_ORANGE_TERRACOTTA, SLAB_ORANGE_TERRACOTTA, WALL_ORANGE_TERRACOTTA, STAIRS_RED_TERRACOTTA, SLAB_RED_TERRACOTTA, WALL_RED_TERRACOTTA, STAIRS_BLACK_TERRACOTTA, SLAB_BLACK_TERRACOTTA, WALL_BLACK_TERRACOTTA, STAIRS_CYAN_TERRACOTTA, SLAB_CYAN_TERRACOTTA, WALL_CYAN_TERRACOTTA, // R61 染色陶瓦楼梯/台阶/墙 ×5 主色（ext 900-914）
  STAIRS_ANDESITE, SLAB_ANDESITE, WALL_ANDESITE, STAIRS_DIORITE, SLAB_DIORITE, WALL_DIORITE, STAIRS_GRANITE, SLAB_GRANITE, WALL_GRANITE, // R73 建筑装饰 VI：石材楼梯/台阶/墙 ×3（安山岩/闪长岩/花岗岩，ext 930-938）
  STAIRS_TILE, SLAB_TILE, WALL_TILE, STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, END_STONE_BRICKS, // R77 建筑装饰 VII：瓷砖（石英砖语义）/海晶石三形 + 末地石砖（ext 939-945）
  MAGENTA_STAINED_PANE, LIME_STAINED_PANE, PINK_STAINED_PANE, GRAY_STAINED_PANE, LIGHT_GRAY_STAINED_PANE, BROWN_STAINED_PANE, // R61 染色玻璃板扩展 ×6 新色（ext 915-920）
  SWEET_BERRY_BUSH, IT_SWEET_BERRIES, CACTUS, // R67 农业 III：甜浆果丛/甜浆果/仙人掌（ext 921/929 + IT 430）
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS, SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, // R67 装饰 V：黑石家族 + 平滑·切制石族（ext 922-928）
  ITEM_FRAME, NOTE_BLOCK, JUKEBOX, SNOW_LAYER, IT_GUNPOWDER, IT_DISC, IT_DISC_CAT, IT_MUSHROOM_STEW, IT_CAKE, IT_PUMPKIN_PIE, IT_BEETROOT_SOUP, IT_GOLDEN_CARROT,
  TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_IRON, IT_GLASS_BOTTLE, IT_WATER_BOTTLE, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_SADDLE,
  IT_NETHER_WART, IT_BLAZE_POWDER, IT_POTION_AWKWARD, IT_POTION_POISON,
  IT_SHIELD, IT_LEAD, IT_MILK_BUCKET, IT_SPIDER_EYE, IT_FERMENTED_SPIDER_EYE, IT_POTION_WEAKNESS, IT_PAINTING, IT_SPLASH_SPEED, IT_SPLASH_HEAL, IT_SPLASH_REGEN, IT_SPLASH_STRENGTH, IT_SPLASH_WEAKNESS, IT_SPLASH_POISON_EXT, IT_SPLASH_POISON_II, IT_SPLASH_WEAKNESS_EXT, IT_FIREWORK_ROCKET,
  IT_SPLASH_SPEED_EXT, IT_SPLASH_STRENGTH_EXT, IT_SPLASH_REGEN_EXT, IT_SPLASH_HEAL_II, IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II,
  // D89 药水修饰产物（长效 / 强效）
  IT_POTION_SPEED_EXT, IT_POTION_STRENGTH_EXT, IT_POTION_REGEN_EXT, IT_POTION_POISON_EXT, IT_POTION_WEAKNESS_EXT,
  IT_POTION_HEAL_II, IT_POTION_SPEED_II, IT_POTION_STRENGTH_II, IT_POTION_REGEN_II, IT_POTION_POISON_II,
  IT_CROSSBOW, IT_TRIPWIRE_HOOK,
  // 第四轮批次 A（D104-108）
  IT_TRIDENT, IT_FLINT_AND_STEEL, IT_ENCH_GOLDEN_APPLE, TIPPED_OF_SPLASH,
  // 第四轮批次 B（D113）：经验瓶
  IT_EXP_BOTTLE,
  IT_GOLD_NUGGET, IT_GLISTERING_MELON, IT_EXPLORER_MAP, IT_FIREWORK_2, IT_FIREWORK_3, IT_RABBIT_HIDE, IT_RABBIT_FOOT, IT_RABBIT_RAW, IT_RABBIT_COOKED, IT_PHANTOM_MEMBRANE, IT_COMPASS, IT_CLOCK,
  IT_SALMON, IT_SALMON_COOKED, IT_PUFFERFISH, IT_TROPICAL_FISH, IT_INK_SAC,
  IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT, IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT,
  IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT,
  IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_LEAPING, IT_POTION_LEAPING_EXT, IT_POTION_LEAPING_II,
  IT_POTION_INVIS, IT_POTION_INVIS_EXT, IT_POTION_HARMING, IT_POTION_HARMING_II,
  IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_EXT, IT_POTION_SLOWNESS_IV,
  IT_SPLASH_SLOW_FALLING, IT_SPLASH_SLOW_FALLING_EXT, IT_SPLASH_LEAPING, IT_SPLASH_LEAPING_EXT, IT_SPLASH_LEAPING_II,
  IT_SPLASH_INVIS, IT_SPLASH_INVIS_EXT, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II,
  IT_SPLASH_SLOWNESS, IT_SPLASH_SLOWNESS_EXT, IT_SPLASH_SLOWNESS_IV,
  IT_LINGER_HEAL, IT_LINGER_REGEN, IT_LINGER_SPEED, IT_LINGER_STRENGTH, IT_LINGER_POISON, IT_LINGER_WEAKNESS, IT_SLIME_BALL,
} from './blocks';
import { keys } from './player';
import { makeIcon, selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, lockPointer, locked, overlayEl, releaseGameInput } from './input';
import { sndClick } from './audio';
import type { ItemDefinition } from './blocks';
import { ITEM_MAPS, ITEM_TONES } from './creative_icon_data';
import { achvOpenInventory } from './achievements';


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
function itemTone(it: ItemDefinition): Record<string, string> {
  // 护甲四件按材质上色（皮革 / 铁 / 金 / 钻石），同一套像素图复用到不同材质
  if (it.kind === 'helmet' || it.kind === 'chestplate' || it.kind === 'leggings' || it.kind === 'boots') {
    if (it.col === 0xa06a3a) return ITEM_TONES.leather;
    if (it.col === 0x4aedd9) return ITEM_TONES.diamond;
    if (it.col === 0xf2c53d) return ITEM_TONES.gold;
    if (it.col === 0x4a3f3a) return ITEM_TONES.netherite; // R29：下界合金
    return ITEM_TONES.iron;
  }
  if (it.kind === 'tippedArrow') {
    // 药水箭：箭头按对应喷溅药水的颜色（item.col 由 blocks 的生成循环复制）
    const c = '#' + (it.col ?? 0x4e9331).toString(16).padStart(6, '0');
    return { X: c, x: c, H: '#86643d', S: '#e5e2d9' };
  }
  if (ITEM_TONES[it.kind]) return ITEM_TONES[it.kind]; // 扩展物品按种类直接配色
  if (it.kind === 'seeds') return ITEM_TONES.seeds;
  if (it.kind === 'apple') return { X: '#e03030', x: '#ff9a9a', o: '#a01818', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f' };
  const c = it.col;
  if (c === 0x9a6b39) return ITEM_TONES.wood;
  if (c === 0x8f8f8f) return ITEM_TONES.stone;
  if (c === 0x4aedd9) return ITEM_TONES.diamond;
  if (c === 0xf2c53d) return ITEM_TONES.gold;
  if (c === 0x4a3f3a) return ITEM_TONES.netherite; // R29：下界合金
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
  const icon = isItem(type) && !isBlockItem(type) ? makeItemIcon(type) : makeIcon(type);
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
const CREATIVE_ITEMS = [IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IT_WHEAT, IT_FLINT, IT_GLOWSTONE_DUST, IT_BOOK, IT_STRING, IT_ARROW, GRASS, DIRT, STONE, COBBLE, MOSS_COBBLE, STONE_BRICKS, SANDSTONE, OBSIDIAN, COAL_ORE, IRON_ORE, COPPER_ORE, GOLD_ORE, DIAMOND_ORE, EMERALD_ORE, LAPIS_ORE, REDSTONE_ORE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, COPPER_BLOCK, EMERALD_BLOCK, QUARTZ, PLANKS, LOG, LEAVES, BOOKSHELF, GLASS, BRICKS, GLOWSTONE, SAND, GRAVEL, SNOW, SNOW_LAYER, ICE, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, MELON, WATER, LAVA, BEDROCK, CANDLE, TORCH, TALL_GRASS, DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY, SUGAR_CANE, WHEAT, CHEST, FURNACE, BED, ENCHANTING_TABLE, ANVIL, GRINDSTONE, CRAFTING_TABLE, FARMLAND, IT_SWORD_W, IT_SWORD_S, IT_SWORD_I, IT_SWORD_G, IT_SWORD_D, IT_PICK_W, IT_PICK_S, IT_PICK_I, IT_PICK_G, IT_PICK_D, IT_AXE_I, IT_AXE_G, IT_AXE_D, IT_SHOVEL_W, IT_SHOVEL_S, IT_SHOVEL_I, IT_SHOVEL_G, IT_SHOVEL_D, IT_HOE_W, IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS, IT_HELMET, IT_CHESTPLATE, IT_IRON_LEGGINGS, IT_IRON_BOOTS, IT_GOLD_HELMET, IT_GOLD_CHESTPLATE, IT_GOLD_LEGGINGS, IT_GOLD_BOOTS, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS, IT_APPLE, IT_GAPPLE, IT_BREAD, IT_PORK_RAW, IT_PORKCHOP, IT_BEEF_RAW, IT_STEAK, IT_CARROT, IT_POTATO, IT_BAKED_POTATO, IT_BEETROOT, IT_MELON_SLICE, IT_COD, IT_COD_COOKED, IT_FLESH, IT_BONE, IT_BONE_MEAL, IT_COAL, IT_IRON_INGOT, IT_GOLD_INGOT, IT_COPPER_INGOT, IT_DIAMOND, IT_EMERALD, IT_STICK, IT_FEATHER, IT_LEATHER, IT_MUTTON_RAW, IT_MUTTON_COOKED, IT_CHICKEN_RAW, IT_CHICKEN_COOKED, IT_SNOWBALL, IT_EGG, IT_PEARL, IT_SHEARS, IT_ROD, IT_BUCKET, IT_BUCKET_W, IT_SEEDS, IT_BEETROOT_SEEDS, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS, IT_SUGAR, IT_PAPER, IT_REDSTONE, IT_GUNPOWDER, IT_DISC, IT_DISC_CAT, IT_MUSHROOM_STEW, IT_CAKE, IT_PUMPKIN_PIE, IT_BEETROOT_SOUP, IT_GOLDEN_CARROT, IT_BOW, TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_IRON, IT_GLASS_BOTTLE, IT_WATER_BOTTLE, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_SADDLE, IT_NETHER_WART, IT_BLAZE_POWDER, IT_POTION_AWKWARD, IT_POTION_POISON, IT_SHIELD, IT_LEAD, IT_MILK_BUCKET, IT_SPIDER_EYE, IT_FERMENTED_SPIDER_EYE, IT_POTION_WEAKNESS, IT_POTION_SPEED_EXT, IT_POTION_STRENGTH_EXT, IT_POTION_REGEN_EXT, IT_POTION_POISON_EXT, IT_POTION_WEAKNESS_EXT, IT_POTION_HEAL_II, IT_POTION_SPEED_II, IT_POTION_STRENGTH_II, IT_POTION_REGEN_II, IT_POTION_POISON_II, IT_CROSSBOW, IT_TRIPWIRE_HOOK, IT_SPLASH_SPEED, IT_SPLASH_HEAL, IT_SPLASH_REGEN, IT_SPLASH_STRENGTH, IT_SPLASH_WEAKNESS, IT_SPLASH_POISON_EXT, IT_SPLASH_POISON_II, IT_SPLASH_WEAKNESS_EXT, IT_FIREWORK_ROCKET, IT_SPLASH_SPEED_EXT, IT_SPLASH_STRENGTH_EXT, IT_SPLASH_REGEN_EXT, IT_SPLASH_HEAL_II, IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II,
  // 第四轮批次 A（D104-108）+ 批次 B（D113）
  IT_TRIDENT, IT_FLINT_AND_STEEL, IT_ENCH_GOLDEN_APPLE, ...TIPPED_OF_SPLASH.map(x => x[1]), IT_LINGER_HEAL, IT_LINGER_REGEN, IT_LINGER_SPEED, IT_LINGER_STRENGTH, IT_LINGER_POISON, IT_LINGER_WEAKNESS, IT_EXP_BOTTLE,
  IT_GOLD_NUGGET, IT_GLISTERING_MELON, IT_EXPLORER_MAP, IT_FIREWORK_2, IT_FIREWORK_3, IT_RABBIT_HIDE, IT_RABBIT_FOOT, IT_RABBIT_RAW, IT_RABBIT_COOKED, IT_PHANTOM_MEMBRANE, IT_COMPASS, IT_CLOCK,
  REDSTONE_BLOCK, IT_REPEATER, IT_COMPARATOR, DISPENSER, DROPPER, HOPPER, OBSERVER, RAIL_X, PRAIL_X_OFF, DRAIL_X_OFF, IT_MINECART, IT_TOTEM, IT_AMETHYST_SHARD, AMETHYST_BLOCK, CHERRY_LOG, CHERRY_LEAVES, GLASS_PANE, IRON_BARS, LANTERN, IT_COOKIE, DAYLIGHT_SENSOR, TARGET_BLOCK, PISTON_BASE, STICKY_PISTON_BASE,
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, // R78 下界群系地表：灵魂沙 / 绯红菌岩 / 诡异菌岩（玄武岩三角洲走既有 BASALT）
  RED_STAINED_PANE, BEEHIVE, BANNER_RED, BLUE_STAINED_PANE, YELLOW_STAINED_PANE, GREEN_STAINED_PANE, BANNER_BLUE, BANNER_WHITE, STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS, STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE, STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS, STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ,
  STAIRS_WHITE_TERRACOTTA, SLAB_WHITE_TERRACOTTA, WALL_WHITE_TERRACOTTA, STAIRS_ORANGE_TERRACOTTA, SLAB_ORANGE_TERRACOTTA, WALL_ORANGE_TERRACOTTA, STAIRS_RED_TERRACOTTA, SLAB_RED_TERRACOTTA, WALL_RED_TERRACOTTA, STAIRS_BLACK_TERRACOTTA, SLAB_BLACK_TERRACOTTA, WALL_BLACK_TERRACOTTA, STAIRS_CYAN_TERRACOTTA, SLAB_CYAN_TERRACOTTA, WALL_CYAN_TERRACOTTA, // R61 染色陶瓦三形 ×5 主色
  STAIRS_ANDESITE, SLAB_ANDESITE, WALL_ANDESITE, STAIRS_DIORITE, SLAB_DIORITE, WALL_DIORITE, STAIRS_GRANITE, SLAB_GRANITE, WALL_GRANITE, // R73 石材三形 ×3（安山岩/闪长岩/花岗岩）
  STAIRS_TILE, SLAB_TILE, WALL_TILE, STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, END_STONE_BRICKS, // R77 瓷砖（石英砖语义）/海晶石三形 + 末地石砖（tile 复用 38/砂岩面序/349）
  MAGENTA_STAINED_PANE, LIME_STAINED_PANE, PINK_STAINED_PANE, GRAY_STAINED_PANE, LIGHT_GRAY_STAINED_PANE, BROWN_STAINED_PANE,
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS, SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, // R67 装饰 V：黑石家族 + 平滑·切制石族
  CACTUS, SWEET_BERRY_BUSH, IT_SWEET_BERRIES]; // R67 农业 III：仙人掌 / 甜浆果丛 / 甜浆果 // R61 染色玻璃板 ×6 新色 // R54+R55 农业自动化/建筑装饰 + R59 楼梯/台阶/墙 // R48 下界维度（下界岩 + 单格传送门） // D613 红石 V // D433 红石 II + D434 比较器 + D444 发射器/投掷器 + D448 漏斗

/* —— 创造库分类（C07）——
 * 分类只决定「归到哪个标签页」，物品总表 CREATIVE_ITEMS 仍是唯一权威来源：
 * 未列入任何分类的新物品会自动落到「材料」，因此新增物品不会从界面里消失。 */
const CATEGORIES: Array<{ id: string; label: string; items: number[] }> = [
  {
    id: 'building', label: 'catBuilding', items: [
      GRASS, DIRT, STONE, COBBLE, MOSS_COBBLE, STONE_BRICKS, SANDSTONE, BRICKS, PLANKS, LOG,
      GLASS, QUARTZ, OBSIDIAN, BEDROCK, SAND, GRAVEL, SNOW, ICE,
      NETHERRACK, // R48 下界岩（建筑页：官方 creative 目录的地形块位）
      POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS, // R67：黑石家族三件套（官方归建筑石族）
      SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, // R67：平滑石/平滑砂岩/切制砂岩/切制红砂岩
      IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, COPPER_BLOCK, EMERALD_BLOCK, LAPIS_BLOCK,
    ],
  },
  {
    id: 'nature', label: 'catNature', items: [
      LEAVES, TALL_GRASS, DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY, WHEAT, FARMLAND, PUMPKIN, MELON, SUGAR_CANE, WATER, LAVA,
      CACTUS, SWEET_BERRY_BUSH, IT_SWEET_BERRIES, // R67：仙人掌 / 甜浆果丛（种在耕地）/ 甜浆果（食物兼种植）
      SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, // R78：下界群系地表（官方归自然页——灵魂沙谷/绯红·诡异森林地表）
    ],
  },
  {
    id: 'deco', label: 'catDeco', items: [
      TORCH, CANDLE, GLOWSTONE, CHEST, FURNACE, BED, ENCHANTING_TABLE, ANVIL, GRINDSTONE, CRAFTING_TABLE, BOOKSHELF, ITEM_FRAME, IT_PAINTING,
      WOOL_WHITE, WOOL_RED, WOOL_BLUE, WOOL_ORANGE, WOOL_YELLOW, WOOL_LIME, WOOL_GREEN, WOOL_CYAN, WOOL_LIGHT_BLUE,
      WOOL_PURPLE, WOOL_MAGENTA, WOOL_PINK, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, WOOL_LIGHT_GRAY,
      RS_WIRE, RS_TORCH, RS_LAMP, LEVER, BUTTON_WOOD, BUTTON_STONE, REDSTONE_BLOCK, IT_REPEATER, IT_COMPARATOR, DISPENSER, DROPPER, HOPPER, OBSERVER, DAYLIGHT_SENSOR, TARGET_BLOCK, PISTON_BASE, STICKY_PISTON_BASE,
      SLIME_BLOCK, HONEY_BLOCK, // R40：官方 1.17 起归「红石方块」，本项目并入 deco 页
      OBSIDIAN_PORTAL_FRAME, PORTAL_GATE, // R48：下界传送门（框架 + 单格门体）
      BEEHIVE, // R54：蜂巢（农业自动化，官方归「功能性方块」——并入 deco 页近似）
      BANNER_RED, BANNER_BLUE, BANNER_WHITE, // R55：旗帜三色（官方无配方落地——crafting.ts 不在白名单，创造库直取边界）
      RED_STAINED_PANE, BLUE_STAINED_PANE, YELLOW_STAINED_PANE, GREEN_STAINED_PANE, // R55：染色玻璃板 4 主色（16 色官方，ext 号段不足——任务授权）
      STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS, // R59：石砖楼梯/台阶/墙（tile 复用 16）
      STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE, // R59：砂岩楼梯/台阶/墙（tile 复用 17/59/60）
      STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS, // R59：砖楼梯/台阶/墙（tile 复用 13）
      STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ, // R59：石英楼梯/台阶/墙（tile 复用 38）
      STAIRS_WHITE_TERRACOTTA, SLAB_WHITE_TERRACOTTA, WALL_WHITE_TERRACOTTA, // R61：白色染色陶瓦楼梯/台阶/墙（tile 复用 189）
      STAIRS_ORANGE_TERRACOTTA, SLAB_ORANGE_TERRACOTTA, WALL_ORANGE_TERRACOTTA, // R61：橙色染色陶瓦楼梯/台阶/墙（tile 复用 190）
      STAIRS_RED_TERRACOTTA, SLAB_RED_TERRACOTTA, WALL_RED_TERRACOTTA, // R61：红色染色陶瓦楼梯/台阶/墙（tile 复用 203）
      STAIRS_BLACK_TERRACOTTA, SLAB_BLACK_TERRACOTTA, WALL_BLACK_TERRACOTTA, // R61：黑色染色陶瓦楼梯/台阶/墙（tile 复用 204）
      STAIRS_CYAN_TERRACOTTA, SLAB_CYAN_TERRACOTTA, WALL_CYAN_TERRACOTTA, // R61：青色染色陶瓦楼梯/台阶/墙（tile 复用 198）
      STAIRS_ANDESITE, SLAB_ANDESITE, WALL_ANDESITE, // R73：安山岩楼梯/台阶/墙（tile 复用 16）
      STAIRS_DIORITE, SLAB_DIORITE, WALL_DIORITE, // R73：闪长岩楼梯/台阶/墙（tile 复用 38）
      STAIRS_GRANITE, SLAB_GRANITE, WALL_GRANITE, // R73：花岗岩楼梯/台阶/墙（tile 复用 13）
      STAIRS_TILE, SLAB_TILE, WALL_TILE, // R77：石英砖楼梯/台阶/墙（瓷砖=石英砖语义，tile 复用 38）
      STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, // R77：海晶石楼梯/台阶/墙（tile 复用砂岩面序）
      END_STONE_BRICKS, // R77：末地石砖整格（tile 复用 349）
      MAGENTA_STAINED_PANE, LIME_STAINED_PANE, PINK_STAINED_PANE, GRAY_STAINED_PANE, LIGHT_GRAY_STAINED_PANE, BROWN_STAINED_PANE, // R61：染色玻璃板新 6 色（tile 复用 223/226/227/228/229/233）
    ],
  },
  {
    id: 'tools', label: 'catTools', items: [
      IT_PICK_W, IT_PICK_S, IT_PICK_I, IT_PICK_G, IT_PICK_D,
      IT_AXE_I, IT_AXE_G, IT_AXE_D, IT_SHOVEL_W, IT_SHOVEL_S, IT_SHOVEL_I, IT_SHOVEL_G, IT_SHOVEL_D,
      IT_HOE_W, IT_SHEARS, IT_BUCKET, IT_BUCKET_W, IT_ROD, IT_BOW, IT_ARROW, IT_LEAD, IT_MILK_BUCKET, IT_FLINT_AND_STEEL,
      IT_COMPASS, IT_CLOCK, // R6-D（D182/183）指南针/时钟
    ],
  },
  {
    id: 'combat', label: 'catCombat', items: [
      IT_SWORD_W, IT_SWORD_S, IT_SWORD_I, IT_SWORD_G, IT_SWORD_D, IT_SHIELD, IT_CROSSBOW, IT_TRIDENT,
      // D106 药水箭 ×16（与喷溅一一对应）
      ...TIPPED_OF_SPLASH.map(x => x[1]),
      IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS,
      IT_HELMET, IT_CHESTPLATE, IT_IRON_LEGGINGS, IT_IRON_BOOTS,
      IT_GOLD_HELMET, IT_GOLD_CHESTPLATE, IT_GOLD_LEGGINGS, IT_GOLD_BOOTS,
      IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS,
    ],
  },
  {
    id: 'food', label: 'catFood', items: [
      IT_APPLE, IT_GAPPLE, IT_ENCH_GOLDEN_APPLE, IT_BREAD, IT_MUSHROOM_STEW, IT_CAKE, IT_PUMPKIN_PIE, IT_BEETROOT_SOUP, IT_GOLDEN_CARROT, IT_PORK_RAW, IT_PORKCHOP, IT_BEEF_RAW, IT_STEAK,
      IT_MUTTON_RAW, IT_MUTTON_COOKED, IT_CHICKEN_RAW, IT_CHICKEN_COOKED, IT_RABBIT_RAW, IT_RABBIT_COOKED,
      IT_CARROT, IT_POTATO, IT_BAKED_POTATO, IT_BEETROOT, IT_MELON_SLICE, IT_COD, IT_COD_COOKED, IT_FLESH,
      IT_SALMON, IT_SALMON_COOKED, IT_PUFFERFISH, IT_TROPICAL_FISH, // R7-A 四鱼
      IT_INK_SAC, // R7-C 墨囊（材料页经上方 import 亦可检索）
      IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT, IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT,
      IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT, // R7-A 水肺/夜视
      IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_LEAPING, IT_POTION_LEAPING_EXT, IT_POTION_LEAPING_II,
      IT_POTION_INVIS, IT_POTION_INVIS_EXT, IT_POTION_HARMING, IT_POTION_HARMING_II,
      IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_EXT, IT_POTION_SLOWNESS_IV,
      IT_SPLASH_SLOW_FALLING, IT_SPLASH_SLOW_FALLING_EXT, IT_SPLASH_LEAPING, IT_SPLASH_LEAPING_EXT, IT_SPLASH_LEAPING_II,
      IT_SPLASH_INVIS, IT_SPLASH_INVIS_EXT, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II,
      IT_SPLASH_SLOWNESS, IT_SPLASH_SLOWNESS_EXT, IT_SPLASH_SLOWNESS_IV, // R7-B 药水扩展 II
      IT_GLASS_BOTTLE, IT_WATER_BOTTLE, IT_POTION_AWKWARD, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_POTION_POISON, IT_SPLASH_POISON, IT_POTION_WEAKNESS, IT_SPLASH_SPEED, IT_SPLASH_HEAL, IT_SPLASH_REGEN, IT_SPLASH_STRENGTH, IT_SPLASH_WEAKNESS, IT_SPLASH_POISON_EXT, IT_SPLASH_POISON_II, IT_SPLASH_WEAKNESS_EXT, IT_FIREWORK_ROCKET,
      // D103 喷溅变体（修饰型饮用型 + 火药）
      IT_SPLASH_SPEED_EXT, IT_SPLASH_STRENGTH_EXT, IT_SPLASH_REGEN_EXT, IT_SPLASH_HEAL_II,
      IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II, IT_FIREWORK_2, IT_FIREWORK_3, // D126 飞行层级
      // D89 药水修饰产物（长效 / 强效）
      IT_POTION_SPEED_EXT, IT_POTION_STRENGTH_EXT, IT_POTION_REGEN_EXT, IT_POTION_POISON_EXT, IT_POTION_WEAKNESS_EXT,
      IT_POTION_HEAL_II, IT_POTION_SPEED_II, IT_POTION_STRENGTH_II, IT_POTION_REGEN_II, IT_POTION_POISON_II,
    ],
  },
  {
    id: 'materials', label: 'catMaterials', items: [
      IT_COAL, IT_IRON_INGOT, IT_GOLD_INGOT, IT_COPPER_INGOT, IT_DIAMOND, IT_EMERALD,
      IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, COAL_ORE, IRON_ORE, COPPER_ORE, GOLD_ORE, DIAMOND_ORE, EMERALD_ORE, LAPIS_ORE, REDSTONE_ORE,
      IT_STICK, IT_FEATHER, IT_LEATHER, IT_STRING, IT_FLINT, IT_BOOK, IT_GLOWSTONE_DUST, IT_BONE, IT_BONE_MEAL, IT_LAPIS, IT_ENCH_BOOK, IT_EXP_BOTTLE, IT_GOLD_NUGGET, IT_GLISTERING_MELON, IT_EXPLORER_MAP, IT_RABBIT_HIDE, IT_RABBIT_FOOT, IT_PHANTOM_MEMBRANE, IT_SLIME_BALL,
      IT_DYE_RED, IT_DYE_ORANGE, IT_DYE_YELLOW, IT_DYE_LIME, IT_DYE_GREEN, IT_DYE_CYAN, IT_DYE_LIGHT_BLUE,
      IT_DYE_PURPLE, IT_DYE_MAGENTA, IT_DYE_PINK, IT_DYE_BROWN, IT_DYE_BLACK, IT_DYE_GRAY, IT_DYE_LIGHT_GRAY, IT_DYE_BLUE,
      IT_WHEAT, IT_SEEDS, IT_BEETROOT_SEEDS, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS, IT_SUGAR, IT_PAPER, IT_REDSTONE, IT_GUNPOWDER, IT_DISC, IT_DISC_CAT, IT_SNOWBALL, IT_EGG, IT_PEARL,
      IT_NETHER_WART, IT_BLAZE_POWDER, IT_SPIDER_EYE, IT_FERMENTED_SPIDER_EYE, IT_TRIPWIRE_HOOK,
      TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_IRON, IT_GLASS_BOTTLE, IT_WATER_BOTTLE, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_SADDLE,
    ],
  },
];
/* 物品 → 分类索引（后写的分类覆盖先写的；未命中一律算「材料」） */
const CAT_OF = new Map<number, string>();
for (const c of CATEGORIES) for (const id of c.items) CAT_OF.set(id, c.id);
function catOf(id: number): string { return CAT_OF.get(id) ?? 'materials'; }

const invTabs = document.getElementById('invTabs') as HTMLElement | null;
const invSearch = document.getElementById('invSearch') as HTMLInputElement | null;
const invEmpty = document.getElementById('invEmpty') as HTMLElement | null;
let activeCat = 'all';
let invQuery = '';
const slotCache = new Map<number, HTMLDivElement>();
function creativeSlot(id: number) {
  const cached = slotCache.get(id);
  if (cached) return cached;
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
  slotCache.set(id, d);
  return d;
}
function matchesQuery(id: number, q: string) {
  if (!q) return true;
  // 中文名（当前语言）+ 注册表里的英文名都能命中
  const names = [nameOf(id), ITEMS[id]?.en ?? '', BLOCKS[id]?.en ?? ''];
  return names.some(n => n.toLowerCase().includes(q));
}
function renderCreativeGrid() {
  if (!invGrid) return;
  const q = invQuery.trim().toLowerCase();
  invGrid.innerHTML = '';
  let n = 0;
  for (const id of CREATIVE_ITEMS) {
    if (activeCat !== 'all' && catOf(id) !== activeCat) continue;
    if (!matchesQuery(id, q)) continue;
    invGrid.appendChild(creativeSlot(id));
    n++;
  }
  if (invEmpty) invEmpty.style.display = n ? 'none' : 'block';
}
function buildCreativeTabs() {
  if (!invTabs) return;
  const tabs: Array<{ id: string; text: string }> = [{ id: 'all', text: T('catAll') }];
  for (const c of CATEGORIES) tabs.push({ id: c.id, text: T(c.label) });
  for (const t of tabs) {
    const b = document.createElement('div');
    b.className = 'invTab' + (t.id === activeCat ? ' on' : '');
    b.textContent = t.text;
    b.setAttribute('role', 'button'); b.tabIndex = 0;
    b.setAttribute('aria-label', t.text);
    const pick = () => {
      activeCat = t.id;
      for (const el of invTabs.children) el.classList.toggle('on', (el as HTMLElement).textContent === t.text);
      renderCreativeGrid();
      sndClick();
    };
    b.addEventListener('click', pick);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    invTabs.appendChild(b);
  }
}
buildCreativeTabs();
renderCreativeGrid();
if (invSearch) {
  invSearch.placeholder = T('invSearch');
  if (invEmpty) invEmpty.textContent = T('invEmpty');
  invSearch.addEventListener('input', () => { invQuery = invSearch.value; renderCreativeGrid(); });
  // 搜索框内按 Esc / E 直接关闭物品库（避免要先用鼠标移出输入框）
  invSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'e' || e.key === 'E') {
      e.preventDefault(); e.stopPropagation();
      invSearch.blur();
      closeInventory(false);
    }
  });
}
/** 当前创造库的筛选状态（测试钩子）。 */
export function creativeFilterState() {
  return { cat: activeCat, query: invQuery, visible: invGrid ? invGrid.children.length : 0 };
}
export function openInventory() {
  if (invOpen) return;
  invOpen = true;
  achvOpenInventory(); // 成就（Day17）：Taking Inventory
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
// /gamemode 命令的落地钩子（commands.ts 不反向 import creative 以免成环；Day21）
(globalThis as Record<string, unknown>).__setGameMode = setCreative;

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
