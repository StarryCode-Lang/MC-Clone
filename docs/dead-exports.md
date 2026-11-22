# 零引用导出清单（自动生成）

> 生成命令：`node tools/unused_exports.mjs --md docs/dead-exports.md`。
> 口径与局限见文件末尾「扫描口径」，或 `node tools/unused_exports.mjs --json`。

## 一、总数

- 扫描范围：src / test / tools 全部 .ts/.mjs/.js；声明来源：`src/**/*.ts`。
- 导出总数：**4232**（174 个文件）。
- 外部引用为 0 的导出：**383**（动态钩子 10 + 仅自用 362 + 真死 11）。
- 另有 **436** 个导出只有 test/tools 引用（src 内无引用，external > 0）。
- 清单 2.3 记「零引用导出 95 个」，其扫描口径未留记录，本工具无法复现该数字（本口径得 383）；
  分类明细见下，如需对账请以本文件为准并说明口径差异。

| 分类 | 数量 | 含义 |
|---|---:|---|
| 其他 src 使用 | 3413 | `used` |
| 仅契约/工具使用 | 436 | `contract-only` |
| 动态钩子（globalThis） | 10 | `dynamic-hook` |
| 仅声明文件自用 | 362 | `self-only` |
| 零引用（疑似死代码） | 11 | `dead` |

## 二、疑似真死代码（外部 0 + 自身文件 0）

共 11 项。可直接删除；本轮按任务要求不删。

### `src/blocktables.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/blocktables.ts:2170` | `LIGHT_EXTRA_ID` | const | 0 | 0 | 无任何引用 |

### `src/config.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/config.ts:63` | `bobPhase` | const | 0 | 0 | 无任何引用 |

### `src/enchanting.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/enchanting.ts:230` | `isEnchantingTable` | function | 0 | 0 | 无任何引用 |

### `src/redstone_ext.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_ext.ts:1250` | `decoBatchDisposeChunk` | function | 0 | 0 | 无任何引用 |
| `src/redstone_ext.ts:1260` | `decoBatchState` | function | 0 | 0 | 无任何引用 |

### `src/spawner_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/spawner_registry.ts:112` | `trialSpawnerCount` | function | 0 | 0 | 无任何引用 |
| `src/spawner_registry.ts:114` | `resetTrialRegistry` | function | 0 | 0 | 无任何引用 |

### `src/tripwire.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/tripwire.ts:140` | `tripwireCount` | const | 0 | 0 | 无任何引用 |

### `src/wonder_r87_wave9.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r87_wave9.ts:161` | `PANDA_VARIANTS` | const | 0 | 0 | 无任何引用 |
| `src/wonder_r87_wave9.ts:174` | `AXOLOTL_VARIANTS` | const | 0 | 0 | 无任何引用 |
| `src/wonder_r87_wave9.ts:190` | `FROG_VARIANTS` | const | 0 | 0 | 无任何引用 |

## 三、仅声明文件自用（外部 0，自身文件有引用）

共 362 项。不是死代码，但可降级为非导出符号（`export` 可去掉），降低公开面。

### `src/advancements.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/advancements.ts:13` | `AdvancementTab` | type | 0 | 6 |  |
| `src/advancements.ts:14` | `AdvancementFrame` | type | 0 | 2 |  |
| `src/advancements.ts:62` | `AdvancementNode` | type | 0 | 7 |  |
| `src/advancements.ts:78` | `advancementTree` | function | 0 | 1 |  |

### `src/agri_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/agri_rules.ts:33` | `COMPOSTABLES` | const | 0 | 2 |  |
| `src/agri_rules.ts:74` | `GiantMushroomBlock` | type | 0 | 2 |  |
| `src/agri_rules.ts:127` | `StewEffect` | type | 0 | 1 |  |

### `src/archaeology.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/archaeology.ts:24` | `ArchaeologyLoot` | type | 0 | 2 |  |

### `src/armor_dye.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/armor_dye.ts:22` | `LEATHER_ARMOR_IDS` | const | 0 | 1 |  |
| `src/armor_dye.ts:54` | `dyeColorIndex` | function | 0 | 1 |  |

### `src/armor.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/armor.ts:22` | `ArmorKind` | type | 0 | 2 |  |
| `src/armor.ts:24` | `ARMOR_KINDS` | const | 0 | 1 |  |
| `src/armor.ts:46` | `armorToughness` | function | 0 | 2 |  |

### `src/async_recovery.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/async_recovery.ts:1` | `ReadyState` | type | 0 | 2 |  |
| `src/async_recovery.ts:2` | `LoadResult` | type | 0 | 1 |  |
| `src/async_recovery.ts:3` | `OptionalLoadState` | type | 0 | 1 |  |

### `src/audio.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/audio.ts:234` | `DimensionAmbientKind` | type | 0 | 1 |  |
| `src/audio.ts:239` | `DimensionAmbientVoice` | type | 0 | 2 |  |
| `src/audio.ts:329` | `GhastVoice` | type | 0 | 2 |  |
| `src/audio.ts:527` | `THUNDER_ECHO_NEAR` | const | 0 | 3 |  |
| `src/audio.ts:528` | `THUNDER_ECHO_FAR` | const | 0 | 2 |  |

### `src/beacon_ui.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/beacon_ui.ts:16` | `BeaconUIState` | type | 0 | 1 |  |

### `src/bench.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/bench.ts:19` | `HotEntry` | type | 0 | 1 |  |

### `src/blocks.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/blocks.ts:423` | `IT_TIPPED_HEAL` | const | 0 | 1 |  |
| `src/blocks.ts:424` | `IT_TIPPED_SPEED_EXT` | const | 0 | 1 |  |
| `src/blocks.ts:425` | `IT_TIPPED_HEAL_II` | const | 0 | 1 |  |
| `src/blocks.ts:537` | `SpawnEggDef` | type | 0 | 2 |  |
| `src/blocks.ts:703` | `LINGER_EXTRA_BASE` | const | 0 | 2 |  |
| `src/blocks.ts:899` | `FoodEffect` | type | 0 | 3 |  |
| `src/blocks.ts:900` | `BlockDefinition` | type | 0 | 1 |  |
| `src/blocks.ts:1479` | `EXTRA_LINGER_SPLASH` | const | 0 | 1 |  |
| `src/blocks.ts:2119` | `R82_WOOL_TILE_OF` | const | 0 | 2 |  |
| `src/blocks.ts:2548` | `PLANT_SET` | const | 0 | 1 |  |
| `src/blocks.ts:2652` | `WOOL_BLOCK_IDS` | const | 0 | 1 |  |

### `src/blocktables.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/blocktables.ts:474` | `STAIRS_TERRACOTTA_IDS` | const | 0 | 2 |  |
| `src/blocktables.ts:478` | `SLAB_TERRACOTTA_IDS` | const | 0 | 4 |  |
| `src/blocktables.ts:482` | `WALL_TERRACOTTA_IDS` | const | 0 | 2 |  |
| `src/blocktables.ts:733` | `PATHABLE_SET` | const | 0 | 1 |  |
| `src/blocktables.ts:750` | `WOOD_TRIAD_BASE` | const | 0 | 4 |  |

### `src/brew_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/brew_rules.ts:95` | `BrewRecipe` | type | 0 | 6 |  |
| `src/brew_rules.ts:128` | `POTION_MODIFIER_KIND` | const | 0 | 1 |  |

### `src/brew.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/brew.ts:37` | `brewActiveSlotsOf` | function | 0 | 3 |  |

### `src/bubble_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/bubble_rules.ts:15` | `BUBBLE_SCAN_MAX` | const | 0 | 1 |  |

### `src/chorus.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/chorus.ts:21` | `CHORUS_MAX_TRACKED` | const | 0 | 1 |  |
| `src/chorus.ts:23` | `CHORUS_TICK_BUDGET` | const | 0 | 1 |  |

### `src/chunkcodec.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/chunkcodec.ts:17` | `CHUNK_X` | const | 0 | 1 |  |
| `src/chunkcodec.ts:18` | `CHUNK_Z` | const | 0 | 1 |  |
| `src/chunkcodec.ts:19` | `CHUNK_Y` | const | 0 | 4 |  |

### `src/commands.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/commands.ts:80` | `ParsedCommand` | type | 0 | 1 |  |
| `src/commands.ts:81` | `CmdResult` | type | 0 | 1 |  |
| `src/commands.ts:729` | `closeCmdBar` | function | 0 | 2 |  |

### `src/comparator_readings.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/comparator_readings.ts:12` | `SignalSlot` | type | 0 | 1 |  |

### `src/conduit_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/conduit_rules.ts:88` | `ConduitState` | type | 0 | 4 |  |

### `src/config.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/config.ts:69` | `UserSettings` | type | 0 | 4 |  |

### `src/crafter.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crafter.ts:101` | `crafterFront` | function | 0 | 1 |  |

### `src/crafting.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crafting.ts:86` | `RecipeCost` | type | 0 | 4 |  |
| `src/crafting.ts:540` | `RecipeMatch` | type | 0 | 3 |  |
| `src/crafting.ts:737` | `renderArmorSlots` | function | 0 | 2 |  |
| `src/crafting.ts:867` | `maxCraftable` | function | 0 | 4 |  |

### `src/creative_icon_data.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/creative_icon_data.ts:5` | `PixelMap` | type | 0 | 6 |  |

### `src/crops.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crops.ts:657` | `pollinateOneCrop` | function | 0 | 1 |  |

### `src/device.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/device.ts:4` | `TOUCH_OVERRIDE` | const | 0 | 1 |  |

### `src/dispenser.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/dispenser.ts:29` | `DispenserState` | type | 0 | 4 |  |
| `src/dispenser.ts:45` | `ensureDispenser` | function | 0 | 3 |  |
| `src/dispenser.ts:107` | `DispenserAction` | type | 0 | 1 |  |
| `src/dispenser.ts:140` | `dispense` | function | 0 | 1 |  |

### `src/dripleaf.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/dripleaf.ts:21` | `DRIPLEAF_TILT_SECONDS` | const | 0 | 3 |  |
| `src/dripleaf.ts:23` | `DRIPLEAF_RESET_SECONDS` | const | 0 | 1 |  |

### `src/effects.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/effects.ts:25` | `ActiveEffect` | type | 0 | 1 |  |

### `src/enchanting.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/enchanting.ts:79` | `bookshelfCount` | function | 0 | 1 |  |

### `src/enchants.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/enchants.ts:172` | `isCurse` | const | 0 | 4 |  |
| `src/enchants.ts:312` | `EnchantRoll` | type | 0 | 5 |  |
| `src/enchants.ts:420` | `kindOfItem` | const | 0 | 2 |  |
| `src/enchants.ts:446` | `romanOf` | const | 0 | 1 |  |
| `src/enchants.ts:474` | `ANVIL_DURABILITY_BONUS` | const | 0 | 1 |  |
| `src/enchants.ts:476` | `GRINDSTONE_DURABILITY_BONUS` | const | 0 | 1 |  |
| `src/enchants.ts:478` | `MATERIAL_REPAIR_RATIO` | const | 0 | 1 |  |
| `src/enchants.ts:539` | `AnvilEnchMerge` | type | 0 | 1 |  |
| `src/enchants.ts:578` | `AnvilPlan` | type | 0 | 2 |  |
| `src/enchants.ts:650` | `REPAIR_MATERIALS` | const | 0 | 2 |  |
| `src/enchants.ts:683` | `AnvilMaterialPlan` | type | 0 | 1 |  |
| `src/enchants.ts:712` | `GrindstonePlan` | type | 0 | 1 |  |

