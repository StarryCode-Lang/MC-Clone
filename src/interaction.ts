import { GLOWSTONE, IT_ARROW, IT_GLASS_BOTTLE, IT_HONEY_BOTTLE, IRON_BLOCK, IT_LEAD, IT_MILK_BUCKET, SOLID, LAVA, ITEM_FRAME, PUMPKIN, SNOW_LAYER, NOTE_BLOCK, JUKEBOX, IT_DISC, IT_DISC_CAT, TNT, DOOR_WOOD, DOOR_WOOD_OPEN, BREWING_STAND, IT_WATER_BOTTLE, IT_SADDLE, TIPPED_IDS, TIPPED_OF_SPLASH, IT_FEATHER, IT_STRING, IT_FIREWORK_2, IT_FIREWORK_3, IT_RABBIT_FOOT, IT_RABBIT_HIDE, isBeehive, isBanner, isStairBlock } from './blocks';
import { igniteTnt } from './tnt';
import { bumpStat } from './stats';
import { achvBeaconator, achvDrinkPotion, achvEnchApple, achvExplorerMap, achvFisherman, achvHoney, achvMilkDrunk, achvOverkill, achvTnt } from './achievements';
import { sweepingDamageRatio, riptideLaunch } from './wonder_r36_ench3';
import { ENCH_SWEEPING, ENCH_RIPTIDE } from './enchants';
import { wonderCompassTarget } from './wonder_r28_compass';
import { altarCenter, altarBeaconPos } from './wonder_r32_altar';
import { BEACON_BLOCK } from './blocks';

// R35 信标登记表（放置/破坏增删；beaconBuffAt 消费——避免 ±33 全网格扫描）
export const beaconPlaced: Array<{ x: number; y: number; z: number }> = [];
import type { StructureCenter } from './worldgen';

