/* 我的世界 — 网页版
 * 成就（Day17；官方 Advancements 的简版，取老版 Achievement 语义）：
 *  - 事件驱动：拾取 / 合成 / 击杀 / 附魔 / 开背包。解锁 → 通知回调（main.ts 注入 showToast）
 *    + markSaveDirty；SaveData.achv: string[] 持久化（可选字段，旧档全空）。
 *  - 触发函数全部幂等（已解锁直接返回 false），核心可注入测试。
 *  - 不 import creative/inventory（经 notifier 回调解耦，避免环形依赖）。
 */
import { markSaveDirty } from './savedata';
import {
  BOOKSHELF, CRAFTING_TABLE, FURNACE, IT_AXE_I, IT_BREAD, IT_CAKE, IT_DIAMOND, IT_IRON_INGOT, IT_LEATHER,
  IT_NETHERITE_INGOT, IT_PICK_I, IT_PICK_S, IT_SHOVEL_I, LOG,
} from './blocks';

export interface AchvDef { id: string; zh: string; en: string }

/** 成就注册表（官方 /w/Tutorial/Achievement guide 的可达子集；只追加）。 */
export const ACHIEVEMENTS: readonly AchvDef[] = [
  { id: 'takingInventory', zh: '打开背包', en: 'Taking Inventory' },
  { id: 'gettingWood', zh: '获得木头', en: 'Getting Wood' },
  { id: 'benchmarking', zh: '合成工作台', en: 'Benchmarking' },
  { id: 'timeToMine', zh: '石镐！', en: 'Time to Mine!' },
  { id: 'hotTopic', zh: '热点', en: 'Hot Topic' },
  { id: 'acquireHardware', zh: '获得硬件', en: 'Acquire Hardware' },
  { id: 'diamonds', zh: '钻石！', en: 'DIAMONDS!' },
  { id: 'cowTipper', zh: '皮革', en: 'Cow Tipper' },
  { id: 'monsterHunter', zh: '猎杀怪物', en: 'Monster Hunter' },
  { id: 'enchanter', zh: '附魔师', en: 'Enchanter' },
  // —— 批 I（D47）成就扩展 II ——
  { id: 'tntIgnited', zh: '点燃 TNT', en: 'Boom Goes the TNT' },
  { id: 'potionDrinker', zh: '干杯', en: 'A Furious Cocktail' },
  { id: 'pigRider', zh: '当猪骑士', en: 'When Pigs Fly' },
  { id: 'boatRider', zh: '扬帆起航', en: 'Setting Sail' },
  { id: 'ironDoorOpened', zh: '红石开门', en: 'Iron Belly' },
  // —— 第三轮 30 天（D63+）成就扩展 III（驯服/构造/格挡为本项目自制成就，先例：tntIgnited）——
  { id: 'tameWolf', zh: '驯服高手', en: 'Best Friends Forever' },
  { id: 'ironGolem', zh: '钢铁守护者', en: 'Iron Golem Builder' },
  { id: 'milkDrinker', zh: '一杯牛奶', en: 'A Balanced Diet' },
  { id: 'shieldBlock', zh: '格挡专家', en: 'Feel the Block' },
  { id: 'phantomBane', zh: '制服幻翼', en: 'Phantom Bane' },
  // —— 第四轮 30 天（D121）成就扩展 IV（繁殖官方成就；药水箭/忠诚/探险家地图/附魔金苹果为本项目自制，先例同上）——
  { id: 'breeder', zh: '生生不息', en: 'The Parrots and the Bats' },
  { id: 'tippedBolt', zh: '药水箭命中', en: 'Tipped Bolt' },
  { id: 'returnToSender', zh: '物归原主', en: 'Return to Sender' },
  { id: 'pathfinder', zh: '寻路者', en: 'Pathfinder' },
  { id: 'overpowered', zh: '不得了', en: 'Overpowered' },
  { id: 'raidWinner', zh: '村庄守护者', en: 'Raid Winner' }, // D180 袭击胜利（R6-C）
  { id: 'channelingBolt', zh: '引雷针', en: 'Channeling Bolt' }, // D210 引雷命中（R7-C）
  { id: 'dungeonFound', zh: '地下探险家', en: 'Dungeon Explorer' }, // D216 发现地牢（R7-D）
  { id: 'fisherman', zh: '渔夫', en: 'Fisherman' }, // R8-A D225 累计钓鱼 10 次
  { id: 'brewer', zh: '酿造师', en: 'Brewer' }, // R8-A D225 首次酿造成功
  // —— R9-H（D273）成就扩展 V（官方老版成就）——
  { id: 'moarTools', zh: '更好的工具', en: 'MOAR Tools' }, // 合成铁镐/斧/锹之一
  { id: 'bakeBread', zh: '烤面包', en: 'Bake Bread' },      // 用小麦合成面包
  { id: 'theLie', zh: '谎言', en: 'The Lie' },              // 烤蛋糕
  { id: 'sniperDuel', zh: '狙击手对决', en: 'Sniper Duel' }, // 50 格外一箭击杀骷髅
  { id: 'librarian', zh: '图书管理员', en: 'Librarian' },   // R10-I 合成书架（官方老版 Librarian）
  { id: 'overkill', zh: '致命一击', en: 'Overkill' },       // R10-I 单击 ≥9 颗心（18 点，官方 Overkill）
  { id: 'stickySituation', zh: '黏黏糊糊', en: 'Sticky Situation' }, // R12-G D359 饮用蜂蜜瓶（官方 Bedrock 成就）
  // R28 时代地标探索五成就（wonder_fx 邻近触发 achvWonder）
  { id: 'wonderAncient', zh: '远古之旅', en: 'Ancient Expedition' },
  { id: 'wonderClassical', zh: '古典巡礼', en: 'Classical Tour' },
  { id: 'wonderMedieval', zh: '中世纪编年', en: 'Medieval Chronicle' },
  { id: 'wonderIndustrial', zh: '蒸汽时代', en: 'Age of Steam' },
  { id: 'wonderFuture', zh: '未来回响', en: 'Echoes of Tomorrow' },
  { id: 'freeTheEnd', zh: '解放末地', en: 'Free the End' }, // R32 末影龙
  { id: 'theBeginning', zh: '开端', en: 'The Beginning' }, // R34 凋灵
  { id: 'beaconator', zh: '信标师', en: 'The Beaconator' }, // R35 信标
  // —— R39-F 官方成就补齐 19 条（触发点见 wonder_r39_fam_creatures 注释；3 条代表性已接线）——
  // 烤面包/谎言 已由上方 R9-H 段注册（官方同一成就），此处不重复登记——
  // 重复条目会让成就面板列出同名两行、且「已解锁 X/N」分母虚高（DEF_IDS 是 Set，解锁只认一条）。
  { id: 'stoneAge', zh: '石器时代', en: 'Stone Age' },             // 首次挖到圆石
  { id: 'gettingAnUpgrade', zh: '升级啦', en: 'Getting an Upgrade' }, // 合成石镐
  { id: 'suitUp', zh: '整装待发', en: 'Suit Up' },                 // 穿任意盔甲
  { id: 'coverMeWithDiamonds', zh: '钻石护体', en: 'Cover Me with Diamonds' }, // 穿钻石甲
  { id: 'ironBelly', zh: '钢铁肚皮', en: 'Iron Belly' },           // 熔铁
  { id: 'fishyBusiness', zh: '腥味生意', en: 'Fishy Business' },   // 钓鱼
  { id: 'delicious', zh: '美味', en: 'Delicious' },                // 吃食物
  { id: 'balancedDiet', zh: '均衡饮食', en: 'A Balanced Diet' },   // 吃 5 种食物
  { id: 'onARail', zh: '在轨道上', en: 'On A Rail' },              // 坐矿车
  { id: 'aSeedyPlace', zh: '播种', en: 'A Seedy Place' },          // 种植作物
  { id: 'sweetDreams', zh: '甜梦', en: 'Sweet Dreams' },           // 床入睡
  { id: 'cutestPredator', zh: '最萌捕手', en: 'The Cutest Predator' }, // 驯服猫
  { id: 'glowAndBehold', zh: '发光致知', en: 'Glow and Behold' },  // 发光鱿鱼击杀近似
  { id: 'sneak100', zh: '潜行 100', en: 'Sneak 100' },             // 潜行累计 10 分钟
  { id: 'disenchanted', zh: '祛魔', en: 'Disenchanted' },          // 砂轮祛魔
  { id: 'shearBrilliance', zh: '剪羊毛', en: 'Shear Brilliance' }, // 剪羊毛
  { id: 'takeAim', zh: '瞄准', en: 'Take Aim' },                   // 弩命中
  { id: 'iceBucketChallenge', zh: '冰桶挑战', en: 'Ice Bucket Challenge' }, // R39-F：获得浮冰
  { id: 'weNeedToGoDeeper', zh: '我们得再深一点', en: 'We Need to Go Deeper' }, // R39-F：挖到深板岩
  // —— R62 成就扩展 VI（维度/合金/信标/蜂蜜；触发函数见文件尾部 R62 段与接线点注释）——
  { id: 'netherVisitor', zh: '下界来客', en: 'Nether Bound' },   // 首次进入 nether 维度
  { id: 'endWalker', zh: '末地行者', en: 'The End Walker' },     // 首次进入 end 维度
  { id: 'alloyAge', zh: '合金时代', en: 'Netherite Age' },       // 获得下界合金锭
  { id: 'beaconMaster', zh: '信标大师', en: 'Beacon Master' },   // 激活信标
  { id: 'beeFriend', zh: '蜜蜂朋友', en: 'Bee Friend' },         // 首次采集蜂蜜
  // —— 第16波 群系探索成就（survival.difficultySurvivalTick 0.5s 拍调用 achvBiome）——
  { id: 'biomeMeadow', zh: '草甸漫游', en: 'Meadow Wanderer' },
  { id: 'biomeTaiga', zh: '针叶林行者', en: 'Taiga Walker' },
  { id: 'biomeSavanna', zh: '热带草原旅人', en: 'Savanna Traveler' },
  { id: 'biomeBadlands', zh: '恶地探险', en: 'Badlands Explorer' },
  { id: 'biomeCherryGrove', zh: '樱花树下', en: 'Under the Cherry Blossoms' },
  { id: 'biomeBambooJungle', zh: '竹林深处', en: 'Bamboo Grove' },
  { id: 'biomeExplorer', zh: '群系环游', en: 'Biome Circuit' },
];
const DEF_IDS = new Set(ACHIEVEMENTS.map(a => a.id));