### `src/end_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/end_rules.ts:20` | `END_POOL_RADIUS` | const | 0 | 9 |  |
| `src/end_rules.ts:22` | `END_RESPAWN_CRYSTALS` | const | 0 | 1 |  |
| `src/end_rules.ts:24` | `EndPoolKind` | type | 0 | 1 |  |
| `src/end_rules.ts:25` | `EndPoolCell` | type | 0 | 2 |  |
| `src/end_rules.ts:46` | `END_RESPAWN_CRYSTAL_OFFSETS` | const | 0 | 3 |  |
| `src/end_rules.ts:81` | `END_GATEWAY_RADIUS` | const | 0 | 2 |  |
| `src/end_rules.ts:83` | `endGatewayAngle` | function | 0 | 1 |  |
| `src/end_rules.ts:113` | `CHORUS_BRANCH_DIRS` | const | 0 | 1 |  |
| `src/end_rules.ts:114` | `ChorusGrowthPlan` | type | 0 | 1 |  |
| `src/end_rules.ts:128` | `ENDERMAN_STARE_RANGE` | const | 0 | 1 |  |
| `src/end_rules.ts:129` | `ENDERMAN_STARE_DOT` | const | 0 | 1 |  |
| `src/end_rules.ts:148` | `ENDERMAN_CARRY_SET` | const | 0 | 1 |  |

### `src/entities.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/entities.ts:34` | `releaseVillagerStation` | function | 0 | 1 |  |
| `src/entities.ts:424` | `NaturalSpawnRule` | type | 0 | 7 |  |
| `src/entities.ts:484` | `NATURAL_SPAWN_RULES` | const | 0 | 4 |  |
| `src/entities.ts:747` | `END_SPAWN_TABLE` | const | 0 | 3 |  |
| `src/entities.ts:748` | `endSpawnPick` | function | 0 | 2 |  |
| `src/entities.ts:908` | `SheepDyeResult` | type | 0 | 2 |  |
| `src/entities.ts:1136` | `TameResult` | type | 0 | 3 |  |
| `src/entities.ts:1164` | `RideTameResult` | type | 0 | 1 |  |
| `src/entities.ts:1508` | `applyGolemCracks` | function | 0 | 2 |  |
| `src/entities.ts:1708` | `buildEndExitPool` | function | 0 | 2 |  |
| `src/entities.ts:3950` | `hiveAddHoney` | function | 0 | 1 |  |
| `src/entities.ts:3964` | `noteHiveCell` | function | 0 | 1 |  |

### `src/exhaustion_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/exhaustion_rules.ts:33` | `ExhaustionSplit` | type | 0 | 1 |  |

### `src/experience.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/experience.ts:84` | `MOB_XP_HOSTILE` | const | 0 | 2 |  |
| `src/experience.ts:107` | `SMELT_XP` | const | 0 | 1 |  |
| `src/experience.ts:138` | `MendingSource` | type | 0 | 2 |  |

### `src/explosion.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/explosion.ts:20` | `ExplosionSpec` | type | 0 | 1 |  |

### `src/ext_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/ext_registry.ts:16` | `EXT_REGISTRY_MAX` | const | 0 | 3 |  |
| `src/ext_registry.ts:21` | `EXT_REGISTRY_HARD_MAX` | const | 0 | 3 |  |
| `src/ext_registry.ts:25` | `ExtCellRegisterResult` | type | 0 | 2 |  |
| `src/ext_registry.ts:34` | `extRegistryStats` | const | 0 | 7 |  |
| `src/ext_registry.ts:50` | `extCellsVersion` | const | 0 | 3 |  |

### `src/far_lod.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/far_lod.ts:29` | `FarLodDeps` | type | 0 | 1 |  |

### `src/fire_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fire_registry.ts:20` | `FIRE_MAX` | const | 0 | 1 |  |

### `src/fishing.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fishing.ts:19` | `LURE_SECONDS` | const | 0 | 1 |  |
| `src/fishing.ts:23` | `TREASURE_BASE` | const | 0 | 1 |  |
| `src/fishing.ts:24` | `JUNK_BASE` | const | 0 | 1 |  |
| `src/fishing.ts:47` | `FishingTier` | type | 0 | 2 |  |

### `src/fluid.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fluid.ts:32` | `MAX_SPREAD_WATER` | const | 0 | 2 |  |
| `src/fluid.ts:33` | `MAX_SPREAD_LAVA` | const | 0 | 1 |  |

### `src/frames.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/frames.ts:100` | `refreshFrameSprite` | function | 0 | 3 |  |
| `src/frames.ts:171` | `restoreFrameRot` | function | 0 | 1 |  |

### `src/frosted_ice.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/frosted_ice.ts:14` | `FROSTED_ICE_MELT_SECONDS` | const | 0 | 1 |  |

### `src/fx.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fx.ts:583` | `applyDeathEffect` | function | 0 | 1 |  |

### `src/geology_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/geology_registry.ts:23` | `geologyPack` | const | 0 | 2 |  |
| `src/geology_registry.ts:34` | `GEOLOGY_MAX_TRACKED` | const | 0 | 1 |  |
| `src/geology_registry.ts:42` | `geologyVersion` | const | 0 | 8 |  |

### `src/gossip.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/gossip.ts:16` | `GossipType` | type | 0 | 6 |  |
| `src/gossip.ts:17` | `GossipDef` | type | 0 | 1 |  |
| `src/gossip.ts:30` | `GOSSIP_TYPES` | const | 0 | 11 |  |
| `src/gossip.ts:31` | `GOSSIP` | const | 0 | 5 |  |
| `src/gossip.ts:39` | `GOSSIP_DECAY_SECONDS` | const | 0 | 2 |  |

### `src/gui_draw.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/gui_draw.ts:21` | `StackPainters` | type | 0 | 2 |  |

### `src/gui_station.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/gui_station.ts:24` | `StationPos` | type | 0 | 1 |  |
| `src/gui_station.ts:53` | `StationIo` | type | 0 | 1 |  |

### `src/hazard_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/hazard_rules.ts:14` | `CACTUS_CONTACT_DAMAGE` | const | 0 | 1 |  |
| `src/hazard_rules.ts:15` | `BERRY_CONTACT_DAMAGE` | const | 0 | 1 |  |
| `src/hazard_rules.ts:16` | `MAGMA_CONTACT_DAMAGE` | const | 0 | 1 |  |
| `src/hazard_rules.ts:19` | `ContactHazard` | type | 0 | 3 |  |
| `src/hazard_rules.ts:21` | `ContactContext` | type | 0 | 1 |  |

### `src/hopper.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/hopper.ts:26` | `HopperState` | type | 0 | 4 |  |
| `src/hopper.ts:41` | `ensureHopper` | function | 0 | 2 |  |

### `src/horizon.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/horizon.ts:27` | `HorizonDeps` | type | 0 | 1 |  |
| `src/horizon.ts:35` | `HorizonCoverageState` | type | 0 | 1 |  |

### `src/input.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/input.ts:38` | `lastWTap` | const | 0 | 3 |  |

### `src/interaction.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/interaction.ts:202` | `mineProgress` | const | 0 | 12 |  |
| `src/interaction.ts:204` | `rodCast` | const | 0 | 7 |  |
| `src/interaction.ts:2574` | `fireHeldCrossbow` | function | 0 | 1 |  |

### `src/inventory.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/inventory.ts:181` | `heldMesh` | const | 0 | 6 |  |
| `src/inventory.ts:212` | `refreshArmorVisuals` | function | 0 | 1 |  |

### `src/lectern.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/lectern.ts:21` | `registerLecternPage` | function | 0 | 1 |  |
| `src/lectern.ts:25` | `lecternPageOf` | function | 0 | 2 |  |

### `src/lightning_rod.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/lightning_rod.ts:15` | `LIGHTNING_ROD_REDIRECT_RADIUS` | const | 0 | 1 |  |
| `src/lightning_rod.ts:17` | `LIGHTNING_ROD_SIGNAL_SECONDS` | const | 0 | 2 |  |

### `src/lightning.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/lightning.ts:28` | `STRIKE_SPREAD` | const | 0 | 1 |  |

### `src/map.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/map.ts:20` | `mapBase` | const | 0 | 5 |  |
| `src/map.ts:21` | `mapCenter` | const | 0 | 23 |  |
| `src/map.ts:22` | `mapIcons` | const | 0 | 2 |  |
| `src/map.ts:259` | `MapMarker` | type | 0 | 2 |  |
| `src/map.ts:279` | `restoreMapMarkers` | function | 0 | 1 |  |

### `src/menus.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/menus.ts:292` | `openAchvPanel` | function | 0 | 1 |  |
| `src/menus.ts:328` | `openStatsPanel` | function | 0 | 1 |  |

### `src/mob_models.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/mob_models.ts:980` | `WOLF_COLLAR_DEFAULT` | const | 0 | 4 |  |

### `src/mobrules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/mobrules.ts:138` | `HAND_SPEED` | const | 0 | 1 |  |
| `src/mobrules.ts:140` | `AttackStats` | type | 0 | 1 |  |
| `src/mobrules.ts:327` | `ZOMBIE_REINFORCE_CHANCE` | const | 0 | 1 |  |
| `src/mobrules.ts:360` | `GOLEM_DAMAGE` | const | 0 | 1 |  |
| `src/mobrules.ts:595` | `BarterEntry` | type | 0 | 1 |  |
| `src/mobrules.ts:632` | `SHEAR_MIN` | const | 0 | 2 |  |
| `src/mobrules.ts:691` | `BREED_XP_MIN` | const | 0 | 2 |  |
| `src/mobrules.ts:791` | `horseArmorReduction` | function | 0 | 1 |  |
| `src/mobrules.ts:821` | `RIDE_TAME_TYPES` | const | 0 | 1 |  |
| `src/mobrules.ts:839` | `PARROT_TAME_ITEMS` | const | 0 | 1 |  |
| `src/mobrules.ts:844` | `OCELOT_TRUST_ITEMS` | const | 0 | 1 |  |
| `src/mobrules.ts:875` | `RIDE_SEAT_OFFSET` | const | 0 | 1 |  |
| `src/mobrules.ts:882` | `SpawnRule` | type | 0 | 1 |  |
| `src/mobrules.ts:1032` | `ShadeTarget` | type | 0 | 1 |  |
| `src/mobrules.ts:1059` | `KB_RESIST` | const | 0 | 1 |  |
| `src/mobrules.ts:1072` | `CatVariant` | type | 0 | 1 |  |

### `src/note_instruments.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/note_instruments.ts:21` | `NoteWave` | type | 0 | 1 |  |
| `src/note_instruments.ts:23` | `NoteInstrument` | type | 0 | 2 |  |
| `src/note_instruments.ts:36` | `NOTE_INSTRUMENTS` | const | 0 | 16 |  |

