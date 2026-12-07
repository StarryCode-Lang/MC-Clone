/* 我的世界 — 网页版
 * 生物互动 API：剪毛/染色/名牌/喂食/繁殖/治疗/驯服/骑乘驯化/装备/拴绳
 * （自 entities.ts 拆出，R41 减量；纯状态机 + 事件副作用，不含逐帧 AI 循环）
 * 与 entities.ts 构成受控 ESM 环：本模块只在函数体内回调 spawnMobAt/mobs/killMob。 */
import { achvBreed, achvCatTame, achvShear, achvTameWolf } from './achievements';
import { sndMobAt } from './audio';
import { IT_LEAD, IT_WOLF_ARMOR } from './blocks';
import { burst, spawnDrop } from './fx';
import { GOSSIP_CURE_SPREAD_RADIUS, addGossip } from './gossip';
import { applyHorseArmor, applyLlamaCarpet, applyShearedLook, applyW9Variant, applyWolfArmor, applyWolfVariant, releaseMobModel } from './mob_models';
import { BABY_FEED_SPEEDUP, BABY_GROW_SECONDS, BARTER_SECONDS, BREED_COOLDOWN, HORSE_ATTR, LEASH, LOVE_SECONDS, WOLF, WOOL_OF_COLOR, babySheepColor, breedHorseStats, breedXp, canEnterLove, canPair, damageAfterHorseArmor, grazeDelay, horseArmorPointsOf, horseTameAttempt, horseTameThreshold, isBreedFood, isRideTameType, llamaBreedStrength, llamaChestSlots, shearWool, sheepColorIndex, sheepColorOfDye } from './mobrules';
import { spawnOrbs } from './orbs';
import { player } from './player';
import { markSaveDirty } from './savedata';
import { damage } from './survival';
import { VILLAGER_BABY_GROW_SECONDS, canVillageBreed, countVillagePopulation, cureSeconds, isVillagerFood, villageKeyOf, villagerFeed } from './rules/village_rules';
import { W9_AI, WOLF_ARMOR_MAX_DURABILITY, armadilloRolledDamage, axolotlBreedVariant, frogTadpoleCount, goatBreedScreaming, goatColorByte, goatScreamingOf, pandaVariantRoll, wolfArmorAbsorb, wolfArmorRepair } from './wonders/wonder_r87_wave9.ts';
import { villageNear } from './worldgen';
import type { Group } from 'three'; // D-2.10：仅类型用途（把 Mob.cracks 收窄成模型池的 Group[]）
import { mobs, spawnMobAt, killMob, mobBlockedAt, releaseVillagerStation, baseHealth, villagerTradeSeed } from './entities';
import type { Mob } from './entities';

export function startPiglinBarter(m: Mob): boolean {
  if (!m || m.type !== 'piglin' || m.dying !== undefined || m.barterT !== undefined) return false;
  m.barterT = BARTER_SECONDS;
  m.barterN = (m.barterN ?? 0) + 1;
  return true;
}
/** 剪羊毛：只有未剪毛的羊有效。返回剪下的羊毛数量（0 = 剪不到）。 */
export function shearMob(m: Mob, random: () => number = Math.random): number {
  if (!m || m.type !== 'sheep' || m.sheared || m.dying !== undefined) return 0;
  m.sheared = true;
  m.grazeT = grazeDelay(random); // 剪毛后隔几秒才开始找草吃
  applyShearedLook(m);
  achvShear(); // D-2.14 成就：剪羊毛（官方 Shear Brilliance）
  return shearWool(random);
}
/** 剪毛掉落物类型（官方：剪对应色羊毛 1–3 个；interaction 剪毛路径与测试共用）。 */
export function shearDropType(m: Mob): number {
  return m && m.type === 'sheep' ? WOOL_OF_COLOR[sheepColorIndex(m.color ?? 0)] : 0;
}
/** R80 命名牌（官方 Name Tag）：给生物命名（>0 时免 despawn，见 updateMobs despawn 豁免）。
 *  名字收敛为非空 ≤50 字符（官方铁砧/命名牌上限 50）；随存档持久化。 */
export function applyNameTag(m: Mob | null | undefined, rawName: string): string | null {
  if (!m || m.dying !== undefined) return null;
  const name = rawName.trim().slice(0, 50);
  if (!name) return null;
  m.name = name;
  markSaveDirty();
  return name;
}
/** R80 哞菇剪菇（官方 /w/Mooshroom：shears → 5 mushrooms + 变回牛）：原位替换为牛（幼崽不可剪）。
 *  本项目无菌类物品——掉 5 蘑菇不实现（R79 蘑菇煲同类边界），核心语义「剪后变牛」保留。 */
