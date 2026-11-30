import { GLOWSTONE, IT_ARROW, IT_GLASS_BOTTLE, IT_HONEY_BOTTLE, IRON_BLOCK, IT_LEAD, IT_MILK_BUCKET, SOLID, LAVA, ITEM_FRAME, PUMPKIN, SNOW_LAYER, NOTE_BLOCK, JUKEBOX, IT_DISC, IT_DISC_CAT, TNT, DOOR_WOOD, DOOR_WOOD_OPEN, BREWING_STAND, IT_WATER_BOTTLE, IT_SADDLE, TIPPED_IDS, TIPPED_OF_SPLASH, IT_FEATHER, IT_STRING, IT_FIREWORK_2, IT_FIREWORK_3, IT_RABBIT_FOOT, IT_RABBIT_HIDE, isBeehive, isBanner, isStairBlock } from './blocks';
import { igniteTnt } from './tnt';
import { bumpStat, bumpPlacedStat } from './stats';
import { IT_GAPPLE, IT_COOKIE } from './blocks'; // 第18波：僵尸村民治愈 / 鹦鹉曲奇致死（官方 Cookie）
import { achvBeaconator, achvDrinkPotion, achvEnchApple, achvExplorerMap, achvFisherman, achvHoney, achvMilkDrunk, achvOverkill, achvTnt } from './achievements';
import { sweepingDamageRatio, riptideLaunch } from './wonder_r36_ench3';
import { ENCH_SWEEPING, ENCH_RIPTIDE, isMeleeCrit, MELEE_CRIT_MULTIPLIER, spearChargeMultiplier } from './enchants';
import { wonderCompassTarget } from './wonder_r28_compass';
import { altarCenter, altarBeaconPos } from './wonder_r32_altar';
import { BEACON_BLOCK, CONDUIT } from './blocks';
import { beaconBuffAt } from './wonder_r35_beacon';
import { openBeaconUI } from './beacon_ui';
import { tryUseLlama } from './llama_inventory';
import { tryOpenVault } from './trial_chamber';
import { IT_TRIAL_KEY, isVaultBlock } from './blocks';
// R85（第7波）农业作物与食物合成链
import {
  IT_CAKE, CAKE_BLOCK_BASE, CAKE_SLICES, isCakeBlock, cakeBitesOf, cakeBlockOf,
  isComposter, composterLevelOf, composterOfLevel, isMushroomPlant, isBamboo, isBambooShoot,
  isGlowVine, isCocoa, cocoaId, isCocoaLog, isScaffolding, SCAFFOLDING, KELP, isKelp,
  IT_KELP, IT_COCOA_BEANS, IT_GLOW_BERRIES, IT_BAMBOO, IT_BAMBOO_SHOOT, IT_BONE_MEAL,
  IT_HONEYCOMB,
  GLOW_VINE_BERRIES, BAMBOO, BAMBOO_SHOOT,
  MUSHROOM_RED, MUSHROOM_BROWN, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, STATION_COMPOSTER,
} from './blocks';
import { compostUse, composterExtract, compostChanceOf, CAKE_SLICE_FOOD_VALUE, CAKE_SLICE_SAT_VALUE } from './agri_rules';
// 第13波 红石基础件：活板门/栅栏门手开、钟鸣响、红石火把墙面放置
import {
  isTrapdoor, trapdoorHandOpenable, trapdoorHandToggle, trapdoorClosedId, isFenceGate, fenceGateToggle,
  isBell, isLightningRod, rsTorchWallId, attachFaceForDir,
} from './blocks';
/** 第15波：梯子 / 告示牌 / 悬挂牌 / 上半台阶 / 木桶 / 切石机 / 制箭台 / 芽簇 / 石锥 */
import {
  isLadder, ladderId, isSignWall, signWallId, isSignStand, isHangingSignCeil, isHangingSignWall,
  hangingSignWallId, isAnySign, signItemOf, SIGN_STAND, HANGING_SIGN_CEIL,
  isSlabLike, isTopSlab, topSlabIdOf, bottomSlabOfTop,
  isBarrel, BARREL, isBlastFurnace, BLAST_FURNACE, isStonecutter, isFletchingTable,
  isPointedDripstone, dripstoneOrientOf, dripstoneThicknessOf, dripstonePointId, DRIPSTONE_ITEM,
  isAmethystBud, amethystBudId, amethystBudStageOf,
} from './blocks';
import { registerSign, openSignEditor, updateSignLabel, signFacingAt } from './signs';
import { openStonecutter, closeStonecutter } from './stonecutter';

// R35 信标登记表（放置/破坏增删；beaconBuffAt 消费——避免 ±33 全网格扫描）
export const beaconPlaced: Array<{ x: number; y: number; z: number }> = [];
// 第6波 潮涌核心登记表（同信标模式：放置时登记、破坏时移除；conduitBuffAt 消费。
// 过期条目由 conduit_rules 的 scan 自检跳过——与信标注册语义一致）
export const conduitPlaced: Array<{ x: number; y: number; z: number }> = [];
// 潮涌核心登记表不随区块卸载删除：数据释放后重载即恢复生效（conduit_rules 的 scan 与
// main.ts 的 loaded 过滤保证未加载/已拆核心不产生效果）；破坏时由 breakBlock 注销。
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
/* 第18波：分类统计走 globalThis 钩子（stats.ts 注册；契约桩只提供 bumpStat 时自动退化为总计） */
const statMined = (type: number, n = 1): void => { bumpStat('mined', n); ((globalThis as Record<string, unknown>).__mcStatsMined as ((t: number, n?: number) => void) | undefined)?.(type, n); };
const statPlaced = (type: number, n = 1): void => { bumpStat('placed', n); ((globalThis as Record<string, unknown>).__mcStatsPlaced as ((t: number, n?: number) => void) | undefined)?.(type, n); };
import { applyArmorStandPose, applyRideTame, damageMob, equipHorseArmor, equipLlamaCarpet, getRiding, harvestHiveHoney, hiveHoneyLevel, mountMob, spawnMobAt, mobs } from './entities';
import { clearEffects, effectAmp, effectRemaining, effectiveHasteAmp, hasteMiningMultiplier, miningFatigueMultiplier, luckFishingBonus, removeEffect, weaknessMeleePenalty } from './effects';
import { playNoteBlock, toggleJukebox, ringBell } from './notes';
import { blockLoot, canHarvest, miningSeconds } from './mining';
/* 我的世界 — 网页版
 * 挖掘 / 放置 / 攻击交互
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, H, PH, PW, REACH, T, _setAttackCd, _setDayTime, _setFallDist, _setLastCreativeBreak, _setRestT, _setShieldBlocking, _setShieldBlockT, _setShieldDisabledT, attackCd, creative, dayTime, lastCreativeBreak, shieldBlockT, shieldDisabledT, playerSprinting, fallDist, dayCount, NETHER_WORLD, END_WORLD } from './config';
import { AIR, ANVIL, BED, BLOCKS, CANDLE, CHEST, IT_FIREWORK_ROCKET, CRAFTING_TABLE, EAT_SECONDS, ENCHANTING_TABLE, FARMLAND, FURNACE, furnaceFacing, isFurnace, GRAVEL, GRINDSTONE, ITEMS, IT_BONE, IT_BUCKET, IT_BUCKET_W, IT_COD, IT_CARROT, IT_IRON_INGOT, IT_POTATO, IT_SEEDS, SAND, TORCH, TORCH_NX, TORCH_NZ, TORCH_PX, TORCH_PZ, WATER, WOOL_WHITE, applyFood, rollFoodEffects, canTill, canPath, DIRT_PATH, isFarmland, isBlockItem, isItem, isPlant, isTorch, durabilityFor, isCrop, cropStageOf, cropKindOf, cropOfStage, cropMaxStageOf, CROP_CARROT, CROP_POTATO, CROP_MAX_STAGE, isChest, chestFacingId, isBed, bedIsHead, bedFacingOf, bedOf, BED_DIR, bedFacingFromDir, nameOf, DIRT,
  isSpawnerBlock, spawnerIdOfMob, // 第10波：刷怪蛋配置刷怪笼类型
  isSweetBerryBush, SWEET_BERRY_BUSH, IT_SWEET_BERRIES, // R67 农业 III：甜浆果丛种植/采集
  RS_TORCH, RS_LAMP, LEVER, BUTTON_WOOD, BUTTON_WOOD_ON, BUTTON_STONE, BUTTON_STONE_ON, RS_WIRE,
  isRedstoneDetail, isRedstoneTorch, isLever, isButton, isRedstoneLamp,
  isRepeater, repeaterId, repeaterFacing, repeaterCycleDelay, repeaterDelay, REDSTONE_BLOCK,
  isComparator, comparatorId, comparatorFacing, comparatorToggleMode, comparatorSubtract,
  isTripwire, isTripwireHook, tripwireHookId, tripwireId,
  DISPENSER, DROPPER, HOPPER, isDispenser, isDropper, isHopper, OBSERVER, isObserver, isRailFamily, IT_MINECART,
  isPiston, pistonId, pistonFacingOf, isStickyPiston, isDaylightSensor, sensorInverted,
  isTrappedChest, trappedChestFacingId, IT_BOWL, // R79 快赢补丁：陷阱箱放置朝向 + 汤类返碗
  IT_NAME_TAG, spawnEggMob, // R80 生物点亮与繁殖接线：命名牌 + 刷怪蛋（spawnEggMob 表查生物类型）
  isConcretePowder, concreteOfPowder, // R82 混凝土粉末（放置下落 + 邻水固化）
  isCoralAny, isCoralDead, coralDeadOf, // R82 珊瑚（放置 6 邻无水 → 失活）
  SPONGE, WET_SPONGE, isSponge, SPONGE_ABSORB_RADIUS, SPONGE_ABSORB_MAX, // R82 海绵（放置吸水）
  CARVED_PUMPKIN, isCarvedPumpkin, strippedOf, // R82 雕刻南瓜（剪刀，目标方块 PUMPKIN 已在上方导入）/ 去皮原木（斧）
  isExtBed, extBedColorOf, extBedOf, // R82 染色床（放置/破坏/选取按色）
  isWoolBlock, // R86 羊驼地毯（16 色羊毛块近似）
  isSuspiciousBlock, suspiciousRevealedAs, // 第16波：考古可疑方块（刷子目标/刷净承载块）
  IT_AXOLOTL_BUCKET, IT_GOAT_HORN, IT_TORCHFLOWER_SEEDS, IT_TORCHFLOWER, IT_PITCHER_POD, IT_PITCHER_PLANT,
  IT_ARMADILLO_SCUTE, IT_WOLF_ARMOR, TORCHFLOWER, PITCHER_PLANT, // 第9波：水陆生物产物 / 火把花·瓶子草
  } from './blocks';
/* —— R83 下界深化（灵魂火把/下界疣/重生锚/灵魂火）—— */
import {
  SOUL_SAND, SOUL_SOIL, SOUL_TORCH, SOUL_FIRE, isSoulTorch, soulTorchIdForFace,
  isRespawnAnchor, respawnAnchorOf, respawnAnchorCharge, RESPAWN_ANCHOR_BASE,
  isNetherWartPlant, netherWartStageOf, netherWartOfStage, NETHER_WART_MAX_STAGE,
  IT_NETHER_WART, IT_GLOWSTONE_DUST, IT_GOLD_INGOT,
} from './blocks';
/* —— 第14波：铜族 / 讲台 / 垂滴叶 / 合成器 —— */
import {
  isCopperFamily, copperScraped, isCopperDoor, copperDoorToggled, copperOxidationStageOf,
  copperDoorId, copperBulbId, isCopperBulb,
  isLectern, lecternId, lecternFacingOf, lecternHasBook, isCrafter, crafterId, crafterFacingOf,
  isBigDripleaf, isSmallDripleaf, bigDripleafId, LECTERN_DIRS,
} from './blocks';
import { lecternPutBook, lecternTakeBook, lecternNextPage, lecternRemoved } from './lectern';
import { registerCrafter, insertIntoCrafter, takeCrafterContents, dropCrafterContents, deleteCrafterRecord } from './crafter';
import { closeCrafterAt, openCrafter } from './crafter_ui';
import { IT_BOOK } from './blocks'; // 第14波：讲台放书/取书
import { getBlock, setBlock } from './world';
// （区块卸载注销钩子本文件不再使用：潮涌核心登记表按 loaded 过滤语义保留）
import { pressButton, toggleLever, notifyRedstone } from './redstone';
import { toggleDaylightSensor, registerStairFacing } from './redstone_ext';
import { notifyTripwire, tripwireBroken, tripwireHookSupportGone } from './tripwire';
import { registerDispenser, insertIntoDispenser, deleteDispenserRecord, dropDispenserContents } from './dispenser';
import { registerHopper, insertIntoHopper, deleteHopperRecord, dropHopperContents } from './hopper';
import { registerObserver, breakObserver } from './observer';
import { asProfession, openTrading, setTradeDiscount } from './trading';
import { getHomePos } from './commands';
import { currentHeroDiscount } from './raid';
import { addGossip, GOSSIP_WITNESS_RADIUS } from './gossip';
import { crack, crackMat, crackTexs, outline, raycast } from './targeting';
import { spawnArrow, spawnProj, burst, spawnDrop, spawnEatParticles, spawnParticles, throwProj, throwEnderEye, deflectFireballsNear } from './fx';
import { addExhaustion, player, keys, isSolid } from './player';
import { selIdx, slots, selectSlot, swing, swingT, updateHeld, updateHotbar, addItem, addItems } from './inventory';
import { frameItem, frameSupportGone, frameSupportOk, isFrame, popFrame, rotateFrame, setFrameItem } from './frames';
import { showToast } from './creative';
import { heldItem } from './menus';
import { applySheepDye, killMob, pickMob, repairGolem, shearDropType, shearMob, feedMob, villagerTradeSeed,
  applyTameCat, applyTameWolf, breakLeashKnot, leashMob, setOwnerTarget, tieLeash, togglePetSit, trySpawnGolem, hasUnfixedLeash, unleashMob,
  applyNameTag, shearMooshroom, equipWolfArmor, repairWolfArmor, removeWolfArmor, disposeMob, startPiglinBarter,
  tryPlaceEndRespawnCrystal, releaseStationAt, applyCureGoldenApple,
  parrotEatsCookie, toggleParrotPerch } from './entities'; // 第12波：末影水晶复活末影龙