/** R32：坐标是否在某末地祭坛的信标柱上（扫 ±1 区域网格；center 极稀有扫描便宜）。 */
function altarBeaconAt(x: number, y: number, z: number): boolean {
  return altarAt(x, y, z) !== null;
}
function altarAt(x: number, y: number, z: number): StructureCenter | null {
  const rx0 = Math.floor(x / 384) - 1, rz0 = Math.floor(z / 384) - 1;
  for (let rz = rz0; rz <= rz0 + 2; rz++) for (let rx = rx0; rx <= rx0 + 2; rx++) {
    const c = altarCenter(rx, rz);
    if (!c) continue;
    const b = altarBeaconPos(c);
    if (b.x === x && b.y === y && b.z === z) return c;
  }
  return null;
}
/** R12-D 目标生物分类（官方 Smite/Bane/Impaling 适用名单；Drowned 双属：亡灵+水生，官方一致）。 */
const UNDEAD_MOBS = new Set(['zombie', 'husk', 'skeleton', 'stray', 'drowned', 'phantom']);
const ARTHRO_MOBS = new Set(['spider', 'bee']);
const AQUATIC_MOBS = new Set(['squid', 'guardian', 'drowned']);
import { stats } from './stats';
import { applyArmorStandPose, getRiding, harvestHiveHoney, hiveHoneyLevel, mountMob, spawnMobAt, mobs } from './entities';
import { clearEffects, effectAmp, effectRemaining, removeEffect, weaknessMeleePenalty } from './effects';
import { playNoteBlock, toggleJukebox } from './notes';
import { blockLoot, canHarvest, miningSeconds } from './mining';
/* 我的世界 — 网页版
 * 挖掘 / 放置 / 攻击交互
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, H, PH, PW, REACH, T, _setAttackCd, _setDayTime, _setLastCreativeBreak, _setRestT, _setShieldBlocking, _setShieldBlockT, attackCd, creative, dayTime, lastCreativeBreak, shieldBlockT , dayCount } from './config';
import { AIR, ANVIL, BED, BLOCKS, CANDLE, CHEST, IT_FIREWORK_ROCKET, CRAFTING_TABLE, EAT_SECONDS, ENCHANTING_TABLE, FARMLAND, FURNACE, furnaceFacing, isFurnace, GRAVEL, GRINDSTONE, ITEMS, IT_BONE, IT_BUCKET, IT_BUCKET_W, IT_COD, IT_CARROT, IT_IRON_INGOT, IT_POTATO, IT_SEEDS, SAND, TORCH, TORCH_NX, TORCH_NZ, TORCH_PX, TORCH_PZ, WATER, WOOL_WHITE, applyFood, rollFoodEffects, canTill, isFarmland, isBlockItem, isItem, isPlant, isTorch, durabilityFor, isCrop, cropStageOf, cropKindOf, cropOfStage, cropMaxStageOf, CROP_CARROT, CROP_POTATO, CROP_MAX_STAGE, isChest, chestFacingId, isBed, bedIsHead, bedFacingOf, bedOf, BED_DIR, bedFacingFromDir, nameOf, DIRT,
  isSweetBerryBush, SWEET_BERRY_BUSH, IT_SWEET_BERRIES, // R67 农业 III：甜浆果丛种植/采集
  RS_TORCH, RS_LAMP, LEVER, BUTTON_WOOD, BUTTON_WOOD_ON, BUTTON_STONE, BUTTON_STONE_ON, RS_WIRE,
  isRedstoneDetail, isRedstoneTorch, isLever, isButton, isRedstoneLamp,
  isRepeater, repeaterId, repeaterFacing, repeaterCycleDelay, repeaterDelay, REDSTONE_BLOCK,
  isComparator, comparatorId, comparatorFacing, comparatorToggleMode, comparatorSubtract,
  isTripwire, isTripwireHook, tripwireHookId, tripwireId,
  DISPENSER, DROPPER, HOPPER, isDispenser, isDropper, isHopper, OBSERVER, isObserver, isRailFamily, IT_MINECART,
  isPiston, pistonId, pistonFacingOf, isStickyPiston, isDaylightSensor, sensorInverted } from './blocks';
import { getBlock, setBlock } from './world';
import { pressButton, toggleLever } from './redstone';
import { toggleDaylightSensor, registerStairFacing } from './redstone_ext';
import { notifyTripwire, tripwireBroken, tripwireHookSupportGone } from './tripwire';
import { registerDispenser, insertIntoDispenser, deleteDispenserRecord, dropDispenserContents } from './dispenser';
import { registerHopper, insertIntoHopper, deleteHopperRecord, dropHopperContents } from './hopper';
import { registerObserver, breakObserver } from './observer';
import { openTrading, setTradeDiscount } from './trading';
import { getHomePos } from './commands';
import { currentHeroDiscount } from './raid';
import { crack, crackMat, crackTexs, outline, raycast } from './targeting';
import { spawnArrow, spawnProj, burst, spawnDrop, spawnEatParticles, spawnParticles, throwProj } from './fx';
import { player, keys, isSolid } from './player';
import { selIdx, slots, selectSlot, swing, swingT, updateHeld, updateHotbar, addItem } from './inventory';
import { frameItem, frameSupportGone, frameSupportOk, isFrame, popFrame, rotateFrame, setFrameItem } from './frames';
import { showToast } from './creative';
import { heldItem } from './menus';
import { applySheepDye, killMob, pickMob, repairGolem, shearDropType, shearMob, feedMob, villagerTradeSeed,
  applyTameCat, applyTameWolf, breakLeashKnot, leashMob, setOwnerTarget, tieLeash, togglePetSit, trySpawnGolem, hasUnfixedLeash, unleashMob } from './entities';
import { applyCollarColor, collarHexOf } from './mob_models';
import { isSmithingBlock, openSmithing } from './smithing';
import { armorSlotOf, equipArmor } from './armor';
import { mouseL, mouseR, pickQueued, _consumePick } from './input';
import { chestContents, chestOpen, clearChestNoMerge, closeChest, dropChestContents, markChestNoMerge, openChest } from './chest';
import { deleteFurnaceRecord, dropFurnaceContents, furnaceOpen, closeFurnace, openFurnace } from './furnace';
import { deleteBrewRecord, dropBrewContents, brewingOpen, closeBrewing, openBrewing } from './brew';
import { closeEnchanting, enchantingOpen, openEnchanting } from './enchanting';
import { anvilOpen, closeAnvil, openAnvil } from './anvil';
import { closeCraftTable, craftTableAnchor, openCraftTable } from './crafting';
import { closeGrindstone, grindstoneOpen, openGrindstone } from './grindstone';
import { respawnPos, setRespawnPos } from './player';
import { markSaveDirty } from './savedata';
import { addMapMarker } from './map';
import { locateStructure } from './worldgen';
import { weather } from './weather';
import { ENCH_BANE, ENCH_CHANNELING, ENCH_EFFICIENCY, ENCH_FIRE_ASPECT, ENCH_FLAME, ENCH_IMPALING, ENCH_KNOCKBACK, ENCH_LOYALTY, ENCH_LUCK_OF_SEA, ENCH_LURE, ENCH_MULTISHOT, ENCH_PIERCING, ENCH_POWER, ENCH_PUNCH, ENCH_QUICK_CHARGE, ENCH_SILK_TOUCH, ENCH_SHARPNESS, ENCH_SMITE, ENCH_UNBREAKING, crossbowArrowDamage, crossbowChargeTime, enchLevelOf, enchListLevel, efficiencyMultiplier, fireAspectSeconds, FLAME_SECONDS, knockbackBonus, MULTISHOT_ARROWS, MULTISHOT_SPREAD_DEG, powerMultiplier, punchBonus, sharpnessBonus, unbreakingSave } from './enchants';
import { playNoise, playTone, sndBreak, sndDig, sndHurt, sndMobAt, sndPaintingPlace, sndPlace } from './audio';
import { fishingItem, fishingTier, fishingWaitSeconds } from './fishing';
import { getLightRaw } from './lighting';
import { bonemealAdvance, bonemealBerryBush, dropCropAbove, harvestSweetBerries } from './crops'; // R67：甜浆果丛骨粉/采集接线
import { attackStats, chargeProgress, chargeScale, isBreedFood, sheepColorOfDye, zombieReinforceRoll, zombieReinforceSpot } from './mobrules';
import { addEffect } from './effects';
import { breakPainting, paintingOccupies, pickPainting, tryPlacePainting } from './painting';
import { addXp, blockXp } from './experience';
import type { ItemStack } from './types';


/* ============================================================
   MINING + PLACING
============================================================ */
interface BlockHit { x: number; y: number; z: number; b: number; fx: number; fy: number; fz: number; }
type BreakHit = Pick<BlockHit, 'x' | 'y' | 'z' | 'b'>;
type PlaceHit = Pick<BlockHit, 'x' | 'y' | 'z' | 'b' | 'fx' | 'fy' | 'fz'>;
export let target: BlockHit | null = null;
export let mineProgress = 0, placeTimer = 0;
let lastPaintingBreak = 0;
export let rodCast: { t: number } | null = null;
function consumeSlot(s: ItemStack) {
  if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; markSaveDirty(); }
}
/** 生存模式工具/武器耐久 -1（n > 1 时按点逐个 roll 耐久附魔）；耐久归零时消耗该物品。创造模式不损耗。 */
function damageTool(n = 1): void {
  if (creative) return;
  const s = slots[selIdx];
  if (!s || s.dur === undefined || s.dur <= 0) return;
  // 耐久附魔：每点耐久单独 roll 一次 1/(等级+1) 的免伤（官方 Java 逐点判定）
  const unbreaking = enchLevelOf(s, ENCH_UNBREAKING);
  let lost = 0;
  for (let i = 0; i < n; i++) if (!unbreakingSave(unbreaking)) lost++;
  if (lost <= 0) return;
  s.dur -= lost;
  if (s.dur <= 0) {
    slots[selIdx] = null;
    updateHotbar(); updateHeld();
    playNoise(0.06, 'highpass', 2000, 0.05);
  }
  markSaveDirty();
}
// 沿视线扫描水面（raycast 跳过水，桶/鱼竿需要专门的探测）
function scanWater() {
  const d = camDir();
  const hit = raycast(player.pos.x, player.pos.y + EYE, player.pos.z, d.x, d.y, d.z, 4.5, true);
  return hit?.b === WATER ? hit : null;
}
export function camDir() {
  return new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch)
  );
}
export function breakBlock(hit: BreakHit) {
  const B = BLOCKS[hit.b];
  if (!B || (!creative && !Number.isFinite(B.hard))) return;
  breakLeashKnot(hit.x, hit.y, hit.z); // 拴绳桩（D69）：拴桩方块被破坏 → 断绳掉落（官方 Lead）
  // —— 绊线（D440）：无剪刀破坏 → 两端钩 0.5s 脉冲；剪刀剪线 → 无脉冲（官方 Tripwire Hook）——
  if (isTripwire(hit.b)) tripwireBroken(hit.x, hit.y, hit.z, heldItem()?.kind === 'shears');
  if (isTripwireHook(hit.b)) notifyTripwire(hit.x, hit.y, hit.z); // 钩被破坏：邻接绊线重扫链接
  // —— 双格床（C02）：破坏任一半都连带另一半，整体只掉一个床 ——
  if (isBed(hit.b)) {
    const f = bedFacingOf(hit.b), head = bedIsHead(hit.b);
    const [dx, dz] = BED_DIR[f];
    const ox = head ? hit.x - dx : hit.x + dx, oz = head ? hit.z - dz : hit.z + dz;
    setBlock(hit.x, hit.y, hit.z, AIR);
    { const bi = beaconPlaced.findIndex(b => b.x === Math.floor(hit.x) && b.y === Math.floor(hit.y) && b.z === Math.floor(hit.z)); if (bi >= 0) beaconPlaced.splice(bi, 1); } // R35：破坏信标移除登记
    if (isBed(getBlock(ox, hit.y, oz))) setBlock(ox, hit.y, oz, AIR);
    if (isBed(getBlock(ox, hit.y, oz))) setBlock(ox, hit.y, oz, AIR);
    if (!creative) { spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, BED); damageTool(); }
    spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
    sndBreak(BED);
    settleGravity(hit.x, hit.y, hit.z);
    return;
  }
  setBlock(hit.x, hit.y, hit.z, AIR);
  if (creative) { // 创造模式无掉落
    if (isChest(hit.b)) { // 箱子仍需清掉容器记录（避免孤儿数据；潜行不合并标记一并清）
      chestContents.delete(hit.x + ',' + hit.y + ',' + hit.z);
      clearChestNoMerge(hit.x, hit.y, hit.z);
      markSaveDirty();
      if (chestOpen) closeChest(true);
    }
    if (isFurnace(hit.b)) { // 熔炉同样只清容器记录（不掉落）
      deleteFurnaceRecord(hit.x, hit.y, hit.z);
      if (furnaceOpen) closeFurnace(true);
    }
    if (hit.b === BREWING_STAND) { // 酿造台：清容器记录并关界面
      deleteBrewRecord(hit.x, hit.y, hit.z);
      if (brewingOpen) closeBrewing(true);
    }
    if (isDispenser(hit.b) || isDropper(hit.b)) deleteDispenserRecord(hit.x, hit.y, hit.z); // 发射器/投掷器：只清记录（创造无掉落）
    if (isHopper(hit.b)) deleteHopperRecord(hit.x, hit.y, hit.z); // 漏斗：只清记录（创造无掉落）
    if (isObserver(hit.b)) breakObserver(hit.x, hit.y, hit.z); // 观察者：清记录（D453）
    if (hit.b === ENCHANTING_TABLE && enchantingOpen) closeEnchanting(); // 附魔台被破坏：关界面并交还物品
    if (hit.b === ANVIL && anvilOpen) closeAnvil(); // 铁砧被破坏：关界面并交还物品
    if (hit.b === GRINDSTONE && grindstoneOpen) closeGrindstone(); // 砂轮被破坏：关界面并交还物品
    if (hit.b === CRAFTING_TABLE && craftTableAnchor()) closeCraftTable(); // 工作台被破坏：关 3×3 并退回物品
    spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
    sndBreak(hit.b);
    settleGravity(hit.x, hit.y, hit.z);
    return;
  }
  if (isChest(hit.b)) {
    // 箱子 = 真实容器：内容物散落（世界生成宝箱首次访问按战利品表填充）
    dropChestContents(hit.x, hit.y, hit.z);
    showToast(T('chestLoot'));
    if (chestOpen) closeChest(true); // 正在查看的箱子被破坏：关界面
  }
  if (isFurnace(hit.b)) {
    // 熔炉 = 容器：内容物散落（方块本体走 B.drop 通用路径）
    dropFurnaceContents(hit.x, hit.y, hit.z);
    if (furnaceOpen) closeFurnace(true); // 正在查看的熔炉被破坏：关界面
  }
  if (hit.b === BREWING_STAND) {
    // 酿造台 = 容器：瓶位/材料/燃料散落（方块本体走 B.drop 通用路径）
    dropBrewContents(hit.x, hit.y, hit.z);
    if (brewingOpen) closeBrewing(true); // 正在查看的酿造台被破坏：关界面
  }
  if (isDispenser(hit.b) || isDropper(hit.b)) {
    // 发射器/投掷器 = 容器：9 格内容物散落（D444；方块本体走 B.drop 通用路径）
    for (const d of dropDispenserContents(hit.x, hit.y, hit.z)) {
      for (let i = 0; i < d.count; i++) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, d.type, 0, 0, 0.6);
    }
  }
  if (isHopper(hit.b)) {
    // 漏斗 = 容器：5 格内容物散落（D448；方块本体走 B.drop 通用路径）
    for (const d of dropHopperContents(hit.x, hit.y, hit.z)) {
      for (let i = 0; i < d.count; i++) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, d.type, 0, 0, 0.6);
    }
  }
  if (hit.b === ENCHANTING_TABLE && enchantingOpen) closeEnchanting(); // 附魔台被破坏：关界面并交还物品
  if (hit.b === ANVIL && anvilOpen) closeAnvil(); // 铁砧被破坏：关界面并交还物品
  if (hit.b === GRINDSTONE && grindstoneOpen) closeGrindstone(); // 砂轮被破坏：关界面并交还物品
  if (hit.b === CRAFTING_TABLE && craftTableAnchor()) closeCraftTable(); // 工作台被破坏：关 3×3 并退回物品
  if (isFarmland(hit.b)) dropCropAbove(hit.x, hit.y, hit.z); // 耕地被破坏：上方作物按常规掉落（官方规则）
  // 展示框被破坏：框本体走通用 drop 路径，内容物单独弹出（官方：连框带物品一起掉）
  if (isFrame(hit.b)) {
    const inner = popFrame(hit.x, hit.y, hit.z);
    if (inner) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, inner);
  }
  // 时运/精准采集（Day3）：掉落按手持工具的附魔计算（ench 缺省 = 无附魔，行为与旧版一致）
  const heldEnch = slots[selIdx]?.ench;
  for (const drop of blockLoot(hit.b, heldItem(), Math.random, heldEnch)) {
    for (let i = 0; i < drop.count; i++) spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, drop.type);
  }
  // 挖矿经验（官方 Experience：煤矿 0–2、钻石/绿宝石矿 3–7；铁/金/铜矿的经验在熔炼时给）。
  // 与掉落同一条门禁：工具不够等级时不掉物品，也不给经验；精准采集挖矿不给经验（官方 Silk Touch）。
  {
    const silk = enchListLevel(heldEnch, ENCH_SILK_TOUCH) > 0;
    const xp = canHarvest(hit.b, heldItem()) && !silk ? blockXp(hit.b) : 0;
    if (xp > 0) { addXp(xp); burst(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, 0x8cf05a); }
  }
  spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
  sndBreak(hit.b);
  // 沙砾重力：上方沙/砾随之下落
  settleGravity(hit.x, hit.y, hit.z);
  // 展示框失去支撑：6 邻检查（官方：附着方块被移除时掉落）
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
    frameSupportGone(hit.x + dx, hit.y + dy, hit.z + dz);
    tripwireHookSupportGone(hit.x + dx, hit.y + dy, hit.z + dz); // 绊线钩失去依附方块（D440）
  }
  // 工具耐久损耗（生存模式；创造模式无损耗）
  damageTool();  bumpStat('mined'); // 统计（D41）
}
/* —— 沙子/沙砾重力沉降（破坏支撑后整列下落）—— */
function settleGravity(x: number, y: number, z: number) {
  let gap = y;
  for (let yy = y + 1; yy < H; yy++) {
    const t = getBlock(x, yy, z);
    if (t === SAND || t === GRAVEL) {
      if (yy !== gap) { setBlock(x, gap, z, t); setBlock(x, yy, z, AIR); }
      gap++;
    } else if (t === AIR || isPlant(t)) continue;
    else break;
  }
}
export function tryPlace(hit: PlaceHit | null) {
  const s = slots[selIdx];
  if (!s || s.count <= 0) return;
  const px = hit ? hit.x + hit.fx : 0, py = hit ? hit.y + hit.fy : 0, pz = hit ? hit.z + hit.fz : 0;
  // isBlockItem：方块物品（铁砧 253 等 ≥100 号段）不算「物品」，走下方方块放置分支
  if (isItem(s.type) && !isBlockItem(s.type)) {
    const it = ITEMS[s.type];
    // —— 画（Painting）：贴在点击面的垂直墙面上（官方：以点击格为中心量空间 → 取最大可放画布再随机画作）——
    if (it.kind === 'painting') {
      if (tryPlacePainting(hit)) {
        if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
        updateHotbar(); updateHeld(); swing(); sndPaintingPlace();
      }
      return;
    }
    // —— 护甲：右键直接穿上（官方：右键装备到对应装备槽；同槽旧件换回手里）——
    const armorSlot = armorSlotOf(s.type);
    if (armorSlot >= 0) {
      const prev = equipArmor(armorSlot, s);
      slots[selIdx] = prev ?? null;
      showToast(T('armorEquip').replace('{0}', nameOf(s.type)));
      markSaveDirty();
      updateHotbar(); updateHeld(); sndPlace();
      return;
    }
    // 进食不在此处即时完成：由 updateInteraction 按住右键累计 EAT_SECONDS 后结算（见 tryEat）
    // —— 锄头：右键泥土/草地顶部翻耕为耕地（官方：锄地消耗 1 耐久；创造不损耗）——
    if (it.kind === 'hoe' && hit?.fy === 1) {
      const below = getBlock(hit.x, hit.y, hit.z);
      if (canTill(below) && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
        setBlock(hit.x, hit.y, hit.z, FARMLAND);
        damageTool();
        playNoise(0.09, 'lowpass', 500, 0.1);
        swing(); updateHotbar(); updateHeld();
      }
    }
    // —— 骨粉：甜浆果丛推进 1 个生长阶段（官方 /w/Sweet_Berry_Bush：bone meal advances one
    //    stage；未成熟推进返回 true 消耗，已成熟/非丛 → 落到下方 u8 作物分支/无操作）——
    if (it.kind === 'boneMeal' && hit && isSweetBerryBush(hit.b)) {
      if (bonemealBerryBush(hit.x, hit.y, hit.z)) {
        spawnParticles(hit.x, hit.y, hit.z, 0); // 绿色碎屑（草方块色调）
        playNoise(0.07, 'bandpass', 1400, 0.08);
      }
      consumeSlot(s);
      updateHotbar(); updateHeld();
    }
    // —— 骨粉：右键作物随机推进 2-5 阶段（官方：bone meal +2..5，对小麦/胡萝卜/马铃薯一致）——
    // R54 农业批量 QoL：官方 BoneMealItem 生长扩散近似——对 3×3 范围随机 1-2 株其他未成熟
    // 作物各催熟一次（甜菜根封顶 3；骨粉对甘蔗无效官方 Java）。目标已成熟时仅扩散仍消耗（官方一致）。
    if (it.kind === 'boneMeal' && hit && isCrop(hit.b)) {
      const bKind = cropKindOf(hit.b), bStage = cropStageOf(hit.b);
      if (bStage < cropMaxStageOf(bKind)) setBlock(hit.x, hit.y, hit.z, cropOfStage(bKind, bonemealAdvance(bStage)));
      const spreadable: Array<[number, number, number]> = [];
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const t = getBlock(hit.x + dx, hit.y, hit.z + dz);
        if (isCrop(t) && cropStageOf(t) < cropMaxStageOf(cropKindOf(t))) spreadable.push([hit.x + dx, hit.y, hit.z + dz]);
      }
      const spreadN = Math.min(spreadable.length, 1 + (Math.random() < 0.5 ? 1 : 0)); // 随机 1-2 株
      for (let i = 0; i < spreadN; i++) {
        const [nx, ny, nz] = spreadable.splice((Math.random() * spreadable.length) | 0, 1)[0];
        const t = getBlock(nx, ny, nz);
        setBlock(nx, ny, nz, cropOfStage(cropKindOf(t), bonemealAdvance(cropStageOf(t))));
      }
      consumeSlot(s);
      spawnParticles(hit.x, hit.y, hit.z, 0); // 绿色碎屑（草方块色调）
      playNoise(0.07, 'bandpass', 1400, 0.08);
      updateHotbar(); updateHeld();
    }
    // —— 甜浆果（R67 官方 Sweet Berries）：只能种在耕地顶面（任务口径；官方为泥土/耕地族子集）
    //    ——落 SWEET_BERRY_BUSH ext 921 阶段 0 幼株。走 s.type 特判（ext 方块无 plantCrop u8 族
    //    编码）；浆果兼食物——按住右键会同时累计进食（与胡萝卜/马铃薯「食种两用」同口径）。
    if (s.type === IT_SWEET_BERRIES && hit?.fy === 1) {
      const below = getBlock(hit.x, hit.y, hit.z);
      if (isFarmland(below) && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
        setBlock(hit.x, hit.y + 1, hit.z, SWEET_BERRY_BUSH);
        consumeSlot(s);
        playNoise(0.08, 'lowpass', 800, 0.08);
        updateHotbar(); updateHeld();
      }
    }
    // —— 种子 / 胡萝卜 / 马铃薯：只能种在耕地上（官方：种植需光照 ≥ 8，生长需 ≥ 9）——
    if (it.plant && it.plantCrop !== undefined && hit?.fy === 1) {
      const below = getBlock(hit.x, hit.y, hit.z);
      if (isFarmland(below) && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
        const lv = getLightRaw(hit.x, hit.y + 1, hit.z);
        if (Math.max(lv >> 4, lv & 15) >= 8) {
          setBlock(hit.x, hit.y + 1, hit.z, cropOfStage(it.plantCrop, 0));
          consumeSlot(s);
          playNoise(0.08, 'lowpass', 800, 0.08);
          updateHotbar(); updateHeld();
        }
      }
    }
    // —— 投掷物：雪球 / 鸡蛋 / 末影珍珠 / 喷溅药水（D93 起 9 种，kind 前缀 splash*）/ 滞留药水（R10-D）/ 烟花火箭 / 三叉戟（D104）/ 经验瓶（D113）——
    if (it.kind === 'snowball' || it.kind === 'egg' || it.kind === 'pearl' || it.kind === 'potionSplash' || it.kind.startsWith('splash') || it.kind.startsWith('lingering') || it.kind === 'firework' || it.kind === 'expBottle') {
      // 喷溅携带物品 id（落地按表结算）；滞留落地成云；烟花竖直升空；其余按各自 kind 投出
      //（修复：旧版把雪球/鸡蛋/珍珠兜底映射成 firework —— D93 重构引入的回归）
      throwProj(
        it.kind === 'potionSplash' || it.kind.startsWith('splash') ? 'potionSplash'
          : it.kind.startsWith('lingering') ? 'lingering'
          : it.kind === 'firework' ? 'firework'
          : it.kind === 'expBottle' ? 'expBottle'
          : it.kind === 'snowball' ? 'snowball'
          : it.kind === 'egg' ? 'egg'
          : 'pearl',
        s.type);
      consumeSlot(s);
      updateHotbar(); updateHeld(); swing();
    }
    if (it.kind === 'trident') {
      const rtLvl = enchLevelOf(s, ENCH_RIPTIDE);
      if (rtLvl > 0 && (player.inWater || weather === 'rain')) {
        // R36 激流（官方 /w/Riptide）：雨天/水中右键发射玩家本体，三叉戟不离手
        const d = camDir(), L = riptideLaunch(rtLvl);
        player.vel.set(d.x * L, d.y * L + 2, d.z * L);
        damageTool(); swing(); playTone(620, 0.18, 'sawtooth', 0.1, 200);
      } else {
        throwProj('trident', undefined, enchLevelOf(s, ENCH_LOYALTY), enchLevelOf(s, ENCH_CHANNELING), enchLevelOf(s, ENCH_IMPALING)); // R12-D 穿刺随弹
        consumeSlot(s);
        playTone(520, 0.12, 'sawtooth', 0.08, 120);
      }
      updateHotbar(); updateHeld(); swing();
    }
    if (it.kind === 'compass') {
      // D182 官方 Compass（本项目近似）：右键报告家点/重生点的方向与距离（官方指向世界出生点）
      const tgt = getHomePos() ?? respawnPos;
      if (tgt) {
        const dx = tgt.x - player.pos.x, dz = tgt.z - player.pos.z;
        const dist = Math.round(Math.hypot(dx, dz));
        const ang = Math.atan2(-dx, -dz); // 与实体 yaw 同语义：0 = 北（-z）
        const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
        const dir = dirs[Math.round(ang / (Math.PI / 4)) & 7];
        showToast(`家点：${dir} ${dist} 格${getHomePos() ? '' : '（床重生点）'}`);
      } else showToast('还没有家点或重生点（用床或 /sethome 设置）');
      placeTimer = 0.4;
    }
    if (it.kind === 'clock') {
      // D183 官方 Clock：右键报告昼夜时刻与月相（官方表盘的文本近似）
      const tt = ((dayTime % 24000) + 24000) % 24000;
      const hh = Math.floor(tt / 1000 + 6) % 24, mm = Math.floor((tt % 1000) / 1000 * 60);
      const moonNames = ['满月', '亏凸月', '下弦月', '残月', '新月', '娥眉月', '上弦月', '盈凸月'];
      showToast(`时间 ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}（第 ${dayCount} 日 · ${moonNames[dayCount % 8]}）`);
      placeTimer = 0.4;
    }
    if (it.kind === 'wonderCompass') {
      // R28 奇观罗盘：右键报告最近奇观地标的方向与距离（纯逻辑在 wonder_r28_compass.ts）
      const t = wonderCompassTarget(Math.floor(player.pos.x), Math.floor(player.pos.z));
      if (t) {
        const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
        const dir = dirs[Math.round(t.ang / (Math.PI / 4)) & 7];
        showToast(`最近奇观：${dir} ${t.dist} 格（${t.kind}）`);
      } else showToast('附近没有奇观地标');
      placeTimer = 0.4;
    }
    if (it.kind === 'explorerMap') {
      // D116 官方 Explorer Map：定位最近结构（雪屋/沉船取更近者）并加地图标记；无结构则不消耗
      let best: [number, number] | null = null;
      for (const k of ['igloo', 'wreck'] as const) {
        const s2 = locateStructure(k, Math.floor(player.pos.x), Math.floor(player.pos.z), 8);
        if (s2 && (!best || (s2[0] - player.pos.x) ** 2 + (s2[1] - player.pos.z) ** 2 < (best[0] - player.pos.x) ** 2 + (best[1] - player.pos.z) ** 2)) best = s2;
      }
      if (best) {
        addMapMarker(best[0], best[1], '探索');
        achvExplorerMap(); // D121 成就：探险家地图定位
        showToast(`${best[0]} ${best[1]}（${Math.round(Math.hypot(best[0] - player.pos.x, best[1] - player.pos.z))} 格）`);
        consumeSlot(s);
        updateHotbar();
      } else showToast(T('cmdLocateNone').replace('{0}', 'structure'));
      placeTimer = 0.4;
    }
    // —— 铁桶：对准水面收水 ——
    if (it.kind === 'bucket') {
      const w = scanWater();
      if (w) {
        setBlock(w.x, w.y, w.z, AIR);
        if (!creative) s.type = IT_BUCKET_W;
        playNoise(0.12, 'lowpass', 600, 0.12);
        updateHotbar(); updateHeld();
      }
    }
    // —— 玻璃瓶（D34）：对准水面右键 → 水瓶（官方 Glass Bottle 用法；不消耗水源，边界）——
    if (it.kind === 'bottle') {
      const w = scanWater();
      if (w) {
        if (!creative) s.type = IT_WATER_BOTTLE;
        else { addItem(IT_WATER_BOTTLE); }
        playNoise(0.1, 'bandpass', 900, 0.08);
        updateHotbar(); updateHeld();
      }
    }
    // —— 水桶：右键地面放水 ——
    if (it.kind === 'bucketW' && hit && py >= 1 && py < H && (getBlock(px, py, pz) === AIR || isPlant(getBlock(px, py, pz)))) {
      setBlock(px, py, pz, WATER);
      if (!creative) s.type = IT_BUCKET;
      sndPlace();
      updateHotbar(); updateHeld();
    }
    // —— 钓鱼竿：对准水面抛竿（官方 Fishing：等待 5–30s，饵钓每级 −5s，下限 0.25s；D63 起对齐官方）——
    if (it.kind === 'rod') {
      const w = scanWater();
      if (w && !rodCast) {
        const lure = enchLevelOf(it as unknown as ItemStack, ENCH_LURE);
        rodCast = { t: fishingWaitSeconds(lure) }; // 官方 5–30s，饵钓每级 −5s，下限 0.25s
        playNoise(0.1, 'lowpass', 500, 0.12);
      }
    }
    // —— 红石粉（D440）：顶面放红石线（官方 Redstone Dust 需下方支撑方块）——
    if (it.kind === 'redstone') {
      if (hit && hit.fy === 1 && SOLID[hit.b] && py < H && (getBlock(px, py, pz) === AIR || isPlant(getBlock(px, py, pz)))) {
        setBlock(px, py, pz, RS_WIRE);
        if (!creative) { consumeSlot(s); updateHotbar(); updateHeld(); }
        sndPlace();
        placeTimer = 0.2;
      }
      return;
    }
    // —— 绊线钩（D440）：只能挂在实心方块侧面（官方 Hook 依附方块侧面；朝向 = 背离支撑面）——
    if (it.kind === 'tripwireHook') {
      if (hit && hit.fy === 0 && SOLID[hit.b] && py < H && getBlock(px, py, pz) === AIR) {
        const dir = hit.fx === 1 ? 0 : hit.fx === -1 ? 1 : hit.fz === 1 ? 2 : 3;
        setBlock(px, py, pz, tripwireHookId(dir, false));
        notifyTripwire(px, py, pz); // 可能补全既有绊线的链接
        if (!creative) { consumeSlot(s); updateHotbar(); updateHeld(); }
        sndPlace();
        placeTimer = 0.2;
      }
      return;
    }
    // —— 线（D440）：顶面放绊线（官方 String 放进两钩之间的空隙；链接与激活由 tripwire.ts 扫描）——
    if (it.kind === 'string') {
      if (hit && hit.fy === 1 && SOLID[hit.b] && py < H && (getBlock(px, py, pz) === AIR || isPlant(getBlock(px, py, pz)))) {
        setBlock(px, py, pz, tripwireId(0, false));
        notifyTripwire(px, py, pz);
        if (!creative) { consumeSlot(s); updateHotbar(); updateHeld(); }
        sndPlace();
        placeTimer = 0.2;
      }
      return;
    }
    return; // 武器 / 工具不可放置
  }
  if (!hit || py < 1 || py >= H) return;
  const cur = getBlock(px, py, pz);
  if (cur !== AIR && cur !== WATER && cur !== LAVA && !isPlant(cur)) return;
  const p = player.pos;
  if (isSolid(s.type) && px < p.x + PW && px + 1 > p.x - PW && py < p.y + PH && py + 1 > p.y && pz < p.z + PW && pz + 1 > p.z - PW) return;
  let tid = s.type;
  if ((isTorch(tid) || tid === CANDLE || isPlant(tid)) && !SOLID[hit.b]) return;
  if ((tid === CANDLE || isPlant(tid)) && hit.fy !== 1) return;
  // —— 展示框（Day16）：必须附着在实心方块面上（官方 Item Frame 需支撑方块）——
  if (tid === ITEM_FRAME && !frameSupportOk(px, py, pz)) return;
  // —— 展示框与画互斥（官方：画不能与展示框相交）——
  if (tid === ITEM_FRAME && paintingOccupies(px, py, pz)) return;
  // —— 旗帜（R55）：只能挂在实心方块的侧面（官方 Banner 墙面挂载；单格旗简化——参照画的
  //   贴墙模式，杆+布渲染由 redstone_ext 按四邻实心墙无状态判定挂靠方向）——
  //   边界：不做依附方块破坏检测（原版墙面旗帜依附方块被挖会掉落）。
  if (isBanner(tid) && !(hit.fy === 0 && SOLID[hit.b])) return;
  // —— 雪片（Day26）：只能放在实心方块顶面（官方 Snow layer 需支撑；不叠层，边界见 alignment）——
  if (tid === SNOW_LAYER && (hit.fy !== 1 || !SOLID[hit.b])) return;
  // —— 甜浆果丛（R67）：只能放在耕地顶面（pick-block 直取路径同种植分支约束）——
  if (isSweetBerryBush(tid) && !(hit.fy === 1 && isFarmland(hit.b))) return;
  // —— 红石元件（Day11）：线/火把/拉杆/按钮只能放在方块顶面（官方：需要下方支撑方块）——
  if (isRedstoneDetail(tid)) {
    if (hit.fy !== 1 || !SOLID[hit.b]) return;
    if (isRedstoneTorch(tid)) tid = RS_TORCH; // 放置一律为点亮态（供电后由网络反相熄灭）
  }
  if (isTorch(tid)) {
    // 官方放置规则：只能放方块顶面或侧面，不能挂天花板
    if (hit.fy === -1) return;
    if (hit.fy === 1) tid = TORCH;
    else if (hit.fx === 1) tid = TORCH_PX;
    else if (hit.fx === -1) tid = TORCH_NX;
    else if (hit.fz === 1) tid = TORCH_PZ;
    else tid = TORCH_NZ;
  }
  bumpStat('placed'); // 统计（D41）：到达放置段（后续特判失败会已消耗）
  if (tid === FURNACE) { const d = camDir(); tid = furnaceFacing(d.x, d.z); } // 熔炉正面朝玩家（官方：炉口面向放置者）
  if (tid === CHEST) { const d = camDir(); tid = chestFacingId(d.x, d.z); } // 箱子锁扣朝玩家（官方：正面朝向放置者）
  if (tid === DISPENSER || tid === DROPPER) { const d = camDir(); registerDispenser(px, py, pz, tid, d.x, d.z); } // 发射器/投掷器朝向侧表（D444，正面朝玩家）
  if (tid === HOPPER) { const d = camDir(); registerHopper(px, py, pz, hit.fy, d.x, d.z); } // 漏斗朝向侧表（D448：顶面=朝下，侧面=视线主轴）
  if (tid === OBSERVER) { const d = camDir(); registerObserver(px, py, pz, d.x, d.z); } // 观察者朝向侧表（D453：观察面朝玩家，输出面在后）
  // —— 活塞（D613）：头部朝玩家视线方向（官方：活塞面向放置时的视线）——
  if (isPiston(tid)) { const d = camDir(); tid = pistonId(pistonFacingOf(d.x, d.y, d.z), false, isStickyPiston(tid)); }
  // —— 双格床（C02）：床脚放在点击处，床头沿视线方向延伸一格（官方：枕头远离玩家）——
  if (tid === BED) {
    const d = camDir();
    const f = bedFacingFromDir(d.x, d.z);
    const [dx, dz] = BED_DIR[f];
    const hx = px + dx, hz = pz + dz;
    const headCur = getBlock(hx, py, hz);
    if (headCur !== AIR && !isPlant(headCur)) return; // 床头被占：整张床放不下（不消耗物品）
    setBlock(px, py, pz, bedOf(f, false));
    setBlock(hx, py, hz, bedOf(f, true));
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace();
    return;
  }
  setBlock(px, py, pz, tid);
  // —— 楼梯（R59）：朝向 = 视线主轴 = 上升方向（官方 Stairs：高位背离放置者）——
  //   运行时朝向侧表（redstone_ext.registerStairFacing；setBlock 后登记，渲染对账在 0.25s 节拍之后）
  if (isStairBlock(tid)) { const d = camDir(); registerStairFacing(px, py, pz, d.x, d.z); }
  if (tid === BEACON_BLOCK) { const bk = beaconPlaced.findIndex(b => b.x === px && b.y === py && b.z === pz); if (bk < 0) beaconPlaced.push({ x: px, y: py, z: pz }); achvBeaconator(); } // R35：信标登记+成就
  // 铁傀儡构造检测（官方 Iron Golem：铁块 4 块 T 型 + 顶部南瓜，放最后一块时生成；D70）
  if (tid === PUMPKIN || tid === IRON_BLOCK) trySpawnGolem(px, py, pz);
  // 玩家放置的箱子：登记空容器（与世界生成宝箱区分，防止被误填战利品）；
  // 按住 Shift 潜行放置 → 带不合并标记（官方 Chest：潜行放置的箱子不与相邻箱子合成大箱）
  if (isChest(tid)) {
    chestContents.set(px + ',' + py + ',' + pz, new Array(27).fill(null));
    if (keys.ShiftLeft || keys.ShiftRight) markChestNoMerge(px, py, pz);
    markSaveDirty();
  }
  // 沙子/沙砾放置在空中会下落
  if (tid === SAND || tid === GRAVEL) {
    let fy = py;
    while (fy > 1 && getBlock(px, fy - 1, pz) === AIR) fy--;
    if (fy !== py) { setBlock(px, py, pz, AIR); setBlock(px, fy, pz, tid); }
  }
  if (!creative) {               // 创造模式不消耗物品
    s.count--;
    if (s.count <= 0) slots[selIdx] = null;
  }
  updateHotbar(); updateHeld(); swing(); sndPlace();
}
/* —— 中键选取方块（官方 pick block）——
 * 目标方块 → 可放置物品：朝向/状态变体归一为可放置的基础 ID（四向熔炉与燃烧态 → FURNACE、
 * 四向箱子 → CHEST、双格床 → BED、四向火把 → TORCH、耕地 → 泥土、作物 → 对应种子/根茎）；
 * 水 → 水桶（官方创造把水拾取为水桶），熔岩没有桶、不选取。其余方块直接以自身 ID 放置。 */