export function shearMooshroom(m: Mob): boolean {
  if (!m || m.type !== 'mooshroom' || m.dying !== undefined || m.baby) return false;
  const i = mobs.indexOf(m);
  if (i < 0) return false;
  const cow = spawnMobAt(Math.floor(m.pos.x), Math.floor(m.pos.z), 'cow');
  cow.pos.set(m.pos.x, m.pos.y, m.pos.z);
  cow.yaw = m.yaw;
  cow.group.position.copy(cow.pos);
  disposeMob(m);
  mobs.splice(i, 1);
  return true;
}

/* —— 染色（官方 Dye#Sheep / Sheep#Dye）——
 * 手持染料右键羊 → 变色；同色无效不消耗；剪过毛的羊官方不可染色（"A sheared sheep cannot be
 * dyed until its wool grows back"）。白 = 骨粉（官方 Bedrock 同一物品）。
 * 判定为纯函数（sheepDyeDecision，只读不写）；applySheepDye 负责落状态与外观。
 * 返回值供 interaction 决定是否消耗手持物：'dyed' = 变色成功（消耗 1 染料）；
 * 'same' = 同色（不消耗）；'sheared' = 已剪毛不可染（不消耗）；'refuse' = 非羊/濒死/非染料（不消耗）。 */
export type SheepDyeResult = 'dyed' | 'same' | 'sheared' | 'refuse';
export function sheepDyeDecision(m: Mob | null | undefined, dyeItem: number): SheepDyeResult {
  if (!m || m.type !== 'sheep' || m.dying !== undefined) return 'refuse';
  const color = sheepColorOfDye(dyeItem);
  if (color < 0) return 'refuse';
  if (m.sheared) return 'sheared'; // 官方：剪过毛的羊长回羊毛前不可染色
  if (color === (m.color ?? 0)) return 'same'; // 同色无效不消耗
  return 'dyed';
}
/** 应用染色：只更新 color 与外观，不改 sheared 状态（官方 dyed→sheared→regrow 长出新色）。 */
export function applySheepDye(m: Mob | null | undefined, dyeItem: number): SheepDyeResult {
  const r = sheepDyeDecision(m, dyeItem);
  if (r !== 'dyed' || !m) return r;
  m.color = sheepColorOfDye(dyeItem);
  applyShearedLook(m);
  return r;
}
/** 右键喂食（官方 Breeding）：成年动物进入求爱期；幼崽每次缩短 10% 剩余成长时间。
 *  返回 'love'（进入求爱）/ 'baby'（加速成长）/ 'waiting'（已在求爱期）/ 'refuse'（不接受）。 */
export function feedMob(m: Mob, item: number): 'love' | 'baby' | 'waiting' | 'refuse' {
  if (!m || m.dying !== undefined) return 'refuse';
  if (m.baby) {
    if (!isBreedFood(m.type, item)) return 'refuse';
    const left = m.growT ?? BABY_GROW_SECONDS;
    // 官方：每次喂食缩短剩余时间 10%，剩余不足 9 秒时不再生效
    if (left > 9) m.growT = left * (1 - BABY_FEED_SPEEDUP);
    return 'baby';
  }
  // 第18波 村民繁殖（官方 /w/Breeding）：营养点数累计到 12 才进入求爱（面包 4 / 其余 1）。
  if (m.type === 'villager') {
    if (!isVillagerFood(item)) return 'refuse';
    if ((m.loveT ?? 0) > 0) return 'waiting';
    if (!canEnterLove('villager', m.breedCd ?? 0, false, true)) return 'refuse';
    const r = villagerFeed(m.foodPoints ?? 0, item);
    m.foodPoints = r.points;
    if (!r.willing) return 'waiting';
    m.foodPoints = 0; // 达到 12：消耗全部意愿营养并进入求爱
    m.loveT = LOVE_SECONDS;
    return 'love';
  }
  if (!isBreedFood(m.type, item) || !canEnterLove(m.type, m.breedCd ?? 0, m.hostile, m.tame === true)) return 'refuse';
  if ((m.loveT ?? 0) > 0) return 'waiting';
  m.loveT = LOVE_SECONDS;
  return 'love';
}
/* ============================================================
   第18波 僵尸村民治愈（官方 /w/Zombie_Villager）
   ============================================================ */