### `src/observer.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/observer.ts:16` | `ObserverState` | type | 0 | 1 |  |
| `src/observer.ts:18` | `observerState` | const | 0 | 8 |  |
| `src/observer.ts:29` | `deleteObserverRecord` | function | 0 | 1 |  |

### `src/orbs.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/orbs.ts:83` | `ORB_GRAVITY` | const | 0 | 1 |  |
| `src/orbs.ts:85` | `ORB_ATTRACT_ACCEL` | const | 0 | 1 |  |
| `src/orbs.ts:87` | `ORB_ATTRACT_MAX_SPEED` | const | 0 | 2 |  |
| `src/orbs.ts:97` | `ORB_MAX_COUNT` | const | 0 | 1 |  |

### `src/painting_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/painting_rules.ts:11` | `PaintingFacing` | type | 0 | 1 |  |
| `src/painting_rules.ts:83` | `paintingSizeFits` | function | 0 | 1 |  |

### `src/painting.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/painting.ts:280` | `paintingCenter` | function | 0 | 3 |  |
| `src/painting.ts:491` | `restorePaintings` | function | 0 | 1 |  |

### `src/portal_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/portal_rules.ts:17` | `PortalInterior` | type | 0 | 2 |  |

### `src/raid.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/raid.ts:43` | `currentHeroLevel` | function | 0 | 1 |  |
| `src/raid.ts:52` | `RaidSave` | type | 0 | 2 |  |
| `src/raid.ts:53` | `serializeRaidState` | function | 0 | 1 |  |
| `src/raid.ts:57` | `restoreRaidState` | function | 0 | 1 |  |
| `src/raid.ts:72` | `addBadOmen` | function | 0 | 1 |  |

### `src/rail_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/rail_rules.ts:24` | `RailLinks` | type | 0 | 3 |  |

### `src/rails.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/rails.ts:287` | `amSweep` | function | 0 | 1 |  |
| `src/rails.ts:296` | `prailPoweredAt` | function | 0 | 2 |  |
| `src/rails.ts:302` | `arailPoweredAt` | function | 0 | 2 |  |
| `src/rails.ts:309` | `CartLike` | type | 0 | 1 |  |

### `src/redstone_ext_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_ext_rules.ts:68` | `precipFactor` | const | 0 | 2 |  |
| `src/redstone_ext_rules.ts:110` | `PistonGet` | type | 0 | 2 |  |
| `src/redstone_ext_rules.ts:112` | `PistonMove` | type | 0 | 2 |  |
| `src/redstone_ext_rules.ts:113` | `PistonPlan` | type | 0 | 1 |  |

### `src/redstone_ext.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_ext.ts:79` | `redstoneExtStats` | const | 0 | 14 |  |
| `src/redstone_ext.ts:1188` | `markDecoBatchDirty` | function | 0 | 9 |  |
| `src/redstone_ext.ts:1353` | `notifyPistonPower` | function | 0 | 1 |  |

### `src/redstone_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_rules.ts:179` | `AnalogSource` | type | 0 | 2 |  |
| `src/redstone_rules.ts:254` | `repeaterBack` | function | 0 | 1 |  |
| `src/redstone_rules.ts:259` | `repeaterFront` | function | 0 | 1 |  |
| `src/redstone_rules.ts:264` | `poweredByRepeater` | function | 0 | 3 |  |
| `src/redstone_rules.ts:284` | `ComparatorFill` | type | 0 | 4 |  |
| `src/redstone_rules.ts:294` | `comparatorFront` | function | 0 | 1 |  |
| `src/redstone_rules.ts:299` | `comparatorInputAt` | function | 0 | 3 |  |
| `src/redstone_rules.ts:321` | `comparatorOutputOf` | function | 0 | 1 |  |
| `src/redstone_rules.ts:360` | `computeComparatorOutputs` | function | 0 | 1 |  |
| `src/redstone_rules.ts:369` | `AnalogResult` | type | 0 | 1 |  |
| `src/redstone_rules.ts:471` | `poweredByComparator` | function | 0 | 2 |  |
| `src/redstone_rules.ts:517` | `blockPoweredDirect` | function | 0 | 3 |  |
| `src/redstone_rules.ts:564` | `trapdoorHingeDir` | function | 0 | 1 |  |

### `src/render.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/render.ts:19` | `forceGL2` | const | 0 | 1 |  |
| `src/render.ts:158` | `CLOUD_SPAN` | const | 0 | 5 |  |

### `src/save_backup.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/save_backup.ts:4` | `SAVE_BACKUP_FORMAT` | const | 0 | 3 |  |
| `src/save_backup.ts:7` | `BackupWorld` | type | 0 | 4 |  |

### `src/save.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/save.ts:58` | `SaveResult` | type | 0 | 2 |  |
| `src/save.ts:307` | `saveGame` | function | 0 | 6 |  |
| `src/save.ts:349` | `markRestorePending` | function | 0 | 1 |  |
| `src/save.ts:356` | `restoreBackup` | function | 0 | 2 |  |

### `src/savedata.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/savedata.ts:49` | `MAX_CUSTOM_NAME` | const | 0 | 1 |  |
| `src/savedata.ts:50` | `MAX_PRIOR_WORK` | const | 0 | 3 |  |
| `src/savedata.ts:179` | `EffectLike` | type | 0 | 3 |  |

### `src/signs.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/signs.ts:15` | `SignRecord` | type | 0 | 1 |  |
| `src/signs.ts:34` | `removeSignAt` | function | 0 | 1 |  |
| `src/signs.ts:118` | `resetSignEditor` | function | 0 | 1 |  |

### `src/smithing.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/smithing.ts:60` | `SmithingUpgrade` | type | 0 | 1 |  |
| `src/smithing.ts:77` | `SmithingPlan` | type | 0 | 2 |  |

### `src/spawner_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/spawner_registry.ts:12` | `SpawnerCell` | type | 0 | 3 |  |
| `src/spawner_registry.ts:82` | `TrialSite` | type | 0 | 3 |  |

### `src/spawner.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/spawner.ts:17` | `SPAWNER_RANGE` | const | 0 | 1 |  |
| `src/spawner.ts:18` | `SPAWNER_GLOBAL_CAP` | const | 0 | 1 |  |
| `src/spawner.ts:19` | `SPAWNER_TYPE_CAP` | const | 0 | 1 |  |
| `src/spawner.ts:20` | `SPAWNER_COOLDOWN_MIN` | const | 0 | 2 |  |

### `src/stats.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stats.ts:16` | `StatBlock` | type | 0 | 4 |  |
| `src/stats.ts:60` | `StatCategoryEntry` | type | 0 | 5 |  |
| `src/stats.ts:61` | `StatCategories` | type | 0 | 1 |  |

### `src/steve.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/steve.ts:9` | `HeldModels` | type | 0 | 1 |  |

### `src/sticky_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/sticky_rules.ts:34` | `STICKY_GROUP_MAX` | const | 0 | 2 |  |
| `src/sticky_rules.ts:37` | `StickyMove` | type | 0 | 3 |  |
| `src/sticky_rules.ts:38` | `StickyPlan` | type | 0 | 2 |  |
| `src/sticky_rules.ts:63` | `NEIGHBORS6` | const | 0 | 1 |  |
| `src/sticky_rules.ts:67` | `StickyGet` | type | 0 | 1 |  |
| `src/sticky_rules.ts:68` | `StickyReplaceable` | type | 0 | 1 |  |
| `src/sticky_rules.ts:69` | `StickyImmovable` | type | 0 | 1 |  |
| `src/sticky_rules.ts:206` | `PistonEntityEffect` | type | 0 | 2 |  |
| `src/sticky_rules.ts:242` | `StickyRulesHook` | type | 0 | 1 |  |

### `src/stonecutter.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stonecutter.ts:26` | `StonecutRecipe` | type | 0 | 3 |  |

### `src/stream.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stream.ts:458` | `staleDiscards` | function | 0 | 1 |  |
| `src/stream.ts:484` | `StreamFaultProbeResult` | type | 0 | 1 |  |

### `src/survival.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/survival.ts:57` | `HURT_INVUL_SECONDS` | const | 0 | 1 |  |
| `src/survival.ts:260` | `inPowderSnow` | function | 0 | 1 |  |

### `src/touch.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/touch.ts:20` | `IS_TOUCH` | const | 0 | 1 |  |

### `src/trading.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/trading.ts:62` | `villagerXpOf` | function | 0 | 7 |  |
| `src/trading.ts:66` | `addVillagerXp` | function | 0 | 1 |  |
| `src/trading.ts:103` | `TradeStateSave` | type | 0 | 1 |  |

### `src/trial_chamber.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/trial_chamber.ts:29` | `TRIAL_WAVE_TIMEOUT` | const | 0 | 1 |  |
| `src/trial_chamber.ts:32` | `TRIAL_CELL_BUDGET` | const | 0 | 1 |  |
| `src/trial_chamber.ts:65` | `TrialDropSink` | type | 0 | 3 |  |

### `src/tripwire_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/tripwire_rules.ts:20` | `TRIPWIRE_LINK_LIMIT` | const | 0 | 1 |  |

### `src/types.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/types.ts:86` | `SerializedCrafter` | type | 0 | 1 |  |
| `src/types.ts:108` | `PlayerSave` | type | 0 | 1 |  |
| `src/types.ts:266` | `DebugFn` | type | 0 | 19 |  |

### `src/village_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/village_rules.ts:32` | `VILLAGER_NUTRITION` | const | 0 | 1 |  |
| `src/village_rules.ts:39` | `VILLAGER_WILLING_POINTS` | const | 0 | 2 |  |
| `src/village_rules.ts:41` | `VILLAGER_FOOD_ITEMS` | const | 0 | 1 |  |
| `src/village_rules.ts:55` | `VILLAGER_POP_PER_HOUSE` | const | 0 | 1 |  |
| `src/village_rules.ts:57` | `VILLAGE_POPULATION_MAX` | const | 0 | 1 |  |
| `src/village_rules.ts:71` | `VillageSpawnRule` | type | 0 | 1 |  |
| `src/village_rules.ts:80` | `CURE_SECONDS_MIN` | const | 0 | 2 |  |
| `src/village_rules.ts:102` | `GOLEM_MIN_POPULATION` | const | 0 | 1 |  |

### `src/weather.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/weather.ts:19` | `WeatherName` | type | 0 | 2 |  |

### `src/wonder_fx.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_fx.ts:77` | `WonderDroneRhythm` | type | 0 | 3 |  |

### `src/wonder_r28_compass.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r28_compass.ts:59` | `WonderCompassTarget` | type | 0 | 2 |  |

### `src/wonder_r28_loot.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r28_loot.ts:19` | `WonderLootKind` | type | 0 | 4 |  |

### `src/wonder_r29_alloy.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r29_alloy.ts:57` | `AlloyItemEntry` | type | 0 | 1 |  |
| `src/wonder_r29_alloy.ts:79` | `AlloyRecipe` | type | 0 | 1 |  |

### `src/wonder_r30_station.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r30_station.ts:85` | `StationClaim` | type | 0 | 1 |  |