function pickItemOf(b: number): number | null {
  if (b === WATER) return IT_BUCKET_W;
  if (b === LAVA) return null;
  if (isFurnace(b)) return FURNACE;
  if (isChest(b)) return CHEST;
  if (isBed(b)) return BED;
  if (isFarmland(b)) return DIRT;
  if (isCrop(b)) { const k = cropKindOf(b); return k === CROP_CARROT ? IT_CARROT : k === CROP_POTATO ? IT_POTATO : IT_SEEDS; }
  if (isTorch(b)) return TORCH;
  // 红石元件：状态变体归一为可放置的基础物品（拉杆开/按钮按下/火把灭/灯亮 → 基础态）
  if (isRedstoneTorch(b)) return RS_TORCH;
  if (isLever(b)) return LEVER;
  if (b === BUTTON_WOOD || b === BUTTON_WOOD_ON) return BUTTON_WOOD;
  if (b === BUTTON_STONE || b === BUTTON_STONE_ON) return BUTTON_STONE;
  if (isRedstoneLamp(b)) return RS_LAMP;
  return b;
}
export function tryPickBlock(hit: BlockHit | null = target) {
  if (!hit) return;
  const item = pickItemOf(hit.b);
  if (item === null || item === undefined || !isItem(item) && !BLOCKS[item]) return;
  if (creative) {
    // 创造：替换当前手持格（官方行为；不做 Ctrl+pick 的数据变体，本项目无 NBT）
    slots[selIdx] = { type: item, count: 1 };
    updateHotbar(); updateHeld();
    markSaveDirty();
  } else {
    // 生存：只在快捷栏已有该物品时切换到那一格（官方生存 pick-block 不凭空给物品）
    for (let i = 0; i < 9; i++) if (slots[i]?.type === item) { selectSlot(i); break; }
  }
}
/** 方块命中面的射线距离（用于判断贴墙的画是否比方块更近）。 */
function blockHitT(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, t: BlockHit): number {
  const axis = (o0: number, d0: number, cell: number, f: number) => {
    if (f === 1) return d0 > 0 ? (cell + 1 - o0) / d0 : Infinity;
    if (f === -1) return d0 < 0 ? (cell - o0) / d0 : Infinity;
    return Infinity;
  };
  const best = Math.min(axis(o.x, d.x, t.x, t.fx), axis(o.y, d.y, t.y, t.fy), axis(o.z, d.z, t.z, t.fz));
  return Number.isFinite(best) ? best : REACH;
}

