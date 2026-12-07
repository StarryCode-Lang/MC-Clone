/* 我的世界 — 网页版
 * 成就（Day17；官方 Advancements 的简版，取老版 Achievement 语义）：
 *  - 事件驱动：拾取 / 合成 / 击杀 / 附魔 / 开背包。解锁 → 通知回调（main.ts 注入 showToast）
 *    + markSaveDirty；SaveData.achv: string[] 持久化（可选字段，旧档全空）。
 *  - 触发函数全部幂等（已解锁直接返回 false），核心可注入测试。
 *  - 不 import creative/inventory（经 notifier 回调解耦，避免环形依赖）。
 */
import { markSaveDirty } from './savedata';
import { stats } from './stats';
import {
  BED, BEACON_BLOCK, BOOKSHELF, COBBLE, COBBLED_DEEPSLATE, CRAFTING_TABLE, DEEPSLATE, FURNACE, GRINDSTONE, ICE,
  ITEMS, IT_AXE_I, IT_AXE_S, IT_BEETROOT_SEEDS, IT_BREAD, IT_CAKE, IT_COD, IT_CROSSBOW, IT_DIAMOND,
  IT_DIAMOND_BOOTS, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_HELMET, IT_DIAMOND_LEGGINGS, IT_HONEYCOMB, IT_HONEY_BOTTLE,
  IT_IRON_INGOT, IT_LEATHER, IT_MELON_SEEDS, IT_NETHERITE_INGOT, IT_PICK_I, IT_PICK_S, IT_PUFFERFISH, IT_PUMPKIN_SEEDS,
  IT_SALMON, IT_SEEDS, IT_SHOVEL_I, IT_SHOVEL_S, IT_TROPICAL_FISH, LOG,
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
/** id → 成就定义（解锁时 O(1) 查表，原先每次线性扫 ~90 条） */
const ACH_BY_ID = new Map(ACHIEVEMENTS.map(a => [a.id, a]));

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
  notify?.(ACH_BY_ID.get(id) ?? ACHIEVEMENTS.find(a => a.id === id)!);
  return true;
}