/** 已解锁集合（存档持久化）。 */
export const unlocked = new Set<string>();

let notify: ((a: AchvDef) => void) | null = null;
/** 注入解锁通知（main.ts 注入 showToast；测试可注入捕获器）。 */
export function setAchvNotifier(fn: (a: AchvDef) => void): void { notify = fn; }

/** 解锁核心：未解锁则登记并通知；返回是否刚刚解锁（幂等）。 */
function unlock(id: string): boolean {
  if (!DEF_IDS.has(id) || unlocked.has(id)) return false;
  unlocked.add(id);
  markSaveDirty();
  notify?.(ACHIEVEMENTS.find(a => a.id === id)!);
  return true;
}

/** 拾取物品（inventory.addItem 调用）。 */
export function achvPickup(type: number): void {
  if (type === LOG) unlock('gettingWood');
  else if (type === IT_IRON_INGOT) unlock('acquireHardware');
  else if (type === IT_DIAMOND) unlock('diamonds');
  else if (type === IT_LEATHER) unlock('cowTipper');
  else if (type === IT_NETHERITE_INGOT) unlock('alloyAge'); // R62 合金时代：获得下界合金锭（拾取/给予/锻造产出均走 inventory.addItem → achvPickup）
}
/** 合成产物（crafting 结算调用）。 */
export function achvCraft(type: number): void {
  if (type === CRAFTING_TABLE) unlock('benchmarking');
  else if (type === IT_PICK_S) unlock('timeToMine');
  else if (type === FURNACE) unlock('hotTopic');
  // R9-H D273 官方成就三连：铁工具三件套 / 烤面包 / 谎言（蛋糕）
  else if (type === IT_PICK_I || type === IT_AXE_I || type === IT_SHOVEL_I) unlock('moarTools');
  else if (type === IT_BREAD) unlock('bakeBread');
  else if (type === IT_CAKE) unlock('theLie');
  else if (type === BOOKSHELF) unlock('librarian'); // R10-I D303 官方 Librarian：合成书架
  else if (type === IT_NETHERITE_INGOT) unlock('alloyAge'); // R62：合成/锻造产出入账（crafting achvCraft 调用）
}
/** R9-H D273 狙击手对决：50 格外一箭击杀骷髅（fx 箭命中致死处调用）。 */
export function achvSniper(): void { unlock('sniperDuel'); }
/** R10-I D303 致命一击：单击 ≥18 点（官方 Overkill：9 颗心）。 */
export function achvOverkill(): void { unlock('overkill'); }
/** R12-G D359 官方 Sticky Situation：饮用蜂蜜瓶。 */
export function achvHoney(): void { unlock('stickySituation'); }