export function updateInteraction(dt: number) {
  // Gameplay raycasts originate at the player's eye in every camera mode;
  // third-person camera placement is presentation only.
  const o = { x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z };
  const d = camDir();
  target = raycast(o.x, o.y, o.z, d.x, d.y, d.z, REACH);
  // 画（Painting）：贴在墙前的平面实体，命中距离早于墙后方块时优先选中
  const paintHit = pickPainting(o.x, o.y, o.z, d.x, d.y, d.z, target ? blockHitT(o, d, target) : REACH);
  if (pickQueued) { _consumePick(); tryPickBlock(); } // 官方创造键位：中键选取方块（用本帧刚算好的 target）
  if (target) {
    outline.visible = true;
    outline.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  } else outline.visible = false;

  _setAttackCd(attackCd - dt);
  const mobT = pickMob(3.4);
  const it = heldItem();
  const canMine = !(creative && it?.kind === 'sword'); // 生存中任意手持物均能挖掘
  if (mouseL && mobT && attackCd <= 0) {
    // 官方 Attack cooldown：冷却由武器的 attack speed 决定，伤害按蓄力缩放
    // （0.2 + 0.8×charge²）；蓄力 = 距上次挥击的时间 / 冷却。
    const stats = attackStats(it);
    const charge = chargeProgress(stats.cooldown - attackCd, stats.cooldown);
    _setAttackCd(stats.cooldown);
    swing();
    let base = Math.max(stats.damage, it?.kind === 'axe' ? 2.5 : 0, it?.kind === 'shovel' ? 1.5 : 0)
      + sharpnessBonus(enchLevelOf(slots[selIdx], ENCH_SHARPNESS)) // 锋利：+0.5×等级+0.5
      + (effectRemaining('strength') > 0 ? 3 * (1 + effectAmp('strength')) : 0) // 力量药水（D34）：+3/级（官方 +3 HP）
      - (effectRemaining('weakness') > 0 ? weaknessMeleePenalty(effectAmp('weakness')) : 0); // 虚弱药水（D73）：官方 Weakness −4/级
    // R12-D（D351-353）官方目标伤害附魔：亡灵/节肢 +2.5×级（锋利互斥在注册表拦截）；穿刺对水生（三叉戟专属，其余武器上恒 0）
    let bonus = 0;
    if (UNDEAD_MOBS.has(mobT.type)) bonus += 2.5 * enchLevelOf(slots[selIdx], ENCH_SMITE);
    if (ARTHRO_MOBS.has(mobT.type)) bonus += 2.5 * enchLevelOf(slots[selIdx], ENCH_BANE);
    if (AQUATIC_MOBS.has(mobT.type)) bonus += 2.5 * enchLevelOf(slots[selIdx], ENCH_IMPALING);
    const dealt = creative ? 10 : Math.max(0.2, Math.round((base + bonus) * chargeScale(charge) * 10) / 10);
    mobT.health -= dealt;
    if (dealt >= 18) achvOverkill(); // R10-I D303 官方 Overkill：单击 ≥9 颗心
    setOwnerTarget(mobT); // 主人攻击的目标 → 已驯服狼跟随攻击（官方 Wolf；D68）
    const fireSec = creative ? 0 : fireAspectSeconds(enchLevelOf(slots[selIdx], ENCH_FIRE_ASPECT)); // 火附加：点燃 4s×等级
    if (fireSec > 0) mobT.fireT = Math.max(mobT.fireT ?? 0, fireSec);
    mobT.hurtT = 0.35;
    mobT.flee = 3.5;
    mobT.moving = true;
    const ddx = mobT.pos.x - player.pos.x, ddz = mobT.pos.z - player.pos.z;
    const dl = Math.max(0.001, Math.hypot(ddx, ddz));
    const kbScale = 9 + 4.5 * knockbackBonus(enchLevelOf(slots[selIdx], ENCH_KNOCKBACK)); // 击退附魔：每级加强击退
    mobT.kbx = ddx / dl * kbScale; mobT.kbz = ddz / dl * kbScale; mobT.kbT = 0.5; // 击退
    mobT.vel.y = Math.max(mobT.vel.y, 4.2);
    mobT.yaw = Math.atan2(-ddx, -ddz); // 背向玩家逃跑
    sndHurt(0.55); sndMobAt(mobT.type, mobT.pos.x, mobT.pos.y + 1, mobT.pos.z);
    // 僵尸增援（R77 官方 Zombie reinforcement 简化口径：受玩家伤害的僵尸 30% 召唤 1 只，
    // 生成在受击僵尸周边 ±7（官方在僵尸附近搜索有效位近似；此前 20% 以玩家为中心的雏形升级）。
    // 触发概率与落点推导提取为 mobrules 纯函数（zombieReinforceRoll/zombieReinforceSpot，契约直测）。
    // mobs<14 项目防刷爆上限维持（官方无上限，边界记录）。
    if (mobT.type === 'zombie' && mobs.length < 14 && zombieReinforceRoll()) {
      const spot = zombieReinforceSpot(mobT.pos.x, mobT.pos.z);
      if (getBlock(spot.x, Math.floor(mobT.pos.y), spot.z) === 0) spawnMobAt(spot.x, spot.z, 'zombie');
    }
    if (mobT.health <= 0 && mobT.dying === undefined) killMob(mobT);
    // 横扫（官方 Sweep Attack）：满蓄力（charge ≥ 0.9）命中时对目标水平 1.1 格内的其他生物
    // 造成 1 点溅射 + 轻击退（官方 Java 基础横扫，无附魔即有；疾跑攻击无横扫的细节不区分）
    if (charge >= 0.9) {
      for (const o of mobs) {
        if (o === mobT || o.dying !== undefined) continue;
        const dx2 = o.pos.x - mobT.pos.x, dz2 = o.pos.z - mobT.pos.z;
        if (dx2 * dx2 + dz2 * dz2 < 1.21 && Math.abs(o.pos.y - mobT.pos.y) < 1.5) {
          const sweepLvl = enchLevelOf(slots[selIdx], ENCH_SWEEPING);
          o.health -= sweepLvl > 0 ? Math.max(1, Math.round(dealt * sweepingDamageRatio(sweepLvl))) : 1; // R36 横扫边缘：溅射 = 主击伤害 × 比值（官方 /w/Sweeping_Edge）
          o.hurtT = 0.3; o.flee = 2.5; o.moving = true;
          const dl2 = Math.max(0.001, Math.hypot(dx2, dz2));
          o.kbx = dx2 / dl2 * 4; o.kbz = dz2 / dl2 * 4; o.kbT = 0.3;
          if (o.health <= 0 && o.dying === undefined) killMob(o);
        }
      }
    }
    damageTool(); // 武器耐久损耗
    mineProgress = 0; mineTarget = null; crack.visible = false;
  } else if (mouseL && paintHit) {
    // 画（Painting）：一击取下（官方画无耐久、瞬间掉落），0.25s 冷却防连点；破坏音效由 breakPainting 统一发出
    lastPaintingBreak -= dt;
    if (lastPaintingBreak <= 0) {
      lastPaintingBreak = 0.25;
      breakPainting(paintHit);
      swing();
    }
    mineProgress = 0; mineTarget = null; crack.visible = false;
  } else if (mouseL && target && !mobT && !canMine) {
    // 创造模式手持剑不破坏方块
    if (swingT <= 0) swing();
    crack.visible = false;
    mineProgress = 0; mineTarget = null;
  } else if (mouseL && target && !mobT && canMine) {
    if (creative) {
      // —— 创造模式：即点即破，按住连续破坏 ——
      crack.visible = false;
      _setLastCreativeBreak(lastCreativeBreak - dt);
      if (lastCreativeBreak <= 0) { breakBlock(target); _setLastCreativeBreak(0.22); }
      mineProgress = 0; mineTarget = null;
    } else {
      const B = BLOCKS[target.b];
      if (target.b !== (mineTarget?.b) || target.x !== mineTarget?.x || target.y !== mineTarget?.y || target.z !== mineTarget?.z) {
        mineProgress = 0; mineTarget = { ...target };
      }
      if (B.hard === Infinity) { mineProgress = 0; crack.visible = false; }
      else {
      if (swingT <= 0) swing();
      const prevStage = Math.min(3, (mineProgress * 4) | 0);
      const it = heldItem();
      const seconds = miningSeconds(target.b, it, !player.onGround, player.headInWater,
        efficiencyMultiplier(enchLevelOf(slots[selIdx], ENCH_EFFICIENCY)));
      mineProgress += seconds === 0 ? 1 : dt / seconds;
        const nowStage = Math.min(3, (mineProgress * 4) | 0);
        if (nowStage !== prevStage) sndDig(target.b); // 挖掘进行声
        if (mineProgress >= 1) { breakBlock(target); mineProgress = 0; mineTarget = null; crack.visible = false; }
        else {
          crack.visible = true;
          crack.position.copy(outline.position);
          crackMat.map = crackTexs[nowStage];
        }
      }
    }
  } else { mineProgress = 0; mineTarget = null; crack.visible = false; }
  // 挥空（未瞄准任何方块/生物时也挥动手臂）
  if (mouseL && !mobT && !target && attackCd <= 0) { swing(); _setAttackCd(0.3); }

  // —— 弓：按住右键拉弓蓄力，松开放箭（与 input.js 的 mouseup 协作）——
  const heldIsBow = it && it.kind === 'bow';
  if (mouseR && heldIsBow) {
    if (bowCharge < 0) { bowCharge = 0; swing(); }
    bowCharge = Math.min(1, bowCharge + dt * 1.4);
  }
  if (!mouseR && bowCharge >= 0) fireHeldBow();

  // —— 弩（D89/D103，官方 Crossbow）：按住右键装填（1.25s；快速装填 I/II/III → 1 / 0.75 / 0.5s），
  // 装填完成即消耗弹药并保持上弦；**松手不发射**，下一次按下才扣发（官方）。
  // 已装填状态可跨换手/切槽/重载保持（D103）。未装填完成就松手 → 进度丢弃（官方）。——
  const heldIsCrossbow = it && it.kind === 'crossbow';
  // D171 官方：已装填状态跟随弩「物品实例」——loadedAmmo 存于 ItemStack（serializeSlot 不落
  // 该字段），换槽/换手自动跟随；存档形状 [slot, ammo] 不变，恢复时写回该槽物品实例。
  const loadedHeld = heldIsCrossbow && slots[selIdx] && slots[selIdx]!.loadedAmmo !== undefined ? slots[selIdx]! : null;
  if (!heldIsCrossbow) {
    crossbowCharge = -1; // 只中断「正在装填」，已装填状态保留
  } else if (loadedHeld) {
    crossbowCharge = -1;
    if (!mouseR) crossbowLatch = false;
    else if (!crossbowLatch) fireHeldCrossbow();
  } else if (mouseR) {
    if (crossbowCharge < 0) { crossbowCharge = 0; swing(); }
    crossbowCharge += dt;
    const qc = enchLevelOf(slots[selIdx], ENCH_QUICK_CHARGE);
    if (crossbowCharge >= crossbowChargeTime(qc)) {
      crossbowCharge = -1;
      if (loadCrossbow(selIdx)) { crossbowLatch = true; playTone(520, 0.08, 'square', 0.07, 90); }
    }
  } else {
    crossbowCharge = -1; // 未装填完成松手：进度丢弃
  }

  // —— 盾牌（D63）：按住右键举起格挡（官方 Shield：近战/弹射物全额格挡，使用中减速；
  // 松开、换手持物、切到弓即放下。伤害结算与耐久损耗在 survival.damage）——
  {
    const wantBlock = !!(mouseR && it && it.kind === 'shield' && !heldIsBow);
    // 官方 Shield：举盾 0.25s 后才真正挡伤害（起手延迟内照常受伤）；放下即清零
    if (wantBlock) _setShieldBlockT(Math.min(1, shieldBlockT + dt));
    else _setShieldBlockT(0);
    _setShieldBlocking(wantBlock);
  }

  // —— 进食：按住右键累计 EAT_SECONDS（官方 Food：多数食物 1.61s ≈ 32 tick）——
  // 松手 / 换手持物 / 饥饿值已满（金苹果/奶桶与创造模式例外）都会中断并清零进度。
  // 奶桶（D73）：官方 Milk 随时可饮（不补饥饿），走同一条进食链路但结算为清效果 + 返还空桶。
  const held = slots[selIdx];
  const foodIt = it && held && (it.food !== undefined || it.kind === 'milkBucket') && !heldIsBow && !chestOpen && !furnaceOpen
    && (creative || it.alwaysEdible || it.kind === 'milkBucket' || player.hunger < 20) ? it : null;
  if (mouseR && foodIt) {
    if (eatType !== held!.type) { eatType = held!.type; eatAcc = 0; eatSndT = 0; }
    eatAcc += dt;
    player.eatT = eatAcc;
    eatSndT -= dt;
    if (eatSndT <= 0) { // 咀嚼声与嘴部食物粒子（官方：每 4 tick 左右一次）
      eatSndT = 0.2;
      playNoise(0.07, 'lowpass', 900, 0.06);
      spawnEatParticles(player.pos.x + d.x * 0.35, player.pos.y + EYE - 0.12, player.pos.z + d.z * 0.35, foodIt.col);
    }
    if (eatAcc >= EAT_SECONDS) {
      eatAcc = 0; player.eatT = 0; eatSndT = 0;
      // 官方 Hunger：先补饥饿值（同时抬高饱和度上限），再补饱和度，且饱和度不超过饥饿值
      const fed = applyFood(player.hunger, player.saturation, foodIt);
      if (foodIt.kind === 'enchApple') achvEnchApple(); // D121 成就：吃附魔金苹果（官方 Overpowered）
      player.hunger = fed.hunger;
      player.saturation = fed.saturation;
      if (foodIt.heal) player.health = 20;
      // 官方 Food：生鸡肉 30% 饥饿、腐肉 80% 饥饿、毒马铃薯 60% 中毒、金苹果再生 II + 吸收
      for (const e of rollFoodEffects(foodIt)) addEffect(e.id, e.seconds, e.amp ?? 0);
      if (foodIt.kind.startsWith('potion') || foodIt.kind.startsWith('bottle')) achvDrinkPotion(); // 成就（D47）：药水
      if (foodIt.kind === 'milkBucket') {
        // 奶桶（D73）：官方 Milk 清除一切状态效果；饮用后返还空桶（官方 Milk Bucket）
        clearEffects();
        achvMilkDrunk();
        addItem(IT_BUCKET);
        updateHotbar();
      }
      if (foodIt.kind === 'honeyBottle') {
        // R10-G 官方 Honey Bottle：清除中毒（仅 poison；其余效果保留——官方语义）
        removeEffect('poison');
        achvHoney(); // R12-G D359 官方 Sticky Situation
        addItem(IT_GLASS_BOTTLE);
        updateHotbar();
      }
      if (foodIt.kind !== 'bottle' && foodIt.kind !== 'milkBucket' && foodIt.kind !== 'honeyBottle') { addItem(IT_GLASS_BOTTLE); updateHotbar(); } // 官方：饮用后返还玻璃瓶（水瓶/药水）
      consumeSlot(held!);
      playNoise(0.09, 'lowpass', 700, 0.09);
      swing(); updateHotbar(); updateHeld();
    }
  } else { eatAcc = 0; eatType = -1; player.eatT = 0; }

  // —— 钓鱼竿收竿计时（D63：官方 Fishing 战利品三档 + 海之眷顾）——
  if (rodCast) {
    const it2 = heldItem();
    if (!it2 || it2.kind !== 'rod') rodCast = null;
    else {
      rodCast.t -= dt;
      if (rodCast.t <= 0) {
        rodCast = null;
        // 海之眷顾：宝藏 +2.1%/级、垃圾 −1.95%/级（官方 Luck_of_the_Sea）；掷骰与池子见 src/fishing.ts
        const luck = enchLevelOf(it2 as unknown as ItemStack, ENCH_LUCK_OF_SEA);
        const loot = fishingItem(fishingTier(luck));
        bumpStat('fishCaught');
        if (stats.fishCaught >= 10) achvFisherman(); // R8-A D225 渔夫（累计 10 次收竿）
        const d = camDir();
        spawnDrop(player.pos.x + d.x * 1.5, player.pos.y + 1.2, player.pos.z + d.z * 1.5, loot);
        bumpStat('fishCaught'); // 统计（D73）：钓鱼收竿有战利品
        playNoise(0.12, 'lowpass', 600, 0.14);
      }
    }
  }

  if (mouseR && !heldIsBow) {
    placeTimer -= dt;
    if (placeTimer <= 0) {
      // 剪刀剪羊毛：官方 1–3 个羊毛，羊变无毛（本项目 60–120s 长回）
      const shearing = mobT && it?.kind === 'shears' && mobT.type === 'sheep' && !mobT.sheared;
      // 喂食繁殖：小麦（牛/羊）、胡萝卜或马铃薯（猪）、种子（鸡）
      const feedStack = slots[selIdx];
      const feeding = mobT && feedStack && isBreedFood(mobT.type, feedStack.type) && it?.kind !== 'shears';
      // 打火石（D108）：对生物右键点燃（官方 Flint and Steel "can be used to ignite entities"，4s 火焰）
      if (mobT && it?.kind === 'flintSteel') {
        mobT.fireT = Math.max(mobT.fireT ?? 0, 4);
        mobT.flee = 3; mobT.moving = true;
        damageTool();
        playNoise(0.1, 'highpass', 1800, 0.08);
        placeTimer = 0.4;
      }
      // 铁锭修复铁傀儡（官方 Iron Golem：每个铁锭 +25 HP；满血不消耗）
      if (mobT?.type === 'irongolem' && feedStack?.type === IT_IRON_INGOT) {
        if (repairGolem(mobT)) {
          consumeSlot(feedStack);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1.2, mobT.pos.z + 0.5, 21); // 矮草绿碎屑近似铁屑
          playNoise(0.08, 'bandpass', 700, 0.08);
          updateHotbar(); updateHeld();
        }
        placeTimer = 0.4;
      } else if (feeding) {
        const r = feedMob(mobT, feedStack.type);
        if (r === 'love') {
          consumeSlot(feedStack);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23); // 虞美人红（心形近似）
          showToast(T('mobLove'));
          placeTimer = 0.5;
        } else if (r === 'baby') {
          consumeSlot(feedStack);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.5, mobT.pos.z + 0.5, 21); // 矮草绿
          placeTimer = 0.5;
        } else if (r === 'waiting') { showToast(T('mobLoveWait')); placeTimer = 0.6; }
        else { showToast(T('mobNoBreed')); placeTimer = 0.6; }
        if (r === 'love' || r === 'baby') { playNoise(0.07, 'lowpass', 800, 0.06); updateHotbar(); updateHeld(); }
      }
      else if (shearing) {
        const n = shearMob(mobT);
        if (n > 0) {
          const dropWool = shearDropType(mobT); // 官方：剪毛掉对应颜色羊毛（Day9）
          for (let k = 0; k < n; k++) spawnDrop(mobT.pos.x + 0.5, mobT.pos.y + 0.6, mobT.pos.z + 0.5, dropWool);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.8, mobT.pos.z + 0.5, 41); // 41 = 白色羊毛图块
          sndHurt(0.4);
          damageTool();
          placeTimer = 0.4;
        }
      }
      else if (mobT?.type === 'sheep' && feedStack && sheepColorOfDye(feedStack.type) >= 0) {
        // 官方 Sheep：手持任意染料右键羊 → 变色（同色/剪毛中/非染料不消耗；Day9）
        const r = applySheepDye(mobT, feedStack.type);
        if (r === 'dyed') { consumeSlot(feedStack); spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.8, mobT.pos.z + 0.5, 41); playNoise(0.07, 'bandpass', 1200, 0.06); updateHotbar(); updateHeld(); placeTimer = 0.4; }
        else if (r === 'same') { showToast(T('mobNoBreed')); placeTimer = 0.5; }
        else if (r === 'sheared') placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'wolf' && !mobT.tame && feedStack?.type === IT_BONE) {
        // 驯服狼（官方 Wolf：手持骨头 1/3 概率，每次消耗 1 根；D68）
        const r = applyTameWolf(mobT);
        if (r !== 'refuse') {
          consumeSlot(feedStack);
          if (r === 'tamed') { spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23); showToast('驯服了狼！'); }
          playNoise(0.07, 'lowpass', 800, 0.06);
          updateHotbar(); updateHeld(); placeTimer = 0.4;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'wolf' && mobT.tame && feedStack && sheepColorOfDye(feedStack.type) >= 0) {
        // R41 狼项圈染色（官方 Wolf：任意染料右键驯服狼 → 项圈变色，可反复换色；默认红）
        applyCollarColor(mobT, collarHexOf(feedStack.type));
        consumeSlot(feedStack);
        spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 41);
        playNoise(0.07, 'bandpass', 1200, 0.06);
        updateHotbar(); updateHeld();
        markSaveDirty();
        placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'cat' && !mobT.tame && feedStack?.type === IT_COD) {
        // 驯服猫（官方 Cat：手持鳕鱼 1/3 概率；D72）
        const r = applyTameCat(mobT);
        if (r !== 'refuse') {
          consumeSlot(feedStack);
          if (r === 'tamed') { spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23); showToast('驯服了猫！'); }
          playNoise(0.07, 'lowpass', 800, 0.06);
          updateHotbar(); updateHeld(); placeTimer = 0.4;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && it?.kind === 'lead' && feedStack) {
        // 拴绳（官方 Lead 简化；D69）：未拴 → 拴上（消耗 1 拴绳）；已拴 → 解开并返还
        if (!mobT.leashed) {
          if (leashMob(mobT)) {
            if (!creative) { consumeSlot(feedStack); updateHotbar(); updateHeld(); }
            playNoise(0.06, 'bandpass', 1000, 0.05);
          }
        } else {
          unleashMob(mobT);
          addItem(IT_LEAD); updateHotbar(); // 返还拴绳（参照水瓶返还玻璃瓶模式）
          playNoise(0.06, 'bandpass', 1000, 0.05);
        }
        placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && mobT.tame && (mobT.type === 'wolf' || mobT.type === 'cat')) {
        // 坐下/起立切换（官方：驯服狼/猫再次右键切换 sit；D68/D72）
        togglePetSit(mobT);
        placeTimer = 0.35;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'armorstand') {
        // R55 盔甲架姿势：右键循环 张臂(0)/垂臂(1)/敬礼(2)——臂角度切换（applyArmorStandPose）
        mobT.pose = ((mobT.pose ?? 0) + 1) % 3;
        applyArmorStandPose(mobT);
        showToast(mobT.pose === 1 ? '盔甲架：垂臂姿势' : mobT.pose === 2 ? '盔甲架：敬礼姿势' : '盔甲架：张臂姿势');
        playNoise(0.06, 'bandpass', 800, 0.05);
        markSaveDirty();
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && !mobT && it?.kind === 'lead' && target && SOLID[target.b] && hasUnfixedLeash()) {
        // 拴绳桩（D69）：把手上全部拴住的生物拴到该实心方块坐标
        if (tieLeash(target.x, target.y, target.z) > 0) { playNoise(0.06, 'bandpass', 1000, 0.05); placeTimer = 0.35; }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'cow' && feedStack?.type === IT_BUCKET) {
        // 挤奶（官方 Cow + Bucket → Milk Bucket；D73）：
        // achvMilkDrunk + clearEffects 为任务指定口径（官方 Milk 清除一切状态效果，饮用侧同调）
        if (creative) addItem(IT_MILK_BUCKET);
        else feedStack.type = IT_MILK_BUCKET;
        playNoise(0.1, 'lowpass', 600, 0.1);
        achvMilkDrunk();
        clearEffects();
        updateHotbar(); updateHeld();
        placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && (mobT.type === 'pig' || mobT.type === 'horse' || mobT.type === 'donkey') && !mobT.saddled && feedStack?.type === IT_SADDLE) {
        mobT.saddled = true; // 鞍猪（D38）：官方鞍无合成（地牢战利品），本项目皮革合成替代（边界）
        if (!creative) { consumeSlot(feedStack); updateHotbar(); updateHeld(); }
        showToast(T('mobSaddled'));
        placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && !getRiding() && (((mobT.type === 'pig' || mobT.type === 'horse' || mobT.type === 'donkey') && mobT.saddled) || mobT.type === 'boat' || mobT.type === 'minecart')) {
        mountMob(mobT); // 骑乘（D38/D39）：鞍猪 / 船
        placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isLever(target.b)) {
        // 右键拉杆：切换开关（官方：输出 15，右键切换；红石网络在帧内重算）
        if (toggleLever(target.x, target.y, target.z)) { playNoise(0.08, 'bandpass', 900, 0.05); placeTimer = 0.25; }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isRepeater(target.b)) {
        // 右键中继器：延迟档 1→2→3→4→1（官方每次使用 +1 红石刻 = 0.1s）
        const nt = repeaterCycleDelay(target.b);
        setBlock(target.x, target.y, target.z, nt);
        showToast(`中继器延迟 ${repeaterDelay(nt)} 红石刻（${(repeaterDelay(nt) * 0.1).toFixed(1)}s）`);
        playTone(640 + repeaterDelay(nt) * 120, 0.06, 'square', 0.05, 60);
        placeTimer = 0.2;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isComparator(target.b)) {
        // 右键比较器（D434）：比较 ⇄ 减法模式（官方：切换正面火把朝向）
        const nt = comparatorToggleMode(target.b);
        setBlock(target.x, target.y, target.z, nt);
        showToast(comparatorSubtract(nt) ? '比较器：减法模式' : '比较器：比较模式');
        playTone(comparatorSubtract(nt) ? 520 : 760, 0.06, 'square', 0.05, 60);
        placeTimer = 0.2;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isDaylightSensor(target.b)) {
        // 右键阳光探测器（D613）：普通 ⇄ 反相（官方 use 键切换，切换即时重算一次信号）
        if (toggleDaylightSensor(target.x, target.y, target.z)) {
          showToast(!sensorInverted(target.b) ? '阳光探测器：反相模式' : '阳光探测器：普通模式');
          playTone(600, 0.05, 'square', 0.05, 50);
          placeTimer = 0.2;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isSweetBerryBush(target.b)) {
        // R67 甜浆果丛采集（官方 /w/Sweet_Berry_Bush：use 收获成熟丛）：掉 1-3 甜浆果并回到
        // 阶段 2（crops.harvestSweetBerries 内含掉落与创造模式口径）；未成熟无操作不提示。
        const got = harvestSweetBerries(target.x, target.y, target.z);
        if (got > 0) { playNoise(0.08, 'bandpass', 1000, 0.06); updateHotbar(); }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isBeehive(target.b) && it?.kind === 'bottle') {
        // R54 蜂巢采蜜（官方 /w/Beehive）：手持玻璃瓶右键——蜜_level=5 产出蜂蜜瓶并清零
        //（蜜蜂重新采蜜）；未满提示进度。创造模式直取（与挤奶同口径）。
        const lv = hiveHoneyLevel(target.x, target.y, target.z);
        if (lv >= 5 && harvestHiveHoney(target.x, target.y, target.z)) {
          if (creative) addItem(IT_HONEY_BOTTLE);
          else { const heldS = slots[selIdx]; if (heldS) heldS.type = IT_HONEY_BOTTLE; } // 瓶 → 蜂蜜瓶（官方瓶转满瓶）
          playNoise(0.1, 'bandpass', 900, 0.08);
          spawnParticles(target.x, target.y + 1, target.z, 41); // 蜜色碎屑（白羊毛图块近似）
          achvHoney(); // R12-G D359 官方 Sticky Situation（首次获得/采集蜂蜜）
          updateHotbar(); updateHeld();
        } else showToast(`蜂蜜 ${lv}/5（蜜蜂采花酿蜜中）`);
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isButton(target.b)) {
        // 右键按钮：按下（石质 1s / 木质 1.5s 自动弹起，官方时长）
        if (pressButton(target.x, target.y, target.z)) { playNoise(0.08, 'bandpass', 1200, 0.04); placeTimer = 0.25; }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && (mobT.type === 'villager' || mobT.type === 'wanderer')) {
        // 右键村民/流浪商人：打开交易面板（Day13；R14-B 流浪商人走独立交易池）
        setTradeDiscount(currentHeroDiscount()); // D178/D181 村庄英雄交易折扣（袭击胜利效果）
        openTrading(villagerTradeSeed(mobT), mobT.type === 'wanderer');
        placeTimer = 0.45;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && it?.kind === 'repeater' && target && isSolid(target.b)
        && getBlock(target.x, target.y + 1, target.z) === AIR) {
        // D433 中继器放置：输出端朝玩家视线方向（官方 facing = 输出→输入，与玩家朝向相反）
        const d = camDir();
        setBlock(target.x, target.y + 1, target.z, repeaterId(repeaterFacing(d.x, d.z), 1, false));
        if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
        sndPlace();
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && it?.kind === 'minecart' && target && isRailFamily(target.b)) {
        // 矿车（D472）：对铁轨右键放置为实体（官方：矿车放在轨道上）
        const cart = spawnMobAt(target.x, target.z, 'minecart');
        cart.pos.set(target.x + 0.5, target.y, target.z + 0.5);
        cart.yaw = 0;
        if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
        sndPlace();
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && it?.kind === 'comparator' && target && isSolid(target.b)
        && getBlock(target.x, target.y + 1, target.z) === AIR) {
        // D434 比较器放置：输出端朝玩家视线方向（官方 facing 与玩家朝向相反），默认比较模式
        const d = camDir();
        setBlock(target.x, target.y + 1, target.z, comparatorId(comparatorFacing(d.x, d.z), 0, false));
        if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
        sndPlace();
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && it?.kind === 'armorStand' && target && isSolid(target.b)) {
        // R14-A 盔甲架：右键实心方块顶面放置为静态实体
        spawnMobAt(target.x, target.z, 'armorstand');
        const asm = mobs[mobs.length - 1];
        asm.pos.y = target.y + 1.02;
        asm.group.position.set(asm.pos.x, asm.pos.y, asm.pos.z);
        if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && (isDispenser(target.b) || isDropper(target.b))) {
        // 发射器/投掷器（D444）：手持非方块物品 → 插入（官方无玩家界面、物品经漏斗进入；
        // 本项目在漏斗落地前的可用性妥协，日志边界）。空手无操作。
        const h = held;
        if (h && isItem(h.type) && !isBlockItem(h.type)) {
          if (insertIntoDispenser(target.x, target.y, target.z, h.type, h.count)) {
            if (!creative) { slots[selIdx] = null; updateHotbar(); updateHeld(); }
            showToast(`已装入 ${nameOf(h.type)}`);
            sndPlace();
          } else showToast('发射器已满（9 格）');
          placeTimer = 0.3;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isHopper(target.b)) {
        // 漏斗（D448）：手持非方块物品 → 插入（官方有 5 格界面；本项目妥协同发射器，边界见日志）
        const h = held;
        if (h && isItem(h.type) && !isBlockItem(h.type)) {
          if (insertIntoHopper(target.x, target.y, target.z, h.type, h.count)) {
            if (!creative) { slots[selIdx] = null; updateHotbar(); updateHeld(); }
            showToast(`已装入 ${nameOf(h.type)}`);
            sndPlace();
          } else showToast('漏斗已满（5 格）');
          placeTimer = 0.3;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isChest(target.b)) { openChest(target.x, target.y, target.z, target.b); placeTimer = 0.35; } // 右键箱子：开容器 + 开盖动画
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isFurnace(target.b)) { openFurnace(target.x, target.y, target.z); placeTimer = 0.35; } // 右键熔炉：开冶炼界面
      else if (it && it.kind === 'enderEye' && target && target.b === GLOWSTONE && altarBeaconAt(target.x, target.y, target.z)) {
        // R32 末地祭坛激活：手持末影之眼右键信标柱顶 → 龙降临（官方 12 框架充能简化为一次性激活——边界）
        const alt = altarAt(target.x, target.y, target.z)!;
        const m = spawnMobAt(alt.x, alt.z, 'dragon', { x: alt.x, z: alt.z });
        m.pos.y = alt.h + 20;
        m.home = { x: alt.x, z: alt.z };
        showToast('末影龙已降临！');
        playTone(80, 1.2, 'sawtooth', 0.3, 40);
        placeTimer = 1.0;
      }
      else if (it && it.kind === 'witherTalisman' && !target) {
        // R34 凋灵召唤符：准星非方块时右键 → 玩家前方 3 格、y+2 召唤
        const sx = Math.floor(player.pos.x - Math.sin(player.yaw) * 3), sz = Math.floor(player.pos.z - Math.cos(player.yaw) * 3);
        const m = spawnMobAt(sx, sz, 'wither');
        m.pos.y = player.pos.y + 2;
        m.home = { x: sx, z: sz };
        if (!creative) { slots[selIdx] = null; updateHotbar(); updateHeld(); }
        showToast('凋灵已苏醒！');
        playTone(80, 1.2, 'sawtooth', 0.3, 40);
        placeTimer = 1.0;
      }      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === ENCHANTING_TABLE) { openEnchanting(target.x, target.y, target.z); placeTimer = 0.35; } // 右键附魔台：开附魔界面
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === ANVIL) { openAnvil(target.x, target.y, target.z); placeTimer = 0.35; } // 右键铁砧：开铁砧界面（合并附魔 / 修复耐久）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isSmithingBlock(target.b)) { openSmithing(target.x, target.y, target.z); placeTimer = 0.35; } // R51 右键锻造台：三槽升级链（钻石装备 + 下界合金锭）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === GRINDSTONE) { openGrindstone(target.x, target.y, target.z); placeTimer = 0.35; } // 右键砂轮：开砂轮界面（祛魔返经验）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === CRAFTING_TABLE) { openCraftTable(target.x, target.y, target.z); placeTimer = 0.35; } // 右键工作台：开 3×3 形状合成（Day4）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isBed(target.b)) { // 右键床：入睡/设重生点（重生点取床头）
        const bf = bedFacingOf(target.b), bh = bedIsHead(target.b);
        const [bdx, bdz] = BED_DIR[bf];
        useBed(bh ? target.x : target.x + bdx, target.y, bh ? target.z : target.z + bdz);
        placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isFrame(target.b)) {
        // 右键展示框（Day16）：框里有物品 → 取回；空框 + 手持物品 → 放入（官方一次展示 1 个）
        const cur = frameItem(target.x, target.y, target.z);
        if (cur) {
          if (addItem(cur)) { setFrameItem(target.x, target.y, target.z, 0); playNoise(0.07, 'bandpass', 1000, 0.05); placeTimer = 0.3; }
          else placeTimer = 0.4; // 背包满：物品留在框里
        } else {
          const held = slots[selIdx];
          if (held && setFrameItem(target.x, target.y, target.z, held.type)) {
            if (!creative) { consumeSlot(held); updateHotbar(); updateHeld(); }
            playNoise(0.07, 'bandpass', 1400, 0.05);
            placeTimer = 0.3;
          }
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === NOTE_BLOCK) {
        playNoteBlock(target.fy, getBlock(target.x, target.y - 1, target.z)); // 音符盒（Day25）右键发声 + D124 乐器音色按下方方块
        placeTimer = 0.25;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === JUKEBOX) {
        // 唱片机（Day25）：空+持唱片 → 放入循环播放；播放中 → 弹出唱片
        const heldS = slots[selIdx];
        const action = toggleJukebox(!!heldS && (heldS.type === IT_DISC || heldS.type === IT_DISC_CAT), heldS?.type ?? 0); // R13-F 唱片 id 传入旋律
        if (action === 'play' && heldS) {
          if (!creative) { consumeSlot(heldS); updateHotbar(); updateHeld(); }
          playNoise(0.08, 'bandpass', 900, 0.06);
          placeTimer = 0.4;
        } else if (action === 'eject') {
          spawnDrop(target.x + 0.5, target.y + 0.6, target.z + 0.5, IT_DISC);
          playNoise(0.08, 'bandpass', 1400, 0.05);
          placeTimer = 0.4;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === TNT) {
        // TNT（D31）：右键点燃（无打火石边界）；引信 4s 后爆炸（tnt.ts）
        igniteTnt(target.x, target.y, target.z);
        achvTnt(); // 成就（D47）：点燃 TNT
        placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && (target.b === DOOR_WOOD || target.b === DOOR_WOOD_OPEN)) {
        // 木门（D32）：右键开闭（铁门只能红石开启，官方一致）
        setBlock(target.x, target.y, target.z, target.b === DOOR_WOOD ? DOOR_WOOD_OPEN : DOOR_WOOD);
        playNoise(0.08, 'bandpass', 700, 0.06);
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === BREWING_STAND) {
        openBrewing(target.x, target.y, target.z); placeTimer = 0.35; // 酿造台（D62）：3 瓶位 + 材料 + 烈焰粉燃料
      }
      else { tryPlace(target); placeTimer = 0.24; }
    }
  }
}