import { END_CRYSTAL, END_PORTAL_FRAME, isEnderChest } from './blocks'; // 第12波：末地龙复活 / 末影箱
// 第17波：火焰点燃 / 营火交互
import { CAMPFIRE, isCampfire } from './blocks';
import { igniteAt } from './fire_registry';
import { campfireAddFood, campfireExtinguish, campfireLight, dropCampfireContents, registerCampfire } from './campfire';
import { campfireCookedOf } from './campfire_rules';
import { ATTACK_EXHAUSTION, MINE_EXHAUSTION } from './exhaustion_rules';
import { explodeAt } from './explosion';
import type { Mob } from './entities';
import { applyCollarColor, collarHexOf } from './mob_models';
import { isSmithingBlock, openSmithing } from './smithing';
import { armorSlotOf, equipArmor, aquaAffinityLevel } from './armor';
import { mouseL, mouseR, pickQueued, _consumePick, releaseGameInput, _setMouseL, _setMouseR } from './input';
import { chestContents, chestOpen, clearChestNoMerge, closeChest, dropChestContents, markChestNoMerge, openChest, openEnderChest } from './chest';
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
import { ENCH_BANE, ENCH_CHANNELING, ENCH_EFFICIENCY, ENCH_FIRE_ASPECT, ENCH_FLAME, ENCH_FORTUNE, ENCH_IMPALING, ENCH_INFINITY, ENCH_KNOCKBACK, ENCH_LOYALTY, ENCH_LUCK_OF_SEA, ENCH_LURE, ENCH_MULTISHOT, ENCH_PIERCING, ENCH_POWER, ENCH_PUNCH, ENCH_QUICK_CHARGE, ENCH_SILK_TOUCH, ENCH_SHARPNESS, ENCH_SMITE, ENCH_UNBREAKING, crossbowArrowDamage, crossbowChargeTime, enchLevelOf, enchListLevel, efficiencyMultiplier, fireAspectSeconds, FLAME_SECONDS, knockbackBonus, MULTISHOT_ARROWS, MULTISHOT_SPREAD_DEG, powerMultiplier, punchBonus, sharpnessBonus, unbreakingSave } from './enchants';
// 第16波：重锤重击 / 破甲 / 风爆 + 考古刷子
import { MACE_SMASH_MIN_FALL, maceSmashBonus, maceEnchantsOf, windBurstRadius, windBurstLaunch } from './mace_rules';
import { brushOnce } from './archaeology';
import { playNoise, playTone, sndBreak, sndCrit, sndDig, sndHurt, sndMobAt, sndPaintingPlace, sndPlace } from './audio';
import { fishingItem, fishingTier, fishingWaitSeconds, isFishingRain } from './fishing'; // 第17波：雨中钓鱼加成
import { getLightRaw } from './lighting';
import { bonemealAdvance, bonemealBerryBush, bonemealWave7Plant, dropCropAbove, growGiantMushroom, harvestGlowBerries, harvestSweetBerries } from './crops'; // R67/R85：农业骨粉/采集接线
import { attackStats, chargeProgress, chargeScale, isBreedFood, isOcelotTrustItem, isParrotTameItem, isRideTameType, ocelotTrustRoll, parrotTameRoll, sheepColorOfDye, zombieReinforceRoll, zombieReinforceSpot } from './mobrules';
import { addEffect } from './effects';
import { breakPainting, paintingOccupies, pickPainting, tryPlacePainting } from './painting';
import { addXp, blockXp } from './experience';
import type { ItemStack } from './types';


/* R83：重生锚在重生时充能为 0 的爆炸入口（survival.ts 经 globalThis 钩子调用，
 * 避免 survival → explosion 的循环导入）。 */
(globalThis as Record<string, unknown>).__mcAnchorBoom = (x: number, y: number, z: number): void => {
  explodeAt(x, y, z, { power: 5, maxDamage: [10, 18, 27], dropChance: 0.15, falloff: 9 });
};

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
/** R82 混凝土粉末固化判定（官方 /w/Concrete：粉末 6 邻任一为水即固化；纯函数，契约可直测）。 */
export function powderAdjacentWater(x: number, y: number, z: number): boolean {
  return getBlock(x + 1, y, z) === WATER || getBlock(x - 1, y, z) === WATER
    || getBlock(x, y + 1, z) === WATER || getBlock(x, y - 1, z) === WATER
    || getBlock(x, y, z + 1) === WATER || getBlock(x, y, z - 1) === WATER;
}
/** R82 海绵吸水（官方 /w/Sponge：曼哈顿距离 ≤7 的水全部吸收，上限 65 格，自身变湿海绵）。
 *  事件驱动（放置时一次），无周期扫描；被吸掉的流动格由 fluid tickWater 自愈清表
 *  （tick 进队处理时 getBlock !== WATER → flow.delete）。 */