/** 右键金苹果：虚弱 + 金苹果 → 开始转化（180–300s 掷定）。返回 'started' / 'noweakness' / 'refuse'。 */
export function applyCureGoldenApple(m: Mob | null | undefined): 'started' | 'noweakness' | 'refuse' {
  if (!m || m.type !== 'zombie_villager' || m.dying !== undefined) return 'refuse';
  if (m.cureT !== undefined) return 'refuse';
  if (!(m.weakT !== undefined && m.weakT > 0)) return 'noweakness';
  m.weakT = 0;
  m.cureT = cureSeconds();
  markSaveDirty();
  return 'started';
}
/** 转化完成：僵尸村民 → 村民（保留职业/交易种子；永久 major_positive 声望 + 附近 minor_positive）。 */
export function completeCure(m: Mob): void {
  const i = mobs.indexOf(m);
  if (i < 0) return;
  const v = spawnMobAt(Math.floor(m.pos.x), Math.floor(m.pos.z), 'villager', m.home ?? undefined);
  v.pos.set(m.pos.x, m.pos.y, m.pos.z);
  v.group.position.copy(v.pos);
  v.yaw = m.yaw;
  v.health = baseHealth('villager');
  v.tradeSeed = m.tradeSeed ?? villagerTradeSeed(v);
  v.prof = m.prof;
  v.station = m.station;
  v.cured = true;
  // 声望：治愈者本人 major_positive（永久、不可传播）；附近村民 minor_positive（官方 Java 传播近似）
  addGossip(v.tradeSeed, 'major_positive', 1);
  for (const o of mobs) {
    if (o.type !== 'villager' || o.dying !== undefined) continue;
    if (o === v) continue;
    if (Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) > GOSSIP_CURE_SPREAD_RADIUS) continue;
    addGossip(o.tradeSeed ?? villagerTradeSeed(o), 'minor_positive', 1);
  }
  burst(v.pos.x, v.pos.y + 1, v.pos.z, 0xff6aa8);
  disposeMob(m);
  mobs.splice(i, 1);
  markSaveDirty();
}
/** 测试钩子：求爱 / 冷却 / 幼崽状态。 */
export function mobBreedState(m: Mob) {
  return { loveT: m.loveT ?? 0, breedCd: m.breedCd ?? 0, baby: m.baby === true, growT: m.growT ?? 0 };
}
/** 繁殖配对（每 0.5s 扫描一次）：两只同类都在求爱期且相距 8 格内 → 生一只幼崽，双方进入 5 分钟冷却。
 *  R80：官方 Breeding 掉落 1-7 经验（经验球）；玩家喂食繁殖的狐狸幼崽获得信任（官方 trusted fox）；
 *  狼幼崽随机继承一亲本的毛色变体（官方 variant inheritance 近似）。 */