/* —— 床：夜晚入睡跳到清晨 + 设置重生点；白天提示 —— */
function useBed(x: number, y: number, z: number) {
  const t = dayTime;
  const night = t >= 12500 || t < 950 || weather === 'rain'; // D141 官方：雷暴（本项目 rain 含雷暴）白天也可入睡
  if (!night) { showToast(T('sleepDay')); return; }
  // 官方 Bed：附近有敌对生物无法入睡（8 格内）
  for (const o of mobs) {
    if (o.hostile && o.dying === undefined && (o.pos.x - x) ** 2 + (o.pos.y - y) ** 2 + (o.pos.z - z) ** 2 < 64) {
      showToast(T('sleepBlocked'));
      return;
    }
  }
  setRespawnPos({ x: x + 0.5, y: y + 1.02, z: z + 0.5 });
  showToast(T('respawnSet'));
  // 官方 Bed：睡觉清零 timeSinceRest（幻翼失眠计时），醒后天亮
  _setRestT(0);
  // D112 官方 Cat 礼物：清晨醒来概率送礼；D156 官方：每猫每天最多一份（giftedDay 日计数）
  for (const c of mobs) {
    if (c.type === 'cat' && c.tame && c.dying === undefined
      && (c.pos.x - x) ** 2 + (c.pos.y - y) ** 2 + (c.pos.z - z) ** 2 < 25 && Math.random() < 0.6 && (c.giftedDay ?? -1) !== dayCount) {
      c.giftedDay = dayCount;
      // D185 官方 Cat morning gift 表扩全：兔子脚/羽毛/生鳕鱼 + 线/兔子皮（官方表内全部本项目已有物品）
      spawnDrop(c.pos.x + 0.5, c.pos.y + 0.6, c.pos.z + 0.5,
        [IT_RABBIT_FOOT, IT_FEATHER, IT_COD, IT_STRING, IT_RABBIT_HIDE][(Math.random() * 5) | 0]);
    }
  }
  const fade = document.getElementById('sleepFade');
  if (fade) {
    fade.classList.add('on');
    setTimeout(() => {
      _setDayTime(0); // 一觉到天亮（0 = 日出）
      showToast(T('sleepOk'));
      fade.classList.remove('on');
    }, 1400);
  } else _setDayTime(0);
}
/** 测试钩子：直接调用入睡（autotest 用；正常路径经床右键进入）。 */
export function sleepForTest(x: number, y: number, z: number) { useBed(x, y, z); }
let mineTarget: BlockHit | null = null;
let bowCharge = -1; // -1 = 未在拉弓；0-1 = 蓄力进度
/** 弩的装填秒数（D89）：-1 = 未在装填；>= 0 = 本次装填已累计时长（官方 1.25s，快速装填缩短）。 */
let crossbowCharge = -1;
/** 已装填状态（D103 → D171，官方 Crossbow：「remains loaded until it is fired」）：
 *  D171 起跟随**物品实例**——弹药类型存于 ItemStack.loadedAmmo（1 箭 / 2-4 烟花层级 /
 *  5-20 药水箭），弹药在**装填时**消耗（官方）。换槽/换手自动跟随（官方语义），
 *  存档形状 [slot, ammo] 不变（serializeCrossbow 扫描快捷栏）。 */