### `src/wonder_r31_mansion.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r31_mansion.ts:13` | `MansionLayout` | type | 0 | 1 |  |

### `src/wonder_r32_altar.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r32_altar.ts:12` | `AltarLayout` | type | 0 | 1 |  |

### `src/wonder_r32_dragon.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r32_dragon.ts:17` | `DragonPhase` | type | 0 | 3 |  |
| `src/wonder_r32_dragon.ts:88` | `RITUAL_SECONDS` | const | 0 | 1 |  |

### `src/wonder_r33_buried.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r33_buried.ts:16` | `BURIED_SALT` | const | 0 | 2 |  |

### `src/wonder_r34_wither.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r34_wither.ts:27` | `WitherPhase` | type | 0 | 3 |  |

### `src/wonder_r35_beacon.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r35_beacon.ts:135` | `BeaconPower` | type | 0 | 1 |  |
| `src/wonder_r35_beacon.ts:147` | `BEACON_POWER_SECONDS` | const | 0 | 2 |  |
| `src/wonder_r35_beacon.ts:231` | `BEACON_BEAM_OPACITY_BASE` | const | 0 | 1 |  |
| `src/wonder_r35_beacon.ts:232` | `BEACON_BEAM_OPACITY_SWING` | const | 0 | 1 |  |

### `src/wonder_r37_survey.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r37_survey.ts:37` | `SurveyEntry` | type | 0 | 2 |  |

### `src/wonder_r39_fam_creatures.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_creatures.ts:24` | `CreatureDef` | type | 0 | 1 |  |
| `src/wonder_r39_fam_creatures.ts:110` | `CreatureBox` | type | 0 | 1 |  |
| `src/wonder_r39_fam_creatures.ts:111` | `CreatureEye` | type | 0 | 1 |  |

### `src/wonder_r39_fam_glass_carpet.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_glass_carpet.ts:22` | `GlassCarpetBlock` | type | 0 | 1 |  |
| `src/wonder_r39_fam_glass_carpet.ts:23` | `GlassCarpetTileJob` | type | 0 | 3 |  |
| `src/wonder_r39_fam_glass_carpet.ts:24` | `GlassCarpetRecipe` | type | 0 | 1 |  |

### `src/wonder_r39_fam_items.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_items.ts:36` | `ItemsFamilyItem` | type | 0 | 2 |  |
| `src/wonder_r39_fam_items.ts:37` | `ItemsFamilyRecipe` | type | 0 | 1 |  |

### `src/wonder_r39_fam_stone.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_stone.ts:27` | `StoneFamilyBlock` | type | 0 | 2 |  |
| `src/wonder_r39_fam_stone.ts:28` | `StoneTileJob` | type | 0 | 17 |  |
| `src/wonder_r39_fam_stone.ts:29` | `StoneFamilyRecipe` | type | 0 | 1 |  |

### `src/wonder_r39_fam_terracotta.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_terracotta.ts:9` | `TerracottaFamilyBlock` | type | 0 | 3 |  |
| `src/wonder_r39_fam_terracotta.ts:10` | `TerracottaTileJob` | type | 0 | 1 |  |
| `src/wonder_r39_fam_terracotta.ts:11` | `TerracottaFamilyRecipe` | type | 0 | 1 |  |

### `src/wonder_r39_fam_world.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_world.ts:31` | `WorldFamilyBlock` | type | 0 | 2 |  |
| `src/wonder_r39_fam_world.ts:32` | `WorldTileJob` | type | 0 | 2 |  |
| `src/wonder_r39_fam_world.ts:33` | `WorldFamilyRecipe` | type | 0 | 1 |  |

### `src/wonder_r39_families.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_families.ts:5` | `FamilyItem` | type | 0 | 1 |  |

### `src/wonder_r87_wave9.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r87_wave9.ts:41` | `TURTLE_SHELL_ITEM` | const | 0 | 1 |  |
| `src/wonder_r87_wave9.ts:87` | `W9ShapedRecipe` | type | 0 | 1 |  |
| `src/wonder_r87_wave9.ts:88` | `W9ShapelessRecipe` | type | 0 | 1 |  |
| `src/wonder_r87_wave9.ts:106` | `W9MobDef` | type | 0 | 1 |  |
| `src/wonder_r87_wave9.ts:119` | `W9_MOBS` | const | 0 | 3 |  |
| `src/wonder_r87_wave9.ts:277` | `W9SpawnRule` | type | 0 | 1 |  |

### `src/wonder_style.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_style.ts:22` | `WonderStyle` | type | 0 | 7 |  |

### `src/world.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/world.ts:44` | `ChunkEdits` | type | 0 | 1 |  |

### `src/worldgen.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/worldgen.ts:41` | `VillageVariant` | type | 0 | 4 |  |
| `src/worldgen.ts:43` | `VillageCenter` | type | 0 | 4 |  |
| `src/worldgen.ts:101` | `OverworldBiome` | type | 0 | 4 |  |
| `src/worldgen.ts:141` | `villageVariantOf` | function | 0 | 1 |  |
| `src/worldgen.ts:843` | `NetherFossilSite` | type | 0 | 1 |  |
| `src/worldgen.ts:2156` | `GizaLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2247` | `BabelLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2326` | `GardensLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2413` | `ObeliskLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2414` | `ObeliskSpec` | type | 0 | 1 |  |
| `src/worldgen.ts:2498` | `ParthenonLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2571` | `PantheonLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2641` | `ColosseumLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2703` | `AqueductLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2771` | `HeliosLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2847` | `CathedralLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2943` | `WallLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:2993` | `SkyCastleLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3069` | `WindmillLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3131` | `LighthouseLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3189` | `FactoryLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3249` | `BridgeLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3309` | `AirshipLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3369` | `MegaTowerLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3425` | `ElevatorLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3473` | `OrbitalLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3522` | `InvertedLayout` | type | 0 | 1 |  |
| `src/worldgen.ts:3609` | `EndPillar` | type | 0 | 2 |  |
| `src/worldgen.ts:3620` | `EndCitySite` | type | 0 | 2 |  |
| `src/worldgen.ts:3644` | `EndShipSite` | type | 0 | 1 |  |
| `src/worldgen.ts:3663` | `EndOuterIsland` | type | 0 | 3 |  |

## 四、动态钩子（外部 0，但被 `globalThis.X = name` 赋值）

共 10 项。保留：由字符串钩子/存档往返等动态路径使用，静态扫描不可见调用点。

### `src/brew.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/brew.ts:135` | `serializeBrewMap` | function | 0 | 1 | globalThis.__brewSerializer |
| `src/brew.ts:136` | `restoreBrews` | function | 0 | 1 | globalThis.__brewRestorer |

### `src/furnace.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/furnace.ts:205` | `serializeFurnaceMap` | function | 0 | 1 | globalThis.__furnaceSerializer |
| `src/furnace.ts:206` | `restoreFurnaces` | function | 0 | 1 | globalThis.__furnaceRestorer |

### `src/rails.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/rails.ts:25` | `railStats` | const | 0 | 5 | globalThis.__mcRails |

### `src/trading.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/trading.ts:80` | `serializeTradeXp` | function | 0 | 1 | globalThis.__tradeXpSerializer |
| `src/trading.ts:86` | `restoreTradeXp` | function | 0 | 1 | globalThis.__tradeXpRestorer |
| `src/trading.ts:104` | `serializeTradeState` | function | 0 | 1 | globalThis.__tradeStateSerializer |
| `src/trading.ts:112` | `restoreTradeState` | function | 0 | 1 | globalThis.__tradeStateRestorer |

### `src/tripwire.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/tripwire.ts:23` | `tripwireStats` | const | 0 | 4 | globalThis.__mcTripwire |

## 五、仅契约 / 工具使用（其他 src 无引用）

共 436 项。保留：`test/contracts/*` 与 `tools/*` 依赖；删前需同步契约。

### `src/achievements.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/achievements.ts:218` | `achvBeaconMaster` | function | 4 | 0 |  |
| `src/achievements.ts:221` | `achvBeeFriend` | function | 4 | 0 |  |
| `src/achievements.ts:237` | `resetAchievements` | function | 18 | 0 |  |
| `src/achievements.ts:241` | `restoreAchievements` | function | 4 | 1 |  |

### `src/advancements.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/advancements.ts:114` | `advancementNode` | function | 5 | 0 |  |

### `src/agri_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/agri_rules.ts:138` | `SUSPICIOUS_STEW_ITEMS` | const | 1 | 1 |  |
| `src/agri_rules.ts:146` | `suspiciousStewItemOf` | const | 1 | 0 |  |

### `src/archaeology.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/archaeology.ts:19` | `BRUSH_STEPS` | const | 2 | 4 |  |
| `src/archaeology.ts:27` | `archaeologyLootAt` | function | 3 | 1 |  |
| `src/archaeology.ts:40` | `brushProgressAt` | function | 2 | 0 |  |
| `src/archaeology.ts:59` | `resetArchaeology` | function | 2 | 0 |  |
| `src/archaeology.ts:61` | `brushProgressCount` | function | 2 | 0 |  |

### `src/armor_dye.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/armor_dye.ts:20` | `DEFAULT_LEATHER_COLOR` | const | 2 | 1 |  |
| `src/armor_dye.ts:63` | `itemDisplayColor` | function | 2 | 0 |  |

### `src/armor.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/armor.ts:36` | `isArmor` | function | 1 | 0 |  |
| `src/armor.ts:105` | `armorDurabilityCost` | function | 4 | 1 |  |

### `src/atlas.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/atlas.ts:22` | `atlasCanvasW` | const | 2 | 1 |  |

### `src/audio.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/audio.ts:181` | `sndDoor` | function | 6 | 6 |  |
| `src/audio.ts:187` | `sndHarvest` | function | 8 | 2 |  |
| `src/audio.ts:195` | `sndChestAt` | function | 9 | 6 |  |
| `src/audio.ts:200` | `sndDoorAt` | function | 7 | 1 |  |
| `src/audio.ts:222` | `sndBeaconActivate` | function | 8 | 0 |  |
| `src/audio.ts:236` | `dimensionAmbientKind` | function | 9 | 1 |  |
| `src/audio.ts:245` | `DIMENSION_AMBIENT_VOICES` | const | 4 | 1 |  |
| `src/audio.ts:250` | `dimensionAmbientVoice` | function | 4 | 2 |  |
| `src/audio.ts:337` | `GHAST_VOICE` | const | 1 | 1 |  |
| `src/audio.ts:387` | `PATROL_HORN_RANGE` | const | 5 | 2 |  |
| `src/audio.ts:389` | `patrolHornGain` | function | 9 | 1 |  |
| `src/audio.ts:409` | `EXPLOSION_RANGE` | const | 4 | 3 |  |
| `src/audio.ts:411` | `explosionGain` | function | 6 | 2 |  |
| `src/audio.ts:417` | `sndExplosionAt` | function | 5 | 1 |  |
| `src/audio.ts:454` | `playsoundNames` | function | 6 | 1 |  |
| `src/audio.ts:499` | `INDOOR_RAIN_GAIN` | const | 2 | 1 |  |
| `src/audio.ts:500` | `rainIndoorGain` | function | 3 | 1 |  |
| `src/audio.ts:526` | `SOUND_SPEED` | const | 2 | 1 |  |
| `src/audio.ts:530` | `thunderDelay` | function | 14 | 2 |  |
| `src/audio.ts:534` | `thunderEchoGain` | function | 8 | 2 |  |