/** R28 时代地标邻近解锁：kind → 时代映射（wonder_fx 调用；不在映射内的 kind 不触发）。 */
const WONDER_ERA: Record<string, string> = {
  giza: 'wonderAncient', babel: 'wonderAncient', gardens: 'wonderAncient', obelisk: 'wonderAncient', wonder: 'wonderAncient', ziggurat: 'wonderAncient',
  parthenon: 'wonderClassical', pantheon: 'wonderClassical', colosseum: 'wonderClassical', aqueduct: 'wonderClassical', helios: 'wonderClassical', colossus: 'wonderClassical',
  cathedral: 'wonderMedieval', greatwall: 'wonderMedieval', skycastle: 'wonderMedieval', windmills: 'wonderMedieval', citadel: 'wonderMedieval',
  lighthouse: 'wonderIndustrial', factory: 'wonderIndustrial', bridge: 'wonderIndustrial', airship: 'wonderIndustrial',
  megatower: 'wonderFuture', elevator: 'wonderFuture', orbital: 'wonderFuture', inverted: 'wonderFuture', ring: 'wonderFuture',
};
export function achvWonder(kind: string): void { const id = WONDER_ERA[kind]; if (id) unlock(id); }
export function achvDragonKilled(): void { unlock('freeTheEnd'); } // R32 末影龙击杀
export function achvWitherKilled(): void { unlock('theBeginning'); } // R34 凋灵击杀
export function achvBeaconator(): void { unlock('beaconator'); } // R35 信标师
export function achvStoneAge(): void { unlock("stoneAge"); }            // R39-F：achvPickup 挖石触发
export function achvSuitUp(): void { unlock("suitUp"); }                // R39-F：armor 装备触发
export function achvCoverDiamonds(): void { unlock("coverMeWithDiamonds"); } // R39-F：钻石甲装备触发
export function achvDelicious(): void { unlock("delicious"); }          // R39-F：吃食物触发
/** 击杀生物（entities.killMob 调用）。 */
export function achvKill(type: string): void {
  if (type === 'zombie' || type === 'skeleton' || type === 'creeper' || type === 'witch') unlock('monsterHunter');
}
/** 附魔一次（enchanting.takeOffer 调用）。 */
export function achvEnchant(): void { unlock('enchanter'); }
/** 打开背包（menus 调用）。 */
export function achvOpenInventory(): void { unlock('takingInventory'); }
/** 点燃 TNT（interaction 调用）。 */
export function achvTnt(): void { unlock('tntIgnited'); }
/** 喝下药水（进食结算）。 */
export function achvDrinkPotion(): void { unlock('potionDrinker'); }
/** 骑上鞍猪 / 乘船（mountMob 调用）。 */
export function achvRide(kind: string): void { unlock(kind === 'boat' ? 'boatRider' : 'pigRider'); }
/** 红石开启铁门（redstone 变更应用时）。 */
export function achvIronDoor(): void { unlock('ironDoorOpened'); }
/* —— 第三轮 30 天（D63+）触发函数（entities/interaction/survival 接线）—— */
/** 驯服狼成功（entities 驯服结算）。 */
export function achvTameWolf(): void { unlock('tameWolf'); }
/** 构造出铁傀儡（entities 构造结算）。 */
export function achvGolemBuilt(): void { unlock('ironGolem'); }
/** 喝下奶桶（清除状态效果的饮用结算）。 */
export function achvMilkDrunk(): void { unlock('milkDrinker'); }
/** 盾牌格挡成功（survival.damage 格挡分支）。 */
export function achvShieldBlock(): void { unlock('shieldBlock'); }
/** 击杀幻翼（entities 击杀结算）。 */
export function achvPhantomKilled(): void { unlock('phantomBane'); }
// —— 第四轮 D121 ——
export function achvBreed(): void { unlock('breeder'); }
export function achvTippedHit(): void { unlock('tippedBolt'); }
export function achvLoyaltyReturn(): void { unlock('returnToSender'); }
export function achvExplorerMap(): void { unlock('pathfinder'); }
export function achvEnchApple(): void { unlock('overpowered'); }
// —— 第六轮 R6-C ——
/** 袭击胜利（raid.victory 结算）。 */
export function achvRaidWin(): void { unlock('raidWinner'); }
// —— 第七轮 R7-C ——
/** 引雷附魔命中（fx 三叉戟命中结算）。 */
export function achvChanneling(): void { unlock('channelingBolt'); }
/** 发现地牢（entities 慢速扫描：接近地牢中心触发）。 */
export function achvDungeonFound(): void { unlock('dungeonFound'); }
/** 渔夫（钓鱼收竿累计 10 次；interaction 结算）。 */
export function achvFisherman(): void { unlock('fisherman'); }
/** 酿造师（首次酿造成功；brew 结算）。 */
export function achvBrewer(): void { unlock('brewer'); }