/** 装填完成的那一次按住尚未松开：必须先松手，下一次按下才发射（官方扣发时机）。 */
let crossbowLatch = false;
export function crossbowChargeForTest() { return crossbowCharge; }
/** 测试钩子：扫描快捷栏返回已装填弩的 {slot, ammo}（与旧形状一致）。 */
export function crossbowLoadedForTest() {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s && ITEMS[s.type]?.kind === 'crossbow' && s.loadedAmmo !== undefined) return { slot: i, ammo: s.loadedAmmo };
  }
  return null;
}

/** 装填弩：箭优先，其次烟花火箭；生存模式消耗 1 个，创造模式不消耗。返回是否成功。 */
function loadCrossbow(slot: number): boolean {
  const target = slots[slot];
  if (!target || ITEMS[target.type]?.kind !== 'crossbow') return false;
  if (creative) { target.loadedAmmo = 1; return true; }
  const ammo = slots.findIndex(s => s && (s.type === IT_ARROW || s.type === IT_FIREWORK_ROCKET || s.type === IT_FIREWORK_2 || s.type === IT_FIREWORK_3 || TIPPED_IDS.has(s.type)) && s.count > 0);
  if (ammo < 0) return false;
  const stack = slots[ammo];
  if (!stack) return false;
  // 弹药类型：1 = 箭，2/3/4 = 烟花（飞行 1/2/3 级），5-20 = 药水箭（TIPPED_OF_SPLASH 序；旧档 1|2 兼容；D148）
  const kind: number = stack.type === IT_ARROW ? 1 : stack.type === IT_FIREWORK_ROCKET ? 2 : stack.type === IT_FIREWORK_2 ? 3 : stack.type === IT_FIREWORK_3 ? 4 : 5 + TIPPED_OF_SPLASH.findIndex(x => x[1] === stack.type);
  if (--stack.count === 0) slots[ammo] = null;
  updateHotbar(); markSaveDirty();
  target.loadedAmmo = kind; // D171：装填状态写在弩物品实例上（换槽跟随）
  return true;
}