### `src/beacon_ui.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/beacon_ui.ts:43` | `beaconUIState` | function | 11 | 0 |  |
| `src/beacon_ui.ts:48` | `closeBeaconUI` | function | 4 | 3 |  |

### `src/bench.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/bench.ts:22` | `recordHot` | function | 12 | 3 |  |
| `src/bench.ts:31` | `profileHot` | function | 8 | 5 |  |
| `src/bench.ts:37` | `hotTopN` | function | 15 | 6 |  |
| `src/bench.ts:46` | `resetHotProfile` | function | 6 | 0 |  |

### `src/blocks.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/blocks.ts:612` | `SPAWN_EGG_EXTRA` | const | 2 | 4 |  |
| `src/blocks.ts:636` | `SPAWN_EGG_OF_MOB` | const | 11 | 0 |  |
| `src/blocks.ts:2644` | `WOOL_OF_DYE` | const | 3 | 0 |  |

### `src/blocktables.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/blocktables.ts:501` | `ANDESITE_SHAPE_IDS` | const | 1 | 1 |  |
| `src/blocktables.ts:503` | `DIORITE_SHAPE_IDS` | const | 1 | 1 |  |
| `src/blocktables.ts:505` | `GRANITE_SHAPE_IDS` | const | 1 | 1 |  |
| `src/blocktables.ts:521` | `TILE_SHAPE_IDS` | const | 1 | 1 |  |
| `src/blocktables.ts:523` | `PRISMARINE_SHAPE_IDS` | const | 1 | 1 |  |
| `src/blocktables.ts:643` | `NETHER2_SOLID_IDS` | const | 5 | 4 |  |
| `src/blocktables.ts:1758` | `SOUL_SAND_SPEED_FACTOR` | const | 3 | 1 |  |
| `src/blocktables.ts:2116` | `OPAQUE_IDS` | const | 5 | 2 |  |
| `src/blocktables.ts:2163` | `OPAQUE_SET` | const | 24 | 2 |  |
| `src/blocktables.ts:2168` | `LIGHT_BLOCK_IDS` | const | 1 | 1 |  |
| `src/blocktables.ts:2214` | `FLAG_OPAQUE` | const | 2 | 1 |  |
| `src/blocktables.ts:2233` | `FLAGS` | const | 14 | 2 |  |
| `src/blocktables.ts:2237` | `LB` | const | 6 | 3 |  |
| `src/blocktables.ts:2240` | `LC` | const | 2 | 1 |  |

### `src/brew_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/brew_rules.ts:105` | `POTION_MODIFIERS` | const | 12 | 4 |  |
| `src/brew_rules.ts:136` | `potionModifierOf` | function | 12 | 0 |  |
| `src/brew_rules.ts:143` | `SPLASH_OF` | const | 33 | 1 |  |
| `src/brew_rules.ts:198` | `brewModifierResult` | function | 4 | 0 |  |
| `src/brew_rules.ts:211` | `MUNDANE_MATERIALS` | const | 6 | 1 |  |

### `src/bubble_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/bubble_rules.ts:23` | `bubbleDirectionOf` | function | 3 | 1 |  |

### `src/cache.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/cache.ts:31` | `cacheStats` | function | 9 | 1 |  |
| `src/cache.ts:214` | `cacheKey` | function | 2 | 2 |  |

### `src/campfire.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/campfire.ts:16` | `CAMPFIRE_MAX` | const | 2 | 3 |  |
| `src/campfire.ts:17` | `CAMPFIRE_TICK_BUDGET` | const | 2 | 3 |  |
| `src/campfire.ts:44` | `unregisterCampfire` | function | 1 | 1 |  |
| `src/campfire.ts:139` | `serializeCampfires` | function | 1 | 1 |  |
| `src/campfire.ts:150` | `restoreCampfires` | function | 2 | 1 |  |
| `src/campfire.ts:174` | `campfireCount` | function | 5 | 0 |  |
| `src/campfire.ts:176` | `campfireStateAt` | function | 6 | 0 |  |
| `src/campfire.ts:181` | `resetCampfires` | function | 4 | 0 |  |

### `src/chest.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/chest.ts:41` | `getEnderChest` | function | 5 | 1 |  |
| `src/chest.ts:56` | `isChestNoMerge` | function | 2 | 0 |  |
| `src/chest.ts:193` | `serializeChests` | function | 5 | 2 | globalThis.__chestSerializer |
| `src/chest.ts:203` | `restoreChests` | function | 4 | 3 | globalThis.__chestRestorer |

### `src/chorus.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/chorus.ts:37` | `noteChorusFlower` | function | 4 | 3 |  |

### `src/chunkcodec.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/chunkcodec.ts:21` | `CHUNK_CELLS` | const | 12 | 18 |  |
| `src/chunkcodec.ts:23` | `CHUNK_U8_BYTES` | const | 3 | 2 |  |

### `src/commands.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/commands.ts:84` | `parseCommand` | function | 9 | 2 |  |
| `src/commands.ts:92` | `findItemIdByName` | function | 6 | 2 |  |
| `src/commands.ts:109` | `findBlockIdByName` | function | 9 | 2 |  |
| `src/commands.ts:123` | `relCoord` | function | 23 | 23 |  |
| `src/commands.ts:595` | `commandCandidates` | function | 9 | 1 |  |
| `src/commands.ts:644` | `resolveSelector` | function | 21 | 3 |  |
| `src/commands.ts:681` | `titleOverlayState` | function | 13 | 0 |  |

### `src/comparator_readings.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/comparator_readings.ts:15` | `fillSignal` | function | 5 | 1 |  |

### `src/conduit_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/conduit_rules.ts:23` | `CONDUIT_FRAME_IDS` | const | 7 | 1 |  |
| `src/conduit_rules.ts:31` | `CONDUIT_FRAME_OFFSETS` | const | 9 | 1 |  |
| `src/conduit_rules.ts:56` | `CONDUIT_WATER_OFFSETS` | const | 4 | 1 |  |
| `src/conduit_rules.ts:65` | `conduitRange` | function | 10 | 1 |  |
| `src/conduit_rules.ts:75` | `conduitFrameCount` | function | 4 | 1 |  |
| `src/conduit_rules.ts:82` | `conduitWaterShellCount` | function | 3 | 1 |  |

### `src/crafter_ui.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crafter_ui.ts:225` | `closeCrafter` | function | 4 | 3 |  |
| `src/crafter_ui.ts:235` | `isCrafterOpen` | function | 5 | 0 |  |
| `src/crafter_ui.ts:267` | `crafterUiState` | function | 6 | 0 |  |
| `src/crafter_ui.ts:278` | `crafterUiClick` | function | 9 | 0 |  |
| `src/crafter_ui.ts:282` | `crafterUiSelectHotbar` | function | 4 | 0 |  |
| `src/crafter_ui.ts:284` | `crafterUiAnchor` | function | 6 | 0 |  |

### `src/crafter.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crafter.ts:31` | `crafterState` | const | 8 | 13 |  |
| `src/crafter.ts:106` | `craftOnce` | function | 8 | 1 |  |
| `src/crafter.ts:126` | `notifyCrafterPower` | function | 6 | 1 |  |
| `src/crafter.ts:148` | `crafterFillSignal` | function | 4 | 1 |  |
| `src/crafter.ts:191` | `resetCrafterRuntime` | function | 6 | 0 |  |

### `src/crafting.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crafting.ts:645` | `consumeGridOnce` | function | 17 | 2 |  |
| `src/crafting.ts:656` | `countCraftable` | function | 12 | 2 |  |
| `src/crafting.ts:973` | `craftedCountForTest` | function | 6 | 0 |  |
| `src/crafting.ts:987` | `sortCraftables` | function | 8 | 2 |  |

### `src/crops.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/crops.ts:284` | `pendingFruitBreaks` | function | 9 | 0 |  |
| `src/crops.ts:286` | `forceFruitBreaks` | function | 8 | 0 |  |
| `src/crops.ts:374` | `pendingCactusBreaks` | function | 13 | 0 |  |
| `src/crops.ts:376` | `forceCactusBreaks` | function | 7 | 0 |  |

### `src/dispenser.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/dispenser.ts:117` | `dispenserActionFor` | function | 24 | 1 |  |

### `src/dripleaf.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/dripleaf.ts:27` | `dripleafStep` | function | 6 | 1 |  |

### `src/enchants.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/enchants.ts:42` | `ENCH_PROTECTION_F` | const | 12 | 4 |  |
| `src/enchants.ts:43` | `ENCH_FEATHER_FALL` | const | 15 | 3 |  |
| `src/enchants.ts:171` | `CURSE_ENCHANTS` | const | 4 | 1 |  |
| `src/enchants.ts:235` | `enchantabilityOf` | const | 24 | 2 |  |
| `src/enchants.ts:242` | `lapisCost` | const | 12 | 1 |  |
| `src/enchants.ts:436` | `protectionMultiplier` | function | 2 | 0 |  |
| `src/enchants.ts:468` | `ANVIL_MAX_COST` | const | 7 | 3 |  |
| `src/enchants.ts:470` | `ANVIL_REPAIR_LEVELS` | const | 6 | 1 |  |
| `src/enchants.ts:472` | `ANVIL_RENAME_LEVELS` | const | 5 | 1 |  |
| `src/enchants.ts:482` | `ANVIL_COST_MULTIPLIER` | const | 16 | 1 |  |
| `src/enchants.ts:489` | `ANVIL_BOOK_COST_MULTIPLIER` | const | 9 | 1 |  |
| `src/enchants.ts:494` | `anvilEnchantCost` | const | 7 | 1 |  |
| `src/enchants.ts:497` | `anvilBookEnchantCost` | const | 6 | 1 |  |
| `src/enchants.ts:502` | `minModifiedEnchantLevel` | function | 19 | 2 |  |
| `src/enchants.ts:511` | `grindstoneXpOf` | function | 4 | 4 |  |
| `src/enchants.ts:522` | `grindstoneXp` | const | 7 | 0 |  |
| `src/enchants.ts:722` | `grindstoneStrippedEnch` | function | 4 | 1 |  |
| `src/enchants.ts:835` | `CROSSBOW_CHARGE_SECONDS` | const | 1 | 1 |  |
| `src/enchants.ts:852` | `piercingEntities` | function | 3 | 0 |  |
| `src/enchants.ts:923` | `SPEAR_CHARGE_SPEED` | const | 3 | 0 |  |

### `src/end_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/end_rules.ts:109` | `CHORUS_BRANCH_CHANCE` | const | 1 | 2 |  |
| `src/end_rules.ts:133` | `ENDERMAN_TELEPORT_MIN` | const | 1 | 2 |  |

### `src/entities.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/entities.ts:342` | `mobBaseHealth` | function | 5 | 0 |  |
| `src/entities.ts:909` | `sheepDyeDecision` | function | 9 | 2 |  |
| `src/entities.ts:993` | `mobBreedState` | function | 2 | 0 |  |