export function tryBreed() {
  for (let i = 0; i < mobs.length; i++) {
    const a = mobs[i];
    if (a.dying !== undefined || a.baby || !((a.loveT ?? 0) > 0)) continue;
    for (let j = i + 1; j < mobs.length; j++) {
      const b = mobs[j];
      if (b.dying !== undefined || b.baby) continue;
      const dist = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
      if (!canPair({ type: a.type, loveT: a.loveT ?? 0 }, { type: b.type, loveT: b.loveT ?? 0 }, dist)) continue;
      // 第18波 村民繁殖人口上限：以村庄房屋数（villageCenter.n）为上限（官方 Java 用未认领床；
      // 本项目村庄房屋无床方块，边界见 alignment）。超限时不产生幼崽、双方退愿。
      if (a.type === 'villager') {
        const key = villageKeyOf(a.home);
        const houses = a.home ? (villageNear(a.home.x, a.home.z)?.n ?? 3) : 3;
        const pop = countVillagePopulation(mobs, key);
        if (!canVillageBreed(pop, houses)) { a.loveT = 0; b.loveT = 0; a.foodPoints = 0; b.foodPoints = 0; continue; }
      }
      a.loveT = 0; b.loveT = 0;
      a.breedCd = BREED_COOLDOWN; b.breedCd = BREED_COOLDOWN;
      const mx = (a.pos.x + b.pos.x) / 2, mz = (a.pos.z + b.pos.z) / 2;
      // R86：马 × 驴 → 骡（官方唯一跨种配对；骡不可繁殖、不可穿马铠、可装鞍骑乘）
      const crossEquine = (a.type === 'horse' && b.type === 'donkey') || (a.type === 'donkey' && b.type === 'horse');
      const babyType = crossEquine ? 'mule' : a.type === 'frog' ? 'tadpole' : a.type; // 第9波：青蛙繁殖产蝌蚪
      const baby = spawnMobAt(Math.floor(mx), Math.floor(mz), babyType, undefined, true);
      baby.parent = a; // R58 幼崽跟随父母（运行时引用，不落档；官方 FollowParentGoal）
      baby.pos.set(mx, a.pos.y, mz);
      baby.group.position.copy(baby.pos);
      if (a.type === 'villager') { baby.home = a.home; baby.tradeSeed = villagerTradeSeed(baby); baby.growT = VILLAGER_BABY_GROW_SECONDS; baby.foodPoints = 0; }
      if (a.type === 'horse' || a.type === 'donkey' || babyType === 'mule') {
        // R86 官方属性遗传：两亲本均值 ± (差 + 30% 区间宽) 抖动，越界反射；幼驹生命减半。
        const sa = a.horseStats ?? { hp: baseHealth(a.type), speed: 9.7, jump: 3.5 };
        const sb = b.horseStats ?? { hp: baseHealth(b.type), speed: 9.7, jump: 3.5 };
        const st = breedHorseStats(sa, sb);
        baby.horseStats = st;
        baby.health = Math.max(1, Math.round(st.hp / 2));
        baby.temper = 0;
        baby.tameThreshold = horseTameThreshold();
      }
      if (a.type === 'llama') {
        // R86 羊驼强度遗传（官方幼驼强度取父母平均附近）；HP 随强度。
        baby.strength = llamaBreedStrength(a.strength ?? 1, b.strength ?? 1);
        baby.chestSlots = llamaChestSlots(baby.strength);
        baby.health = Math.max(1, Math.round(Math.min(HORSE_ATTR.hpMax, 15 + baby.strength * 3) / 2));
      }
      if (a.type === 'sheep') {
        // 官方繁殖遗传（Sheep#Breeding）：同色→同色；可调和→混合色；否则随机取一亲本色
        baby.color = babySheepColor(a.color ?? 0, b.color ?? 0, Math.random);
        applyShearedLook(baby); // spawnMobAt 已按生成随机色着色 → 覆盖为遗传色
      }
      if (a.type === 'wolf') {
        // R80 官方 Wolf variant inheritance：幼崽等概率取一亲本变体（color 槽随存档持久化）
        baby.color = Math.random() < 0.5 ? (a.color ?? 0) : (b.color ?? 0);
        applyWolfVariant(baby);
      }
      if (a.type === 'fox') {
        // R80 官方 trusted fox：玩家喂食繁殖的幼崽信任玩家（本项目喂食是繁殖唯一来源，
        // 因此所有繁殖狐狸幼崽都带信任；运行时状态不落档——读档丢失，边界见 alignment）
        baby.trust = true;
      }
      /* —— 第9波繁殖遗传/产卵 —— */
      if (a.type === 'axolotl') {
        baby.color = axolotlBreedVariant(a.color ?? 0, b.color ?? 0, Math.random()); // 蓝色 1/1200，否则亲本各半
        applyW9Variant(baby);
      }
      if (a.type === 'panda') {
        baby.color = pandaVariantRoll(Math.random());
        if (baby.color === 5) baby.health = Math.max(1, Math.round(5)); // 虚弱幼崽 5 HP（成年 10）
        applyW9Variant(baby);
      }
      if (a.type === 'goat') {
        const scream = goatBreedScreaming(goatScreamingOf(a.color ?? 0), goatScreamingOf(b.color ?? 0), Math.random());
        baby.color = goatColorByte(scream, 2); // 双角（官方幼崽出生即有两角雏形）
        applyW9Variant(baby);
      }
      if (a.type === 'frog') {
        // 官方：青蛙产 2-5 只蝌蚪（本项目在首只之外补齐到 2-5 只；上限受 mobs 总量防刷爆约束）
        const n = frogTadpoleCount(Math.random());
        for (let k = 1; k < n; k++) {
          const tad = spawnMobAt(Math.floor(mx + (k % 2 ? 0.8 : -0.8)), Math.floor(mz + (k > 2 ? 0.8 : -0.4)), 'tadpole', undefined, true);
          tad.parent = a;
          tad.pos.set(mx + (k % 2 ? 0.8 : -0.8), a.pos.y, mz + (k > 2 ? 0.8 : -0.4));
          tad.group.position.copy(tad.pos);
        }
      }
      burst(mx, baby.pos.y + 0.4, mz, 0xff6aa8); // 求爱成功（用粉色粒子近似官方心形粒子）
      spawnOrbs(mx, baby.pos.y + 0.3, mz, breedXp()); // R80 官方 Breeding：1-7 经验球
      achvBreed(); // D121 成就：繁殖（官方 The Parrots and the Bats）
      return; // 每次扫描最多生一只，避免一帧内连生
    }
  }
}
export function disposeMob(m: Mob) {
  if (!m) return;
  // 退出路径统一收口：释放工作站认领（幂等；死亡/转换/捕获/存档重建等都走这里），
  // 解拴并清理残留桩登记。死亡路径此前已经 breakLeash 掉落拴绳，这里不再重复掉落。
  releaseVillagerStation(m);
  if (m.leashed) untieLeash(m);
  // 回收而不是销毁：同类型模型复用，避免反复生成/卸载把 RenderObject 堆在 LightsNode 上。
  // D-2.10：模型池存的就是下面这个对象，复用时 acquireMobModel 会对它做 resetMobModel，
  // spawnMobAt 也从它身上取各部件——漏传 arms/wings/tail/helmetMesh/helmetMat/carryMesh/cracks 会导致：
  //   ① 复用出的生物没有手臂/翅膀/尾巴（挥臂、扇翅、摆尾全部失效）；
  //   ② 头盔/叼物盒/裂纹层保持上一只生物的可见状态（残留上一只的外挂）。
  // 故此处把模型的全部部件一并交回池中。
  releaseMobModel(m.type, {
    group: m.group, mats: m.mats, legs: m.legs,
    head: m.head, arms: m.arms, wings: m.wings, tail: m.tail,
    woolMesh: m.woolMesh, woolMat: m.woolMat, collar: m.collar,
    helmetMesh: m.helmetMesh, helmetMat: m.helmetMat, carryMesh: m.carryMesh,
    cracks: m.cracks as Group[] | undefined, // 铁傀儡裂纹层（模型池注入的 Group[3]）
    horseArmorMesh: m.horseArmorMesh, horseArmorMat: m.horseArmorMat, carpetMesh: m.carpetMesh, carpetMat: m.carpetMat,
    wolfArmorMesh: m.wolfArmorMesh, wolfArmorMat: m.wolfArmorMat,
  });
}
/** 官方：闪电击中村民 → 变女巫（4 格内取最近；原村民移除，原位生成女巫）。 */
export function villagerLightningCheck(sx: number, sz: number): void {
  let best: Mob | null = null;
  let bd2 = 16;
  for (const o of mobs) {
    if (o.type !== 'villager' || o.dying !== undefined) continue;
    const d2 = (o.pos.x - sx) ** 2 + (o.pos.z - sz) ** 2;
    if (d2 < bd2) { best = o; bd2 = d2; }
  }
  if (!best) return;
  const i = mobs.indexOf(best);
  const px = best.pos.x, py = best.pos.y, pz = best.pos.z;
  disposeMob(best);
  mobs.splice(i, 1);
  spawnMobAt(Math.floor(px), Math.floor(pz), 'witch');
  burst(px, py + 1.2, pz, 0x5a3a6a);
}
/** D109 充能苦力怕（官方 Charged Creeper）：落雷 2 格内（水平）且垂直接近 → charged 状态。
 *  爆炸伤害 ×2、威力 +2（官方 charged 爆炸更大，数值近似，见 alignment）；蓝色粒子示充电。 */