/* —— 已装填状态随存档（save.ts 经全局钩子调用，避免 save→interaction 的循环依赖）—— */
function serializeCrossbow(): [number, number] | undefined {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s && ITEMS[s.type]?.kind === 'crossbow' && s.loadedAmmo !== undefined) return [i, s.loadedAmmo];
  }
  return undefined;
}
function restoreCrossbow(v: unknown): void {
  crossbowLatch = false;
  crossbowCharge = -1;
  for (const s of slots) if (s && s.loadedAmmo !== undefined) s.loadedAmmo = undefined; // 重复恢复先清
  if (!Array.isArray(v) || v.length !== 2) return;
  const [slot, ammo] = v as [unknown, unknown];
  if (!Number.isInteger(slot) || (slot as number) < 0 || (slot as number) > 8) return;
  // D148 编码 1..20（2-4 烟花层级、5-20 药水弩）——修复旧恢复器只认 1|2 导致药水弩读档丢装填态
  if (!Number.isInteger(ammo) || (ammo as number) < 1 || (ammo as number) > 20) return;
  const st = slots[slot as number];
  if (!st || ITEMS[st.type]?.kind !== 'crossbow') return;
  st.loadedAmmo = ammo as number;
}
(globalThis as Record<string, unknown>).__crossbowSerializer = serializeCrossbow;
(globalThis as Record<string, unknown>).__crossbowRestorer = restoreCrossbow;
let eatAcc = 0, eatType = -1, eatSndT = 0; // 进食进度（秒）/ 当前进食的物品 ID / 下次咀嚼声计时
export function fireHeldBow() {
  if (bowCharge < 0) return;
  const charge = bowCharge;
  bowCharge = -1;
  const it = heldItem();
  if (!it || it.kind !== 'bow' || charge < 0.1) return;
  let tippedPayload: number | undefined;
  if (!creative) {
    // 弹药优先普通箭，其次任意药水箭（D106：弓可射药水箭，命中按其效果结算）
    let ammo = slots.findIndex(s => s?.type === IT_ARROW && s.count > 0);
    if (ammo < 0) ammo = slots.findIndex(s => s && s.count > 0 && TIPPED_IDS.has(s.type));
    if (ammo < 0) return;
    const ammoStack = slots[ammo];
    if (!ammoStack) return;
    tippedPayload = ammoStack.type !== IT_ARROW ? ammoStack.type : undefined;
    if (--ammoStack.count === 0) slots[ammo] = null;
    updateHotbar(); markSaveDirty();
  }
  const d = camDir();
  const sp = 18 + 36 * charge;
  // 力量：伤害倍率 1+25%×(等级+1)；冲击：击退加强；火矢：命中点燃 5s
  const held = slots[selIdx];
  const pw = enchLevelOf(held, ENCH_POWER), pn = enchLevelOf(held, ENCH_PUNCH), fl = enchLevelOf(held, ENCH_FLAME);
  spawnArrow(
    player.pos.x + d.x * 0.7, player.pos.y + EYE - 0.05, player.pos.z + d.z * 0.7,
    d.x * sp + player.vel.x * 0.4, d.y * sp + 2.0, d.z * sp + player.vel.z * 0.4,
    (2 + 4.5 * charge) * powerMultiplier(pw, charge),
    false,
    { kb: 6 + 3 * punchBonus(pn), fire: fl > 0 ? FLAME_SECONDS : 0, payload: tippedPayload }
  );
  playTone(420 + 380 * charge, 0.14, 'square', 0.09, 150);
  bumpStat('arrowsShot'); // 统计（D73）：射出箭矢
  damageTool(); // 弓耐久损耗
}