### `src/exhaustion_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/exhaustion_rules.ts:17` | `SPRINT_EXHAUSTION_PER_METER` | const | 1 | 1 |  |
| `src/exhaustion_rules.ts:18` | `WALK_EXHAUSTION_PER_METER` | const | 1 | 1 |  |
| `src/exhaustion_rules.ts:19` | `SWIM_EXHAUSTION_PER_METER` | const | 1 | 1 |  |
| `src/exhaustion_rules.ts:21` | `JUMP_EXHAUSTION` | const | 1 | 1 |  |
| `src/exhaustion_rules.ts:22` | `SPRINT_JUMP_EXHAUSTION` | const | 1 | 1 |  |
| `src/exhaustion_rules.ts:31` | `HUNGER_EFFECT_EXHAUSTION_PER_TICK` | const | 1 | 0 |  |
| `src/exhaustion_rules.ts:41` | `exhaustionToFood` | function | 2 | 0 |  |

### `src/experience.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/experience.ts:57` | `levelProgress` | function | 2 | 1 |  |

### `src/extworldgen.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/extworldgen.ts:56` | `geodeCenter` | function | 6 | 1 |  |
| `src/extworldgen.ts:189` | `coralReefCenter` | function | 4 | 1 |  |
| `src/extworldgen.ts:709` | `extProbeState` | const | 7 | 2 |  |
| `src/extworldgen.ts:895` | `stampGeodeForTest` | const | 3 | 0 |  |

### `src/far_columns.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/far_columns.ts:39` | `exposedIntervals` | function | 2 | 0 |  |

### `src/fire_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fire_registry.ts:18` | `FIRE_TTL` | const | 4 | 1 |  |
| `src/fire_registry.ts:22` | `FIRE_TICK_BUDGET` | const | 2 | 2 |  |
| `src/fire_registry.ts:24` | `FIRE_BURN_SECONDS` | const | 2 | 1 |  |
| `src/fire_registry.ts:26` | `SOUL_FIRE_DAMAGE` | const | 2 | 1 |  |
| `src/fire_registry.ts:109` | `fireCount` | function | 7 | 0 |  |
| `src/fire_registry.ts:111` | `playerBurnState` | function | 6 | 0 |  |
| `src/fire_registry.ts:112` | `resetFires` | function | 9 | 0 |  |

### `src/fishing.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fishing.ts:15` | `FISH_WAIT_MIN` | const | 1 | 2 |  |
| `src/fishing.ts:17` | `FISH_RAIN_WAIT_FACTOR` | const | 1 | 1 |  |
| `src/fishing.ts:21` | `WAIT_FLOOR` | const | 1 | 1 |  |
| `src/fishing.ts:28` | `FISHING_TREASURE` | const | 3 | 0 |  |
| `src/fishing.ts:31` | `FISHING_JUNK` | const | 6 | 3 |  |
| `src/fishing.ts:69` | `FISH_WEIGHTS` | const | 5 | 3 |  |

### `src/fluid.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fluid.ts:102` | `hardenConcreteAround` | function | 8 | 2 |  |
| `src/fluid.ts:287` | `WATER_SOURCE_HEIGHT` | const | 1 | 1 |  |
| `src/fluid.ts:289` | `WATER_FLOW_MIN_HEIGHT` | const | 1 | 1 |  |

### `src/frames.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/frames.ts:145` | `resetFramesRuntime` | function | 2 | 0 |  |
| `src/frames.ts:157` | `restoreFrames` | function | 3 | 1 |  |

### `src/frosted_ice.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/frosted_ice.ts:79` | `frostedIceCells` | function | 7 | 0 |  |

### `src/furnace.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/furnace.ts:30` | `SMELT_SECONDS` | const | 1 | 3 |  |

### `src/fx.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/fx.ts:65` | `PARTICLE_SIZE_FLOOR` | const | 4 | 3 |  |
| `src/fx.ts:66` | `PARTICLE_FADE_FLOOR` | const | 4 | 3 |  |
| `src/fx.ts:189` | `PORTAL_PUFF_INTERVAL` | const | 5 | 1 |  |
| `src/fx.ts:191` | `PORTAL_BURST_GRAVITY` | const | 9 | 1 |  |
| `src/fx.ts:192` | `PORTAL_PUFF_COLOR` | const | 3 | 1 |  |
| `src/fx.ts:194` | `spawnPortalParticles` | function | 5 | 2 |  |
| `src/fx.ts:228` | `BREW_PARTICLE_COUNT` | const | 8 | 2 |  |
| `src/fx.ts:230` | `BREW_PARTICLE_COLORS` | const | 4 | 2 |  |
| `src/fx.ts:232` | `BREW_PARTICLE_GRAVITY` | const | 5 | 1 |  |
| `src/fx.ts:262` | `particleLifeProbe` | function | 14 | 0 |  |

### `src/geology_growth.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/geology_growth.ts:38` | `buddingGrowOnce` | function | 6 | 1 |  |
| `src/geology_growth.ts:59` | `stalactiteColumn` | function | 5 | 2 |  |
| `src/geology_growth.ts:78` | `dripstoneGrowOnce` | function | 4 | 1 |  |
| `src/geology_growth.ts:140` | `resetGeologyGrowthRuntime` | function | 3 | 0 |  |

### `src/geology_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/geology_registry.ts:78` | `registerPointedDripstone` | function | 3 | 1 |  |
| `src/geology_registry.ts:118` | `geologyRegistryReset` | function | 6 | 0 |  |

### `src/gossip.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/gossip.ts:71` | `gossipValue` | function | 8 | 0 |  |
| `src/gossip.ts:86` | `reputationPriceDelta` | function | 2 | 0 |  |
| `src/gossip.ts:106` | `decayGossip` | function | 2 | 1 |  |
| `src/gossip.ts:127` | `resetGossip` | function | 4 | 0 |  |
| `src/gossip.ts:129` | `gossipSize` | function | 2 | 0 |  |
| `src/gossip.ts:132` | `serializeGossip` | function | 1 | 1 |  |
| `src/gossip.ts:142` | `restoreGossip` | function | 1 | 1 |  |

### `src/gui_station.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/gui_station.ts:26` | `StationIoOptions` | type | 2 | 1 |  |

### `src/hopper.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/hopper.ts:27` | `hopperState` | const | 4 | 14 |  |

### `src/interaction.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/interaction.ts:233` | `powderAdjacentWater` | function | 1 | 1 |  |

### `src/lectern.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/lectern.ts:67` | `resetLecternRuntime` | function | 3 | 0 |  |

### `src/lightning_rod.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/lightning_rod.ts:131` | `lightningRodCount` | const | 3 | 0 |  |
| `src/lightning_rod.ts:133` | `lightningRodLitCount` | const | 1 | 0 |  |

### `src/lightning.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/lightning.ts:24` | `THUNDER_MEAN` | const | 2 | 2 |  |
| `src/lightning.ts:26` | `LIGHTNING_RADIUS` | const | 1 | 2 |  |
| `src/lightning.ts:31` | `lightningRoll` | function | 6 | 2 |  |
| `src/lightning.ts:93` | `resetLightningRuntime` | function | 1 | 0 |  |

### `src/llama_inventory.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/llama_inventory.ts:14` | `LLAMA_INVENTORY_TITLE` | const | 3 | 1 |  |
| `src/llama_inventory.ts:16` | `LLAMA_MAX_SLOTS` | const | 3 | 1 |  |
| `src/llama_inventory.ts:19` | `llamaSlotCount` | function | 5 | 2 |  |
| `src/llama_inventory.ts:26` | `llamaStorage` | function | 5 | 1 |  |
| `src/llama_inventory.ts:34` | `equipLlamaChest` | function | 5 | 1 |  |
| `src/llama_inventory.ts:42` | `openLlamaInventory` | function | 2 | 1 |  |

### `src/mesher_materials.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/mesher_materials.ts:80` | `matFarTerrain` | const | 2 | 1 |  |
| `src/mesher_materials.ts:82` | `matWaterFar` | const | 2 | 1 |  |

### `src/mesher.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/mesher.ts:74` | `meshPoolStats` | const | 8 | 6 | globalThis.__mcMeshPool |
| `src/mesher.ts:116` | `meshFallbackStats` | const | 8 | 5 | globalThis.__mcMeshFallback, globalThis.__mcMeshFallback |
| `src/mesher.ts:764` | `streamPerf` | const | 1 | 15 |  |

### `src/mining.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/mining.ts:276` | `PROBE_PICK` | const | 11 | 2 |  |
| `src/mining.ts:279` | `fortuneProbe` | function | 37 | 0 |  |
| `src/mining.ts:284` | `silkProbe` | function | 31 | 0 |  |

### `src/mobrules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/mobrules.ts:246` | `ARROW_DAMAGE` | const | 6 | 1 |  |
| `src/mobrules.ts:300` | `ghastFireballDeflectVelocity` | function | 2 | 0 |  |
| `src/mobrules.ts:380` | `effectiveLight` | function | 3 | 1 |  |
| `src/mobrules.ts:403` | `creeperExplosionDamage` | function | 4 | 0 |  |
| `src/mobrules.ts:414` | `lootingProbe` | const | 23 | 0 |  |
| `src/mobrules.ts:596` | `BARTER_TABLE` | const | 7 | 3 |  |
| `src/mobrules.ts:637` | `GRAZE_MIN` | const | 1 | 2 |  |
| `src/mobrules.ts:677` | `BREED_NEEDS_TAME` | const | 10 | 1 |  |
| `src/mobrules.ts:679` | `BREED_HOSTILE_OK` | const | 6 | 1 |  |
| `src/mobrules.ts:699` | `TEMPT_STOP_DIST` | const | 5 | 1 |  |
| `src/mobrules.ts:760` | `breedHorseStat` | function | 3 | 3 |  |
| `src/mobrules.ts:789` | `HORSE_ARMOR_POINTS` | const | 2 | 5 |  |
| `src/mobrules.ts:863` | `PARROT_TAME_CHANCE` | const | 1 | 1 |  |
| `src/mobrules.ts:865` | `OCELOT_TRUST_CHANCE` | const | 1 | 1 |  |
| `src/mobrules.ts:917` | `EAT_GRASS_MIN` | const | 6 | 2 |  |
| `src/mobrules.ts:922` | `EGG_DELAY_MIN` | const | 6 | 2 |  |
| `src/mobrules.ts:1048` | `SKELETON_STRAFE_FLIP_MIN` | const | 7 | 2 |  |
| `src/mobrules.ts:1188` | `PATROL_ROUTE_POINTS` | const | 7 | 2 |  |
| `src/mobrules.ts:1210` | `FOX_CARRY_POOL` | const | 16 | 3 |  |

### `src/note_instruments.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/note_instruments.ts:56` | `NOTE_INSTRUMENT_IDS` | const | 2 | 0 |  |

### `src/notes.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/notes.ts:18` | `stepFromHit` | const | 8 | 1 |  |
| `src/notes.ts:23` | `melodyForDisc` | function | 3 | 2 |  |
| `src/notes.ts:34` | `jukeboxToggle` | function | 6 | 2 |  |
| `src/notes.ts:75` | `resetNotesRuntime` | function | 2 | 0 |  |