/* ============================================================
   D-2.14：R39-F 家族（19 条）+ beaconMaster / beeFriend 此前只有注册、没有任何事件触发，
   成就面板上永远是 ???。这里把每条接到项目里真实存在的信号上：
     · 拾取类（inventory.addItem → achvPickup）：方块掉落与战利品都走这一条；
     · 合成类（crafting → achvCraft）；
     · 击杀类（entities.killMob → achvKill）；
     · 骑乘类（entities.mountMob → achvRide）；
     · 生物互动（entities_social.ts 剪毛 / 驯服猫，见同批修复）；
     · 进度类（本模块唯一的 0.5s 常驻拍 achvBiome → achvTick）。
   官方口径与本项目可达信号的差异逐条写在触发处注释里（项目缺对应事件信号时按「可通过正常游戏行为达成」
   的最近口径接线，而不是留一条永远不触发的定义）。
============================================================= */
/** 盔甲部件 kind（blocks.ITEMS 的 kind 字段；官方 Suit Up/Cover Me with Diamonds 同为「获得盔甲」口径）。 */
const ARMOR_KINDS: ReadonlySet<string> = new Set(['helmet', 'chestplate', 'leggings', 'boots']);
const DIAMOND_ARMOR: ReadonlySet<number> = new Set([IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS]);
/** 生鱼四件（官方 Fishy Business = 钓到鱼；项目内鱼只来自钓鱼战利品）。 */
const FISH_ITEMS: ReadonlySet<number> = new Set([IT_COD, IT_SALMON, IT_PUFFERFISH, IT_TROPICAL_FISH]);
/** 四种种子（官方 A Seedy Place = 播种；项目播种结算无成就信号，退化为「拿到种子」）。 */
const SEED_ITEMS: ReadonlySet<number> = new Set([IT_SEEDS, IT_BEETROOT_SEEDS, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS]);
/** 「吃 5 种食物」的去重集合（运行时累计；解锁后随存档持久化）。 */
const eatenFoods = new Set<number>();
/** 物品是否为可食物品（blocks.ITEMS.food 有值）。 */
function isFoodItem(type: number): boolean { return ITEMS[type]?.food !== undefined; }
/** 记一次「获得食物」并按去重种数解锁均衡饮食。 */
function noteFood(type: number): void {
  unlock('delicious');
  eatenFoods.add(type);
  if (eatenFoods.size >= 5) unlock('balancedDiet');
}
/** 拾取物品（inventory.addItem 调用）。 */
export function achvPickup(type: number): void {
  if (type === LOG) unlock('gettingWood');
  else if (type === IT_IRON_INGOT) unlock('acquireHardware');
  else if (type === IT_DIAMOND) unlock('diamonds');
  else if (type === IT_LEATHER) unlock('cowTipper');
  else if (type === IT_NETHERITE_INGOT) unlock('alloyAge'); // R62 合金时代：获得下界合金锭（拾取/给予/锻造产出均走 inventory.addItem → achvPickup）
  // —— D-2.14：R39-F 拾取类接线（与上面互不排斥：一次拾取可同时命中多条）——
  if (type === COBBLE) unlock('stoneAge');                      // 石器时代：首次挖到圆石
  if (type === IT_IRON_INGOT) unlock('ironBelly');             // 钢铁肚皮：拿到铁锭（项目内铁锭只有熔炼产出）
  if (type === ICE) unlock('iceBucketChallenge');              // 冰桶挑战：获得冰
  if (type === COBBLED_DEEPSLATE || type === DEEPSLATE) unlock('weNeedToGoDeeper'); // 更深处见：挖到深板岩
  if (type === BED) unlock('sweetDreams');                     // 甜梦：备好床（官方为入睡，项目入睡结算无成就信号）
  if (type === GRINDSTONE) unlock('disenchanted');              // 祛魔：备好砂轮（官方为砂轮祛魔，项目无祛魔事件信号）
  if (type === IT_CROSSBOW) unlock('takeAim');                 // 瞄准：拿到弩（官方为弩击杀，项目无弩命中信号）
  if (type === BEACON_BLOCK) unlock('beaconMaster');           // 信标大师：拿到信标（官方同口径「获得信标」）
  if (type === IT_HONEYCOMB || type === IT_HONEY_BOTTLE) unlock('beeFriend'); // 蜜蜂朋友：从蜂巢收获蜂蜜
  const kind = ITEMS[type]?.kind;
  if (kind !== undefined && ARMOR_KINDS.has(kind)) {
    unlock('suitUp');                                          // 整装待发：获得任意盔甲
    if (DIAMOND_ARMOR.has(type)) unlock('coverMeWithDiamonds'); // 钻石护体：获得钻石盔甲
  }
  if (FISH_ITEMS.has(type)) unlock('fishyBusiness');           // 腥味生意：钓到鱼
  if (SEED_ITEMS.has(type)) unlock('aSeedyPlace');             // 播种：拿到种子（官方为播种）
  if (isFoodItem(type)) noteFood(type);                        // 美味 / 均衡饮食（官方为「吃」，项目进食结算无成就信号）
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
  // —— D-2.14：R39-F 合成类接线 ——
  // 升级啦：石镐（IT_PICK_S）已被既有成就 timeToMine 占用，故取同族的石斧/石锹（官方 Getting an Upgrade 同属石质工具档）。
  if (type === IT_AXE_S || type === IT_SHOVEL_S) unlock('gettingAnUpgrade');
  if (type === BED) unlock('sweetDreams');                     // 甜梦：合成床
  const kind = ITEMS[type]?.kind;
  if (kind !== undefined && ARMOR_KINDS.has(kind)) {
    unlock('suitUp');
    if (DIAMOND_ARMOR.has(type)) unlock('coverMeWithDiamonds');
  }
  if (isFoodItem(type)) noteFood(type);                        // 美味 / 均衡饮食（烤面包等合成食物同样计入）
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
export function achvBeaconator(): void {
  unlock('beaconator'); // R35 信标师
  unlock('beaconMaster'); // D-2.14 信标大师：信标登记（放置/激活）处一并达成（官方同属信标两枚）
}
/** 击杀生物（entities.killMob 调用）。 */
export function achvKill(type: string): void {
  if (type === 'zombie' || type === 'skeleton' || type === 'creeper' || type === 'witch') unlock('monsterHunter');
  if (type === 'glow_squid') unlock('glowAndBehold'); // D-2.14 发光致知：击杀发光鱿鱼（官方同口径）
}
/** 附魔一次（enchanting.takeOffer 调用）。 */
export function achvEnchant(): void { unlock('enchanter'); }
/** 打开背包（menus 调用）。 */
export function achvOpenInventory(): void { unlock('takingInventory'); }
/** 点燃 TNT（interaction 调用）。 */
export function achvTnt(): void { unlock('tntIgnited'); }
/** 喝下药水（进食结算）。 */
export function achvDrinkPotion(): void { unlock('potionDrinker'); }
/** 骑乘载具/坐骑（entities.mountMob 调用，kind = 生物类型）。
 *  D-2.14：原先「非船即算猪」——坐矿车会误开 pigRider，且马/驴等也会误开；
 *  按官方三条各归各的：坐骑猪 → pigRider，乘船 → boatRider，坐矿车 → onARail（在轨道上）。 */
export function achvRide(kind: string): void {
  if (kind === 'boat') unlock('boatRider');
  else if (kind === 'pig') unlock('pigRider');
  else if (kind === 'minecart') unlock('onARail');
}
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
  if (id) {
    unlock(id);
    if (BIOME_ALL.every(x => unlocked.has(x))) unlock('biomeExplorer');
  }
  achvTick(); // D-2.14：进度型成就巡检（本模块唯一的 0.5s 常驻拍入口，与群系无关也照常推进）
}

/** D-2.14 进度型成就巡检：随 achvBiome 的 0.5s 拍推进（survival.difficultySurvivalTick 每 0.5s 调一次 achvBiome）。
 *  官方「Sneak 100」= 潜行 100 格；项目内没有潜行位移计数（player.ts 只累计步行距离 stats.distance），
 *  故按「累计移动 100 格」这一可通过正常游戏行为达成的口径接线。 */
export function achvTick(): void {
  if (stats.distance >= 100) unlock('sneak100');
}

/** D-2.14 剪羊毛（官方 Shear Brilliance）：entities_social.shearMob 调用（玩家剪刀/发射器剪毛）。 */
export function achvShear(): void { unlock('shearBrilliance'); }
/** D-2.14 驯服猫（官方 The Cutest Predator）：entities_social.applyTameCat 调用。 */
export function achvCatTame(): void { unlock('cutestPredator'); }

/** 测试钩子：清空解锁状态（连带清空运行时累计的「吃过的食物种类」集合）。 */
export function resetAchievements(): void { unlocked.clear(); eatenFoods.clear(); }

/* —— 存档钩子（save.ts 全局钩子模式）—— */
(globalThis as Record<string, unknown>).__achvSerializer = () => Array.from(unlocked);
export function restoreAchievements(obj: unknown): void {
  unlocked.clear();
  if (Array.isArray(obj)) for (const id of obj) if (typeof id === 'string' && DEF_IDS.has(id)) unlocked.add(id);
}
(globalThis as Record<string, unknown>).__achvRestorer = restoreAchievements;