/** 弩扣发（D89/D103，官方 Crossbow）：
 *  - 只有**已装填**状态才能发射；装填在按住阶段完成，弹药于装填时消耗（官方）；
 *  - 伤害 7–11 HP（官方 JE），初速 60 格/秒（官方 3.0 格/tick）；
 *  - 多重射击：一次 3 支（水平各偏 10°），扣 3 点耐久，同一生物只结算一次伤害；
 *  - 穿透：箭可多伤害「等级 + 1」个实体，且同一支箭不会二次命中同一生物。
 *  边界：Piercing 不穿盾（单人无对手盾）；烟花弹伤害固定 5 点（官方随火药数）。 */
export function fireHeldCrossbow() {
  const held0 = slots[selIdx];
  if (!held0 || ITEMS[held0.type]?.kind !== 'crossbow' || held0.loadedAmmo === undefined) return;
  const fk = held0.loadedAmmo; // 弹药类型 1-4（D126：2/3/4 = 烟花层级）
  const rocketAmmo = fk >= 2;
  held0.loadedAmmo = undefined; // 官方 fired → no longer loaded（状态随物品实例清除）
  crossbowLatch = false;
  crossbowCharge = -1;
  const held = slots[selIdx];
  const d = camDir();
  const ms = enchLevelOf(held, ENCH_MULTISHOT) > 0;
  const pierceLv = enchLevelOf(held, ENCH_PIERCING);
  const n = ms ? MULTISHOT_ARROWS : 1;
  const hits = new Set<unknown>(); // 本次射击共享：同一生物只结算一次伤害（官方 Java 伤害免疫）
  const sp = 60;
  for (let i = 0; i < n; i++) {
    // 多重射击：以中心为基准水平各偏 10°（官方 "10° apart horizontally"）
    const ang = (i - (n - 1) / 2) * MULTISHOT_SPREAD_DEG * Math.PI / 180;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const dx = d.x * ca + d.z * sa;
    const dz = -d.x * sa + d.z * ca;
    if (rocketAmmo) {
      // D94 烟花弹：沿准星水平飞行后爆裂（AoE 5/7/9 按火药层级 + 击退；D126 官方伤害随火药数近似）
      const fRocket = fk === 2 ? IT_FIREWORK_ROCKET : fk === 3 ? IT_FIREWORK_2 : IT_FIREWORK_3;
      spawnProj('firework',
        player.pos.x + dx * 0.7, player.pos.y + EYE - 0.05, player.pos.z + dz * 0.7,
        dx * 26 + player.vel.x * 0.4, d.y * 26 + 1.5, dz * 26 + player.vel.z * 0.4,
        false, fRocket, fk === 2 ? 5 : fk === 3 ? 7 : 9);
      continue;
    }
    const tippedPayload = fk >= 5 ? TIPPED_OF_SPLASH[fk - 5]?.[1] : undefined; // D148 弩射药水箭
    spawnArrow(
      player.pos.x + dx * 0.7, player.pos.y + EYE - 0.05, player.pos.z + dz * 0.7,
      dx * sp + player.vel.x * 0.4, d.y * sp + 2.0, dz * sp + player.vel.z * 0.4,
      crossbowArrowDamage(), false,
      { kb: 6, pierce: pierceLv > 0 ? pierceLv : undefined, hits, payload: tippedPayload }
    );
  }
  playTone(300, 0.16, 'square', 0.1, 120); // 弩机扣发（低沉短促，区别于弓的渐强音）
  bumpStat('arrowsShot');
  damageTool(n); // 官方：多重射击每支箭各消耗 1 点耐久
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setPlaceTimer(v: number) { placeTimer = v; }