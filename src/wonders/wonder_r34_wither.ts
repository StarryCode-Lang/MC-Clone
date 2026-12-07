/* R34 凋灵 Boss：属性表 / 盒体模型 / 阶段状态机 / 召唤符物品与图标 / 成就——全部纯逻辑。
 * 实体注册与 AI 挂接由主线程完成（entities/mob_models/interaction）。
 * 官方依据（minecraft.wiki/w/Wither）：HP 300（Java 按难度 150×系数，普通档 300）、
 * 出生蓄力 10s 满血（本项目简化：直接满血）、冲撞伤害分档 [7, 12, 17]（官方凋灵头颅
 * 5/8/12 的冲撞近似）、击杀经验 12000（项目近似 50）、掉落 1 下界之星。
 * 与 wonder_r32_dragon.ts 完全同构：DRAGON_STATS→WITHER_STATS、dragonNextPhase→witherNextPhase、
 * dragonSteer→witherSteer、buildDragonMesh→buildWitherMesh。 */
import * as THREE from 'three';
import { hash2 } from '../noise';

/* —— 属性表：官方 HP 300 / 冲撞普通档 12 点（任务口径分档 [7, 12, 17] 的普通值）；
 *  官方击杀经验 12000 按项目经验球量级近似为 50；下界之星为 Boss 战利品（ID 635：主线程在
 *  blocks.ts 定义 IT_NETHER_STAR，位于龙蛋 633 之后的空闲 ext 物品段，R35 信标材料）。
 *  speed 为盘旋巡航速度（格/秒），orbitR 为召唤点轨道半径（凋灵比龙贴近：官方冲撞绕召唤点小半径盘旋）；
 *  hitW/hitH 供主线程 MOB_BODY 挂接（官方 Wither 0.9×3.5，模型横向展开取 2.5×3.5 近似）。 —— */
export const WITHER_STATS = { hp: 300, dmg: 12, exp: 50, starItem: 635, speed: 2.8, orbitR: 16, hitW: 2.5, hitH: 3.5 } as const;

/* —— 物品镜像常量：主线程将在 blocks.ts 定义 IT_WITHER_TALISMAN / IT_NETHER_STAR / IT_SKULL_WITHER
 *  （633 龙蛋之后连续空闲段；值必须与 blocks.ts 保持一致，契约断言无冲突占用）。 —— */
export const WITHER_IDS = { talisman: 634, star: 635, skull: 636 };

/* —— 阶段状态机：orbit 绕召唤点盘旋 →（10s 后按 rand）charge 冲撞 / rest 停留重击
 *  （官方 volley 三连弹简化为停留近战语义），后两者结束回 orbit；
 *  hp < 150 且 rand < 0.35 时盘旋提前切 charge（狂暴加速，官方低血量更激进的项目近似）。
 *  rand 由调用方注入（禁 Math.random：主线程传伪随机、契约传固定值）。 —— */
export const PHASES = ['orbit', 'charge', 'rest'] as const;
export type WitherPhase = (typeof PHASES)[number];

const ORBIT_SECONDS = 10, CHARGE_SECONDS = 5, REST_SECONDS = 4;
const BERSERK_HP = 150, BERSERK_RAND = 0.35;

export function witherNextPhase(phase: WitherPhase, phaseT: number, hp: number, rand: number): WitherPhase {
  if (phase === 'orbit') {
    if (hp < BERSERK_HP && rand < BERSERK_RAND) return 'charge'; // 狂暴：残血盘旋提前转入冲撞
    if (phaseT > ORBIT_SECONDS) return rand < 0.5 ? 'charge' : 'rest';
    return 'orbit';
  }
  if (phase === 'charge') return phaseT > CHARGE_SECONDS ? 'orbit' : 'charge';
  return phaseT > REST_SECONDS ? 'orbit' : 'rest'; // rest
}