### `src/orbs.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/orbs.ts:41` | `ORB_BASE_VALUES` | const | 5 | 2 |  |
| `src/orbs.ts:47` | `splitOrbs` | function | 21 | 2 |  |
| `src/orbs.ts:62` | `orbSizeOf` | function | 19 | 2 |  |
| `src/orbs.ts:73` | `orbRadiusOf` | function | 17 | 3 |  |
| `src/orbs.ts:79` | `ORB_ATTRACT_RADIUS` | const | 2 | 3 |  |
| `src/orbs.ts:81` | `ORB_COLLECT_RADIUS` | const | 8 | 2 |  |
| `src/orbs.ts:89` | `ORB_BOUNCE` | const | 2 | 1 |  |
| `src/orbs.ts:91` | `ORB_REST` | const | 6 | 2 |  |
| `src/orbs.ts:93` | `ORB_LIFETIME` | const | 5 | 1 |  |
| `src/orbs.ts:95` | `ORB_MERGE_RADIUS` | const | 6 | 1 |  |
| `src/orbs.ts:104` | `orbStep` | function | 15 | 3 |  |

### `src/painting_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/painting_rules.ts:94` | `paintingSizesInSpace` | function | 1 | 1 |  |

### `src/piston_anim.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/piston_anim.ts:18` | `PISTON_ANIM_SECONDS` | const | 3 | 1 |  |
| `src/piston_anim.ts:37` | `animProgress` | function | 5 | 1 |  |

### `src/player.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/player.ts:74` | `BED_FALL_DAMAGE_FACTOR` | const | 10 | 1 |  |

### `src/portal_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/portal_rules.ts:139` | `PORTAL_SCALE` | const | 3 | 2 |  |
| `src/portal_rules.ts:141` | `portalMappedCoord` | function | 5 | 3 |  |

### `src/rail_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/rail_rules.ts:28` | `railShapeOf` | function | 7 | 1 |  |
| `src/rail_rules.ts:55` | `railBaseOf` | function | 1 | 0 |  |

### `src/redstone_ext_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_ext_rules.ts:25` | `DAY_TICKS` | const | 4 | 12 |  |
| `src/redstone_ext_rules.ts:27` | `NOON_START` | const | 5 | 2 |  |
| `src/redstone_ext_rules.ts:29` | `NIGHT_START` | const | 5 | 2 |  |
| `src/redstone_ext_rules.ts:31` | `NIGHT_SKY` | const | 4 | 2 |  |
| `src/redstone_ext_rules.ts:33` | `PRECIP_FACTOR` | const | 4 | 1 |  |
| `src/redstone_ext_rules.ts:35` | `PISTON_PUSH_LIMIT` | const | 1 | 1 |  |
| `src/redstone_ext_rules.ts:46` | `skyLevelAt` | function | 26 | 3 |  |
| `src/redstone_ext_rules.ts:63` | `daylightFactor` | function | 7 | 0 |  |

### `src/redstone_ext.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_ext.ts:1831` | `comparatorLevelState` | function | 9 | 0 |  |

### `src/redstone_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone_rules.ts:50` | `wireDirections` | function | 6 | 2 |  |
| `src/redstone_rules.ts:62` | `qcPoweredByWire` | function | 7 | 1 |  |
| `src/redstone_rules.ts:83` | `WIRE_MAX` | const | 2 | 9 |  |
| `src/redstone_rules.ts:485` | `repeaterLockedBy` | function | 3 | 1 |  |
| `src/redstone_rules.ts:633` | `wirePowerAt` | function | 7 | 0 |  |

### `src/redstone.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/redstone.ts:613` | `redstonePending` | const | 2 | 0 |  |

### `src/render.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/render.ts:100` | `skyGeo` | const | 2 | 3 |  |
| `src/render.ts:101` | `skyWeights` | const | 2 | 2 |  |
| `src/render.ts:146` | `sunGlow` | const | 2 | 2 |  |

### `src/save.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/save.ts:335` | `BACKUP_SLOTS` | const | 4 | 2 |  |
| `src/save.ts:338` | `nextBackupSlot` | const | 8 | 1 |  |

### `src/savedata.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/savedata.ts:48` | `MAX_ENCH_ENTRIES` | const | 2 | 1 |  |
| `src/savedata.ts:92` | `validSlot` | function | 2 | 10 |  |
| `src/savedata.ts:102` | `deserializeSlot` | function | 16 | 9 |  |
| `src/savedata.ts:587` | `remapLegacyItemId` | function | 2 | 3 |  |

### `src/scaffold_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/scaffold_rules.ts:30` | `scaffoldSupported` | function | 12 | 2 |  |
| `src/scaffold_rules.ts:135` | `resetScaffoldRuntime` | function | 5 | 0 |  |
| `src/scaffold_rules.ts:144` | `SCAFFOLD_LANDING_HOOK_KEY` | const | 2 | 1 |  |

### `src/signs.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/signs.ts:26` | `signTextAt` | function | 5 | 2 |  |
| `src/signs.ts:39` | `setSignText` | function | 3 | 1 |  |
| `src/signs.ts:46` | `serializeSigns` | function | 3 | 1 |  |
| `src/signs.ts:52` | `restoreSigns` | function | 3 | 1 |  |
| `src/signs.ts:123` | `signCount` | function | 4 | 0 |  |
| `src/signs.ts:124` | `resetSigns` | function | 4 | 0 |  |

### `src/smithing.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/smithing.ts:62` | `SMITHING_UPGRADES` | const | 13 | 2 |  |
| `src/smithing.ts:80` | `smithingPlan` | function | 16 | 1 |  |
| `src/smithing.ts:225` | `smithingState` | function | 11 | 0 |  |
| `src/smithing.ts:234` | `smithingUiPut` | function | 8 | 0 |  |
| `src/smithing.ts:245` | `smithingUiTakeResult` | function | 6 | 0 |  |
| `src/smithing.ts:247` | `smithingUiClear` | function | 5 | 0 |  |
| `src/smithing.ts:249` | `smithingUiOpen` | function | 6 | 0 |  |
| `src/smithing.ts:250` | `smithingUiClose` | function | 5 | 0 |  |

### `src/spawner_registry.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/spawner_registry.ts:68` | `spawnerCellCount` | function | 3 | 0 |  |
| `src/spawner_registry.ts:69` | `spawnerTypeAt` | function | 5 | 0 |  |
| `src/spawner_registry.ts:73` | `resetSpawnerRegistry` | function | 2 | 1 |  |

### `src/stack_ops.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stack_ops.ts:4` | `stackTotal` | function | 6 | 0 |  |

### `src/stats.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stats.ts:52` | `bumpMinedStat` | function | 1 | 1 |  |
| `src/stats.ts:56` | `bumpCraftedStat` | function | 2 | 0 |  |
| `src/stats.ts:58` | `bumpKillStat` | function | 2 | 0 |  |
| `src/stats.ts:98` | `restoreStats` | function | 1 | 1 |  |
| `src/stats.ts:126` | `snapshotStats` | function | 1 | 1 |  |
| `src/stats.ts:135` | `resetStats` | function | 3 | 0 |  |

### `src/sticky_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/sticky_rules.ts:32` | `STICKY_PUSH_LIMIT` | const | 6 | 2 |  |
| `src/sticky_rules.ts:52` | `stickyAdheres` | function | 7 | 1 |  |
| `src/sticky_rules.ts:58` | `stickyIgnored` | function | 2 | 1 |  |
| `src/sticky_rules.ts:165` | `SLIME_BOUNCE_RATIO` | const | 2 | 1 |  |
| `src/sticky_rules.ts:166` | `SLIME_BOUNCE_CAP` | const | 3 | 1 |  |
| `src/sticky_rules.ts:168` | `HONEY_FALL_FACTOR` | const | 3 | 1 |  |
| `src/sticky_rules.ts:171` | `SLIME_WALK_FACTOR` | const | 3 | 1 |  |
| `src/sticky_rules.ts:172` | `HONEY_WALK_FACTOR` | const | 3 | 1 |  |
| `src/sticky_rules.ts:174` | `HONEY_JUMP_FACTOR` | const | 3 | 1 |  |
| `src/sticky_rules.ts:204` | `SLIME_LAUNCH_SPEED` | const | 3 | 3 |  |
| `src/sticky_rules.ts:250` | `STICKY_RULES_HOOK_KEY` | const | 2 | 1 |  |

### `src/stonecutter.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stonecutter.ts:41` | `stonecutRecipesFor` | function | 4 | 1 |  |
| `src/stonecutter.ts:48` | `isStonecutMaterial` | function | 5 | 1 |  |

### `src/stream.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/stream.ts:461` | `streamDiagnostics` | function | 10 | 0 |  |

### `src/survival_hud.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/survival_hud.ts:60` | `MOON_NAMES` | const | 7 | 1 |  |

### `src/survival.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/survival.ts:53` | `hurtInvulState` | const | 6 | 0 |  |

### `src/tileuv.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/tileuv.ts:13` | `ATLAS_W` | const | 14 | 2 |  |
| `src/tileuv.ts:14` | `ATLAS_H` | const | 15 | 2 |  |
| `src/tileuv.ts:29` | `tileCell` | const | 18 | 1 |  |

### `src/tnt.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/tnt.ts:17` | `TNT_FUSE` | const | 3 | 1 |  |
| `src/tnt.ts:19` | `TNT_MAX_DAMAGE` | const | 3 | 1 |  |
| `src/tnt.ts:21` | `TNT_POWER` | const | 3 | 2 |  |
| `src/tnt.ts:63` | `resetTntRuntime` | function | 4 | 0 |  |
| `src/tnt.ts:68` | `primedCount` | const | 5 | 0 |  |

### `src/trading_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/trading_rules.ts:418` | `PRICE_MULTIPLIER_GEAR` | const | 5 | 0 |  |
| `src/trading_rules.ts:429` | `tradeDiscount` | function | 1 | 0 |  |
| `src/trading_rules.ts:458` | `WANDER_TRADES` | const | 2 | 4 |  |

### `src/trading.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/trading.ts:143` | `pricedTrade` | function | 6 | 1 |  |

### `src/trial_chamber.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/trial_chamber.ts:26` | `TRIAL_RANGE` | const | 3 | 1 |  |
| `src/trial_chamber.ts:27` | `TRIAL_WAVES` | const | 5 | 2 |  |
| `src/trial_chamber.ts:28` | `TRIAL_WAVE_MOBS` | const | 4 | 1 |  |
| `src/trial_chamber.ts:30` | `TRIAL_COOLDOWN` | const | 3 | 1 |  |
| `src/trial_chamber.ts:58` | `trialStats` | const | 4 | 4 |  |
| `src/trial_chamber.ts:199` | `trialSpawnerState` | function | 6 | 0 |  |
| `src/trial_chamber.ts:207` | `resetTrialChamberRuntime` | function | 5 | 0 |  |

### `src/village_rules.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/village_rules.ts:43` | `nutritionOf` | function | 2 | 1 |  |