function absorbWaterForSponge(x: number, y: number, z: number): number {
  let absorbed = 0;
  const r = SPONGE_ABSORB_RADIUS;
  for (let dy = -r; dy <= r && absorbed < SPONGE_ABSORB_MAX; dy++)
    for (let dz = -r; dz <= r && absorbed < SPONGE_ABSORB_MAX; dz++)
      for (let dx = -r; dx <= r && absorbed < SPONGE_ABSORB_MAX; dx++) {
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > r) continue;
        if (dx === 0 && dy === 0 && dz === 0) continue;
        const wx = x + dx, wy = y + dy, wz = z + dz;
        if (getBlock(wx, wy, wz) === WATER) { setBlock(wx, wy, wz, AIR); absorbed++; }
      }
  return absorbed;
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
  addExhaustion(MINE_EXHAUSTION); // 第17波官方疲劳值：每挖掉一个方块 0.005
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
    if (isBed(getBlock(ox, hit.y, oz))) setBlock(ox, hit.y, oz, AIR);
    if (isBed(getBlock(ox, hit.y, oz))) setBlock(ox, hit.y, oz, AIR);
    // R82：染色床掉对应色（床脚可放置 ID）；u8 红床保持 BED
    if (!creative) { spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, isExtBed(hit.b) ? extBedOf(0, false, extBedColorOf(hit.b)) : BED); damageTool(); }
    spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
    sndBreak(BED);
    settleGravity(hit.x, hit.y, hit.z);
    return;
  }
  // R85：依附植物（海带/可可果/发光浆果）整串掉落需要时运等级——setBlock 内的
  // notifyCrops 与支撑级联同拍读取该钩子（globalThis 模式同 redstone.__mcAnalogLevel）。
  (globalThis as Record<string, unknown>).__mcBreakFortune = enchListLevel(slots[selIdx]?.ench, ENCH_FORTUNE);
  setBlock(hit.x, hit.y, hit.z, AIR);
  (globalThis as Record<string, unknown>).__mcBreakFortune = 0;
  // 第6波潮涌核心：破坏时注销登记（过期条目本就会被 conduit_rules.scan 跳过，这里保持表干净）
  if (hit.b === CONDUIT) { const ci = conduitPlaced.findIndex(b => b.x === hit.x && b.y === hit.y && b.z === hit.z); if (ci >= 0) conduitPlaced.splice(ci, 1); }
  // R35 信标：任何破坏路径都注销登记（此前只在床分支里移除，普通破坏会留下残桩）
  if (hit.b === BEACON_BLOCK) { const bi = beaconPlaced.findIndex(b => b.x === hit.x && b.y === hit.y && b.z === hit.z); if (bi >= 0) beaconPlaced.splice(bi, 1); }
  if (creative) { // 创造模式无掉落
    if (isChest(hit.b) || isBarrel(hit.b)) { // 箱子/木桶仍需清掉容器记录（避免孤儿数据；潜行不合并标记一并清）
      chestContents.delete(hit.x + ',' + hit.y + ',' + hit.z);
      clearChestNoMerge(hit.x, hit.y, hit.z);
      markSaveDirty();
      if (chestOpen) closeChest(true);
    }
    if (isEnderChest(hit.b) && chestOpen) closeChest(true); // 第12波：末影箱被破坏关界面（共享内容不散落）
    if (isStonecutter(hit.b)) closeStonecutter(true); // 第15波：切石机界面随方块破坏关闭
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
    if (isCrafter(hit.b)) { // 第14波：合成器只清记录（创造无掉落）；界面开在该块时一并关闭
      closeCrafterAt(hit.x, hit.y, hit.z);
      deleteCrafterRecord(hit.x, hit.y, hit.z);
    }
    if (isLectern(hit.b)) lecternRemoved(hit.x, hit.y, hit.z); // 第14波：讲台页号侧表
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
  if (isChest(hit.b) || isBarrel(hit.b)) {
    // 箱子/木桶 = 真实容器：内容物散落（世界生成宝箱首次访问按战利品表填充；木桶玩家放置为空）
    dropChestContents(hit.x, hit.y, hit.z);
    showToast(T('chestLoot'));
    if (chestOpen) closeChest(true); // 正在查看的箱子被破坏：关界面
  }
  if (isEnderChest(hit.b) && chestOpen) closeChest(true); // 第12波：末影箱被破坏关界面（共享内容不散落）
  if (isStonecutter(hit.b)) closeStonecutter(true); // 第15波：切石机界面随方块破坏关闭
  if (isFurnace(hit.b)) {
    // 熔炉 = 容器：内容物散落（方块本体走 B.drop 通用路径）
    dropFurnaceContents(hit.x, hit.y, hit.z);
    if (furnaceOpen) closeFurnace(true); // 正在查看的熔炉被破坏：关界面
  }
  if (isCampfire(hit.b)) dropCampfireContents(hit.x, hit.y, hit.z); // 第17波：营火槽内生食散落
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
  if (isCrafter(hit.b)) {
    // 第14波：合成器 9 格 + 输出缓冲散落（方块本体走 B.drop 通用路径）；界面开着先关
    closeCrafterAt(hit.x, hit.y, hit.z);
    for (const d of dropCrafterContents(hit.x, hit.y, hit.z)) {
      for (let i = 0; i < d.count; i++) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, d.type, 0, 0, 0.6);
    }
  }
  if (isLectern(hit.b)) lecternRemoved(hit.x, hit.y, hit.z); // 第14波：讲台页号侧表清理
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
  damageTool();  statMined(hit.b); // 统计（D41 + 第18波分类）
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
  // 第17波：打火石点燃实体方块顶面（官方 Flint and Steel → Fire；火焰由 fire_registry 限时熄灭）
  if (hit && ITEMS[s.type]?.kind === 'flintSteel') {
    const px = hit.x + hit.fx, py = hit.y + hit.fy, pz = hit.z + hit.fz;
    if (hit.fy === 1 && py >= 1 && py < H && getBlock(px, py, pz) === AIR && igniteAt(px, py, pz)) {
      damageTool();
      playNoise(0.1, 'highpass', 1800, 0.08);
      swing();
      placeTimer = 0.3;
    }
    return;
  }
  // 第6波潮涌核心：手持核心右键水体 → 直接放进该水格（官方 waterlogged；粒子/音效/消耗同常规放置）。
  // updateInteraction 对手持核心的射线已纳入流体并跳过玩家所在水格，故这里 hit.b === WATER 即「瞄准的水格」。
  if (hit && hit.b === WATER && s.type === CONDUIT) {
    const p = player.pos;
    if (hit.x < p.x + PW && hit.x + 1 > p.x - PW && hit.y < p.y + PH && hit.y + 1 > p.y
      && hit.z < p.z + PW && hit.z + 1 > p.z - PW) return; // 与玩家碰撞箱重叠：不放置
    setBlock(hit.x, hit.y, hit.z, CONDUIT);
    { const ci = conduitPlaced.findIndex(b => b.x === hit.x && b.y === hit.y && b.z === hit.z); if (ci < 0) conduitPlaced.push({ x: hit.x, y: hit.y, z: hit.z }); }
    statPlaced(CONDUIT);
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace();
    placeTimer = 0.2;
    return;
  }
  const px = hit ? hit.x + hit.fx : 0, py = hit ? hit.y + hit.fy : 0, pz = hit ? hit.z + hit.fz : 0;
  // —— R85 蛋糕：物品右键实心顶面放置分片蛋糕方块（官方 Cake 放置；食用走方块分片路径）——
  if (hit && s.type === IT_CAKE && hit.fy === 1 && isSolid(hit.b) && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    setBlock(px, py, pz, CAKE_BLOCK_BASE);
    statPlaced(CAKE_BLOCK_BASE);
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  // —— R85 海带：右键水体格放置（下方需实心或海带；水中柱状，随机刻向上生长）——
  if (hit && s.type === IT_KELP && hit.b === WATER) {
    const below = getBlock(hit.x, hit.y - 1, hit.z);
    if (isSolid(below) || below === KELP) {
      setBlock(hit.x, hit.y, hit.z, KELP);
      statPlaced(KELP);
      if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
      updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    }
    return;
  }
  // —— R85 可可豆：右键原木侧面种可可果（face 0=+z 1=+x 2=-z 3=-x）——
  if (hit && s.type === IT_COCOA_BEANS && hit.fy === 0 && isCocoaLog(hit.b) && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    const face = hit.fx === 1 ? 1 : hit.fx === -1 ? 3 : hit.fz === 1 ? 0 : 2;
    setBlock(px, py, pz, cocoaId(0, face));
    statPlaced(cocoaId(0, face));
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  // —— R85 发光浆果：右键实心方块底面 → 挂洞穴藤蔓（有果态）——
  if (hit && s.type === IT_GLOW_BERRIES && hit.fy === -1 && isSolid(hit.b) && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    setBlock(px, py, pz, GLOW_VINE_BERRIES);
    statPlaced(GLOW_VINE_BERRIES);
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  // —— R85 蘑菇/竹子/竹笋：物品右键实心顶面种植（蘑菇要求光照 < 13）——
  if (hit && (s.type === IT_MUSHROOM_RED || s.type === IT_MUSHROOM_BROWN) && hit.fy === 1 && isSolid(hit.b)
    && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    const lv = getLightRaw(px, py, pz);
    if (Math.max(lv >> 4, lv & 15) < 13) {
      setBlock(px, py, pz, s.type === IT_MUSHROOM_RED ? MUSHROOM_RED : MUSHROOM_BROWN);
      statPlaced(s.type === IT_MUSHROOM_RED ? MUSHROOM_RED : MUSHROOM_BROWN);
      if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
      updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    }
    return;
  }
  // R83 下界疣：右键灵魂沙顶面种下（官方 Nether Wart 只种在 soul sand）
  if (hit && s.type === IT_NETHER_WART && hit.fy === 1 && hit.b === SOUL_SAND
    && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    setBlock(px, py, pz, netherWartOfStage(0));
    statPlaced(netherWartOfStage(0));
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  if (hit && (s.type === IT_BAMBOO || s.type === IT_BAMBOO_SHOOT) && hit.fy === 1 && isSolid(hit.b)
    && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    setBlock(px, py, pz, s.type === IT_BAMBOO ? BAMBOO : BAMBOO_SHOOT);
    statPlaced(s.type === IT_BAMBOO ? BAMBOO : BAMBOO_SHOOT);
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  /* —— 第9波：火把花/瓶子草种植（种子/荚果/成株均可直接成株；官方 4 阶段在本项目按
   * 「嗅探兽→种子→成株」链简化，边界见 docs/minecraft-alignment.md）——
   *  支撑只要求实心顶面（耕地/泥土/草方块均实心）。 */
  if (hit && (s.type === IT_TORCHFLOWER_SEEDS || s.type === IT_TORCHFLOWER) && hit.fy === 1 && isSolid(hit.b)
    && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    setBlock(px, py, pz, TORCHFLOWER);
    statPlaced(TORCHFLOWER);
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  if (hit && (s.type === IT_PITCHER_POD || s.type === IT_PITCHER_PLANT) && hit.fy === 1 && isSolid(hit.b)
    && py >= 1 && py < H && getBlock(px, py, pz) === AIR) {
    setBlock(px, py, pz, PITCHER_PLANT);
    statPlaced(PITCHER_PLANT);
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    return;
  }
  // 第9波：美西螈桶 → 放置美西螈（官方桶装生物；返还空桶）
  if (hit && s.type === IT_AXOLOTL_BUCKET && py >= 1 && py < H) {
    const ax = spawnMobAt(Math.floor(px), Math.floor(pz), 'axolotl');
    ax.pos.set(px + 0.5, py + 0.05, pz + 0.5);
    ax.group.position.set(ax.pos.x, ax.pos.y, ax.pos.z);
    if (!creative) s.type = IT_BUCKET; else addItem(IT_BUCKET);
    bumpStat('placed'); // 生物桶：总计 +1（非方块分项）
    playNoise(0.12, 'lowpass', 600, 0.12);
    updateHotbar(); updateHeld(); swing(); placeTimer = 0.4;
    return;
  }
  // 第9波：山羊角（右键吹奏；官方无耐久、约 7s 冷却的项目口径 6s）
  if (ITEMS[s.type]?.kind === 'goatHorn') {
    playTone(220, 0.6, 'sawtooth', 0.12, 210);
    playTone(330, 0.5, 'sawtooth', 0.08, 320);
    placeTimer = 6;
  }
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
    // —— 铲子：右键泥土系顶部压实为土径（官方 /w/Dirt_Path：shovel on dirt/grass block/
    //    coarse dirt/podzol/mycelium/rooted dirt 顶面 → dirt path，消耗 1 耐久；破坏掉泥土）——
    if (it.kind === 'shovel' && hit?.fy === 1) {
      const below = getBlock(hit.x, hit.y, hit.z);
      if (canPath(below) && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
        setBlock(hit.x, hit.y, hit.z, DIRT_PATH);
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
    // —— R83 骨粉：下界疣推进 1 阶段（官方 /w/Nether_Wart：bone meal advances one stage）——
    if (it.kind === 'boneMeal' && hit && isNetherWartPlant(hit.b)) {
      const st = netherWartStageOf(hit.b);
      if (st < NETHER_WART_MAX_STAGE) setBlock(hit.x, hit.y, hit.z, netherWartOfStage(st + 1));
      consumeSlot(s);
      spawnParticles(hit.x, hit.y, hit.z, 0);
      playNoise(0.07, 'bandpass', 1400, 0.08);
      updateHotbar(); updateHeld();
    }
    // —— R85 骨粉：蘑菇 → 巨型蘑菇（空间检查通过才建结构）；竹/竹笋/洞穴藤蔓 → 生长/结果 ——
    if (it.kind === 'boneMeal' && hit && isMushroomPlant(hit.b)) {
      const grew = growGiantMushroom(hit.x, hit.y, hit.z);
      consumeSlot(s);
      if (grew) { spawnParticles(hit.x, hit.y, hit.z, 0); playNoise(0.08, 'lowpass', 900, 0.1); }
      updateHotbar(); updateHeld();
    }
    if (it.kind === 'boneMeal' && hit && (isBamboo(hit.b) || isGlowVine(hit.b) || isKelp(hit.b) || isCocoa(hit.b))) {
      const grew = bonemealWave7Plant(hit.x, hit.y, hit.z);
      consumeSlot(s);
      if (grew) { spawnParticles(hit.x, hit.y, hit.z, 0); playNoise(0.08, 'lowpass', 900, 0.1); }
      updateHotbar(); updateHeld();
    }
    // —— 第14波：骨粉让小型垂滴叶长成大型垂滴叶（官方 /w/Small_Dripleaf；直接成株，无 4 阶段）——
    if (it.kind === 'boneMeal' && hit && isSmallDripleaf(hit.b)) {
      setBlock(hit.x, hit.y, hit.z, bigDripleafId(0));
      consumeSlot(s);
      spawnParticles(hit.x, hit.y, hit.z, 0);
      playNoise(0.08, 'lowpass', 900, 0.1);
      updateHotbar(); updateHeld();
    }
    // —— 第16波：考古刷子（官方 /w/Brush）——对可疑沙/沙砾连续右键 3 次刷净；
    // 刷净后方块变为普通沙/沙砾并产出考古战利品；未刷净破坏无掉落（BLOCKS.drop=0）。
    if (it.kind === 'brush' && target && isSuspiciousBlock(target.b)) {
      const r = brushOnce(target.x, target.y, target.z);
      spawnParticles(target.x, target.y, target.z, 0);
      playNoise(0.06, 'bandpass', 1800, 0.08);
      damageTool();
      if (r.done) {
        setBlock(target.x, target.y, target.z, suspiciousRevealedAs(target.b));
        for (const l of r.loot) {
          for (let i = 0; i < l.count; i++) spawnDrop(target.x + 0.5, target.y + 0.4, target.z + 0.5, l.type, 0, 0, 0.6);
          showToast(T('archaeologyFound').replace('{0}', nameOf(l.type)).replace('{1}', String(l.count)));
        }
        playTone(720, 0.12, 'triangle', 0.08, 180);
      }
      placeTimer = 0.2;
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
    // —— 第12波 末影之眼投掷：右键（非传送门框架 / 非末地祭坛）→ 朝最近要塞飞行（官方 /w/Eye_of_Ender）。
    // 框架上的右键留给 input.ts 的 activateEndPortal；祭坛荧石留给下方的龙降临分支。
    if (it.kind === 'enderEye'
      && !(target && (target.b === END_PORTAL_FRAME || (target.b === GLOWSTONE && altarBeaconAt(target.x, target.y, target.z))))) {
      const sh = locateStructure('stronghold', Math.floor(player.pos.x), Math.floor(player.pos.z), 6);
      throwEnderEye(sh ? sh[0] : null, sh ? sh[1] : null);
      if (sh) showToast(`末影之眼指向要塞（${Math.round(Math.hypot(sh[0] - player.pos.x, sh[1] - player.pos.z))} 格）`);
      else showToast('末影之眼没有反应');
      consumeSlot(s);
      updateHotbar(); updateHeld(); swing();
      placeTimer = 0.25;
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
      if (rtLvl > 0 && (player.inWater || weather === 'rain' || weather === 'thunder')) {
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
    // —— 第16波：海洋 / 林地探险家地图（官方 Cartographer 探险家地图；本项目右键定位并加地图标记）——
    if (it.kind === 'oceanExplorerMap' || it.kind === 'woodlandExplorerMap') {
      const ocean = it.kind === 'oceanExplorerMap';
      const kinds: ReadonlyArray<'monument' | 'oceanRuin' | 'wreck' | 'mansion' | 'outpost' | 'trailRuins'> =
        ocean ? ['monument', 'oceanRuin', 'wreck'] : ['mansion', 'outpost', 'trailRuins'];
      let best: [number, number] | null = null;
      for (const k of kinds) {
        const s2 = locateStructure(k, Math.floor(player.pos.x), Math.floor(player.pos.z), 8);
        if (s2 && (!best || (s2[0] - player.pos.x) ** 2 + (s2[1] - player.pos.z) ** 2 < (best[0] - player.pos.x) ** 2 + (best[1] - player.pos.z) ** 2)) best = s2;
      }
      if (best) {
        addMapMarker(best[0], best[1], ocean ? '海洋探险' : '林地探险');
        achvExplorerMap();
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
        rodCast = { t: fishingWaitSeconds(lure, Math.random, isFishingRain(weather)) }; // 官方 5–30s；雨天 ×0.75；饵钓每级 −5s，下限 0.25s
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
  // 第15波：手持滴水石锥点击同类石锥尖端 → 沿其朝向延长一段（≤8 格；官方可连接）
  if (hit && s.type === DRIPSTONE_ITEM && isPointedDripstone(hit.b) && dripstoneThicknessOf(hit.b) === 0) {
    const orient = dripstoneOrientOf(hit.b);
    const ny = hit.y + (orient === 0 ? -1 : 1);
    if (ny >= 1 && ny < H && getBlock(hit.x, ny, hit.z) === AIR) {
      setBlock(hit.x, hit.y, hit.z, dripstonePointId(orient, 1));
      setBlock(hit.x, ny, hit.z, dripstonePointId(orient, 0));
      statPlaced(dripstonePointId(orient, 1));
      if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
      updateHotbar(); updateHeld(); swing(); sndPlace(); placeTimer = 0.2;
    }
    return;
  }
  if (!hit || py < 1 || py >= H) return;
  const cur = getBlock(px, py, pz);
  if (cur !== AIR && cur !== WATER && cur !== LAVA && !isPlant(cur)) return;
  const p = player.pos;
  if (isSolid(s.type) && px < p.x + PW && px + 1 > p.x - PW && py < p.y + PH && py + 1 > p.y && pz < p.z + PW && pz + 1 > p.z - PW) return;
  let tid = s.type;
  if ((isTorch(tid) || tid === CANDLE || isPlant(tid) || isSoulTorch(tid)) && !isSolid(hit.b)) return;
  if ((tid === CANDLE || isPlant(tid)) && hit.fy !== 1) return;
  // R85 脚手架：可放在实心顶面/既有脚手架旁（官方可水平延伸；本项目单格支撑语义）。
  if (isScaffolding(tid) && !((hit.fy === 1 && (isSolid(hit.b) || isScaffolding(hit.b))) || isScaffolding(hit.b))) return;
  // R83 下界疣方块物品（创造库阶段 0）：只能放在灵魂沙顶面（与种子种植同约束）
  if (isNetherWartPlant(tid) && !(hit.fy === 1 && hit.b === SOUL_SAND)) return;
  // R83 灵魂火：只能放在灵魂沙/灵魂土顶面（世界内打火石通道之外，创造库放置同约束）
  if (tid === SOUL_FIRE && !(hit.fy === 1 && (hit.b === SOUL_SAND || hit.b === SOUL_SOIL))) return;
  // 第17波：营火只能放在实心顶面（官方 Campfire 的三脚架语义，按整格近似）
  if (isCampfire(tid)) {
    if (hit.fy !== 1 || !isSolid(hit.b)) return;
    tid = CAMPFIRE;
  }
  // R85 蘑菇：光照 ≥13 不可放置（官方蘑菇需暗处）。
  if (isMushroomPlant(tid)) {
    const lv = getLightRaw(px, py, pz);
    if (Math.max(lv >> 4, lv & 15) >= 13) return;
  }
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
  // —— R82 珊瑚：活珊瑚放置时 6 邻无水 → 立即失活（官方 "dies within a few seconds" 的
  //   放置瞬时近似，无渐进衰减 tick——边界见 alignment R82；珊瑚礁世界生成落格均在水中）——
  if (isCoralAny(tid) && !isCoralDead(tid)) {
    let wet = false;
    for (const [cdx, cdy, cdz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
      if (getBlock(px + cdx, py + cdy, pz + cdz) === WATER) { wet = true; break; }
    }
    if (!wet) tid = coralDeadOf(tid);
  }
  // —— 红石元件（Day11）：线/拉杆/按钮只能放在方块顶面；第13波红石火把支持顶面/侧面 ——
  if (isRedstoneTorch(tid)) {
    if (hit.fy === 1 && isSolid(hit.b)) tid = RS_TORCH; // 站立式（放置一律点亮，供电后由网络反相熄灭）
    else if (hit.fy === 0 && isSolid(hit.b)) {
      // 侧面：面 = 火把格指向支撑方块的方向（attachFaceForDir 与 R57 附着编码同向）
      const face = attachFaceForDir(-hit.fx, 0, -hit.fz);
      if (face < 2) return;
      tid = rsTorchWallId(face, true);
    } else return;
  } else if (isRedstoneDetail(tid)) {
    if (hit.fy !== 1 || !isSolid(hit.b)) return;
  }
  // —— 第13波：活板门（顶面=下半关 / 底面=上半关；侧面放默认下半关）——
  if (isTrapdoor(tid)) tid = trapdoorClosedId(tid, hit.fy === -1);
  // —— 第13波：钟/避雷针只能立在实心方块顶面（官方 Bell/Lightning Rod 的 floor 形态）——
  if ((isBell(tid) || isLightningRod(tid)) && (hit.fy !== 1 || !isSolid(hit.b))) return;
  // —— 第14波：垂滴叶只能种在实心方块顶面（官方需草/泥土/黏土等；项目实心近似）；
  //   铜门/合成器/讲台/铜族方块无额外支撑约束 ——
  if ((isBigDripleaf(tid) || isSmallDripleaf(tid)) && (hit.fy !== 1 || !isSolid(hit.b))) return;
  // 讲台官方只能立在地面（floor 形态）；合成器可任意面放置
  if (isLectern(tid) && hit.fy !== 1) return;
  if (isTorch(tid)) {
    // 官方放置规则：只能放方块顶面或侧面，不能挂天花板
    if (hit.fy === -1) return;
    if (hit.fy === 1) tid = TORCH;
    else if (hit.fx === 1) tid = TORCH_PX;
    else if (hit.fx === -1) tid = TORCH_NX;
    else if (hit.fz === 1) tid = TORCH_PZ;
    else tid = TORCH_NZ;
  }
  // R83 灵魂火把：与普通火把同放置规则（站立/四墙面编码）
  if (isSoulTorch(tid)) {
    if (hit.fy === -1) return;
    tid = soulTorchIdForFace(hit.fy, hit.fx, hit.fz);
  }
  // —— 第15波放置约束 ——
  if (isLadder(tid)) {
    if (hit.fy !== 0 || !isSolid(hit.b)) return; // 只能贴实心墙
    const face = attachFaceForDir(-hit.fx, 0, -hit.fz);
    if (face < 2) return;
    tid = ladderId(face);
  }
  if (isSignStand(tid)) {
    if (hit.fy !== 1 || !isSolid(hit.b)) return; // 站立式：实心顶面
  }
  if (isSignWall(tid)) {
    if (hit.fy !== 0 || !isSolid(hit.b)) return;
    const face = attachFaceForDir(-hit.fx, 0, -hit.fz);
    if (face < 2) return;
    tid = signWallId(face);
  }
  if (isHangingSignCeil(tid)) {
    if (hit.fy !== -1 || !isSolid(hit.b)) return; // 天花板悬挂
  }
  if (isHangingSignWall(tid)) {
    if (hit.fy !== 0 || !isSolid(hit.b)) return;
    const face = attachFaceForDir(-hit.fx, 0, -hit.fz);
    if (face < 2) return;
    tid = hangingSignWallId(face);
  }
  // 紫水晶芽/簇物品（精准采集来源）：贴实心面放置，面 = 点击面法线
  if (isAmethystBud(tid)) {
    if (!isSolid(hit.b)) return;
    const face = hit.fx === 1 ? 0 : hit.fx === -1 ? 1 : hit.fy === 1 ? 2 : hit.fy === -1 ? 3 : hit.fz === 1 ? 4 : 5;
    tid = amethystBudId(face, amethystBudStageOf(tid));
  }
  // 滴水石锥物品：顶面放石笋尖端 / 底面放钟乳石尖端
  if (tid === DRIPSTONE_ITEM) {
    if (hit.fy === 1 && isSolid(hit.b)) tid = dripstonePointId(1, 0);
    else if (hit.fy === -1 && isSolid(hit.b)) tid = dripstonePointId(0, 0);
    else return;
  }
  statPlaced(tid); // 统计（D41 + 第18波分类）：到达放置段（后续特判失败会已消耗）
  if (tid === FURNACE) { const d = camDir(); tid = furnaceFacing(d.x, d.z); } // 熔炉正面朝玩家（官方：炉口面向放置者）
  if (tid === CHEST) { const d = camDir(); tid = chestFacingId(d.x, d.z); } // 箱子锁扣朝玩家（官方：正面朝向放置者）
  // R79 陷阱箱子：同箱子朝向语义（锁扣朝玩家），重编码为 ext 4 朝向（949-956 off 态）
  if (isTrappedChest(tid)) { const d = camDir(); tid = trappedChestFacingId(d.x, d.z); }
  if (tid === DISPENSER || tid === DROPPER) { const d = camDir(); registerDispenser(px, py, pz, tid, d.x, d.z); } // 发射器/投掷器朝向侧表（D444，正面朝玩家）
  // —— 第14波：讲台朝玩家（官方 Lectern 正面朝向放置者）；合成器输出面朝视线方向 ——
  if (isLectern(tid)) {
    const d = camDir();
    const f = Math.abs(d.x) >= Math.abs(d.z) ? (d.x > 0 ? 3 : 1) : (d.z > 0 ? 2 : 0); // 面向玩家 = 视线反向
    tid = lecternId(f, false);
  }
  if (isCrafter(tid)) {
    const d = camDir();
    const f = Math.abs(d.x) >= Math.abs(d.z) ? (d.x > 0 ? 1 : 3) : (d.z > 0 ? 0 : 2); // 输出朝视线方向
    tid = crafterId(f, false);
  }
  if (tid === HOPPER) { const d = camDir(); registerHopper(px, py, pz, hit.fy, d.x, d.z); } // 漏斗朝向侧表（D448：顶面=朝下，侧面=视线主轴）
  if (tid === OBSERVER) { const d = camDir(); registerObserver(px, py, pz, d.x, d.z); } // 观察者朝向侧表（D453：观察面朝玩家，输出面在后）
  // —— 活塞（D613）：头部朝玩家视线方向（官方：活塞面向放置时的视线）——
  if (isPiston(tid)) { const d = camDir(); tid = pistonId(pistonFacingOf(d.x, d.y, d.z), false, isStickyPiston(tid)); }
  // —— 双格床（C02）：床脚放在点击处，床头沿视线方向延伸一格（官方：枕头远离玩家）——
  // R82：染色床物品（ext 1168-1295）同分支按色放置（bedOf 第三参 = 色序号，u8 红床 = -1 缺省）
  if (tid === BED || isExtBed(tid)) {
    const bedColor = isExtBed(tid) ? extBedColorOf(tid) : -1;
    const d = camDir();
    const f = bedFacingFromDir(d.x, d.z);
    const [dx, dz] = BED_DIR[f];
    const hx = px + dx, hz = pz + dz;
    const headCur = getBlock(hx, py, hz);
    if (headCur !== AIR && !isPlant(headCur)) return; // 床头被占：整张床放不下（不消耗物品）
    setBlock(px, py, pz, bedOf(f, false, bedColor));
    setBlock(hx, py, hz, bedOf(f, true, bedColor));
    if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
    updateHotbar(); updateHeld(); swing(); sndPlace();
    return;
  }
  // 第15波 上半台阶：点击底面 → top 变体（官方 Slab 顶/底状态；物品仍是底台阶）。
  if (isSlabLike(tid) && hit.fy === -1) { const top = topSlabIdOf(tid); if (top >= 0) tid = top; }
  setBlock(px, py, pz, tid);
  if (isCampfire(tid)) registerCampfire(px, py, pz); // 第17波：营火登记（点燃态烹饪槽）
  // 第15波：告示牌文字记录/站立朝向；木桶空容器登记（与箱子同通道、永不合并大箱）
  if (isAnySign(tid)) {
    if (isSignStand(tid)) {
      const d = camDir();
      const f = Math.abs(d.x) >= Math.abs(d.z) ? (d.x > 0 ? 3 : 1) : (d.z > 0 ? 2 : 0); // 面向玩家 = 视线反向
      registerSign(px, py, pz, f);
    } else registerSign(px, py, pz, 0);
  }
  if (isBarrel(tid)) { chestContents.set(px + ',' + py + ',' + pz, new Array(27).fill(null)); markSaveDirty(); }
  // —— 楼梯（R59）：朝向 = 视线主轴 = 上升方向（官方 Stairs：高位背离放置者）——
  //   运行时朝向侧表（redstone_ext.registerStairFacing；setBlock 后登记，渲染对账在 0.25s 节拍之后）
  if (isStairBlock(tid)) { const d = camDir(); registerStairFacing(px, py, pz, d.x, d.z); }
  if (isCrafter(tid)) registerCrafter(px, py, pz, tid); // 第14波：合成器 9 格库存侧表
  if (tid === BEACON_BLOCK) { const bk = beaconPlaced.findIndex(b => b.x === px && b.y === py && b.z === pz); if (bk < 0) beaconPlaced.push({ x: px, y: py, z: pz }); achvBeaconator(); } // R35：信标登记+成就
  // 第6波潮涌核心登记（同信标模式；激活判定在 main 的 1s 节拍里由 conduit_rules 纯函数完成）
  if (tid === CONDUIT) { const ci = conduitPlaced.findIndex(b => b.x === px && b.y === py && b.z === pz); if (ci < 0) conduitPlaced.push({ x: px, y: py, z: pz }); }
  // 铁傀儡构造检测（官方 Iron Golem：铁块 4 块 T 型 + 顶部南瓜，放最后一块时生成；D70）
  if (tid === PUMPKIN || tid === IRON_BLOCK) trySpawnGolem(px, py, pz);
  // 玩家放置的箱子：登记空容器（与世界生成宝箱区分，防止被误填战利品）；
  // 按住 Shift 潜行放置 → 带不合并标记（官方 Chest：潜行放置的箱子不与相邻箱子合成大箱）
  if (isChest(tid)) {
    chestContents.set(px + ',' + py + ',' + pz, new Array(27).fill(null));
    if (keys.ShiftLeft || keys.ShiftRight) markChestNoMerge(px, py, pz);
    markSaveDirty();
  }
  // 沙子/沙砾/混凝土粉末放置在空中会下落（同既有放置重力通道；粉末固化判定在落点）
  let fallY = py;
  if (tid === SAND || tid === GRAVEL || isConcretePowder(tid)) {
    let fy = py;
    while (fy > 1 && getBlock(px, fy - 1, pz) === AIR) fy--;
    if (fy !== py) { setBlock(px, py, pz, AIR); setBlock(px, fy, pz, tid); fallY = fy; }
  }
  // R82 混凝土粉末遇水固化（官方 /w/Concrete：粉末 6 邻接水即固化；水扩散侧接线在 fluid.ts）。
  // 落点判定：下落终格（fallY）而非点击格——粉末落进水柱上方同样固化。
  {
    const cur = getBlock(px, fallY, pz);
    if (isConcretePowder(cur) && powderAdjacentWater(px, fallY, pz)) setBlock(px, fallY, pz, concreteOfPowder(cur));
  }
  // R82 海绵：放置即吸水（曼哈顿 ≤7、上限 65 格；吸到水 → 变湿海绵，官方 /w/Sponge 同语义）。
  // 事件驱动零周期扫描；被吸掉的流动格由 fluid tickWater 侧表自愈（getBlock !== WATER → flow.delete）。
  if (tid === SPONGE && absorbWaterForSponge(px, py, pz) > 0) setBlock(px, py, pz, WET_SPONGE);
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
  // 第15波：告示牌归一为可放置牌物品；上半台阶归一为底台阶；石锥归一为尖端物品
  if (isAnySign(b)) return signItemOf(b);
  if (isTopSlab(b)) return bottomSlabOfTop(b);
  if (isPointedDripstone(b)) return DRIPSTONE_ITEM;
  if (isBarrel(b) || isStonecutter(b) || isFletchingTable(b)) return b;
  if (isBlastFurnace(b)) return BLAST_FURNACE;
  if (isFurnace(b)) return FURNACE;
  if (isChest(b)) return CHEST;
  if (isExtBed(b)) return b; // R82 染色床：pick-block 保持原色（官方同语义；u8 床走下方归一）
  if (isBed(b)) return BED;
  if (isFarmland(b)) return DIRT;
  if (isCrop(b)) { const k = cropKindOf(b); return k === CROP_CARROT ? IT_CARROT : k === CROP_POTATO ? IT_POTATO : IT_SEEDS; }
  // R85：作物/食物方块的 pick-block 归一为可放置/可食用物品
  if (b === KELP) return IT_KELP;
  if (isCocoa(b)) return IT_COCOA_BEANS;
  if (isGlowVine(b)) return IT_GLOW_BERRIES;
  if (b === BAMBOO) return IT_BAMBOO;
  if (b === BAMBOO_SHOOT) return IT_BAMBOO_SHOOT;
  if (isCakeBlock(b)) return IT_CAKE;
  if (b === MUSHROOM_RED) return IT_MUSHROOM_RED;
  if (b === MUSHROOM_BROWN) return IT_MUSHROOM_BROWN;
  if (isComposter(b)) return STATION_COMPOSTER;
  if (isTorch(b)) return TORCH;
  // 红石元件：状态变体归一为可放置的基础物品（拉杆开/按钮按下/火把灭/灯亮 → 基础态）
  if (isRedstoneTorch(b)) return RS_TORCH;
  if (isLever(b)) return LEVER;
  if (b === BUTTON_WOOD || b === BUTTON_WOOD_ON) return BUTTON_WOOD;
  if (b === BUTTON_STONE || b === BUTTON_STONE_ON) return BUTTON_STONE;
  if (isRedstoneLamp(b)) return RS_LAMP;
  // 第14波：状态变体归一为可放置基础态（铜门开/铜灯亮/讲台有书/垂滴叶倾斜/合成器触发）
  if (isCopperDoor(b)) return copperDoorId(copperOxidationStageOf(b), false);
  if (isCopperBulb(b)) return copperBulbId(copperOxidationStageOf(b), false);
  if (isLectern(b)) return lecternId(lecternFacingOf(b), false);
  if (isBigDripleaf(b)) return bigDripleafId(0);
  if (isCrafter(b)) return crafterId(crafterFacingOf(b), false);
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

/* —— R80 命名牌命名输入条（右键生物 + 手持命名牌弹出；与 commands.cmdBar 同型自包含 overlay）—— */
let nameBar: HTMLInputElement | null = null;
let nameTarget: Mob | null = null;
function openNameInput(m: Mob): void {
  nameTarget = m;
  if (!nameBar) {
    nameBar = document.createElement('input');
    nameBar.id = 'nameBar';
    nameBar.setAttribute('placeholder', T('nameTagAsk'));
    nameBar.style.cssText = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:60;display:none;' +
      'width:min(440px,72vw);padding:8px 12px;font:14px monospace;color:#fff;background:rgba(0,0,0,.72);' +
      'border:1px solid #666;border-radius:4px;outline:none;';
    nameBar.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const mob = nameTarget;
        const raw = nameBar!.value;
        nameBar!.style.display = 'none';
        nameBar!.blur();
        if (!mob || mob.dying !== undefined) return;
        const nm = applyNameTag(mob, raw);
        if (nm) {
          const s = slots[selIdx];
          if (s && s.type === IT_NAME_TAG) consumeSlot(s); // 确认时消耗 1 命名牌（Esc 取消不消耗）
          showToast(T('mobNamed').replace('{0}', nm));
          updateHotbar(); updateHeld();
        }
      } else if (e.key === 'Escape') {
        nameBar!.style.display = 'none';
        nameBar!.blur();
      }
    });
    document.body.appendChild(nameBar);
  }
  nameBar.style.display = 'block';
  nameBar.value = m.name ?? '';
  setTimeout(() => nameBar?.focus(), 0);
}
/* —— R80 命名生物头衔标签：准星指向已命名生物时显示其名（轻量 DOM 覆盖层，无效果时隐藏）—— */
let mobNameEl: HTMLDivElement | null = null;
let mobNameShown = false; // 名牌当前是否显示（避免每帧写 inline style）
function updateMobNameplate(m: Mob | null): void {
  if (!mobNameEl) {
    mobNameEl = document.createElement('div');
    mobNameEl.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);z-index:40;pointer-events:none;display:none;' +
      'font:bold 14px sans-serif;color:#fff;text-shadow:1px 1px 0 #202020;opacity:.92;';
    document.body.appendChild(mobNameEl);
  }
  const nm = m?.name;
  // 每帧 DOM 写改为「值变化才写」：写 inline style 会让浏览器重算该子树样式。
  if (nm) {
    if (mobNameEl.textContent !== nm) mobNameEl.textContent = nm;
    if (mobNameShown !== true) { mobNameShown = true; mobNameEl.style.display = 'block'; }
  } else if (mobNameShown !== false) {
    mobNameShown = false; mobNameEl.style.display = 'none';
  }
}

export function updateInteraction(dt: number) {
  // Gameplay raycasts originate at the player's eye in every camera mode;
  // third-person camera placement is presentation only.
  const o = { x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z };
  const d = camDir();
  // 第6波潮涌核心 / R85 海带：手持水体放置物时射线纳入水体并跳过玩家所在水格——
  // 核心必须放进水中（官方 waterlogged），海带必须种在水源格（官方 /w/Kelp）；
  // 否则「流体不选中」会让这两个放置分支永远拿不到 hit.b === WATER。其余手持物维持原语义。
  const fluidPlace = slots[selIdx]?.type === CONDUIT || slots[selIdx]?.type === IT_KELP;
  target = raycast(o.x, o.y, o.z, d.x, d.y, d.z, REACH, fluidPlace, fluidPlace);
  // 画（Painting）：贴在墙前的平面实体，命中距离早于墙后方块时优先选中
  const paintHit = pickPainting(o.x, o.y, o.z, d.x, d.y, d.z, target ? blockHitT(o, d, target) : REACH);
  if (pickQueued) { _consumePick(); tryPickBlock(); } // 官方创造键位：中键选取方块（用本帧刚算好的 target）
  if (target) {
    outline.visible = true;
    outline.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  } else outline.visible = false;

  _setAttackCd(attackCd - dt);
  const it0 = heldItem();
  // 矛（第5波官方 /w/Spear）：jab 最大命中距离 4.5 格（其余武器 3.4）；命中后另查 2 格最小距离。
  const heldIsSpear = it0?.kind === 'spear';
  const mobT = pickMob(heldIsSpear ? 4.5 : 3.4);
  const mobDist = (): number => mobT
    ? Math.hypot(mobT.pos.x - player.pos.x, mobT.pos.y + 0.6 - (player.pos.y + EYE), mobT.pos.z - player.pos.z)
    : Infinity;
  updateMobNameplate(mobT && mobT.name ? mobT : null); // R80：准星指向已命名生物显示其名
  updateSignLabel(target); // 第15波：准星指向告示牌时显示牌上文字（无世界网格/纹理）
  const it = it0;
  const canMine = !(creative && (it?.kind === 'sword' || it?.kind === 'spear')); // 生存中任意手持物均能挖掘；矛任何模式都不能破坏方块（官方 /w/Spear）
  /* 第10波：恶魂火球近战反弹（官方 /w/Ghast："can be deflected by hitting it"）。
   * 视线前方 3.6 格内（含玩家眼睛前方 1.2 格偏移）的敌方火球改写为玩家阵营并沿瞄准方向飞出。 */
  let fireballDeflected = false;
  if (mouseL && attackCd <= 0) {
    const d = camDir();
    const n = deflectFireballsNear(
      player.pos.x + d.x * 1.2, player.pos.y + EYE + d.y * 1.2, player.pos.z + d.z * 1.2,
      d.x, d.y, d.z, 3.6);
    if (n > 0) { fireballDeflected = true; _setAttackCd(0.3); swing(); sndHurt(0.3); }
  }
  if (mouseL && mobT && attackCd <= 0 && !fireballDeflected) {
    // 官方 Attack cooldown：冷却由武器的 attack speed 决定，伤害按蓄力缩放
    // （0.2 + 0.8×charge²）；蓄力 = 距上次挥击的时间 / 冷却。
    const stats = attackStats(it);
    const charge = chargeProgress(stats.cooldown - attackCd, stats.cooldown);
    _setAttackCd(stats.cooldown);
    swing();
    // 第5波官方矛（/w/Spear）：jab 需要 100% 蓄力（JE 全冷却）且命中距离 ≥ 2 格（最小射程
    // "a 2-block minimum range"）——未满足时挥击落空（冷却照常重置）。
    const jabOk = !heldIsSpear || (charge >= 1 && mobDist() >= 2);
    if (jabOk) {
    // 第5波官方暴击（/w/Critical_hit）：下落中 + 离地 + 不在水中 + 未疾跑 + 无缓降 +
    // 蓄力 ≥ 84.8%（官方阈值）→ ×1.5（只乘基础攻击段；附魔加成在暴击之后加算）。
    // 矛不能暴击（官方 "cannot crit"）。第6波官方 Blindness：失明禁用暴击（/w/Blindness）。
    const crit = !heldIsSpear && charge >= 0.848 && effectRemaining('blindness') <= 0 && isMeleeCrit({
      fallDist, onGround: player.onGround, inWater: player.inWater,
      sprinting: playerSprinting, slowFalling: effectRemaining('slowFalling') > 0,
    });
    // 第16波 重锤（官方 /w/Mace）：下落 > 1.5 格触发重击，按距离分段附加伤害（致密加成）。
    const maceEnch = maceEnchantsOf(slots[selIdx]);
    const smash = it?.kind === 'mace' && fallDist > MACE_SMASH_MIN_FALL;
    const smashBonus = smash ? maceSmashBonus(fallDist, maceEnch.density) : 0;
    // 力量/虚弱走基础攻击段（官方 ATTACK_DAMAGE 属性）；锋利是附魔加成（暴击后加算）
    let base = Math.max(stats.damage, it?.kind === 'axe' ? 2.5 : 0, it?.kind === 'shovel' ? 1.5 : 0)
      + (effectRemaining('strength') > 0 ? 3 * (1 + effectAmp('strength')) : 0) // 力量药水（D34）：+3/级（官方 +3 HP）
      - (effectRemaining('weakness') > 0 ? weaknessMeleePenalty(effectAmp('weakness')) : 0); // 虚弱药水（D73）：官方 Weakness −4/级
    // R12-D（D351-353）官方目标伤害附魔：亡灵/节肢 +2.5×级（锋利互斥在注册表拦截）；穿刺对水生（三叉戟专属，其余武器上恒 0）
    let bonus = 0;
    if (UNDEAD_MOBS.has(mobT.type)) bonus += 2.5 * enchLevelOf(slots[selIdx], ENCH_SMITE);
    if (ARTHRO_MOBS.has(mobT.type)) bonus += 2.5 * enchLevelOf(slots[selIdx], ENCH_BANE);
    if (AQUATIC_MOBS.has(mobT.type)) bonus += 2.5 * enchLevelOf(slots[selIdx], ENCH_IMPALING);
    bonus += sharpnessBonus(enchLevelOf(slots[selIdx], ENCH_SHARPNESS)); // 锋利：+0.5×等级+0.5（附魔段，暴击不放大）
    bonus += smashBonus; // 重锤重击附加（致密已计入 maceSmashBonus）
    const dealt = creative ? 10 : Math.max(0.2, Math.round((base * (crit ? MELEE_CRIT_MULTIPLIER : 1) + bonus) * chargeScale(charge) * 10) / 10);
    // 第18波 声望：攻击村民 = minor_negative（官方 Gossip 25/次）；击杀时 16 格内目击村民 major_negative
    if (mobT.type === 'villager') addGossip(villagerTradeSeed(mobT), 'minor_negative', 1);
    damageMob(mobT, dealt, maceEnch.breach); // R86：马铠按官方护甲公式减免 // 第16波：破甲削弱马铠
    addExhaustion(ATTACK_EXHAUSTION); // 第17波官方疲劳值：攻击 0.1
    if (smash) {
      _setFallDist(0); // 重击落地：消耗全部坠落距离
      // 重击溅射：目标周围 2.5 格内其他生物承受 50% 重击附加伤害（不放大暴击）
      for (const o of mobs) {
        if (o === mobT || o.dying !== undefined) continue;
        const dd = Math.hypot(o.pos.x - mobT.pos.x, o.pos.z - mobT.pos.z);
        if (dd > 2.5) continue;
        damageMob(o, Math.max(0.5, smashBonus * 0.5), maceEnch.breach);
        if (o.health <= 0 && o.dying === undefined) killMob(o);
      }
      // 风爆：把半径内生物向上/向外击飞（官方 /w/Wind_Burst；本项目按等级取半径/初速）
      if (maceEnch.windBurst > 0) {
        const rad = windBurstRadius(maceEnch.windBurst), vy = windBurstLaunch(maceEnch.windBurst);
        for (const o of mobs) {
          if (o === mobT || o.dying !== undefined) continue;
          const dx = o.pos.x - mobT.pos.x, dz = o.pos.z - mobT.pos.z;
          const dl = Math.max(0.001, Math.hypot(dx, dz));
          if (dl > rad) continue;
          o.kbx = dx / dl * 12; o.kbz = dz / dl * 12; o.kbT = 0.6;
          o.vel.y = Math.max(o.vel.y, vy);
        }
        for (let i = 0; i < 10; i++) {
          burst(mobT.pos.x + (Math.random() - 0.5) * rad, mobT.pos.y + 0.8 + Math.random() * 1.5, mobT.pos.z + (Math.random() - 0.5) * rad, 0xe8f4ff);
        }
      }
      playNoise(0.18, 'lowpass', 420, 0.14, 0.8, 60);
    }
    if (crit) { // 官方暴击粒子（跳劈打击反馈）
      burst(mobT.pos.x, mobT.pos.y + 1.2, mobT.pos.z, 0xd8d8d8);
      sndCrit();
    }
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
    if (mobT.health <= 0 && mobT.dying === undefined) {
      if (mobT.type === 'villager') {
        for (const o of mobs) {
          if (o.type !== 'villager' || o === mobT || o.dying !== undefined) continue;
          if (Math.hypot(o.pos.x - mobT.pos.x, o.pos.z - mobT.pos.z) > GOSSIP_WITNESS_RADIUS) continue;
          addGossip(villagerTradeSeed(o), 'major_negative', 1);
        }
      }
      killMob(mobT);
    }
    // 横扫（官方 Sweep Attack）：满蓄力（charge ≥ 0.9）命中时对目标水平 1.1 格内的其他生物
    // 造成 1 点溅射 + 轻击退（官方 Java 基础横扫**只由剑触发**——第5波修正为剑限定；
    // 疾跑攻击无横扫的细节不区分）
    if (charge >= 0.9 && it?.kind === 'sword') {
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
    }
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
      // R79 水下速掘（官方 Aqua Affinity："Removes the mining speed reduction that occurs
      // when underwater"）——头盔带附魔时不施加 ×5 水下惩罚（submerged 传 false）。
      // 第5波急迫（Haste）：全局挖掘速度乘数（官方 BLOCK_BREAK_SPEED 属性，对一切方块生效）。
      // 第6波潮涌能量：等效 Haste I，与急迫不叠加（官方 "does not stack"——取较高等级）。
      const hasteAmp = effectiveHasteAmp(effectRemaining('haste') > 0 ? effectAmp('haste') : null, effectRemaining('conduitPower') > 0);
      // 第10波 Mining Fatigue（远古守卫者）：挖掘速度乘数（0.3/0.09/0.0027）——与急迫独立相乘
      const fatigueMul = effectRemaining('mining_fatigue') > 0 ? miningFatigueMultiplier(effectAmp('mining_fatigue')) : 1;
      const seconds = miningSeconds(target.b, it, !player.onGround,
        player.headInWater && aquaAffinityLevel() <= 0,
        efficiencyMultiplier(enchLevelOf(slots[selIdx], ENCH_EFFICIENCY)),
        hasteAmp >= 0 ? hasteMiningMultiplier(hasteAmp) : 1) / Math.max(0.0001, fatigueMul);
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
  // 第5波：被持斧近战命中后盾禁用 5s（官方 16w35a 起 100% 触发）——禁用期举盾无效。
  // 计时递减在 survival.difficultySurvivalTick（与无敌帧同一节拍，interaction 只读）。
  {
    const wantBlock = !!(mouseR && it && it.kind === 'shield' && !heldIsBow && shieldDisabledT <= 0);
    // 官方 Shield：举盾 0.25s 后才真正挡伤害（起手延迟内照常受伤）；放下即清零
    if (wantBlock) _setShieldBlockT(Math.min(1, shieldBlockT + dt));
    else _setShieldBlockT(0);
    _setShieldBlocking(wantBlock);
  }

  // —— 矛的冲锋攻击（第5波官方 /w/Spear Charge）：骑乘中长按右键，坐骑相对速度 ≥4.6 格/秒时
  // 对前方 2.6 格内的生物结算伤害 = 材质乘数 × 速度（木/石/金 0.7 / 铜 0.82 / 铁 0.95 /
  // 钻 1.075 / 合金 1.2）；受击间隔用生物 hurtT 0.35s 去重（官方阶段制的项目口径近似，
  // 「撞下骑手」不做——坐骑速度达不到官方脱鞭阈值，边界见 alignment）。
  {
    const ride = (globalThis as { __mcRiding?: () => { pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number } } | null }).__mcRiding?.() ?? null;
    if (heldIsSpear && ride && mouseR) {
      const sp = Math.hypot(ride.vel.x, ride.vel.z);
      if (sp >= 4.6) {
        const mult = spearChargeMultiplier(slots[selIdx]?.type ?? 0);
        const dmg = Math.round(mult * sp * 10) / 10;
        const vlen = Math.max(0.001, Math.hypot(ride.vel.x, ride.vel.z));
        const vdx = ride.vel.x / vlen, vdz = ride.vel.z / vlen;
        for (const m of mobs) {
          if (m.dying !== undefined || m.hurtT > 0) continue;
          const dx = m.pos.x - ride.pos.x, dz = m.pos.z - ride.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 6.76 || Math.abs(m.pos.y - ride.pos.y) > 2) continue; // 2.6 格半径
          if ((dx / Math.sqrt(d2 || 1)) * vdx + (dz / Math.sqrt(d2 || 1)) * vdz < 0.25) continue; // 只冲前向锥
          m.health -= dmg;
          m.hurtT = 0.35; m.flee = 3.5; m.moving = true;
          const dl3 = Math.max(0.001, Math.hypot(dx, dz));
          m.kbx = dx / dl3 * 12; m.kbz = dz / dl3 * 12; m.kbT = 0.6; // 冲锋强击退
          sndHurt(0.5); sndMobAt(m.type, m.pos.x, m.pos.y + 1, m.pos.z);
          setOwnerTarget(m);
          if (m.health <= 0 && m.dying === undefined) killMob(m);
          damageTool(); // 冲锋命中消耗 1 点矛耐久（官方攻击磨损）
        }
      }
    }
  }

  // —— 进食：按住右键累计 EAT_SECONDS（官方 Food：多数食物 1.61s ≈ 32 tick）——
  // 松手 / 换手持物 / 饥饿值已满（金苹果/奶桶/药水与创造模式例外）都会中断并清零进度。
  // 奶桶（D73）：官方 Milk 随时可饮（不补饥饿），走同一条进食链路但结算为清效果 + 返还空桶。
  const held = slots[selIdx];
  const foodIt = it && held && (it.food !== undefined || it.kind === 'milkBucket') && !heldIsBow && !chestOpen && !furnaceOpen
    // R85：堆肥桶/蛋糕方块的右键交互优先于手持食物进食（官方 use-on-block 优先）
    && !(target && (isComposter(target.b) || isCakeBlock(target.b)))
    // 第6波：官方药水不受饥饿门控（满饥饿仍可饮用）——含平凡/浓稠/抗火/幸运/1.21 四药。
    // 喷溅/滞留型无 food 字段（kind 'potionSplash' 也走不到这里），不会误入饮用通道。
    && (creative || it.alwaysEdible || it.kind === 'milkBucket' || it.kind.startsWith('potion') || player.hunger < 20) ? it : null;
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
      if (foodIt.kind === 'chorusFruit') {
        // R79 官方 Chorus Fruit 传送（/w/Chorus_Fruit，2026-11-21 实抓）："up to 16 attempts are
        // made to choose a random destination within ±8 on all three axes"——食用后随机传送，
        // 目的地需站立空间（脚部/头部两格非实心）；16 次全落空不传送（官方语义）。
        for (let tries = 0; tries < 16; tries++) {
          const tx = player.pos.x + (Math.random() * 16 - 8);
          const ty = player.pos.y + (Math.random() * 16 - 8);
          const tz = player.pos.z + (Math.random() * 16 - 8);
          const fx = Math.floor(tx), fy = Math.floor(ty), fz = Math.floor(tz);
          if (fy < 1 || fy + 1 >= H) continue;
          if (isSolid(getBlock(fx, fy, fz)) || isSolid(getBlock(fx, fy + 1, fz))) continue;
          player.pos.set(tx, ty, tz); player.vel.set(0, 0, 0); _setFallDist(0);
          burst(fx + 0.5, fy + 1.2, fz + 0.5, 0xc9a3b8); // 紫颂传送粒子（官方紫色 portal 粒子近似）
          break;
        }
      }
      if (foodIt.kind === 'stew') {
        // R79 官方汤类返碗（/w/Beetroot_Soup："After eating, the empty bowl remains, similarly
        // to mushroom stew"）——蘑菇煲/甜菜汤（kind 'stew'）饮用后返还空碗（官方容器语义）。
        addItem(IT_BOWL);
        updateHotbar();
      }
      // 官方：饮用后返还玻璃瓶——仅水瓶/药水；普通食物（含 R85 海带/干海带/发光浆果）无容器。
      // 汤类返碗（stew）、奶桶/蜂蜜瓶各自返还、紫颂果无容器，均不走本通道。
      if (foodIt.kind.startsWith('potion') || foodIt.kind === 'bottleW') { addItem(IT_GLASS_BOTTLE); updateHotbar(); }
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
        // 第6波官方 Luck：幸运药水每级 +1 幸运（影响战利品表；本项目唯一战利品表 = 钓鱼三档）
        const luck = enchLevelOf(it2 as unknown as ItemStack, ENCH_LUCK_OF_SEA)
          + (effectRemaining('luck') > 0 ? luckFishingBonus(effectAmp('luck')) : 0);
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
      const feeding = mobT && feedStack && isBreedFood(mobT.type, feedStack.type) && it?.kind !== 'shears'
        && !(mobT.type === 'ocelot' && !mobT.tame); // R86 未信任豹猫先走生鱼信任分支，不进入求爱
      // 打火石（D108）：对生物右键点燃（官方 Flint and Steel "can be used to ignite entities"，4s 火焰）
      if (mobT && it?.kind === 'flintSteel') {
        mobT.fireT = Math.max(mobT.fireT ?? 0, 4);
        mobT.flee = 3; mobT.moving = true;
        damageTool();
        playNoise(0.1, 'highpass', 1800, 0.08);
        placeTimer = 0.4;
      }
      // R83 猪灵以物易物（官方 /w/Bartering：给猪灵金锭，6 秒后丢回随机物品）
      if (mobT?.type === 'piglin' && held?.type === IT_GOLD_INGOT && mobT.dying === undefined) {
        if (startPiglinBarter(mobT)) {
          consumeSlot(held);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1.0, mobT.pos.z + 0.5, 21);
          showToast('猪灵收下了金锭');
          playNoise(0.07, 'lowpass', 700, 0.07);
          updateHotbar(); updateHeld();
          placeTimer = 0.5;
        }
      }
      // 铁锭修复铁傀儡（官方 Iron Golem：每个铁锭 +25 HP；满血不消耗）
      // R92 羊驼储物：手持箱子装箱 / 已装箱空手或潜行打开容器（地毯交给既有骑乘分支）
      if (mobT?.type === 'llama' && tryUseLlama(mobT, held, !!(keys.ShiftLeft || keys.ShiftRight))) {
        if (held && held.type === CHEST && !creative) { consumeSlot(held); updateHotbar(); updateHeld(); }
        placeTimer = 0.35;
      }
      else if (mobT?.type === 'irongolem' && feedStack?.type === IT_IRON_INGOT) {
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
        } else if (r === 'waiting') {
          // 第18波：村民每喂一份食物都消耗并累计营养（官方 Breeding 意愿点数）
          if (mobT.type === 'villager') { consumeSlot(feedStack); updateHotbar(); updateHeld(); }
          showToast(T('mobLoveWait')); placeTimer = 0.6;
        }
        else { showToast(T('mobNoBreed')); placeTimer = 0.6; }
        if (r === 'love' || r === 'baby') { playNoise(0.07, 'lowpass', 800, 0.06); updateHotbar(); updateHeld(); }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'mooshroom' && it?.kind === 'shears') {
        // R80 哞菇剪菇（官方 /w/Mooshroom：shears → 5 mushrooms + 变回牛；幼崽不可剪）。
        // 本项目无菌类物品——掉蘑菇不实现（R79 蘑菇煲同源边界），核心语义「剪后变牛」保留。
        if (shearMooshroom(mobT)) {
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1.1, mobT.pos.z + 0.5, 41);
          sndHurt(0.4);
          damageTool();
          placeTimer = 0.4;
        }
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'ocelot' && !mobT.tame && feedStack && isOcelotTrustItem(feedStack.type)) {
        // R86 官方 /w/Ocelot：生鳕鱼/生鲑鱼 1/3 建立信任（信任后才能繁殖；本项目以 tame 标记承载）
        const ok = ocelotTrustRoll();
        consumeSlot(feedStack);
        if (ok) {
          mobT.tame = true;
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23);
          showToast('豹猫信任了你！');
          markSaveDirty();
        }
        playNoise(0.07, 'lowpass', 800, 0.06);
        updateHotbar(); updateHeld(); placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'parrot' && !mobT.tame && feedStack && isParrotTameItem(feedStack.type)) {
        // R86 官方 /w/Parrot：任意种子 1/10 概率驯化（驯服后跟随玩家；不参与繁殖）
        const ok = parrotTameRoll();
        consumeSlot(feedStack);
        if (ok) {
          mobT.tame = true;
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23);
          showToast('驯服了鹦鹉！');
          markSaveDirty();
        }
        playNoise(0.07, 'lowpass', 800, 0.06);
        updateHotbar(); updateHeld(); placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'parrot' && mobT.tame && feedStack?.type === IT_COOKIE) {
        // 官方 /w/Parrot：曲奇对鹦鹉有毒 → 立即死亡（粒子/音效在 entities.parrotEatsCookie 内）
        if (parrotEatsCookie(mobT)) {
          if (!creative) consumeSlot(feedStack);
          updateHotbar(); updateHeld();
        }
        placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'parrot' && mobT.tame) {
        // 官方 /w/Parrot：驯服鹦鹉右键 → 停肩 / 再右键离肩（perched 为运行时状态，不落档）
        if (toggleParrotPerch(mobT)) playNoise(0.07, 'lowpass', 900, 0.05);
        placeTimer = 0.35;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && it?.kind === 'nameTag') {
        // R80 命名牌（官方 Name Tag）：右键生物弹命名输入条（Enter 确认消耗 1 命名牌 / Esc 取消）；
        // 命名后免 despawn（entities despawn 豁免）；项目无铁砧改名——右键直接命名（边界）。
        openNameInput(mobT);
        placeTimer = 0.6;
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
      /* —— 第9波：狼铠（官方：仅成年驯服狼；右键穿/换，鳞甲修复，剪刀卸下）—— */
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'wolf' && feedStack?.type === IT_WOLF_ARMOR) {
        const r = equipWolfArmor(mobT, feedStack.type);
        if (r.ok) {
          if (r.prev) addItem(r.prev); // 换下的旧狼铠返还快捷栏
          if (!creative) consumeSlot(feedStack);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23);
          showToast(mobT.baby ? '幼狼不能装备狼铠' : '已为狼装备狼铠');
          playNoise(0.08, 'bandpass', 900, 0.06);
          updateHotbar(); updateHeld(); placeTimer = 0.45;
        } else {
          showToast(mobT.baby ? '幼狼不能装备狼铠' : '只有已驯服的成年狼能装备狼铠');
          placeTimer = 0.5;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'wolf' && mobT.wolfArmor && feedStack?.type === IT_ARMADILLO_SCUTE) {
        if (repairWolfArmor(mobT)) {
          consumeSlot(feedStack);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23);
          showToast(`狼铠耐久 ${mobT.wolfArmorDur ?? 0}/64`);
          playNoise(0.08, 'bandpass', 700, 0.06);
          updateHotbar(); updateHeld();
        }
        placeTimer = 0.45;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'wolf' && mobT.wolfArmor && it?.kind === 'shears') {
        const armor = removeWolfArmor(mobT);
        if (armor) { addItem(armor); damageTool(); playNoise(0.09, 'bandpass', 1100, 0.06); updateHotbar(); updateHeld(); }
        placeTimer = 0.45;
      }
      // 第9波：美西螈桶（官方水桶捕获；捕获后不 despawn，返还空桶）
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'axolotl' && feedStack?.type === IT_BUCKET) {
        const ai = mobs.indexOf(mobT);
        if (ai >= 0) {
          disposeMob(mobT);
          mobs.splice(ai, 1);
          if (creative) addItem(IT_AXOLOTL_BUCKET); else feedStack.type = IT_AXOLOTL_BUCKET;
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.4, mobT.pos.z + 0.5, 23);
          playNoise(0.12, 'lowpass', 600, 0.12);
          updateHotbar(); updateHeld();
        }
        placeTimer = 0.5;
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && (mobT?.type === 'cow' || mobT?.type === 'mooshroom' || mobT?.type === 'goat') && feedStack?.type === IT_BUCKET) {
        // 第9波：山羊可用桶挤奶（官方 Goat Milk = 奶桶；饮用清效果语义沿用奶桶）
        // 挤奶（官方 Cow + Bucket → Milk Bucket；D73）：R80 哞菇官方同样可挤奶（/w/Mooshroom）。
        // achvMilkDrunk + clearEffects 为任务指定口径（官方 Milk 清除一切状态效果，饮用侧同调）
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && it?.kind === 'horseArmor' && feedStack) {
        // R86 官方 /w/Horse_Armor：仅成年马可装备（驴/骡/骷髅马不可）；换装返还旧马铠。
        const r = equipHorseArmor(mobT, feedStack.type);
        if (r.ok) {
          if (r.prev) addItem(r.prev); // 旧马铠返还快捷栏（创造模式同样返还，不吞物品）
          if (!creative) consumeSlot(feedStack);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1.2, mobT.pos.z + 0.5, 23);
          showToast(`已为马装备${nameOf(feedStack.type)}`);
          playNoise(0.08, 'bandpass', 900, 0.06);
          updateHotbar(); updateHeld(); placeTimer = 0.45;
        } else {
          showToast(mobT.baby ? '幼马不能装备马铠' : '只有成年马能装备马铠');
          placeTimer = 0.5;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'llama' && feedStack && isWoolBlock(feedStack.type)) {
        // R86 官方 /w/Llama：装备地毯后可骑乘；项目以 16 色羊毛方块近似 carpet。
        const prev = equipLlamaCarpet(mobT, feedStack.type);
        if (prev >= 0) {
          if (prev) addItem(prev);
          if (!creative) consumeSlot(feedStack);
          showToast('已为羊驼铺上地毯');
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1.2, mobT.pos.z + 0.5, 23);
          playNoise(0.08, 'bandpass', 900, 0.06);
          updateHotbar(); updateHeld(); placeTimer = 0.45;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && (mobT.type === 'pig' || mobT.type === 'horse' || mobT.type === 'donkey' || mobT.type === 'mule' || mobT.type === 'camel') && !mobT.saddled && feedStack?.type === IT_SADDLE) {
        mobT.saddled = true; // 鞍猪（D38）：官方鞍无合成（地牢战利品），本项目皮革合成替代（边界）
        if (!creative) { consumeSlot(feedStack); updateHotbar(); updateHeld(); }
        showToast(T('mobSaddled'));
        placeTimer = 0.4;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && isRideTameType(mobT.type) && !mobT.tame && !getRiding()) {
        // R86 官方 /w/Horse：反复骑乘驯化——每次右键 temper +5，超过首次阈值即驯服；
        // 未驯服时被甩下（不实际进入骑乘状态）。羊驼同型。
        const r = applyRideTame(mobT);
        if (r === 'tamed') {
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1.1, mobT.pos.z + 0.5, 23);
          showToast(`驯服了${mobT.type === 'llama' ? '羊驼' : mobT.type === 'mule' ? '骡' : mobT.type === 'donkey' ? '驴' : '马'}！`);
          playNoise(0.08, 'lowpass', 700, 0.08);
          markSaveDirty();
        } else {
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.8, mobT.pos.z + 0.5, 41);
          showToast(`被甩了下来（驯化 ${mobT.temper ?? 0}/100）`);
          playNoise(0.1, 'lowpass', 500, 0.08);
        }
        placeTimer = 0.55;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'llama' && !mobT.carpet && !getRiding()) {
        if (mobT.tame) { showToast('先给羊驼铺上地毯'); placeTimer = 0.5; }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && !getRiding() && (
        ((mobT.type === 'pig' || mobT.type === 'horse' || mobT.type === 'donkey' || mobT.type === 'mule' || mobT.type === 'camel') && mobT.saddled)
        || (mobT.type === 'llama' && mobT.carpet) || mobT.type === 'boat' || mobT.type === 'minecart')) {
        if (mountMob(mobT)) placeTimer = 0.5;
        else if (isRideTameType(mobT.type) && !mobT.tame) { showToast('这只坐骑还没有被驯服'); placeTimer = 0.5; }
        else placeTimer = 0.5;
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
        // R85：手持工具时运每级最多 +1（统一 bonus 口径）。
        const got = harvestSweetBerries(target.x, target.y, target.z, Math.random, enchLevelOf(slots[selIdx], ENCH_FORTUNE));
        if (got > 0) { playNoise(0.08, 'bandpass', 1000, 0.06); updateHotbar(); }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isGlowVine(target.b)) {
        // R85 洞穴藤蔓采集（官方 /w/Glow_Berries：有果右键摘 1-2，藤蔓保留无果态；
        // 时运每级最多 +1）。无果无操作。
        const got = harvestGlowBerries(target.x, target.y, target.z, Math.random, enchLevelOf(slots[selIdx], ENCH_FORTUNE));
        if (got > 0) { playNoise(0.08, 'bandpass', 1200, 0.06); updateHotbar(); }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isNetherWartPlant(target.b)) {
        // R83 下界疣采集：成熟（阶段 3）右键收 2-4 个并回到阶段 0（时运每级最多 +1）；
        // 未成熟无操作（官方 Nether Wart 只收成熟株）。
        if (netherWartStageOf(target.b) >= NETHER_WART_MAX_STAGE) {
          const bonus = enchLevelOf(slots[selIdx], ENCH_FORTUNE);
          let n = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < bonus; i++) if (Math.random() < 0.5) n++;
          if (!creative) for (let i = 0; i < n; i++) spawnDrop(target.x + 0.5, target.y + 0.3, target.z + 0.5, IT_NETHER_WART);
          setBlock(target.x, target.y, target.z, netherWartOfStage(0));
          playNoise(0.07, 'bandpass', 1000, 0.06);
          updateHotbar();
        }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isRespawnAnchor(target.b)) {
        // R83 重生锚（官方 /w/Respawn_Anchor）：荧石充能 0-4；充能后在下界右键设置重生点；
        // 非下界使用 → 爆炸（威力 5）。主世界/末地使用同官方爆炸语义。
        const charge = respawnAnchorCharge(target.b);
        if (held?.type === GLOWSTONE && charge < 4) {
          setBlock(target.x, target.y, target.z, respawnAnchorOf(charge + 1));
          consumeSlot(held);
          showToast(`重生锚充能 ${charge + 1}/4`);
          playNoise(0.08, 'bandpass', 900, 0.08);
          updateHotbar(); updateHeld();
        } else if (!NETHER_WORLD) {
          setBlock(target.x, target.y, target.z, AIR);
          explodeAt(target.x + 0.5, target.y + 0.5, target.z + 0.5, {
            power: 5, maxDamage: [10, 18, 27], dropChance: 0.15, falloff: 9,
          });
          showToast('重生锚在非下界维度爆炸了');
          placeTimer = 1.0;
          return;
        } else if (charge <= 0) {
          showToast('重生锚需要荧石充能');
        } else {
          setRespawnPos({ x: target.x + 0.5, y: target.y + 1.02, z: target.z + 0.5 });
          showToast(T('respawnSet'));
          playNoise(0.07, 'bandpass', 900, 0.07);
        }
        placeTimer = 0.35;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isComposter(target.b)) {
        // R85 堆肥桶（官方 /w/Composter）：可堆肥物品按成功率推进一层；满 7 层后使用/空手取
        // 1 骨粉并清零。等级编码进 ext ID（1-7 = 1360-1366，0 = 既有 STATION_COMPOSTER）。
        const lv = composterLevelOf(target.b);
        const h = slots[selIdx];
        // 满层优先取骨粉：官方取骨粉不消耗手持物品（与下方投料通道互斥）。
        const extract = composterExtract(lv);
        if (extract.boneMeal) {
          setBlock(target.x, target.y, target.z, composterOfLevel(extract.level));
          spawnDrop(target.x + 0.5, target.y + 0.7, target.z + 0.5, IT_BONE_MEAL);
          playNoise(0.08, 'bandpass', 900, 0.08);
          showToast('堆肥桶产出 1 骨粉');
        } else {
          const chance = h ? compostChanceOf(h.type) : undefined;
          if (chance !== undefined) {
            const r = compostUse(lv, h!.type);
            if (r.consumed) {
              setBlock(target.x, target.y, target.z, composterOfLevel(r.level));
              if (r.boneMeal) spawnDrop(target.x + 0.5, target.y + 0.7, target.z + 0.5, IT_BONE_MEAL);
              consumeSlot(h!);
              showToast(`堆肥等级 ${r.level}/7`);
              playNoise(0.07, 'lowpass', 600, 0.07);
              updateHotbar(); updateHeld();
            }
          }
        }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isCakeBlock(target.b)) {
        // R85 蛋糕分片（官方 /w/Cake：右键吃 1 片，+2 饥饿 +0.4 饱和度，7 片吃完；满饥饿不可吃）
        if (creative || player.hunger < 20) {
          player.hunger = Math.min(20, player.hunger + CAKE_SLICE_FOOD_VALUE);
          player.saturation = Math.min(player.hunger, player.saturation + CAKE_SLICE_SAT_VALUE);
          const bites = cakeBitesOf(target.b) + 1;
          if (bites >= CAKE_SLICES) setBlock(target.x, target.y, target.z, AIR);
          else setBlock(target.x, target.y, target.z, cakeBlockOf(bites));
          spawnEatParticles(target.x + 0.5, target.y + 0.6, target.z + 0.5, 0xf0ead8);
          playNoise(0.09, 'lowpass', 800, 0.08);
          updateHotbar();
        }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isBeehive(target.b) && it?.kind === 'shears') {
        // R87 蜂巢剪蜜脾（官方 /w/Beehive：蜜 level 5 的蜂巢/蜂箱用剪刀 → 3 蜜脾 + 蜂巢回 0，
        // 剪刀 −1 耐久；未满不剪、不耗耐久，复用玻璃瓶分支的进度提示与音效/粒子语义）。
        const lv = hiveHoneyLevel(target.x, target.y, target.z);
        if (lv >= 5 && harvestHiveHoney(target.x, target.y, target.z)) {
          for (let i = 0; i < 3; i++) {
            // 创造/生存同口径：快捷栏放不下 → 掉脚下（官方溢出语义）
            if (!addItem(IT_HONEYCOMB)) spawnDrop(player.pos.x + 0.5, player.pos.y + 0.8, player.pos.z + 0.5, IT_HONEYCOMB);
          }
          damageTool(); // 剪刀 −1 耐久（创造模式在 damageTool 内部直接返回）
          playNoise(0.1, 'bandpass', 1200, 0.08); // 剪取音（比取蜜瓶略高的音色）
          spawnParticles(target.x, target.y + 1, target.z, 41); // 蜜色碎屑（同取蜜瓶）
          updateHotbar(); updateHeld();
        } else showToast(`蜂蜜 ${lv}/5（蜜蜂采花酿蜜中）`);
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT?.type === 'zombie_villager' && held?.type === IT_GAPPLE) {
        // 第18波 治愈僵尸村民（官方 /w/Zombie_Villager）：必须先有虚弱效果，再喂普通金苹果
        const r = applyCureGoldenApple(mobT);
        if (r === 'started') {
          consumeSlot(held!);
          spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 1, mobT.pos.z + 0.5, 23);
          showToast(`治愈中……（${Math.round(mobT.cureT ?? 0)} 秒）`);
          updateHotbar(); updateHeld();
        } else if (r === 'noweakness') showToast('僵尸村民需要先被虚弱药水命中');
        else showToast('无法治愈');
        placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && mobT && (mobT.type === 'villager' || mobT.type === 'wanderer')) {
        // 右键村民/流浪商人：打开交易面板（Day13；R14-B 流浪商人走独立交易池）
        setTradeDiscount(currentHeroDiscount()); // D178/D181 村庄英雄交易折扣（袭击胜利效果）
        openTrading(villagerTradeSeed(mobT), mobT.type === 'wanderer', asProfession(mobT.prof));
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && it?.kind === 'spawnEgg' && target && isSpawnerBlock(target.b)) {
        // 第10波：刷怪蛋右键刷怪笼 → 配置生成类型（官方 Spawner + Spawn Egg 语义；类型编码进方块 ID）。
        const eggId = held?.type;
        const eggMob = eggId !== undefined ? spawnEggMob(eggId) : undefined;
        const sid = eggMob ? spawnerIdOfMob(eggMob) : 0;
        if (sid) {
          setBlock(target.x, target.y, target.z, sid); // notifySpawnerBlock 在同一格类型变更时覆盖登记
          showToast(`刷怪笼已配置：${eggId !== undefined ? nameOf(eggId) : ''}`);
          if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
          sndPlace();
          placeTimer = 0.3;
        }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && it?.kind === 'spawnEgg' && (mobT || target)) {
        // R80 刷怪蛋（官方 /w/Spawn_Egg）：对同类生物右键 → 生成幼崽；对实心方块顶面右键 → 生成该类型
        // 成年个体（盔甲架放置同款顶面口径）。生成不设上限（/summon 同口径）；生存消耗 1 枚。
        const eggId = held?.type; // held = slots[selIdx]（ItemStack）；it 是 ItemDefinition 无 .type
        const eggMob = eggId !== undefined ? spawnEggMob(eggId) : undefined;
        if (eggMob) {
          if (mobT && mobT.type === eggMob && mobT.dying === undefined) {
            spawnMobAt(Math.floor(mobT.pos.x), Math.floor(mobT.pos.z), eggMob, undefined, true); // 官方：对同类使用产幼崽
            spawnParticles(mobT.pos.x + 0.5, mobT.pos.y + 0.9, mobT.pos.z + 0.5, 23);
            if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
            placeTimer = 0.4;
          } else if (target && isSolid(target.b) && getBlock(target.x, target.y + 1, target.z) === AIR
            && getBlock(target.x, target.y + 2, target.z) === AIR) {
            const sm = spawnMobAt(target.x, target.z, eggMob);
            sm.pos.y = target.y + 1.02;
            sm.group.position.set(sm.pos.x, sm.pos.y, sm.pos.z);
            sndPlace();
            if (!creative) { consumeSlot(held!); updateHotbar(); updateHeld(); }
            placeTimer = 0.3;
          }
        }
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isEnderChest(target.b)) { openEnderChest(target.x, target.y, target.z); placeTimer = 0.35; } // 第12波：末影箱（共享 27 格）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && held && held.type === END_CRYSTAL && tryPlaceEndRespawnCrystal(target.x, target.y, target.z)) {
        // 第12波：末影水晶右键终末之池基岩座 → 放水晶；4 个全部就位 → 末影龙复活（官方 /w/Exit_Portal）
        if (!creative) { consumeSlot(held); updateHotbar(); updateHeld(); }
        placeTimer = 0.35;
      }
      // 第15波：告示牌/悬挂牌编辑、木桶容器、切石机、制箭台（原版无界面）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isAnySign(target.b)) { openSignEditor(target.x, target.y, target.z); placeTimer = 0.3; }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isBarrel(target.b)) { openChest(target.x, target.y, target.z, BARREL); placeTimer = 0.35; }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isStonecutter(target.b)) { openStonecutter(target.x, target.y, target.z); placeTimer = 0.35; }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isFletchingTable(target.b)) { showToast(T('fletchingNoUi')); placeTimer = 0.3; }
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
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isVaultBlock(target.b) && held?.type === IT_TRIAL_KEY) {
        // R92：试炼钥匙开宝库（一次性，方块切 VAULT_OPEN + 喷战利品）
        if (tryOpenVault(target.x, target.y, target.z, IT_TRIAL_KEY)) {
          if (!creative) { consumeSlot(held); updateHotbar(); updateHeld(); }
          showToast('宝库已开启');
          placeTimer = 0.6;
        } else { showToast('这座宝库已经开启过了'); placeTimer = 0.4; }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === BEACON_BLOCK) {
        // R92：右键信标打开增益选择（5 选 1；等级 3+ 双选）。tier 用「以信标自身为查询点」的基座解析。
        const bf = beaconBuffAt({ x: target.x, y: target.y, z: target.z }, [{ x: target.x, y: target.y, z: target.z }], getBlock);
        if (bf) {
          if (openBeaconUI(target.x, target.y, target.z, bf.level)) {
            // 与箱子/熔炉等站点一致：浮层打开即释放指针锁、清鼠标按键与残留按键，
            // 否则面板开着时鼠标事件仍回投画布、按键 latch 不归零。
            releaseGameInput(false);
            _setMouseL(false); _setMouseR(false);
            for (const k in keys) keys[k] = false;
          }
          placeTimer = 0.35;
        }
        else { showToast('信标需要完整基座（3×3 起）'); placeTimer = 0.4; }
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === ENCHANTING_TABLE) { openEnchanting(target.x, target.y, target.z); placeTimer = 0.35; } // 右键附魔台：开附魔界面
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === ANVIL) { openAnvil(target.x, target.y, target.z); placeTimer = 0.35; } // 右键铁砧：开铁砧界面（合并附魔 / 修复耐久）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isSmithingBlock(target.b)) { openSmithing(target.x, target.y, target.z); placeTimer = 0.35; } // R51 右键锻造台：三槽升级链（钻石装备 + 下界合金锭）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === GRINDSTONE) { openGrindstone(target.x, target.y, target.z); placeTimer = 0.35; } // 右键砂轮：开砂轮界面（祛魔返经验）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === CRAFTING_TABLE) { openCraftTable(target.x, target.y, target.z); placeTimer = 0.35; } // 右键工作台：开 3×3 形状合成（Day4）
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && it?.kind === 'shears' && target.b === PUMPKIN) {
        // R82 雕刻南瓜（官方 /w/Carved_Pumpkin）：剪刀右键南瓜 → 雕刻南瓜（掉 1-4 南瓜种子官方掉落
        // 不做——本项目无南瓜种子挖掘链交互通道，雕刻本体即为语义，边界记录）。
        setBlock(target.x, target.y, target.z, CARVED_PUMPKIN);
        spawnParticles(target.x + 0.5, target.y + 0.6, target.z + 0.5, BLOCKS[PUMPKIN]!.tiles[0]);
        playNoise(0.08, 'highpass', 1600, 0.06);
        placeTimer = 0.35;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && it?.kind === 'axe' && strippedOf(target.b)) {
        // R82 去皮原木（官方 /w/Stripped_Log 族）：斧右键任意原木 → 对应去皮原木（八种：六新族 +
        // 橡木 + 樱木；官方不消耗耐久、不掉落，本项目同口径）。
        setBlock(target.x, target.y, target.z, strippedOf(target.b));
        playNoise(0.1, 'bandpass', 900, 0.08);
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isBed(target.b)) { // 右键床：入睡/设重生点（重生点取床头）
        const bf = bedFacingOf(target.b), bh = bedIsHead(target.b);
        const [bdx, bdz] = BED_DIR[bf];
        useBed(bh ? target.x : target.x + bdx, target.y, bh ? target.z : target.z + bdz);
        placeTimer = 0.5;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isFrame(target.b)) {
        // 右键展示框（Day16）：框里有物品 → 取回；空框 + 手持物品 → 放入（官方一次展示 1 个）
        // 第13波：手持同种物品右键 → 旋转 45°（官方 8 档；比较器读数 1-8，见 redstone.ts）
        const cur = frameItem(target.x, target.y, target.z);
        const heldFrame = slots[selIdx];
        if (cur && heldFrame && heldFrame.type === cur) {
          if (rotateFrame(target.x, target.y, target.z)) { playNoise(0.07, 'bandpass', 1200, 0.05); placeTimer = 0.25; }
        } else if (cur) {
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isTrapdoor(target.b)) {
        // 第13波：木/铜活板门手开（铁活板门只能红石）；开向 = 视线主轴
        if (trapdoorHandOpenable(target.b)) {
          const d = camDir();
          setBlock(target.x, target.y, target.z, trapdoorHandToggle(target.b, Math.abs(d.x) >= Math.abs(d.z) ? (d.x >= 0 ? 0 : 1) : (d.z >= 0 ? 2 : 3)));
          playNoise(0.07, 'bandpass', 700, 0.05);
        }
        placeTimer = 0.25;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isFenceGate(target.b)) {
        // 第13波：橡木栅栏门手开/关（红石同权，见 redstone_rules.resolveStates）
        setBlock(target.x, target.y, target.z, fenceGateToggle(target.b));
        playNoise(0.08, 'bandpass', 650, 0.06);
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isBell(target.b)) {
        // 第13波：钟右键鸣响（无冷却；官方鸣响后需 2s 冷却，简化省略）
        ringBell(target.x, target.y, target.z);
        placeTimer = 0.5;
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
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isCampfire(target.b)) {
        // 第17波营火：水桶/水瓶熄灭；打火石点燃；手持生食放入 4 格烹饪槽（官方 30s/件）
        const held = slots[selIdx];
        if (held && (held.type === IT_BUCKET_W || held.type === IT_WATER_BOTTLE) && campfireExtinguish(target.x, target.y, target.z)) {
          if (!creative) held.type = held.type === IT_BUCKET_W ? IT_BUCKET : IT_GLASS_BOTTLE;
          playNoise(0.18, 'lowpass', 600, 0.14);
          updateHotbar(); updateHeld();
        } else if (it?.kind === 'flintSteel') {
          if (campfireLight(target.x, target.y, target.z)) { damageTool(); playNoise(0.1, 'highpass', 1800, 0.08); }
        } else if (held && campfireAddFood(target.x, target.y, target.z, held.type)) {
          if (!creative) { consumeSlot(held); updateHotbar(); updateHeld(); }
          playNoise(0.06, 'bandpass', 900, 0.05);
        }
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && (target.b === DOOR_WOOD || target.b === DOOR_WOOD_OPEN)) {
        // 木门（D32）：右键开闭（铁门只能红石开启，官方一致）
        setBlock(target.x, target.y, target.z, target.b === DOOR_WOOD ? DOOR_WOOD_OPEN : DOOR_WOOD);
        playNoise(0.08, 'bandpass', 700, 0.06);
        placeTimer = 0.3;
      }
      else if (target && it?.kind === 'axe' && isCopperFamily(target.b) && copperScraped(target.b) !== target.b) {
        // 第14波：斧刮除一级氧化（官方 scrape；全铜族，不耗耐久、不掉落；须先于铜门手开判定）
        setBlock(target.x, target.y, target.z, copperScraped(target.b));
        playNoise(0.08, 'bandpass', 1100, 0.05);
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isCopperDoor(target.b)) {
        // 第14波：铜门可手开 + 红石（官方 Copper Door，氧化阶段保留）
        setBlock(target.x, target.y, target.z, copperDoorToggled(target.b));
        playNoise(0.08, 'bandpass', 700, 0.06);
        placeTimer = 0.3;
      }
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && isLectern(target.b)) {
        // 第14波：讲台——空手取书 / 手持书放书 / 潜行空手翻页
        const held = slots[selIdx];
        const book = lecternHasBook(target.b);
        const sneak = keys.ShiftLeft || keys.ShiftRight;
        if (sneak && book && !held) {
          const page = lecternNextPage(target.x, target.y, target.z);
          // 页号变化 → 比较器输出变化（无方块更新事件，手动登记网络重算）
          if (page >= 0) { notifyRedstone(target.x, target.y, target.z, target.b, target.b); showToast(`第 ${page + 1} 页`); }
          playNoise(0.05, 'bandpass', 1500, 0.04);
          placeTimer = 0.25;
        } else if (book && !held) {
          if (lecternTakeBook(target.x, target.y, target.z)) {
            addItem(IT_BOOK);
            playNoise(0.07, 'bandpass', 1200, 0.05);
          }
          placeTimer = 0.3;
        } else if (!book && held && held.type === IT_BOOK) {
          if (lecternPutBook(target.x, target.y, target.z)) {
            if (!creative) { consumeSlot(held); updateHotbar(); updateHeld(); }
            playNoise(0.07, 'bandpass', 1200, 0.05);
          }
          placeTimer = 0.3;
        }
      }
      else if (target && isCrafter(target.b)) {
        // 第14波：合成器——手持物品快速投料（首个同类堆/空位）；潜行空手取回全部；
        // 空手非潜行打开 3×3 排布界面（第14波补：官方右键开 9 格 UI，见 crafter_ui.ts）。
        const held = slots[selIdx];
        const sneak = keys.ShiftLeft || keys.ShiftRight;
        if (held && !sneak) {
          const put = insertIntoCrafter(target.x, target.y, target.z, target.b, held.type, held.count);
          if (put > 0) {
            if (!creative) { held.count -= put; if (held.count <= 0) slots[selIdx] = null; markSaveDirty(); }
            notifyRedstone(target.x, target.y, target.z, target.b, target.b); // 9 格容量读数变化
            updateHotbar(); updateHeld();
            playNoise(0.05, 'bandpass', 900, 0.04);
          }
          placeTimer = 0.25;
        } else if (!held && sneak) {
          for (const d of takeCrafterContents(target.x, target.y, target.z)) {
            addItems(d.type, d.count);
          }
          notifyRedstone(target.x, target.y, target.z, target.b, target.b); // 9 格容量读数变化
          playNoise(0.07, 'bandpass', 1000, 0.05);
          placeTimer = 0.3;
        } else {
          openCrafter(target.x, target.y, target.z, target.b);
          placeTimer = 0.35;
        }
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
  // R83 官方 /w/Bed：下界/末地使用床 → 爆炸（威力 5）。本项目维度切换是整页会话，
  // 因此按当前会话维度判定；爆炸后床方块由爆炸破坏路径移除。
  if (NETHER_WORLD || END_WORLD) {
    explodeAt(x + 0.5, y + 0.5, z + 0.5, { power: 5, maxDamage: [10, 18, 27], dropChance: 0.15, falloff: 9 });
    showToast('床在非主世界维度爆炸了');
    return;
  }
  const t = dayTime;
  const night = t >= 12500 || t < 950 || weather === 'rain' || weather === 'thunder'; // D141 官方：雷暴白天也可入睡（第16波雷暴独立态）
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
  // R79 无限（官方 /w/Enchantment Infinity）："Prevents consumption of arrows, but not spectral
  // arrows or tipped arrows"——普通箭不消耗；无箭时无限弓仍可射出普通箭（官方语义）；
  // 药水箭不受无限保护，照常消耗。
  const infinity = enchLevelOf(slots[selIdx], ENCH_INFINITY) > 0;
  if (!creative) {
    // 弹药优先普通箭，其次任意药水箭（D106：弓可射药水箭，命中按其效果结算）
    let ammo = slots.findIndex(s => s?.type === IT_ARROW && s.count > 0);
    if (ammo < 0) ammo = slots.findIndex(s => s && s.count > 0 && TIPPED_IDS.has(s.type));
    if (ammo < 0) {
      if (!infinity) return; // 无弹药且无无限：射不出
      tippedPayload = undefined; // 无限弓空射：普通箭（官方 "will not consume arrows ... fired even with no arrows"）
    } else {
      const ammoStack = slots[ammo];
      if (!ammoStack) return;
      tippedPayload = ammoStack.type !== IT_ARROW ? ammoStack.type : undefined;
      const infiniteNormal = infinity && ammoStack.type === IT_ARROW; // 无限只豁免普通箭
      if (!infiniteNormal && --ammoStack.count === 0) slots[ammo] = null;
      updateHotbar(); markSaveDirty();
    }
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
    { kb: 6 + 3 * punchBonus(pn), fire: fl > 0 ? FLAME_SECONDS : 0, payload: tippedPayload, crit: charge >= 1 }
  ); // 第5波官方暴击箭（/w/Arrow）：满蓄力弓箭带 crit 标记，命中额外 0 到 ⌊伤害÷2⌋+2 随机伤害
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
      { kb: 6, pierce: pierceLv > 0 ? pierceLv : undefined, hits, payload: tippedPayload, crit: true }
    ); // 第5波官方暴击箭：弩箭一律带 crit 标记（/w/Arrow "crit NBT tag is given to all arrows shot out of crossbows"）
  }
  playTone(300, 0.16, 'square', 0.1, 120); // 弩机扣发（低沉短促，区别于弓的渐强音）
  bumpStat('arrowsShot');
  damageTool(n); // 官方：多重射击每支箭各消耗 1 点耐久
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setPlaceTimer(v: number) { placeTimer = v; }