// —— R62 成就扩展 VI 触发函数（对应接线模块不在本次白名单：只定义 + 注明接线点，后续接线调用）——
/** R62 下界来客：首次进入 nether 维度。
 *  接线点：main.ts 启动分支（config.NETHER_WORLD = true 时调用一次）或下界传送门跨世界
 *  传送结算处（interaction.ts 门块；main.ts/interaction.ts/config.ts 均不在 R62 白名单）。 */
export function achvNetherEnter(): void { unlock('netherVisitor'); }
/** R62 末地行者：首次进入 end 维度。
 *  接线点：同 achvNetherEnter（config.END_WORLD 启动分支 / 末地传送门传送结算处）。 */
export function achvEndEnter(): void { unlock('endWalker'); }
/** R62 信标大师：激活信标。
 *  接线点：interaction.ts:545（BEACON_BLOCK 放置/激活登记处，与 achvBeaconator 并列调用）。 */
export function achvBeaconMaster(): void { unlock('beaconMaster'); }
/** R62 蜜蜂朋友：首次采集蜂蜜（满巢玻璃瓶采集）。
 *  接线点：interaction.ts:1026（蜂蜜采集结算处，与 achvHoney 并列调用）。 */
export function achvBeeFriend(): void { unlock('beeFriend'); }