### `src/wave19_ecology.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wave19_ecology.ts:203` | `mushroomIslandAt` | function | 5 | 2 |  |
| `src/wave19_ecology.ts:216` | `isMushroomIslandAt` | function | 6 | 0 |  |

### `src/wave19_light.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wave19_light.ts:31` | `extLightStats` | const | 7 | 5 |  |
| `src/wave19_light.ts:117` | `clearExtLightCache` | function | 3 | 1 |  |
| `src/wave19_light.ts:131` | `frostWalkerTargets` | function | 8 | 1 |  |

### `src/wonder_fx.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_fx.ts:51` | `WONDER_DRONE_VOICES` | const | 4 | 1 |  |
| `src/wonder_fx.ts:64` | `WONDER_DRONE_DEFAULT` | const | 1 | 2 |  |
| `src/wonder_fx.ts:66` | `wonderDroneVoice` | function | 10 | 1 |  |
| `src/wonder_fx.ts:78` | `WONDER_DRONE_RHYTHMS` | const | 2 | 1 |  |
| `src/wonder_fx.ts:91` | `WONDER_DRONE_RHYTHM_DEFAULT` | const | 2 | 1 |  |
| `src/wonder_fx.ts:93` | `wonderDroneRhythm` | function | 3 | 3 |  |
| `src/wonder_fx.ts:98` | `wonderDroneBeatSec` | function | 2 | 0 |  |
| `src/wonder_fx.ts:102` | `wonderDroneCycleSec` | function | 2 | 0 |  |
| `src/wonder_fx.ts:108` | `wonderDronePulse` | function | 9 | 1 |  |
| `src/wonder_fx.ts:119` | `wonderKinds` | function | 4 | 0 |  |
| `src/wonder_fx.ts:121` | `wonderDef` | function | 11 | 0 |  |
| `src/wonder_fx.ts:167` | `CHALLENGE_PILLAR_HEIGHTS` | const | 2 | 2 |  |
| `src/wonder_fx.ts:173` | `challengePillarDef` | function | 4 | 0 |  |
| `src/wonder_fx.ts:179` | `challengePillarKinds` | function | 1 | 0 |  |
| `src/wonder_fx.ts:191` | `challengePillarState` | function | 2 | 0 |  |

### `src/wonder_r28_compass.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r28_compass.ts:25` | `WONDER_COMPASS_ITEM_DEF` | const | 3 | 1 |  |
| `src/wonder_r28_compass.ts:30` | `WONDER_COMPASS_RECIPE` | const | 5 | 1 |  |
| `src/wonder_r28_compass.ts:33` | `WONDER_COMPASS_ICON_PIXELS` | const | 1 | 1 |  |
| `src/wonder_r28_compass.ts:52` | `WONDER_COMPASS_ICON_PALETTE` | const | 1 | 0 |  |
| `src/wonder_r28_compass.ts:103` | `WONDER_ACHIEVEMENTS` | const | 5 | 1 |  |

### `src/wonder_r28_loot.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r28_loot.ts:55` | `wonderLootKindAt` | function | 5 | 1 |  |

### `src/wonder_r29_alloy.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r29_alloy.ts:49` | `NETHERITE_IDS` | const | 6 | 0 |  |
| `src/wonder_r29_alloy.ts:59` | `ALLOY_ITEM_ENTRIES` | const | 2 | 1 |  |
| `src/wonder_r29_alloy.ts:81` | `ALLOY_RECIPES` | const | 2 | 1 |  |
| `src/wonder_r29_alloy.ts:98` | `ALLOY_FURNACE` | const | 6 | 1 |  |

### `src/wonder_r30_station.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r30_station.ts:41` | `WORKSTATIONS` | const | 5 | 1 |  |
| `src/wonder_r30_station.ts:56` | `STATION_BLOCKS` | const | 9 | 1 |  |
| `src/wonder_r30_station.ts:64` | `STATION_BLOCK_DEFS` | const | 3 | 1 |  |
| `src/wonder_r30_station.ts:123` | `professionOfStation` | function | 14 | 1 |  |

### `src/wonder_r32_altar.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r32_altar.ts:16` | `altarLayout` | function | 3 | 4 |  |

### `src/wonder_r32_dragon.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r32_dragon.ts:89` | `ritualProgress` | function | 4 | 0 |  |
| `src/wonder_r32_dragon.ts:98` | `DRAGON_REGEN_RATE` | const | 4 | 1 |  |
| `src/wonder_r32_dragon.ts:106` | `DRAGON_ACHIEVEMENT` | const | 5 | 0 |  |

### `src/wonder_r33_buried.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r33_buried.ts:25` | `buriedCenter` | function | 2 | 2 |  |

### `src/wonder_r34_wither.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r34_wither.ts:20` | `WITHER_IDS` | const | 4 | 1 |  |
| `src/wonder_r34_wither.ts:75` | `buildWitherMesh` | function | 3 | 1 |  |
| `src/wonder_r34_wither.ts:103` | `WITHER_TALISMAN_DEF` | const | 1 | 0 |  |
| `src/wonder_r34_wither.ts:104` | `NETHER_STAR_DEF` | const | 1 | 0 |  |
| `src/wonder_r34_wither.ts:105` | `SKULL_WITHER_DEF` | const | 1 | 0 |  |
| `src/wonder_r34_wither.ts:112` | `WITHER_TALISMAN_RECIPE` | const | 1 | 0 |  |
| `src/wonder_r34_wither.ts:173` | `WITHER_ACHIEVEMENT` | const | 5 | 0 |  |

### `src/wonder_r35_beacon.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r35_beacon.ts:35` | `BEACON_BLOCK_DEF` | const | 1 | 0 |  |
| `src/wonder_r35_beacon.ts:40` | `BEACON_RECIPE` | const | 1 | 0 |  |
| `src/wonder_r35_beacon.ts:70` | `beaconTier` | function | 3 | 2 |  |
| `src/wonder_r35_beacon.ts:145` | `BEACON_MAX_SLOTS` | const | 1 | 1 |  |
| `src/wonder_r35_beacon.ts:158` | `beaconRegenAmp` | function | 4 | 2 |  |
| `src/wonder_r35_beacon.ts:222` | `BEACON_ACHIEVEMENT` | const | 4 | 0 |  |
| `src/wonder_r35_beacon.ts:226` | `BEACON_BEAM_RADIUS` | const | 2 | 2 |  |
| `src/wonder_r35_beacon.ts:227` | `BEACON_BEAM_HEIGHT` | const | 2 | 2 |  |
| `src/wonder_r35_beacon.ts:229` | `BEACON_BEAM_DEFAULT_COLOR` | const | 2 | 2 |  |

### `src/wonder_r36_ench3.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r36_ench3.ts:22` | `ENCH3_DEFS` | const | 6 | 0 |  |
| `src/wonder_r36_ench3.ts:32` | `ENCH3_EXCLUSIVE` | const | 2 | 0 |  |
| `src/wonder_r36_ench3.ts:40` | `depthStriderMul` | function | 4 | 0 |  |

### `src/wonder_r37_survey.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r37_survey.ts:40` | `SURVEY_RADIUS` | const | 1 | 2 |  |

### `src/wonder_r39_fam_creatures.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_creatures.ts:332` | `creatureDropRoll` | function | 13 | 0 |  |
| `src/wonder_r39_fam_creatures.ts:349` | `CREATURE_MOB_BODY` | const | 5 | 0 |  |
| `src/wonder_r39_fam_creatures.ts:374` | `ENCH_R39_DEFS` | const | 16 | 0 |  |
| `src/wonder_r39_fam_creatures.ts:382` | `CREATURE_ENCH4` | const | 2 | 0 |  |
| `src/wonder_r39_fam_creatures.ts:390` | `ACHV19` | const | 14 | 0 |  |

### `src/wonder_r39_fam_glass_carpet.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_glass_carpet.ts:16` | `GLASS_BASE` | const | 2 | 1 |  |
| `src/wonder_r39_fam_glass_carpet.ts:17` | `CARPET_BASE` | const | 2 | 1 |  |
| `src/wonder_r39_fam_glass_carpet.ts:18` | `GLASS_TILE_BASE` | const | 2 | 1 |  |
| `src/wonder_r39_fam_glass_carpet.ts:19` | `CARPET_TILE_BASE` | const | 2 | 1 |  |

### `src/wonder_r39_fam_stone.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_stone.ts:23` | `STONE_BASE` | const | 3 | 3 |  |
| `src/wonder_r39_fam_stone.ts:24` | `STONE_TILE_BASE` | const | 3 | 2 |  |

### `src/wonder_r39_fam_terracotta.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_terracotta.ts:13` | `TERRACOTTA_BASE` | const | 3 | 0 |  |
| `src/wonder_r39_fam_terracotta.ts:14` | `TILE_BASE` | const | 3 | 2 |  |

### `src/wonder_r39_fam_world.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/wonder_r39_fam_world.ts:26` | `WORLD_BASE` | const | 3 | 3 |  |
| `src/wonder_r39_fam_world.ts:27` | `WORLD_TILE_BASE` | const | 3 | 2 |  |

### `src/worldgen.ts`

| file:line | 名称 | 类型 | 外部引用 | self | 备注 |
|---|---|---|---:|---:|---|
| `src/worldgen.ts:138` | `overworldBiomeNameAt` | function | 5 | 0 |  |
| `src/worldgen.ts:150` | `VILLAGE_VARIANT_INDEX` | const | 2 | 2 |  |
| `src/worldgen.ts:347` | `villageSmithyCenter` | function | 5 | 1 |  |
| `src/worldgen.ts:3645` | `endShipSites` | function | 5 | 3 |  |
| `src/worldgen.ts:3654` | `endShipChestAt` | function | 5 | 1 |  |
| `src/worldgen.ts:3664` | `endOuterIslandAt` | function | 4 | 2 |  |
| `src/worldgen.ts:3674` | `endOuterIslandHeight` | function | 8 | 2 |  |
| `src/worldgen.ts:3690` | `nearestOuterIsland` | function | 6 | 2 |  |
| `src/worldgen.ts:3703` | `endGatewayDestination` | function | 8 | 1 |  |

## 六、扫描口径与已知局限

1. 引用计数按标识符 token 统计（`/[^A-Za-z0-9_$]+/` 切分），因此 `import * as ns` 后的 `ns.name`、
   `typeof import('./x')['name']`、模板字符串里的名字都能命中；反过来，**注释与文档里的提及也计入**，
   所以本清单偏保守（可能把真死代码算成 used，不会把活代码算成 dead）。
2. 声明自身不计入引用：按 `(file, name)` 统计声明记录条数，从该文件词频里等量扣除
   （不是整行剔除——否则「只在另一条声明行里被引用的类型」，如 `createStationIo(o: StationIoOptions)`，会被误判零引用）。
3. 同名导出分属多个模块时无法区分（同一名字互相「洗白」），故 dead 清单里若出现与热点同名的条目，
   需要按 file:line 人工复核。
4. `export { a, b as c }` 这类再导出按 exported 名（c）计入，kind = `re-export`。
5. 未纳入语料：`index.html` 内联脚本、`docs/*` 中的示例代码。