/* —— 期望朝向点（纯函数）：返回主线程 AI 解算 yaw/位移用的参考点；不修改入参、不访问游戏状态。
 *  orbit：召唤点上空半径 orbitR 的圆周点（角速度 0.4 rad/s，相位按召唤点坐标 hash 确定——
 *  同一召唤点恒定、多体错开轨道）；高度 anchor.y+10 上叠加 sin(t*0.8)*2 浮沉。
 *  charge：pos + 归一化(anchor-pos) 方向参考点（真实冲撞目标由调用方传入玩家位置后覆盖，
 *  本函数只出召唤点侧兜底朝向——简化口径）。phaseT 当前只作签名占位（阶段内插值留主线程）。
 *  rest：召唤点上方悬停点（停留重击/volley 简化语义）。 —— */
const ORBIT_ANGULAR = 0.4, ORBIT_HOVER = 10, ORBIT_BOB = 2;
const CHARGE_LOOKAHEAD = 8, REST_HOVER = 6;

export function witherSteer(pos: { x: number; y: number; z: number }, anchor: { x: number; y: number; z: number }, phase: WitherPhase, phaseT: number, t: number): { x: number; y: number; z: number } {
  if (phase === 'charge') {
    const dx = anchor.x - pos.x, dy = anchor.y - pos.y, dz = anchor.z - pos.z;
    const dl = Math.max(0.001, Math.hypot(dx, dy, dz));
    return { x: pos.x + dx / dl * CHARGE_LOOKAHEAD, y: pos.y + dy / dl * CHARGE_LOOKAHEAD, z: pos.z + dz / dl * CHARGE_LOOKAHEAD };
  }
  if (phase === 'rest') {
    return { x: anchor.x, y: anchor.y + REST_HOVER, z: anchor.z };
  }
  const off = hash2(Math.floor(anchor.x), Math.floor(anchor.z), 0x34d1) * Math.PI * 2;
  const ang = t * ORBIT_ANGULAR + off;
  return {
    x: anchor.x + Math.cos(ang) * WITHER_STATS.orbitR,
    y: anchor.y + ORBIT_HOVER + Math.sin(t * 0.8) * ORBIT_BOB,
    z: anchor.z + Math.sin(ang) * WITHER_STATS.orbitR,
  };
}

/* —— 盒体模型（mob_models.ts 风格独立构建，不走模型池——Boss 单实例）：
 *  高 3.5 中央躯干 + 3 头（中央 1.5³ 在躯干正上方、两肩小头 0.8³）+ 肋骨竖条 ×3（浅灰）+
 *  尾椎 1 节 + 双眼白色自发光感（MeshBasicMaterial 免光照）。共 10 组件。
 *  颜色：灰黑 0x252528 身 / 0x3a3a40 内衬（肩头与尾椎区分色）/ 肋骨浅灰 0x8a8a92 / 眼白 0xe8e8ff。
 *  朝向 -z（与 wonder_r32_dragon.buildDragonMesh 口径一致；mob_models.ts 的 dragon 分支为 +z，
 *  挂接时若复用本网格需 rotation.y += Math.PI 或照抄展开）。顶点色明暗省略；不 add 到任何 scene。 —— */
export function buildWitherMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x252528 });
  const innerMat = new THREE.MeshLambertMaterial({ color: 0x3a3a40 });
  const ribMat = new THREE.MeshLambertMaterial({ color: 0x8a8a92 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe8e8ff });
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  box(1.2, 3.5, 1.2, bodyMat, 0, 1.75, 0);        // 中央躯干（高 3.5，脊柱）
  box(1.5, 1.5, 1.5, bodyMat, 0, 4.25, 0);        // 中央头（躯干正上方）
  box(0.8, 0.8, 0.8, innerMat, -1.15, 3.9, 0);    // 左肩头
  box(0.8, 0.8, 0.8, innerMat, 1.15, 3.9, 0);     // 右肩头
  box(0.2, 2.8, 0.6, ribMat, -0.8, 2.0, 0);       // 左肋骨竖条
  box(0.2, 2.8, 0.6, ribMat, 0.8, 2.0, 0);        // 右肋骨竖条
  box(0.2, 2.8, 0.6, ribMat, 0, 2.0, 0.8);        // 后肋骨竖条
  box(0.5, 0.9, 0.9, innerMat, 0, 1.8, 1.2);      // 尾椎 1 节
  box(0.4, 0.4, 0.4, eyeMat, -0.45, 4.5, -0.85);  // 左眼（中央头前缘 -0.75 外）
  box(0.4, 0.4, 0.4, eyeMat, 0.45, 4.5, -0.85);   // 右眼
  return g;
}

