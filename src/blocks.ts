/* 我的世界 — 网页版
 * 方块与物品注册表（ID / 名称 / 硬度 / 光照参数）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { lang, NETHER_WORLD, END_WORLD } from './config';
import {
  GRASS, DIRT, STONE, LOG, LEAVES, WATER, SAND, BEDROCK,
  PLANKS, COBBLE, GLASS, BRICKS, GLOWSTONE, GRAVEL,
  STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE,
  TALL_GRASS, DANDELION, POPPY, CANDLE, SNOW, GRASS_SWAMP, GRASS_JUNGLE,
  ICE, WHEAT, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK,
  QUARTZ, OBSIDIAN, BOOKSHELF, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN,
  TORCH, TORCH_PX, TORCH_NX, TORCH_PZ, TORCH_NZ, BED, FURNACE, LAVA,
  GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK,
  FARMLAND, FARMLAND_M1, FARMLAND_M2, FARMLAND_M3, FARMLAND_M4, FARMLAND_M5, FARMLAND_M6, FARMLAND_M7,
  WHEAT_S0, WHEAT_S1, WHEAT_S2, WHEAT_S3, WHEAT_S4, WHEAT_S5, WHEAT_S6,
  CARROT_S0, CARROT_S1, CARROT_S2, CARROT_S3, CARROT_S4, CARROT_S5, CARROT_S6, CARROT_S7,
  POTATO_S0, POTATO_S1, POTATO_S2, POTATO_S3, POTATO_S4, POTATO_S5, POTATO_S6, POTATO_S7,
  FURNACE_PX, FURNACE_NX, FURNACE_NZ, isFurnace, furnaceFrontDir,
  CHEST_PX, CHEST_NX, CHEST_NZ, isChest, chestFacingId, chestFrontDir,
  FURNACE_LIT, FURNACE_LIT_PX, FURNACE_LIT_NX, FURNACE_LIT_NZ, isLitFurnace, furnaceLitOf, furnaceUnlitOf,
  BED_HEAD, BED_HEAD_PX, BED_HEAD_NX, BED_HEAD_NZ, BED_PX, BED_NX, BED_NZ,
  isBed, bedIsHead, bedFacingOf, bedOf, BED_DIR, bedFacingFromDir,
  ENCHANTING_TABLE, ANVIL, GRINDSTONE, LAPIS_ORE, LAPIS_BLOCK, CRAFTING_TABLE, REDSTONE_ORE,
  ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY,
  SUGAR_CANE, BEETROOT_S0, BEETROOT_S1, BEETROOT_S2, BEETROOT_S3, MELON,
  MELON_STEM0, MELON_STEM1, MELON_STEM2, MELON_STEM3,
  MELON_STEM4, MELON_STEM5, MELON_STEM6, MELON_STEM7,
  PUMPKIN_STEM0, PUMPKIN_STEM1, PUMPKIN_STEM2, PUMPKIN_STEM3,
  PUMPKIN_STEM4, PUMPKIN_STEM5, PUMPKIN_STEM6, PUMPKIN_STEM7,
  RS_WIRE, RS_WIRE_END, RS_WIRE_LEGACY, RS_TORCH, RS_TORCH_OFF, RS_LAMP, RS_LAMP_LIT, LEVER, BUTTON_WOOD, BUTTON_STONE, wireOfLevel, wireShapeBaseTile,
  TRIPWIRE_HOOK_BASE, TRIPWIRE_HOOK_END, TRIPWIRE_BASE, TRIPWIRE_END, isTripwireHook, isTripwire,
  tripwireHookDir, tripwireHookOn, tripwireHookId, tripwireAxis, tripwireActive, tripwireId,
  DISPENSER, DROPPER, HOPPER, isDispenser, isDropper, isHopper, OBSERVER, OBSERVER_ON, isObserver,
  RAIL_X, RAIL_Z, RAIL_NX, RAIL_NW, RAIL_SX, RAIL_SW, PRAIL_X_OFF, PRAIL_X_ON, PRAIL_Z_OFF, PRAIL_Z_ON,
  DRAIL_X_OFF, DRAIL_X_ON, DRAIL_Z_OFF, DRAIL_Z_ON, isRailFamily, isRail, isPrail, isDrail, prailOn, drailOn, railAxisOf, AMETHYST_BLOCK, isAmethystBlock, CHERRY_LOG, CHERRY_LEAVES, isCherryLog, isCherryLeaves, EXT_SOLID, EXT_TOP_HEIGHTS, GLASS_PANE, IRON_BARS, LANTERN, isPane, isBars, isLantern, SMITHING_TABLE, END_PORTAL_FRAME, isSmithingTable, isEndPortalFrame, STATION_COMPOSTER, STATION_LOOM, STATION_CARTOGRAPHY, STATION_SMOKER, isStation, isSmoker, BEACON_BLOCK, ANCIENT_DEBRIS_BLOCK,
  SLIME_BLOCK, HONEY_BLOCK, isSlimeBlock, isHoneyBlock, isStickyStructureBlock,
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE, isNetherrack, isPortalFrame, isPortalGate,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, isNether2Cube, soulSandSpeedFactor, // R78 下界群系地表（灵魂沙/绯红菌岩/诡异菌岩 整格）+ 灵魂沙减速端点
  TRAPPED_CHEST_BASE, isTrappedChest, trappedChestOn, trappedChestToggle, trappedChestFacingId,
  CONDUIT, isConduit, CONDUIT_MIN_FRAME, CONDUIT_MAX_FRAME, CONDUIT_WATER_SHELL, // 第6波 潮涌核心（ext 1330）
  SPAWNER, SPAWNER_SKELETON, SPAWNER_SPIDER, SPAWNER_CAVE_SPIDER, SPAWNER_SILVERFISH, SPAWNER_IDS,
  spawnerMobOf, isSpawnerBlock, spawnerIdOfMob, dungeonSpawnerId, // 第10波 刷怪笼（ext 2003-2007）
  LIGHT_WEIGHTED_PLATE, LIGHT_WEIGHTED_PLATE_ON, HEAVY_WEIGHTED_PLATE, HEAVY_WEIGHTED_PLATE_ON,
  isWeightedPlate, isLightWeightedPlate, isHeavyWeightedPlate, weightedPlatePressed, weightedPlateSignal,
  HAY_BLOCK, isHayBlock, HAY_FALL_DAMAGE_FACTOR, // R79 快赢补丁：陷阱箱/测重板/干草块（ext 950-962）
  DEEPSLATE, COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, DEEPSLATE_TILES,
  DEEPSLATE_COAL_ORE, DEEPSLATE_IRON_ORE, DEEPSLATE_COPPER_ORE, DEEPSLATE_GOLD_ORE,
  DEEPSLATE_REDSTONE_ORE, DEEPSLATE_LAPIS_ORE, DEEPSLATE_DIAMOND_ORE, DEEPSLATE_EMERALD_ORE,
  TUFF, CALCITE, RED_SAND, RED_SANDSTONE, SMOOTH_RED_SANDSTONE,
  COARSE_DIRT, PODZOL, MYCELIUM, ROOTED_DIRT, DIRT_PATH, DIRT_PATH_TOP, canPath,
  PRISMARINE_BRICKS, DARK_PRISMARINE, BONE_BLOCK,
  FROGLIGHT_OCHRE, FROGLIGHT_VERDANT, FROGLIGHT_PEARLESCENT,
  NETHER_WART_BLOCK, WARPED_WART_BLOCK, SHROOMLIGHT, BLACKSTONE,
  GEO_CUBE_IDS, isGeoCube, GEO_TRIAD_BASE, GEO_TRIAD_END, GEO_TRIAD_MATERIALS, GEO_TRIAD_IDS,
  geoTriadId, isGeoTriad, isGeoStair, isGeoSlab, isGeoWall, // R81 地质方块批量：本体 33（963-995）+ 三形段 57（1024-1080）
  CONCRETE_POWDER_BASE, CONCRETE_BASE, isConcretePowder, isConcrete, concreteOfPowder, powderOfConcrete, // R82 混凝土/粉末（遇水固化）
  WOOD_BASE, WOOD_FAMILIES, woodId, OAK_STRIPPED, CHERRY_STRIPPED, isWoodAny, isWoodLog, isWoodStripped,
  isWoodPlanks, strippedOf, logOfStripped, woodLogId, WOOD_PLANK_IDS,
  WOOD_TRIAD_MATERIALS, WOOD_TRIAD_IDS, woodTriadId, // 木板三形（1702-1722）
  WHITE_STAINED_PANE, ORANGE_STAINED_PANE, CYAN_STAINED_PANE, LIGHT_BLUE_STAINED_PANE, PURPLE_STAINED_PANE, BLACK_STAINED_PANE, // R82 玻璃板补 6 色
  CANDLE_DYE_BASE, CANDLE_DYE_END, isDyedCandle, candleColorOf, // R82 染色蜡烛 ×16
  BANNER_EXT_BASE, BANNER_EXT_END, BANNER_EXT_COLORS, bannerExtColorOf, // R82 旗帜补 13 色
  BED_EXT_BASE, BED_EXT_END, isExtBed, extBedColorOf, extBedOf, // R82 染色床 ×16（8 ID 编码）
  CORAL_BASE, CORAL_END, CORAL_TYPES, coralId, isCoralAny, isCoralBlock, isCoralPlant, isCoralFan,
  isCoralDead, coralDeadOf, // R82 珊瑚系 5 型 × 6
  SPONGE, WET_SPONGE, isSponge, SPONGE_ABSORB_RADIUS, SPONGE_ABSORB_MAX, // R82 海绵/湿海绵
  CARVED_PUMPKIN, JACK_O_LANTERN, isCarvedPumpkin, isJackOLantern, // R82 南瓜灯/雕刻南瓜
  R82_GRID_IDS, isR82Cube, DYE_COLOR_NAMES, // R82 整格段判别 + 16 色名序（white→black）
  END_STONE, END_PORTAL_TILE, CHORUS_PLANT, isEndStone, isEndPortalTile, isChorusPlant,
  END_CRYSTAL, PURPUR, isEndCrystal, isPurpur, // R53 末地城（水晶/紫珀）
  RED_STAINED_PANE, BEEHIVE, BANNER_RED, BLUE_STAINED_PANE, YELLOW_STAINED_PANE, GREEN_STAINED_PANE,
  BANNER_BLUE, BANNER_WHITE, isBeehive, isBanner, isStainedPane, // R54+R55 农业自动化/建筑装饰
  STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS, STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE,
  STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS, STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ, // R59 楼梯/台阶/墙
  STAIRS_WHITE_TERRACOTTA, SLAB_WHITE_TERRACOTTA, WALL_WHITE_TERRACOTTA, STAIRS_ORANGE_TERRACOTTA, SLAB_ORANGE_TERRACOTTA, WALL_ORANGE_TERRACOTTA,
  STAIRS_RED_TERRACOTTA, SLAB_RED_TERRACOTTA, WALL_RED_TERRACOTTA, STAIRS_BLACK_TERRACOTTA, SLAB_BLACK_TERRACOTTA, WALL_BLACK_TERRACOTTA,
  STAIRS_CYAN_TERRACOTTA, SLAB_CYAN_TERRACOTTA, WALL_CYAN_TERRACOTTA, // R61 染色陶瓦楼梯/台阶/墙 ×5 主色
  STAIRS_ANDESITE, SLAB_ANDESITE, WALL_ANDESITE, STAIRS_DIORITE, SLAB_DIORITE, WALL_DIORITE, STAIRS_GRANITE, SLAB_GRANITE, WALL_GRANITE, // R73 石材楼梯/台阶/墙 ×3（安山岩/闪长岩/花岗岩）
  STAIRS_TILE, SLAB_TILE, WALL_TILE, STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, END_STONE_BRICKS, isEndStoneBrick, // R77 瓷砖（石英砖语义）/海晶石三形 + 末地石砖（整格判别）
  MAGENTA_STAINED_PANE, LIME_STAINED_PANE, PINK_STAINED_PANE, GRAY_STAINED_PANE, LIGHT_GRAY_STAINED_PANE, BROWN_STAINED_PANE, // R61 染色玻璃板扩展
  isStairBlock, isSlabBlock, isWallBlock, isDecoShape, DECO_SHAPE_IDS, // R59/R61 三形判别
  SWEET_BERRY_BUSH, isSweetBerryBush, CACTUS, isCactus, // R67 农业 III：甜浆果丛 / 仙人掌
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS, SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, // R67 装饰 V：黑石家族 + 平滑·切制石族
  R67_CUBE_IDS, isR67Cube, // R67 整格实心 ext 集合与判别
  DAYLIGHT_SENSOR, DAYLIGHT_SENSOR_ON, DAYLIGHT_SENSOR_INV, DAYLIGHT_SENSOR_INV_ON, TARGET_BLOCK, TARGET_BLOCK_ON,
  PISTON_BASE, STICKY_PISTON_BASE, PISTON_HEAD_BASE, PISTON_DIRS, isDaylightSensor, sensorInverted, sensorLit, sensorOf, sensorToggleInverted,
  isTargetBlock, isPiston, isStickyPiston, pistonDir, pistonExtended, pistonId, isPistonHead, pistonHeadDir, pistonHeadId, pistonFacingOf,
  PLATE_WOOD, PLATE_STONE, PLATE_WOOD_ON, PLATE_STONE_ON, isPlate, platePressed,
  ITEM_FRAME, NOTE_BLOCK, JUKEBOX, SNOW_LAYER,
  TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_WOOD_OPEN, DOOR_IRON, DOOR_IRON_OPEN, isDoor, isIronDoor, doorIronPowered,
  LEVER_ON, BUTTON_WOOD_ON, BUTTON_STONE_ON,
  LEVER_WALL_BASE, BUTTON_WOOD_WALL_BASE, BUTTON_STONE_WALL_BASE, // R57 拉杆/按钮附着方向编码（ext 858-887）
  isLeverWall, isButtonWall, isButtonWoodWall, isButtonStoneWall, isAttachVariant,
  attachVariantId, attachFaceOf, attachVariantOn, attachFaceForDir,
  isButtonWood, isButtonStone, isButtonWoodOn, isButtonStoneOn,
  isRedstoneWire, isRedstoneTorch, isLever, isButton, isRedstoneLamp, isRedstoneDetail, isRedstonePart,
  rsSourcePower, leverToggled, buttonPressed, buttonReleased, lampOf,
  REDSTONE_BLOCK, REPEATER_BASE, REPEATER_END, isRepeater, repeaterDir, repeaterDelay, repeaterOn,
  repeaterId, repeaterCycleDelay, REPEATER_SECONDS_PER_TICK, REPEATER_DIRS, repeaterFacing,
  COMPARATOR_BASE, COMPARATOR_END, isComparator, comparatorDir, comparatorSubtract, comparatorOn,
  comparatorId, comparatorToggleMode, comparatorFacing,
  WOOL_ORANGE, WOOL_YELLOW, WOOL_LIME, WOOL_GREEN, WOOL_CYAN, WOOL_LIGHT_BLUE,
  WOOL_PURPLE, WOOL_MAGENTA, WOOL_PINK, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, WOOL_LIGHT_GRAY,
  CROP_WHEAT, CROP_CARROT, CROP_POTATO, CROP_BEETROOT, CROP_MELON_STEM, CROP_PUMPKIN_STEM, CROP_MAX_STAGE,
  isFarmland, farmlandOf, moistureOf, isWheatCrop, wheatStageOf, wheatOfStage,
  isCarrotCrop, isPotatoCrop, isBeetrootCrop, isMelonStem, isPumpkinStem,
  isCrop, cropKindOf, cropStageOf, cropOfStage, cropMaxStageOf, growthPoints, growthChance,
  KERNEL_ID_COUNT,
} from './blocktables';
/* —— R83 下界深化（ext 2008-2047）：独立导入块保持既有巨型 import 行零结构改动 —— */
import {
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE,
  SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE,
  RESPAWN_ANCHOR_BASE, RESPAWN_ANCHOR_END, RESPAWN_ANCHOR_LIT_BASE, respawnAnchorOf, respawnAnchorCharge, isRespawnAnchor,
  SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX, SOUL_TORCH_PZ, SOUL_TORCH_NZ,
  isSoulTorch, soulTorchIdForFace, SOUL_LANTERN, SOUL_FIRE,
  CRIMSON_STEM, WARPED_STEM, CRIMSON_FUNGUS, WARPED_FUNGUS, TWISTING_VINES, WEEPING_VINES,
  NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  NETHER_WART_PLANT_BASE, NETHER_WART_PLANT_END, NETHER_WART_MAX_STAGE,
  netherWartStageOf, isNetherWartPlant, netherWartOfStage,
  POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK,
  NETHER_R83_GRID_IDS, isNetherR83Cube, isR83Plant, isR83AttachedPlant,
  SPAWNER_BLAZE,
  // 第16波：细雪 / 考古可疑方块 / 火焰（ext 996-999）
  POWDER_SNOW, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, FIRE_BLOCK,
  isPowderSnow, isSuspiciousBlock, suspiciousRevealedAs, isFireBlock,
  POWDER_FREEZE_DELAY, POWDER_FREEZE_INTERVAL, VOID_DAMAGE, VOID_INTERVAL, VOID_Y,
  W16_GRID_IDS, W16_SOLID_IDS,
  // R92：自然生态补全 / 霜冰 / 试炼密室（ext 256-267）
  LEAVES_SPRUCE, LEAVES_BIRCH, LEAVES_JUNGLE, LEAVES_ACACIA, LEAVES_DARK_OAK, LEAVES_MANGROVE,
  FROSTED_ICE, TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT, VAULT_OPEN, SPAWNER_WITHER,
  W19_GRID_IDS, LEAVES_FAMILY, isLeavesBlock, isTrialSpawner, isVaultBlock,
} from './blocktables';
/* 第17波（生存核心）：营火点燃/熄灭两态（ext 1700-1701，独立导入/导出保持巨型 import 行零结构改动） */
import { CAMPFIRE, CAMPFIRE_UNLIT, isCampfire, isLitCampfire, campfireLitOf, campfireUnlitOf, W17_GRID_IDS } from './blocktables';
export {
  CAMPFIRE, CAMPFIRE_UNLIT, isCampfire, isLitCampfire, campfireLitOf, campfireUnlitOf, W17_GRID_IDS,
  AIR, GRASS, DIRT, STONE, LOG, LEAVES, WATER, SAND, BEDROCK,
  PLANKS, COBBLE, GLASS, BRICKS, GLOWSTONE, GRAVEL,
  STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE,
  TALL_GRASS, DANDELION, POPPY, CANDLE, SNOW, GRASS_SWAMP, GRASS_JUNGLE,
  ICE, WHEAT, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK,
  QUARTZ, OBSIDIAN, BOOKSHELF, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN,
  TORCH, TORCH_PX, TORCH_NX, TORCH_PZ, TORCH_NZ, BED, FURNACE, LAVA,
  GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK,
  FARMLAND, FARMLAND_M1, FARMLAND_M2, FARMLAND_M3, FARMLAND_M4, FARMLAND_M5, FARMLAND_M6, FARMLAND_M7,
  WHEAT_S0, WHEAT_S1, WHEAT_S2, WHEAT_S3, WHEAT_S4, WHEAT_S5, WHEAT_S6,
  CARROT_S0, CARROT_S1, CARROT_S2, CARROT_S3, CARROT_S4, CARROT_S5, CARROT_S6, CARROT_S7,
  POTATO_S0, POTATO_S1, POTATO_S2, POTATO_S3, POTATO_S4, POTATO_S5, POTATO_S6, POTATO_S7,
  FURNACE_PX, FURNACE_NX, FURNACE_NZ, isFurnace, furnaceFrontDir,
  CHEST_PX, CHEST_NX, CHEST_NZ, isChest, chestFacingId, chestFrontDir,
  FURNACE_LIT, FURNACE_LIT_PX, FURNACE_LIT_NX, FURNACE_LIT_NZ, isLitFurnace, furnaceLitOf, furnaceUnlitOf,
  BED_HEAD, BED_HEAD_PX, BED_HEAD_NX, BED_HEAD_NZ, BED_PX, BED_NX, BED_NZ,
  isBed, bedIsHead, bedFacingOf, bedOf, BED_DIR, bedFacingFromDir,
  ENCHANTING_TABLE, ANVIL, GRINDSTONE, LAPIS_ORE, LAPIS_BLOCK, CRAFTING_TABLE, REDSTONE_ORE,
  ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY,
  SUGAR_CANE, BEETROOT_S0, BEETROOT_S1, BEETROOT_S2, BEETROOT_S3, MELON,
  MELON_STEM0, MELON_STEM1, MELON_STEM2, MELON_STEM3,
  MELON_STEM4, MELON_STEM5, MELON_STEM6, MELON_STEM7,
  PUMPKIN_STEM0, PUMPKIN_STEM1, PUMPKIN_STEM2, PUMPKIN_STEM3,
  PLATE_WOOD, PLATE_STONE, PLATE_WOOD_ON, PLATE_STONE_ON, isPlate, platePressed,
  PUMPKIN_STEM4, PUMPKIN_STEM5, PUMPKIN_STEM6, PUMPKIN_STEM7,
  RS_WIRE, RS_WIRE_END, RS_WIRE_LEGACY, RS_TORCH, RS_TORCH_OFF, RS_LAMP, RS_LAMP_LIT, LEVER, BUTTON_WOOD, BUTTON_STONE, wireOfLevel, wireShapeBaseTile,
  TRIPWIRE_HOOK_BASE, TRIPWIRE_HOOK_END, TRIPWIRE_BASE, TRIPWIRE_END, isTripwireHook, isTripwire,
  tripwireHookDir, tripwireHookOn, tripwireHookId, tripwireAxis, tripwireActive, tripwireId,
  DISPENSER, DROPPER, HOPPER, isDispenser, isDropper, isHopper, OBSERVER, OBSERVER_ON, isObserver,
  RAIL_X, RAIL_Z, RAIL_NX, RAIL_NW, RAIL_SX, RAIL_SW, PRAIL_X_OFF, PRAIL_X_ON, PRAIL_Z_OFF, PRAIL_Z_ON,
  DRAIL_X_OFF, DRAIL_X_ON, DRAIL_Z_OFF, DRAIL_Z_ON, isRailFamily, isRail, isPrail, isDrail, prailOn, drailOn, railAxisOf, AMETHYST_BLOCK, isAmethystBlock, CHERRY_LOG, CHERRY_LEAVES, isCherryLog, isCherryLeaves, EXT_SOLID, EXT_TOP_HEIGHTS, GLASS_PANE, IRON_BARS, LANTERN, isPane, isBars, isLantern, SMITHING_TABLE, END_PORTAL_FRAME, isSmithingTable, isEndPortalFrame, ANCIENT_DEBRIS_BLOCK, STATION_COMPOSTER, STATION_LOOM, STATION_CARTOGRAPHY, STATION_SMOKER, isStation, isSmoker, BEACON_BLOCK,
  SLIME_BLOCK, HONEY_BLOCK, isSlimeBlock, isHoneyBlock, isStickyStructureBlock,
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE, isNetherrack, isPortalFrame, isPortalGate,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, isNether2Cube, soulSandSpeedFactor, // R78 下界群系地表（灵魂沙/绯红菌岩/诡异菌岩 整格）+ 灵魂沙减速端点
  TRAPPED_CHEST_BASE, isTrappedChest, trappedChestOn, trappedChestToggle, trappedChestFacingId,
  CONDUIT, isConduit, CONDUIT_MIN_FRAME, CONDUIT_MAX_FRAME, CONDUIT_WATER_SHELL, // 第6波 潮涌核心（ext 1330）
  SPAWNER, SPAWNER_SKELETON, SPAWNER_SPIDER, SPAWNER_CAVE_SPIDER, SPAWNER_SILVERFISH, SPAWNER_IDS,
  spawnerMobOf, isSpawnerBlock, spawnerIdOfMob, dungeonSpawnerId, // 第10波 刷怪笼（u8 2003-2007）
  LIGHT_WEIGHTED_PLATE, LIGHT_WEIGHTED_PLATE_ON, HEAVY_WEIGHTED_PLATE, HEAVY_WEIGHTED_PLATE_ON,
  isWeightedPlate, isLightWeightedPlate, isHeavyWeightedPlate, weightedPlatePressed, weightedPlateSignal,
  HAY_BLOCK, isHayBlock, HAY_FALL_DAMAGE_FACTOR, // R79 快赢补丁：陷阱箱/测重板/干草块（ext 950-962）
  DEEPSLATE, COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, DEEPSLATE_TILES,
  DEEPSLATE_COAL_ORE, DEEPSLATE_IRON_ORE, DEEPSLATE_COPPER_ORE, DEEPSLATE_GOLD_ORE,
  DEEPSLATE_REDSTONE_ORE, DEEPSLATE_LAPIS_ORE, DEEPSLATE_DIAMOND_ORE, DEEPSLATE_EMERALD_ORE,
  TUFF, CALCITE, RED_SAND, RED_SANDSTONE, SMOOTH_RED_SANDSTONE,
  COARSE_DIRT, PODZOL, MYCELIUM, ROOTED_DIRT, DIRT_PATH, DIRT_PATH_TOP, canPath,
  PRISMARINE_BRICKS, DARK_PRISMARINE, BONE_BLOCK,
  FROGLIGHT_OCHRE, FROGLIGHT_VERDANT, FROGLIGHT_PEARLESCENT,
  NETHER_WART_BLOCK, WARPED_WART_BLOCK, SHROOMLIGHT, BLACKSTONE,
  GEO_CUBE_IDS, isGeoCube, GEO_TRIAD_BASE, GEO_TRIAD_END, GEO_TRIAD_MATERIALS, GEO_TRIAD_IDS,
  geoTriadId, isGeoTriad, isGeoStair, isGeoSlab, isGeoWall, // R81 地质方块批量：本体 33（963-995）+ 三形段 57（1024-1080）
  CONCRETE_POWDER_BASE, CONCRETE_BASE, isConcretePowder, isConcrete, concreteOfPowder, powderOfConcrete, // R82 混凝土/粉末（遇水固化）
  WOOD_BASE, WOOD_FAMILIES, woodId, OAK_STRIPPED, CHERRY_STRIPPED, isWoodAny, isWoodLog, isWoodStripped,
  isWoodPlanks, strippedOf, logOfStripped, woodLogId, WOOD_PLANK_IDS,
  WOOD_TRIAD_MATERIALS, WOOD_TRIAD_IDS, woodTriadId, // 木板三形（1702-1722）
  WHITE_STAINED_PANE, ORANGE_STAINED_PANE, CYAN_STAINED_PANE, LIGHT_BLUE_STAINED_PANE, PURPLE_STAINED_PANE, BLACK_STAINED_PANE, // R82 玻璃板补 6 色
  CANDLE_DYE_BASE, CANDLE_DYE_END, isDyedCandle, candleColorOf, // R82 染色蜡烛 ×16
  BANNER_EXT_BASE, BANNER_EXT_END, BANNER_EXT_COLORS, bannerExtColorOf, // R82 旗帜补 13 色
  BED_EXT_BASE, BED_EXT_END, isExtBed, extBedColorOf, extBedOf, // R82 染色床 ×16（8 ID 编码）
  CORAL_BASE, CORAL_END, CORAL_TYPES, coralId, isCoralAny, isCoralBlock, isCoralPlant, isCoralFan,
  isCoralDead, coralDeadOf, // R82 珊瑚系 5 型 × 6
  SPONGE, WET_SPONGE, isSponge, SPONGE_ABSORB_RADIUS, SPONGE_ABSORB_MAX, // R82 海绵/湿海绵
  CARVED_PUMPKIN, JACK_O_LANTERN, isCarvedPumpkin, isJackOLantern, // R82 南瓜灯/雕刻南瓜
  R82_GRID_IDS, isR82Cube, DYE_COLOR_NAMES, // R82 整格段判别 + 16 色名序（white→black）
  END_STONE, END_PORTAL_TILE, CHORUS_PLANT, isEndStone, isEndPortalTile, isChorusPlant,
  END_CRYSTAL, PURPUR, isEndCrystal, isPurpur, // R53 末地城（水晶/紫珀）
  RED_STAINED_PANE, BEEHIVE, BANNER_RED, BLUE_STAINED_PANE, YELLOW_STAINED_PANE, GREEN_STAINED_PANE,
  BANNER_BLUE, BANNER_WHITE, isBeehive, isBanner, isStainedPane, // R54+R55 农业自动化/建筑装饰
  STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS, STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE,
  STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS, STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ, // R59 楼梯/台阶/墙
  STAIRS_WHITE_TERRACOTTA, SLAB_WHITE_TERRACOTTA, WALL_WHITE_TERRACOTTA, STAIRS_ORANGE_TERRACOTTA, SLAB_ORANGE_TERRACOTTA, WALL_ORANGE_TERRACOTTA,
  STAIRS_RED_TERRACOTTA, SLAB_RED_TERRACOTTA, WALL_RED_TERRACOTTA, STAIRS_BLACK_TERRACOTTA, SLAB_BLACK_TERRACOTTA, WALL_BLACK_TERRACOTTA,
  STAIRS_CYAN_TERRACOTTA, SLAB_CYAN_TERRACOTTA, WALL_CYAN_TERRACOTTA, // R61 染色陶瓦楼梯/台阶/墙 ×5 主色
  STAIRS_ANDESITE, SLAB_ANDESITE, WALL_ANDESITE, STAIRS_DIORITE, SLAB_DIORITE, WALL_DIORITE, STAIRS_GRANITE, SLAB_GRANITE, WALL_GRANITE, // R73 石材楼梯/台阶/墙 ×3（安山岩/闪长岩/花岗岩）
  STAIRS_TILE, SLAB_TILE, WALL_TILE, STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, END_STONE_BRICKS, isEndStoneBrick, // R77 瓷砖（石英砖语义）/海晶石三形 + 末地石砖（整格判别）
  MAGENTA_STAINED_PANE, LIME_STAINED_PANE, PINK_STAINED_PANE, GRAY_STAINED_PANE, LIGHT_GRAY_STAINED_PANE, BROWN_STAINED_PANE, // R61 染色玻璃板扩展
  isStairBlock, isSlabBlock, isWallBlock, isDecoShape, DECO_SHAPE_IDS, // R59/R61 三形判别
  SWEET_BERRY_BUSH, isSweetBerryBush, CACTUS, isCactus, // R67 农业 III：甜浆果丛 / 仙人掌
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS, SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, // R67 装饰 V：黑石家族 + 平滑·切制石族
  R67_CUBE_IDS, isR67Cube, // R67 整格实心 ext 集合与判别
  DAYLIGHT_SENSOR, DAYLIGHT_SENSOR_ON, DAYLIGHT_SENSOR_INV, DAYLIGHT_SENSOR_INV_ON, TARGET_BLOCK, TARGET_BLOCK_ON,
  PISTON_BASE, STICKY_PISTON_BASE, PISTON_HEAD_BASE, PISTON_DIRS, isDaylightSensor, sensorInverted, sensorLit, sensorOf, sensorToggleInverted,
  isTargetBlock, isPiston, isStickyPiston, pistonDir, pistonExtended, pistonId, isPistonHead, pistonHeadDir, pistonHeadId, pistonFacingOf,
  ITEM_FRAME, NOTE_BLOCK, JUKEBOX, SNOW_LAYER,
  TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_WOOD_OPEN, DOOR_IRON, DOOR_IRON_OPEN, isDoor, isIronDoor, doorIronPowered,
  LEVER_ON, BUTTON_WOOD_ON, BUTTON_STONE_ON,
  LEVER_WALL_BASE, BUTTON_WOOD_WALL_BASE, BUTTON_STONE_WALL_BASE, // R57 拉杆/按钮附着方向编码（ext 858-887）
  isLeverWall, isButtonWall, isButtonWoodWall, isButtonStoneWall, isAttachVariant,
  attachVariantId, attachFaceOf, attachVariantOn, attachFaceForDir,
  isButtonWood, isButtonStone, isButtonWoodOn, isButtonStoneOn,
  isRedstoneWire, isRedstoneTorch, isLever, isButton, isRedstoneLamp, isRedstoneDetail, isRedstonePart,
  rsSourcePower, leverToggled, buttonPressed, buttonReleased, lampOf,
  REDSTONE_BLOCK, REPEATER_BASE, REPEATER_END, isRepeater, repeaterDir, repeaterDelay, repeaterOn,
  repeaterId, repeaterCycleDelay, REPEATER_SECONDS_PER_TICK, REPEATER_DIRS, repeaterFacing,
  COMPARATOR_BASE, COMPARATOR_END, isComparator, comparatorDir, comparatorSubtract, comparatorOn,
  comparatorId, comparatorToggleMode, comparatorFacing,
  WOOL_ORANGE, WOOL_YELLOW, WOOL_LIME, WOOL_GREEN, WOOL_CYAN, WOOL_LIGHT_BLUE,
  WOOL_PURPLE, WOOL_MAGENTA, WOOL_PINK, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, WOOL_LIGHT_GRAY,
  CROP_WHEAT, CROP_CARROT, CROP_POTATO, CROP_BEETROOT, CROP_MELON_STEM, CROP_PUMPKIN_STEM, CROP_MAX_STAGE,
  isFarmland, farmlandOf, moistureOf, isWheatCrop, wheatStageOf, wheatOfStage,
  isCarrotCrop, isPotatoCrop, isBeetrootCrop, isMelonStem, isPumpkinStem,
  isCrop, cropKindOf, cropStageOf, cropOfStage, cropMaxStageOf, growthPoints, growthChance,
  EXT_GRID_IDS, EXT_GRID, isExtGridBlock, KERNEL_ID_COUNT,
  // 第16波：细雪 / 考古可疑方块 / 火焰（ext 996-999）
  POWDER_SNOW, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, FIRE_BLOCK,
  isPowderSnow, isSuspiciousBlock, suspiciousRevealedAs, isFireBlock,
  POWDER_FREEZE_DELAY, POWDER_FREEZE_INTERVAL, VOID_DAMAGE, VOID_INTERVAL, VOID_Y,
  W16_GRID_IDS, W16_SOLID_IDS,
  // R92：自然生态补全 / 霜冰 / 试炼密室（ext 256-267）
  LEAVES_SPRUCE, LEAVES_BIRCH, LEAVES_JUNGLE, LEAVES_ACACIA, LEAVES_DARK_OAK, LEAVES_MANGROVE,
  FROSTED_ICE, TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT, VAULT_OPEN, SPAWNER_WITHER,
  W19_GRID_IDS, LEAVES_FAMILY, isLeavesBlock, isTrialSpawner, isVaultBlock,
} from './blocktables';
export {
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE,
  SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE,
  RESPAWN_ANCHOR_BASE, RESPAWN_ANCHOR_END, RESPAWN_ANCHOR_LIT_BASE, respawnAnchorOf, respawnAnchorCharge, isRespawnAnchor,
  SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX, SOUL_TORCH_PZ, SOUL_TORCH_NZ,
  isSoulTorch, soulTorchIdForFace, SOUL_LANTERN, SOUL_FIRE,
  CRIMSON_STEM, WARPED_STEM, CRIMSON_FUNGUS, WARPED_FUNGUS, TWISTING_VINES, WEEPING_VINES,
  NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  NETHER_WART_PLANT_BASE, NETHER_WART_PLANT_END, NETHER_WART_MAX_STAGE,
  netherWartStageOf, isNetherWartPlant, netherWartOfStage,
  POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK,
  NETHER_R83_GRID_IDS, isNetherR83Cube, isR83Plant, isR83AttachedPlant,
  SPAWNER_BLAZE,
} from './blocktables';
/* —— 第15波（交互方块与生长系）：独立导入/导出块，保持既有巨型 import 行零结构改动 —— */
import {
  LADDER_BASE, LADDER_END, isLadder, ladderFaceOf, ladderId, LADDER_DIRS, LADDER_CLIMB_SPEED,
  SIGN_STAND, SIGN_WALL_BASE, SIGN_WALL_END, HANGING_SIGN_CEIL, HANGING_SIGN_WALL_BASE, HANGING_SIGN_WALL_END,
  isSignStand, isSignWall, isHangingSignCeil, isHangingSignWall, isSign, isHangingSign, isAnySign,
  signWallFaceOf, signWallId, hangingSignWallFaceOf, hangingSignWallId, signItemOf, SIGN_LINES, SIGN_LINE_CHARS,
  SLAB_BOTTOM_IDS, TOP_SLAB_BASE, TOP_SLAB_END, isTopSlab, topSlabIdOf, bottomSlabOfTop, isSlabLike,
  BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE, isBarrel, isBlastFurnace, isStonecutter, isFletchingTable, W15_STATION_IDS,
  BUDDING_AMETHYST, AMETHYST_BUD_BASE, AMETHYST_BUD_END, AMETHYST_STAGES, AMETHYST_FACES,
  amethystBudId, isAmethystBud, amethystBudFaceOf, amethystBudStageOf, isAmethystCluster, isBuddingAmethyst,
  AMETHYST_FACE_DIRS, AMETHYST_STAGE_LIGHT, BUDDING_GROWTH_CHANCE,
  DRIPSTONE_BLOCK, DRIPSTONE_POINT_BASE, DRIPSTONE_POINT_END, DRIPSTONE_ITEM, DRIPSTONE_MAX_LENGTH,
  dripstonePointId, isPointedDripstone, dripstoneOrientOf, dripstoneThicknessOf, isStalactite, isStalagmite,
  isStalagmiteTip, dripstoneFallDamage, DRIPSTONE_GROWTH_CHANCE,
  W15_GRID_IDS, isW15Cube, W15_DECO_IDS,
} from './blocktables';
export {
  LADDER_BASE, LADDER_END, isLadder, ladderFaceOf, ladderId, LADDER_DIRS, LADDER_CLIMB_SPEED,
  SIGN_STAND, SIGN_WALL_BASE, SIGN_WALL_END, HANGING_SIGN_CEIL, HANGING_SIGN_WALL_BASE, HANGING_SIGN_WALL_END,
  isSignStand, isSignWall, isHangingSignCeil, isHangingSignWall, isSign, isHangingSign, isAnySign,
  signWallFaceOf, signWallId, hangingSignWallFaceOf, hangingSignWallId, signItemOf, SIGN_LINES, SIGN_LINE_CHARS,
  SLAB_BOTTOM_IDS, TOP_SLAB_BASE, TOP_SLAB_END, isTopSlab, topSlabIdOf, bottomSlabOfTop, isSlabLike,
  BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE, isBarrel, isBlastFurnace, isStonecutter, isFletchingTable, W15_STATION_IDS,
  BUDDING_AMETHYST, AMETHYST_BUD_BASE, AMETHYST_BUD_END, AMETHYST_STAGES, AMETHYST_FACES,
  amethystBudId, isAmethystBud, amethystBudFaceOf, amethystBudStageOf, isAmethystCluster, isBuddingAmethyst,
  AMETHYST_FACE_DIRS, AMETHYST_STAGE_LIGHT, BUDDING_GROWTH_CHANCE,
  DRIPSTONE_BLOCK, DRIPSTONE_POINT_BASE, DRIPSTONE_POINT_END, DRIPSTONE_ITEM, DRIPSTONE_MAX_LENGTH,
  dripstonePointId, isPointedDripstone, dripstoneOrientOf, dripstoneThicknessOf, isStalactite, isStalagmite,
  isStalagmiteTip, dripstoneFallDamage, DRIPSTONE_GROWTH_CHANCE,
  W15_GRID_IDS, isW15Cube, W15_DECO_IDS,
} from './blocktables';
/* —— 第12波（末地深化）：独立导入/导出块，保持既有巨型 import 行零结构改动 —— */
import {
  CHORUS_FLOWER, END_ROD, ENDER_CHEST, END_GATEWAY,
  isChorusFlower, isEndRod, isEnderChest, isEndGateway,
} from './blocktables';
export {
  CHORUS_FLOWER, END_ROD, ENDER_CHEST, END_GATEWAY,
  isChorusFlower, isEndRod, isEnderChest, isEndGateway,
} from './blocktables';


/* ============================================================
   BLOCKS
   方块 ID 由 blocktables.ts 单一权威源提供；本文件只维护运行时语义表。
============================================================ */
export const isTorch = (t: number): boolean => t >= TORCH && t <= TORCH_NZ;
/** 放置熔炉时的朝向 ID：正面（炉口）朝玩家，即视线水平方向的相反侧。 */
export function furnaceFacing(dx: number, dz: number): number {
  if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? FURNACE_NX : FURNACE_PX;
  return dz > 0 ? FURNACE_NZ : FURNACE;
}
// —— 新增方块（只能追加在末尾，不得改动既有 ID）——
// —— 新增方块（只能追加在末尾，不得改动既有 ID；金矿/铜矿/绿宝石矿 + 铜/绿宝石存储块）——
// 注：钻石矿石(19)/金块(32)/钻石块(33) 早已存在，不在此重复定义
export const IT_FLESH = 534, IT_BONE = 535; // 僵尸掉落（腐肉）/ 骷髅掉落（骨头）
// —— 物品（非方块）——
export const IT_SWORD_W = 500, IT_SWORD_S = 501, IT_SWORD_D = 502;
export const IT_PICK_W = 503, IT_PICK_S = 504, IT_PICK_D = 505;
export const IT_HELMET = 506, IT_APPLE = 507;
export const IT_SEEDS = 508, IT_SWORD_G = 509, IT_PICK_G = 510;
export const IT_SWORD_I = 511, IT_PICK_I = 512, IT_AXE_I = 513, IT_AXE_D = 514, IT_SHOVEL_I = 515, IT_SHOVEL_D = 516;
export const IT_BOW = 517;
// —— 扩展物品（按官方 Wiki 分类：食物 / 投掷物 / 材料 / 工具 / 盔甲）——
export const IT_COAL = 518, IT_BREAD = 519, IT_PORKCHOP = 520, IT_STEAK = 521, IT_GAPPLE = 522;
export const IT_CARROT = 523, IT_COD = 524, IT_SNOWBALL = 525, IT_EGG = 526, IT_PEARL = 527;
export const IT_FEATHER = 528, IT_SHEARS = 529, IT_ROD = 530, IT_BUCKET = 531, IT_BUCKET_W = 532, IT_CHESTPLATE = 533;
// —— 熔炉配套物品（铁锭 / 生肉 / 熟鱼 / 木棍；只能追加在末尾）——
export const IT_IRON_INGOT = 536, IT_PORK_RAW = 537, IT_BEEF_RAW = 538, IT_COD_COOKED = 539, IT_STICK = 540;
// —— 矿物材料 / 新工具（只能追加在末尾）——
export const IT_GOLD_INGOT = 541, IT_DIAMOND = 542, IT_COPPER_INGOT = 543, IT_EMERALD = 544;
export const IT_SHOVEL_W = 545, IT_SHOVEL_S = 546, IT_SHOVEL_G = 547, IT_AXE_G = 548;
export const IT_RAW_IRON = 549, IT_RAW_GOLD = 550, IT_RAW_COPPER = 551;
export const IT_WHEAT = 552, IT_FLINT = 553, IT_GLOWSTONE_DUST = 554, IT_BOOK = 555;
export const IT_STRING = 556, IT_ARROW = 557;
// —— 农业物品（木锄 / 骨粉 / 马铃薯系列；只能追加在末尾）——
export const IT_HOE_W = 558, IT_BONE_MEAL = 559;
export const IT_POTATO = 560, IT_BAKED_POTATO = 561, IT_POISONOUS_POTATO = 562;
// —— 生物掉落物品（皮革 / 羊肉 / 鸡肉；只能追加在末尾）——
export const IT_LEATHER = 563, IT_MUTTON_RAW = 564, IT_MUTTON_COOKED = 565;
export const IT_CHICKEN_RAW = 566, IT_CHICKEN_COOKED = 567;
// —— 附魔材料（青金石；只能追加在末尾）——
export const IT_LAPIS = 582;
// —— 附魔书（铁砧应用；Day3；只能追加在末尾）——
export const IT_ENCH_BOOK = 583;
// —— Day8 新作物链物品（只能追加在末尾）——
// 任务原计划 IT_SUGAR=256..IT_PUMPKIN_SEEDS=262，但 260-262 已被 Day9 染料占用
// （IT_DYE_RED/ORANGE/YELLOW=260/261/262，同一 ITEMS 注册表会静默覆盖）；256-259 虽空闲，
// 但七件物品拆两个号段反增漂移风险——统一顺延到染料之后 275-281（连续、零碰撞）：
// IT_SUGAR=275 糖（甘蔗 1:1）/ IT_PAPER=276 纸（甘蔗×3 横排 → 3）/ IT_BEETROOT=277 甜菜根（食物）
// IT_BEETROOT_SEEDS=278 / IT_MELON_SLICE=279 西瓜片（食物 2/1.2）/ IT_MELON_SEEDS=280 / IT_PUMPKIN_SEEDS=281
export const IT_SUGAR = 275, IT_PAPER = 276, IT_BEETROOT = 277;
export const IT_BEETROOT_SEEDS = 278, IT_MELON_SLICE = 279, IT_MELON_SEEDS = 280, IT_PUMPKIN_SEEDS = 281;
// —— 染料（Day9；白=骨粉 IT_BONE_MEAL、蓝=IT_DYE_BLUE 由青金石合成；只能追加在末尾）——
export const IT_DYE_RED = 260, IT_DYE_ORANGE = 261, IT_DYE_YELLOW = 262, IT_DYE_LIME = 263, IT_DYE_GREEN = 264;
export const IT_DYE_CYAN = 265, IT_DYE_LIGHT_BLUE = 266, IT_DYE_PURPLE = 267, IT_DYE_MAGENTA = 268;
export const IT_DYE_PINK = 269, IT_DYE_BROWN = 270, IT_DYE_BLACK = 271, IT_DYE_GRAY = 272;
export const IT_DYE_LIGHT_GRAY = 273, IT_DYE_BLUE = 274;
// —— 红石（Day11；红石粉暂为创造库来源，无红石矿石）——
export const IT_REDSTONE = 282;
// —— Day14 苦力怕掉落 ——
export const IT_GUNPOWDER = 283;
// —— Day16/25：唱片与食物深度物品（只能追加在末尾）——
export const IT_DISC = 284;
export const IT_MUSHROOM_STEW = 285, IT_CAKE = 286, IT_PUMPKIN_PIE = 287, IT_BEETROOT_SOUP = 288, IT_GOLDEN_CARROT = 289;
// —— 第二轮批 F（Day34-35/38）：药水链与鞍（只能追加在末尾）——
export const IT_GLASS_BOTTLE = 290, IT_WATER_BOTTLE = 291;
export const IT_POTION_HEAL = 292, IT_POTION_REGEN = 293, IT_POTION_SPEED = 294, IT_POTION_STRENGTH = 295;
export const IT_SPLASH_POISON = 296;
export const IT_SADDLE = 301;
// —— D62 酿造链物品（只能追加在末尾）——
// 下界疣/烈焰粉：本项目无下界维度，来源为女巫掉落（边界，见 alignment）；烈焰粉兼作酿造台燃料。
export const IT_NETHER_WART = 305, IT_BLAZE_POWDER = 306;
export const IT_POTION_AWKWARD = 307, IT_POTION_POISON = 308;
// —— 第三轮 30 天（D63+）：战斗/生物/生活新物品（只能追加在末尾）——
// 盾牌（官方耐久 336）/ 拴绳（无栅栏方块，拴点用任意实心方块，边界）/ 奶桶（清除状态效果，官方 Milk）；
// 蜘蛛眼（蜘蛛掉落 + 官方剧毒酿造材料，替代 D62 的腐肉边界）/ 发酵蜘蛛眼（酿造修饰，替代配方见 crafting）。
// 画（Painting）：贴墙平面实体（painting.ts），不占方块 ID，物品只用于放置。
export const IT_SHIELD = 309, IT_LEAD = 310, IT_MILK_BUCKET = 311;
/** R10-G D299 蜂蜜瓶（官方 Honey Bottle：饮用 6 饥饿 + 清除中毒；本项目唯一来源 = 蜜蜂掉落——边界：官方来自蜂巢）。 */
export const IT_HONEY_BOTTLE = 423;
/** R12-A（D343）粘液球（官方 Slimeball：史莱姆掉落）。 */
export const IT_SLIME_BALL = 424;
/** R13-F（D395）第二张唱片「cat」（官方 Cat：骷髅箭杀苦力怕掉落二选一近似）。 */
export const IT_DISC_CAT = 425;
/** R14-A（D411）盔甲架物品（官方 Armor Stand：右键放置为静态实体；本项目不展示盔甲——边界）。 */
export const IT_ARMOR_STAND = 426;
export const IT_SPIDER_EYE = 312, IT_FERMENTED_SPIDER_EYE = 313;
export const IT_PAINTING = 316; // 画（官方 Painting：8 木棍 + 1 羊毛；贴墙 1×1/2×1/1×2/2×2）
export const IT_POTION_WEAKNESS = 315; // 虚弱药水（D74 酿造 II：粗制 + 发酵蜘蛛眼；近战伤害 −4，边界见 alignment）
// —— D89 药水修饰（官方 Potion「Modifiers」：红石粉延长时长、荧石粉增强等级；两者互斥）——
// 长效（Extended，官方表内「+」号药水的 8⁄3 倍时长）与强效（Enhanced，等级 +1、时长减半）各 5 种。
export const IT_POTION_SPEED_EXT = 317, IT_POTION_STRENGTH_EXT = 318, IT_POTION_REGEN_EXT = 319;
export const IT_POTION_POISON_EXT = 320, IT_POTION_WEAKNESS_EXT = 321;
export const IT_POTION_HEAL_II = 322, IT_POTION_SPEED_II = 323, IT_POTION_STRENGTH_II = 324;
export const IT_POTION_REGEN_II = 325, IT_POTION_POISON_II = 326;
// —— D89 弩 + 绊线钩（官方 Crossbow / Tripwire Hook；弩耐久 465、蓄力 1.25s）——
// 绊线钩本批只做「物品 + 配方」（官方是方块，绊线电路未实现 —— 边界见 docs/minecraft-alignment.md）。
export const IT_CROSSBOW = 327, IT_TRIPWIRE_HOOK = 328;
// —— D93 酿造 III（官方 Splash Potion 全链）+ 烟花火箭（官方 Firework Rocket）——
// 喷溅版与对应饮用型同效果（官方 Splash 页效果表）；喷溅剧毒走修饰链（延长/强效），
// 喷溅虚弱可延长不可增强（与饮用型同边界）。喷溅型不可饮用（官方只能投掷）。
export const IT_SPLASH_SPEED = 329, IT_SPLASH_HEAL = 330, IT_SPLASH_REGEN = 331, IT_SPLASH_STRENGTH = 332;
export const IT_SPLASH_WEAKNESS = 333, IT_SPLASH_POISON_EXT = 334, IT_SPLASH_POISON_II = 335, IT_SPLASH_WEAKNESS_EXT = 336;
export const IT_FIREWORK_ROCKET = 337; // 烟花火箭：纸 + 火药合成；右键垂直发射 + 弩弹药（D94）
// —— D103 喷溅链路修正（官方 Splash Potion：修饰只在饮用型阶段做，再 + 火药转喷溅）——
// 补齐 7 个缺失的喷溅变体，使 16 种饮用型药水与喷溅型一一对应；喷溅时长与饮用型一致。
export const IT_SPLASH_SPEED_EXT = 338, IT_SPLASH_STRENGTH_EXT = 339, IT_SPLASH_REGEN_EXT = 340;
export const IT_SPLASH_HEAL_II = 341, IT_SPLASH_SPEED_II = 342, IT_SPLASH_STRENGTH_II = 343, IT_SPLASH_REGEN_II = 344;
// —— 第四轮批次 A（D104-108）：战斗与装备 ——
export const IT_TRIDENT = 345; // 三叉戟（官方 Trident：近战/投掷 8 伤害、忠诚可回收；本项目来源 = 钓鱼宝藏池 + 创造库，边界：无溺水尸）
export const IT_FLINT_AND_STEEL = 346; // 打火石（官方 Flint and Steel：燧石+铁锭；右键点燃生物 / 激活 TNT）
export const IT_ENCH_GOLDEN_APPLE = 347; // 附魔金苹果（官方 Enchanted Golden Apple：金块×8 环绕金苹果）
// —— D106 药水箭（官方 Tipped Arrow；本项目按 Bedrock 口径：箭 + 任意喷溅药水 → 8 支）——
// 16 变体与 16 种喷溅一一对应（ID 连续段 348-363），效果/颜色复制对应喷溅药水；命中生物按效果结算。
export const IT_TIPPED_HEAL = 348, IT_TIPPED_SPEED = 349, IT_TIPPED_STRENGTH = 350, IT_TIPPED_REGEN = 351, IT_TIPPED_POISON = 352, IT_TIPPED_WEAKNESS = 353;
export const IT_TIPPED_SPEED_EXT = 354, IT_TIPPED_STRENGTH_EXT = 355, IT_TIPPED_REGEN_EXT = 356, IT_TIPPED_POISON_EXT = 357, IT_TIPPED_WEAKNESS_EXT = 358;
export const IT_TIPPED_HEAL_II = 359, IT_TIPPED_SPEED_II = 360, IT_TIPPED_STRENGTH_II = 361, IT_TIPPED_REGEN_II = 362, IT_TIPPED_POISON_II = 363;
export const IT_EXP_BOTTLE = 364; // 经验瓶（D113，官方 Bottle o' Enchanting：投掷落地 3-11 经验；无合成，创造库/战利品来源）
// —— 第四轮批次 C（D114-118）：世界与配方官方化 ——
export const IT_GOLD_NUGGET = 365;      // 金粒（官方 Gold Nugget：金锭 ⇄ 9 金粒；金胡萝卜/闪烁西瓜的官方材料）
export const IT_GLISTERING_MELON = 366; // 闪烁的西瓜片（官方 Glistering Melon：西瓜片+8金粒；治疗药水官方酿造原料）
export const IT_EXPLORER_MAP = 367;     // 探险家地图（官方 Explorer Map 替代：制图师交易获得；右键定位最近结构并加地图标记）
// —— D126 烟花飞行层级（官方：火药 1-3 = 飞行时长 1.6/2.4/3.2s，弩弹 AoE 5/7/9）——
export const IT_FIREWORK_2 = 368, IT_FIREWORK_3 = 369;
// —— 第五轮批次 G（D135-136）：兔子链（官方 Rabbit：hide 0-1 / foot 10% / 生兔肉 0-1）——
export const IT_RABBIT_HIDE = 370, IT_RABBIT_FOOT = 371, IT_RABBIT_RAW = 372, IT_RABBIT_COOKED = 373;
export const IT_PHANTOM_MEMBRANE = 374; // 幻翼膜（D143，官方 Phantom Drops 0-1；修复鞘翅/缓降酿造不在本项目范围，收藏品边界）
// —— R6-D（D182/183）：指南针/时钟（官方 Compass/Clock；Librarian Expert 出售，配方见 crafting）——
export const IT_COMPASS = 375, IT_CLOCK = 376;
// —— R7-A（D193–198）：钓鱼四鱼 + 水肺/夜视药水链（时长 2026-11 wiki /w/Potion 对拍）——
export const IT_SALMON = 377, IT_SALMON_COOKED = 378, IT_PUFFERFISH = 379, IT_TROPICAL_FISH = 380;
export const IT_POTION_WATER_BREATHING = 381, IT_POTION_WATER_BREATHING_EXT = 382;
export const IT_POTION_NIGHT_VISION = 383, IT_POTION_NIGHT_VISION_EXT = 384;
export const IT_SPLASH_WATER_BREATHING = 385, IT_SPLASH_WATER_BREATHING_EXT = 386;
export const IT_SPLASH_NIGHT_VISION = 387, IT_SPLASH_NIGHT_VISION_EXT = 388;
// —— R7-B（D199–204）：药水扩展 II（缓降/跳跃/隐身/伤害/缓慢；官方腐化链 + 修饰）——
export const IT_POTION_SLOW_FALLING = 389, IT_POTION_SLOW_FALLING_EXT = 390;
export const IT_POTION_LEAPING = 391, IT_POTION_LEAPING_EXT = 392, IT_POTION_LEAPING_II = 393;
export const IT_POTION_INVIS = 394, IT_POTION_INVIS_EXT = 395;
export const IT_POTION_HARMING = 396, IT_POTION_HARMING_II = 397;
export const IT_POTION_SLOWNESS = 398, IT_POTION_SLOWNESS_EXT = 399, IT_POTION_SLOWNESS_IV = 400;
export const IT_SPLASH_SLOW_FALLING = 401, IT_SPLASH_SLOW_FALLING_EXT = 402;
export const IT_SPLASH_LEAPING = 403, IT_SPLASH_LEAPING_EXT = 404, IT_SPLASH_LEAPING_II = 405;
export const IT_SPLASH_INVIS = 406, IT_SPLASH_INVIS_EXT = 407;
export const IT_SPLASH_HARMING = 408, IT_SPLASH_HARMING_II = 409;
export const IT_SPLASH_SLOWNESS = 410, IT_SPLASH_SLOWNESS_EXT = 411, IT_SPLASH_SLOWNESS_IV = 412;
// —— R7-C（D205/206）：墨囊（官方 Ink Sac；鱿鱼 1-3 掉落，合成 → 黑染料）——
export const IT_INK_SAC = 413;
// —— R9-F（D267）：缓慢药水箭（官方 Stray 射缓速箭；TIPPED_OF_SPLASH 补齐缓慢三档）——
export const IT_TIPPED_SLOWNESS = 414, IT_TIPPED_SLOWNESS_EXT = 415, IT_TIPPED_SLOWNESS_IV = 416;
// —— 护甲（皮革 / 铁 / 金 / 钻石；铁头盔 106 与铁胸甲 133 早已存在，此处补齐其余；只能追加在末尾）——
export const IT_LEATHER_HELMET = 568, IT_LEATHER_CHESTPLATE = 569, IT_LEATHER_LEGGINGS = 570, IT_LEATHER_BOOTS = 571;
export const IT_IRON_LEGGINGS = 572, IT_IRON_BOOTS = 573;
export const IT_GOLD_HELMET = 574, IT_GOLD_CHESTPLATE = 575, IT_GOLD_LEGGINGS = 576, IT_GOLD_BOOTS = 577;
export const IT_DIAMOND_HELMET = 578, IT_DIAMOND_CHESTPLATE = 579, IT_DIAMOND_LEGGINGS = 580, IT_DIAMOND_BOOTS = 581;
/** D433 红石中继器物品（官方 Redstone Repeater：石头×3 + 红石火把 + 红石粉；破坏掉自身）。 */
export const IT_REPEATER = 584;
/** D434 红石比较器物品（官方 Redstone Comparator：红石火把×3 + 下界石英 + 石头×3；破坏掉自身）。 */
export const IT_COMPARATOR = 585;
/** D472 矿车物品（官方 Minecart：铁锭×5 U 形 → 1；对铁轨右键放置为实体）。 */
export const IT_MINECART = 586;
/** D493 不死图腾（官方 Totem of Undying：唤魔者必掉；副手持有效果见 R19）。 */
export const IT_TOTEM = 587;
/** D532 紫水晶碎片（官方 Amethyst Shard：紫水晶块掉 4——mining 分支；本项目 drop 直落碎片，边界）。 */
export const IT_AMETHYST_SHARD = 588;
/** D571 曲奇（官方 Cookie：小麦×2 + 可可豆×2 → 8；食物 2/0.4——可可豆暂缺以小麦替代，边界）。 */
export const IT_COOKIE = 589;
/** D583 末影之眼（官方 Eye of Ender：末影珍珠 + 烈焰粉 → 可投掷定位要塞传送门）。
 *  **D613 P0 修正**：原值 590 与扩展方块段 `RAIL_X = 590` 撞号（物品与方块共用数字空间，
 *  `nameOf` 优先取 ITEMS → 铁轨在背包里显示成「末影之眼」，破坏铁轨也掉出末影之眼）。
 *  改到 500 段之后的第一个空号 427；ext 方块段 590+ 保持不动（改方块段会破坏已存在的存档区块编辑）。 */
export const IT_ENDER_EYE = 427;
/** R52 紫颂果（官方 Chorus Fruit：末地紫颂植物掉落，食物 4/2.4——teleport 语义简化为纯食物，边界）。
 *  号段核对：427（IT_ENDER_EYE）之后首个空号；BLOCKS/ITEMS 全库 rg 确认 428 无占用。 */
export const IT_CHORUS_FRUIT = 428;
/** R53 鞘翅（官方 Elytra：胸槽装备、滑翔——本项目简化口径见 fx.ts 滑翔分支）。
 *  号段核对：428（IT_CHORUS_FRUIT）之后首个空号；BLOCKS/ITEMS 全库 rg 确认 429 无占用。
 *  kind 'chestplate' + armor 0 → armorSlotOf 命中胸槽（armor.ts 既有装备 UI 直接可用，
 *  官方护甲值 0 一致）；获取途径 = 末地城潜影贝掉落（crafting.ts/creative.ts 白名单外，无配方/创造页——边界）。 */
export const IT_ELYTRA = 429;
/** 第12波 爆裂紫颂果（官方 Popped Chorus Fruit：紫颂果熔炼产物；末地烛 / 紫珀块材料）。
 *  号段核对：1610-1899 为空闲段（第15波占用 1610-1699，1800-1803 为本波方块段）；
 *  取高位 1810 避开同批伙伴的低位取号，BLOCKS/ITEMS 全库 rg 确认 1810 无占用。 */
export const IT_POPPED_CHORUS_FRUIT = 1810;
/** 第18波 不祥旗帜（官方 Ominous Banner：袭击队长掉落、不可合成、堆叠 16）。
 *  号段核对：1810 之后的高位空闲段；BLOCKS/ITEMS 全库 rg 确认 1811 无占用。 */
export const IT_OMINOUS_BANNER = 1811;
/* —— 遗留边界补齐（2026-11-22）：铁链 / 蜜脾 / 铁粒 / 火焰弹 / 干燥恶魂 ——
 * 号段 1840-1844：1812-1899 空闲段（1810/1811 已占；全库 rg 确认 1840-1844 无方块/物品条目）。
 * 铁链供悬挂式告示牌配方；蜜脾供蜡烛基础配方；铁粒/火焰弹/干燥恶魂为官方以物易物表条目。 */
export const IT_CHAIN = 1840, IT_HONEYCOMB = 1841, IT_IRON_NUGGET = 1842;
export const IT_FIRE_CHARGE = 1843, IT_DRIED_GHAST = 1844;
/** R92 试炼钥匙（官方 Trial Key：开启宝库；/w/Trial_Key）。
 *  号段核对：1845 为 1840-1844 之后首个空号（运行期 BLOCKS/ITEMS 全库确认无占用）。 */
export const IT_TRIAL_KEY = 1845;
/** R67 甜浆果（官方 Sweet Berries：食物 2/0.4 + 可种植甜浆果丛，/w/Sweet_Berries）。
 *  号段核对：429（IT_ELYTRA）之后首个空号；BLOCKS/ITEMS 全库 rg 确认 430 无占用
 *  （500+ 为工具/护甲段、590-603 为铁轨方块段——物品与方块共用数字空间，nameOf 优先 ITEMS）。 */
export const IT_SWEET_BERRIES = 430;
/** R79 碗（官方 Bowl：3 木板 V 形 → 4；汤类容器——甜菜汤配方 + 蘑菇煲/甜菜汤饮用返还空碗）。
 *  号段核对：430（IT_SWEET_BERRIES）之后首个空号；BLOCKS/ITEMS 全库 rg 确认 431 无占用。 */
export const IT_BOWL = 431;
/* —— R80 生物点亮与繁殖接线：命名牌 / 绯红·诡异菌（下界繁殖食材）/ 刷怪蛋 —— */
/** R80 命名牌（官方 Name Tag：右键生物命名；命名后免 despawn——本项目无铁砧改名，右键直接
 *  弹命名输入条。名字随存档持久化（flags bit13 + 行尾 name 槽，见 mob_save/types/savedata）。 */
export const IT_NAME_TAG = 432;
/** R80 绯红菌 / 诡异菌（官方 Crimson/Warped Fungus）：疣猪兽/炽足兽的繁殖食材。
 *  本项目无菌类方块与自然获取（R78 只登记了菌岩地表），创造库直取（同 BANNER 先例边界）。 */
export const IT_CRIMSON_FUNGUS = 433;
export const IT_WARPED_FUNGUS = 434;
/* —— R86 第8波「驯服、骑乘与装备扩展」物品段 1422-1442（1421 之后连续空闲；
 *  BLOCKS/ITEMS 全库 rg 确认 1422-1447 无占用）——
 *  刷怪蛋扩展 3（骆驼/鹦鹉/豹猫——官方蛋；骡为杂交产物无蛋）、
 *  马铠 5 材质（皮革/铜/铁/金/钻石；官方无耐久、护甲点 3/4/5/7/11）、
 *  锁链盔甲 4（官方不可合成，护甲点 2/5/4/1、耐久 165/240/225/195）、
 *  铜质装备 9（官方 Copper Age：剑 5 伤 / 镐 3 伤 速 5 / 斧 9 伤 / 锹 3.5 / 锄 1；护甲 2/4/3/1）。
 *  常量必须先于 SPAWN_EGGS 求值（扩展蛋表引用这些 ID）。 */
export const IT_SPAWN_EGG_CAMEL = 1422, IT_SPAWN_EGG_PARROT = 1423, IT_SPAWN_EGG_OCELOT = 1424;
export const IT_HORSE_ARMOR_LEATHER = 1425, IT_HORSE_ARMOR_COPPER = 1426, IT_HORSE_ARMOR_IRON = 1427;
export const IT_HORSE_ARMOR_GOLD = 1428, IT_HORSE_ARMOR_DIAMOND = 1429;
export const IT_CHAINMAIL_HELMET = 1430, IT_CHAINMAIL_CHESTPLATE = 1431, IT_CHAINMAIL_LEGGINGS = 1432, IT_CHAINMAIL_BOOTS = 1433;
export const IT_SWORD_C = 1434, IT_PICK_C = 1435, IT_AXE_C = 1436, IT_SHOVEL_C = 1437, IT_HOE_C = 1438;
export const IT_COPPER_HELMET = 1439, IT_COPPER_CHESTPLATE = 1440, IT_COPPER_LEGGINGS = 1441, IT_COPPER_BOOTS = 1442;
/** R80 刷怪蛋段：435 起连续登记（SPAWN_EGGS 表驱动循环注册，见下）。
 *  号段核对：434（IT_WARPED_FUNGUS）之后首个空号；BLOCKS/ITEMS 全库 rg 确认 435-486 无占用。 */
export const IT_SPAWN_EGG_BASE = 435;
/** 刷怪蛋定义：mob = spawnMobAt 类型键；col/col2 = 蛋体/斑点程序化配色（官方贴图未下载，
 *  按各生物主色/副色近似——本项目无官方资源包的既有边界）。 */
export interface SpawnEggDef { mob: string; zh: string; en: string; col: number; col2: number }
/** 全部可自然生成/已注册的非载具非 Boss 生物各一枚刷怪蛋（52 枚 = 435..486 连续段）；
 *  boat/minecart/armorstand（载具与装饰件）、dragon/wither（Boss 无官方蛋）不在表内。 */
export const SPAWN_EGGS: readonly SpawnEggDef[] = [
  { mob: 'zombie', zh: '僵尸', en: 'Zombie', col: 0x00afaf, col2: 0x799c65 },
  { mob: 'husk', zh: '尸壳', en: 'Husk', col: 0xc8b068, col2: 0x96703c },
  { mob: 'drowned', zh: '溺尸', en: 'Drowned', col: 0x3a8a72, col2: 0x124a3c },
  { mob: 'skeleton', zh: '骷髅', en: 'Skeleton', col: 0xc8c8c8, col2: 0x494949 },
  { mob: 'stray', zh: '流浪者', en: 'Stray', col: 0x8ab6d9, col2: 0x5a7a94 },
  { mob: 'wither_skeleton', zh: '凋灵骷髅', en: 'Wither Skeleton', col: 0x3a3a3a, col2: 0x6a6a6a },
  { mob: 'creeper', zh: '苦力怕', en: 'Creeper', col: 0x58b452, col2: 0x0c100c },
  { mob: 'spider', zh: '蜘蛛', en: 'Spider', col: 0x342329, col2: 0x8a4a4a },
  { mob: 'witch', zh: '女巫', en: 'Witch', col: 0x5a3a6a, col2: 0xc8a878 },
  { mob: 'phantom', zh: '幻翼', en: 'Phantom', col: 0x4a5a6a, col2: 0x7ac14a },
  { mob: 'pillager', zh: '掠夺者', en: 'Pillager', col: 0x5a5a52, col2: 0xb0a090 },
  { mob: 'vindicator', zh: '卫道士', en: 'Vindicator', col: 0x9aa2ac, col2: 0x8a929c },
  { mob: 'evoker', zh: '唤魔者', en: 'Evoker', col: 0x6a6a72, col2: 0xa8a8b0 },
  { mob: 'vex', zh: '恼鬼', en: 'Vex', col: 0x9a9ab2, col2: 0xd8d8e8 },
  { mob: 'slime', zh: '史莱姆', en: 'Slime', col: 0x5fae52, col2: 0x4a8a40 },
  { mob: 'magma_cube', zh: '岩浆怪', en: 'Magma Cube', col: 0x8e2b18, col2: 0xff7b1a },
  { mob: 'guardian', zh: '守卫者', en: 'Guardian', col: 0x5a8d7a, col2: 0xe8a13a },
  { mob: 'shulker', zh: '潜影贝', en: 'Shulker', col: 0xa876b8, col2: 0xdcc48a },
  { mob: 'enderman', zh: '末影人', en: 'Enderman', col: 0x1a1a24, col2: 0xc84ad8 },
  { mob: 'ghast', zh: '恶魂', en: 'Ghast', col: 0xececec, col2: 0x3a2828 },
  { mob: 'blaze', zh: '烈焰人', en: 'Blaze', col: 0xd8a020, col2: 0x8a6a10 },
  { mob: 'hoglin', zh: '疣猪兽', en: 'Hoglin', col: 0xa05a3a, col2: 0xe8d8c0 },
  { mob: 'zombified_piglin', zh: '僵尸猪灵', en: 'Zombified Piglin', col: 0xc888a0, col2: 0x5a8a4a },
  { mob: 'strider', zh: '炽足兽', en: 'Strider', col: 0x9a3030, col2: 0xe8c0c0 },
  { mob: 'squid', zh: '鱿鱼', en: 'Squid', col: 0x4a6a8a, col2: 0x18222e },
  { mob: 'glow_squid', zh: '发光鱿鱼', en: 'Glow Squid', col: 0x1e3a5c, col2: 0x5fd7e8 },
  { mob: 'cod', zh: '鳕鱼', en: 'Cod', col: 0x8aa8c8, col2: 0x2a3a4a },
  { mob: 'salmon', zh: '鲑鱼', en: 'Salmon', col: 0xb44a3a, col2: 0x7a2a1a },
  { mob: 'pufferfish', zh: '河豚', en: 'Pufferfish', col: 0xe8c04a, col2: 0xa8842a },
  { mob: 'tropicalfish', zh: '热带鱼', en: 'Tropical Fish', col: 0x5ac8c8, col2: 0xe8d05a },
  { mob: 'dolphin', zh: '海豚', en: 'Dolphin', col: 0x5a7a8a, col2: 0xe0e8ec },
  { mob: 'sea_turtle', zh: '海龟', en: 'Sea Turtle', col: 0x3e8e5a, col2: 0xc8d8a0 },
  { mob: 'bat', zh: '蝙蝠', en: 'Bat', col: 0x4a3a34, col2: 0x6b5548 },
  { mob: 'bee', zh: '蜜蜂', en: 'Bee', col: 0xe8b83a, col2: 0x3a3226 },
  { mob: 'fox', zh: '狐狸', en: 'Fox', col: 0xd07830, col2: 0xf0f0ec },
  { mob: 'wolf', zh: '狼', en: 'Wolf', col: 0xb4b4b4, col2: 0x3a3a3a },
  { mob: 'cat', zh: '猫', en: 'Cat', col: 0x8a5a2a, col2: 0x4ac14a },
  { mob: 'cow', zh: '牛', en: 'Cow', col: 0x6b4a33, col2: 0xe8e4dc },
  { mob: 'mooshroom', zh: '哞菇', en: 'Mooshroom', col: 0xa30e0e, col2: 0xe8e0d8 },
  { mob: 'pig', zh: '猪', en: 'Pig', col: 0xeb9c9c, col2: 0xd88181 },
  { mob: 'sheep', zh: '羊', en: 'Sheep', col: 0xe6e6e6, col2: 0xc8b8a8 },
  { mob: 'chicken', zh: '鸡', en: 'Chicken', col: 0xececec, col2: 0xe8b83a },
  { mob: 'rabbit', zh: '兔子', en: 'Rabbit', col: 0x9a7a58, col2: 0xe8e2d8 },
  { mob: 'horse', zh: '马', en: 'Horse', col: 0xa8743a, col2: 0x4a3520 },
  { mob: 'donkey', zh: '驴', en: 'Donkey', col: 0x8a8a84, col2: 0x5a5a56 },
  { mob: 'skeleton_horse', zh: '骷髅马', en: 'Skeleton Horse', col: 0xb8b8b0, col2: 0x8e8e88 },
  { mob: 'llama', zh: '羊驼', en: 'Llama', col: 0xd8c8a8, col2: 0x9a7a50 },
  { mob: 'villager', zh: '村民', en: 'Villager', col: 0x7a5b3a, col2: 0xc8a080 },
  { mob: 'wanderer', zh: '流浪商人', en: 'Wandering Trader', col: 0x6a8ab8, col2: 0xc8a080 },
  { mob: 'snowgolem', zh: '雪傀儡', en: 'Snow Golem', col: 0xf0f6f8, col2: 0xd88a2a },
  { mob: 'irongolem', zh: '铁傀儡', en: 'Iron Golem', col: 0xb8b8b4, col2: 0xc8a84a },
  { mob: 'polar_bear', zh: '北极熊', en: 'Polar Bear', col: 0xe8e8ec, col2: 0x1a1a20 },
];
/** R86 第8波刷怪蛋扩展（435-486 连续段之后无法续接——487 起为第6波物品；单独号段 1422-1424）。 */
// 第9波刷怪蛋常量必须先于 SPAWN_EGG_EXTRA 求值（表内 id 引用；此前声明在物品段导致 TDZ）
export const IT_SPAWN_EGG_GOAT = 1443, IT_SPAWN_EGG_AXOLOTL = 1444, IT_SPAWN_EGG_PANDA = 1445;
export const IT_SPAWN_EGG_FROG = 1446, IT_SPAWN_EGG_TADPOLE = 1447, IT_SPAWN_EGG_SNIFFER = 1448;
export const IT_SPAWN_EGG_ARMADILLO = 1449;
/** 第10波刷怪蛋段 1600-1605（1464 与 1500-1535 之后的高位空闲号段；六种未实现敌对生物补全）。 */
export const IT_SPAWN_EGG_ELDER_GUARDIAN = 1600, IT_SPAWN_EGG_CAVE_SPIDER = 1601;
export const IT_SPAWN_EGG_SILVERFISH = 1602, IT_SPAWN_EGG_ENDERMITE = 1603;
export const IT_SPAWN_EGG_ILLUSIONER = 1604, IT_SPAWN_EGG_GIANT = 1605;
/** R83 下界深化物品段 1606-1609（1600-1605 之后连续空闲；≤ MAX_SLOT_ID 2047）：
 *  1606 下界石英 / 1607 猪灵刷怪蛋 / 1608 猪灵蛮兵刷怪蛋 / 1609 下界砖（炉方材料）。 */
export const IT_QUARTZ = 1606, IT_SPAWN_EGG_PIGLIN = 1607, IT_SPAWN_EGG_PIGLIN_BRUTE = 1608;
export const IT_NETHER_BRICK = 1609;
/* 第16波（2026-11-21）探索/考古/重锤物品段 1590-1595（1500-1599 空闲段高位取号，避开同批
 * 村民经济伙伴可能取用的 1450-1489；全库 rg 确认 1590-1599 无方块/物品条目，≤ MAX_SLOT_ID 2047）：
 *   刷子（考古）/ 重锤（试炼密室）/ 海洋·林地探险家地图 / 重核 / 陶片。 */
export const IT_BRUSH = 1590, IT_MACE = 1591, IT_OCEAN_EXPLORER_MAP = 1592, IT_WOODLAND_EXPLORER_MAP = 1593;
export const IT_HEAVY_CORE = 1594, IT_POTTERY_SHERD = 1595;
export const SPAWN_EGG_EXTRA: ReadonlyArray<SpawnEggDef & { id: number }> = [
  { mob: 'camel', zh: '骆驼', en: 'Camel', col: 0xd8b878, col2: 0x8a6a3a, id: IT_SPAWN_EGG_CAMEL },
  { mob: 'parrot', zh: '鹦鹉', en: 'Parrot', col: 0x3ac14a, col2: 0xd8c838, id: IT_SPAWN_EGG_PARROT },
  { mob: 'ocelot', zh: '豹猫', en: 'Ocelot', col: 0xe8c860, col2: 0x6a4a20, id: IT_SPAWN_EGG_OCELOT },
  // 第9波：7 枚新生物蛋（1443-1449；与 R86 扩展同表驱动）
  { mob: 'goat', zh: '山羊', en: 'Goat', col: 0xc8b8a0, col2: 0x6a5a48, id: IT_SPAWN_EGG_GOAT },
  { mob: 'axolotl', zh: '美西螈', en: 'Axolotl', col: 0xf0a0b8, col2: 0xe86a96, id: IT_SPAWN_EGG_AXOLOTL },
  { mob: 'panda', zh: '熊猫', en: 'Panda', col: 0xe8e8e8, col2: 0x2a2a2e, id: IT_SPAWN_EGG_PANDA },
  { mob: 'frog', zh: '青蛙', en: 'Frog', col: 0xe08a3a, col2: 0x3a5a2a, id: IT_SPAWN_EGG_FROG },
  { mob: 'tadpole', zh: '蝌蚪', en: 'Tadpole', col: 0x4a5a3a, col2: 0x1e2a1a, id: IT_SPAWN_EGG_TADPOLE },
  { mob: 'sniffer', zh: '嗅探兽', en: 'Sniffer', col: 0x6a8a5a, col2: 0x3a4a30, id: IT_SPAWN_EGG_SNIFFER },
  { mob: 'armadillo', zh: '犰狳', en: 'Armadillo', col: 0x9a7a5a, col2: 0x5a4430, id: IT_SPAWN_EGG_ARMADILLO },
  // 第10波：六种未实现敌对生物补全蛋（1600-1605；官方 Illusioner/Giant 无自然生成，仅创造/命令）
  { mob: 'elder_guardian', zh: '远古守卫者', en: 'Elder Guardian', col: 0x8ab8a8, col2: 0xe8a13a, id: IT_SPAWN_EGG_ELDER_GUARDIAN },
  { mob: 'cave_spider', zh: '洞穴蜘蛛', en: 'Cave Spider', col: 0x2a3a5a, col2: 0x8a4a4a, id: IT_SPAWN_EGG_CAVE_SPIDER },
  { mob: 'silverfish', zh: '蠹虫', en: 'Silverfish', col: 0x9a9a9a, col2: 0x5a5a5a, id: IT_SPAWN_EGG_SILVERFISH },
  { mob: 'endermite', zh: '末影螨', en: 'Endermite', col: 0x4a2a5a, col2: 0xc84ad8, id: IT_SPAWN_EGG_ENDERMITE },
  { mob: 'illusioner', zh: '幻术师', en: 'Illusioner', col: 0x6a7ab8, col2: 0xd8d8f0, id: IT_SPAWN_EGG_ILLUSIONER },
  { mob: 'giant', zh: '巨人', en: 'Giant', col: 0x6a8a5a, col2: 0x3a4a30, id: IT_SPAWN_EGG_GIANT },
  // R83 下界深化：猪灵 / 猪灵蛮兵
  { mob: 'piglin', zh: '猪灵', en: 'Piglin', col: 0xd89070, col2: 0xf2c53d, id: IT_SPAWN_EGG_PIGLIN },
  { mob: 'piglin_brute', zh: '猪灵蛮兵', en: 'Piglin Brute', col: 0x8a3a2a, col2: 0xf2c53d, id: IT_SPAWN_EGG_PIGLIN_BRUTE },
];
/** 刷怪蛋物品 id → 生物类型（interaction 右键生成消费；表驱动循环同步建表）。 */
export const SPAWN_EGG_OF_MOB: ReadonlyMap<string, number> = new Map(
  [...SPAWN_EGGS.map((e, i) => [e.mob, IT_SPAWN_EGG_BASE + i] as const),
    ...SPAWN_EGG_EXTRA.map(e => [e.mob, e.id] as const)],
);
const SPAWN_EGG_MOB_BY_ID: ReadonlyMap<number, string> = new Map(
  [...SPAWN_EGGS.map((e, i) => [IT_SPAWN_EGG_BASE + i, e.mob] as const), ...SPAWN_EGG_EXTRA.map(e => [e.id, e.mob] as const)],
);
/** 刷怪蛋物品 id → 生物类型（未知物品返回 undefined）。 */
export function spawnEggMob(id: number): string | undefined {
  return SPAWN_EGG_MOB_BY_ID.get(id);
}
/* —— 第6波「药水酿造分支与缺失状态效果」（2026-11-21，官方 /w/Brewing /w/Potion /w/Conduit 实抓）——
 * 物品段：487-499（435-486 刷怪蛋段之后连续空闲；BLOCKS/ITEMS 全库 rg 确认无占用）
 * + 1400-1404（1.21 尾部，1330 已被潮涌核心方块占用——物品与方块共用数字空间）
 * + 1500-1532（滞留药水扩展段：LINGER_EXTRA_BASE 起 33 枚，由 LINGER_OF_SPLASH 表驱动生成）。
 * 药水效果/时长：抗火 3:00 / + 8:00；幸运 5:00（官方不可酿造，仅创造/命令）；1.21 四药 3:00
 * （蓄风 Breeze Rod / 盘丝 Cobweb / 渗桨 Slime Block / 虫蚀 Stone，均无延长/增强版）。 */
/** 岩浆膏（官方 Magma Cream：烈焰粉 + 粘液球 → 1；抗火药水的酿造材料）。 */
export const IT_MAGMA_CREAM = 487;
/** 龙息（R39-E 杂物族已注册 id 650；第6波起成为「喷溅 + 龙息 = 滞留」酿造材料，
 *  来源 = 末影龙击杀掉落 2-4 瓶——官方以玻璃瓶收集龙息云，本项目无龙息云实体，边界见 alignment）。 */
export const IT_DRAGON_BREATH = 650;
export const IT_POTION_FIRE_RES = 488, IT_POTION_FIRE_RES_EXT = 489;
export const IT_SPLASH_FIRE_RES = 490, IT_SPLASH_FIRE_RES_EXT = 491;
/** 平凡的药水 / 浓稠的药水（官方 Mundane / Thick：水瓶 + 材料；无效果，仅酿造树分支身份）。 */
export const IT_POTION_MUNDANE = 492, IT_POTION_THICK = 493;
/** 幸运药水（官方 Potion of Luck：Java 不可酿造，仅创造库/命令；喷溅版同创造来源）。 */
export const IT_POTION_LUCK = 494, IT_SPLASH_LUCK = 495;
/** 旋风棒（官方 Breeze Rod：1.21 蓄风药水的酿造材料；本项目无旋风人——创造直取，边界记录）。 */
export const IT_BREEZE_ROD = 496;
export const IT_POTION_WIND_CHARGED = 497, IT_POTION_WEAVING = 498, IT_POTION_OOZING = 499;
export const IT_POTION_INFESTATION = 1400;
export const IT_SPLASH_WIND_CHARGED = 1401, IT_SPLASH_WEAVING = 1402;
export const IT_SPLASH_OOZING = 1403, IT_SPLASH_INFESTATION = 1404;
/** 潮涌核心官方合成材料（1.21 /w/Conduit：1 鹦鹉螺壳 + 1 海洋之心）。
 *  鹦鹉螺壳来源 = 钓鱼宝藏池（官方 Treasure 表）；海洋之心来源 = 海滩带结构宝箱（埋藏宝藏近似）。 */
export const IT_NAUTILUS_SHELL = 1405, IT_HEART_OF_THE_SEA = 1406;
/* —— R85（第7波）农业作物与食物合成链物品段 1407-1421（1400-1406 第6波之后连续空闲；
 * 1331-1368 为方块段，物品与方块共用数字空间——见 blocktables R85 段号段核对）。 —— */
export const IT_MUSHROOM_RED = 1407, IT_MUSHROOM_BROWN = 1408;
export const IT_RABBIT_STEW = 1409;
/** 谜之炖菜 6 变体（花决定效果；颜色/效果见 ITEMS 条目与 agri_rules.SUSPICIOUS_STEW_EFFECTS）。 */
export const IT_SUSPICIOUS_STEW_DANDELION = 1410, IT_SUSPICIOUS_STEW_POPPY = 1411;
export const IT_SUSPICIOUS_STEW_ALLIUM = 1412, IT_SUSPICIOUS_STEW_CORNFLOWER = 1413;
export const IT_SUSPICIOUS_STEW_AZURE_BLUET = 1414, IT_SUSPICIOUS_STEW_OXEYE_DAISY = 1415;
export const IT_KELP = 1416, IT_DRIED_KELP = 1417;
export const IT_COCOA_BEANS = 1418;
export const IT_BAMBOO = 1419, IT_BAMBOO_SHOOT = 1420;
export const IT_GLOW_BERRIES = 1421;
/* —— 第9波（2026-11-21）「野生水陆生物与其产物链」物品段 1443-1464 ——
 * 号段核对（运行期 ITEMS/BLOCKS 全表扫描）：1443-1499 空闲；1443-1449 刷怪蛋（7 枚），
 * 1450-1464 产物 + 神龟药水六件；滞留型由 LINGER_OF_SPLASH 表驱动自动落到 1533-1535。 */
export const IT_TURTLE_SCUTE = W9_ITEM_IDS.turtleScute, IT_GOAT_HORN = W9_ITEM_IDS.goatHorn;
export const IT_TURTLE_SHELL = 653; // R39 族已注册物品（海龟壳：5 鳞甲头盔形 → 1；神龟药水酿造基底）
export const IT_AXOLOTL_BUCKET = W9_ITEM_IDS.axolotlBucket;
export const IT_TORCHFLOWER_SEEDS = W9_ITEM_IDS.torchflowerSeeds, IT_TORCHFLOWER = W9_ITEM_IDS.torchflower;
export const IT_PITCHER_POD = W9_ITEM_IDS.pitcherPod, IT_PITCHER_PLANT = W9_ITEM_IDS.pitcherPlant;
export const IT_ARMADILLO_SCUTE = W9_ITEM_IDS.armadilloScute, IT_WOLF_ARMOR = W9_ITEM_IDS.wolfArmor;
export const IT_POTION_TURTLE_MASTER = W9_ITEM_IDS.potionTurtleMaster;
export const IT_POTION_TURTLE_MASTER_EXT = W9_ITEM_IDS.potionTurtleMasterExt;
export const IT_POTION_TURTLE_MASTER_II = W9_ITEM_IDS.potionTurtleMasterII;
export const IT_SPLASH_TURTLE_MASTER = W9_ITEM_IDS.splashTurtleMaster;
export const IT_SPLASH_TURTLE_MASTER_EXT = W9_ITEM_IDS.splashTurtleMasterExt;
export const IT_SPLASH_TURTLE_MASTER_II = W9_ITEM_IDS.splashTurtleMasterII;
/** R39 族方块：干海带块（world 族 id 789，FAMILY_BLOCKS 注册；R85 起接入配方/燃料/创造库）。 */
export const DRIED_KELP_BLOCK = 789;
/** 滞留药水扩展段基址（1500-1535 连续 36 枚，由 LINGER_OF_SPLASH 生成；第9波神龟药水三档落在 1533-1535）。 */
export const LINGER_EXTRA_BASE = 1500;
export const IT_WONDER_COMPASS = 616; // R28：奇观罗盘（原 596 撞 PRAIL_X_OFF，R29-D 迁段；icon/配方见 wonder_r28_compass.ts）
export const IT_ANCIENT_DEBRIS = 617, IT_NETHERITE_SCRAP = 618, IT_NETHERITE_INGOT = 619; // R29 下界合金链（原 597-599 撞 PRAIL 段，迁 617-628）
export const IT_SWORD_N = 620, IT_PICK_N = 621, IT_AXE_N = 622, IT_SHOVEL_N = 623, IT_HOE_N = 624;
export const IT_HELMET_N = 625, IT_CHESTPLATE_N = 626, IT_LEGGINGS_N = 627, IT_BOOTS_N = 628;
export const IT_DRAGON_EGG = 633; // R32 末影龙战利品（ext 段 629-632 工作站后空闲）
export const IT_WITHER_TALISMAN = 634, IT_NETHER_STAR = 635, IT_SKULL_WITHER = 636; // R34 凋灵（契约确认无冲突）
/* 第5波（2026-11-21）斧/锄缺失材质补全 + 矛（官方 Mounts of Mayhem，2026-11-21 实抓 /w/Spear）。
 * 号段核对（rg 全量）：637 = BEACON_BLOCK（ext 方块，物品/方块同号异表——isBlockItem 保险判据要求
 * 物品不得复用方块号），638-659 空闲（D613「616-659 留空给后续 ext 方块」的保留段——R29 先例
 * （物品占 616-628）之后继续沿用：物品先行，后续 ext 方块再避让）。
 *   矛 7 材质 638-644（jab 伤害/攻速/耐久按官方 JE 表，见 ITEMS 条目注释）；
 *   斧补 木/石 645/646；锄补 石 647 + 铁/金/钻 832-834（官方 Axe/Hoe 五材质全，此前只 I/G/D/N）。
 *   号段实测教训：648-659 被 R39 杂物族（海绵 648…TNT 矿车 659，wonder_r39_fam_items.ts
 *   数据表字面量 id——静态 rg export const 行会漏，必须以运行期 ITEMS/BLOCKS 全表扫描为准）；
 *   铁/金/钻锄取 R40「832-860 全空」间隔段前段 832-834，835-839 留作间隔。 */
export const IT_SPEAR_W = 638, IT_SPEAR_S = 639, IT_SPEAR_I = 640, IT_SPEAR_D = 641,
  IT_SPEAR_G = 642, IT_SPEAR_C = 643, IT_SPEAR_N = 644;
export const IT_AXE_W = 645, IT_AXE_S = 646;
export const IT_HOE_S = 647, IT_HOE_I = 832, IT_HOE_G = 833, IT_HOE_D = 834;
import {
  MUSHROOM_STEM, MUSHROOM_RED_BLOCK, MUSHROOM_BROWN_BLOCK, BAMBOO_BLOCK,
  MUSHROOM_RED, MUSHROOM_BROWN, KELP, COCOA_BASE, COCOA_END, BAMBOO, BAMBOO_SHOOT, SCAFFOLDING,
  CAKE_BLOCK_BASE, CAKE_BLOCK_END, COMPOSTER_LEVEL_BASE, COMPOSTER_LEVEL_END,
  GLOW_VINE, GLOW_VINE_BERRIES, W7_GRID_IDS, W7_SOLID_IDS,
  TORCHFLOWER, PITCHER_PLANT, isW9Plant, // 第9波：火把花/瓶子草（ext 1369-1370）
  isMushroomBlock, isMushroomPlant, isKelp, isCocoa, cocoaId, cocoaAgeOf, cocoaFaceOf, COCOA_DIRS,
  isBamboo, isBambooShoot, isScaffolding, isCakeBlock, cakeBitesOf, cakeBlockOf,
  isComposter, composterLevelOf, composterOfLevel, CAKE_SLICES, CAKE_SLICE_FOOD, CAKE_SLICE_SAT, CAKE_TOP_HEIGHT,
  isGlowVine, glowVineHasBerries, glowVineOf,
} from './blocktables'; // R85（第7波）农业作物与食物合成链（1331-1368）
export {
  MUSHROOM_STEM, MUSHROOM_RED_BLOCK, MUSHROOM_BROWN_BLOCK, BAMBOO_BLOCK,
  MUSHROOM_RED, MUSHROOM_BROWN, KELP, COCOA_BASE, COCOA_END, BAMBOO, BAMBOO_SHOOT, SCAFFOLDING,
  CAKE_BLOCK_BASE, CAKE_BLOCK_END, COMPOSTER_LEVEL_BASE, COMPOSTER_LEVEL_END,
  GLOW_VINE, GLOW_VINE_BERRIES, W7_GRID_IDS, W7_SOLID_IDS,
  TORCHFLOWER, PITCHER_PLANT, isW9Plant, // 第9波：火把花/瓶子草（ext 1369-1370）
  isMushroomBlock, isMushroomPlant, isKelp, isCocoa, cocoaId, cocoaAgeOf, cocoaFaceOf, COCOA_DIRS,
  isBamboo, isBambooShoot, isScaffolding, isCakeBlock, cakeBitesOf, cakeBlockOf,
  isComposter, composterLevelOf, composterOfLevel, CAKE_SLICES, CAKE_SLICE_FOOD, CAKE_SLICE_SAT, CAKE_TOP_HEIGHT,
  isGlowVine, glowVineHasBerries, glowVineOf,
} from './blocktables';
/* —— 第13波 红石基础件补齐（ext 1900-1942）—— */
import {
  TRAPDOOR_WOOD_BASE, TRAPDOOR_IRON_BASE, TRAPDOOR_COPPER_BASE, trapdoorBaseOf, isTrapdoor,
  isTrapdoorWood, isTrapdoorIron, isTrapdoorCopper, trapdoorStateOf, trapdoorOpen, trapdoorClosedId,
  trapdoorOpenId, trapdoorHandOpenable, trapdoorPowered, trapdoorHandToggle, trapdoorOpenDir,
  OAK_FENCE, NETHER_BRICK_FENCE, FENCE_GATE, FENCE_GATE_OPEN, isFence, isFenceGate, fenceGateOpen,
  fenceGatePowered, fenceGateToggle, BELL, isBell, LIGHTNING_ROD, LIGHTNING_ROD_ON, isLightningRod,
  lightningRodLit, lightningRodOnOf, lightningRodOffOf,
  ARAIL_X_OFF, ARAIL_X_ON, ARAIL_Z_OFF, ARAIL_Z_ON, isArail, arailOn, arailId, arailPoweredOf, prailPoweredOf,
  RS_TORCH_WALL_BASE, RS_TORCH_WALL_END, isRsTorchWall, rsTorchWallFace, rsTorchWallOn, rsTorchWallId,
  RS_TORCH_WALL_DIRS, rsTorchLit, rsTorchOnOf, rsTorchOffOf, torchSupportOf,
  TRAPDOOR_CLOSED_IDS, FENCE_SOLID_IDS,
} from './blocktables';
export {
  TRAPDOOR_WOOD_BASE, TRAPDOOR_IRON_BASE, TRAPDOOR_COPPER_BASE, trapdoorBaseOf, isTrapdoor,
  isTrapdoorWood, isTrapdoorIron, isTrapdoorCopper, trapdoorStateOf, trapdoorOpen, trapdoorClosedId,
  trapdoorOpenId, trapdoorHandOpenable, trapdoorPowered, trapdoorHandToggle, trapdoorOpenDir,
  OAK_FENCE, NETHER_BRICK_FENCE, FENCE_GATE, FENCE_GATE_OPEN, isFence, isFenceGate, fenceGateOpen,
  fenceGatePowered, fenceGateToggle, BELL, isBell, LIGHTNING_ROD, LIGHTNING_ROD_ON, isLightningRod,
  lightningRodLit, lightningRodOnOf, lightningRodOffOf,
  ARAIL_X_OFF, ARAIL_X_ON, ARAIL_Z_OFF, ARAIL_Z_ON, isArail, arailOn, arailId, arailPoweredOf, prailPoweredOf,
  RS_TORCH_WALL_BASE, RS_TORCH_WALL_END, isRsTorchWall, rsTorchWallFace, rsTorchWallOn, rsTorchWallId,
  RS_TORCH_WALL_DIRS, rsTorchLit, rsTorchOnOf, rsTorchOffOf, torchSupportOf,
  TRAPDOOR_CLOSED_IDS, FENCE_SOLID_IDS,
} from './blocktables';
/* —— 第14波 铜族方块 + 讲台 / 垂滴叶 / 合成器 + 红石线连接形状 —— */
import {
  COPPER_OXIDIZED_BLOCK_BASE, CUT_COPPER_BASE, CUT_COPPER_STAIRS_BASE, CUT_COPPER_SLAB_BASE,
  CUT_COPPER_WALL_BASE, COPPER_GRATE_BASE, COPPER_BULB_BASE, COPPER_DOOR_BASE,
  LECTERN_BASE, LECTERN_END, BIG_DRIPLEAF_BASE, BIG_DRIPLEAF_END, SMALL_DRIPLEAF, CRAFTER_BASE, CRAFTER_END,
  copperBlockId, isCopperBlockStage, isCutCopper, cutCopperId, isCopperStair, copperStairId,
  isCopperSlab, copperSlabId, isCopperWall, copperWallId, isCopperGrate, copperGrateId,
  isCopperBulb, copperBulbId, copperBulbStageOf, copperBulbLit, copperBulbToggled, COPPER_BULB_LIT_BASE,
  COPPER_GRID_IDS, CRAFTER_IDS,
  isCopperDoor, copperDoorId, copperDoorStageOf, copperDoorOpen, copperDoorPowered, copperDoorToggled,
  isCopperFamily, copperOxidationStageOf, copperScraped, COPPER_SHAPE_IDS, COPPER_DOOR_CLOSED_IDS,
  isLectern, lecternId, lecternFacingOf, lecternHasBook, LECTERN_DIRS,
  isBigDripleaf, bigDripleafId, bigDripleafTiltOf, bigDripleafSolid, isSmallDripleaf, BIG_DRIPLEAF_SOLID_IDS,
  isCrafter, crafterId, crafterFacingOf, crafterTriggered, crafterTriggeredId, CRAFTER_DIRS,
  wireShapeMask, wireShapeBandOf, wireShapeTile, WIRE_SHAPE_TILE_BASE, WIRE_SHAPE_TILE_END, WIRE_SHAPE_BANDS,
} from './blocktables';
export {
  COPPER_OXIDIZED_BLOCK_BASE, CUT_COPPER_BASE, CUT_COPPER_STAIRS_BASE, CUT_COPPER_SLAB_BASE,
  CUT_COPPER_WALL_BASE, COPPER_GRATE_BASE, COPPER_BULB_BASE, COPPER_DOOR_BASE,
  LECTERN_BASE, LECTERN_END, BIG_DRIPLEAF_BASE, BIG_DRIPLEAF_END, SMALL_DRIPLEAF, CRAFTER_BASE, CRAFTER_END,
  copperBlockId, isCopperBlockStage, isCutCopper, cutCopperId, isCopperStair, copperStairId,
  isCopperSlab, copperSlabId, isCopperWall, copperWallId, isCopperGrate, copperGrateId,
  isCopperBulb, copperBulbId, copperBulbStageOf, copperBulbLit, copperBulbToggled, COPPER_BULB_LIT_BASE,
  COPPER_GRID_IDS, CRAFTER_IDS,
  isCopperDoor, copperDoorId, copperDoorStageOf, copperDoorOpen, copperDoorPowered, copperDoorToggled,
  isCopperFamily, copperOxidationStageOf, copperScraped, COPPER_SHAPE_IDS, COPPER_DOOR_CLOSED_IDS,
  isLectern, lecternId, lecternFacingOf, lecternHasBook, LECTERN_DIRS,
  isBigDripleaf, bigDripleafId, bigDripleafTiltOf, bigDripleafSolid, isSmallDripleaf, BIG_DRIPLEAF_SOLID_IDS,
  isCrafter, crafterId, crafterFacingOf, crafterTriggered, crafterTriggeredId, CRAFTER_DIRS,
  wireShapeMask, wireShapeBandOf, wireShapeTile, WIRE_SHAPE_TILE_BASE, WIRE_SHAPE_TILE_END, WIRE_SHAPE_BANDS,
} from './blocktables';
import { FAMILY_BLOCKS, FAMILY_ITEMS } from './wonder_r39_families.ts'; // R39 族批量（.ts 扩展名：Node 直连要求）
import { W9_ITEMS, W9_ITEM_IDS } from './wonder_r87_wave9.ts'; // 第9波：水陆生物产物链（纯数据）
/** 物品判据：注册表成员判定（旧实现是 `id >= 100` 的数值粗判，D433 物品段迁到 500-583 后
 *  100-183 让位给方块，粗判会把方块误判成物品，故改为查 ITEMS）。 */
export const isItem = (id: number): boolean => ITEMS[id] !== undefined;
/** 展示框（本地纯定义；frames.ts 的运行时语义另有同型实现，避免渲染依赖进入 blocks 链）。 */
export const isFrame = (t: number): boolean => t === ITEM_FRAME;
/** 红石非整格装饰件（线/火把/拉杆/按钮/绊线钩/绊线）：走十字面渲染（官方为平面/小件，本项目以交叉面近似，边界见日志）。 */
export const isFlatDecor = (t: number): boolean =>
  (t >= RS_WIRE && t <= RS_WIRE_END) || t === RS_WIRE_LEGACY || (t >= RS_TORCH && t <= BUTTON_STONE) || isTripwireHook(t) || isTripwire(t) || isPlate(t);
/** 库存槽语义判别：同一个数字既可能指向物品（ITEMS）也可能指向方块（BLOCKS）。
 *  D433 起两个注册表的号段完全分离（方块 0-255、物品 256+），本判据只是「BLOCKS 有而 ITEMS 无」的保险。 */
export const isBlockItem = (id: number): boolean => BLOCKS[id] !== undefined && ITEMS[id] === undefined;
/** 锄头可翻耕的方块：泥土 / 草方块 / 灰化土 / 菌丝体（官方：hoe on dirt、grass block、podzol、
 * mycelium、rooted dirt → farmland；沼泽/丛林草方块沿用本项目变体）。 */
export const canTill = (t: number): boolean =>
  t === DIRT || t === GRASS || t === GRASS_SWAMP || t === GRASS_JUNGLE || t === PODZOL || t === MYCELIUM;
/** 官方耕地灌溉判定：水平 4 格内（含对角）、与耕地同层或高一层的任意水（流动/静止均可，中间方块无影响）。 */
export function hydratedByWater(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): boolean {
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (get(x + dx, y, z + dz) === WATER) return true;
  }
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (get(x + dx, y + 1, z + dz) === WATER) return true;
  }
  return false;
}
/** 作物掉落（官方 Wiki：Wheat Seeds / Carrot / Potato / Beetroot Seeds / Melon Seeds / Pumpkin Seeds）：
 *  - 小麦：成熟 = 小麦×1 + 种子 1-4；未成熟 = 种子×1。
 *  - 胡萝卜：成熟 = 固定 2 个 + 3 次 4/7 概率追加（期望 3 5/7）；未成熟 = 胡萝卜×1。
 *  - 马铃薯：同上，另加 2% 毒马铃薯；未成熟 = 马铃薯×1。
 *  - 甜菜根：成熟 = 甜菜根×1 + 种子 1-4（官方 1 + Binomial(3, 4/7)，均值 2 5/7）；
 *    未成熟 = 种子×1。
 *  - 西瓜/南瓜茎：0-3 枚种子，概率随 age 增大（官方两档分布 81.3%/10.16% 零种子
 *    分别对应 age 0/7，以 Binomial(3, (age+1)/15) 拟合：1/15 与 8/15）。 */
export function cropDrops(id: number, random: () => number = Math.random): { type: number; count: number }[] {
  const kind = cropKindOf(id), stage = cropStageOf(id), mature = stage >= cropMaxStageOf(kind);
  if (kind === CROP_MELON_STEM || kind === CROP_PUMPKIN_STEM) {
    const seed = kind === CROP_MELON_STEM ? IT_MELON_SEEDS : IT_PUMPKIN_SEEDS;
    let n = 0;
    for (let i = 0; i < 3; i++) if (random() < (stage + 1) / 15) n++;
    return n > 0 ? [{ type: seed, count: n }] : [];
  }
  if (kind === CROP_BEETROOT) {
    if (!mature) return [{ type: IT_BEETROOT_SEEDS, count: 1 }];
    let seeds = 1;
    for (let i = 0; i < 3; i++) if (random() < 4 / 7) seeds++;
    return [{ type: IT_BEETROOT, count: 1 }, { type: IT_BEETROOT_SEEDS, count: seeds }];
  }
  if (kind === CROP_CARROT || kind === CROP_POTATO) {
    const item = kind === CROP_CARROT ? IT_CARROT : IT_POTATO;
    if (!mature) return [{ type: item, count: 1 }];
    let n = 2;
    for (let i = 0; i < 3; i++) if (random() < 4 / 7) n++;
    const out: { type: number; count: number }[] = [{ type: item, count: n }];
    if (kind === CROP_POTATO && random() < 0.02) out.push({ type: IT_POISONOUS_POTATO, count: 1 });
    return out;
  }
  if (mature) return [{ type: IT_WHEAT, count: 1 }, { type: IT_SEEDS, count: 1 + Math.floor(random() * 4) }];
  return [{ type: IT_SEEDS, count: 1 }];
}
/** 返回物品的最大堆叠数（默认 64；工具/盔甲 = 1；雪球/鸡蛋/末影珍珠 = 16）。 */
export function maxStackFor(type: number): number {
  if (type < 100) return 64; // 方块
  const it = ITEMS[type];
  return it?.maxStack ?? 64;
}
/** 返回物品的最大耐久（仅工具/盔甲；非工具返回 0）。 */
export function durabilityFor(type: number): number {
  if (type < 100) return 0;
  return ITEMS[type]?.durability ?? 0;
}
export interface ItemDefinition {
  name: string;
  en?: string;
  kind: string;
  col: number;
  col2?: number;         // 副色（R80 刷怪蛋斑点；icon 渲染 itemTone spawnEgg 分支取用）
  dmg?: number;
  atkSpeed?: number;     // 攻击速度（次/秒，官方 attack speed）；缺省按 kind 取默认值，空手 4.0
  speed?: number;
  tier?: number;         // 采集等级（镐 1–4）；与护甲无关
  /** 护甲点数（官方 Armor points，整件 1–8；全套 7/11/15/20）。不再是旧的「减伤比例」。 */
  armor?: number;
  /** 护甲韧性（官方 armor toughness；只有钻石与下界合金护甲有，全套钻石 8）。 */
  tough?: number;
  food?: number;
  sat?: number;          // 进食恢复的饱和度点数（官方 Food/table 的 Saturation restored）
  effects?: FoodEffect[]; // 进食后按概率施加的状态效果（官方：生鸡肉 30% 饥饿、腐肉 80% 饥饿等）
  heal?: boolean;
  alwaysEdible?: boolean; // 饥饿值已满时仍可进食（官方例外：金苹果等）
  plant?: boolean;
  plantCrop?: number;    // 可种植物品对应的作物族（CROP_WHEAT/CARROT/POTATO）
  noMine?: boolean;
  maxStack?: number;     // 最大堆叠（默认 64；工具/盔甲 = 1；雪球/鸡蛋/末影珍珠 = 16）
  durability?: number;  // 最大耐久（仅工具/盔甲）
}
/** 进食后可能施加的状态效果（官方 Food 词条：概率 + 时长 + 等级）。 */
export interface FoodEffect { id: string; chance: number; seconds: number; amp?: number }
export interface BlockDefinition {
  name: string;
  en?: string;
  tiles: number[];
  drop: number;
  hard: number;
}
/* 进食耗时：官方 Food 词条 —— 多数食物 1.61s（32 tick），干海带 0.865s。
   本项目无干海带，统一使用 1.6s（= 32 tick / 20 tps）。 */
export const EAT_SECONDS = 1.6;
/** 进食结算（官方 Hunger）：先补饥饿值（同时抬高饱和度上限），再补饱和度，且饱和度不超过饥饿值。
 *  超出上限的部分直接丢弃（官方：Overeating the hunger bar does not overflow to saturation）。 */
export function applyFood(hunger: number, saturation: number, it: ItemDefinition) {
  const h = Math.min(20, hunger + (it.food ?? 0));
  return { hunger: h, saturation: Math.min(h, saturation + (it.sat ?? 0)) };
}
/** 进食效果的掷骰（官方 Food：每个效果各自独立判定概率）。
 *  返回要施加的效果列表；纯函数，便于契约测试注入随机源。 */
export function rollFoodEffects(it: ItemDefinition, random: () => number = Math.random): FoodEffect[] {
  const out: FoodEffect[] = [];
  for (const e of it.effects ?? []) if (random() < e.chance) out.push(e);
  return out;
}
export const ITEMS: Record<number, ItemDefinition> = {
  [IT_RAW_IRON]: { name: '粗铁', en: 'Raw Iron', kind: 'rawIron', col: 0xcaa58c },
  [IT_RAW_GOLD]: { name: '粗金', en: 'Raw Gold', kind: 'rawGold', col: 0xe3b544 },
  [IT_RAW_COPPER]: { name: '粗铜', en: 'Raw Copper', kind: 'rawCopper', col: 0xc78055 },
  // R83 下界深化材料（图标复用 gem/ingot 轮廓，ITEM_TONES 换色）
  [IT_QUARTZ]: { name: '下界石英', en: 'Nether Quartz', kind: 'netherQuartz', col: 0xe8e4dc, noMine: true },
  [IT_NETHER_BRICK]: { name: '下界砖', en: 'Nether Brick', kind: 'netherBrick', col: 0x6a2a2a, noMine: true },
  // —— 第16波：考古 / 试炼密室重锤 / 探险家地图（官方 /w/Brush /w/Mace /w/Explorer_Map /w/Heavy_Core /w/Pottery_Sherd）——
  [IT_BRUSH]: { name: '刷子', en: 'Brush', kind: 'brush', col: 0xc8a060, noMine: true, maxStack: 1, durability: 64 },
  [IT_MACE]: { name: '重锤', en: 'Mace', kind: 'mace', dmg: 6, atkSpeed: 0.6, col: 0x6a5a7a, noMine: true, maxStack: 1, durability: 500 },
  [IT_OCEAN_EXPLORER_MAP]: { name: '海洋探险家地图', en: 'Ocean Explorer Map', kind: 'oceanExplorerMap', col: 0x3a7ac8, noMine: true, maxStack: 1 },
  [IT_WOODLAND_EXPLORER_MAP]: { name: '林地探险家地图', en: 'Woodland Explorer Map', kind: 'woodlandExplorerMap', col: 0x5a8a3a, noMine: true, maxStack: 1 },
  [IT_HEAVY_CORE]: { name: '重核', en: 'Heavy Core', kind: 'heavyCore', col: 0x4a4652, noMine: true, maxStack: 1 },
  [IT_POTTERY_SHERD]: { name: '陶片', en: 'Pottery Sherd', kind: 'potterySherd', col: 0xb87848, noMine: true, maxStack: 1 },
  [IT_WHEAT]: { name: '小麦', en: 'Wheat', kind: 'wheatItem', col: 0xc9a743 },
  [IT_FLINT]: { name: '燧石', en: 'Flint', kind: 'flint', col: 0x505056 },
  [IT_GLOWSTONE_DUST]: { name: '荧石粉', en: 'Glowstone Dust', kind: 'glowDust', col: 0xe8c45c },
  [IT_BOOK]: { name: '书', en: 'Book', kind: 'book', col: 0x95633b },
  [IT_STRING]: { name: '线', en: 'String', kind: 'string', col: 0xe1ded4 },
  // —— 遗留边界补齐物品（IT 1840-1844）——
  [IT_CHAIN]: { name: '铁链', en: 'Iron Chain', kind: 'chain', col: 0x9a9aa2, noMine: true },
  [IT_HONEYCOMB]: { name: '蜜脾', en: 'Honeycomb', kind: 'honeycomb', col: 0xe8a13a, noMine: true },
  [IT_IRON_NUGGET]: { name: '铁粒', en: 'Iron Nugget', kind: 'ironNugget', col: 0xd8d8d8, noMine: true },
  [IT_FIRE_CHARGE]: { name: '火焰弹', en: 'Fire Charge', kind: 'fireCharge', col: 0xd86a20, noMine: true },
  [IT_DRIED_GHAST]: { name: '干燥恶魂', en: 'Dried Ghast', kind: 'driedGhast', col: 0xd8c8b8, noMine: true },
  [IT_TRIAL_KEY]: { name: '试炼钥匙', en: 'Trial Key', kind: 'trialKey', col: 0xd8c46a, noMine: true, maxStack: 64 },
  [IT_ARROW]: { name: '箭', en: 'Arrow', kind: 'arrow', col: 0xc7c7c7 },
  // 锄 dmg/攻速（官方 /w/Hoe：伤害 木1/石2/铁3/金1/钻4/合金4；攻速 1/2/3/1/4/4）
  [IT_HOE_W]: { name: '木锄', en: 'Wooden Hoe', dmg: 1, atkSpeed: 1, kind: 'hoe', col: 0x9a6b39, noMine: true, maxStack: 1, durability: 59 },
  [IT_BONE_MEAL]: { name: '骨粉', en: 'Bone Meal', kind: 'boneMeal', col: 0xe8e4d8, noMine: true },
  // 第5波伤害口径校准：dmg = 一次挥击的总伤害（Java 攻击伤害 = 基础 1 + 属性加成，官方
  // /w/Sword /w/Axe /w/Pickaxe /w/Shovel /w/Hoe 信息框数值）。此前为近似值（如铁剑 4.5）。
  [IT_SWORD_W]: { name: '木剑', en: 'Wooden Sword', dmg: 4, atkSpeed: 1.6, kind: 'sword', col: 0x9a6b39, noMine: true, maxStack: 1, durability: 59 },
  [IT_SWORD_S]: { name: '石剑', en: 'Stone Sword', dmg: 5, atkSpeed: 1.6, kind: 'sword', col: 0x8f8f8f, noMine: true, maxStack: 1, durability: 131 },
  [IT_SWORD_I]: { name: '铁剑', en: 'Iron Sword', dmg: 6, atkSpeed: 1.6, kind: 'sword', col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 250 },
  [IT_SWORD_D]: { name: '钻石剑', en: 'Diamond Sword', dmg: 7, atkSpeed: 1.6, kind: 'sword', col: 0x4aedd9, noMine: true, maxStack: 1, durability: 1561 },
  [IT_SWORD_G]: { name: '金剑', en: 'Golden Sword', dmg: 4, atkSpeed: 1.6, kind: 'sword', col: 0xf2c53d, noMine: true, maxStack: 1, durability: 32 },
  // 镐/锹 dmg 同口径校准（官方工具也有攻击伤害：镐 2/3/4/2/5/6、锹 2.5/2.5/3.5/2.5/4.5/5.5）
  [IT_PICK_W]: { name: '木镐', en: 'Wooden Pickaxe', speed: 2, tier: 1, dmg: 2, kind: 'pick', col: 0x9a6b39, maxStack: 1, durability: 59 },
  [IT_PICK_S]: { name: '石镐', en: 'Stone Pickaxe', speed: 4, tier: 2, dmg: 3, kind: 'pick', col: 0x8f8f8f, maxStack: 1, durability: 131 },
  [IT_PICK_I]: { name: '铁镐', en: 'Iron Pickaxe', speed: 6, tier: 3, dmg: 4, kind: 'pick', col: 0xd8d8d8, maxStack: 1, durability: 250 },
  [IT_PICK_D]: { name: '钻石镐', en: 'Diamond Pickaxe', speed: 8, tier: 4, dmg: 5, kind: 'pick', col: 0x4aedd9, maxStack: 1, durability: 1561 },
  [IT_PICK_G]: { name: '金镐', en: 'Golden Pickaxe', speed: 12, tier: 1, dmg: 2, kind: 'pick', col: 0xf2c53d, maxStack: 1, durability: 32 },
  // 斧 dmg（官方 /w/Axe：木 7 / 石 9 / 铁 9 / 金 7 / 钻 9 / 合金 10）、攻速（0.8/0.8/0.9/1.0/1.0/1.0）
  [IT_AXE_I]: { name: '铁斧', en: 'Iron Axe', speed: 6, dmg: 9, atkSpeed: 0.9, kind: 'axe', col: 0xd8d8d8, maxStack: 1, durability: 250 },
  [IT_AXE_D]: { name: '钻石斧', en: 'Diamond Axe', speed: 8, dmg: 9, atkSpeed: 1.0, kind: 'axe', col: 0x4aedd9, maxStack: 1, durability: 1561 },
  [IT_SHOVEL_I]: { name: '铁锹', en: 'Iron Shovel', speed: 6, dmg: 3.5, kind: 'shovel', col: 0xd8d8d8, maxStack: 1, durability: 250 },
  [IT_SHOVEL_D]: { name: '钻石锹', en: 'Diamond Shovel', speed: 8, dmg: 4.5, kind: 'shovel', col: 0x4aedd9, maxStack: 1, durability: 1561 },
  [IT_HELMET]: { name: '铁头盔', en: 'Iron Helmet', armor: 2, kind: 'helmet', col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 165 },
  [IT_APPLE]: { name: '苹果', en: 'Apple', food: 4, sat: 2.4, kind: 'apple', col: 0xe03030, noMine: true },
  [IT_SEEDS]: { name: '小麦种子', en: 'Wheat Seeds', plant: true, plantCrop: CROP_WHEAT, kind: 'seeds', col: 0x5a9e2a, noMine: true },
  [IT_BOW]: { name: '弓', en: 'Bow', kind: 'bow', col: 0x9a6b39, noMine: true, maxStack: 1, durability: 384 },
  [IT_COAL]: { name: '煤炭', en: 'Coal', kind: 'coal', col: 0x2a2a2e, noMine: true },
  [IT_BREAD]: { name: '面包', en: 'Bread', food: 5, sat: 6, kind: 'bread', col: 0xc88a3a, noMine: true },
  [IT_PORKCHOP]: { name: '熟猪排', en: 'Cooked Porkchop', food: 8, sat: 12.8, kind: 'meat', col: 0xa04828, noMine: true },
  [IT_STEAK]: { name: '牛排', en: 'Steak', food: 8, sat: 12.8, kind: 'meat', col: 0x8a3a1e, noMine: true },
  [IT_GAPPLE]: { name: '金苹果', en: 'Golden Apple', food: 4, sat: 9.6, alwaysEdible: true, kind: 'gapple', col: 0xf2c53d, noMine: true, effects: [{ id: 'regeneration', chance: 1, seconds: 5, amp: 1 }, { id: 'absorption', chance: 1, seconds: 120, amp: 0 }] },
  [IT_CARROT]: { name: '胡萝卜', en: 'Carrot', food: 3, sat: 3.6, plant: true, plantCrop: CROP_CARROT, kind: 'carrot', col: 0xe87a1a, noMine: true },
  [IT_COD]: { name: '鳕鱼', en: 'Cod', food: 2, sat: 0.4, kind: 'fish', col: 0x8aa8c8, noMine: true },
  [IT_SNOWBALL]: { name: '雪球', en: 'Snowball', kind: 'snowball', col: 0xeef3fa, noMine: true, maxStack: 16 },
  [IT_EGG]: { name: '鸡蛋', en: 'Egg', kind: 'egg', col: 0xe8dcc8, noMine: true, maxStack: 16 },
  [IT_PEARL]: { name: '末影珍珠', en: 'Ender Pearl', kind: 'pearl', col: 0x2a8a7a, noMine: true, maxStack: 16 },
  [IT_FEATHER]: { name: '羽毛', en: 'Feather', kind: 'feather', col: 0xf0f0f0, noMine: true },
  [IT_SHEARS]: { name: '剪刀', en: 'Shears', speed: 8, kind: 'shears', col: 0xd8d8d8, maxStack: 1, durability: 238 },
  [IT_ROD]: { name: '钓鱼竿', en: 'Fishing Rod', kind: 'rod', col: 0x9a6b39, noMine: true, maxStack: 1, durability: 64 },
  [IT_BUCKET]: { name: '铁桶', en: 'Bucket', kind: 'bucket', col: 0xd8d8d8, noMine: true, maxStack: 1 },
  [IT_BUCKET_W]: { name: '水桶', en: 'Water Bucket', kind: 'bucketW', col: 0x3a6ad0, noMine: true, maxStack: 1 },
  [IT_CHESTPLATE]: { name: '铁胸甲', en: 'Iron Chestplate', armor: 6, kind: 'chestplate', col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 240 },
  [IT_FLESH]: { name: '腐肉', en: 'Rotten Flesh', food: 4, sat: 0.8, kind: 'meat', col: 0x7a6a3a, noMine: true, effects: [{ id: 'hunger', chance: 0.8, seconds: 30, amp: 0 }] },
  [IT_BONE]: { name: '骨头', en: 'Bone', kind: 'bone', col: 0xe8e4d8, noMine: true },
  [IT_IRON_INGOT]: { name: '铁锭', en: 'Iron Ingot', kind: 'ingot', col: 0xd8d8d8, noMine: true },
  [IT_PORK_RAW]: { name: '生猪排', en: 'Raw Porkchop', food: 3, sat: 1.8, kind: 'meatRaw', col: 0xe8928a, noMine: true },
  [IT_BEEF_RAW]: { name: '生牛肉', en: 'Raw Beef', food: 3, sat: 1.8, kind: 'meatRaw', col: 0xc05a4a, noMine: true },
  [IT_COD_COOKED]: { name: '烤鳕鱼', en: 'Cooked Cod', food: 5, sat: 6, kind: 'fishCooked', col: 0xb8862a, noMine: true },
  [IT_STICK]: { name: '木棍', en: 'Stick', kind: 'stick', col: 0x9a6b39, noMine: true },
  [IT_GOLD_INGOT]: { name: '金锭', en: 'Gold Ingot', kind: 'ingotG', col: 0xf2c53d, noMine: true },
  [IT_DIAMOND]: { name: '钻石', en: 'Diamond', kind: 'gem', col: 0x4aedd9, noMine: true },
  [IT_COPPER_INGOT]: { name: '铜锭', en: 'Copper Ingot', kind: 'ingotC', col: 0xe08040, noMine: true },
  [IT_EMERALD]: { name: '绿宝石', en: 'Emerald', kind: 'emerald', col: 0x2ac14a, noMine: true },
  [IT_SHOVEL_W]: { name: '木锹', en: 'Wooden Shovel', speed: 2, dmg: 2.5, kind: 'shovel', col: 0x9a6b39, maxStack: 1, durability: 59 },
  [IT_SHOVEL_S]: { name: '石锹', en: 'Stone Shovel', speed: 4, dmg: 2.5, kind: 'shovel', col: 0x8f8f8f, maxStack: 1, durability: 131 },
  [IT_SHOVEL_G]: { name: '金锹', en: 'Golden Shovel', speed: 12, dmg: 2.5, tier: 1, kind: 'shovel', col: 0xf2c53d, maxStack: 1, durability: 32 },
  [IT_AXE_G]: { name: '金斧', en: 'Golden Axe', speed: 12, dmg: 7, atkSpeed: 1.0, tier: 1, kind: 'axe', col: 0xf2c53d, maxStack: 1, durability: 32 },
  // 马铃薯系列（官方 Template:Food table：马铃薯 1/0.6、烤马铃薯 5/6、毒马铃薯 2/1.2）
  [IT_POTATO]: { name: '马铃薯', en: 'Potato', food: 1, sat: 0.6, plant: true, plantCrop: CROP_POTATO, kind: 'potato', col: 0xd8b45a, noMine: true },
  [IT_BAKED_POTATO]: { name: '烤马铃薯', en: 'Baked Potato', food: 5, sat: 6, kind: 'bakedPotato', col: 0xc8933f, noMine: true },
  [IT_POISONOUS_POTATO]: { name: '毒马铃薯', en: 'Poisonous Potato', food: 2, sat: 1.2, kind: 'poisonousPotato', col: 0x8a9a3a, noMine: true, effects: [{ id: 'poison', chance: 0.6, seconds: 4, amp: 0 }] },
  // 生物掉落物品（官方 Template:Food table：生羊肉 2/1.2、熟羊肉 6/9.6、生鸡肉 2/1.2、熟鸡肉 6/7.2）
  [IT_LEATHER]: { name: '皮革', en: 'Leather', kind: 'leather', col: 0xa06a3a, noMine: true },
  [IT_MUTTON_RAW]: { name: '生羊肉', en: 'Raw Mutton', food: 2, sat: 1.2, kind: 'muttonRaw', col: 0xd87878, noMine: true },
  [IT_MUTTON_COOKED]: { name: '熟羊肉', en: 'Cooked Mutton', food: 6, sat: 9.6, kind: 'muttonCooked', col: 0x8a4a2a, noMine: true },
  [IT_CHICKEN_RAW]: { name: '生鸡肉', en: 'Raw Chicken', food: 2, sat: 1.2, kind: 'chickenRaw', col: 0xf0c8b8, noMine: true, effects: [{ id: 'hunger', chance: 0.3, seconds: 30, amp: 0 }] },
  [IT_CHICKEN_COOKED]: { name: '熟鸡肉', en: 'Cooked Chicken', food: 6, sat: 7.2, kind: 'chickenCooked', col: 0xc08a48, noMine: true },
  // 附魔材料（官方 Enchanting：附魔台每次附魔消耗 1/2/3 个青金石；块可反合成）
  [IT_LAPIS]: { name: '青金石', en: 'Lapis Lazuli', kind: 'lapis', col: 0x2a5ac8, noMine: true },
  // 附魔书（官方 Enchanted Book：铁砧应用携带的附魔；本身不可附魔，创造库可取）
  [IT_ENCH_BOOK]: { name: '附魔书', en: 'Enchanted Book', kind: 'enchBook', col: 0xd8a63a, noMine: true, maxStack: 1 },
  // —— 染料（官方 Dye：每种染料一个物品；白色即骨粉、蓝色由青金石合成）——
  [IT_DYE_RED]: { name: '红色染料', en: 'Red Dye', kind: 'dyeRed', col: 0xc03028, noMine: true },
  [IT_DYE_ORANGE]: { name: '橙色染料', en: 'Orange Dye', kind: 'dyeOrange', col: 0xe07a2a, noMine: true },
  [IT_DYE_YELLOW]: { name: '黄色染料', en: 'Yellow Dye', kind: 'dyeYellow', col: 0xe8c43c, noMine: true },
  [IT_DYE_LIME]: { name: '黄绿色染料', en: 'Lime Dye', kind: 'dyeLime', col: 0x88c026, noMine: true },
  [IT_DYE_GREEN]: { name: '绿色染料', en: 'Green Dye', kind: 'dyeGreen', col: 0x54782a, noMine: true },
  [IT_DYE_CYAN]: { name: '青色染料', en: 'Cyan Dye', kind: 'dyeCyan', col: 0x2a9292, noMine: true },
  [IT_DYE_LIGHT_BLUE]: { name: '淡蓝色染料', en: 'Light Blue Dye', kind: 'dyeLightBlue', col: 0x6eaadc, noMine: true },
  [IT_DYE_PURPLE]: { name: '紫色染料', en: 'Purple Dye', kind: 'dyePurple', col: 0x783eac, noMine: true },
  [IT_DYE_MAGENTA]: { name: '品红色染料', en: 'Magenta Dye', kind: 'dyeMagenta', col: 0xbe5cbe, noMine: true },
  [IT_DYE_PINK]: { name: '粉红色染料', en: 'Pink Dye', kind: 'dyePink', col: 0xde8c98, noMine: true },
  [IT_DYE_BROWN]: { name: '棕色染料', en: 'Brown Dye', kind: 'dyeBrown', col: 0x724836, noMine: true },
  [IT_DYE_BLACK]: { name: '黑色染料', en: 'Black Dye', kind: 'dyeBlack', col: 0x1c1c22, noMine: true },
  [IT_DYE_GRAY]: { name: '灰色染料', en: 'Gray Dye', kind: 'dyeGray', col: 0x58585c, noMine: true },
  [IT_DYE_LIGHT_GRAY]: { name: '淡灰色染料', en: 'Light Gray Dye', kind: 'dyeLightGray', col: 0x8e8e88, noMine: true },
  [IT_DYE_BLUE]: { name: '蓝色染料', en: 'Blue Dye', kind: 'dyeBlue', col: 0x2a52c0, noMine: true },
  [IT_REDSTONE]: { name: '红石粉', en: 'Redstone Dust', kind: 'redstone', col: 0xd02020, noMine: true },
  [IT_REPEATER]: { name: '红石中继器', en: 'Redstone Repeater', kind: 'repeater', col: 0x9a9a9a, noMine: true },
  [IT_COMPARATOR]: { name: '红石比较器', en: 'Redstone Comparator', kind: 'comparator', col: 0x9a9a9a, noMine: true },
  [IT_MINECART]: { name: '矿车', en: 'Minecart', kind: 'minecart', col: 0x9a9a9a, noMine: true, maxStack: 1 },
  [IT_TOTEM]: { name: '不死图腾', en: 'Totem of Undying', kind: 'totem', col: 0xf2c53d, noMine: true, maxStack: 1 },
  [IT_AMETHYST_SHARD]: { name: '紫水晶碎片', en: 'Amethyst Shard', kind: 'gem', col: 0x8a5ac8, noMine: true },
  [IT_COOKIE]: { name: '曲奇', en: 'Cookie', kind: 'cookie', col: 0xa8783a, noMine: true, food: 2, sat: 0.4 },
  [IT_ENDER_EYE]: { name: '末影之眼', en: 'Eye of Ender', kind: 'enderEye', col: 0x3a8a6a, noMine: true, maxStack: 16 },
  [IT_CHORUS_FRUIT]: { name: '紫颂果', en: 'Chorus Fruit', kind: 'chorusFruit', col: 0xc9a3b8, noMine: true, food: 4, sat: 2.4, alwaysEdible: true }, // R52：食用路径走 interaction 通用食物流（food 字段判据）；R79 补 alwaysEdible（官方 /w/Chorus_Fruit "can be eaten even when the hunger bar is full"——满饥饿仍可食用触发随机传送逃生）
  [IT_POPPED_CHORUS_FRUIT]: { name: '爆裂紫颂果', en: 'Popped Chorus Fruit', kind: 'poppedChorus', col: 0xb48ad0, noMine: true }, // 第12波：紫颂果熔炼产物（末地烛 / 紫珀块材料）
  [IT_OMINOUS_BANNER]: { name: '不祥旗帜', en: 'Ominous Banner', kind: 'ominousBanner', col: 0x3a3a42, noMine: true, maxStack: 16 }, // 第18波：袭击队长掉落（不可合成）
  [IT_ELYTRA]: { name: '鞘翅', en: 'Elytra', armor: 0, kind: 'chestplate', col: 0xd8d8e8, noMine: true, maxStack: 1, durability: 432 }, // R53：胸槽装备（armor 0 = 官方无护甲值）+ 滑翔语义见 fx.ts
  [IT_WONDER_COMPASS]: { name: '奇观罗盘', en: 'Wonder Compass', kind: 'wonderCompass', col: 0xd9a5ff, noMine: true, maxStack: 1 }, // R28
  // —— R29 下界合金链（官方 minecraft.wiki/w/Netherite；数据源 wonder_r29_alloy.ts）——
  [IT_ANCIENT_DEBRIS]: { name: '远古残骸', en: 'Ancient Debris', kind: 'alloyDebris', col: 0x6a5244, noMine: true, maxStack: 64 },
  [IT_NETHERITE_SCRAP]: { name: '下界合金碎片', en: 'Netherite Scrap', kind: 'alloyScrap', col: 0x8a6a52, noMine: true },
  [IT_NETHERITE_INGOT]: { name: '下界合金锭', en: 'Netherite Ingot', kind: 'alloyIngot', col: 0x4a3f3a, noMine: true },
  [IT_SWORD_N]: { name: '下界合金剑', en: 'Netherite Sword', dmg: 8, atkSpeed: 1.6, kind: 'sword', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 2031 },
  [IT_PICK_N]: { name: '下界合金镐', en: 'Netherite Pickaxe', speed: 9, tier: 4, dmg: 6, kind: 'pick', col: 0x4a3f3a, maxStack: 1, durability: 2031 },
  [IT_AXE_N]: { name: '下界合金斧', en: 'Netherite Axe', speed: 9, dmg: 10, atkSpeed: 1.0, kind: 'axe', col: 0x4a3f3a, maxStack: 1, durability: 2031 },
  [IT_SHOVEL_N]: { name: '下界合金锹', en: 'Netherite Shovel', speed: 9, dmg: 5.5, kind: 'shovel', col: 0x4a3f3a, maxStack: 1, durability: 2031 },
  [IT_HOE_N]: { name: '下界合金锄', en: 'Netherite Hoe', speed: 9, tier: 4, dmg: 4, atkSpeed: 4, kind: 'hoe', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 2031 },
  [IT_HELMET_N]: { name: '下界合金头盔', en: 'Netherite Helmet', armor: 3, tough: 3, kind: 'helmet', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 407 },
  [IT_CHESTPLATE_N]: { name: '下界合金胸甲', en: 'Netherite Chestplate', armor: 8, tough: 3, kind: 'chestplate', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 592 },
  [IT_LEGGINGS_N]: { name: '下界合金护腿', en: 'Netherite Leggings', armor: 6, tough: 3, kind: 'leggings', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 555 },
  [IT_BOOTS_N]: { name: '下界合金靴子', en: 'Netherite Boots', armor: 3, tough: 3, kind: 'boots', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 481 },
  [IT_DRAGON_EGG]: { name: '龙蛋', en: 'Dragon Egg', kind: 'dragonEgg', col: 0x1a0a2a, noMine: true, maxStack: 1 }, // R32
  [IT_WITHER_TALISMAN]: { name: '凋灵召唤符', en: 'Wither Talisman', kind: 'witherTalisman', col: 0x2a2a30, noMine: true, maxStack: 1 }, // R34
  // —— 第5波（2026-11-21）斧/锄缺失材质补全（官方 /w/Axe /w/Hoe：伤害/攻速/耐久五材质全）——
  [IT_AXE_W]: { name: '木斧', en: 'Wooden Axe', speed: 2, dmg: 7, atkSpeed: 0.8, kind: 'axe', col: 0x9a6b39, maxStack: 1, durability: 59 },
  [IT_AXE_S]: { name: '石斧', en: 'Stone Axe', speed: 4, dmg: 9, atkSpeed: 0.8, kind: 'axe', col: 0x8f8f8f, maxStack: 1, durability: 131 },
  [IT_HOE_S]: { name: '石锄', en: 'Stone Hoe', dmg: 2, atkSpeed: 2, kind: 'hoe', col: 0x8f8f8f, noMine: true, maxStack: 1, durability: 131 },
  [IT_HOE_I]: { name: '铁锄', en: 'Iron Hoe', dmg: 3, atkSpeed: 3, kind: 'hoe', col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 250 },
  [IT_HOE_G]: { name: '金锄', en: 'Golden Hoe', dmg: 1, atkSpeed: 1, kind: 'hoe', col: 0xf2c53d, noMine: true, maxStack: 1, durability: 32 },
  [IT_HOE_D]: { name: '钻石锄', en: 'Diamond Hoe', dmg: 4, atkSpeed: 4, kind: 'hoe', col: 0x4aedd9, noMine: true, maxStack: 1, durability: 1561 },
  // —— 第5波 矛（官方 Mounts of Mayhem 2025-12-10 上线，/w/Spear 信息框 JE 列）：
  //     jab 伤害 木1/石2/铜2/铁3/钻4/金1/合金5；攻速 1.54/1.33/1.18/1.05/0.95/1.05/0.87；
  //     耐久 59/131/190/250/1561/32/2031；4.5 格最大命中距离、2 格最小距离、不能暴击、不能破坏方块。 ——
  [IT_SPEAR_W]: { name: '木矛', en: 'Wooden Spear', kind: 'spear', dmg: 1, atkSpeed: 1.54, col: 0x9a6b39, noMine: true, maxStack: 1, durability: 59 },
  [IT_SPEAR_S]: { name: '石矛', en: 'Stone Spear', kind: 'spear', dmg: 2, atkSpeed: 1.33, col: 0x8f8f8f, noMine: true, maxStack: 1, durability: 131 },
  [IT_SPEAR_C]: { name: '铜矛', en: 'Copper Spear', kind: 'spear', dmg: 2, atkSpeed: 1.18, col: 0xb47350, noMine: true, maxStack: 1, durability: 190 },
  [IT_SPEAR_I]: { name: '铁矛', en: 'Iron Spear', kind: 'spear', dmg: 3, atkSpeed: 1.05, col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 250 },
  [IT_SPEAR_D]: { name: '钻石矛', en: 'Diamond Spear', kind: 'spear', dmg: 4, atkSpeed: 0.95, col: 0x4aedd9, noMine: true, maxStack: 1, durability: 1561 },
  [IT_SPEAR_G]: { name: '金矛', en: 'Golden Spear', kind: 'spear', dmg: 1, atkSpeed: 1.05, col: 0xf2c53d, noMine: true, maxStack: 1, durability: 32 },
  [IT_SPEAR_N]: { name: '下界合金矛', en: 'Netherite Spear', kind: 'spear', dmg: 5, atkSpeed: 0.87, col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 2031 },
  [IT_NETHER_STAR]: { name: '下界之星', en: 'Nether Star', kind: 'netherStar', col: 0xf0ead0, noMine: true, maxStack: 1 }, // R34
  [IT_SKULL_WITHER]: { name: '凋灵骷髅头', en: 'Wither Skeleton Skull', kind: 'witherSkull', col: 0x2a2a2e, noMine: true, maxStack: 64 }, // R34
  [IT_GUNPOWDER]: { name: '火药', en: 'Gunpowder', kind: 'gunpowder', col: 0x8a8a8a, noMine: true },
  [IT_DISC]: { name: '音乐唱片', en: 'Music Disc', kind: 'disc', col: 0x2a2a30, noMine: true, maxStack: 1 },
  [IT_MUSHROOM_STEW]: { name: '蘑菇煲', en: 'Mushroom Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1 },
  // R85：蛋糕改为可放置方块物品（右键实心顶面放置分片蛋糕；食用走方块分片路径，不再作为手持食物直接吃）。
  [IT_CAKE]: { name: '蛋糕', en: 'Cake', kind: 'cake', col: 0xf0ead8, noMine: true, maxStack: 1 },
  [IT_PUMPKIN_PIE]: { name: '南瓜派', en: 'Pumpkin Pie', kind: 'pumpkinPie', col: 0xd8963a, noMine: true, food: 8, sat: 4.8 },
  [IT_BEETROOT_SOUP]: { name: '甜菜汤', en: 'Beetroot Soup', kind: 'stew', col: 0xb04050, noMine: true, food: 6, sat: 7.2, maxStack: 1 },
  // —— R85 农业作物与食物合成链（官方 /w/Mushroom /w/Rabbit_Stew /w/Suspicious_Stew /w/Kelp /
  //    /w/Dried_Kelp /w/Cocoa_Beans /w/Bamboo /w/Glow_Berries /w/Cake）——
  [IT_MUSHROOM_RED]: { name: '红色蘑菇', en: 'Red Mushroom', kind: 'mushroomRed', col: 0xc03028, noMine: true },
  [IT_MUSHROOM_BROWN]: { name: '棕色蘑菇', en: 'Brown Mushroom', kind: 'mushroomBrown', col: 0x9a6b4a, noMine: true },
  // 兔肉煲：官方 10 饥饿 / 12 饱和度；饮用返还空碗（kind 'stew' 通用通道）
  [IT_RABBIT_STEW]: { name: '兔肉煲', en: 'Rabbit Stew', kind: 'stew', col: 0xb87848, noMine: true, food: 10, sat: 12, maxStack: 1 },
  // 谜之炖菜 6 变体：官方花效果表（本项目可用花 6 种）
  [IT_SUSPICIOUS_STEW_DANDELION]: { name: '谜之炖菜', en: 'Suspicious Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1,
    effects: [{ id: 'saturation', chance: 1, seconds: 0, amp: 0 }] },
  [IT_SUSPICIOUS_STEW_POPPY]: { name: '谜之炖菜', en: 'Suspicious Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1,
    effects: [{ id: 'nightVision', chance: 1, seconds: 5, amp: 0 }] },
  [IT_SUSPICIOUS_STEW_ALLIUM]: { name: '谜之炖菜', en: 'Suspicious Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1,
    effects: [{ id: 'fireres', chance: 1, seconds: 4, amp: 0 }] },
  [IT_SUSPICIOUS_STEW_CORNFLOWER]: { name: '谜之炖菜', en: 'Suspicious Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 6, amp: 0 }] },
  [IT_SUSPICIOUS_STEW_AZURE_BLUET]: { name: '谜之炖菜', en: 'Suspicious Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1,
    effects: [{ id: 'blindness', chance: 1, seconds: 6, amp: 0 }] },
  [IT_SUSPICIOUS_STEW_OXEYE_DAISY]: { name: '谜之炖菜', en: 'Suspicious Stew', kind: 'stew', col: 0xc8a06a, noMine: true, food: 6, sat: 7.2, maxStack: 1,
    effects: [{ id: 'regeneration', chance: 1, seconds: 6, amp: 0 }] },
  // 海带 / 干海带（官方 1 饥饿 / 0.6 饱和度；干海带满饥饿仍可食）
  [IT_KELP]: { name: '海带', en: 'Kelp', kind: 'kelp', col: 0x3f6a2a, noMine: true, food: 1, sat: 0.6 },
  [IT_DRIED_KELP]: { name: '干海带', en: 'Dried Kelp', kind: 'driedKelp', col: 0x5a7030, noMine: true, food: 1, sat: 0.6, alwaysEdible: true },
  [IT_COCOA_BEANS]: { name: '可可豆', en: 'Cocoa Beans', kind: 'cocoaBeans', col: 0x8a4a20, noMine: true },
  [IT_BAMBOO]: { name: '竹子', en: 'Bamboo', kind: 'bamboo', col: 0x7a9a3a, noMine: true },
  [IT_BAMBOO_SHOOT]: { name: '竹笋', en: 'Bamboo Shoot', kind: 'bambooShoot', col: 0x9ab05a, noMine: true },
  [IT_GLOW_BERRIES]: { name: '发光浆果', en: 'Glow Berries', kind: 'glowBerries', col: 0xe8a13a, noMine: true, food: 2, sat: 0.4, alwaysEdible: true },
  [IT_GOLDEN_CARROT]: { name: '金胡萝卜', en: 'Golden Carrot', kind: 'gcarrot', col: 0xf0c040, noMine: true, food: 6, sat: 14.4,
    effects: [{ id: 'absorption', chance: 1, seconds: 40, amp: 0 }] }, // 官方：吸收 I（0:40，4 点吸收）
  // —— Day34-35 药水链（官方 Potion；酿造材料边界见 alignment：无地狱原料 → 替代配方）——
  [IT_GLASS_BOTTLE]: { name: '玻璃瓶', en: 'Glass Bottle', kind: 'bottle', col: 0xcfe4ee, noMine: true, maxStack: 16 },
  [IT_WATER_BOTTLE]: { name: '水瓶', en: 'Water Bottle', kind: 'bottleW', col: 0x3a6fd0, noMine: true, maxStack: 1 },
  [IT_POTION_HEAL]:  { name: '治疗药水', en: 'Potion of Healing', kind: 'potionHeal', col: 0xf82423, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'heal', chance: 1, seconds: 0, amp: 0 }] }, // 官方瞬间治疗 I = 4 点
  [IT_POTION_REGEN]: { name: '再生药水', en: 'Potion of Regeneration', kind: 'potionRegen', col: 0xcd5cab, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'regeneration', chance: 1, seconds: 45, amp: 0 }] }, // 官方再生 I 0:45
  [IT_POTION_SPEED]: { name: '速度药水', en: 'Potion of Swiftness', kind: 'potionSpeed', col: 0x7cafc6, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'speed', chance: 1, seconds: 180, amp: 0 }] }, // 官方速度 I 3:00
  [IT_POTION_STRENGTH]: { name: '力量药水', en: 'Potion of Strength', kind: 'potionStrength', col: 0x932423, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'strength', chance: 1, seconds: 180, amp: 0 }] }, // 官方力量 I 3:00
  [IT_SPLASH_POISON]: { name: '喷溅型剧毒', en: 'Splash Potion of Poison', kind: 'potionSplash', col: 0x4e9331, noMine: true, maxStack: 1,
    effects: [{ id: 'poison', chance: 1, seconds: 45, amp: 0 }] }, // D93 起落地效果统一读本表（女巫投掷同源）
  // —— D62 酿造链：下界疣 / 烈焰粉（燃料 + 力量材料）/ 粗制的药水 / 剧毒药水 ——
  [IT_NETHER_WART]: { name: '下界疣', en: 'Nether Wart', kind: 'wart', col: 0x8c1a1a, noMine: true },
  [IT_BLAZE_POWDER]: { name: '烈焰粉', en: 'Blaze Powder', kind: 'blazePowder', col: 0xf0a020, noMine: true },
  [IT_POTION_AWKWARD]: { name: '粗制的药水', en: 'Awkward Potion', kind: 'potionAwkward', col: 0x7a4ab0, noMine: true, maxStack: 1, food: 0, sat: 0 },
  [IT_POTION_POISON]: { name: '剧毒药水', en: 'Potion of Poison', kind: 'potionPoison', col: 0x4e9331, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'poison', chance: 1, seconds: 45, amp: 0 }] }, // 官方剧毒 I 0:45
  [IT_SADDLE]: { name: '鞍', en: 'Saddle', kind: 'saddle', col: 0x8a5a2a, noMine: true, maxStack: 1 },
  // —— 第三轮 30 天（D63+）——
  [IT_SHIELD]: { name: '盾牌', en: 'Shield', kind: 'shield', col: 0x6a4a2a, noMine: true, maxStack: 1, durability: 336 },
  [IT_LEAD]: { name: '拴绳', en: 'Lead', kind: 'lead', col: 0xd8d8e8, noMine: true, maxStack: 1 },
  [IT_MILK_BUCKET]: { name: '奶桶', en: 'Milk Bucket', kind: 'milkBucket', col: 0xf4f4f0, noMine: true, maxStack: 1 },
  [IT_HONEY_BOTTLE]: { name: '蜂蜜瓶', en: 'Honey Bottle', kind: 'honeyBottle', col: 0xe8a13a, noMine: true, maxStack: 1, food: 6, sat: 1.2, alwaysEdible: true }, // R79：官方 /w/Honey_Bottle「restores 6 hunger and 1.2 hunger saturation」——sat 0.4 系登记笔误，对齐官方 1.2；官方蜂蜜瓶饱腹可食（满饥饿仍可饮用于解毒）
  [IT_BOWL]: { name: '碗', en: 'Bowl', kind: 'bowl', col: 0x9a6b39, noMine: true }, // R79：官方 Bowl（汤类容器；3 木板 V 形 → 4，配方见 crafting.ts）
  [IT_SLIME_BALL]: { name: '粘液球', en: 'Slimeball', kind: 'slimeball', col: 0x7ac86a, maxStack: 64 },
  [IT_DISC_CAT]: { name: '音乐唱片（cat）', en: 'Music Disc (cat)', kind: 'disc', col: 0xd0a03a, noMine: true, maxStack: 1 },
  [IT_ARMOR_STAND]: { name: '盔甲架', en: 'Armor Stand', kind: 'armorStand', col: 0xb8a888, maxStack: 16 },
  // 蜘蛛眼：官方 Spider Eye food 2 / sat 3.2，食用 100% 中毒 4s（Effect）
  [IT_SPIDER_EYE]: { name: '蜘蛛眼', en: 'Spider Eye', kind: 'spiderEye', col: 0x7a2828, noMine: true, food: 2, sat: 3.2, effects: [{ id: 'poison', chance: 1, seconds: 4, amp: 0 }] },
  [IT_FERMENTED_SPIDER_EYE]: { name: '发酵蜘蛛眼', en: 'Fermented Spider Eye', kind: 'fermEye', col: 0x5a4a18, noMine: true },
  [IT_PAINTING]: { name: '画', en: 'Painting', kind: 'painting', col: 0xb08040, noMine: true },
  // 虚弱药水：官方 Weakness（Awkward + Fermented Spider Eye）——近战伤害 −4/级，本项目单级
  [IT_POTION_WEAKNESS]: { name: '虚弱药水', en: 'Potion of Weakness', kind: 'potionWeakness', col: 0x484d56, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'weakness', chance: 1, seconds: 90, amp: 0 }] }, // 官方 1:30
  // —— D89 药水修饰（官方 Potion「Modifiers」：红石粉=延长、荧石粉=增强；两者互斥）——
  // 长效（官方「+」）：时长 = 基础 × 8⁄3（速度/力量 3:00→8:00、再生/剧毒 0:45→1:30、虚弱 1:30→4:00）
  [IT_POTION_SPEED_EXT]: { name: '长效速度药水', en: 'Potion of Swiftness (Extended)', kind: 'potionSpeedExt', col: 0x7cafc6, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'speed', chance: 1, seconds: 480, amp: 0 }] }, // 官方 8:00
  [IT_POTION_STRENGTH_EXT]: { name: '长效力量药水', en: 'Potion of Strength (Extended)', kind: 'potionStrengthExt', col: 0x932423, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'strength', chance: 1, seconds: 480, amp: 0 }] }, // 官方 8:00
  [IT_POTION_REGEN_EXT]: { name: '长效再生药水', en: 'Potion of Regeneration (Extended)', kind: 'potionRegenExt', col: 0xcd5cab, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'regeneration', chance: 1, seconds: 90, amp: 0 }] }, // 官方 1:30（JE）
  [IT_POTION_POISON_EXT]: { name: '长效剧毒药水', en: 'Potion of Poison (Extended)', kind: 'potionPoisonExt', col: 0x4e9331, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'poison', chance: 1, seconds: 90, amp: 0 }] }, // 官方 1:30（JE）
  [IT_POTION_WEAKNESS_EXT]: { name: '长效虚弱药水', en: 'Potion of Weakness (Extended)', kind: 'potionWeaknessExt', col: 0x484d56, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'weakness', chance: 1, seconds: 240, amp: 0 }] }, // 官方 4:00
  // 强效（等级 +1、时长减半）：治疗 II 瞬时 8 点；速度/力量 II 1:30；再生 II 0:22.5；剧毒 II 0:21.6（JE）
  [IT_POTION_HEAL_II]: { name: '强效治疗药水', en: 'Potion of Healing II', kind: 'potionHealII', col: 0xf82423, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'heal', chance: 1, seconds: 0, amp: 1 }] }, // 官方 瞬间 8 点
  [IT_POTION_SPEED_II]: { name: '强效速度药水', en: 'Potion of Swiftness II', kind: 'potionSpeedII', col: 0x7cafc6, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'speed', chance: 1, seconds: 90, amp: 1 }] }, // 官方 1:30
  [IT_POTION_STRENGTH_II]: { name: '强效力量药水', en: 'Potion of Strength II', kind: 'potionStrengthII', col: 0x932423, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'strength', chance: 1, seconds: 90, amp: 1 }] }, // 官方 1:30
  [IT_POTION_REGEN_II]: { name: '强效再生药水', en: 'Potion of Regeneration II', kind: 'potionRegenII', col: 0xcd5cab, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'regeneration', chance: 1, seconds: 22.5, amp: 1 }] }, // 官方 0:22.5
  [IT_POTION_POISON_II]: { name: '强效剧毒药水', en: 'Potion of Poison II', kind: 'potionPoisonII', col: 0x4e9331, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'poison', chance: 1, seconds: 21.6, amp: 1 }] }, // 官方 0:21.6（JE）
  // —— D89 弩 + 绊线钩（官方 Crossbow / Tripwire Hook，2026-11 实抓）——
  [IT_CROSSBOW]: { name: '弩', en: 'Crossbow', kind: 'crossbow', col: 0x9a7a4a, noMine: true, maxStack: 1, durability: 465 }, // 官方 JE 耐久 465
  [IT_TRIPWIRE_HOOK]: { name: '绊线钩', en: 'Tripwire Hook', kind: 'tripwireHook', col: 0x9a8a6a, noMine: true }, // 官方可堆叠 64
  // —— D93 喷溅药水全链（效果表与对应饮用型逐项一致；全部不可饮用，只可投掷）——
  [IT_SPLASH_SPEED]: { name: '喷溅型速度药水', en: 'Splash Potion of Swiftness', kind: 'splashSpeed', col: 0x7cafc6, noMine: true, maxStack: 1,
    effects: [{ id: 'speed', chance: 1, seconds: 180, amp: 0 }] }, // 官方：喷溅与饮用时长相同（3:00）
  [IT_SPLASH_HEAL]: { name: '喷溅型治疗药水', en: 'Splash Potion of Healing', kind: 'splashHeal', col: 0xf82423, noMine: true, maxStack: 1,
    effects: [{ id: 'heal', chance: 1, seconds: 0, amp: 0 }] }, // 官方瞬间 4 点
  [IT_SPLASH_REGEN]: { name: '喷溅型再生药水', en: 'Splash Potion of Regeneration', kind: 'splashRegen', col: 0xcd5cab, noMine: true, maxStack: 1,
    effects: [{ id: 'regeneration', chance: 1, seconds: 45, amp: 0 }] },
  [IT_SPLASH_STRENGTH]: { name: '喷溅型力量药水', en: 'Splash Potion of Strength', kind: 'splashStrength', col: 0x932423, noMine: true, maxStack: 1,
    effects: [{ id: 'strength', chance: 1, seconds: 180, amp: 0 }] }, // 官方 3:00
  [IT_SPLASH_WEAKNESS]: { name: '喷溅型虚弱药水', en: 'Splash Potion of Weakness', kind: 'splashWeakness', col: 0x484d56, noMine: true, maxStack: 1,
    effects: [{ id: 'weakness', chance: 1, seconds: 90, amp: 0 }] },
  [IT_SPLASH_POISON_EXT]: { name: '喷溅型长效剧毒', en: 'Splash Potion of Poison (Extended)', kind: 'splashPoisonExt', col: 0x4e9331, noMine: true, maxStack: 1,
    effects: [{ id: 'poison', chance: 1, seconds: 90, amp: 0 }] },
  [IT_SPLASH_POISON_II]: { name: '喷溅型强效剧毒', en: 'Splash Potion of Poison II', kind: 'splashPoisonII', col: 0x4e9331, noMine: true, maxStack: 1,
    effects: [{ id: 'poison', chance: 1, seconds: 21.6, amp: 1 }] },
  [IT_SPLASH_WEAKNESS_EXT]: { name: '喷溅型长效虚弱', en: 'Splash Potion of Weakness (Extended)', kind: 'splashWeaknessExt', col: 0x484d56, noMine: true, maxStack: 1,
    effects: [{ id: 'weakness', chance: 1, seconds: 240, amp: 0 }] },
  // D103：饮用型修饰产物 + 火药得到的喷溅变体（时长与对应饮用型一致）
  [IT_SPLASH_SPEED_EXT]: { name: '喷溅型长效速度药水', en: 'Splash Potion of Swiftness (Extended)', kind: 'splashSpeedExt', col: 0x7cafc6, noMine: true, maxStack: 1,
    effects: [{ id: 'speed', chance: 1, seconds: 480, amp: 0 }] }, // 官方 8:00
  [IT_SPLASH_STRENGTH_EXT]: { name: '喷溅型长效力量药水', en: 'Splash Potion of Strength (Extended)', kind: 'splashStrengthExt', col: 0x932423, noMine: true, maxStack: 1,
    effects: [{ id: 'strength', chance: 1, seconds: 480, amp: 0 }] }, // 官方 8:00
  [IT_SPLASH_REGEN_EXT]: { name: '喷溅型长效再生药水', en: 'Splash Potion of Regeneration (Extended)', kind: 'splashRegenExt', col: 0xcd5cab, noMine: true, maxStack: 1,
    effects: [{ id: 'regeneration', chance: 1, seconds: 90, amp: 0 }] }, // 官方 1:30
  [IT_SPLASH_HEAL_II]: { name: '喷溅型强效治疗药水', en: 'Splash Potion of Healing II', kind: 'splashHealII', col: 0xf82423, noMine: true, maxStack: 1,
    effects: [{ id: 'heal', chance: 1, seconds: 0, amp: 1 }] }, // 官方瞬间 8 点
  [IT_SPLASH_SPEED_II]: { name: '喷溅型强效速度药水', en: 'Splash Potion of Swiftness II', kind: 'splashSpeedII', col: 0x7cafc6, noMine: true, maxStack: 1,
    effects: [{ id: 'speed', chance: 1, seconds: 90, amp: 1 }] }, // 官方 1:30
  [IT_SPLASH_STRENGTH_II]: { name: '喷溅型强效力量药水', en: 'Splash Potion of Strength II', kind: 'splashStrengthII', col: 0x932423, noMine: true, maxStack: 1,
    effects: [{ id: 'strength', chance: 1, seconds: 90, amp: 1 }] }, // 官方 1:30
  [IT_SPLASH_REGEN_II]: { name: '喷溅型强效再生药水', en: 'Splash Potion of Regeneration II', kind: 'splashRegenII', col: 0xcd5cab, noMine: true, maxStack: 1,
    effects: [{ id: 'regeneration', chance: 1, seconds: 22.5, amp: 1 }] }, // 官方 0:22.5
  // 烟花火箭（D93）：纸+火药合成；右键垂直升空 + 尾迹 + 顶点多色爆裂；弩可发射（D94）
  [IT_FIREWORK_ROCKET]: { name: '烟花火箭', en: 'Firework Rocket', kind: 'firework', col: 0xd8d8e8, noMine: true, maxStack: 1 },
  // —— 第四轮批次 A（D104-108）——
  // 三叉戟：官方近战/投掷均 8 伤害、耐久 250、攻击速度 1.1（/w/Trident）；投掷走 fx 的 trident 弹射物
  [IT_TRIDENT]: { name: '三叉戟', en: 'Trident', kind: 'trident', col: 0x3e7c56, noMine: true, maxStack: 1, durability: 250, dmg: 9, atkSpeed: 1.1 }, // 第5波口径校准：官方近战总伤 9（/w/Weapon）
  // 打火石：官方耐久 64（/w/Flint_and_Steel）；右键点燃生物（fireT 4s）或激活 TNT
  [IT_FLINT_AND_STEEL]: { name: '打火石', en: 'Flint and Steel', kind: 'flintSteel', col: 0x9a9aa2, noMine: true, maxStack: 1, durability: 64 },
  // 附魔金苹果：官方 /w/Golden_Apple（Enchanted）——食物 4/9.6、吸收 IV 2:00、再生 II 0:20、抗火 5:00、抗性 5:00
  [IT_ENCH_GOLDEN_APPLE]: { name: '附魔金苹果', en: 'Enchanted Golden Apple', kind: 'enchApple', col: 0xf0b000, noMine: true, food: 4, sat: 9.6, alwaysEdible: true,
    effects: [
      { id: 'absorption', chance: 1, seconds: 120, amp: 3 },
      { id: 'regeneration', chance: 1, seconds: 20, amp: 1 },
      { id: 'fireres', chance: 1, seconds: 300, amp: 0 },
      { id: 'resistance', chance: 1, seconds: 300, amp: 0 },
    ] },
  // 经验瓶：官方 Bottle o' Enchanting（投掷物，落地 3-11 经验球；官方无合成配方）
  [IT_EXP_BOTTLE]: { name: '经验瓶', en: 'Bottle o\' Enchanting', kind: 'expBottle', col: 0x8fd44f, noMine: true },
  // 金粒：官方 Gold Nugget（金锭 ⇄ 9 粒；无独立用途除合成）
  [IT_GOLD_NUGGET]: { name: '金粒', en: 'Gold Nugget', kind: 'goldNugget', col: 0xf2c53d, noMine: true },
  // 闪烁的西瓜片：官方 Glistering Melon（不可食用；治疗药水官方酿造原料）
  [IT_GLISTERING_MELON]: { name: '闪烁的西瓜片', en: 'Glistering Melon', kind: 'glisterMelon', col: 0xe8c858, noMine: true },
  // 探险家地图：官方 Explorer Map（本项目替代 = 制图师交易获得，右键定位最近雪屋/沉船并加地图标记）
  [IT_EXPLORER_MAP]: { name: '探险家地图', en: 'Explorer Map', kind: 'explorerMap', col: 0xd8c890, noMine: true, maxStack: 1 },
  // D126 飞行时长 2/3 级烟花（官方 Flight Duration；名称为本项目自制）
  [IT_FIREWORK_2]: { name: '长效烟花火箭', en: 'Long-Flight Firework Rocket', kind: 'firework', col: 0xe8e0a0, noMine: true, maxStack: 1 },
  [IT_FIREWORK_3]: { name: '超长烟花火箭', en: 'Grand-Flight Firework Rocket', kind: 'firework', col: 0xf0d870, noMine: true, maxStack: 1 },
  // 兔子链（官方 /w/Rabbit：hide 4→皮革、兔脚为稀有掉落与酿造材料（本项目无跳跃效果，作收藏/猫送礼）、生兔肉 3/1.8、熟兔肉 5/6）
  [IT_RABBIT_HIDE]: { name: '兔子皮', en: 'Rabbit Hide', kind: 'rabbitHide', col: 0xc8b090, noMine: true },
  [IT_RABBIT_FOOT]: { name: '兔子脚', en: 'Rabbit\'s Foot', kind: 'rabbitFoot', col: 0xe8dcc8, noMine: true },
  [IT_COMPASS]: { name: '指南针', en: 'Compass', kind: 'compass', col: 0xd8d8d8, noMine: true },   // D182：右键指向家点/重生点
  [IT_CLOCK]: { name: '时钟', en: 'Clock', kind: 'clock', col: 0xf2c53d, noMine: true },           // D183：右键显示昼夜时刻与月相
  [IT_SALMON]: { name: '鲑鱼', en: 'Salmon', food: 2, sat: 0.4, kind: 'fishSalmon', col: 0xb44a3a, noMine: true },             // D193 官方 2/0.4
  [IT_SALMON_COOKED]: { name: '熟鲑鱼', en: 'Cooked Salmon', food: 6, sat: 9.6, kind: 'fishSalmonCooked', col: 0xc86a4a, noMine: true }, // D193 官方 6/9.6
  [IT_PUFFERFISH]: { name: '河豚', en: 'Pufferfish', food: 1, sat: 0.2, kind: 'fishPuffer', col: 0xe8c04a, noMine: true,
    effects: [{ id: 'poison', chance: 1, seconds: 60, amp: 1 }, { id: 'nausea', chance: 1, seconds: 15, amp: 0 }, { id: 'hunger', chance: 1, seconds: 15, amp: 2 }] }, // D194 官方食用：中毒 II 60s + 反胃 I 15s + 饥饿 III 15s
  [IT_TROPICAL_FISH]: { name: '热带鱼', en: 'Tropical Fish', food: 1, sat: 0.2, kind: 'fishTropical', col: 0x5ac8c8, noMine: true },  // D195 官方 1/0.2
  [IT_POTION_WATER_BREATHING]: { name: '水肺药水', en: 'Potion of Water Breathing', kind: 'potionWaterBreathing', col: 0x2a5ac8, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'waterBreathing', chance: 1, seconds: 180, amp: 0 }] },  // D197 官方 3:00
  [IT_POTION_WATER_BREATHING_EXT]: { name: '长效水肺药水', en: 'Potion of Water Breathing +', kind: 'potionWaterBreathingExt', col: 0x2a5ac8, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'waterBreathing', chance: 1, seconds: 480, amp: 0 }] },  // D197 官方 + 8:00
  [IT_POTION_NIGHT_VISION]: { name: '夜视药水', en: 'Potion of Night Vision', kind: 'potionNightVision', col: 0x1a1a6a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'nightVision', chance: 1, seconds: 180, amp: 0 }] },     // D198 官方 3:00
  [IT_POTION_NIGHT_VISION_EXT]: { name: '长效夜视药水', en: 'Potion of Night Vision +', kind: 'potionNightVisionExt', col: 0x1a1a6a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'nightVision', chance: 1, seconds: 480, amp: 0 }] },     // D198 官方 + 8:00
  [IT_SPLASH_WATER_BREATHING]: { name: '喷溅型水肺药水', en: 'Splash Potion of Water Breathing', kind: 'splashWaterBreathing', col: 0x2a5ac8, noMine: true, maxStack: 1,
    effects: [{ id: 'waterBreathing', chance: 1, seconds: 180, amp: 0 }] },  // D197 官方：喷溅与饮用时长相同
  [IT_SPLASH_WATER_BREATHING_EXT]: { name: '喷溅型长效水肺药水', en: 'Splash Potion of Water Breathing +', kind: 'splashWaterBreathingExt', col: 0x2a5ac8, noMine: true, maxStack: 1,
    effects: [{ id: 'waterBreathing', chance: 1, seconds: 480, amp: 0 }] },
  [IT_SPLASH_NIGHT_VISION]: { name: '喷溅型夜视药水', en: 'Splash Potion of Night Vision', kind: 'splashNightVision', col: 0x1a1a6a, noMine: true, maxStack: 1,
    effects: [{ id: 'nightVision', chance: 1, seconds: 180, amp: 0 }] },
  [IT_SPLASH_NIGHT_VISION_EXT]: { name: '喷溅型长效夜视药水', en: 'Splash Potion of Night Vision +', kind: 'splashNightVisionExt', col: 0x1a1a6a, noMine: true, maxStack: 1,
    effects: [{ id: 'nightVision', chance: 1, seconds: 480, amp: 0 }] },
  [IT_POTION_SLOW_FALLING]: { name: '缓降药水', en: 'Potion of Slow Falling', kind: 'potionSlowFalling', col: 0x9ac8d8, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'slowFalling', chance: 1, seconds: 90, amp: 0 }] },   // D199 官方 1:30
  [IT_POTION_SLOW_FALLING_EXT]: { name: '长效缓降药水', en: 'Potion of Slow Falling +', kind: 'potionSlowFallingExt', col: 0x9ac8d8, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'slowFalling', chance: 1, seconds: 240, amp: 0 }] },  // D199 官方 + 4:00
  [IT_POTION_LEAPING]: { name: '跳跃药水', en: 'Potion of Leaping', kind: 'potionLeaping', col: 0x8ac83a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 180, amp: 0 }] },    // D200 官方 3:00
  [IT_POTION_LEAPING_EXT]: { name: '长效跳跃药水', en: 'Potion of Leaping +', kind: 'potionLeapingExt', col: 0x8ac83a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 480, amp: 0 }] },    // D200 官方 + 8:00
  [IT_POTION_LEAPING_II]: { name: '强力跳跃药水', en: 'Potion of Leaping II', kind: 'potionLeapingII', col: 0x8ac83a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 90, amp: 1 }] },     // D200 官方 II 1:30
  [IT_POTION_INVIS]: { name: '隐身药水', en: 'Potion of Invisibility', kind: 'potionInvis', col: 0xb0b0c8, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'invisibility', chance: 1, seconds: 180, amp: 0 }] }, // D201 官方 3:00
  [IT_POTION_INVIS_EXT]: { name: '长效隐身药水', en: 'Potion of Invisibility +', kind: 'potionInvisExt', col: 0xb0b0c8, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'invisibility', chance: 1, seconds: 480, amp: 0 }] }, // D201 官方 + 8:00
  [IT_POTION_HARMING]: { name: '伤害药水', en: 'Potion of Harming', kind: 'potionHarming', col: 0x8a2a2a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'instantDamage', chance: 1, seconds: 0, amp: 0 }] },  // D202 官方瞬时 6 HP
  [IT_POTION_HARMING_II]: { name: '强力伤害药水', en: 'Potion of Harming II', kind: 'potionHarmingII', col: 0x8a2a2a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'instantDamage', chance: 1, seconds: 0, amp: 1 }] },  // D202 官方瞬时 12 HP
  [IT_POTION_SLOWNESS]: { name: '缓慢药水', en: 'Potion of Slowness', kind: 'potionSlowness', col: 0x7a8a9a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'slowness', chance: 1, seconds: 90, amp: 0 }] },      // D203 官方 1:30
  [IT_POTION_SLOWNESS_EXT]: { name: '长效缓慢药水', en: 'Potion of Slowness +', kind: 'potionSlownessExt', col: 0x7a8a9a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'slowness', chance: 1, seconds: 240, amp: 0 }] },     // D203 官方 + 4:00
  [IT_POTION_SLOWNESS_IV]: { name: '缓慢药水 IV', en: 'Potion of Slowness IV', kind: 'potionSlownessIV', col: 0x7a8a9a, noMine: true, maxStack: 1, food: 0, sat: 0,
    effects: [{ id: 'slowness', chance: 1, seconds: 20, amp: 3 }] },      // D203 官方 IV 0:20（-60%）
  [IT_SPLASH_SLOW_FALLING]: { name: '喷溅型缓降药水', en: 'Splash Potion of Slow Falling', kind: 'splashSlowFalling', col: 0x9ac8d8, noMine: true, maxStack: 1,
    effects: [{ id: 'slowFalling', chance: 1, seconds: 90, amp: 0 }] },
  [IT_SPLASH_SLOW_FALLING_EXT]: { name: '喷溅型长效缓降药水', en: 'Splash Potion of Slow Falling +', kind: 'splashSlowFallingExt', col: 0x9ac8d8, noMine: true, maxStack: 1,
    effects: [{ id: 'slowFalling', chance: 1, seconds: 240, amp: 0 }] },
  [IT_SPLASH_LEAPING]: { name: '喷溅型跳跃药水', en: 'Splash Potion of Leaping', kind: 'splashLeaping', col: 0x8ac83a, noMine: true, maxStack: 1,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 180, amp: 0 }] },
  [IT_SPLASH_LEAPING_EXT]: { name: '喷溅型长效跳跃药水', en: 'Splash Potion of Leaping +', kind: 'splashLeapingExt', col: 0x8ac83a, noMine: true, maxStack: 1,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 480, amp: 0 }] },
  [IT_SPLASH_LEAPING_II]: { name: '喷溅型强力跳跃药水', en: 'Splash Potion of Leaping II', kind: 'splashLeapingII', col: 0x8ac83a, noMine: true, maxStack: 1,
    effects: [{ id: 'jumpBoost', chance: 1, seconds: 90, amp: 1 }] },
  [IT_SPLASH_INVIS]: { name: '喷溅型隐身药水', en: 'Splash Potion of Invisibility', kind: 'splashInvis', col: 0xb0b0c8, noMine: true, maxStack: 1,
    effects: [{ id: 'invisibility', chance: 1, seconds: 180, amp: 0 }] },
  [IT_SPLASH_INVIS_EXT]: { name: '喷溅型长效隐身药水', en: 'Splash Potion of Invisibility +', kind: 'splashInvisExt', col: 0xb0b0c8, noMine: true, maxStack: 1,
    effects: [{ id: 'invisibility', chance: 1, seconds: 480, amp: 0 }] },
  [IT_SPLASH_HARMING]: { name: '喷溅型伤害药水', en: 'Splash Potion of Harming', kind: 'splashHarming', col: 0x8a2a2a, noMine: true, maxStack: 1,
    effects: [{ id: 'instantDamage', chance: 1, seconds: 0, amp: 0 }] },
  [IT_SPLASH_HARMING_II]: { name: '喷溅型强力伤害药水', en: 'Splash Potion of Harming II', kind: 'splashHarmingII', col: 0x8a2a2a, noMine: true, maxStack: 1,
    effects: [{ id: 'instantDamage', chance: 1, seconds: 0, amp: 1 }] },
  [IT_SPLASH_SLOWNESS]: { name: '喷溅型缓慢药水', en: 'Splash Potion of Slowness', kind: 'splashSlowness', col: 0x7a8a9a, noMine: true, maxStack: 1,
    effects: [{ id: 'slowness', chance: 1, seconds: 90, amp: 0 }] },
  [IT_SPLASH_SLOWNESS_EXT]: { name: '喷溅型长效缓慢药水', en: 'Splash Potion of Slowness +', kind: 'splashSlownessExt', col: 0x7a8a9a, noMine: true, maxStack: 1,
    effects: [{ id: 'slowness', chance: 1, seconds: 240, amp: 0 }] },
  [IT_SPLASH_SLOWNESS_IV]: { name: '喷溅型缓慢药水 IV', en: 'Splash Potion of Slowness IV', kind: 'splashSlownessIV', col: 0x7a8a9a, noMine: true, maxStack: 1,
    effects: [{ id: 'slowness', chance: 1, seconds: 20, amp: 3 }] },
  [IT_INK_SAC]: { name: '墨囊', en: 'Ink Sac', kind: 'inkSac', col: 0x1a2438, noMine: true }, // R7-C D206：鱿鱼掉落，可合成黑染料
  [IT_RABBIT_RAW]: { name: '生兔肉', en: 'Raw Rabbit', kind: 'rabbitRaw', col: 0xd8a898, noMine: true, food: 3, sat: 1.8 },
  [IT_RABBIT_COOKED]: { name: '熟兔肉', en: 'Cooked Rabbit', kind: 'rabbitCooked', col: 0xb87848, noMine: true, food: 5, sat: 6 },
  [IT_PHANTOM_MEMBRANE]: { name: '幻翼膜', en: 'Phantom Membrane', kind: 'phantomMembrane', col: 0xb8c8d8, noMine: true },
  // —— Day8 新作物链物品（官方 Food table：甜菜根 1/0.4？→ 见下注；西瓜片 2/1.2）——
  // 官方数值出处：minecraft.wiki/w/Beetroot（甜菜根恢复 1 饥饿 / 0.4 饱和度）、
  // /w/Melon（西瓜片恢复 2 饥饿 / 1.2 饱和度）、/w/Sugar、/w/Paper。
  [IT_SUGAR]: { name: '糖', en: 'Sugar', kind: 'sugar', col: 0xf4f4f4, noMine: true },
  [IT_PAPER]: { name: '纸', en: 'Paper', kind: 'paper', col: 0xf0ede4, noMine: true },
  [IT_BEETROOT]: { name: '甜菜根', en: 'Beetroot', food: 1, sat: 0.4, kind: 'beetroot', col: 0x9c3054, noMine: true },
  [IT_BEETROOT_SEEDS]: { name: '甜菜种子', en: 'Beetroot Seeds', plant: true, plantCrop: CROP_BEETROOT, kind: 'beetrootSeeds', col: 0xa84848, noMine: true },
  [IT_MELON_SLICE]: { name: '西瓜片', en: 'Melon Slice', food: 2, sat: 1.2, kind: 'melonSlice', col: 0xe8582a, noMine: true },
  [IT_MELON_SEEDS]: { name: '西瓜种子', en: 'Melon Seeds', plant: true, plantCrop: CROP_MELON_STEM, kind: 'melonSeeds', col: 0x4a8f2a, noMine: true },
  [IT_PUMPKIN_SEEDS]: { name: '南瓜种子', en: 'Pumpkin Seeds', plant: true, plantCrop: CROP_PUMPKIN_STEM, kind: 'pumpkinSeeds', col: 0xc07830, noMine: true },
  // R67 甜浆果（官方 Food table：2/0.4；可种植——种植分支在 interaction 按 s.type 特判落
  // SWEET_BERRY_BUSH ext 方块，不走 plantCrop 通道（ext 921 无 u8 作物族编码）。
  // kind 复用 beetroot 轮廓（creative_icon_data 不在本批白名单——既有像素图标近似，边界记录）。
  [IT_SWEET_BERRIES]: { name: '甜浆果', en: 'Sweet Berries', food: 2, sat: 0.4, kind: 'beetroot', col: 0xb04050, noMine: true },
  // —— R80 生物点亮与繁殖接线：命名牌 / 绯红·诡异菌（物品段 432-434）——
  [IT_NAME_TAG]: { name: '命名牌', en: 'Name Tag', kind: 'nameTag', col: 0xc8b878, noMine: true },
  [IT_CRIMSON_FUNGUS]: { name: '绯红菌', en: 'Crimson Fungus', kind: 'fungusCrimson', col: 0x8a1a1a, noMine: true },
  [IT_WARPED_FUNGUS]: { name: '诡异菌', en: 'Warped Fungus', kind: 'fungusWarped', col: 0x1a5a5a, noMine: true },
  // —— 护甲（官方 Armor 词条的护甲点数 / 耐久表；钻石护甲另有韧性 2/件，全套 8）——
  [IT_LEATHER_HELMET]: { name: '皮革帽子', en: 'Leather Cap', armor: 1, kind: 'helmet', col: 0xa06540, noMine: true, maxStack: 1, durability: 55 }, // R86 官方默认染色 #A06540
  [IT_LEATHER_CHESTPLATE]: { name: '皮革外套', en: 'Leather Tunic', armor: 3, kind: 'chestplate', col: 0xa06540, noMine: true, maxStack: 1, durability: 80 },
  [IT_LEATHER_LEGGINGS]: { name: '皮革裤子', en: 'Leather Pants', armor: 2, kind: 'leggings', col: 0xa06540, noMine: true, maxStack: 1, durability: 75 },
  [IT_LEATHER_BOOTS]: { name: '皮革靴子', en: 'Leather Boots', armor: 1, kind: 'boots', col: 0xa06540, noMine: true, maxStack: 1, durability: 65 },
  [IT_IRON_LEGGINGS]: { name: '铁护腿', en: 'Iron Leggings', armor: 5, kind: 'leggings', col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 225 },
  [IT_IRON_BOOTS]: { name: '铁靴子', en: 'Iron Boots', armor: 2, kind: 'boots', col: 0xd8d8d8, noMine: true, maxStack: 1, durability: 195 },
  [IT_GOLD_HELMET]: { name: '金头盔', en: 'Golden Helmet', armor: 2, kind: 'helmet', col: 0xf2c53d, noMine: true, maxStack: 1, durability: 77 },
  [IT_GOLD_CHESTPLATE]: { name: '金胸甲', en: 'Golden Chestplate', armor: 5, kind: 'chestplate', col: 0xf2c53d, noMine: true, maxStack: 1, durability: 112 },
  [IT_GOLD_LEGGINGS]: { name: '金护腿', en: 'Golden Leggings', armor: 3, kind: 'leggings', col: 0xf2c53d, noMine: true, maxStack: 1, durability: 105 },
  [IT_GOLD_BOOTS]: { name: '金靴子', en: 'Golden Boots', armor: 1, kind: 'boots', col: 0xf2c53d, noMine: true, maxStack: 1, durability: 91 },
  [IT_DIAMOND_HELMET]: { name: '钻石头盔', en: 'Diamond Helmet', armor: 3, tough: 2, kind: 'helmet', col: 0x4aedd9, noMine: true, maxStack: 1, durability: 363 },
  [IT_DIAMOND_CHESTPLATE]: { name: '钻石胸甲', en: 'Diamond Chestplate', armor: 8, tough: 2, kind: 'chestplate', col: 0x4aedd9, noMine: true, maxStack: 1, durability: 528 },
  [IT_DIAMOND_LEGGINGS]: { name: '钻石护腿', en: 'Diamond Leggings', armor: 6, tough: 2, kind: 'leggings', col: 0x4aedd9, noMine: true, maxStack: 1, durability: 495 },
  [IT_DIAMOND_BOOTS]: { name: '钻石靴子', en: 'Diamond Boots', armor: 3, tough: 2, kind: 'boots', col: 0x4aedd9, noMine: true, maxStack: 1, durability: 429 },
};

// —— R80 刷怪蛋定义：SPAWN_EGGS 表驱动循环注册（435..486 连续 52 枚；名字 = 「{生物}刷怪蛋」，
//  kind 共用 'spawnEgg' 蛋形轮廓，蛋体/斑点色按 SPAWN_EGGS 的 col/col2 上色——creative_icon_data
//  的 itemTone 走 spawnEgg 分支。官方贴图未下载，配色为项目程序化近似口径）——
for (let i = 0; i < SPAWN_EGGS.length; i++) {
  const e = SPAWN_EGGS[i]!;
  ITEMS[IT_SPAWN_EGG_BASE + i] = {
    name: `${e.zh}刷怪蛋`, en: `${e.en} Spawn Egg`, kind: 'spawnEgg',
    col: e.col, col2: e.col2, noMine: true,
  };
}
// R86：扩展刷怪蛋 3 枚（1422-1424，骆驼/鹦鹉/豹猫；表驱动与 R80 同型）
for (const e of SPAWN_EGG_EXTRA) {
  ITEMS[e.id] = {
    name: `${e.zh}刷怪蛋`, en: `${e.en} Spawn Egg`, kind: 'spawnEgg',
    col: e.col, col2: e.col2, noMine: true,
  };
}

// —— D106 药水箭定义：循环生成（名字/颜色/效果复制对应喷溅药水；契约对拍此表保证 16 对齐）——
export const TIPPED_OF_SPLASH: ReadonlyArray<readonly [number, number]> = [
  [IT_SPLASH_POISON, IT_TIPPED_POISON], [IT_SPLASH_SPEED, IT_TIPPED_SPEED], [IT_SPLASH_HEAL, IT_TIPPED_HEAL],
  [IT_SPLASH_REGEN, IT_TIPPED_REGEN], [IT_SPLASH_STRENGTH, IT_TIPPED_STRENGTH], [IT_SPLASH_WEAKNESS, IT_TIPPED_WEAKNESS],
  [IT_SPLASH_POISON_EXT, IT_TIPPED_POISON_EXT], [IT_SPLASH_POISON_II, IT_TIPPED_POISON_II], [IT_SPLASH_WEAKNESS_EXT, IT_TIPPED_WEAKNESS_EXT],
  [IT_SPLASH_SPEED_EXT, IT_TIPPED_SPEED_EXT], [IT_SPLASH_STRENGTH_EXT, IT_TIPPED_STRENGTH_EXT], [IT_SPLASH_REGEN_EXT, IT_TIPPED_REGEN_EXT],
  [IT_SPLASH_HEAL_II, IT_TIPPED_HEAL_II], [IT_SPLASH_SPEED_II, IT_TIPPED_SPEED_II], [IT_SPLASH_STRENGTH_II, IT_TIPPED_STRENGTH_II], [IT_SPLASH_REGEN_II, IT_TIPPED_REGEN_II],
  [IT_SPLASH_SLOWNESS, IT_TIPPED_SLOWNESS], [IT_SPLASH_SLOWNESS_EXT, IT_TIPPED_SLOWNESS_EXT], [IT_SPLASH_SLOWNESS_IV, IT_TIPPED_SLOWNESS_IV], // R9-F D267 官方 Stray 缓速箭
];
for (const [splash, tipped] of TIPPED_OF_SPLASH) {
  const p = ITEMS[splash];
  if (!p) throw new Error('tipped arrow missing splash base: ' + splash);
  ITEMS[tipped] = {
    name: p.name.replace('喷溅型', '') + '箭',
    en: (p.en ?? 'Arrow').replace('Splash Potion of ', '') + ' Arrow',
    kind: 'tippedArrow', col: p.col, noMine: true, maxStack: 1,
    effects: (p.effects ?? []).map(e => ({ ...e })),
  };
}
/** 药水箭 id 集合（弓弹药判定用）。 */
export const TIPPED_IDS: ReadonlySet<number> = new Set(TIPPED_OF_SPLASH.map(x => x[1]));
// —— 第6波 药水酿造分支（2026-11-21 官方 /w/Brewing 实抓）：抗火 / 平凡·浓稠 / 幸运 / 1.21 四药 ——
// 官方酿造：粗制 + 岩浆膏 → 抗火 3:00（红石 → 8:00，无增强版）；
//   水瓶 + 糖/红石/兔子脚/闪烁西瓜/蜘蛛眼/岩浆膏/烈焰粉/旋风棒/石头/蛛网/粘液块 → 平凡（无效果）；
//   水瓶 + 荧石粉 → 浓稠（无效果）；水瓶 + 发酵蜘蛛眼 → 虚弱（唯一不经粗制的效果药水）。
//   幸运药水 Java 不可酿造（仅创造/命令），喷溅/滞留版同创造来源。
//   1.21：粗制 + 旋风棒/蛛网/粘液块/石头 → 蓄风/盘丝/渗浆/虫蚀 各 3:00，均无延长/增强。
// 效果消费：抗火沿用 survival 岩浆免疫；幸运接钓鱼宝藏几率（interaction）；1.21 死亡效果见
//   survival/fx（盘丝铺蛛网、渗浆生 2 只史莱姆、蓄风风爆击退；虫蚀需蠹虫——项目无该生物，边界）。
// 注：ITEMS 主对象已在下方闭合；本段与滞留生成同走 Object.assign（保持「只能追加在末尾」纪律，
// 也避免把数百行药水条目塞进主对象字面量造成合并冲突）。
Object.assign(ITEMS, {
[IT_MAGMA_CREAM]: { name: '岩浆膏', en: 'Magma Cream', kind: 'magmaCream', col: 0xf07830, noMine: true },
[IT_POTION_FIRE_RES]: { name: '抗火药水', en: 'Potion of Fire Resistance', kind: 'potionFireRes', col: 0xf0a020, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'fireres', chance: 1, seconds: 180, amp: 0 }] }, // 官方 3:00
[IT_POTION_FIRE_RES_EXT]: { name: '长效抗火药水', en: 'Potion of Fire Resistance +', kind: 'potionFireResExt', col: 0xf0a020, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'fireres', chance: 1, seconds: 480, amp: 0 }] }, // 官方 8:00
[IT_SPLASH_FIRE_RES]: { name: '喷溅型抗火药水', en: 'Splash Potion of Fire Resistance', kind: 'splashFireRes', col: 0xf0a020, noMine: true, maxStack: 1,
  effects: [{ id: 'fireres', chance: 1, seconds: 180, amp: 0 }] },
[IT_SPLASH_FIRE_RES_EXT]: { name: '喷溅型长效抗火药水', en: 'Splash Potion of Fire Resistance +', kind: 'splashFireResExt', col: 0xf0a020, noMine: true, maxStack: 1,
  effects: [{ id: 'fireres', chance: 1, seconds: 480, amp: 0 }] },
[IT_POTION_MUNDANE]: { name: '平凡的药水', en: 'Mundane Potion', kind: 'potionMundane', col: 0x8a6a9a, noMine: true, maxStack: 1, food: 0, sat: 0 },
[IT_POTION_THICK]: { name: '浓稠的药水', en: 'Thick Potion', kind: 'potionThick', col: 0x9a8a5a, noMine: true, maxStack: 1, food: 0, sat: 0 },
[IT_POTION_LUCK]: { name: '幸运药水', en: 'Potion of Luck', kind: 'potionLuck', col: 0x3ac14a, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'luck', chance: 1, seconds: 300, amp: 0 }] }, // 官方 5:00（不可酿造）
[IT_SPLASH_LUCK]: { name: '喷溅型幸运药水', en: 'Splash Potion of Luck', kind: 'splashLuck', col: 0x3ac14a, noMine: true, maxStack: 1,
  effects: [{ id: 'luck', chance: 1, seconds: 300, amp: 0 }] },
[IT_BREEZE_ROD]: { name: '旋风棒', en: 'Breeze Rod', kind: 'breezeRod', col: 0x8ac8d8, noMine: true },
[IT_POTION_WIND_CHARGED]: { name: '蓄风药水', en: 'Potion of Wind Charged', kind: 'potionWindCharged', col: 0xb8e8f0, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'windCharged', chance: 1, seconds: 180, amp: 0 }] },
[IT_POTION_WEAVING]: { name: '盘丝药水', en: 'Potion of Weaving', kind: 'potionWeaving', col: 0xe0e0e8, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'weaving', chance: 1, seconds: 180, amp: 0 }] },
[IT_POTION_OOZING]: { name: '渗浆药水', en: 'Potion of Oozing', kind: 'potionOozing', col: 0x7ac86a, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'oozing', chance: 1, seconds: 180, amp: 0 }] },
[IT_POTION_INFESTATION]: { name: '虫蚀药水', en: 'Potion of Infestation', kind: 'potionInfestation', col: 0x8a8a50, noMine: true, maxStack: 1, food: 0, sat: 0,
  effects: [{ id: 'infested', chance: 1, seconds: 180, amp: 0 }] },
[IT_SPLASH_WIND_CHARGED]: { name: '喷溅型蓄风药水', en: 'Splash Potion of Wind Charged', kind: 'splashWindCharged', col: 0xb8e8f0, noMine: true, maxStack: 1,
  effects: [{ id: 'windCharged', chance: 1, seconds: 180, amp: 0 }] },
[IT_SPLASH_WEAVING]: { name: '喷溅型盘丝药水', en: 'Splash Potion of Weaving', kind: 'splashWeaving', col: 0xe0e0e8, noMine: true, maxStack: 1,
  effects: [{ id: 'weaving', chance: 1, seconds: 180, amp: 0 }] },
[IT_SPLASH_OOZING]: { name: '喷溅型渗浆药水', en: 'Splash Potion of Oozing', kind: 'splashOozing', col: 0x7ac86a, noMine: true, maxStack: 1,
  effects: [{ id: 'oozing', chance: 1, seconds: 180, amp: 0 }] },
[IT_SPLASH_INFESTATION]: { name: '喷溅型虫蚀药水', en: 'Splash Potion of Infestation', kind: 'splashInfestation', col: 0x8a8a50, noMine: true, maxStack: 1,
  effects: [{ id: 'infested', chance: 1, seconds: 180, amp: 0 }] },
[IT_NAUTILUS_SHELL]: { name: '鹦鹉螺壳', en: 'Nautilus Shell', kind: 'nautilusShell', col: 0xd8c8b8, noMine: true }, // 钓鱼宝藏
[IT_HEART_OF_THE_SEA]: { name: '海洋之心', en: 'Heart of the Sea', kind: 'heartOfTheSea', col: 0x3ad0d0, noMine: true }, // 海滩带宝箱
});
/* —— R86 第8波（2026-11-21）：驯服/骑乘/装备扩展物品 1422-1442 ——
 * 官方实抓：/w/Copper_Sword（5 伤 / 1.6 速 / 190 耐久 / 附魔 13）、/w/Copper_Pickaxe（3 伤 / 1.2 速 /
 * 190 / 挖掘效率 5 / 等级 1）、/w/Copper_Axe（9 伤 / 0.8 / 190）、/w/Copper_Shovel（3.5 伤 / 1.0 / 190）、
 * /w/Copper_Hoe（1 伤 / 2 / 190）、/w/Copper_Armor（2/4/3/1，耐久 121/176/165/143，全套 10 点）；
 * /w/Armor + 各 Chainmail_* 页（2/5/4/1，耐久 165/240/225/195，官方不可合成）；
 * /w/Horse_Armor（护甲点 3/4/5/7/11，无耐久；仅成年马可装备）。 */
Object.assign(ITEMS, {
[IT_HORSE_ARMOR_LEATHER]: { name: '皮革马铠', en: 'Leather Horse Armor', kind: 'horseArmor', col: 0x8a5a2a, noMine: true, maxStack: 1 },
[IT_HORSE_ARMOR_COPPER]: { name: '铜马铠', en: 'Copper Horse Armor', kind: 'horseArmor', col: 0xc87a50, noMine: true, maxStack: 1 },
[IT_HORSE_ARMOR_IRON]: { name: '铁马铠', en: 'Iron Horse Armor', kind: 'horseArmor', col: 0xd8d8d8, noMine: true, maxStack: 1 },
[IT_HORSE_ARMOR_GOLD]: { name: '金马铠', en: 'Golden Horse Armor', kind: 'horseArmor', col: 0xf2c53d, noMine: true, maxStack: 1 },
[IT_HORSE_ARMOR_DIAMOND]: { name: '钻石马铠', en: 'Diamond Horse Armor', kind: 'horseArmor', col: 0x4aedd9, noMine: true, maxStack: 1 },
[IT_CHAINMAIL_HELMET]: { name: '锁链头盔', en: 'Chainmail Helmet', armor: 2, kind: 'helmet', col: 0x9a9aa2, noMine: true, maxStack: 1, durability: 165 },
[IT_CHAINMAIL_CHESTPLATE]: { name: '锁链胸甲', en: 'Chainmail Chestplate', armor: 5, kind: 'chestplate', col: 0x9a9aa2, noMine: true, maxStack: 1, durability: 240 },
[IT_CHAINMAIL_LEGGINGS]: { name: '锁链护腿', en: 'Chainmail Leggings', armor: 4, kind: 'leggings', col: 0x9a9aa2, noMine: true, maxStack: 1, durability: 225 },
[IT_CHAINMAIL_BOOTS]: { name: '锁链靴子', en: 'Chainmail Boots', armor: 1, kind: 'boots', col: 0x9a9aa2, noMine: true, maxStack: 1, durability: 195 },
[IT_SWORD_C]: { name: '铜剑', en: 'Copper Sword', dmg: 5, atkSpeed: 1.6, kind: 'sword', col: 0xb47350, noMine: true, maxStack: 1, durability: 190 },
[IT_PICK_C]: { name: '铜镐', en: 'Copper Pickaxe', speed: 5, tier: 2, dmg: 3, atkSpeed: 1.2, kind: 'pick', col: 0xb47350, maxStack: 1, durability: 190 }, // R86 官方 Mining level 1 = 项目石镐档（tier 2）；速度 5 高于石镐 4
[IT_AXE_C]: { name: '铜斧', en: 'Copper Axe', speed: 5, dmg: 9, atkSpeed: 0.8, kind: 'axe', col: 0xb47350, maxStack: 1, durability: 190 },
[IT_SHOVEL_C]: { name: '铜锹', en: 'Copper Shovel', speed: 5, dmg: 3.5, atkSpeed: 1.0, kind: 'shovel', col: 0xb47350, maxStack: 1, durability: 190 },
[IT_HOE_C]: { name: '铜锄', en: 'Copper Hoe', dmg: 1, atkSpeed: 2, kind: 'hoe', col: 0xb47350, noMine: true, maxStack: 1, durability: 190 },
[IT_COPPER_HELMET]: { name: '铜头盔', en: 'Copper Helmet', armor: 2, kind: 'helmet', col: 0xc87a50, noMine: true, maxStack: 1, durability: 121 },
[IT_COPPER_CHESTPLATE]: { name: '铜胸甲', en: 'Copper Chestplate', armor: 4, kind: 'chestplate', col: 0xc87a50, noMine: true, maxStack: 1, durability: 176 },
[IT_COPPER_LEGGINGS]: { name: '铜护腿', en: 'Copper Leggings', armor: 3, kind: 'leggings', col: 0xc87a50, noMine: true, maxStack: 1, durability: 165 },
[IT_COPPER_BOOTS]: { name: '铜靴子', en: 'Copper Boots', armor: 1, kind: 'boots', col: 0xc87a50, noMine: true, maxStack: 1, durability: 143 },
});
/* —— 第9波产物与神龟药水（wonder_r87_wave9.W9_ITEMS；必须在 LINGER_OF_SPLASH 生成前注册，
 * 滞留型按喷溅型的名称/效果/颜色逐项复制）—— */
for (const e of W9_ITEMS) ITEMS[e.id] = e.def;
// —— R10-D（D289-292）+ 第6波：滞留药水（官方 Lingering Potion：喷溅药水 + 龙息；
// 本项目无龙息云实体，龙息来源 = 末影龙击杀掉落 2-4 瓶，边界见 alignment）——
// 落地成云 8s，每 1s 对半径 2.5 内实体重申效果（fx.ts；效果/时长继承对应喷溅型 = 项目既有口径）。
export const IT_LINGER_HEAL = 417, IT_LINGER_REGEN = 418, IT_LINGER_SPEED = 419,
  IT_LINGER_STRENGTH = 420, IT_LINGER_POISON = 421, IT_LINGER_WEAKNESS = 422;
/** 滞留 ↔ 喷溅对应表（效果集与颜色逐一继承；autotest/契约共用）。
 *  R10-D 6 条既有对（417-422，专属 kind/图标）+ 第6波补全：其余 33 种喷溅型各配一枚滞留型
 *  （1500-1532，kind 统一 'lingeringPotion' 按 col 上色）——官方「任意喷溅 + 龙息 = 滞留」全链。 */
const LINGER_BASE_PAIRS: ReadonlyArray<readonly [number, number, string]> = [
  [IT_SPLASH_HEAL, IT_LINGER_HEAL, 'lingeringHeal'], [IT_SPLASH_REGEN, IT_LINGER_REGEN, 'lingeringRegen'],
  [IT_SPLASH_SPEED, IT_LINGER_SPEED, 'lingeringSpeed'], [IT_SPLASH_STRENGTH, IT_LINGER_STRENGTH, 'lingeringStrength'],
  [IT_SPLASH_POISON, IT_LINGER_POISON, 'lingeringPoison'], [IT_SPLASH_WEAKNESS, IT_LINGER_WEAKNESS, 'lingeringWeakness'],
];
/** 既有 6 对之外的喷溅型（顺序固定 → 滞留扩展段 ID 确定性；契约按 LINGER_OF_SPLASH 全表遍历）。 */
export const EXTRA_LINGER_SPLASH: readonly number[] = [
  IT_SPLASH_POISON_EXT, IT_SPLASH_POISON_II, IT_SPLASH_WEAKNESS_EXT,
  IT_SPLASH_SPEED_EXT, IT_SPLASH_STRENGTH_EXT, IT_SPLASH_REGEN_EXT, IT_SPLASH_HEAL_II,
  IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II,
  IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT,
  IT_SPLASH_SLOW_FALLING, IT_SPLASH_SLOW_FALLING_EXT, IT_SPLASH_LEAPING, IT_SPLASH_LEAPING_EXT, IT_SPLASH_LEAPING_II,
  IT_SPLASH_INVIS, IT_SPLASH_INVIS_EXT, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II,
  IT_SPLASH_SLOWNESS, IT_SPLASH_SLOWNESS_EXT, IT_SPLASH_SLOWNESS_IV,
  IT_SPLASH_FIRE_RES, IT_SPLASH_FIRE_RES_EXT, IT_SPLASH_LUCK,
  IT_SPLASH_WIND_CHARGED, IT_SPLASH_WEAVING, IT_SPLASH_OOZING, IT_SPLASH_INFESTATION,
  // 第9波：神龟药水三档喷溅 → 滞留型（1533-1535，表驱动自动分配）
  IT_SPLASH_TURTLE_MASTER, IT_SPLASH_TURTLE_MASTER_EXT, IT_SPLASH_TURTLE_MASTER_II,
];
export const LINGER_OF_SPLASH: ReadonlyArray<readonly [number, number, string]> = [
  ...LINGER_BASE_PAIRS,
  ...EXTRA_LINGER_SPLASH.map((splash, i) => [splash, LINGER_EXTRA_BASE + i, 'lingeringPotion'] as const),
];
for (const [splash, linger, lk] of LINGER_OF_SPLASH) {
  const sp = ITEMS[splash];
  if (!sp) throw new Error('lingering missing splash base: ' + splash);
  ITEMS[linger] = {
    name: sp.name.replace('喷溅型', '滞留型'),
    en: (sp.en ?? 'Potion').replace('Splash Potion of ', 'Lingering Potion of '),
    kind: lk, col: sp.col, noMine: true, maxStack: 1,
    effects: (sp.effects ?? []).map(e => ({ ...e })),
  };
}
// tiles order: [+x, -x, +y(top), -y(bottom), +z, -z]
export const BLOCKS: Record<number, BlockDefinition> = {
  [GRASS]:   { name: '草方块',   tiles: [1, 1, 0, 2, 1, 1], drop: DIRT,   hard: 0.6 },
  [DIRT]:    { name: '泥土',     tiles: [2, 2, 2, 2, 2, 2], drop: DIRT,   hard: 0.5 },
  [STONE]:   { name: '石头',     tiles: [3, 3, 3, 3, 3, 3], drop: COBBLE, hard: 1.5 },
  [LOG]:     { name: '橡木原木', tiles: [4, 4, 5, 5, 4, 4], drop: LOG,    hard: 2 },
  [LEAVES]:  { name: '橡树树叶', tiles: [6, 6, 6, 6, 6, 6], drop: LEAVES, hard: 0.2 },
  [WATER]:   { name: '水',       tiles: [8, 8, 8, 8, 8, 8], drop: 0,      hard: Infinity },
  [SAND]:    { name: '沙子',     tiles: [7, 7, 7, 7, 7, 7], drop: SAND,   hard: 0.5 },
  [BEDROCK]: { name: '基岩',     tiles: [9, 9, 9, 9, 9, 9], drop: 0,      hard: Infinity },
  [PLANKS]:  { name: '木板',     tiles: [10, 10, 10, 10, 10, 10], drop: PLANKS,   hard: 2 },
  [COBBLE]:  { name: '圆石',     tiles: [11, 11, 11, 11, 11, 11], drop: COBBLE,   hard: 2.0 },
  [GLASS]:   { name: '玻璃',     tiles: [12, 12, 12, 12, 12, 12], drop: GLASS,    hard: 0.3 },
  [BRICKS]:  { name: '砖块',     tiles: [13, 13, 13, 13, 13, 13], drop: BRICKS,   hard: 2.0 },
  [GLOWSTONE]: { name: '荧石',   tiles: [14, 14, 14, 14, 14, 14], drop: GLOWSTONE, hard: 0.3 },
  [GRAVEL]:  { name: '沙砾',     tiles: [15, 15, 15, 15, 15, 15], drop: GRAVEL,   hard: 0.6 },
  [STONE_BRICKS]: { name: '石砖',     tiles: [16, 16, 16, 16, 16, 16], drop: STONE_BRICKS, hard: 1.5 },
  [SANDSTONE]:    { name: '砂岩',     tiles: [17, 17, 59, 60, 17, 17], drop: SANDSTONE,    hard: 0.8 },
  [COAL_ORE]:     { name: '煤矿石',   tiles: [18, 18, 18, 18, 18, 18], drop: COAL_ORE,     hard: 3 },
  [IRON_ORE]:     { name: '铁矿石',   tiles: [19, 19, 19, 19, 19, 19], drop: IRON_ORE,     hard: 3 },
  [DIAMOND_ORE]:  { name: '钻石矿石', tiles: [20, 20, 20, 20, 20, 20], drop: DIAMOND_ORE,  hard: 3.0 },
  [TALL_GRASS]:   { name: '矮草',     tiles: [21, 21, 21, 21, 21, 21], drop: 0,            hard: 0.05 },
  [DANDELION]:    { name: '蒲公英',   tiles: [22, 22, 22, 22, 22, 22], drop: DANDELION,    hard: 0.05 },
  [POPPY]:        { name: '虞美人',     tiles: [23, 23, 23, 23, 23, 23], drop: POPPY,        hard: 0.05 },
  [CANDLE]:       { name: '蜡烛',     tiles: [24, 24, 25, 24, 24, 24], drop: CANDLE,       hard: 0.1 },
  [SNOW]:         { name: '雪块',     tiles: [26, 26, 26, 26, 26, 26], drop: SNOW,         hard: 0.2 },
  [SNOW_LAYER]:   { name: '雪片',     tiles: [26, 26, 26, 26, 26, 26], drop: IT_SNOWBALL, hard: 0.1 }, // 官方掉雪球（单层 1 个，边界见 alignment）
  // —— Day31-35（第二轮批 F）：方块段最后一批（贴图复用既有槽位，对齐边界已备案）——
  [TNT]:          { name: 'TNT',      tiles: [15, 15, 15, 15, 15, 15], drop: TNT, hard: 0 }, // 砖块贴图近似（红白条纹不可得）
  [COBWEB]:       { name: '蜘蛛网',   tiles: [26, 26, 26, 26, 26, 26], drop: IT_STRING, hard: 4 }, // 雪块贴图近似；剪刀掉本体（mining 特判）
  [BREWING_STAND]:{ name: '酿造台',   tiles: [45, 45, 45, 45, 45, 45], drop: BREWING_STAND, hard: 0.5 }, // 熔炉贴图近似
  [DOOR_WOOD]:    { name: '木门',     tiles: [10, 10, 10, 10, 10, 10], drop: DOOR_WOOD, hard: 3 },
  [DOOR_WOOD_OPEN]:  { name: '木门（开）', tiles: [10, 10, 10, 10, 10, 10], drop: DOOR_WOOD, hard: 3 },
  [DOOR_IRON]:    { name: '铁门',     tiles: [35, 35, 35, 35, 35, 35], drop: DOOR_IRON, hard: 5 },
  [DOOR_IRON_OPEN]:  { name: '铁门（开）', tiles: [35, 35, 35, 35, 35, 35], drop: DOOR_IRON, hard: 5 },
  [GRASS_SWAMP]:  { name: '沼泽草方块', tiles: [57, 57, 27, 2, 57, 57], drop: DIRT,   hard: 0.6 },
  [GRASS_JUNGLE]: { name: '丛林草方块', tiles: [58, 58, 28, 2, 58, 58], drop: DIRT,   hard: 0.6 },
  [ICE]:          { name: '冰',       tiles: [29, 29, 29, 29, 29, 29], drop: ICE,          hard: 0.5 },
  [WHEAT]:        { name: '小麦',     tiles: [30, 30, 30, 30, 30, 30], drop: 0,            hard: 0.05 },
  [CHEST]:        { name: '箱子',     tiles: [32, 32, 33, 32, 31, 32], drop: CHEST,        hard: 2.5 }, // 破坏掉落箱子本体（内容物另行散落）
  [MOSS_COBBLE]:  { name: '苔石',     tiles: [34, 34, 34, 34, 34, 34], drop: MOSS_COBBLE,  hard: 2.0 },
  [IRON_BLOCK]:   { name: '铁块',     tiles: [35, 35, 35, 35, 35, 35], drop: IRON_BLOCK,   hard: 5 },
  [GOLD_BLOCK]:   { name: '金块',     tiles: [36, 36, 36, 36, 36, 36], drop: GOLD_BLOCK,   hard: 3.0 },
  [DIAMOND_BLOCK]:{ name: '钻石块',   tiles: [37, 37, 37, 37, 37, 37], drop: DIAMOND_BLOCK, hard: 5 },
  [QUARTZ]:       { name: '石英块',   tiles: [38, 38, 38, 38, 38, 38], drop: QUARTZ,       hard: 0.8 },
  [OBSIDIAN]:     { name: '黑曜石',   tiles: [39, 39, 39, 39, 39, 39], drop: OBSIDIAN,     hard: 50 },
  [BOOKSHELF]:    { name: '书架',     tiles: [40, 40, 10, 10, 40, 40], drop: BOOKSHELF,    hard: 1.5 },
  [WOOL_WHITE]:   { name: '白色羊毛', tiles: [41, 41, 41, 41, 41, 41], drop: WOOL_WHITE,   hard: 0.8 },
  [WOOL_RED]:     { name: '红色羊毛', tiles: [42, 42, 42, 42, 42, 42], drop: WOOL_RED,     hard: 0.8 },
  [WOOL_BLUE]:    { name: '蓝色羊毛', tiles: [43, 43, 43, 43, 43, 43], drop: WOOL_BLUE,    hard: 0.8 },
  [PUMPKIN]:      { name: '南瓜',     tiles: [44, 44, 45, 45, 44, 44], drop: PUMPKIN,      hard: 1.0 },
  [TORCH]:        { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_PX]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_NX]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_PZ]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_NZ]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [BED]:          { name: '床',       tiles: [42, 42, 61, 10, 42, 42], drop: BED,          hard: 0.2 }, // 床：羊毛顶 + 木板底（复用现有贴图，不新增图块）
  [FURNACE]:      { name: '熔炉',     tiles: [49, 49, 50, 50, 48, 49], drop: FURNACE,      hard: 3.5 }, // 熔炉：专用贴图（48 正面炉口 / 49 侧石身 / 50 石顶；正面 = +z）
  // 熔炉朝向（C02）：正面 = 炉口所在面；放置时朝向玩家。正面 +z 复用 FURNACE(47)，另存三个方向。
  [FURNACE_PX]:   { name: '熔炉', en: 'Furnace', tiles: [48, 49, 50, 50, 49, 49], drop: FURNACE, hard: 3.5 },
  [FURNACE_NX]:   { name: '熔炉', en: 'Furnace', tiles: [49, 48, 50, 50, 49, 49], drop: FURNACE, hard: 3.5 },
  [FURNACE_NZ]:   { name: '熔炉', en: 'Furnace', tiles: [49, 49, 50, 50, 49, 48], drop: FURNACE, hard: 3.5 },
  [LAVA]:         { name: '熔岩',     tiles: [51, 51, 51, 51, 51, 51], drop: 0,            hard: Infinity }, // 熔岩：专用炽亮斑驳贴图 + 15 级自发光
  // —— 新增矿石与存储块（贴图 52-56；金/铜/绿宝石矿需镐挖掘，存储块掉落自身）——
  [GOLD_ORE]:     { name: '金矿石',   tiles: [52, 52, 52, 52, 52, 52], drop: GOLD_ORE,     hard: 3.0 },
  [COPPER_ORE]:   { name: '铜矿石',   tiles: [53, 53, 53, 53, 53, 53], drop: COPPER_ORE,   hard: 3 },
  [EMERALD_ORE]:  { name: '绿宝石矿石', tiles: [54, 54, 54, 54, 54, 54], drop: EMERALD_ORE, hard: 3.0 },
  [COPPER_BLOCK]: { name: '铜块',     tiles: [55, 55, 55, 55, 55, 55], drop: COPPER_BLOCK, hard: 3.0 },
  [EMERALD_BLOCK]:{ name: '绿宝石块', tiles: [56, 56, 56, 56, 56, 56], drop: EMERALD_BLOCK, hard: 5 },
  // —— C02 箱子朝向：正面（锁扣）贴图 31，其余面 32，顶面 33；正面 = +z 复用 CHEST(29) ——
  [CHEST_PX]:     { name: '箱子', en: 'Chest', tiles: [31, 32, 33, 32, 32, 32], drop: CHEST, hard: 2.5 },
  [CHEST_NX]:     { name: '箱子', en: 'Chest', tiles: [32, 31, 33, 32, 32, 32], drop: CHEST, hard: 2.5 },
  [CHEST_NZ]:     { name: '箱子', en: 'Chest', tiles: [32, 32, 33, 32, 32, 31], drop: CHEST, hard: 2.5 },
  // —— C02 熔炉燃烧态：炉口贴图 72（炽亮炭火），熄灭后回到 48；四种朝向各自对应 ——
  [FURNACE_LIT]:  { name: '熔炉', en: 'Furnace', tiles: [49, 49, 50, 50, 72, 49], drop: FURNACE, hard: 3.5 },
  [FURNACE_LIT_PX]: { name: '熔炉', en: 'Furnace', tiles: [72, 49, 50, 50, 49, 49], drop: FURNACE, hard: 3.5 },
  [FURNACE_LIT_NX]: { name: '熔炉', en: 'Furnace', tiles: [49, 72, 50, 50, 49, 49], drop: FURNACE, hard: 3.5 },
  [FURNACE_LIT_NZ]: { name: '熔炉', en: 'Furnace', tiles: [49, 49, 50, 50, 49, 72], drop: FURNACE, hard: 3.5 },
  // —— C02 双格床：床头有枕头（顶面贴图 61），床脚为纯被面（顶面贴图 73）；侧面 42 羊毛、底面 10 木板 ——
  [BED_HEAD]:     { name: '床', en: 'Bed', tiles: [42, 42, 61, 10, 42, 42], drop: BED, hard: 0.2 },
  [BED_HEAD_PX]:  { name: '床', en: 'Bed', tiles: [42, 42, 61, 10, 42, 42], drop: BED, hard: 0.2 },
  [BED_HEAD_NX]:  { name: '床', en: 'Bed', tiles: [42, 42, 61, 10, 42, 42], drop: BED, hard: 0.2 },
  [BED_HEAD_NZ]:  { name: '床', en: 'Bed', tiles: [42, 42, 61, 10, 42, 42], drop: BED, hard: 0.2 },
  [BED_PX]:       { name: '床', en: 'Bed', tiles: [42, 42, 73, 10, 42, 42], drop: BED, hard: 0.2 },
  [BED_NX]:       { name: '床', en: 'Bed', tiles: [42, 42, 73, 10, 42, 42], drop: BED, hard: 0.2 },
  [BED_NZ]:       { name: '床', en: 'Bed', tiles: [42, 42, 73, 10, 42, 42], drop: BED, hard: 0.2 },
  // 附魔台（官方：硬度 5、需镐、掉自身；顶面红毯 + 书，侧面黑曜石 + 钻石镶嵌）
  [ENCHANTING_TABLE]: { name: '附魔台', en: 'Enchanting Table', tiles: [75, 75, 74, 39, 75, 75], drop: ENCHANTING_TABLE, hard: 5 },
  // 铁砧（官方：硬度 5、任意等级镐、掉自身；顶面砧面 / 侧面深灰铁身 / 底座）
  [ANVIL]:         { name: '铁砧', en: 'Anvil', tiles: [77, 77, 76, 78, 77, 77], drop: ANVIL, hard: 5 },
  // 砂轮（官方：硬度 2、任意等级镐、掉自身；顶面磨石圆盘 / 侧面石身木脚，底面木板）
  [GRINDSTONE]:    { name: '砂轮', en: 'Grindstone', tiles: [80, 80, 79, 10, 80, 80], drop: GRINDSTONE, hard: 2 },
  // 青金石矿石（官方：硬度 3、需石镐、掉 4-9 青金石）与青金石块（存储块）
  [LAPIS_ORE]:     { name: '青金石矿石', en: 'Lapis Lazuli Ore', tiles: [81, 81, 81, 81, 81, 81], drop: LAPIS_ORE, hard: 3 },
  // R9-A 红石矿石：官方硬度 3、铁镐（tier 2）及以上、掉 4–5 红石粉（时运放大）、挖掘 1–5 经验
  [REDSTONE_ORE]:  { name: '红石矿石', en: 'Redstone Ore', tiles: [105, 105, 105, 105, 105, 105], drop: REDSTONE_ORE, hard: 3 },
  [LAPIS_BLOCK]:   { name: '青金石块', en: 'Block of Lapis', tiles: [82, 82, 82, 82, 82, 82], drop: LAPIS_BLOCK, hard: 3 },
  // 工作台（官方：硬度 2.5、斧加速、掉自身；顶面合成网格 + 侧面工具图案）
  [CRAFTING_TABLE]:{ name: '工作台', en: 'Crafting Table', tiles: [84, 84, 83, 10, 85, 84], drop: CRAFTING_TABLE, hard: 2.5 },
  // —— 红石 I（Day11）：灯实心；线=地面薄板、火把=站立小棍、拉杆/按钮=地面小件（mesher 特判）——
  // —— 红石线按信号强度 16 级编码（D437，官方 power 是 block state）：tile 145+lv 暗红→亮红 ——
  //    （状态条目在字面量后用循环补齐，旧 221 保留合法、读档首次重算自动升级到 151+lv）
  [RS_TORCH]:     { name: '红石火把', en: 'Redstone Torch', tiles: [120, 120, 120, 120, 120, 120], drop: RS_TORCH, hard: 0 },
  [RS_TORCH_OFF]: { name: '红石火把', en: 'Redstone Torch', tiles: [121, 121, 121, 121, 121, 121], drop: RS_TORCH, hard: 0 },
  [RS_LAMP]:      { name: '红石灯', en: 'Redstone Lamp', tiles: [122, 122, 122, 122, 122, 122], drop: RS_LAMP, hard: 0.3 },
  [RS_LAMP_LIT]:  { name: '红石灯', en: 'Redstone Lamp', tiles: [123, 123, 123, 123, 123, 123], drop: RS_LAMP, hard: 0.3 },
  [LEVER]:        { name: '拉杆', en: 'Lever', tiles: [124, 124, 124, 124, 124, 124], drop: LEVER, hard: 0.5 },
  [LEVER_ON]:     { name: '拉杆', en: 'Lever', tiles: [124, 124, 124, 124, 124, 124], drop: LEVER, hard: 0.5 },
  [BUTTON_WOOD]:  { name: '木制按钮', en: 'Wooden Button', tiles: [125, 125, 125, 125, 125, 125], drop: BUTTON_WOOD, hard: 0.5 },
  [BUTTON_WOOD_ON]: { name: '木制按钮', en: 'Wooden Button', tiles: [125, 125, 125, 125, 125, 125], drop: BUTTON_WOOD, hard: 0.5 },
  [BUTTON_STONE]: { name: '石制按钮', en: 'Stone Button', tiles: [126, 126, 126, 126, 126, 126], drop: BUTTON_STONE, hard: 0.5 },
  [PLATE_WOOD]:      { name: '木质压力板', en: 'Wooden Pressure Plate', tiles: [125, 125, 125, 125, 125, 125], drop: PLATE_WOOD, hard: 0.5 },
  [PLATE_STONE]:     { name: '石质压力板', en: 'Stone Pressure Plate', tiles: [126, 126, 126, 126, 126, 126], drop: PLATE_STONE, hard: 0.5 },
  [PLATE_WOOD_ON]:   { name: '木质压力板', en: 'Wooden Pressure Plate', tiles: [125, 125, 125, 125, 125, 125], drop: PLATE_WOOD, hard: 0.5 },
  [PLATE_STONE_ON]:  { name: '石质压力板', en: 'Stone Pressure Plate', tiles: [126, 126, 126, 126, 126, 126], drop: PLATE_STONE, hard: 0.5 },
  // 展示框（图集末槽 127：木框 + 透明中空）；音符盒/唱片机复用木板贴图（图集 128 槽已满，边界见日志）
  [ITEM_FRAME]:  { name: '物品展示框', en: 'Item Frame', tiles: [127, 127, 127, 127, 127, 127], drop: ITEM_FRAME, hard: 0.25 },
  [NOTE_BLOCK]:  { name: '音符盒', en: 'Note Block', tiles: [10, 10, 10, 10, 10, 10], drop: NOTE_BLOCK, hard: 0.8 },
  [JUKEBOX]:     { name: '唱片机', en: 'Jukebox', tiles: [10, 10, 10, 10, 10, 10], drop: JUKEBOX, hard: 2 },
  [BUTTON_STONE_ON]: { name: '石制按钮', en: 'Stone Button', tiles: [126, 126, 126, 126, 126, 126], drop: BUTTON_STONE, hard: 0.5 },
  // —— 染料源花卉（Day9）：十字面植物，掉自身；世界生成在后续批次接入 ——
  [ALLIUM]:       { name: '绛紫花', en: 'Allium', tiles: [99, 99, 99, 99, 99, 99], drop: ALLIUM, hard: 0.05 },
  [CORNFLOWER]:   { name: '矢车菊', en: 'Cornflower', tiles: [100, 100, 100, 100, 100, 100], drop: CORNFLOWER, hard: 0.05 },
  [AZURE_BLUET]:  { name: '蓝色花美草', en: 'Azure Bluet', tiles: [101, 101, 101, 101, 101, 101], drop: AZURE_BLUET, hard: 0.05 },
  [OXEYE_DAISY]:  { name: '滨菊', en: 'Oxeye Daisy', tiles: [102, 102, 102, 102, 102, 102], drop: OXEYE_DAISY, hard: 0.05 },
  // —— 羊毛 13 个新色（官方 16 色；白/红/蓝为既有 37/38/39）——
  [WOOL_ORANGE]:  { name: '橙色羊毛', en: 'Orange Wool', tiles: [86, 86, 86, 86, 86, 86], drop: WOOL_ORANGE, hard: 0.8 },  [WOOL_YELLOW]:  { name: '黄色羊毛', en: 'Yellow Wool', tiles: [87, 87, 87, 87, 87, 87], drop: WOOL_YELLOW, hard: 0.8 },
  [WOOL_LIME]:    { name: '黄绿色羊毛', en: 'Lime Wool', tiles: [88, 88, 88, 88, 88, 88], drop: WOOL_LIME, hard: 0.8 },
  [WOOL_GREEN]:   { name: '绿色羊毛', en: 'Green Wool', tiles: [89, 89, 89, 89, 89, 89], drop: WOOL_GREEN, hard: 0.8 },
  [WOOL_CYAN]:    { name: '青色羊毛', en: 'Cyan Wool', tiles: [90, 90, 90, 90, 90, 90], drop: WOOL_CYAN, hard: 0.8 },
  [WOOL_LIGHT_BLUE]: { name: '淡蓝色羊毛', en: 'Light Blue Wool', tiles: [91, 91, 91, 91, 91, 91], drop: WOOL_LIGHT_BLUE, hard: 0.8 },
  [WOOL_PURPLE]:  { name: '紫色羊毛', en: 'Purple Wool', tiles: [92, 92, 92, 92, 92, 92], drop: WOOL_PURPLE, hard: 0.8 },
  [WOOL_MAGENTA]: { name: '品红色羊毛', en: 'Magenta Wool', tiles: [93, 93, 93, 93, 93, 93], drop: WOOL_MAGENTA, hard: 0.8 },
  [WOOL_PINK]:    { name: '粉红色羊毛', en: 'Pink Wool', tiles: [94, 94, 94, 94, 94, 94], drop: WOOL_PINK, hard: 0.8 },
  [WOOL_BROWN]:   { name: '棕色羊毛', en: 'Brown Wool', tiles: [95, 95, 95, 95, 95, 95], drop: WOOL_BROWN, hard: 0.8 },
  [WOOL_BLACK]:   { name: '黑色羊毛', en: 'Black Wool', tiles: [96, 96, 96, 96, 96, 96], drop: WOOL_BLACK, hard: 0.8 },
  [WOOL_GRAY]:    { name: '灰色羊毛', en: 'Gray Wool', tiles: [97, 97, 97, 97, 97, 97], drop: WOOL_GRAY, hard: 0.8 },
  [WOOL_LIGHT_GRAY]: { name: '淡灰色羊毛', en: 'Light Gray Wool', tiles: [98, 98, 98, 98, 98, 98], drop: WOOL_LIGHT_GRAY, hard: 0.8 },
  // —— Day8 新作物方块（贴图 104 甘蔗 / 105-108 甜菜根 4 age / 109-110 西瓜侧顶 / 111-114 西瓜茎 / 115-118 南瓜茎）——
  // 甘蔗：十字植物、破坏整串逐格掉落（掉落入口在 crops.ts notifyCrops，故 drop = 0）。
  [SUGAR_CANE]:   { name: '甘蔗', en: 'Sugar Cane', tiles: [104, 104, 104, 104, 104, 104], drop: 0, hard: 0 },
  // 西瓜：实心方块（顶/侧两贴图，底面复用侧贴图）；破坏掉 3-7 西瓜片（mining.ts blockLoot 分支）。
  [MELON]:        { name: '西瓜', en: 'Melon', tiles: [109, 109, 110, 109, 109, 109], drop: 0, hard: 1 },
};
/* —— 红石 II（D433）：红石块 + 红石中继器 ——
 * 红石块：官方硬度 5、任意等级镐、掉自身；作为电源向 6 邻元件输出 15（rsSourcePower）。
 * 中继器：32 个状态 ID（4 输出方向 × 4 档延迟 × 通/断），贴图按方向分 4 组（111-114 未通电 /
 * 115-118 通电）。非整格薄板由 mesher 特判（FLAG_DETAIL），与 Rust 内核 rs_detail_mesh 同型。 */
BLOCKS[REDSTONE_BLOCK] = { name: '红石块', en: 'Block of Redstone', tiles: [128, 128, 128, 128, 128, 128], drop: REDSTONE_BLOCK, hard: 5 };
const REPEATER_TILES: ReadonlyArray<readonly [number, number]> = [[129, 133], [130, 134], [131, 135], [132, 136]];
// R46-D1225：延迟档贴图（tiles 322-345 = [dir][delay 2-4][on]——delay 1 沿用既有标准位贴图）
const REPEATER_DELAY_TILES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[322, 323], [324, 325], [326, 327]], // dir 0：[delay2{off,on}, delay3{off,on}, delay4{off,on}]
  [[328, 329], [330, 331], [332, 333]], // dir 1
  [[334, 335], [336, 337], [338, 339]], // dir 2
  [[340, 341], [342, 343], [344, 345]], // dir 3
];
for (let dir = 0; dir < 4; dir++) {
  for (let d = 1; d <= 4; d++) {
    for (const on of [false, true]) {
      // R46-D1225：delay ≥2 用延迟档贴图（可动火把位置随档移动 + 顶边刻度）；delay 1 沿用标准位
      const tile = d >= 2 ? REPEATER_DELAY_TILES[dir][d - 2][on ? 1 : 0]
        : REPEATER_TILES[dir][on ? 1 : 0];
      BLOCKS[repeaterId(dir, d, on)] = {
        name: on ? '红石中继器（通电）' : '红石中继器', en: 'Redstone Repeater',
        tiles: [tile, tile, tile, tile, tile, tile], drop: IT_REPEATER, hard: 0,
      };
    }
  }
}
/* —— 红石 III（D434）：红石比较器，16 个状态（4 方向 × 比较/减法 × 通/断）——
 * 贴图按方向分 4 组（137-140 未通电 / 141-144 通电），减法模式不在贴图上区分（官方以正面
 * 火把朝向区分；本项目以右键提示 + 契约测试表达，边界见日志）。 */
const COMPARATOR_TILES: ReadonlyArray<readonly [number, number]> = [[137, 141], [138, 142], [139, 143], [140, 144]];
for (let dir = 0; dir < 4; dir++) {
  for (const sub of [0, 1]) {
    for (const on of [false, true]) {
      const tile = COMPARATOR_TILES[dir][on ? 1 : 0];
      BLOCKS[comparatorId(dir, sub, on)] = {
        name: on ? '红石比较器（输出中）' : '红石比较器', en: 'Redstone Comparator',
        tiles: [tile, tile, tile, tile, tile, tile], drop: IT_COMPARATOR, hard: 0,
      };
    }
  }
}
/* —— 红石 III（D437）：红石线 16 个强度等级（151-166，官方 power block state）——
 * tile 145+lv 由暗红渐变到亮红（物品图标/兜底）；face 1（-x，Detail 几何不使用）存
 * wireShapeBaseTile(t) —— 即「亮度档 × 16 + 609」形状贴图基址。kernel.ts 把六面 tile
 * 写成 UVT 传入 wasm，Rust mesher 由该共享表读取基址 + 邻接掩码，不再复制档位映射。
 * 旧 221 保留合法（读档首次重算自动升级到 151+lv）。 */
for (let lv = 0; lv <= 15; lv++) {
  const id = RS_WIRE + lv;
  const icon = 145 + lv;
  BLOCKS[id] = {
    name: '红石线', en: 'Redstone Wire',
    tiles: [icon, wireShapeBaseTile(id), icon, icon, icon, icon], drop: IT_REDSTONE, hard: 0,
  };
}
BLOCKS[RS_WIRE_LEGACY] = {
  name: '红石线', en: 'Redstone Wire',
  tiles: [145, wireShapeBaseTile(RS_WIRE_LEGACY), 145, 145, 145, 145], drop: IT_REDSTONE, hard: 0,
};
/* —— 红石 III（D440）：绊线钩（167-174，4 朝向 × 通断，贴图 161-162）+ 绊线（175-178，轴向 × 激活，贴图 163）——
 * 钩掉自身、绊线掉线；只走 FLAG_CROSS 十字面渲染（JS 与 Rust 一致）。 */
for (let dir = 0; dir < 4; dir++) {
  for (const on of [false, true]) {
    const tile = on ? 162 : 161;
    BLOCKS[tripwireHookId(dir, on)] = {
      name: on ? '绊线钩（激活）' : '绊线钩', en: 'Tripwire Hook',
      tiles: [tile, tile, tile, tile, tile, tile], drop: IT_TRIPWIRE_HOOK, hard: 0,
    };
  }
}
for (let axis = 0; axis < 2; axis++) {
  for (const act of [false, true]) {
    BLOCKS[tripwireId(axis, act)] = {
      name: '绊线', en: 'Tripwire',
      tiles: [163, 163, 163, 163, 163, 163], drop: IT_STRING, hard: 0,
    };
  }
}
/* —— 红石 III（D444）：发射器/投掷器（179/180，实心；朝向走运行时侧表，贴图对称化边界见日志）——
 * 发射器 7 圆石 + 弓 + 红石粉 / 投掷器 7 圆石 + 红石粉；红石上升沿触发；内容物 9 格随存档。 */
BLOCKS[DISPENSER] = {
  name: '发射器', en: 'Dispenser',
  tiles: [164, 164, 164, 164, 164, 164], drop: DISPENSER, hard: 3.5,
};
BLOCKS[DROPPER] = {
  name: '投掷器', en: 'Dropper',
  tiles: [165, 165, 165, 165, 165, 165], drop: DROPPER, hard: 3.5,
};
/* —— 红石 III（D448）：漏斗（181，实心整格简化；朝向侧表；贴图 166 铁质漏口）—— */
BLOCKS[HOPPER] = {
  name: '漏斗', en: 'Hopper',
  tiles: [166, 166, 166, 166, 166, 166], drop: HOPPER, hard: 3,
};
/* —— 红石 III（D453）：观察者（182 关 / 183 开；朝向侧表；贴图 167/168）—— */
BLOCKS[OBSERVER] = {
  name: '观察者', en: 'Observer',
  tiles: [167, 167, 167, 167, 167, 167], drop: OBSERVER, hard: 3,
};
BLOCKS[OBSERVER_ON] = {
  name: '观察者（脉冲）', en: 'Observer',
  tiles: [168, 168, 168, 168, 168, 168], drop: OBSERVER, hard: 3,
};
/* —— 红石 IV（D466）：铁轨（扩展方块 300-313；专用池化渲染，不进区块网格，边界见 docs）——
 * 贴图：169 直轨 / 170 弯轨 / 171-172 充能铁轨关/开 / 173 探测铁轨（视觉按通断不细分，边界）。 */
const RAIL_TILES = [169, 170, 170, 170, 170, 170]; // RAIL_X 直轨，其余形状弯轨贴图（渲染端按形状旋转）
for (let i = 0; i < 6; i++) {
  BLOCKS[590 + i] = {
    name: '铁轨', en: 'Rail',
    tiles: [RAIL_TILES[i]!, RAIL_TILES[i]!, RAIL_TILES[i]!, RAIL_TILES[i]!, RAIL_TILES[i]!, RAIL_TILES[i]!], drop: 590 + i, hard: 0.7,
  };
}
for (let i = 0; i < 4; i++) {
  const t = 335 + 261 + i;
  const tile = i % 2 === 0 ? 171 : 172; // x 轴关/开 = 171/172，z 轴同贴图（渲染端旋转，边界）
  BLOCKS[t] = {
    name: '充能铁轨', en: 'Powered Rail',
    tiles: [tile, tile, tile, tile, tile, tile], drop: t, hard: 0.7,
  };
}
for (let i = 0; i < 4; i++) {
  BLOCKS[339 + 261 + i] = {
    name: '探测铁轨', en: 'Detector Rail',
    tiles: [173, 173, 173, 173, 173, 173], drop: 339 + 261 + i, hard: 0.7,
  };
}
/* —— R18（D532）：紫水晶块（343，ext 旁表；tile 174 紫晶纹理；掉 4 碎片——mining 分支）—— */
BLOCKS[AMETHYST_BLOCK] = {
  name: '紫水晶块', en: 'Block of Amethyst',
  tiles: [174, 174, 174, 174, 174, 174], drop: IT_AMETHYST_SHARD, hard: 1.5,
};
/* —— R18（D537）：樱花原木/树叶（344/345，ext 旁表；tile 175 樱木 / 176 粉叶）—— */
BLOCKS[CHERRY_LOG] = {
  name: '樱花原木', en: 'Cherry Log',
  tiles: [175, 175, 175, 175, 175, 175], drop: CHERRY_LOG, hard: 2,
};
BLOCKS[CHERRY_LEAVES] = {
  name: '樱花树叶', en: 'Cherry Leaves',
  tiles: [176, 176, 176, 176, 176, 176], drop: 0, hard: 0.2,
};
/* —— R19（D571）：玻璃板 346 / 铁栏杆 347 / 灯笼 348（ext 旁表；薄片/小件渲染）—— */
BLOCKS[GLASS_PANE] = {
  name: '玻璃板', en: 'Glass Pane',
  tiles: [11, 11, 11, 11, 11, 11], drop: GLASS_PANE, hard: 0.3,
};
BLOCKS[IRON_BARS] = {
  name: '铁栏杆', en: 'Iron Bars',
  tiles: [93, 93, 93, 93, 93, 93], drop: IRON_BARS, hard: 5,
};
BLOCKS[LANTERN] = {
  name: '灯笼', en: 'Lantern',
  tiles: [177, 177, 177, 177, 177, 177], drop: LANTERN, hard: 3.5,
};
/* —— 红石 V（D613）：阳光探测器 / 目标方块 / 活塞（ext 旁表；tile 178-184）——
 * 探测器官方硬度 0.2（斧最快）、目标方块 0.5（锄最快）、活塞 1.5（镐）。
 * 活塞/粘性活塞的 6 朝向 × 开关态各自注册（tiles 供背包图标与粒子取色）。 */
BLOCKS[DAYLIGHT_SENSOR] = { name: '阳光探测器', en: 'Daylight Detector', tiles: [178, 179, 179, 179, 179, 179], drop: DAYLIGHT_SENSOR, hard: 0.2 };
BLOCKS[DAYLIGHT_SENSOR_ON] = { name: '阳光探测器', en: 'Daylight Detector', tiles: [178, 179, 179, 179, 179, 179], drop: DAYLIGHT_SENSOR, hard: 0.2 };
BLOCKS[DAYLIGHT_SENSOR_INV] = { name: '阳光探测器（反相）', en: 'Daylight Detector (Inverted)', tiles: [178, 179, 179, 179, 179, 179], drop: DAYLIGHT_SENSOR, hard: 0.2 };
BLOCKS[DAYLIGHT_SENSOR_INV_ON] = { name: '阳光探测器（反相）', en: 'Daylight Detector (Inverted)', tiles: [178, 179, 179, 179, 179, 179], drop: DAYLIGHT_SENSOR, hard: 0.2 };
BLOCKS[TARGET_BLOCK] = { name: '目标方块', en: 'Target', tiles: [181, 181, 180, 180, 180, 180], drop: TARGET_BLOCK, hard: 0.5 };
BLOCKS[TARGET_BLOCK_ON] = { name: '目标方块', en: 'Target', tiles: [181, 181, 180, 180, 180, 180], drop: TARGET_BLOCK, hard: 0.5 };
for (let d = 0; d < 6; d++) {
  BLOCKS[pistonId(d, false, false)] = { name: '活塞', en: 'Piston', tiles: [186, 186, 185, 185, 185, 185], drop: PISTON_BASE, hard: 1.5 };
  BLOCKS[pistonId(d, true, false)] = { name: '活塞', en: 'Piston', tiles: [186, 186, 185, 185, 185, 185], drop: PISTON_BASE, hard: 1.5 };
  BLOCKS[pistonId(d, false, true)] = { name: '粘性活塞', en: 'Sticky Piston', tiles: [186, 186, 185, 185, 185, 185], drop: STICKY_PISTON_BASE, hard: 1.5 };
  BLOCKS[pistonId(d, true, true)] = { name: '粘性活塞', en: 'Sticky Piston', tiles: [186, 186, 185, 185, 185, 185], drop: STICKY_PISTON_BASE, hard: 1.5 };
  BLOCKS[pistonHeadId(d)] = { name: '活塞头', en: 'Piston Head', tiles: [184, 184, 184, 184, 184, 184], drop: 0, hard: 1.5 };
}
/* —— D583-612 并发批次补全（D613）：锻造台 610 / 末地传送门框架 611 ——
 * 该批只加了 blocktables 的 ID 与配方，缺 BLOCKS 注册条目 → nameOf 返回 '?'、合成界面与创造库
 * 取 tiles 时崩页。此处补齐：锻造台 = 铁砧面 + 木身（复用 36 铁块顶 / 185 木侧），
 * 末地传送门框架 = 石砖底（15，官方为绿玉质，缺贴图槽，边界见 docs），破坏不掉落。 */
BLOCKS[SMITHING_TABLE] = { name: '锻造台', en: 'Smithing Table', tiles: [36, 36, 185, 185, 185, 185], drop: SMITHING_TABLE, hard: 2.5 };
BLOCKS[ANCIENT_DEBRIS_BLOCK] = { name: '远古残骸矿石', en: 'Ancient Debris', tiles: [187, 187, 187, 187, 187, 187], drop: 617, hard: 3 }; // R29：drop IT_ANCIENT_DEBRIS（需钻石镐，mining pickLevels）
// —— R30 村民工作站 4 方块（数据源 wonder_r30_station.ts）——
BLOCKS[STATION_COMPOSTER]   = { name: '堆肥桶', en: 'Composter',         tiles: [9, 9, 15, 15, 9, 9],    drop: STATION_COMPOSTER,   hard: 2.5 };
BLOCKS[STATION_LOOM]        = { name: '织布机', en: 'Loom',              tiles: [9, 9, 36, 36, 9, 9],    drop: STATION_LOOM,        hard: 2.5 };
BLOCKS[STATION_CARTOGRAPHY] = { name: '制图台', en: 'Cartography Table', tiles: [9, 9, 185, 185, 9, 9],  drop: STATION_CARTOGRAPHY, hard: 2.5 };
BLOCKS[STATION_SMOKER]      = { name: '烟熏炉', en: 'Smoker',            tiles: [10, 10, 91, 91, 10, 10], drop: STATION_SMOKER,     hard: 2.5 };
BLOCKS[BEACON_BLOCK] = { name: '信标', en: 'Beacon', tiles: [13, 13, 13, 13, 13, 13], drop: BEACON_BLOCK, hard: 3 }; // R35：荧石面发光观感近似（方块光照 EMISSION 表 637 超界——边界）
// —— R39 族批量注册（180 条目族；def 自包含，drop 走 BLOCKS[].drop 默认掉落链）——
for (const e of FAMILY_BLOCKS) BLOCKS[e.id] = e.def;
for (const e of FAMILY_ITEMS) ITEMS[e.id] = e.def;
BLOCKS[END_PORTAL_FRAME] = { name: '末地传送门框架', en: 'End Portal Frame', tiles: [15, 15, 15, 15, 15, 15], drop: 0, hard: 3 };
/* —— 第16波（2026-11-21）细雪 / 考古可疑方块 / 火焰（ext 996-999；图集账本 [529, 532]）——
 * 官方依据：/w/Powder_Snow（硬度 0.25、非实心、实体下陷、7s 后冰冻伤害）、
 *   /w/Suspicious_Sand /w/Suspicious_Gravel（刷子刷出考古战利品前无掉落）、/w/Fire（亮度 15、十字面）。
 * 细雪/可疑沙砾为整格 EXT_GRID 数据区主通道；火焰同走数据区（发光 15 需参与光照 BFS），
 * FLAG_CROSS 由 buildFlags/isPlant 打开（复用既有十字面植物几何，零新增几何代码）。 */
BLOCKS[POWDER_SNOW] = { name: '细雪', en: 'Powder Snow', tiles: [529, 529, 529, 529, 529, 529], drop: POWDER_SNOW, hard: 0.25 };
BLOCKS[SUSPICIOUS_SAND] = { name: '可疑的沙', en: 'Suspicious Sand', tiles: [530, 530, 530, 530, 530, 530], drop: 0, hard: 0.5 };
BLOCKS[SUSPICIOUS_GRAVEL] = { name: '可疑的沙砾', en: 'Suspicious Gravel', tiles: [531, 531, 531, 531, 531, 531], drop: 0, hard: 0.6 };
BLOCKS[FIRE_BLOCK] = { name: '火焰', en: 'Fire', tiles: [532, 532, 532, 532, 532, 532], drop: 0, hard: 0 };
/* —— R92 自然生态 / 霜冰 / 试炼密室（ext 256-267；图集账本 [704, 714]，ATLAS_ROWS 88→90）——
 * 官方依据：/w/Leaves（橡木 5 既有；六树种各一贴图，四种面同贴）、/w/Frosted_Ice（无掉落、渐融）、
 * /w/Trial_Spawner（关/激活两态）、/w/Vault（关/开两态）、/w/Monster_Spawner（凋灵骷髅型复用笼状 539）。
 * 六树叶为整格 EXT_GRID 主通道：面剔除按不透明、方块光按树叶衰减 1（isLeavesBlock/LE 表）。 */
BLOCKS[LEAVES_SPRUCE] = { name: '云杉树叶', en: 'Spruce Leaves', tiles: [704, 704, 704, 704, 704, 704], drop: LEAVES_SPRUCE, hard: 0.2 };
BLOCKS[LEAVES_BIRCH] = { name: '白桦树叶', en: 'Birch Leaves', tiles: [705, 705, 705, 705, 705, 705], drop: LEAVES_BIRCH, hard: 0.2 };
BLOCKS[LEAVES_JUNGLE] = { name: '丛林树叶', en: 'Jungle Leaves', tiles: [706, 706, 706, 706, 706, 706], drop: LEAVES_JUNGLE, hard: 0.2 };
BLOCKS[LEAVES_ACACIA] = { name: '金合欢树叶', en: 'Acacia Leaves', tiles: [707, 707, 707, 707, 707, 707], drop: LEAVES_ACACIA, hard: 0.2 };
BLOCKS[LEAVES_DARK_OAK] = { name: '深色橡木树叶', en: 'Dark Oak Leaves', tiles: [708, 708, 708, 708, 708, 708], drop: LEAVES_DARK_OAK, hard: 0.2 };
BLOCKS[LEAVES_MANGROVE] = { name: '红树树叶', en: 'Mangrove Leaves', tiles: [709, 709, 709, 709, 709, 709], drop: LEAVES_MANGROVE, hard: 0.2 };
BLOCKS[FROSTED_ICE] = { name: '霜冰', en: 'Frosted Ice', tiles: [710, 710, 710, 710, 710, 710], drop: 0, hard: 0.5 };
BLOCKS[TRIAL_SPAWNER] = { name: '试炼刷怪笼', en: 'Trial Spawner', tiles: [711, 711, 711, 711, 711, 711], drop: TRIAL_SPAWNER, hard: 50 };
BLOCKS[TRIAL_SPAWNER_ACTIVE] = { name: '试炼刷怪笼', en: 'Trial Spawner', tiles: [712, 712, 712, 712, 712, 712], drop: TRIAL_SPAWNER, hard: 50 };
BLOCKS[VAULT] = { name: '宝库', en: 'Vault', tiles: [713, 713, 713, 713, 713, 713], drop: VAULT, hard: 50 };
BLOCKS[VAULT_OPEN] = { name: '宝库', en: 'Vault', tiles: [714, 714, 714, 714, 714, 714], drop: VAULT, hard: 50 };
BLOCKS[SPAWNER_WITHER] = { name: '刷怪笼', en: 'Monster Spawner', tiles: [539, 539, 539, 539, 539, 539], drop: SPAWNER_WITHER, hard: 5 };
/* —— 第17波 营火（ext 1700-1701；图集账本 [533, 533]）——
 * 点燃态整格主通道（亮度 15，必须参与光照 BFS），熄灭态同通道。tile 533 = 原木+火舌，
 * 熄灭态复用木板 tile 10。硬度 2（官方 /w/Campfire）。 */
BLOCKS[CAMPFIRE] = { name: '营火', en: 'Campfire', tiles: [533, 533, 533, 533, 533, 533], drop: CAMPFIRE, hard: 2 };
BLOCKS[CAMPFIRE_UNLIT] = { name: '营火', en: 'Campfire', tiles: [10, 10, 10, 10, 10, 10], drop: CAMPFIRE, hard: 2 };
// R40 粘液块 / 蜂蜜块（ext 840/841）：官方硬度 0、瞬时破坏、掉落自身。
// 图集槽 320/321；两方块都是整格贴图（官方 honey 为 14×15px 碰撞箱，按整格近似）。
// 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
BLOCKS[SLIME_BLOCK] = { name: '粘液块', en: 'Slime Block', tiles: [320, 320, 320, 320, 320, 320], drop: SLIME_BLOCK, hard: 0 };
BLOCKS[HONEY_BLOCK] = { name: '蜂蜜块', en: 'Honey Block', tiles: [321, 321, 321, 321, 321, 321], drop: HONEY_BLOCK, hard: 0 };
// R48 下界维度（ext 842-844）：图集槽 346-348（8×44=352 槽内）。
// 下界岩官方硬度 0.4（任意镐加速）；传送门框架/门体为简化单格传送门语义（见 blocktables 号段注释）。
// 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
BLOCKS[NETHERRACK] = { name: '下界岩', en: 'Netherrack', tiles: [346, 346, 346, 346, 346, 346], drop: NETHERRACK, hard: 0.4 };
BLOCKS[OBSIDIAN_PORTAL_FRAME] = { name: '下界传送门框架', en: 'Nether Portal Frame', tiles: [347, 347, 347, 347, 347, 347], drop: OBSIDIAN_PORTAL_FRAME, hard: 3 };
BLOCKS[PORTAL_GATE] = { name: '下界传送门', en: 'Nether Portal', tiles: [348, 348, 348, 348, 348, 348], drop: PORTAL_GATE, hard: 0.5 };
// R78 下界群系地表（ext 946-948）：灵魂沙 / 绯红菌岩 / 诡异菌岩。图集 8×44=352 槽已被 R52 用尽——
// tile 复用既有槽（换装模式，R48/R53/R59/R67 先例）：灵魂沙 → 泥土棕 2（深棕近缘）/ 绯红菌岩 →
// 红色羊毛 42 / 诡异菌岩 → 青色羊毛 90（森林地表群系着色，近缘色相，边界见 blocktables 号段注释）。
// 硬度对齐官方（/w/Soul_Sand 0.5；菌岩同下界岩 0.4 项目口径）。玄武岩三角洲地表走既有 BASALT(923)
// 注册，不加新 ID。缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
BLOCKS[SOUL_SAND] = { name: '灵魂沙', en: 'Soul Sand', tiles: [2, 2, 2, 2, 2, 2], drop: SOUL_SAND, hard: 0.5 };
BLOCKS[CRIMSON_NYLIUM] = { name: '绯红菌岩', en: 'Crimson Nylium', tiles: [42, 42, 42, 42, 42, 42], drop: CRIMSON_NYLIUM, hard: 0.4 };
BLOCKS[WARPED_NYLIUM] = { name: '诡异菌岩', en: 'Warped Nylium', tiles: [90, 90, 90, 90, 90, 90], drop: WARPED_NYLIUM, hard: 0.4 };
/* —— 内容注册修复批（2026-11-22）：历史复用槽迁出 ——
 * 陷阱箱/测重板/干草块/刷怪笼此前复用他族槽（31 箱子 / 49·50 熔炉 / 43 蓝羊毛 / 93 铁栏杆），
 * 现占用第0波扩容后的空闲带 [534,596) 低段 [534,539] 6 张（账本见 atlas_capacity 修复批追列）：
 *   534 干草块侧 / 535 干草块顶 / 536 陷阱箱 / 537 轻质测重板 / 538 重质测重板 / 539 刷怪笼 */
const TILE_HAY_SIDE = 534, TILE_HAY_TOP = 535, TILE_TRAPPED_CHEST = 536;
const TILE_LIGHT_PLATE = 537, TILE_HEAVY_PLATE = 538, TILE_SPAWNER = 539;
// R79 快赢补丁（ext 950-962）：陷阱箱子 / 测重压力板 / 干草块。图集新槽见上方修复批
// （干草块顶/底用 535，侧 534；陷阱箱四面对称 536——mesher 双箱左右半贴图特判只走 u8
// 数据区路径，ext 出盒渲染拿不到世界上下文；测重板 537/538 金属色）。
// 硬度对齐官方（/w/Trapped_Chest 2.5 同箱子 / 测重板 0.5 / 干草块 0.5）。
// 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
// 陷阱箱 4 朝向（+z/+x/-x/-z，同 CHEST 29/88/89/90 朝向序）× 开/关两态，on 占 bit0（R57 拉杆同款编码）；
// 8 个 ID 统一掉落 off 态本体（基址 950）。
for (let i = 0; i < 8; i++) {
  BLOCKS[TRAPPED_CHEST_BASE + i] = { name: '陷阱箱子', en: 'Trapped Chest', tiles: [TILE_TRAPPED_CHEST, TILE_TRAPPED_CHEST, TILE_TRAPPED_CHEST, TILE_TRAPPED_CHEST, TILE_TRAPPED_CHEST, TILE_TRAPPED_CHEST], drop: TRAPPED_CHEST_BASE, hard: 2.5 };
}
// 测重压力板：官方 1 金锭 → 轻质（信号 = 实体数，上限 15）、2 铁锭 → 重质（信号 = ceil(实体数/10)）；
// ON 态掉落回 off 态本体（同 u8 PLATE_*_ON → PLATE_* 先例）。薄板非实心不碰撞（同 u8 压力板）。
BLOCKS[LIGHT_WEIGHTED_PLATE] = { name: '轻质测重压力板', en: 'Light Weighted Pressure Plate', tiles: [TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE], drop: LIGHT_WEIGHTED_PLATE, hard: 0.5 };
BLOCKS[LIGHT_WEIGHTED_PLATE_ON] = { name: '轻质测重压力板', en: 'Light Weighted Pressure Plate', tiles: [TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE, TILE_LIGHT_PLATE], drop: LIGHT_WEIGHTED_PLATE, hard: 0.5 };
BLOCKS[HEAVY_WEIGHTED_PLATE] = { name: '重质测重压力板', en: 'Heavy Weighted Pressure Plate', tiles: [TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE], drop: HEAVY_WEIGHTED_PLATE, hard: 0.5 };
BLOCKS[HEAVY_WEIGHTED_PLATE_ON] = { name: '重质测重压力板', en: 'Heavy Weighted Pressure Plate', tiles: [TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE, TILE_HEAVY_PLATE], drop: HEAVY_WEIGHTED_PLATE, hard: 0.5 };
// 干草块（962）：官方 9 小麦 ⇄ 1 双向配方（crafting.ts）；摔落伤害 ×0.2（player.ts 落地结算）。
BLOCKS[HAY_BLOCK] = { name: '干草块', en: 'Hay Block', tiles: [TILE_HAY_SIDE, TILE_HAY_SIDE, TILE_HAY_TOP, TILE_HAY_TOP, TILE_HAY_SIDE, TILE_HAY_SIDE], drop: HAY_BLOCK, hard: 0.5 };
// —— 第6波：潮涌核心（ext 1330）—— 新画 tile 488（图集账本 [488,704) 首槽，见 atlas.ts 第6波段与
// test/contracts/atlas_capacity.ts 追列）。整格 EXT_GRID 主通道（网格/光照/AO 原生生效）+ EMISSION 15；
// 官方硬度 3、掉落自身、激活规则见 conduit_rules.ts（框架/水体/范围纯函数）。缺 BLOCKS 条目会让
// 合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
BLOCKS[CONDUIT] = { name: '潮涌核心', en: 'Conduit', tiles: [488, 488, 488, 488, 488, 488], drop: CONDUIT, hard: 3 };
// —— R85（第7波）农业作物与食物合成链（ext 1331-1368）——
// 图集新画 [489, 507] 19 张（第0波扩容账本 [352,704)，第6波基线 489；见 atlas.ts R85 段与
// test/contracts/atlas_capacity.ts 追列）。整格 4 块（蘑菇柄/红·棕蘑菇块/竹块）落 EXT_GRID 主通道；
// 十字植物/可可果/蛋糕/堆肥桶/脚手架/洞穴藤蔓走 ext 旁表 + redstone_ext.blockGeoFor 出盒。
// 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
const sixW7 = (t: number): number[] => [t, t, t, t, t, t];
BLOCKS[MUSHROOM_STEM] = { name: '蘑菇柄', en: 'Mushroom Stem', tiles: sixW7(491), drop: 0, hard: 0.2 };
BLOCKS[MUSHROOM_RED_BLOCK] = { name: '红色蘑菇块', en: 'Red Mushroom Block', tiles: sixW7(492), drop: 0, hard: 0.2 };
BLOCKS[MUSHROOM_BROWN_BLOCK] = { name: '棕色蘑菇块', en: 'Brown Mushroom Block', tiles: sixW7(493), drop: 0, hard: 0.2 };
BLOCKS[BAMBOO_BLOCK] = { name: '竹块', en: 'Block of Bamboo', tiles: sixW7(498), drop: BAMBOO_BLOCK, hard: 1 };
// 蘑菇植物掉落统一走 crops.notifyCrops（支撑级联也会掉落；blockLoot 再掉会双份）
BLOCKS[MUSHROOM_RED] = { name: '红色蘑菇', en: 'Red Mushroom', tiles: sixW7(489), drop: 0, hard: 0 };
BLOCKS[MUSHROOM_BROWN] = { name: '棕色蘑菇', en: 'Brown Mushroom', tiles: sixW7(490), drop: 0, hard: 0 };
BLOCKS[KELP] = { name: '海带', en: 'Kelp', tiles: sixW7(494), drop: 0, hard: 0 }; // 掉落走 crops.notifyCrops（整串逐格 1 海带）
for (let age = 0; age < 3; age++) {
  for (let face = 0; face < 4; face++) {
    BLOCKS[cocoaId(age, face)] = {
      name: '可可果', en: 'Cocoa', tiles: sixW7(495 + age), drop: 0, hard: 0.2,
    };
  }
}
BLOCKS[BAMBOO] = { name: '竹子', en: 'Bamboo', tiles: sixW7(498), drop: 0, hard: 0 }; // 掉落走 crops.notifyCrops（整串逐格 1 竹子）
BLOCKS[BAMBOO_SHOOT] = { name: '竹笋', en: 'Bamboo Shoot', tiles: sixW7(499), drop: 0, hard: 0 };
BLOCKS[SCAFFOLDING] = { name: '脚手架', en: 'Scaffolding', tiles: [500, 500, 501, 501, 500, 500], drop: SCAFFOLDING, hard: 0 };
for (let b = 0; b < CAKE_SLICES; b++) {
  BLOCKS[cakeBlockOf(b)] = { name: '蛋糕', en: 'Cake', tiles: [503, 503, 502, 502, 503, 503], drop: 0, hard: 0.5 };
}
for (let lv = 1; lv <= 7; lv++) {
  BLOCKS[composterOfLevel(lv)] = { name: '堆肥桶', en: 'Composter', tiles: [506, 506, 507, 507, 506, 506], drop: STATION_COMPOSTER, hard: 2 };
}
BLOCKS[GLOW_VINE] = { name: '洞穴藤蔓', en: 'Cave Vines', tiles: sixW7(505), drop: 0, hard: 0 };
BLOCKS[GLOW_VINE_BERRIES] = { name: '洞穴藤蔓', en: 'Cave Vines', tiles: sixW7(504), drop: 0, hard: 0 };
// 第9波：火把花/瓶子草（ext 1369-1370，tile 508/509；十字面植物，非实心，blockGeoFor 旁表出盒）
BLOCKS[TORCHFLOWER] = { name: '火把花', en: 'Torchflower', tiles: sixW7(508), drop: IT_TORCHFLOWER, hard: 0.05 };
BLOCKS[PITCHER_PLANT] = { name: '瓶子草', en: 'Pitcher Plant', tiles: sixW7(509), drop: IT_PITCHER_PLANT, hard: 0.05 };
/* —— 第13波 红石基础件补齐（ext 1900-1942；图集新画 600-608，账本基线 609）——
 * tile：600/601/602 木·铁·铜活板门 / 603 橡木栅栏（栅栏门复用）/ 604 下界砖栅栏 /
 * 605 钟 / 606-607 避雷针关·开 / 608 激活铁轨。高位取号避开第9波及后续并发行（508 起）。
 * 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。 */
const sixW13 = (t: number): number[] => [t, t, t, t, t, t];
const TRAPDOOR_DEFS: ReadonlyArray<readonly [number, string, string, number, number]> = [
  [TRAPDOOR_WOOD_BASE, '橡木活板门', 'Oak Trapdoor', 600, 3],
  [TRAPDOOR_IRON_BASE, '铁活板门', 'Iron Trapdoor', 601, 5],
  [TRAPDOOR_COPPER_BASE, '铜活板门', 'Copper Trapdoor', 602, 3],
];
for (const [base, zh, en, tile, hard] of TRAPDOOR_DEFS) {
  for (let state = 0; state < 6; state++) {
    BLOCKS[base + state] = { name: zh, en, tiles: sixW13(tile), drop: base, hard };
  }
}
BLOCKS[OAK_FENCE] = { name: '橡木栅栏', en: 'Oak Fence', tiles: sixW13(603), drop: OAK_FENCE, hard: 2 };
// 下界砖栅栏：官方 6 下界砖 + 2 下界砖（本项目无「下界砖」物品，创造库直取——边界见 alignment）
BLOCKS[NETHER_BRICK_FENCE] = { name: '下界砖栅栏', en: 'Nether Brick Fence', tiles: sixW13(604), drop: NETHER_BRICK_FENCE, hard: 2 };
BLOCKS[FENCE_GATE] = { name: '橡木栅栏门', en: 'Oak Fence Gate', tiles: sixW13(603), drop: FENCE_GATE, hard: 2 };
BLOCKS[FENCE_GATE_OPEN] = { name: '橡木栅栏门', en: 'Oak Fence Gate', tiles: sixW13(603), drop: FENCE_GATE, hard: 2 };
BLOCKS[BELL] = { name: '钟', en: 'Bell', tiles: sixW13(605), drop: BELL, hard: 5 };
BLOCKS[LIGHTNING_ROD] = { name: '避雷针', en: 'Lightning Rod', tiles: sixW13(606), drop: LIGHTNING_ROD, hard: 3 };
BLOCKS[LIGHTNING_ROD_ON] = { name: '避雷针', en: 'Lightning Rod', tiles: sixW13(607), drop: LIGHTNING_ROD, hard: 3 };
for (let i = 0; i < 4; i++) {
  BLOCKS[ARAIL_X_OFF + i] = { name: '激活铁轨', en: 'Activator Rail', tiles: sixW13(608), drop: ARAIL_X_OFF, hard: 0.7 };
}
for (let face = 2; face <= 5; face++) {
  for (const on of [false, true]) {
    BLOCKS[rsTorchWallId(face, on)] = {
      name: '红石火把', en: 'Redstone Torch',
      tiles: sixW13(on ? 120 : 121), drop: RS_TORCH, hard: 0,
    };
  }
}
/* —— 第14波 铜族方块（ext 1943-1981）+ 讲台/垂滴叶/合成器（1982-2002）——
 * 图集新画 [609, 702]（见 atlas.ts 第14波段与 test/contracts/atlas_capacity.ts 追列）：
 *   609-688 红石线连接形状 5 亮度档 × 16 邻接掩码（shape tile 由 mesher 按四邻选，见 blocktables）；
 *   689-692 铜氧化四阶段实心面（块/切制/楼梯/台阶/墙/门共用换装）；693-696 格栅四阶段；
 *   697 讲台木质面 / 698 讲台书页；699 垂滴叶叶面 / 700 垂滴叶茎；701 合成器顶面 / 702 侧面。
 * 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。 */
const sixW14 = (t: number): number[] => [t, t, t, t, t, t];
const COPPER_STAGE_ZH: readonly [string, string][] = [
  ['铜', 'Copper'], ['斑驳的铜', 'Exposed Copper'], ['风化的铜', 'Weathered Copper'], ['氧化的铜', 'Oxidized Copper'],
];
const copperTileOf = (stage: number): number => 689 + stage;
const copperGrateTileOf = (stage: number): number => 693 + stage;
for (let s = 0; s < 4; s++) {
  const [zh, en] = COPPER_STAGE_ZH[s]!;
  // 官方中英名序：Exposed Copper → Exposed Cut Copper / Exposed Cut Copper Stairs
  const cutZh = s === 0 ? '切制铜' : zh.replace('的铜', '的切制铜');
  const cutEn = s === 0 ? 'Cut Copper' : en.replace('Copper', 'Cut Copper');
  if (s > 0) BLOCKS[copperBlockId(s)] = {
    name: `${zh}块`, en: `Block of ${en}`, tiles: sixW14(copperTileOf(s)), drop: copperBlockId(s), hard: 3,
  };
  BLOCKS[cutCopperId(s)] = { name: cutZh, en: cutEn, tiles: sixW14(copperTileOf(s)), drop: cutCopperId(s), hard: 3 };
  BLOCKS[copperStairId(s)] = { name: `${cutZh}楼梯`, en: `${cutEn} Stairs`, tiles: sixW14(copperTileOf(s)), drop: copperStairId(s), hard: 3 };
  BLOCKS[copperSlabId(s)] = { name: `${cutZh}台阶`, en: `${cutEn} Slab`, tiles: sixW14(copperTileOf(s)), drop: copperSlabId(s), hard: 2 };
  BLOCKS[copperWallId(s)] = { name: `${cutZh}墙`, en: `${cutEn} Wall`, tiles: sixW14(copperTileOf(s)), drop: copperWallId(s), hard: 3 };
  BLOCKS[copperGrateId(s)] = { name: `${zh}格栅`, en: `${en} Grate`, tiles: sixW14(copperGrateTileOf(s)), drop: copperGrateId(s), hard: 3 };
  for (const lit of [false, true]) BLOCKS[copperBulbId(s, lit)] = {
    name: `${zh}灯`, en: `${en} Bulb`, tiles: sixW14(copperTileOf(s)), drop: copperBulbId(s, false), hard: 3,
  };
  for (const open of [false, true]) BLOCKS[copperDoorId(s, open)] = {
    name: `${zh}门`, en: `${en} Door`, tiles: sixW14(copperTileOf(s)), drop: copperDoorId(s, false), hard: 3,
  };
}
// 讲台：4 朝向 × 无书/有书（书页几何由 redstone_ext 出盒；tiles 供图标/远景兜底）
for (let f = 0; f < 4; f++) for (const book of [false, true]) BLOCKS[lecternId(f, book)] = {
  name: '讲台', en: 'Lectern', tiles: sixW14(697), drop: lecternId(f, false), hard: 2.5,
};
// 大型垂滴叶 4 倾斜档（顶面叶 / 侧面茎）；小型垂滴叶十字植物
for (let tilt = 0; tilt < 4; tilt++) BLOCKS[bigDripleafId(tilt)] = {
  name: '大型垂滴叶', en: 'Big Dripleaf', tiles: [699, 699, 699, 700, 699, 699], drop: bigDripleafId(0), hard: 0.1,
};
BLOCKS[SMALL_DRIPLEAF] = { name: '小型垂滴叶', en: 'Small Dripleaf', tiles: sixW14(699), drop: SMALL_DRIPLEAF, hard: 0 };
// 合成器：4 朝向 × 未触发/触发；正面（输出面）用顶面网格 tile 700/701 换面
for (let f = 0; f < 4; f++) for (const trig of [false, true]) {
  const tiles = [702, 702, 701, 701, 702, 702]; // mesher 面序 [+x,-x,顶,底,+z,-z]（顶面 3×3 网格）
  tiles[f === 1 ? 0 : f === 3 ? 1 : f === 0 ? 4 : 5] = 701; // facing 0=+z / 1=+x / 2=-z / 3=-x
  BLOCKS[crafterId(f, trig)] = { name: '合成器', en: 'Crafter', tiles, drop: crafterId(f, false), hard: 1.5 };
}
// R81 地质方块批量（ext 963-995，本体 33 块整格 EXT_GRID）：tile 用 R81 新画槽位 352-389
//（第0波扩容 704 槽账本内，见 atlas.ts R81 段与 test/contracts/atlas_capacity.ts）。
// 硬度对齐官方各自词条；drop 按官方（深板岩 → 圆石变体 / 灰化土·菌丝体·缠根泥土·土径 → 泥土 /
// 矿石变体 → blockLoot switch 母矿链，drop 0 仅兜底不触发）。缺 BLOCKS 条目会让合成界面/创造库
// 取 tiles 时崩页——新增 ext 方块的必需挂接点。
const sixR81 = (t: number): number[] => [t, t, t, t, t, t];
BLOCKS[DEEPSLATE] = { name: '深板岩', en: 'Deepslate', tiles: sixR81(352), drop: COBBLED_DEEPSLATE, hard: 3 }; // 官方：挖掉圆石变体（精准采集掉自身——mining SILK_DROPS）
BLOCKS[COBBLED_DEEPSLATE] = { name: '深板岩圆石', en: 'Cobbled Deepslate', tiles: sixR81(353), drop: COBBLED_DEEPSLATE, hard: 3.5 };
BLOCKS[POLISHED_DEEPSLATE] = { name: '磨制深板岩', en: 'Polished Deepslate', tiles: sixR81(354), drop: POLISHED_DEEPSLATE, hard: 3.5 };
BLOCKS[DEEPSLATE_BRICKS] = { name: '深板岩砖', en: 'Deepslate Bricks', tiles: sixR81(355), drop: DEEPSLATE_BRICKS, hard: 3.5 };
BLOCKS[DEEPSLATE_TILES] = { name: '深板岩瓦', en: 'Deepslate Tiles', tiles: sixR81(356), drop: DEEPSLATE_TILES, hard: 3.5 };
// 深层矿石变体 ×8：官方 Deepslate Ore 族（硬度同母矿 3；掉落/采集等级/时运按母矿链——mining.ts R81 段）
BLOCKS[DEEPSLATE_COAL_ORE] = { name: '深板岩煤矿石', en: 'Deepslate Coal Ore', tiles: sixR81(357), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_IRON_ORE] = { name: '深板岩铁矿石', en: 'Deepslate Iron Ore', tiles: sixR81(358), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_COPPER_ORE] = { name: '深板岩铜矿石', en: 'Deepslate Copper Ore', tiles: sixR81(359), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_GOLD_ORE] = { name: '深板岩金矿石', en: 'Deepslate Gold Ore', tiles: sixR81(360), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_REDSTONE_ORE] = { name: '深板岩红石矿石', en: 'Deepslate Redstone Ore', tiles: sixR81(361), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_LAPIS_ORE] = { name: '深板岩青金石矿石', en: 'Deepslate Lapis Ore', tiles: sixR81(362), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_DIAMOND_ORE] = { name: '深板岩钻石矿石', en: 'Deepslate Diamond Ore', tiles: sixR81(363), drop: 0, hard: 3 };
BLOCKS[DEEPSLATE_EMERALD_ORE] = { name: '深板岩绿宝石矿石', en: 'Deepslate Emerald Ore', tiles: sixR81(364), drop: 0, hard: 3 };
BLOCKS[TUFF] = { name: '凝灰岩', en: 'Tuff', tiles: sixR81(365), drop: TUFF, hard: 1.5 };
BLOCKS[CALCITE] = { name: '方解石', en: 'Calcite', tiles: sixR81(366), drop: CALCITE, hard: 0.75 };
BLOCKS[RED_SAND] = { name: '红沙', en: 'Red Sand', tiles: sixR81(367), drop: RED_SAND, hard: 0.5 };
// 红砂岩面序（同 SANDSTONE：[side,side,top,bottom,side,side]，官方 Red Sandstone）
BLOCKS[RED_SANDSTONE] = { name: '红砂岩', en: 'Red Sandstone', tiles: [368, 368, 369, 369, 368, 368], drop: RED_SANDSTONE, hard: 0.8 };
BLOCKS[SMOOTH_RED_SANDSTONE] = { name: '平滑红砂岩', en: 'Smooth Red Sandstone', tiles: sixR81(370), drop: SMOOTH_RED_SANDSTONE, hard: 2 };
// 泥土系扩展（官方 /w/Coarse_Dirt /w/Podzol /w/Mycelium /w/Rooted_Dirt /w/Dirt_Path）：
// 灰化土/菌丝体顶面腐殖·菌丝 + 侧土面（GRASS_SWAMP 面序同款）；土径顶面压实土黄。
// 破坏掉泥土（官方）；土径顶面 15/16 走 EXT_TOP_HEIGHTS（blocktables）。
BLOCKS[COARSE_DIRT] = { name: '砂土', en: 'Coarse Dirt', tiles: sixR81(371), drop: COARSE_DIRT, hard: 0.5 };
BLOCKS[PODZOL] = { name: '灰化土', en: 'Podzol', tiles: [373, 373, 372, 2, 373, 373], drop: DIRT, hard: 0.5 };
BLOCKS[MYCELIUM] = { name: '菌丝体', en: 'Mycelium', tiles: [375, 375, 374, 2, 375, 375], drop: DIRT, hard: 0.6 };
BLOCKS[ROOTED_DIRT] = { name: '缠根泥土', en: 'Rooted Dirt', tiles: sixR81(376), drop: DIRT, hard: 0.5 };
BLOCKS[DIRT_PATH] = { name: '土径', en: 'Dirt Path', tiles: [378, 378, 377, 2, 378, 378], drop: DIRT, hard: 0.65 };
BLOCKS[PRISMARINE_BRICKS] = { name: '海晶石砖', en: 'Prismarine Bricks', tiles: sixR81(379), drop: PRISMARINE_BRICKS, hard: 1.5 };
BLOCKS[DARK_PRISMARINE] = { name: '暗海晶石', en: 'Dark Prismarine', tiles: sixR81(380), drop: DARK_PRISMARINE, hard: 1.5 };
BLOCKS[BONE_BLOCK] = { name: '骨块', en: 'Bone Block', tiles: [381, 381, 382, 382, 381, 381], drop: BONE_BLOCK, hard: 2 };
// 蛙明灯 ×3（官方 Froglight 三色：赭红/苔绿/珍白，亮度 15——EMISSION 表）+ 下界疣块/诡异疣块/菌光体。
// 诡异疣块无材料链（项目无诡异疣物品）——创造库直取（R55 旗帜 / R77 海晶石三形先例）。
BLOCKS[FROGLIGHT_OCHRE] = { name: '赭红蛙明灯', en: 'Ochre Froglight', tiles: sixR81(383), drop: FROGLIGHT_OCHRE, hard: 0.3 };
BLOCKS[FROGLIGHT_VERDANT] = { name: '苔绿蛙明灯', en: 'Verdant Froglight', tiles: sixR81(384), drop: FROGLIGHT_VERDANT, hard: 0.3 };
BLOCKS[FROGLIGHT_PEARLESCENT] = { name: '珍白蛙明灯', en: 'Pearlescent Froglight', tiles: sixR81(385), drop: FROGLIGHT_PEARLESCENT, hard: 0.3 };
BLOCKS[NETHER_WART_BLOCK] = { name: '下界疣块', en: 'Nether Wart Block', tiles: sixR81(386), drop: NETHER_WART_BLOCK, hard: 1 };
BLOCKS[WARPED_WART_BLOCK] = { name: '诡异疣块', en: 'Warped Wart Block', tiles: sixR81(387), drop: WARPED_WART_BLOCK, hard: 1 };
BLOCKS[SHROOMLIGHT] = { name: '菌光体', en: 'Shroomlight', tiles: sixR81(388), drop: SHROOMLIGHT, hard: 1 };
BLOCKS[BLACKSTONE] = { name: '黑石', en: 'Blackstone', tiles: sixR81(389), drop: BLACKSTONE, hard: 1.5 };
// R81 石材三形大补齐（ext 1024-1080，19 材质 × 楼梯/台阶/墙）：tile/硬度按静态表驱动
//（R59/R61/R73/R77 的 DECO_SHAPE_TILES 同款模式——**不读 BLOCKS 母块条目**：parity 打包
// 的 tree-shaking 会摇掉未被 worldgen 链引用的 BLOCKS 赋值段，顶层读 BLOCKS[mat] 会在
// bundle 里拿到 undefined（本次实抓报错）；静态表与母块 tiles/硬度的一致性由 r81 契约断言）。
// tile 全复用母块槽：深板岩系 352-356 / 海晶石砖 379 / 暗海晶石 380 / 黑石·磨制黑石·黑石砖 389
// 或 39（黑曜石槽，R67 先例）/ 红砂岩 368/369 面序 / 凝灰岩 365 / 方解石 366 / 末地石砖 349 /
// 紫珀 92（R53 先例）/ 平滑石 3 / 平滑·切制砂岩族 [17,17,59,60,17,17] 砂岩面序。
// 三形几何沿用 R59 blockGeoFor 出盒模式（isDecoShape 谓词扩展，几何代码零新增）；台阶半格顶面
// 0.5 进 EXT_TOP_HEIGHTS；硬度继承母块（官方 Stairs/Slab/Wall 继承材质 hardness）。
const GEO_TRIAD_TILES: ReadonlyArray<readonly [number, string, string, readonly number[], number]> = [
  [DEEPSLATE, '深板岩', 'Deepslate', [352, 352, 352, 352, 352, 352], 3],
  [COBBLED_DEEPSLATE, '深板岩圆石', 'Cobbled Deepslate', [353, 353, 353, 353, 353, 353], 3.5],
  [POLISHED_DEEPSLATE, '磨制深板岩', 'Polished Deepslate', [354, 354, 354, 354, 354, 354], 3.5],
  [DEEPSLATE_BRICKS, '深板岩砖', 'Deepslate Bricks', [355, 355, 355, 355, 355, 355], 3.5],
  [DEEPSLATE_TILES, '深板岩瓦', 'Deepslate Tiles', [356, 356, 356, 356, 356, 356], 3.5],
  [PRISMARINE_BRICKS, '海晶石砖', 'Prismarine Bricks', [379, 379, 379, 379, 379, 379], 1.5],
  [DARK_PRISMARINE, '暗海晶石', 'Dark Prismarine', [380, 380, 380, 380, 380, 380], 1.5],
  [BLACKSTONE, '黑石', 'Blackstone', [389, 389, 389, 389, 389, 389], 1.5],
  [POLISHED_BLACKSTONE, '磨制黑石', 'Polished Blackstone', [39, 39, 39, 39, 39, 39], 2],
  [BLACKSTONE_BRICKS, '黑石砖', 'Blackstone Bricks', [39, 39, 39, 39, 39, 39], 1.5],
  [RED_SANDSTONE, '红砂岩', 'Red Sandstone', [368, 368, 369, 369, 368, 368], 0.8],
  [TUFF, '凝灰岩', 'Tuff', [365, 365, 365, 365, 365, 365], 1.5],
  [CALCITE, '方解石', 'Calcite', [366, 366, 366, 366, 366, 366], 0.75],
  [END_STONE_BRICKS, '末地石砖', 'End Stone Bricks', [349, 349, 349, 349, 349, 349], 3],
  [PURPUR, '紫珀块', 'Purpur Block', [92, 92, 92, 92, 92, 92], 1.5],
  [SMOOTH_STONE, '平滑石', 'Smooth Stone', [3, 3, 3, 3, 3, 3], 2],
  [SMOOTH_SANDSTONE, '平滑砂岩', 'Smooth Sandstone', [17, 17, 59, 60, 17, 17], 2],
  [CUT_SANDSTONE, '切制砂岩', 'Cut Sandstone', [17, 17, 59, 60, 17, 17], 0.8],
  [CUT_RED_SANDSTONE, '切制红砂岩', 'Cut Red Sandstone', [17, 17, 59, 60, 17, 17], 0.8],
];
for (let m = 0; m < GEO_TRIAD_MATERIALS.length; m++) {
  const [mat, base, en, tiles, hard] = GEO_TRIAD_TILES[m]!;
  if (mat !== GEO_TRIAD_MATERIALS[m]) throw new Error('geo triad table misaligned: ' + mat);
  BLOCKS[geoTriadId(m, 0)] = { name: base + '楼梯', en: en + ' Stairs', tiles: [...tiles], drop: geoTriadId(m, 0), hard };
  BLOCKS[geoTriadId(m, 1)] = { name: base + '台阶', en: en + ' Slab', tiles: [...tiles], drop: geoTriadId(m, 1), hard };
  BLOCKS[geoTriadId(m, 2)] = { name: base + '墙', en: en + ' Wall', tiles: [...tiles], drop: geoTriadId(m, 2), hard };
}
// —— R82（第4波）染色装饰与木族批量注册（ext 1081-1329，tile 见 atlas.ts R82 段 [390,487]）——
// 全部表驱动循环注册（R81 三形同款：静态 tile/硬度表，**不读 BLOCKS 母块条目**——parity
// 打包 tree-shaking 会摇掉未引用赋值段，顶层读 BLOCKS 会拿到 undefined）。
// 硬度对齐官方词条：混凝土 1.8 / 粉末 0.5 / 原木·去皮·木板 2 / 玻璃板 0.3 / 蜡烛 0.1 /
// 旗帜 1 / 床 0.2 / 珊瑚块 1.5 / 珊瑚株·扇 0 / 海绵 0.6 / 雕刻南瓜·南瓜灯 1.0。
// 16 色名与 mobrules.SHEEP_COLORS / R39b 玻璃 tile 221-236 同序（white→black，契约守护）。
const R82_COLOR_ZH: readonly string[] = ['白色', '橙色', '品红色', '淡蓝色', '黄色', '黄绿色', '粉红色', '灰色', '淡灰色', '青色', '紫色', '蓝色', '棕色', '绿色', '红色', '黑色'];
const R82_COLOR_EN: readonly string[] = ['White', 'Orange', 'Magenta', 'Light Blue', 'Yellow', 'Lime', 'Pink', 'Gray', 'Light Gray', 'Cyan', 'Purple', 'Blue', 'Brown', 'Green', 'Red', 'Black'];
/** 色序号 → 羊毛 tile（旗帜/床复用；与 BLOCKS[WOOL_*].tiles[0] 实测值一致）。 */
export const R82_WOOL_TILE_OF: readonly number[] = [41, 86, 93, 91, 87, 88, 94, 97, 98, 90, 92, 43, 95, 89, 42, 96];
/** 色序号 → 染色玻璃 tile（玻璃板复用；R39b 段 221-236 = 221 + 色序号）。 */
const R82_GLASS_TILE_OF = (i: number): number => 221 + i;
for (let i = 0; i < 16; i++) {
  const zh = R82_COLOR_ZH[i]!, en = R82_COLOR_EN[i]!;
  // 混凝土粉末（1081+i）/ 混凝土（1097+i）：同色序号一一对应（固化 = 同序互换，blocktables）
  BLOCKS[CONCRETE_POWDER_BASE + i] = { name: `${zh}混凝土粉末`, en: `${en} Concrete Powder`, tiles: sixR81(406 + i), drop: CONCRETE_POWDER_BASE + i, hard: 0.5 };
  BLOCKS[CONCRETE_BASE + i] = { name: `${zh}混凝土`, en: `${en} Concrete`, tiles: sixR81(390 + i), drop: CONCRETE_BASE + i, hard: 1.8 };
  // 染色蜡烛（1139+i）：小烛身出盒渲染（redstone_ext），tile 448+i
  BLOCKS[CANDLE_DYE_BASE + i] = { name: `${zh}蜡烛`, en: `${en} Candle`, tiles: sixR81(448 + i), drop: CANDLE_DYE_BASE + i, hard: 0.1 };
}
// 六木材族（1113-1130）+ 橡/樱去皮（1131/1132）：tile 见 atlas.ts WOOD_PAL（族序 ×4 段）
for (let f = 0; f < WOOD_FAMILIES.length; f++) {
  const zh = WOOD_FAMILIES[f]!.zh, en = WOOD_FAMILIES[f]!.en;
  const b = 422 + f * 4;
  BLOCKS[woodId(f, 0)] = { name: `${zh}原木`, en: `${en} Log`, tiles: [b, b, b + 1, b + 1, b, b], drop: woodId(f, 0), hard: 2 };
  BLOCKS[woodId(f, 1)] = { name: `去皮${zh}原木`, en: `Stripped ${en} Log`, tiles: [b + 3, b + 3, b + 1, b + 1, b + 3, b + 3], drop: woodId(f, 1), hard: 2 };
  BLOCKS[woodId(f, 2)] = { name: `${zh}木板`, en: `${en} Planks`, tiles: sixR81(b + 2), drop: woodId(f, 2), hard: 2 };
}
// 木板三形（ext 1702-1722）：橡木 + 六族 × 楼梯/台阶/墙。tile 全复用各木板槽（橡木 10 /
// 六族 424/428/432/436/440/444——R82 WOOD_PAL 段），零新图集槽；硬度继承木板 2。
const WOOD_TRIAD_DEF: ReadonlyArray<readonly [number, string, string, readonly number[]]> = [
  [PLANKS, '橡木', 'Oak', [10, 10, 10, 10, 10, 10]],
  ...WOOD_FAMILIES.map((f, i) => {
    const t = 422 + i * 4 + 2;
    return [woodId(i, 2), f.zh, f.en, [t, t, t, t, t, t]] as const;
  }),
];
for (let m = 0; m < WOOD_TRIAD_MATERIALS.length; m++) {
  const [mat, zh, en, tiles] = WOOD_TRIAD_DEF[m]!;
  if (mat !== WOOD_TRIAD_MATERIALS[m]) throw new Error('wood triad table misaligned: ' + mat);
  BLOCKS[woodTriadId(m, 0)] = { name: `${zh}楼梯`, en: `${en} Stairs`, tiles: [...tiles], drop: woodTriadId(m, 0), hard: 2 };
  BLOCKS[woodTriadId(m, 1)] = { name: `${zh}台阶`, en: `${en} Slab`, tiles: [...tiles], drop: woodTriadId(m, 1), hard: 2 };
  BLOCKS[woodTriadId(m, 2)] = { name: `${zh}墙`, en: `${en} Wall`, tiles: [...tiles], drop: woodTriadId(m, 2), hard: 2 };
}
BLOCKS[OAK_STRIPPED] = { name: '去皮橡木原木', en: 'Stripped Oak Log', tiles: [446, 446, 5, 5, 446, 446], drop: OAK_STRIPPED, hard: 2 };
BLOCKS[CHERRY_STRIPPED] = { name: '去皮樱桃原木', en: 'Stripped Cherry Log', tiles: [447, 447, 175, 175, 447, 447], drop: CHERRY_STRIPPED, hard: 2 }; // 顶/底复用樱木原木 tile 175（R18 单 tile 面序）
// 染色玻璃板补 6 色（1133-1138）：官方 16 色剩余（白/橙/青/淡蓝/紫/黑），tile 复用 221-236 玻璃段
BLOCKS[WHITE_STAINED_PANE] = { name: '白色染色玻璃板', en: 'White Stained Glass Pane', tiles: sixR81(R82_GLASS_TILE_OF(0)), drop: WHITE_STAINED_PANE, hard: 0.3 };
BLOCKS[ORANGE_STAINED_PANE] = { name: '橙色染色玻璃板', en: 'Orange Stained Glass Pane', tiles: sixR81(R82_GLASS_TILE_OF(1)), drop: ORANGE_STAINED_PANE, hard: 0.3 };
BLOCKS[CYAN_STAINED_PANE] = { name: '青色染色玻璃板', en: 'Cyan Stained Glass Pane', tiles: sixR81(R82_GLASS_TILE_OF(9)), drop: CYAN_STAINED_PANE, hard: 0.3 };
BLOCKS[LIGHT_BLUE_STAINED_PANE] = { name: '淡蓝色染色玻璃板', en: 'Light Blue Stained Glass Pane', tiles: sixR81(R82_GLASS_TILE_OF(3)), drop: LIGHT_BLUE_STAINED_PANE, hard: 0.3 };
BLOCKS[PURPLE_STAINED_PANE] = { name: '紫色染色玻璃板', en: 'Purple Stained Glass Pane', tiles: sixR81(R82_GLASS_TILE_OF(10)), drop: PURPLE_STAINED_PANE, hard: 0.3 };
BLOCKS[BLACK_STAINED_PANE] = { name: '黑色染色玻璃板', en: 'Black Stained Glass Pane', tiles: sixR81(R82_GLASS_TILE_OF(15)), drop: BLACK_STAINED_PANE, hard: 0.3 };
// 旗帜补 13 色（1155-1167）：tile 复用羊毛段（R55 三色先例）；杆+布出盒渲染走既有 bannerGeo
for (let i = 0; i < BANNER_EXT_COLORS.length; i++) {
  const ci = BANNER_EXT_COLORS[i]!;
  BLOCKS[BANNER_EXT_BASE + i] = { name: `${R82_COLOR_ZH[ci]}旗帜`, en: `${R82_COLOR_EN[ci]} Banner`, tiles: sixR81(R82_WOOL_TILE_OF[ci]!), drop: BANNER_EXT_BASE + i, hard: 1 };
}
// 染色床 ×16 × 8 ID（1168-1295）：侧面羊毛 tile、床头顶 61 / 床脚顶 73（既有床面）、底 10 木板
//（u8 床 tiles [42,42,61|73,10,42,42] 同款面序换羊毛色；渲染 blockGeoFor 9/16 薄盒出盒）。
for (let c = 0; c < 16; c++) {
  const zh = R82_COLOR_ZH[c]!, en = R82_COLOR_EN[c]!, wt = R82_WOOL_TILE_OF[c]!;
  for (let f = 0; f < 4; f++) for (const head of [false, true]) {
    BLOCKS[extBedOf(f, head, c)] = {
      name: `${zh}床`, en: `${en} Bed`,
      tiles: [wt, wt, head ? 61 : 73, 10, wt, wt],
      drop: extBedOf(f, false, c), hard: 0.2, // 两半统一掉床脚 ID（可放置）
    };
  }
}
// 珊瑚系（1296-1325）：块 464-478 / 株·扇 469-483（株与扇共用 tile——扇为半高十字出盒）
for (let t = 0; t < CORAL_TYPES.length; t++) {
  const zh = CORAL_TYPES[t]!.zh, en = CORAL_TYPES[t]!.en;
  const alive = zh + '珊瑚', aliveEn = en + ' Coral';
  const dead = '失活' + alive, deadEn = 'Dead ' + aliveEn;
  BLOCKS[coralId(t, 0)] = { name: `${alive}块`, en: `${aliveEn} Block`, tiles: sixR81(464 + t), drop: coralId(t, 0), hard: 1.5 };
  BLOCKS[coralId(t, 1)] = { name: alive, en: aliveEn, tiles: sixR81(469 + t), drop: coralId(t, 1), hard: 0 };
  BLOCKS[coralId(t, 2)] = { name: `${alive}扇`, en: `${aliveEn} Fan`, tiles: sixR81(469 + t), drop: coralId(t, 2), hard: 0 };
  BLOCKS[coralId(t, 3)] = { name: `${dead}块`, en: `${deadEn} Block`, tiles: sixR81(474 + t), drop: coralId(t, 3), hard: 1.5 };
  BLOCKS[coralId(t, 4)] = { name: dead, en: deadEn, tiles: sixR81(479 + t), drop: coralId(t, 4), hard: 0 };
  BLOCKS[coralId(t, 5)] = { name: `${dead}扇`, en: `${deadEn} Fan`, tiles: sixR81(479 + t), drop: coralId(t, 5), hard: 0 };
}
// 海绵 / 湿海绵（1326/1327）：放置吸水（interaction）+ 湿海绵熔炼回干（furnace SMELTS）
BLOCKS[SPONGE] = { name: '海绵', en: 'Sponge', tiles: sixR81(484), drop: SPONGE, hard: 0.6 };
BLOCKS[WET_SPONGE] = { name: '湿海绵', en: 'Wet Sponge', tiles: sixR81(485), drop: WET_SPONGE, hard: 0.6 };
// 雕刻南瓜 / 南瓜灯（1328/1329）：正面 tile 486/487（面固定 +z，同 u8 南瓜无朝向语义）；
// 南瓜灯亮度 15（EMISSION，官方 /w/Jack_o%27Lantern）
BLOCKS[CARVED_PUMPKIN] = { name: '雕刻南瓜', en: 'Carved Pumpkin', tiles: [44, 44, 45, 45, 486, 44], drop: CARVED_PUMPKIN, hard: 1 };
BLOCKS[JACK_O_LANTERN] = { name: '南瓜灯', en: "Jack o'Lantern", tiles: [44, 44, 45, 45, 487, 44], drop: JACK_O_LANTERN, hard: 1 };
// R52 末地维度（ext 845-847）：图集槽 349-351（8×44=352 槽内，349-351 为最后三槽）。
// 末地石官方硬度 3（镐加速）；门体/植物非实心（站入切换 / 可穿过，见 blocktables 号段注释）。
// 缺 BLOCKS 条目会让合成界面/创造库取 tiles 时崩页——新增 ext 方块的必需挂接点。
BLOCKS[END_STONE] = { name: '末地石', en: 'End Stone', tiles: [349, 349, 349, 349, 349, 349], drop: END_STONE, hard: 3 };
BLOCKS[END_PORTAL_TILE] = { name: '末地传送门', en: 'End Portal', tiles: [350, 350, 350, 350, 350, 350], drop: 0, hard: Infinity };
BLOCKS[CHORUS_PLANT] = { name: '紫颂植物', en: 'Chorus Plant', tiles: [351, 351, 351, 351, 351, 351], drop: IT_CHORUS_FRUIT, hard: 0.4 };
// R53 末地城（ext 848-849）：图集 8×44=352 槽已被 R52 用尽（任务书里的 tile 350/351 实为
// END_PORTAL_TILE/CHORUS_PLANT 占用）——按任务授权走「不扩图集」近似方案（二选一记录，
// tileuv.ts ATLAS_ROWS 保持 44，tileuv/mesher.rs/wasm/契约容量断言零改动）：
//   END_CRYSTAL 复用紫水晶块 tile 174（紫晶纹理视觉同型）；世界内为黑曜石柱顶运行时放置的
//   ext 方块（entities），弹射物命中碎裂（fx.ts）；第12波起 drop 自身（官方无掉落，功能可达性优先）。
//   PURPUR 复用紫色羊毛 tile 92（紫珀色的项目近似）；末地城塔楼 genChunkData 用 SANDSTONE
//   承载 + END 会话换装（下方 if (END_WORLD) 块），ext 849 为放置身份。
// 第12波：末影水晶可采（drop 自身）——官方水晶不可回收，但本项目无恶魂之泪、无法合成水晶，
// 若不可采则生存模式无法凑齐 4 颗复活末影龙（功能可达性优先，边界见 alignment 第12波行）。
BLOCKS[END_CRYSTAL] = { name: '末影水晶', en: 'End Crystal', tiles: [174, 174, 174, 174, 174, 174], drop: END_CRYSTAL, hard: 0 };
BLOCKS[PURPUR] = { name: '紫珀块', en: 'Purpur Block', tiles: [92, 92, 92, 92, 92, 92], drop: PURPUR, hard: 1.5 };
// R54 蜂巢（ext 851）：图集 8×44=352 槽已满——复用木板 tile 10 换装（同 R53 授权方案二选一）。
// 蜜_level 0-5 为运行时侧表（entities.ts hiveHoney，号段不足不按 ID 编码——读档归零边界）。
BLOCKS[BEEHIVE] = { name: '蜂巢', en: 'Beehive', tiles: [10, 10, 10, 10, 10, 10], drop: BEEHIVE, hard: 0.6 };
// R55 旗帜（ext 852/856/857）：复用羊毛 tile 42 红 / 43 蓝 / 41 白（换装模式）；杆+布薄板渲染
// 在 redstone_ext.blockGeoFor（ext 旁表出盒模式）。墙面挂载约束见 interaction.tryPlace；
// 官方配方 木棍×2+羊毛×6 不落地（crafting.ts 不在本批白名单）——创造库直取（任务授权边界）。
BLOCKS[BANNER_RED] = { name: '红旗', en: 'Red Banner', tiles: [42, 42, 42, 42, 42, 42], drop: BANNER_RED, hard: 1 };
BLOCKS[BANNER_BLUE] = { name: '蓝旗', en: 'Blue Banner', tiles: [43, 43, 43, 43, 43, 43], drop: BANNER_BLUE, hard: 1 };
BLOCKS[BANNER_WHITE] = { name: '白旗', en: 'White Banner', tiles: [41, 41, 41, 41, 41, 41], drop: BANNER_WHITE, hard: 1 };
// R55 染色玻璃板 4 主色（ext 850/853-855）：官方 16 色，ext 号段不足按任务授权做 4 主色。
// tile 复用 R39b 染色玻璃段（红 235 / 蓝 232 / 黄 225 / 绿 234）；薄板渲染在 redstone_ext.blockGeoFor
//（GLASS_PANE 607 同族——薄片不碰撞、u8 数据区为 AIR 天然透光）。
BLOCKS[RED_STAINED_PANE] = { name: '红色染色玻璃板', en: 'Red Stained Glass Pane', tiles: [235, 235, 235, 235, 235, 235], drop: RED_STAINED_PANE, hard: 0.3 };
BLOCKS[BLUE_STAINED_PANE] = { name: '蓝色染色玻璃板', en: 'Blue Stained Glass Pane', tiles: [232, 232, 232, 232, 232, 232], drop: BLUE_STAINED_PANE, hard: 0.3 };
BLOCKS[YELLOW_STAINED_PANE] = { name: '黄色染色玻璃板', en: 'Yellow Stained Glass Pane', tiles: [225, 225, 225, 225, 225, 225], drop: YELLOW_STAINED_PANE, hard: 0.3 };
BLOCKS[GREEN_STAINED_PANE] = { name: '绿色染色玻璃板', en: 'Green Stained Glass Pane', tiles: [234, 234, 234, 234, 234, 234], drop: GREEN_STAINED_PANE, hard: 0.3 };
// R57 拉杆/按钮附着方向变体（ext 858-887，30 条）：墙面/天花板附着。图集 8×44=352 槽已被
// R52 用尽——复用基础件贴图（拉杆 124 / 木按钮 125 / 石按钮 126），零新槽；几何在
// redstone_ext.blockGeoFor 按附着面组装（ext 旁表出盒模式）。掉落统一为基础件（放置路径
// setBlock 后处理钩子统一重编码附着面，见 redstone.ts notifyRedstone）；非实心薄片
//（不进 EXT_SOLID，同基础件「地面小件不碰撞」语义）。
for (let face = 1; face <= 5; face++) {
  for (const on of [false, true]) {
    BLOCKS[attachVariantId(LEVER_WALL_BASE, face, on)] = { name: '拉杆', en: 'Lever', tiles: [124, 124, 124, 124, 124, 124], drop: LEVER, hard: 0.5 };
    BLOCKS[attachVariantId(BUTTON_WOOD_WALL_BASE, face, on)] = { name: '木制按钮', en: 'Wooden Button', tiles: [125, 125, 125, 125, 125, 125], drop: BUTTON_WOOD, hard: 0.5 };
    BLOCKS[attachVariantId(BUTTON_STONE_WALL_BASE, face, on)] = { name: '石制按钮', en: 'Stone Button', tiles: [126, 126, 126, 126, 126, 126], drop: BUTTON_STONE, hard: 0.5 };
  }
}
// R59 建筑装饰 III（ext 888-899）：楼梯/台阶/墙 4 材质 × 3 形。图集 8×44=352 槽已被 R52
// 用尽——tile 复用既有槽（换装模式，R53/R54/R55 先例）：石砖 16 / 砖 13 / 石英 38（母块
// 全 faces 单 tile）；砂岩 [17,17,59,60,17,17]（同母块 SANDSTONE 面序 [+x,-x,顶,底,+z,-z]）。
// 三形几何（三阶楼梯/半格台阶/凸柱墙）与楼梯朝向侧表在 redstone_ext.blockGeoFor（ext 出盒
// 模式）；12 块实心进 EXT_SOLID、台阶部分顶面 0.5 进 EXT_TOP_HEIGHTS（blocktables）。
// 硬度对齐母块（官方 Stairs/Slab/Wall 继承材质 hardness）：石砖 1.5 / 砂岩 0.8 / 砖 2.0 / 石英 0.8。
const DECO_SHAPE_TILES: ReadonlyArray<readonly [number, string, string, readonly number[], number]> = [
  [STAIRS_STONE_BRICKS, '石砖楼梯', 'Stone Brick Stairs', [16, 16, 16, 16, 16, 16], 1.5],
  [SLAB_STONE_BRICKS, '石砖台阶', 'Stone Brick Slab', [16, 16, 16, 16, 16, 16], 1.5],
  [WALL_STONE_BRICKS, '石砖墙', 'Stone Brick Wall', [16, 16, 16, 16, 16, 16], 1.5],
  [STAIRS_SANDSTONE, '砂岩楼梯', 'Sandstone Stairs', [17, 17, 59, 60, 17, 17], 0.8],
  [SLAB_SANDSTONE, '砂岩台阶', 'Sandstone Slab', [17, 17, 59, 60, 17, 17], 0.8],
  [WALL_SANDSTONE, '砂岩墙', 'Sandstone Wall', [17, 17, 59, 60, 17, 17], 0.8],
  [STAIRS_BRICKS, '砖楼梯', 'Brick Stairs', [13, 13, 13, 13, 13, 13], 2.0],
  [SLAB_BRICKS, '砖台阶', 'Brick Slab', [13, 13, 13, 13, 13, 13], 2.0],
  [WALL_BRICKS, '砖墙', 'Brick Wall', [13, 13, 13, 13, 13, 13], 2.0],
  [STAIRS_QUARTZ, '石英楼梯', 'Quartz Stairs', [38, 38, 38, 38, 38, 38], 0.8],
  [SLAB_QUARTZ, '石英台阶', 'Quartz Slab', [38, 38, 38, 38, 38, 38], 0.8],
  [WALL_QUARTZ, '石英墙', 'Quartz Wall', [38, 38, 38, 38, 38, 38], 0.8],
];
for (const [id, name, en, tiles, hard] of DECO_SHAPE_TILES) {
  BLOCKS[id] = { name, en, tiles: [...tiles], drop: id, hard };
}
// R61 建筑装饰 IV（ext 900-920）：染色陶瓦楼梯/台阶/墙 ×5 主色 + 染色玻璃板新 6 色。
// 图集 8×44=352 槽已被 R52 用尽——tile 全复用（换装模式，R53/R54/R55/R59 先例）：
//   陶瓦系走 R39 染色陶瓦段 189-204（白 189 / 橙 190 / 青 198 / 红 203 / 黑 204，全 faces 单 tile），
//   玻璃板走 R39b 染色玻璃段 221-236（品红 223 / 黄绿 226 / 粉 227 / 灰 228 / 淡灰 229 / 棕 233）。
// 三形几何沿用 R59 blockGeoFor 出盒模式（isDecoShape 谓词扩展，零新增几何代码）；玻璃板
// 非实心薄片不碰撞（isStainedPane 谓词扩展，同 R55 四主色板边界）。硬度对齐母块
//（染色陶瓦 1.25 / 玻璃板 0.3，同 R55 玻璃板）。
const sixTile61 = (t: number): number[] => [t, t, t, t, t, t];
const DYE_TERRACOTTA_SHAPE_TILES: ReadonlyArray<readonly [number, string, string, readonly number[], number]> = [
  [STAIRS_WHITE_TERRACOTTA, '白色染色陶瓦楼梯', 'White Terracotta Stairs', sixTile61(189), 1.25],
  [SLAB_WHITE_TERRACOTTA, '白色染色陶瓦台阶', 'White Terracotta Slab', sixTile61(189), 1.25],
  [WALL_WHITE_TERRACOTTA, '白色染色陶瓦墙', 'White Terracotta Wall', sixTile61(189), 1.25],
  [STAIRS_ORANGE_TERRACOTTA, '橙色染色陶瓦楼梯', 'Orange Terracotta Stairs', sixTile61(190), 1.25],
  [SLAB_ORANGE_TERRACOTTA, '橙色染色陶瓦台阶', 'Orange Terracotta Slab', sixTile61(190), 1.25],
  [WALL_ORANGE_TERRACOTTA, '橙色染色陶瓦墙', 'Orange Terracotta Wall', sixTile61(190), 1.25],
  [STAIRS_RED_TERRACOTTA, '红色染色陶瓦楼梯', 'Red Terracotta Stairs', sixTile61(203), 1.25],
  [SLAB_RED_TERRACOTTA, '红色染色陶瓦台阶', 'Red Terracotta Slab', sixTile61(203), 1.25],
  [WALL_RED_TERRACOTTA, '红色染色陶瓦墙', 'Red Terracotta Wall', sixTile61(203), 1.25],
  [STAIRS_BLACK_TERRACOTTA, '黑色染色陶瓦楼梯', 'Black Terracotta Stairs', sixTile61(204), 1.25],
  [SLAB_BLACK_TERRACOTTA, '黑色染色陶瓦台阶', 'Black Terracotta Slab', sixTile61(204), 1.25],
  [WALL_BLACK_TERRACOTTA, '黑色染色陶瓦墙', 'Black Terracotta Wall', sixTile61(204), 1.25],
  [STAIRS_CYAN_TERRACOTTA, '青色染色陶瓦楼梯', 'Cyan Terracotta Stairs', sixTile61(198), 1.25],
  [SLAB_CYAN_TERRACOTTA, '青色染色陶瓦台阶', 'Cyan Terracotta Slab', sixTile61(198), 1.25],
  [WALL_CYAN_TERRACOTTA, '青色染色陶瓦墙', 'Cyan Terracotta Wall', sixTile61(198), 1.25],
];
for (const [id, name, en, tiles, hard] of DYE_TERRACOTTA_SHAPE_TILES) {
  BLOCKS[id] = { name, en, tiles: [...tiles], drop: id, hard };
}
BLOCKS[MAGENTA_STAINED_PANE] = { name: '品红色染色玻璃板', en: 'Magenta Stained Glass Pane', tiles: sixTile61(223), drop: MAGENTA_STAINED_PANE, hard: 0.3 };
BLOCKS[LIME_STAINED_PANE] = { name: '黄绿色染色玻璃板', en: 'Lime Stained Glass Pane', tiles: sixTile61(226), drop: LIME_STAINED_PANE, hard: 0.3 };
BLOCKS[PINK_STAINED_PANE] = { name: '粉红色染色玻璃板', en: 'Pink Stained Glass Pane', tiles: sixTile61(227), drop: PINK_STAINED_PANE, hard: 0.3 };
BLOCKS[GRAY_STAINED_PANE] = { name: '灰色染色玻璃板', en: 'Gray Stained Glass Pane', tiles: sixTile61(228), drop: GRAY_STAINED_PANE, hard: 0.3 };
BLOCKS[LIGHT_GRAY_STAINED_PANE] = { name: '淡灰色染色玻璃板', en: 'Light Gray Stained Glass Pane', tiles: sixTile61(229), drop: LIGHT_GRAY_STAINED_PANE, hard: 0.3 };
BLOCKS[BROWN_STAINED_PANE] = { name: '棕色染色玻璃板', en: 'Brown Stained Glass Pane', tiles: sixTile61(233), drop: BROWN_STAINED_PANE, hard: 0.3 };
// R67+R68 农业 III + 装饰 V（ext 921-929）：tile 全复用（号段/tile 复用细节见 blocktables R67 段注释）。
// 甜浆果丛：十字面植物（非实心，可穿过；生长 4 阶段由 crops.berryStages 侧表驱动，右键采集
// 掉 1-3 甜浆果回阶段 2——interaction 接线）；破坏掉 1 甜浆果（官方：无精准采集破坏丛掉浆果）。
BLOCKS[SWEET_BERRY_BUSH] = { name: '甜浆果丛', en: 'Sweet Berry Bush', tiles: [23, 23, 23, 23, 23, 23], drop: IT_SWEET_BERRIES, hard: 0 };
// 黑石家族三件套 + 平滑/切制石族：整格实心进 EXT_SOLID（R67_CUBE_IDS）；tile 复用黑曜石 39 /
// 石头 3 / 砂岩面序 [17,17,59,60,17,17]；硬度对齐官方各自词条（磨制黑石 2 / 玄武岩 1.25 /
// 黑石砖 1.5 / 平滑石 2 / 平滑砂岩 2 / 切制砂岩 0.8 / 切制红砂岩 0.8）。
BLOCKS[POLISHED_BLACKSTONE] = { name: '磨制黑石', en: 'Polished Blackstone', tiles: sixTile61(39), drop: POLISHED_BLACKSTONE, hard: 2 };
BLOCKS[BASALT] = { name: '玄武岩', en: 'Basalt', tiles: sixTile61(3), drop: BASALT, hard: 1.25 };
BLOCKS[BLACKSTONE_BRICKS] = { name: '黑石砖', en: 'Blackstone Bricks', tiles: sixTile61(39), drop: BLACKSTONE_BRICKS, hard: 1.5 };
BLOCKS[SMOOTH_STONE] = { name: '平滑石', en: 'Smooth Stone', tiles: sixTile61(3), drop: SMOOTH_STONE, hard: 2 };
BLOCKS[SMOOTH_SANDSTONE] = { name: '平滑砂岩', en: 'Smooth Sandstone', tiles: [17, 17, 59, 60, 17, 17], drop: SMOOTH_SANDSTONE, hard: 2 };
BLOCKS[CUT_SANDSTONE] = { name: '切制砂岩', en: 'Cut Sandstone', tiles: [17, 17, 59, 60, 17, 17], drop: CUT_SANDSTONE, hard: 0.8 };
BLOCKS[CUT_RED_SANDSTONE] = { name: '切制红砂岩', en: 'Cut Red Sandstone', tiles: [17, 17, 59, 60, 17, 17], drop: CUT_RED_SANDSTONE, hard: 0.8 };
// 仙人掌（R67 新注册，此前 orbs.ts 仅记录边界）：整格实心；官方硬度 0.4、任意工具瞬间采集、
// 掉自身。tile 复用绿色羊毛 89；随机刻生长 + 顶段自动断蒂掉绿染料（同瓜果断蒂 QoL，crops.ts）。
BLOCKS[CACTUS] = { name: '仙人掌', en: 'Cactus', tiles: [89, 89, 89, 89, 89, 89], drop: CACTUS, hard: 0.4 };
// R73 建筑装饰 VI（ext 930-938）：安山岩/闪长岩/花岗岩楼梯/台阶/墙 ×3 石材。tile 全复用
//（图集 352 槽满，换装模式 R59/R61/R67 先例；项目无三种裸石 tile——按任务授权取近缘石材槽：
// 安山岩 → 石砖 16 / 闪长岩 → 石英 38 / 花岗岩 → 砖 13，全 faces 单 tile）。三形几何沿用
// R59 blockGeoFor 出盒模式（isDecoShape 谓词扩展，零新增几何代码）；9 块实心进 EXT_SOLID
//（DECO_SHAPE_IDS 展开）、台阶半格顶面 0.5 进 EXT_TOP_HEIGHTS（blocktables R73 段）。
// 硬度对齐官方母石（Andesite/Diorite/Granite 均 1.5，三形继承材质硬度）。
const STONE_FAMILY_SHAPE_TILES: ReadonlyArray<readonly [number, string, string, readonly number[], number]> = [
  [STAIRS_ANDESITE, '安山岩楼梯', 'Andesite Stairs', sixTile61(16), 1.5],
  [SLAB_ANDESITE, '安山岩台阶', 'Andesite Slab', sixTile61(16), 1.5],
  [WALL_ANDESITE, '安山岩墙', 'Andesite Wall', sixTile61(16), 1.5],
  [STAIRS_DIORITE, '闪长岩楼梯', 'Diorite Stairs', sixTile61(38), 1.5],
  [SLAB_DIORITE, '闪长岩台阶', 'Diorite Slab', sixTile61(38), 1.5],
  [WALL_DIORITE, '闪长岩墙', 'Diorite Wall', sixTile61(38), 1.5],
  [STAIRS_GRANITE, '花岗岩楼梯', 'Granite Stairs', sixTile61(13), 1.5],
  [SLAB_GRANITE, '花岗岩台阶', 'Granite Slab', sixTile61(13), 1.5],
  [WALL_GRANITE, '花岗岩墙', 'Granite Wall', sixTile61(13), 1.5],
];
for (const [id, name, en, tiles, hard] of STONE_FAMILY_SHAPE_TILES) {
  BLOCKS[id] = { name, en, tiles: [...tiles], drop: id, hard };
}
// R77 建筑装饰 VII（ext 939-945）：瓷砖（石英砖语义）/海晶石楼梯/台阶/墙 ×2 材质 + 末地石砖整格。
// tile 全复用（图集 352 槽满，换装模式 R59/R61/R67/R73 先例）：瓷砖三形复用石英 38（白瓷砖语义，
// 全 faces 单 tile）；海晶石三形复用砂岩面序 [17,17,59,60,17,17]（顶/底带纹理的砂岩族同款）；
// 末地石砖复用末地石 349。三形几何沿用 R59 blockGeoFor 出盒模式（isDecoShape 谓词扩展，零新增
// 几何代码）；6 块三形实心进 EXT_SOLID（DECO_SHAPE_IDS 展开）、台阶半格顶面 0.5 进 EXT_TOP_HEIGHTS
//（blocktables R77 段）；末地石砖整格实心单独进 EXT_SOLID + blockGeoFor 整格盒体分支
//（isEndStoneBrick，R67_CUBE 同款）。硬度对齐官方母块（/w/Quartz 0.8 / /w/Prismarine 1.5 /
// /w/End_Stone_Bricks 3；三形继承材质硬度）。
const R77_SHAPE_TILES: ReadonlyArray<readonly [number, string, string, readonly number[], number]> = [
  [STAIRS_TILE, '石英砖楼梯', 'Quartz Bricks Stairs', sixTile61(38), 0.8],
  [SLAB_TILE, '石英砖台阶', 'Quartz Bricks Slab', sixTile61(38), 0.8],
  [WALL_TILE, '石英砖墙', 'Quartz Bricks Wall', sixTile61(38), 0.8],
  [STAIRS_PRISMARINE, '海晶石楼梯', 'Prismarine Stairs', [17, 17, 59, 60, 17, 17], 1.5],
  [SLAB_PRISMARINE, '海晶石台阶', 'Prismarine Slab', [17, 17, 59, 60, 17, 17], 1.5],
  [WALL_PRISMARINE, '海晶石墙', 'Prismarine Wall', [17, 17, 59, 60, 17, 17], 1.5],
];
for (const [id, name, en, tiles, hard] of R77_SHAPE_TILES) {
  BLOCKS[id] = { name, en, tiles: [...tiles], drop: id, hard };
}
// 末地石砖（945）：整格实心装饰（官方 End Stone Bricks）；tile 复用末地石 349，硬度 3（官方）。
BLOCKS[END_STONE_BRICKS] = { name: '末地石砖', en: 'End Stone Bricks', tiles: [349, 349, 349, 349, 349, 349], drop: END_STONE_BRICKS, hard: 3 };
/* —— 第10波 刷怪笼（u8 2003-2007）：整格实心 + 专用笼状贴图 tile 539（内容注册修复批由
 * 铁栏杆复用槽 93 迁出，见 atlas_capacity 修复批追列）。
 * 官方 Spawner 仅精准采集掉落本体（无精准不掉落 → drop 0 + mining.SILK_DROPS 自映射）；
 * 硬度 5、任意镐可采（mining.pickLevels level 1）。 */
for (const id of SPAWNER_IDS) BLOCKS[id] = {
  name: '刷怪笼', en: 'Monster Spawner',
  tiles: [TILE_SPAWNER, TILE_SPAWNER, TILE_SPAWNER, TILE_SPAWNER, TILE_SPAWNER, TILE_SPAWNER], drop: 0, hard: 5,
};
/* —— R83 下界深化（ext 2008-2047）：图集仅新占槽 703（灵魂火，灵魂火把/灵魂火共用）；
 * 其余 tile 全复用既有槽位（换装模式，见 blocktables R83 段号段注释与 alignment 账本）。 —— */
BLOCKS[NETHER_BRICKS] = { name: '下界砖块', en: 'Nether Bricks', tiles: sixR81(346), drop: NETHER_BRICKS, hard: 2 };
BLOCKS[RED_NETHER_BRICKS] = { name: '红色下界砖块', en: 'Red Nether Bricks', tiles: sixR81(42), drop: RED_NETHER_BRICKS, hard: 2 };
BLOCKS[CRACKED_NETHER_BRICKS] = { name: '裂纹下界砖块', en: 'Cracked Nether Bricks', tiles: sixR81(39), drop: CRACKED_NETHER_BRICKS, hard: 2 };
BLOCKS[CHISELED_NETHER_BRICKS] = { name: '錾制下界砖块', en: 'Chiseled Nether Bricks', tiles: sixR81(16), drop: CHISELED_NETHER_BRICKS, hard: 2 };
BLOCKS[NETHER_BRICK_STAIRS] = { name: '下界砖楼梯', en: 'Nether Brick Stairs', tiles: sixR81(346), drop: NETHER_BRICK_STAIRS, hard: 2 };
BLOCKS[NETHER_BRICK_SLAB] = { name: '下界砖台阶', en: 'Nether Brick Slab', tiles: sixR81(346), drop: NETHER_BRICK_SLAB, hard: 2 };
BLOCKS[NETHER_QUARTZ_ORE] = { name: '下界石英矿石', en: 'Nether Quartz Ore', tiles: sixR81(38), drop: NETHER_QUARTZ_ORE, hard: 3 };
BLOCKS[NETHER_GOLD_ORE] = { name: '下界金矿石', en: 'Nether Gold Ore', tiles: sixR81(52), drop: NETHER_GOLD_ORE, hard: 3 };
BLOCKS[SOUL_SOIL] = { name: '灵魂土', en: 'Soul Soil', tiles: sixR81(2), drop: SOUL_SOIL, hard: 0.5 };
BLOCKS[CRYING_OBSIDIAN] = { name: '哭泣的黑曜石', en: 'Crying Obsidian', tiles: sixR81(348), drop: CRYING_OBSIDIAN, hard: 50 };
BLOCKS[GILDED_BLACKSTONE] = { name: '鎏金黑石', en: 'Gilded Blackstone', tiles: sixR81(52), drop: GILDED_BLACKSTONE, hard: 1.5 };
BLOCKS[respawnAnchorOf(0)] = { name: '重生锚', en: 'Respawn Anchor', tiles: sixR81(39), drop: RESPAWN_ANCHOR_BASE, hard: 50 };
for (let c = 1; c <= 4; c++) BLOCKS[respawnAnchorOf(c)] = {
  name: '重生锚', en: 'Respawn Anchor', tiles: sixR81(13), drop: RESPAWN_ANCHOR_BASE, hard: 50,
};
BLOCKS[SOUL_TORCH] = { name: '灵魂火把', en: 'Soul Torch', tiles: sixR81(703), drop: SOUL_TORCH, hard: 0 };
BLOCKS[SOUL_TORCH_PX] = { name: '灵魂火把', en: 'Soul Torch', tiles: sixR81(703), drop: SOUL_TORCH, hard: 0 };
BLOCKS[SOUL_TORCH_NX] = { name: '灵魂火把', en: 'Soul Torch', tiles: sixR81(703), drop: SOUL_TORCH, hard: 0 };
BLOCKS[SOUL_TORCH_PZ] = { name: '灵魂火把', en: 'Soul Torch', tiles: sixR81(703), drop: SOUL_TORCH, hard: 0 };
BLOCKS[SOUL_TORCH_NZ] = { name: '灵魂火把', en: 'Soul Torch', tiles: sixR81(703), drop: SOUL_TORCH, hard: 0 };
BLOCKS[SOUL_LANTERN] = { name: '灵魂灯笼', en: 'Soul Lantern', tiles: sixR81(177), drop: SOUL_LANTERN, hard: 3.5 };
BLOCKS[SOUL_FIRE] = { name: '灵魂火', en: 'Soul Fire', tiles: sixR81(703), drop: 0, hard: 0 };
BLOCKS[CRIMSON_STEM] = { name: '绯红菌柄', en: 'Crimson Stem', tiles: sixR81(491), drop: CRIMSON_STEM, hard: 2 };
BLOCKS[WARPED_STEM] = { name: '诡异菌柄', en: 'Warped Stem', tiles: sixR81(491), drop: WARPED_STEM, hard: 2 };
BLOCKS[CRIMSON_FUNGUS] = { name: '绯红菌', en: 'Crimson Fungus', tiles: sixR81(386), drop: IT_CRIMSON_FUNGUS, hard: 0 };
BLOCKS[WARPED_FUNGUS] = { name: '诡异菌', en: 'Warped Fungus', tiles: sixR81(387), drop: IT_WARPED_FUNGUS, hard: 0 };
BLOCKS[TWISTING_VINES] = { name: '缠怨藤', en: 'Twisting Vines', tiles: sixR81(386), drop: TWISTING_VINES, hard: 0 };
BLOCKS[WEEPING_VINES] = { name: '垂泪藤', en: 'Weeping Vines', tiles: sixR81(387), drop: WEEPING_VINES, hard: 0 };
BLOCKS[NETHER_SPROUTS] = { name: '下界苗', en: 'Nether Sprouts', tiles: sixR81(20), drop: NETHER_SPROUTS, hard: 0 };
BLOCKS[CRIMSON_ROOTS] = { name: '绯红菌索', en: 'Crimson Roots', tiles: sixR81(386), drop: CRIMSON_ROOTS, hard: 0 };
BLOCKS[WARPED_ROOTS] = { name: '诡异菌索', en: 'Warped Roots', tiles: sixR81(387), drop: WARPED_ROOTS, hard: 0 };
for (let s = 0; s <= NETHER_WART_MAX_STAGE; s++) BLOCKS[netherWartOfStage(s)] = {
  name: '下界疣', en: 'Nether Wart',
  tiles: sixR81(s >= 3 ? 386 : s >= 2 ? 42 : 42), drop: 0, hard: 0,
};
BLOCKS[POLISHED_BASALT] = { name: '磨制玄武岩', en: 'Polished Basalt', tiles: sixR81(3), drop: POLISHED_BASALT, hard: 1.25 };
BLOCKS[SMOOTH_BASALT] = { name: '平滑玄武岩', en: 'Smooth Basalt', tiles: sixR81(3), drop: SMOOTH_BASALT, hard: 1.25 };
BLOCKS[MAGMA_BLOCK] = { name: '岩浆块', en: 'Magma Block', tiles: sixR81(51), drop: MAGMA_BLOCK, hard: 0.5 };
/* —— 第15波（ext 1610-1699）：交互方块与生长系。图集零新槽（704 满）——tile 全复用：
 * 梯子/告示牌/悬挂牌/木桶/制箭台 = 木板 10（木族近缘）；高炉 = 熔炉面序 48/49/50；
 * 切石机 = 石头 3 + 铁块 35；紫水晶母岩/芽/簇 = 紫水晶块 174；滴水石/石锥 = 石头 3。 —— */
const sixW15 = (t: number): number[] => [t, t, t, t, t, t];
for (let f = 2; f <= 5; f++) BLOCKS[ladderId(f)] = { name: '梯子', en: 'Ladder', tiles: sixW15(510), drop: LADDER_BASE, hard: 0.4 };
BLOCKS[SIGN_STAND] = { name: '告示牌', en: 'Sign', tiles: sixW15(511), drop: SIGN_STAND, hard: 1 };
for (let f = 2; f <= 5; f++) BLOCKS[signWallId(f)] = { name: '告示牌', en: 'Sign', tiles: sixW15(511), drop: SIGN_STAND, hard: 1 };
BLOCKS[HANGING_SIGN_CEIL] = { name: '悬挂式告示牌', en: 'Hanging Sign', tiles: sixW15(512), drop: HANGING_SIGN_CEIL, hard: 1 };
for (let f = 2; f <= 5; f++) BLOCKS[hangingSignWallId(f)] = { name: '悬挂式告示牌', en: 'Hanging Sign', tiles: sixW15(512), drop: HANGING_SIGN_CEIL, hard: 1 };
// 上半台阶 38 材质：tiles/drop/hard 全部继承底台阶（掉落统一回底台阶物品，官方单物品语义）。
for (let i = 0; i < SLAB_BOTTOM_IDS.length; i++) {
  const base = SLAB_BOTTOM_IDS[i]!;
  const def = BLOCKS[base];
  BLOCKS[TOP_SLAB_BASE + i] = {
    name: def?.name ?? '台阶', en: def?.en ?? 'Slab',
    tiles: [...(def?.tiles ?? [3, 3, 3, 3, 3, 3])],
    drop: base, hard: def?.hard ?? 2,
  };
}
BLOCKS[BARREL] = { name: '木桶', en: 'Barrel', tiles: [513, 513, 514, 514, 513, 513], drop: BARREL, hard: 2.5 };
BLOCKS[BLAST_FURNACE] = { name: '高炉', en: 'Blast Furnace', tiles: [516, 516, 517, 517, 515, 516], drop: BLAST_FURNACE, hard: 3.5 };
BLOCKS[STONECUTTER] = { name: '切石机', en: 'Stonecutter', tiles: [519, 519, 518, 518, 519, 519], drop: STONECUTTER, hard: 3.5 };
BLOCKS[FLETCHING_TABLE] = { name: '制箭台', en: 'Fletching Table', tiles: [521, 521, 520, 520, 521, 521], drop: FLETCHING_TABLE, hard: 2.5 };
BLOCKS[BUDDING_AMETHYST] = { name: '紫水晶母岩', en: 'Budding Amethyst', tiles: sixW15(522), drop: 0, hard: 1.5 };
for (let st = 0; st < AMETHYST_STAGES; st++) {
  const name = st === 3 ? '紫水晶簇' : ['紫水晶小芽', '紫水晶中芽', '紫水晶大芽'][st]!;
  const en = st === 3 ? 'Amethyst Cluster' : ['Small Amethyst Bud', 'Medium Amethyst Bud', 'Large Amethyst Bud'][st]!;
  for (let face = 0; face < AMETHYST_FACES; face++) BLOCKS[amethystBudId(face, st)] = {
    name, en, tiles: sixW15(523 + st), drop: 0, hard: 1.5,
  };
}
BLOCKS[DRIPSTONE_BLOCK] = { name: '滴水石块', en: 'Dripstone Block', tiles: sixW15(527), drop: DRIPSTONE_BLOCK, hard: 1.5 };
for (let o = 0; o < 2; o++) for (let th = 0; th < 4; th++) BLOCKS[dripstonePointId(o, th)] = {
  name: '滴水石锥', en: 'Pointed Dripstone', tiles: sixW15(528), drop: DRIPSTONE_ITEM, hard: 1.5,
};
/* —— 第12波（末地深化）：末地烛 / 末影箱 / 紫颂花 / 末地折跃门 ——
 * 图集新槽 597/598/599（第0波扩容后的空闲段 [510,600) 内取号，账本见 atlas_capacity 第12波追列）：
 *   597 末地烛（透明底白杆；十字面渲染）/ 598 末影箱 / 599 紫颂花。
 *   末地折跃门复用末地传送门 tile 350（同族门体语义，零新槽）。
 * 末地烛在 END 会话外也按白杆显示；末地城的「末地烛」仍为 GLOWSTONE 承载换装（既有 R53 口径），
 * 两处视觉都指向灯笼 177 系白色发光件——不冲突（本波末地烛是正式可放置方块）。 */
const sixEnd = (t: number): number[] => [t, t, t, t, t, t];
BLOCKS[END_ROD] = { name: '末地烛', en: 'End Rod', tiles: sixEnd(597), drop: END_ROD, hard: 0 };
BLOCKS[ENDER_CHEST] = { name: '末影箱', en: 'Ender Chest', tiles: sixEnd(598), drop: ENDER_CHEST, hard: 22.5 };
BLOCKS[CHORUS_FLOWER] = { name: '紫颂花', en: 'Chorus Flower', tiles: sixEnd(599), drop: CHORUS_FLOWER, hard: 0.4 };
BLOCKS[END_GATEWAY] = { name: '末地折跃门', en: 'End Gateway', tiles: sixEnd(350), drop: 0, hard: Infinity };
// R48 下界承载块换装：u8 号段已满，下界地形以 STONE(3) 承载网格/光照/碰撞语义
// （worldgen.genNetherTerrain 落格 STONE）。下界会话把承载块的外观/名称/掉落换装为下界岩，
// 使地表视觉与采集语义一致（挖出下界岩物品、放回 ext 842 同外观）。内核 UV 表在 loadKernel
// 时从 BLOCKS 取 tiles——本覆盖在 blocks.ts 模块作用域求值，先于 main.ts 的 initWasm。
// 非下界会话零影响（自然世界 autotest / 契约 / drift 全按原生 STONE 断言）。
// 边界：换装后下界会话内放置/选取的「石头」即下界岩外观；承载块(ext 语义的 842 反之)——
// 红石传导沿用 u8 路径（OPAQUE 表不变），ext 842 不参与红石传导（ext 既有边界）。
if (NETHER_WORLD) {
  BLOCKS[STONE] = { name: '下界岩', en: 'Netherrack', tiles: [346, 346, 346, 346, 346, 346], drop: NETHERRACK, hard: 0.4 };
}
// R52 末地承载块换装：genChunkData END 分支以 STONE 承载末地石网格语义（worldgen.genEndTerrain）、
// 以 TALL_GRASS 承载紫颂植物十字面植物语义（isPlant cross 路径 + 非碰撞）。末地会话把两个承载块的
// 外观/名称/掉落换装为末地石 / 紫颂植物（挖出末地石物品 ext 845、紫颂果 IT_CHORUS_FRUIT）。
// R53 追加两组承载换装（末地城，同模式）：SANDSTONE 承载紫珀塔楼（换装紫珀外观/掉落 ext 849）、
// GLOWSTONE 承载末地烛（换装灯笼 tile 177 外观/掉落 LANTERN——EMISSION 表按 u8 GLOWSTONE id
// 计值不变，末地城烛保有光源语义；LANTERN 替代方案落地口径：不新增 ext 850）。
// 非末地会话零影响（自然/奇观/下界 autotest / 契约 / drift 全按原生表断言）。
if (END_WORLD) {
  BLOCKS[STONE] = { name: '末地石', en: 'End Stone', tiles: [349, 349, 349, 349, 349, 349], drop: END_STONE, hard: 3 };
  BLOCKS[TALL_GRASS] = { name: '紫颂植物', en: 'Chorus Plant', tiles: [351, 351, 351, 351, 351, 351], drop: IT_CHORUS_FRUIT, hard: 0.05 };
  BLOCKS[SANDSTONE] = { name: '紫珀块', en: 'Purpur Block', tiles: [92, 92, 92, 92, 92, 92], drop: PURPUR, hard: 1.5 };
  BLOCKS[GLOWSTONE] = { name: '末地烛', en: 'End Candle', tiles: [177, 177, 177, 177, 177, 177], drop: LANTERN, hard: 0.5 };
}
// —— 农业方块（贴图：47 耕地侧 / 62 干顶 / 63 湿顶 / 2 底；小麦各阶段共用贴图 30）——
// 耕地湿度 0-7 由 ID 编码（FARMLAND..FARM LAND_M7）；官方：破坏掉泥土（即使精准采集），干枯/踩踏退化为泥土。
for (let m = 0; m <= 7; m++) {
  BLOCKS[FARMLAND + m] = {
    name: m === 0 ? '耕地' : '耕地', en: m === 0 ? 'Farmland' : 'Farmland',
    tiles: [47, 47, m === 0 ? 62 : 63, 2, 47, 47], drop: DIRT, hard: 0.6,
  };
}
// 小麦生长阶段 0-6（阶段 7 = 既有 WHEAT(28)）；作物为十字面，硬 0.05，掉落由 cropDrops 决定。
for (let s = 0; s <= 6; s++) {
  BLOCKS[WHEAT_S0 + s] = {
    name: '小麦', en: 'Wheat', tiles: [30, 30, 30, 30, 30, 30], drop: 0, hard: 0.05,
  };
}
// 胡萝卜（贴图 64-67）/ 马铃薯（68-71）：官方 8 个 age 只有 4 个外观阶段（age 0-1 / 2-3 / 4-6 / 7）。
const cropTileOf = (base: number, stage: number): number => base + (stage <= 1 ? 0 : stage <= 3 ? 1 : stage <= 6 ? 2 : 3);
for (let s = 0; s <= 7; s++) {
  BLOCKS[CARROT_S0 + s] = {
    name: '胡萝卜', en: 'Carrots', tiles: Array(6).fill(cropTileOf(64, s)), drop: 0, hard: 0.05,
  };
  BLOCKS[POTATO_S0 + s] = {
    name: '马铃薯', en: 'Potatoes', tiles: Array(6).fill(cropTileOf(68, s)), drop: 0, hard: 0.05,
  };
}
// 甜菜根：官方就 4 个 age（无 8-age 历史），每 age 一张贴图（105-108）。
for (let s = 0; s <= 3; s++) {
  BLOCKS[BEETROOT_S0 + s] = {
    name: '甜菜根', en: 'Beetroots', tiles: Array(6).fill(105 + s), drop: 0, hard: 0.05,
  };
}
// 西瓜茎（111-114）/ 南瓜茎（115-118）：8 个 age 只有 4 个外观阶段（同胡萝卜/马铃薯惯例）。
for (let s = 0; s <= 7; s++) {
  BLOCKS[MELON_STEM0 + s] = {
    name: '西瓜茎', en: 'Melon Stem', tiles: Array(6).fill(cropTileOf(111, s)), drop: 0, hard: 0.05,
  };
  BLOCKS[PUMPKIN_STEM0 + s] = {
    name: '南瓜茎', en: 'Pumpkin Stem', tiles: Array(6).fill(cropTileOf(115, s)), drop: 0, hard: 0.05,
  };
}
// Day8 西瓜（实心方块；甘蔗/甜菜根/茎为十字植物，不入 OPAQUE）
// 第0波：位宽 256 → KERNEL_ID_COUNT（区块存储 u16 后按 16 位 ID 全域索引；整格 ext 块见 EXT_GRID_IDS）
export const OPAQUE = new Array(KERNEL_ID_COUNT).fill(0);
// R82（第4波）整格段 66 块：混凝土/粉末/木材族/珊瑚块/海绵/雕刻南瓜/南瓜灯（注释不入数组内——table_drift 静态切分）
for (const id of [GRASS, DIRT, STONE, LOG, LEAVES, SAND, BEDROCK, PLANKS, COBBLE, BRICKS, GLOWSTONE, GRAVEL, STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE, SNOW, GRASS_SWAMP, GRASS_JUNGLE, ICE, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, QUARTZ, OBSIDIAN, BOOKSHELF, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, BED, FURNACE, FURNACE_PX, FURNACE_NX, FURNACE_NZ, LAVA, GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK, CHEST_PX, CHEST_NX, CHEST_NZ, FURNACE_LIT, FURNACE_LIT_PX, FURNACE_LIT_NX, FURNACE_LIT_NZ, BED_HEAD, BED_HEAD_PX, BED_HEAD_NX, BED_HEAD_NZ, BED_PX, BED_NX, BED_NZ, ENCHANTING_TABLE, ANVIL, GRINDSTONE, LAPIS_ORE, LAPIS_BLOCK, REDSTONE_ORE, CRAFTING_TABLE,
  WOOL_ORANGE, WOOL_YELLOW, WOOL_LIME, WOOL_GREEN, WOOL_CYAN, WOOL_LIGHT_BLUE, WOOL_PURPLE, WOOL_MAGENTA, WOOL_PINK, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, WOOL_LIGHT_GRAY,
  FARMLAND, FARMLAND_M1, FARMLAND_M2, FARMLAND_M3, FARMLAND_M4, FARMLAND_M5, FARMLAND_M6, FARMLAND_M7,
  MELON, RS_LAMP, RS_LAMP_LIT, NOTE_BLOCK, JUKEBOX, TNT, BREWING_STAND, REDSTONE_BLOCK,
  DISPENSER, DROPPER, HOPPER, OBSERVER, OBSERVER_ON,
  AMETHYST_BLOCK, ANCIENT_DEBRIS_BLOCK, SLIME_BLOCK, HONEY_BLOCK, NETHERRACK, END_STONE, PURPUR, END_STONE_BRICKS,
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS, SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, CACTUS,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, HAY_BLOCK,
  CONDUIT,
  ...R82_GRID_IDS,
  ...W7_GRID_IDS,
  ...GEO_CUBE_IDS,
  ...COPPER_GRID_IDS,
  ...CRAFTER_IDS,
  ...W15_GRID_IDS,
  ENDER_CHEST,
  ...SPAWNER_IDS,
  ...NETHER_R83_GRID_IDS,
  POWDER_SNOW, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, ...W17_GRID_IDS, ...W19_GRID_IDS]) OPAQUE[id] = 1; // R83：下界整格段（2008-2047 立方体成员） // 第12波：末影箱整格不透明（末地烛/紫颂花/折跃门为非立方件） // 合成器 8 // 音符盒/唱片机 + TNT/酿造台（批 F）+ 发射器/投掷器/漏斗/观察者（R15）+ 第0波整格 ext 块（EXT_GRID）+ R81 地质本体 33 块 + R82 整格段 // 第16波：细雪/可疑沙/可疑砾（火焰为十字面）
for (const id of SPAWNER_IDS) OPAQUE[id] = 1; // 第10波：刷怪笼 5 型（整格不透明）
export const SOLID = OPAQUE.slice();
SOLID[LAVA] = 0; // 熔岩是流体，可以进入并受伤
SOLID[GLASS] = 1; // 玻璃透明但可碰撞
SOLID[POWDER_SNOW] = 0; // 第16波：细雪非实心（实体下陷；EXT_SOLID 亦未收录）
SOLID[FIRE_BLOCK] = 0; // 第16波：火焰非实心（十字面可穿过）
/* 十字/柱状植物集合（内容注册纪律：谓词单点表）。
 * 旧实现是每次调用展开的 if 链（isPlant 被 mesher/inventory/world 热路径逐格调用）；
 * 现于模块初始化时按同一谓词扫描 u16 ID 全域一次，运行期 O(1) Set 查询。
 * 新植物只允许改这张表的构建谓词，不得在调用点另开分支。 */
export const PLANT_SET: ReadonlySet<number> = (() => {
  const set = new Set<number>();
  for (let t = 0; t < KERNEL_ID_COUNT; t++) {
    if (t === TALL_GRASS || t === DANDELION || t === POPPY || t === ALLIUM || t === CORNFLOWER || t === AZURE_BLUET || t === OXEYE_DAISY || t === SUGAR_CANE || isCrop(t)
      || isMushroomPlant(t) || isKelp(t) || isCocoa(t) || isBamboo(t) || isGlowVine(t) || isW9Plant(t) || isR83Plant(t)
      || isEndRod(t) || isChorusFlower(t) || isFireBlock(t)) set.add(t);
  }
  return set;
})();
// R85：ext 植物（十字面/柱状/挂藤） // 第9波：火把花/瓶子草（十字面） // R83 下界十字植物
// 第12波：末地烛（十字面发光件）/ 紫颂花 // 第16波：火焰（十字面）
export const isPlant = (t: number): boolean => PLANT_SET.has(t);
/** R85：依附型 ext 植物（支撑破坏时级联移除；world.setBlock AIR 分支调用 attachedPlantSupportOk）。
 *  R83：下界植物同通道（名字保留历史导出名，契约与 world 消费方零改动）。 */
export const isWave7AttachedPlant = (t: number): boolean =>
  isMushroomPlant(t) || isKelp(t) || isCocoa(t) || isBamboo(t) || isGlowVine(t) || isW9Plant(t) || isR83AttachedPlant(t)
  || isChorusFlower(t); // 第12波：紫颂花（ext 花支撑消失时级联移除，避免悬空花）
/** R85 可可果可附着原木：R82 六木材族原木 / 橡木 / 樱木 / R39 世界族原木 806-817（(t-806)%3===0）。 */
export function isCocoaLog(t: number): boolean {
  return t === LOG || t === CHERRY_LOG || isWoodLog(t) || (t >= 806 && t <= 817 && (t - 806) % 3 === 0);
}
/** 实心支撑（u8 SOLID + ext EXT_SOLID）。 */
const supportSolid = (t: number): boolean => t > 255 ? EXT_SOLID.has(t) : SOLID[t] === 1;
/** R85 依附植物支撑判定（纯函数，get 注入；world.setBlock / 契约共用）。
 *  - 蘑菇/竹/海带：下方实心（竹子允许叠在同族上；海带允许叠在海带上）；
 *  - 洞穴藤蔓：上方实心或藤蔓；
 *  - 可可果：附着面背侧为原木（face 编码在 ID 内）。 */
export function attachedPlantSupportOk(
  get: (x: number, y: number, z: number) => number, x: number, y: number, z: number, t: number,
): boolean {
  if (isMushroomPlant(t) || isBamboo(t) || isKelp(t) || isW9Plant(t)) {
    const below = get(x, y - 1, z);
    if (isBamboo(t) && (below === BAMBOO || below === BAMBOO_SHOOT)) return true;
    if (isKelp(t) && below === KELP) return true;
    return supportSolid(below);
  }
  if (isChorusFlower(t)) {
    // 第12波：紫颂花可长在紫颂植株顶端或实心方块（末地石承载为 STONE/END_STONE）上
    const below = get(x, y - 1, z);
    return below === CHORUS_PLANT || supportSolid(below);
  }
  if (isGlowVine(t)) {
    const above = get(x, y + 1, z);
    return supportSolid(above) || isGlowVine(above);
  }
  // R83 下界植物支撑：
  //  - 灵魂火：下方必须是灵魂沙/灵魂土（官方 Soul Fire 只在 soul soil/soul sand 上燃烧）；
  //  - 下界疣：下方灵魂沙（官方 Nether Wart 只种在 soul sand）；
  //  - 垂泪藤：上方实心或垂泪藤；缠怨藤/菌/菌索/苗：下方实心（菌岩/灵魂土/下界岩均为 EXT_SOLID）。
  if (t === SOUL_FIRE) {
    const below = get(x, y - 1, z);
    return below === SOUL_SAND || below === SOUL_SOIL;
  }
  if (isNetherWartPlant(t)) return get(x, y - 1, z) === SOUL_SAND;
  if (t === WEEPING_VINES) {
    const above = get(x, y + 1, z);
    return supportSolid(above) || above === WEEPING_VINES;
  }
  if (t === TWISTING_VINES) {
    const below = get(x, y - 1, z);
    return supportSolid(below) || below === TWISTING_VINES;
  }
  if (isR83Plant(t)) return supportSolid(get(x, y - 1, z));
  if (isCocoa(t)) {
    const face = cocoaFaceOf(t);
    const [dx, dz] = COCOA_DIRS[face] ?? COCOA_DIRS[0]!;
    return isCocoaLog(get(x - dx, y, z - dz));
  }
  return true;
}
/** 第15波：依附型非植物件（梯子/墙面告示牌/悬挂牌/滴水石锥）——world.setBlock 破坏级联共用。
 *  与 isWave7AttachedPlant 分立：作物 tick 不消费此表，避免把石锥/牌当植物生长。 */
export const isW15Attached = (t: number): boolean =>
  isLadder(t) || isSignStand(t) || isSignWall(t) || isHangingSignCeil(t) || isHangingSignWall(t) || isPointedDripstone(t);
/** 第15波依附支撑判定（纯函数，get 注入；world / 契约共用）。 */
export function w15SupportOk(
  get: (x: number, y: number, z: number) => number, x: number, y: number, z: number, t: number,
): boolean {
  const faceSupport = (face: number): boolean => {
    if (face < 2) return false;
    const [dx, dz] = RS_TORCH_WALL_DIRS[face - 2]!;
    return supportSolid(get(x + dx, y, z + dz));
  };
  if (isLadder(t)) return faceSupport(ladderFaceOf(t));
  if (isSignStand(t)) return supportSolid(get(x, y - 1, z));
  if (isSignWall(t)) return faceSupport(signWallFaceOf(t));
  if (isHangingSignCeil(t)) return supportSolid(get(x, y + 1, z));
  if (isHangingSignWall(t)) return faceSupport(hangingSignWallFaceOf(t));
  if (isPointedDripstone(t)) {
    const above = get(x, y + 1, z), below = get(x, y - 1, z);
    if (dripstoneOrientOf(t) === 0) return supportSolid(above) || (isPointedDripstone(above) && dripstoneOrientOf(above) === 0);
    return supportSolid(below) || (isPointedDripstone(below) && dripstoneOrientOf(below) === 1);
  }
  return true;
}
/** 染料 → 羊毛方块（官方 16 色；白=骨粉、蓝=IT_DYE_BLUE）。Day9 染羊毛用。 */
export const WOOL_OF_DYE: Record<number, number> = {
  [IT_BONE_MEAL]: WOOL_WHITE, [IT_DYE_RED]: WOOL_RED, [IT_DYE_BLUE]: WOOL_BLUE,
  [IT_DYE_ORANGE]: WOOL_ORANGE, [IT_DYE_YELLOW]: WOOL_YELLOW, [IT_DYE_LIME]: WOOL_LIME,
  [IT_DYE_GREEN]: WOOL_GREEN, [IT_DYE_CYAN]: WOOL_CYAN, [IT_DYE_LIGHT_BLUE]: WOOL_LIGHT_BLUE,
  [IT_DYE_PURPLE]: WOOL_PURPLE, [IT_DYE_MAGENTA]: WOOL_MAGENTA, [IT_DYE_PINK]: WOOL_PINK,
  [IT_DYE_BROWN]: WOOL_BROWN, [IT_DYE_BLACK]: WOOL_BLACK, [IT_DYE_GRAY]: WOOL_GRAY, [IT_DYE_LIGHT_GRAY]: WOOL_LIGHT_GRAY,
};
/** R86：16 色羊毛方块 id 集合（O(1) 判定；羊驼地毯以羊毛块近似官方 carpet，见 interaction）。 */
export const WOOL_BLOCK_IDS: ReadonlySet<number> = new Set<number>([
  WOOL_WHITE, WOOL_ORANGE, WOOL_MAGENTA, WOOL_LIGHT_BLUE, WOOL_YELLOW, WOOL_LIME, WOOL_PINK, WOOL_GRAY,
  WOOL_LIGHT_GRAY, WOOL_CYAN, WOOL_PURPLE, WOOL_BLUE, WOOL_BROWN, WOOL_GREEN, WOOL_RED, WOOL_BLACK,
]);
export const isWoolBlock = (t: number): boolean => WOOL_BLOCK_IDS.has(t);
/** 羊毛方块 → 16 色序号（0 白 … 15 黑；非羊毛 -1）。羊驼地毯染色走同一个色序。 */
const WOOL_COLOR_INDEX: ReadonlyMap<number, number> = new Map<number, number>(
  [WOOL_WHITE, WOOL_ORANGE, WOOL_MAGENTA, WOOL_LIGHT_BLUE, WOOL_YELLOW, WOOL_LIME, WOOL_PINK, WOOL_GRAY,
    WOOL_LIGHT_GRAY, WOOL_CYAN, WOOL_PURPLE, WOOL_BLUE, WOOL_BROWN, WOOL_GREEN, WOOL_RED, WOOL_BLACK]
    .map((id, i) => [id, i] as const),
);
export const woolColorIndexOfBlock = (t: number): number => WOOL_COLOR_INDEX.get(t) ?? -1;
/** 16 色序号 → 羊毛方块 id（越界收敛到白）。羊驼地毯存档恢复用。 */
const WOOL_BLOCK_BY_INDEX: readonly number[] = [WOOL_WHITE, WOOL_ORANGE, WOOL_MAGENTA, WOOL_LIGHT_BLUE, WOOL_YELLOW, WOOL_LIME, WOOL_PINK, WOOL_GRAY,
  WOOL_LIGHT_GRAY, WOOL_CYAN, WOOL_PURPLE, WOOL_BLUE, WOOL_BROWN, WOOL_GREEN, WOOL_RED, WOOL_BLACK];
export const woolBlockOfColorIndex = (i: number): number => WOOL_BLOCK_BY_INDEX[i >= 0 && i < 16 ? i : 0]!;
/** 花 → 染料（官方；玉米花→蓝、绛紫花→品红、两种白花→淡灰）。 */
export const DYE_OF_FLOWER: Record<number, number> = {
  [POPPY]: IT_DYE_RED, [DANDELION]: IT_DYE_YELLOW, [ALLIUM]: IT_DYE_MAGENTA,
  [CORNFLOWER]: IT_DYE_BLUE, [AZURE_BLUET]: IT_DYE_LIGHT_GRAY, [OXEYE_DAISY]: IT_DYE_LIGHT_GRAY,
};
/** 染料调和（官方 Dye 二次配方：shapeless 1+1；键 = 排序后的「a,b」）。 */
export const DYE_MIXES: Record<string, number> = {
  'red,yellow': IT_DYE_ORANGE, 'blue,white': IT_DYE_LIGHT_BLUE, 'blue,green': IT_DYE_CYAN,
  'red,white': IT_DYE_PINK, 'green,white': IT_DYE_LIME, 'blue,red': IT_DYE_PURPLE,
  'purple,pink': IT_DYE_MAGENTA, 'black,white': IT_DYE_GRAY, 'gray,white': IT_DYE_LIGHT_GRAY,
};
export const BLOCK_EN: Record<number, string> = { [GRASS]: 'Grass Block', [DIRT]: 'Dirt', [STONE]: 'Stone', [LOG]: 'Oak Log', [LEAVES]: 'Oak Leaves', [WATER]: 'Water', [SAND]: 'Sand', [BEDROCK]: 'Bedrock', [PLANKS]: 'Oak Planks', [COBBLE]: 'Cobblestone', [GLASS]: 'Glass', [BRICKS]: 'Bricks', [GLOWSTONE]: 'Glowstone', [GRAVEL]: 'Gravel', [STONE_BRICKS]: 'Stone Bricks', [SANDSTONE]: 'Sandstone', [COAL_ORE]: 'Coal Ore', [IRON_ORE]: 'Iron Ore', [DIAMOND_ORE]: 'Diamond Ore', [TALL_GRASS]: 'Tall Grass', [DANDELION]: 'Dandelion', [POPPY]: 'Poppy', [CANDLE]: 'Candle', [SNOW]: 'Snow Block', [SNOW_LAYER]: 'Snow', [TNT]: 'TNT', [COBWEB]: 'Cobweb', [BREWING_STAND]: 'Brewing Stand', [DOOR_WOOD]: 'Oak Door', [DOOR_WOOD_OPEN]: 'Oak Door', [DOOR_IRON]: 'Iron Door', [DOOR_IRON_OPEN]: 'Iron Door', [GRASS_SWAMP]: 'Swamp Grass', [GRASS_JUNGLE]: 'Jungle Grass', [ICE]: 'Ice', [WHEAT]: 'Wheat', [CHEST]: 'Chest', [MOSS_COBBLE]: 'Mossy Cobblestone', [IRON_BLOCK]: 'Block of Iron', [GOLD_BLOCK]: 'Block of Gold', [DIAMOND_BLOCK]: 'Block of Diamond', [QUARTZ]: 'Quartz Block', [OBSIDIAN]: 'Obsidian', [BOOKSHELF]: 'Bookshelf', [WOOL_WHITE]: 'White Wool', [WOOL_RED]: 'Red Wool', [WOOL_BLUE]: 'Blue Wool', [PUMPKIN]: 'Pumpkin', [TORCH]: 'Torch', [TORCH_PX]: 'Torch', [TORCH_NX]: 'Torch', [TORCH_PZ]: 'Torch', [TORCH_NZ]: 'Torch', [BED]: 'Bed', [FURNACE]: 'Furnace', [LAVA]: 'Lava', [GOLD_ORE]: 'Gold Ore', [COPPER_ORE]: 'Copper Ore', [EMERALD_ORE]: 'Emerald Ore', [COPPER_BLOCK]: 'Block of Copper', [EMERALD_BLOCK]: 'Block of Emerald', [ENCHANTING_TABLE]: 'Enchanting Table', [ANVIL]: 'Anvil', [GRINDSTONE]: 'Grindstone', [LAPIS_ORE]: 'Lapis Lazuli Ore', [LAPIS_BLOCK]: 'Block of Lapis', [CRAFTING_TABLE]: 'Crafting Table',
  [ALLIUM]: 'Allium', [CORNFLOWER]: 'Cornflower', [AZURE_BLUET]: 'Azure Bluet', [OXEYE_DAISY]: 'Oxeye Daisy',
  [SUGAR_CANE]: 'Sugar Cane', [MELON]: 'Melon', [BEETROOT_S0]: 'Beetroots', [BEETROOT_S1]: 'Beetroots', [BEETROOT_S2]: 'Beetroots', [BEETROOT_S3]: 'Beetroots',
  [MELON_STEM0]: 'Melon Stem', [MELON_STEM1]: 'Melon Stem', [MELON_STEM2]: 'Melon Stem', [MELON_STEM3]: 'Melon Stem',
  [MELON_STEM4]: 'Melon Stem', [MELON_STEM5]: 'Melon Stem', [MELON_STEM6]: 'Melon Stem', [MELON_STEM7]: 'Melon Stem',
  [PUMPKIN_STEM0]: 'Pumpkin Stem', [PUMPKIN_STEM1]: 'Pumpkin Stem', [PUMPKIN_STEM2]: 'Pumpkin Stem', [PUMPKIN_STEM3]: 'Pumpkin Stem',
  [PUMPKIN_STEM4]: 'Pumpkin Stem', [PUMPKIN_STEM5]: 'Pumpkin Stem', [PUMPKIN_STEM6]: 'Pumpkin Stem', [PUMPKIN_STEM7]: 'Pumpkin Stem',
  [WOOL_ORANGE]: 'Orange Wool', [WOOL_YELLOW]: 'Yellow Wool', [WOOL_LIME]: 'Lime Wool', [WOOL_GREEN]: 'Green Wool', [WOOL_CYAN]: 'Cyan Wool', [WOOL_LIGHT_BLUE]: 'Light Blue Wool', [WOOL_PURPLE]: 'Purple Wool', [WOOL_MAGENTA]: 'Magenta Wool', [WOOL_PINK]: 'Pink Wool', [WOOL_BROWN]: 'Brown Wool', [WOOL_BLACK]: 'Black Wool', [WOOL_GRAY]: 'Gray Wool', [WOOL_LIGHT_GRAY]: 'Light Gray Wool', [RS_WIRE]: 'Redstone Wire', [RS_TORCH]: 'Redstone Torch', [RS_TORCH_OFF]: 'Redstone Torch', [RS_LAMP]: 'Redstone Lamp', [RS_LAMP_LIT]: 'Redstone Lamp', [LEVER]: 'Lever', [LEVER_ON]: 'Lever', [BUTTON_WOOD]: 'Wooden Button', [BUTTON_WOOD_ON]: 'Wooden Button', [BUTTON_STONE]: 'Stone Button', [BUTTON_STONE_ON]: 'Stone Button' };
export function nameOf(id: number): string {
  const B = ITEMS[id] || BLOCKS[id];
  if (!B) return '?';
  if (lang === 'en') return B.en || BLOCK_EN[id] || B.name;
  return B.name;
}

/* ---- 光照参数：天空光 / 方块光（洪水填充） ----
 * 第0波：位宽随 KERNEL_ID_COUNT（u16 方块 ID 全域索引）。 */
export const EMISSION = new Array(KERNEL_ID_COUNT).fill(0);
EMISSION[GLOWSTONE] = 15;
EMISSION[CANDLE] = 3;
EMISSION[LAVA] = 15; // 熔岩自发光（15 级，与荧石同档）
EMISSION[TORCH] = EMISSION[TORCH_PX] = EMISSION[TORCH_NX] = EMISSION[TORCH_PZ] = EMISSION[TORCH_NZ] = 14; // 官方光照 14 级
// 燃烧中的熔炉：官方方块光 13 级（四种朝向共用）
EMISSION[FURNACE_LIT] = EMISSION[FURNACE_LIT_PX] = EMISSION[FURNACE_LIT_NX] = EMISSION[FURNACE_LIT_NZ] = 13;
// 红石火把：官方方块光 7 级；点亮红石灯：官方 15 级（熄灭为 0，换 ID 即换亮度）
EMISSION[RS_TORCH] = 7;
EMISSION[RS_LAMP_LIT] = 15;
// R81 蛙明灯 ×3 / 菌光体：官方亮度 15（/w/Froglight /w/Shroomlight）
EMISSION[FROGLIGHT_OCHRE] = EMISSION[FROGLIGHT_VERDANT] = EMISSION[FROGLIGHT_PEARLESCENT] = 15;
EMISSION[SHROOMLIGHT] = 15;
// R82 南瓜灯：官方亮度 15（/w/Jack_o%27Lantern）；染色蜡烛 ×16：官方亮度 3（同 u8 CANDLE）
EMISSION[JACK_O_LANTERN] = 15;
for (let i = 0; i < 16; i++) EMISSION[CANDLE_DYE_BASE + i] = 3;
EMISSION[CONDUIT] = 15; // 第6波 潮涌核心：官方亮度 15（激活与否均发光）
EMISSION[GLOW_VINE_BERRIES] = 14; // R85 洞穴藤蔓（有发光浆果）：官方亮度 14
// 第13波 红石火把墙面附着：点亮段 4 态亮度 7（同站立式；ext 旁表不参与 wasm 光照 BFS，表值供内核/远景兜底）
for (let i = 0; i < 4; i++) EMISSION[RS_TORCH_WALL_BASE + i] = 7;
// 第14波 铜灯：点亮态亮度 15（4 氧化阶段同亮度，官方 Copper Bulb；点亮段 1970-1973）
for (let i = 0; i < 4; i++) EMISSION[COPPER_BULB_LIT_BASE + i] = 15;
EMISSION[FIRE_BLOCK] = 15; // 第16波：火焰亮度 15（官方 /w/Fire；数据区主通道参与光照 BFS）
EMISSION[CAMPFIRE] = 15; // 第17波：点燃营火亮度 15（官方 /w/Campfire；熄灭态 1701 不发光）
// R83 下界深化：哭泣黑曜石/灵魂灯笼/灵魂火/灵魂火把亮度 10，岩浆块 3，重生锚已充能 15
EMISSION[CRYING_OBSIDIAN] = 10;
EMISSION[SOUL_LANTERN] = 10;
EMISSION[SOUL_FIRE] = 10;
EMISSION[SOUL_TORCH] = EMISSION[SOUL_TORCH_PX] = EMISSION[SOUL_TORCH_NX] = EMISSION[SOUL_TORCH_PZ] = EMISSION[SOUL_TORCH_NZ] = 10;
EMISSION[MAGMA_BLOCK] = 3;
// 重生锚已充能 1-4（2019 为零充能，不发光；2020-2023）；循环形式便于 table_drift 静态展开
for (let i = 0; i < 4; i++) EMISSION[RESPAWN_ANCHOR_LIT_BASE + i] = 15;
// 第12波：末地烛 14（/w/End_Rod）/ 末影箱 7（/w/Ender_Chest）——均在数据区主通道，原生参与光照 BFS
EMISSION[END_ROD] = 14;
EMISSION[ENDER_CHEST] = 7;
EMISSION[BEACON_BLOCK] = 15; // R92：信标真实方块光 15（官方 /w/Beacon Block light 15；旁表光源经 wave19_light.seedExtLights 注入 BFS）
export const lightBlocks = (t: number): boolean => OPAQUE[t] === 1 && !isLeavesBlock(t); // 树叶族透光（衰减）
export const lightExtra = (t: number): number => (t === WATER ? 2 : isLeavesBlock(t) ? 1 : 0);
export const LC_T = new Float32Array(16); // 光照等级 → 亮度曲线（0.8^(15-l)，与官方一致）
for (let i = 0; i < 16; i++) LC_T[i] = Math.pow(0.8, 15 - i);