export function creeperLightningCharge(sx: number, sz: number): void {
  for (const o of mobs) {
    if (o.type !== 'creeper' || o.dying !== undefined || o.charged) continue;
    if ((o.pos.x - sx) ** 2 + (o.pos.z - sz) ** 2 <= 4) {
      o.charged = true;
      burst(o.pos.x, o.pos.y + 1.0, o.pos.z, 0x58a8f0);
      burst(o.pos.x, o.pos.y + 1.4, o.pos.z, 0x58a8f0);
    }
  }
}
/* ============================================================
   D68–73：驯服（狼/猫）· 拴绳 · 铁傀儡构造 · 坐箱猫
============================================================ */
/* —— 驯服判定（官方 Wolf/Cat：喂食对应物品 1/3 概率驯服）——
 * 判定为纯函数（tameDecision，只读不写）；applyTame* 负责落状态与外观。
 * 返回值供 interaction 决定是否消耗手持物：'tamed' = 驯服成功（消耗 1 食物）；
 * 'failed' = 未驯服（官方同样消耗）；'refuse' = 非目标/已驯服/濒死（不消耗）。 */
export type TameResult = 'tamed' | 'failed' | 'refuse';
function tameDecision(m: Mob | null | undefined, wantType: string, random: () => number): TameResult {
  if (!m || m.type !== wantType || m.tame || m.dying !== undefined) return 'refuse';
  return random() < 1 / 3 ? 'tamed' : 'failed';
}
/** 驯服狼（官方 Tame：1/3 概率；驯服后 HP 升至 40、敌对清除、显示红色项圈）。 */
export function applyTameWolf(m: Mob | null | undefined, random: () => number = Math.random): TameResult {
  const r = tameDecision(m, 'wolf', random);
  if (r !== 'tamed' || !m) return r;
  m.tame = true;
  m.hostile = false;          // 官方：驯服后转友好，不再攻击主人
  m.health = WOLF.tameHp;     // 官方 Tame：生命值升至 40（野生 8）
  m.aiState = 'idle';
  if (m.collar) m.collar.visible = true;
  achvTameWolf();
  return r;
}
/** 驯服猫（官方 Cat：手持鳕鱼 1/3 概率）。 */
export function applyTameCat(m: Mob | null | undefined, random: () => number = Math.random): TameResult {
  const r = tameDecision(m, 'cat', random);
  if (r !== 'tamed' || !m) return r;
  m.tame = true;
  m.aiState = 'idle';
  achvTameWolf(); // 官方同属驯服成就（The Parrots and the Bats 系简化——本项目只有 tameWolf 一档）
  achvCatTame(); // D-2.14 成就：驯服猫（官方 The Cutest Predator）
  return r;
}
/* —— R86 骑乘驯化（官方 /w/Horse：反复骑乘，temper 每次 +5，超过首次骑乘掷出的 0–99 阈值即驯服；
 *  Donkey/Mule/Llama 同型。骆驼生成即已驯服，不在本函数范围）。 —— */