/* —— 召唤符物品三件套（主线程在 blocks.ts 定义 IT_* 常量并贴 ITEMS 条目；icon 贴 creative_icon_data）。
 *  official 近似：凋灵骷髅头（Wither Skeleton Skull，堆叠 64）、下界之星（Nether Star，不可堆叠材料）、
 *  凋灵召唤符为项目自定义召唤物品（noMine 防误吞，maxStack 1）。 —— */
export const WITHER_TALISMAN_DEF = { name: '凋灵召唤符', en: 'Wither Talisman', kind: 'witherTalisman', col: 0x2a2a30, noMine: true, maxStack: 1 };
export const NETHER_STAR_DEF = { name: '下界之星', en: 'Nether Star', kind: 'netherStar', col: 0xf0ead0, noMine: true, maxStack: 1 };
export const SKULL_WITHER_DEF = { name: '凋灵骷髅头', en: 'Wither Skeleton Skull', kind: 'witherSkull', col: 0x2a2a2e, noMine: true, maxStack: 64 };

/* —— 召唤符配方（crafting.ts shaped 的数据镜像；主线程挂接为 shaped(pattern, key, IT_WITHER_TALISMAN, 1)）。
 *  官方无凋灵召唤符（项目自定义）；用 6 骷髅头 + 3 石头堆出仪式感。
 *  边界记录：本项目无灵魂沙（blocks.ts/blocktables.ts 全库 grep 零命中）——官方凋灵召唤须用灵魂沙，
 *  配方改用 STONE=3（blocktables.ts 权威表镜像；主线程挂接时可直接引用 blocks.ts 重导出的 STONE）。 —— */
const STONE = 3; // blocktables.ts STONE 镜像（灵魂沙不存在，见上边界注释）
export const WITHER_TALISMAN_RECIPE = { kind: 'shaped', pattern: ['BSB', 'SBS', 'BSB'], key: { B: WITHER_IDS.skull, S: STONE } };

/* —— 12×12 像素图标（'.' = 透明；palette 字符 → 颜色）。
 *  主线程挂接：ITEM_MAPS[kind] = pixels、ITEM_TONES[kind] = palette（creative_icon_data.ts，
 *  r29 先例：ALLOY_ICON_PIXELS/ALLOY_ICON_TONES 同型贴入）。 —— */
export const WITHER_TALISMAN_ICON = {
  pixels: [
    '.....XX.....',
    '.....XX.....',
    '....XXXX....',
    '...XxxxxX...',
    '..XxxWWxxX..',
    '..XxWWWWxX..',
    '..XxxWWxxX..',
    '...XxxxxX...',
    '....XXXX....',
    '.....XX.....',
    '............',
    '............',
  ],
  palette: { X: '#141418', x: '#3a3a40', W: '#e8e8ff' },
};

export const NETHER_STAR_ICON = {
  pixels: [
    '.....XX.....',
    '.....XX.....',
    '.X...XX...X.',
    '..X.XXXX.X..',
    '...X.XX.X...',
    '..XXhXXhXX..',
    '.XXXhXXhXXX.',
    '..XXhXXhXX..',
    '...X.XX.X...',
    '..X.XXXX.X..',
    '.X...XX...X.',
    '.....XX.....',
  ],
  palette: { X: '#f0ead0', h: '#fffff0' },
};

export const SKULL_WITHER_ICON = {
  pixels: [
    '............',
    '...XXXXXX...',
    '..XXXXXXXX..',
    '.XXXXXXXXXX.',
    '.XXooXXooXX.',
    '.XXooXXooXX.',
    '.XXXXXXXXXX.',
    '..XXXXXXXX..',
    '..XoXXXXoX..',
    '..XXXXXXXX..',
    '...XoXXoX...',
    '............',
  ],
  palette: { X: '#2a2a2e', o: '#0a0a0c' },
};

/* —— 成就：官方 /w/Wither「The Beginning.」（击杀凋灵）。主线程在 killMob 挂接 unlock
 *  （achvWitherKilled，仿 achievements.ts achvDragonKilled）。 —— */
export const WITHER_ACHIEVEMENT = { id: 'theBeginning', zh: '开端', en: 'The Beginning' };