/* —— 第16波：群系探索成就（overworldBiomeAt 的 7 个新命名群系；全部 6 条 → 群系环游）—— */
const BIOME_ACHV: Record<string, string> = {
  meadow: 'biomeMeadow', taiga: 'biomeTaiga', savanna: 'biomeSavanna',
  badlands: 'biomeBadlands', cherry_grove: 'biomeCherryGrove', bamboo_jungle: 'biomeBambooJungle',
};
const BIOME_ALL = ['biomeMeadow', 'biomeTaiga', 'biomeSavanna', 'biomeBadlands', 'biomeCherryGrove', 'biomeBambooJungle'] as const;
export function achvBiome(biome: string): void {
  const id = BIOME_ACHV[biome];
  if (!id) return;
  unlock(id);
  if (BIOME_ALL.every(x => unlocked.has(x))) unlock('biomeExplorer');
}

/** 测试钩子：清空解锁状态。 */
export function resetAchievements(): void { unlocked.clear(); }

/* —— 存档钩子（save.ts 全局钩子模式）—— */
(globalThis as Record<string, unknown>).__achvSerializer = () => Array.from(unlocked);
export function restoreAchievements(obj: unknown): void {
  unlocked.clear();
  if (Array.isArray(obj)) for (const id of obj) if (typeof id === 'string' && DEF_IDS.has(id)) unlocked.add(id);
}
(globalThis as Record<string, unknown>).__achvRestorer = restoreAchievements;