export type RideTameResult = 'tamed' | 'failed' | 'refuse';
export function applyRideTame(m: Mob | null | undefined, random: () => number = Math.random): RideTameResult {
  if (!m || m.dying !== undefined || !isRideTameType(m.type)) return 'refuse';
  if (m.tame) return 'refuse';
  if (m.tameThreshold === undefined) m.tameThreshold = horseTameThreshold(random);
  const r = horseTameAttempt(m.temper ?? 0, m.tameThreshold);
  m.temper = r.temper;
  m.flee = 0; m.moving = false; m.aiState = 'idle';
  if (r.result === 'tamed') {
    m.tame = true;
    achvTameWolf(); // 项目驯服成就统一入口（官方 The Parrots and the Bats 系简化）
    markSaveDirty();
  }
  return r.result;
}
/** R86 马铠装备（官方 /w/Horse_Armor：仅成年马可装备；换装返还旧件；无耐久）。
 *  返回 { ok, prev }：prev = 被替换下来的旧马铠物品 id（0 = 无）。 */
export function equipHorseArmor(m: Mob | null | undefined, item: number): { ok: boolean; prev: number } {
  if (!m || m.dying !== undefined || m.type !== 'horse' || m.baby) return { ok: false, prev: 0 };
  if (horseArmorPointsOf(item) <= 0) return { ok: false, prev: 0 };
  const prev = m.horseArmor ?? 0;
  m.horseArmor = item;
  applyHorseArmor(m, item);
  markSaveDirty();
  return { ok: true, prev };
}
/** R86 羊驼地毯装备（官方 /w/Llama：任意地毯；项目以 16 色羊毛块近似）。返回旧地毯方块 id。 */
export function equipLlamaCarpet(m: Mob | null | undefined, woolBlock: number): number {
  if (!m || m.dying !== undefined || m.type !== 'llama' || m.baby) return -1;
  const prev = m.carpet ?? 0;
  m.carpet = woolBlock;
  applyLlamaCarpet(m, woolBlock);
  markSaveDirty();
  return prev;
}
/** R86 坐骑受伤结算：马铠按官方护甲公式减免（仅成年马；其余生物原样承伤）。
 *  返回实际扣除的伤害。调用方负责击杀判定与红闪。 */
export function damageMob(m: Mob, damage: number, breachLevel = 0): number {
  if (!m || damage <= 0) return 0;
  // 第9波：犰狳缩壳减伤（官方 (original damage-1)/2；受击即缩壳，本次伤害即减半）
  let incoming = damage;
  if (m.type === 'armadillo') { m.rollT = Math.max(m.rollT ?? 0, W9_AI.armadilloRollSeconds); incoming = armadilloRolledDamage(damage); }
  // 第9波：狼铠吸收（官方 /w/Wolf_Armor：吸收一切可挡伤害，每点伤害扣 1 耐久，
  // 耐久不足时仍全额吸收并碎裂——玩家近战走本通道）
  if (m.type === 'wolf' && m.tame && m.wolfArmor && (m.wolfArmorDur ?? 0) > 0) {
    const r = wolfArmorAbsorb(m.wolfArmorDur ?? 0, incoming);
    m.wolfArmorDur = r.dur;
    if (r.broke) { m.wolfArmor = undefined; m.wolfArmorDur = 0; applyWolfArmor(m, false); markSaveDirty(); }
    return 0;
  }
  const dealt = m.type === 'horse' && m.horseArmor ? damageAfterHorseArmor(m.horseArmor, incoming, breachLevel) : incoming;
  m.health -= dealt;
  return dealt;
}
/* —— 第9波：狼铠装备 / 修复 / 卸下（interaction 右键狼调用；官方仅成年驯服狼可穿）——
 * 返回 ok=false 表示目标不是成年驯服狼；prev = 换下的旧狼铠（交互侧返还快捷栏）。 */
export function equipWolfArmor(m: Mob | null | undefined, item: number): { ok: boolean; prev?: number } {
  if (!m || m.type !== 'wolf' || !m.tame || m.baby || m.dying !== undefined || item !== IT_WOLF_ARMOR) return { ok: false };
  const prev = m.wolfArmor;
  m.wolfArmor = item;
  m.wolfArmorDur = WOLF_ARMOR_MAX_DURABILITY;
  applyWolfArmor(m, true);
  markSaveDirty();
  return { ok: true, prev };
}
/** 鳞甲直接修复狼铠：每片 +8 耐久（上限 64）。返回是否实际修复（满耐久不消耗）。 */
export function repairWolfArmor(m: Mob | null | undefined, amount = 8): boolean {
  if (!m || m.type !== 'wolf' || !m.wolfArmor || (m.wolfArmorDur ?? 0) >= WOLF_ARMOR_MAX_DURABILITY) return false;
  m.wolfArmorDur = wolfArmorRepair(m.wolfArmorDur ?? 0, amount);
  markSaveDirty();
  return true;
}
/** 卸下狼铠（剪刀右键）：返回狼铠物品 id（无装备返回 0），并隐藏外观。 */
export function removeWolfArmor(m: Mob | null | undefined): number {
  if (!m || m.type !== 'wolf' || !m.wolfArmor) return 0;
  const item = m.wolfArmor;
  m.wolfArmor = undefined;
  m.wolfArmorDur = 0;
  applyWolfArmor(m, false);
  markSaveDirty();
  return item;
}
/** 右键切换坐下（官方：驯服狼/猫再次右键切换 sit）。返回是否切换成功。 */
export function togglePetSit(m: Mob): boolean {
  if (!m || !m.tame || m.dying !== undefined || (m.type !== 'wolf' && m.type !== 'cat')) return false;
  m.sitting = !m.sitting;
  m.moving = false;
  markSaveDirty();
  return true;
}
/* —— 鹦鹉停肩 + 曲奇致死（官方 /w/Parrot）——
 * 停肩：驯服鹦鹉右键 → 站到玩家右肩（右肩已占则左肩）；再右键 / 玩家受伤 / 潜行跳跃 → 离肩。
 * perched / perchSide 是运行时状态，不进快照（读档后默认未停肩，官方一致）；
 * 停肩期间 updateMobs 跳过该个体的常规 AI/物理/碰撞，位置直接取玩家肩点（不额外渲染第二只）。
 * 曲奇：官方 Cookie 对鹦鹉致命（喂食即死），无掉落变化——沿用 killMob 常态结算。 */
/** 玩家肩点（右手偏移按 yaw 的右向量；右向量 = (cos yaw, -sin yaw)，见 player.physicsStep 输入分解）。 */
export function parrotShoulderPos(side: number): { x: number; y: number; z: number } {
  const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  return {
    x: player.pos.x + c * 0.32 * side,
    y: player.pos.y + 1.28, // 肩高（眼高 1.62 下方，鹦鹉模型脚底贴肩）
    z: player.pos.z - s * 0.32 * side,
  };
}
/** 已停肩鹦鹉落到玩家脚边（离肩/受惊共用；之后交回常规 AI 与物理）。 */
export function dropPerch(m: Mob): void {
  m.perched = false;
  m.perchSide = undefined;
  const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  m.pos.set(player.pos.x + c * 0.6, player.pos.y + 0.2, player.pos.z - s * 0.6);
  m.vel.set(0, 0, 0);
  m.group.position.copy(m.pos);
  m.flee = 1.5;
  m.moving = true;
  m.aiState = 'flee';
}
/** 右键驯服鹦鹉：停肩 ⇄ 离肩。返回 true = 状态切换成功。 */
export function toggleParrotPerch(m: Mob | null | undefined): boolean {
  if (!m || m.type !== 'parrot' || m.dying !== undefined) return false;
  if (m.perched) { dropPerch(m); return true; }
  if (!m.tame) return false; // 官方：只有驯服鹦鹉会停肩
  let rightBusy = false, leftBusy = false;
  for (const o of mobs) {
    if (o === m || !o.perched || o.dying !== undefined) continue;
    if ((o.perchSide ?? 1) > 0) rightBusy = true; else leftBusy = true;
  }
  if (rightBusy && leftBusy) return false; // 两肩已满
  m.perched = true;
  m.perchSide = rightBusy ? -1 : 1;
  m.moving = false;
  m.vel.set(0, 0, 0);
  m.flee = 0;
  m.aiState = 'idle';
  m.ridden = false;
  const sp = parrotShoulderPos(m.perchSide);
  m.pos.set(sp.x, sp.y, sp.z);
  m.group.position.copy(m.pos);
  return true;
}
/** 喂曲奇（官方 /w/Parrot：Cookie 对鹦鹉有毒 → 立即死亡）。返回 true = 已生效（调用方负责扣物品）。 */
export function parrotEatsCookie(m: Mob | null | undefined): boolean {
  if (!m || m.type !== 'parrot' || m.dying !== undefined) return false;
  if (m.perched) dropPerch(m);
  m.health = 0;
  burst(m.pos.x, m.pos.y + 0.6, m.pos.z, 0x8ad04a); // 死亡粒子（官方 POOF 的绿色近似；项目粒子池 21/23 语义不同，用 burst）
  sndMobAt('parrot', m.pos.x, m.pos.y + 0.8, m.pos.z, 0.7);
  killMob(m);
  return true;
}
/** 主人攻击的目标 → 已驯服狼跟随攻击（官方 Wolf：Tamed wolf 协助攻击；interaction 近战结算调用）。 */
export function setOwnerTarget(prey: Mob): void {
  if (!prey || prey.dying !== undefined) return;
  for (const m of mobs) {
    if (m.type !== 'wolf' || !m.tame || m.sitting || m.dying !== undefined) continue;
    if (Math.hypot(m.pos.x - player.pos.x, m.pos.z - player.pos.z) > 16) continue;
    m.aggro = prey;
  }
}

/* —— 拴绳（官方 Lead 简化：无栅栏方块限定，拴到任意实心方块坐标）——
 * 流程：手持拴绳右键生物 → leashed（拴在玩家手上，消耗 1 拴绳）→ 手持拴绳右键实心方块
 * → 全部手上拴住的生物拴到该坐标（leashKnot）；>8 格拉向锚点、>12 格断绳掉落拴绳；
 * 拴桩方块被破坏 / 生物死亡 → 断绳掉落。右键已拴生物（手持拴绳）→ 解开并返还拴绳。 */
export const leashKnots = new Map<string, { x: number; y: number; z: number }>(); // "x,y,z" → 桩坐标（entities 模块级，随存档序列化）
export const knotKeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
/** 拴上生物（interaction 右键拴绳生物调用）。返回是否成功。 */
export function leashMob(m: Mob): boolean {
  if (!m || m.dying !== undefined || m.leashed) return false;
  m.leashed = true;
  m.leashKnot = undefined; // 先拴在玩家手上
  markSaveDirty();
  return true;
}
/** 解开拴绳（interaction 右键已拴生物调用；返还拴绳由调用方处理）。 */
export function unleashMob(m: Mob): void {
  breakLeash(m, false);
}
/** 解开拴绳（不消耗/不返还——返还由调用方处理）。 */
function untieLeash(m: Mob): void {
  if (!m.leashed) return;
  const knot = m.leashKnot;
  m.leashed = undefined;
  m.leashKnot = undefined;
  if (knot) pruneLeashKnot(knot); // 没有其他生物仍拴在该桩上时，清掉 Map 里的空桩登记
  markSaveDirty();
}
/** 桩坐标已无任何拴绳生物引用时，删除 leashKnots 中的残留登记（避免死桩落档/占用）。 */
function pruneLeashKnot(k: { x: number; y: number; z: number }): void {
  for (const o of mobs) {
    const ok = o.leashKnot;
    if (o.leashed && ok && ok.x === k.x && ok.y === k.y && ok.z === k.z) return;
  }
  leashKnots.delete(knotKeyOf(k.x, k.y, k.z));
}
/** 把玩家手上全部拴住的生物拴到方块坐标（interaction 右键实心方块调用）。返回拴上的数量。 */
export function tieLeash(x: number, y: number, z: number): number {
  let n = 0;
  for (const m of mobs) {
    if (!m.leashed || m.leashKnot || m.dying !== undefined) continue;
    m.leashKnot = { x, y, z };
    n++;
  }
  if (n > 0) leashKnots.set(knotKeyOf(x, y, z), { x, y, z });
  if (n > 0) markSaveDirty();
  return n;
}
/** 是否有拴在玩家手上的生物（interaction 判断右键方块是否尝试打桩）。 */
export function hasUnfixedLeash(): boolean {
  return mobs.some(m => m.leashed && !m.leashKnot && m.dying === undefined);
}
/** 断绳：可选掉落拴绳（官方 Lead：绳断/生物死亡掉落物）。 */
export function breakLeash(m: Mob, drop: boolean): void {
  if (!m.leashed) return;
  untieLeash(m);
  if (drop) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.5, m.pos.z + 0.5, IT_LEAD);
}
/** 拴桩方块被破坏：拴在桩上的全部生物断绳掉落（interaction.breakBlock 调用）。 */
export function breakLeashKnot(x: number, y: number, z: number): void {
  if (!leashKnots.delete(knotKeyOf(x, y, z))) return;
  for (const m of mobs) {
    const k = m.leashKnot;
    if (m.leashed && k && k.x === x && k.y === y && k.z === z) breakLeash(m, true);
  }
}
/** 每帧拴绳物理：>8 格拉向锚点（强制位移 + 朝向），>12 格断绳掉落。 */
export function updateLeash(m: Mob, dt: number) {
  if (!m.leashed || m.dying !== undefined) return;
  const k = m.leashKnot;
  const ax = k ? k.x + 0.5 : player.pos.x;
  const ay = k ? k.y + 1 : player.pos.y + 1;
  const az = k ? k.z + 0.5 : player.pos.z;
  const dx = m.pos.x - ax, dy = m.pos.y - ay, dz = m.pos.z - az;
  const d = Math.hypot(dx, dy, dz);
  if (d > LEASH.breakDist) { breakLeash(m, true); return; } // 官方 Lead：距离过远绳断掉落
  if (d > LEASH.pullDist) {
    // 官方 Lead：超出 8 格被拉向锚点（强制位移，最多约 6 格/秒）
    const pull = Math.min(d - LEASH.pullDist, 6 * dt);
    const nx = m.pos.x - dx / d * pull, nz = m.pos.z - dz / d * pull;
    if (!mobBlockedAt(m, nx, m.pos.z)) m.pos.x = nx;
    if (!mobBlockedAt(m, m.pos.x, nz)) m.pos.z = nz;
    m.yaw = Math.atan2(dx, dz); // 面向锚点（本项目 yaw 约定 dx = -sin(yaw)）
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
  }
}
