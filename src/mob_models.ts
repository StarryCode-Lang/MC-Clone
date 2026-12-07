/* 我的世界 — 网页版
 * 生物模型域（自 entities.ts 解耦）：按类型池化的盒体模型构建与外观函数。
 * 只依赖 THREE/scene 与 mobrules 纯规则；Mob 经 type-only 导入（无运行时循环依赖）。
 * entities.ts re-export 本模块的公开符号，既有导入路径（'./entities'）不变。
 */
import * as THREE from 'three';
import { scene } from './render';
import { creatureModel } from './content/wonder_r39_fam_creatures';
import { CAT_VARIANTS, catVariantIndex, HELMET_COLOR_OF_TIER, HELMET_ITEM_OF_TIER, sheepColorIndex, WOLF_VARIANTS } from './mobrules';
import { ITEMS, woolColorIndexOfBlock } from './blocks';
import { endermanCarryColor } from './rules/end_rules'; // 第12波：末影人搬方块展示色
import type { Mob } from './entities';

/* 生物盒子的面明暗：顶面最亮、侧面略暗、底面最暗。
   用顶点色实现，不增加 draw call、不需要额外灯光，比纯色盒子更容易看出体积。 */
const FACE_TOP = 1, FACE_SIDE = 0.84, FACE_BOTTOM = 0.66;
/* 羊的羊毛 / 剪毛后外观：官方 sheared 羊保留一层贴身的浅色羊皮，体积比羊毛小一圈。
   这里用「缩小羊毛盒 + 换成羊皮色」近似，不新增网格也不增加 draw call。 */
const WOOL_BODY_COLOR = 0xe6e6e6, SHEARED_BODY_COLOR = 0xd9b7a5;
const WOOL_SCALE = [1, 1, 1] as const, SHEARED_SCALE = [0.84, 0.86, 0.92] as const;
/* 官方 16 色羊毛显示色（Dye/Wool 词条的 Color code，即 Java 羊着色的同一组基色；
 * 0 白 = 既有 WOOL_BODY_COLOR #E6E6E6，白色羊视觉零回归）。
 * 渲染路径与护甲 setArmorVisual 同思路：只改 woolMat.base 一个颜色值，
 * 不新增网格 / 材质 / draw call（受击变红与昼夜亮度仍走既有的逐帧 base 复制路径）。 */
const SHEEP_WOOL_HEX: readonly number[] = [
  0xe6e6e6, // 0 white
  0xf9801d, // 1 orange
  0xc74ebd, // 2 magenta
  0x3ab3da, // 3 light_blue
  0xfed83d, // 4 yellow
  0x80c71f, // 5 lime
  0xf38baa, // 6 pink
  0x474f52, // 7 gray
  0x9d9d97, // 8 light_gray
  0x169c9c, // 9 cyan
  0x8932b8, // 10 purple
  0x3c44aa, // 11 blue
  0x835432, // 12 brown
  0x5e7c16, // 13 green
  0xb02e26, // 14 red
  0x1d1d21, // 15 black
];
/** 羊毛显示色：颜色序号 → 十六进制（越界收敛到白）。渲染与契约测试共用。 */
export function sheepWoolHex(color: number): number {
  return SHEEP_WOOL_HEX[sheepColorIndex(color)] ?? WOOL_BODY_COLOR;
}

/* 生物模型池：结构按类型固定，回收后复位变换即可再次使用（见 buildMobModel 注释） */
interface MobModel {
  group: THREE.Group;
  mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }>;
  legs: THREE.Group[];
  arms?: THREE.Group[];   // 人形手臂枢轴（攻击挥臂 / 行走摆臂；无臂生物缺省）
  wings?: THREE.Group[];  // 飞行体翅膀枢轴（扇翅动画；贴盒静态翅缺省）
  tail?: THREE.Group;      // 水生/长尾生物尾部枢轴（摆尾划鳍）
  head?: THREE.Group;
  woolMesh?: THREE.Mesh;
  woolMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  collar?: THREE.Mesh; // 狼：红色项圈（驯服状态显示，池化复位为隐藏）
  helmetMesh?: THREE.Mesh; // D173/D174 僵尸/骷髅：头盔盒（默认隐藏，applyHelmet 按档位显示）
  helmetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color }; // 头盔盒材质条目（按档位染色）
  carryMesh?: THREE.Mesh; // R70 狐狸：嘴部叼物盒（默认隐藏，applyFoxCarry 开关；仅 fox 模型带）
  cracks?: THREE.Group[]; // R46 铁傀儡裂纹层（3 层：血量 75/50/25% 档位显隐；材质独立不进 mats 防止压暗污染）
  horseArmorMesh?: THREE.Mesh; // R86 马铠外观盒（默认隐藏，applyHorseArmor 按材质染色）
  wolfArmorMesh?: THREE.Mesh; // 第9波狼铠外观盒（默认隐藏，applyWolfArmor 开关/染色）
  wolfArmorMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  horseArmorMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  carpetMesh?: THREE.Mesh; // R86 羊驼地毯盒（默认隐藏，applyLlamaCarpet 按毛色染色）
  carpetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
}
const mobModelPool = new Map<string, MobModel[]>();
const MOB_POOL_MAX = 8; // 每类型最多缓存 8 个（一个视野里的同类型上限）
function resetMobModel(model: MobModel) {
  model.group.position.set(0, 0, 0);
  model.group.rotation.set(0, 0, 0);
  model.group.scale.setScalar(1);
  for (const leg of model.legs) leg.rotation.x = 0;
  if (model.arms) for (const a of model.arms) a.rotation.set(0, 0, 0);
  if (model.wings) for (const w of model.wings) w.rotation.set(0, 0, 0);
  if (model.tail) model.tail.rotation.set(0, 0, 0);
  model.head?.rotation.set(0, 0, 0);
  for (const pm of model.mats) { pm.mat.opacity = 1; pm.mat.color.copy(pm.base); }
  if (model.woolMesh) model.woolMesh.scale.set(WOOL_SCALE[0], WOOL_SCALE[1], WOOL_SCALE[2]);
  if (model.woolMat) model.woolMat.base.setHex(WOOL_BODY_COLOR);
  if (model.collar) {
    model.collar.visible = false; // 狼项圈：默认隐藏（驯服时由 applyTameWolf 打开）
    // R41：项圈颜色复位为默认红（染色改的是 base，copy(base) 复位会残留染色色）
    const collarMat = model.collar.material as THREE.MeshBasicMaterial;
    collarMat.color.setHex(WOLF_COLLAR_DEFAULT);
    const pm = model.mats.find(p => p.mat === collarMat);
    if (pm) pm.base.setHex(WOLF_COLLAR_DEFAULT);
  }
  if (model.helmetMesh) model.helmetMesh.visible = false; // D173/D174 头盔：默认隐藏（生成时按概率打开）
  if (model.carryMesh) model.carryMesh.visible = false; // R70 狐狸叼物盒：复位隐藏（applyFoxCarry 打开）
  if (model.cracks) for (const c of model.cracks) c.visible = false; // R46 裂纹层复位
  if (model.horseArmorMesh) model.horseArmorMesh.visible = false; // R86 马铠：默认隐藏
  if (model.wolfArmorMesh) model.wolfArmorMesh.visible = false; // 第9波狼铠：默认隐藏
  if (model.carpetMesh) model.carpetMesh.visible = false; // R86 羊驼地毯：默认隐藏
}
export function acquireMobModel(type: string): MobModel {
  const pool = mobModelPool.get(type);
  const pooled = pool && pool.length > 0 ? pool.pop() : undefined;
  if (pooled) { resetMobModel(pooled); return pooled; }
  return buildMobModel(type);
}
/** 释放模型独占的几何与材质（仅用于模型池已满、本模型不再复用的支路）。
 *  模型内每个盒体的 BoxGeometry / MeshBasicMaterial 均由本模型独占创建（mobBox、裂纹层、眼件），
 *  不与其他模型或缓存共享；丢弃出池时必须 dispose，否则 GPU 缓冲与材质句柄在长会话中单调累积。
 *  遍历只触碰本 group 内的 Mesh；入池复用的模型不走这里，资源保留原样。 */
function disposeMobModel(model: MobModel): void {
  model.group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[];
    if (Array.isArray(mat)) for (const m of mat) m.dispose();
    else if (mat) mat.dispose();
  });
}
export function releaseMobModel(type: string, model: MobModel) {
  scene.remove(model.group);
  let pool = mobModelPool.get(type);
  if (!pool) { pool = []; mobModelPool.set(type, pool); }
  if (pool.length < MOB_POOL_MAX) pool.push(model);
  else disposeMobModel(model); // 池满：模型不再复用，释放其独占 GPU 资源
}
/** 模型池状态（测试钩子）：已缓存模型数 / 场景中模型对象数 */
/** 模型池统计（entities.mobModelStats 组合 live 数后对外）。 */
export function modelPoolStats() {
  let pooled = 0;
  for (const list of mobModelPool.values()) pooled += list.length;
  return { pooled, types: mobModelPool.size };
}
function mobBox(mm: MobModel, parent: THREE.Group, w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const nrm = geo.attributes.normal;
  const shade = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const ny = nrm.getY(i);
    const s = ny > 0.5 ? FACE_TOP : ny < -0.5 ? FACE_BOTTOM : FACE_SIDE;
    shade[i * 3] = s; shade[i * 3 + 1] = s; shade[i * 3 + 2] = s;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, vertexColors: true }));
  mm.mats.push({ mat: mesh.material as THREE.MeshBasicMaterial, base: new THREE.Color(color) });
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/* —— 生物模型：按类型构建一次，回收进池复用 ——
 * 每次生成都 new Group + 6~9 个 Mesh 会让 three 的 RenderObject 挂在 LightsNode 上累积
 * （dispose 只释放 GPU 资源，JS 对象仍可达），玩家来回探索时堆会单调增长。
 * 同类型的模型结构完全一致，因此按类型池化：回收只 scene.remove + 复位变换，不销毁。 */
/* —— 变体生物模型（R9-F D267）：官方 Husk/Stray/Drowned 是僵尸/骷髅的水土变体 ——
 * 复用基础模型 + 材质染色；染色在构建时烧进 base 色，池化复位（resetMobModel copy(base)）不丢。
 * 模型池按变体类型独立（releaseMobModel 以原 type 入池），互不串色。 */
const VARIANT_MODELS: Readonly<Record<string, { base: string; tint: number }>> = {
  wanderer: { base: 'villager', tint: 0x6a8ab8 },  // R14-B 流浪商人：村民形 + 蓝袍染色
  husk: { base: 'zombie', tint: 0xc8a05a },    // 官方 /w/Husk 沙褐色
  stray: { base: 'skeleton', tint: 0x8fb6d9 }, // 官方 /w/Stray 淡蓝
  drowned: { base: 'zombie', tint: 0x3f8a72 }, // 官方 /w/Drowned 青绿
  cave_spider: { base: 'spider', tint: 0x7a8ac8 }, // 第10波：洞穴蜘蛛蓝灰（体型 0.65 在 spawnMobAt 设置）
  illusioner: { base: 'evoker', tint: 0x8a9ae0 },  // 第10波：幻术师蓝袍（同唤魔者骨架；不自然生成）
  zombie_villager: { base: 'villager', tint: 0x6a9a5a }, // 第18波：僵尸村民（村民形 + 尸绿染色）
};

function buildMobModel(type: string): MobModel {
  const variant = VARIANT_MODELS[type];
  if (variant) {
    const mm = buildMobModel(variant.base);
    const tint = new THREE.Color(variant.tint);
    for (const pm of mm.mats) { pm.base.multiply(tint); pm.mat.color.copy(pm.base); }
    return mm;
  }
  const mm: MobModel = { group: new THREE.Group(), mats: [], legs: [] };
  const g = mm.group;
  if (type === 'pig') {
    mobBox(mm, g, 0.62, 0.5, 0.95, 0xeb9c9c, 0, 0.62, 0.05);
    mobBox(mm, g, 0.5, 0.5, 0.42, 0xf0a8a8, 0, 0.72, -0.62);
    mobBox(mm, g, 0.24, 0.16, 0.1, 0xd88181, 0, 0.66, -0.88);
    for (const [lx, lz] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.34], [0.2, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.38, lz);
      mobBox(mm, piv, 0.17, 0.38, 0.17, 0xdf8f8f, 0, -0.19, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'sheep') {
    mm.woolMesh = mobBox(mm, g, 0.75, 0.7, 1.05, WOOL_BODY_COLOR, 0, 0.72, 0.05);
    mm.woolMat = mm.mats[mm.mats.length - 1];
    mobBox(mm, g, 0.36, 0.4, 0.4, 0xcdbdb0, 0, 0.95, -0.62);
    for (const [lx, lz] of [[-0.22, -0.32], [0.22, -0.32], [-0.22, 0.34], [0.22, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.42, lz);
      mobBox(mm, piv, 0.16, 0.42, 0.16, 0xcfcfcf, 0, -0.21, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'ravager') {
    // 第18波 劫掠兽（官方 /w/Ravager 1.95×2.2）：厚重躯干 + 前倾大头 + 双角 + 四条粗腿
    mobBox(mm, g, 1.45, 1.1, 2.0, 0x6a6a72, 0, 1.05, 0.1);
    mobBox(mm, g, 1.0, 0.95, 0.9, 0x5a5a62, 0, 1.3, -0.95);
    mobBox(mm, g, 0.22, 0.55, 0.22, 0xd8d0c0, -0.4, 1.8, -1.15);
    mobBox(mm, g, 0.22, 0.55, 0.22, 0xd8d0c0, 0.4, 1.8, -1.15);
    mobBox(mm, g, 0.35, 0.22, 0.35, 0x4a4a52, 0, 0.95, -1.35);
    for (const [lx, lz] of [[-0.52, -0.6], [0.52, -0.6], [-0.52, 0.7], [0.52, 0.7]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.65, lz);
      mobBox(mm, piv, 0.32, 0.65, 0.32, 0x5f5f67, 0, -0.32, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'cow') {
    mobBox(mm, g, 0.72, 0.62, 1.0, 0x6b4a33, 0, 0.78, 0.05);
    mobBox(mm, g, 0.3, 0.2, 0.3, 0xe8e4dc, 0, 0.85, 0.35);
    mobBox(mm, g, 0.44, 0.44, 0.4, 0x5e4230, 0, 0.92, -0.66);
    mobBox(mm, g, 0.46, 0.14, 0.1, 0xd8cfc4, 0, 0.84, -0.88);
    for (const [lx, lz] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.34], [0.2, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, lz);
      mobBox(mm, piv, 0.16, 0.48, 0.16, 0x543a28, 0, -0.24, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'chicken') {
    mobBox(mm, g, 0.38, 0.38, 0.5, 0xececec, 0, 0.42, 0);
    mobBox(mm, g, 0.22, 0.26, 0.2, 0xf4f4f4, 0, 0.66, -0.24);
    mobBox(mm, g, 0.12, 0.07, 0.12, 0xe8b83a, 0, 0.62, -0.38);
    mobBox(mm, g, 0.08, 0.1, 0.06, 0xd04040, 0, 0.5, -0.36);
    for (const lx of [-0.07, 0.07]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.2, 0);
      mobBox(mm, piv, 0.05, 0.2, 0.05, 0xe8b83a, 0, -0.1, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'rabbit') {
    // D135 官方 Rabbit：矮胖小体 + 双长耳 + 短尾（毛色 25% 白 / 75% 棕近似官方毛色变体）
    const fur = Math.random() < 0.25 ? 0xe8e2d8 : 0x9a7a58;
    mobBox(mm, g, 0.36, 0.3, 0.5, fur, 0, 0.34, 0.02);        // 身体
    const head = new THREE.Group();
    head.position.set(0, 0.5, -0.26);
    mobBox(mm, head, 0.28, 0.24, 0.24, fur, 0, 0.12, 0);      // 头
    mobBox(mm, head, 0.07, 0.3, 0.09, fur, -0.08, 0.4, 0.02); // 左耳
    mobBox(mm, head, 0.07, 0.3, 0.09, fur, 0.08, 0.4, 0.02);  // 右耳
    g.add(head); mm.head = head;
    mobBox(mm, g, 0.1, 0.1, 0.08, 0xf4f4f4, 0, 0.42, 0.3);    // 短尾
    for (const lx of [-0.09, 0.09]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.2, 0.14);
      mobBox(mm, piv, 0.07, 0.2, 0.07, fur, 0, -0.1, 0);
      g.add(piv); mm.legs.push(piv);
    }
} else if (type === 'piglin' || type === 'piglin_brute') {
    // R83 猪灵 / 猪灵蛮兵：人形猪首（皮肤粉褐 / 蛮兵深红）+ 金饰；蛮兵体格略宽
    const brute = type === 'piglin_brute';
    const skin = brute ? 0xb06050 : 0xe0a080;
    const body = brute ? 0x5a2a22 : 0x6a4a36;
    const cloth = brute ? 0x3e1e18 : 0x8a5a3a;
    const gold = 0xf2c53d;
    mobBox(mm, g, brute ? 0.66 : 0.58, 0.78, 0.34, body, 0, 0.9, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.42, 0);
    mobBox(mm, head, 0.44, 0.42, 0.42, skin, 0, 0.2, 0);
    mobBox(mm, head, 0.2, 0.16, 0.1, brute ? 0xc87868 : 0xe8b090, 0, 0.14, -0.25); // 猪鼻
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x2a1a14, -0.11, 0.24, -0.215); // 眼
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x2a1a14, 0.11, 0.24, -0.215);
    mobBox(mm, head, 0.08, 0.14, 0.05, skin, -0.24, 0.3, 0); // 耳
    mobBox(mm, head, 0.08, 0.14, 0.05, skin, 0.24, 0.3, 0);
    mobBox(mm, head, 0.46, 0.1, 0.46, gold, 0, 0.44, 0); // 金冠/额饰
    g.add(head); mm.head = head;
    mobBox(mm, g, brute ? 0.7 : 0.62, 0.08, 0.38, gold, 0, 1.28, 0); // 金腰带
    mm.arms = [];
    for (const lx of [-0.32, 0.32]) {
      const arm = new THREE.Group();
      arm.position.set(lx, 1.2, 0);
      mobBox(mm, arm, 0.16, 0.56, 0.16, skin, 0, -0.26, 0);
      mobBox(mm, arm, 0.18, 0.08, 0.18, gold, 0, -0.04, 0); // 金臂环
      g.add(arm); mm.arms.push(arm);
    }
    for (const lx of [-0.14, 0.14]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.52, 0);
      mobBox(mm, piv, brute ? 0.2 : 0.18, 0.52, brute ? 0.2 : 0.18, cloth, 0, -0.26, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'zombie') {
    // 僵尸：绿色人形（双臂前伸）
    mobBox(mm, g, 0.5, 0.72, 0.28, 0x3a7d44, 0, 0.84, 0); // 躯干
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(mm, head, 0.42, 0.42, 0.42, 0x5a9e4a, 0, 0.2, 0);
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x1c2e18, -0.1, 0.24, -0.215); // 眼
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x1c2e18, 0.1, 0.24, -0.215);
    mm.helmetMesh = mobBox(mm, head, 0.5, 0.18, 0.5, 0xd8d8d8, 0, 0.42, 0); // D173 头盔盒（默认隐藏）
    mm.helmetMesh.visible = false;
    mm.helmetMat = mm.mats[mm.mats.length - 1];
    g.add(head);
    mm.head = head;
    mm.arms = [];
    for (const lx of [-0.33, 0.33]) { // 前伸手臂
      const arm = new THREE.Group();
      arm.position.set(lx, 1.14, -0.1);
      mobBox(mm, arm, 0.18, 0.18, 0.62, 0x356e3c, 0, -0.02, -0.28);
      g.add(arm); mm.arms.push(arm);
    }
    for (const lx of [-0.13, 0.13]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, 0);
      mobBox(mm, piv, 0.2, 0.48, 0.2, 0x2a4a8a, 0, -0.24, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'skeleton') {
    // 骷髅：灰白瘦削人形
    mobBox(mm, g, 0.36, 0.7, 0.2, 0xd8d8d0, 0, 0.86, 0); // 躯干
    mobBox(mm, g, 0.34, 0.08, 0.2, 0xbdbdb4, 0, 0.56, 0); // 骨盆
    const head = new THREE.Group();
    head.position.set(0, 1.34, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xe4e4dc, 0, 0.2, 0);
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, -0.1, 0.24, -0.205); // 眼窝
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, 0.1, 0.24, -0.205);
    mm.helmetMesh = mobBox(mm, head, 0.48, 0.18, 0.48, 0xd8d8d8, 0, 0.42, 0); // D174 头盔盒（默认隐藏）
    mm.helmetMesh.visible = false;
    mm.helmetMat = mm.mats[mm.mats.length - 1];
    g.add(head);
    mm.head = head;
    mm.arms = [];
    for (const lx of [-0.28, 0.28]) {
      const arm = new THREE.Group();
      arm.position.set(lx, 1.16, 0);
      mobBox(mm, arm, 0.13, 0.5, 0.13, 0xd0d0c8, 0, -0.22, -0.12);
      g.add(arm); mm.arms.push(arm);
    }
    for (const lx of [-0.11, 0.11]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, 0);
      mobBox(mm, piv, 0.13, 0.5, 0.13, 0xd0d0c8, 0, -0.25, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'creeper') {
    // 苦力怕：绿色四足（直立躯干 + 大头 + 四条短腿；官方比例近似）
    mobBox(mm, g, 0.5, 0.9, 0.3, 0x4fa848, 0, 0.85, 0); // 躯干
    const head = new THREE.Group();
    head.position.set(0, 1.3, 0);
    mobBox(mm, head, 0.46, 0.46, 0.46, 0x58b452, 0, 0.23, 0);
    mobBox(mm, head, 0.1, 0.1, 0.02, 0x101410, -0.11, 0.27, -0.235); // 眼
    mobBox(mm, head, 0.1, 0.1, 0.02, 0x101410, 0.11, 0.27, -0.235);
    mobBox(mm, head, 0.14, 0.18, 0.02, 0x0c100c, 0, 0.06, -0.235);   // 嘴
    g.add(head);
    mm.head = head;
    for (const [lx, lz] of [[-0.14, -0.15], [0.14, -0.15], [-0.14, 0.15], [0.14, 0.15]] as const) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.4, lz);
      mobBox(mm, piv, 0.22, 0.4, 0.22, 0x3d8a3c, 0, -0.2, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'witch') {
    // 女巫（D36）：村民体型改紫袍 + 尖帽
    mobBox(mm, g, 0.5, 0.85, 0.34, 0x5a3a6a, 0, 0.85, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.34, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xc8a878, 0, 0.2, 0);
    mobBox(mm, head, 0.46, 0.1, 0.46, 0x2a1a34, 0, 0.44, 0);   // 帽檐
    mobBox(mm, head, 0.26, 0.36, 0.26, 0x2a1a34, 0, 0.66, 0);  // 帽尖
    g.add(head);
    mm.head = head;
    for (const lx of [-0.11, 0.11]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, 0);
      mobBox(mm, piv, 0.13, 0.5, 0.13, 0x4a2e58, 0, -0.25, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'snowgolem') {
    // 雪傀儡（D37）：两段雪球身 + 南瓜头
    mobBox(mm, g, 0.6, 0.6, 0.6, 0xf0f6f8, 0, 0.42, 0);
    mobBox(mm, g, 0.42, 0.42, 0.42, 0xf8fbfc, 0, 0.95, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.28, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xd88a2a, 0, 0.2, 0);
    g.add(head);
    mm.head = head;
  } else if (type === 'cod' || type === 'salmon' || type === 'tropicalfish') {
    // 鱼类（D509）：扁身 + 尾鳍（鳕鱼灰绿 / 鲑鱼银红 / 热带鱼黄蓝）
    const col = type === 'cod' ? 0x8aa8c8 : type === 'salmon' ? 0xc05050 : 0xe8d05a;
    mobBox(mm, g, 0.24, 0.24, 0.5, col, 0, 0.28, 0);
    mm.tail = new THREE.Group(); mm.tail.position.set(0, 0.3, 0.18);
    mobBox(mm, mm.tail, 0.06, 0.18, 0.14, col, 0, 0, 0.12);
    g.add(mm.tail);
    mobBox(mm, g, 0.05, 0.12, 0.1, col, 0, 0.4, -0.1);
  } else if (type === 'pufferfish') {
    // 河豚（D509）：鼓圆身 + 短刺
    mobBox(mm, g, 0.55, 0.55, 0.55, 0xd0b060, 0, 0.4, 0);
    mobBox(mm, g, 0.62, 0.06, 0.06, 0xa08840, 0, 0.68, 0);
    mobBox(mm, g, 0.06, 0.62, 0.06, 0xa08840, 0, 0.4, 0);
  } else if (type === 'evoker') {
    // 唤魔者（D493）：灰袍法师（卫道士同构换色）+ 金色臂章
    mobBox(mm, g, 0.52, 0.9, 0.4, 0x6a6a72, 0, 1.0, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.62, 0);
    mobBox(mm, head, 0.38, 0.36, 0.38, 0xa8a8b0, 0, 0.18, 0);
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.54, 0.1, 0.42, 0xc8a84a, 0, 1.42, 0);
  } else if (type === 'enderman') {
    // 末影人（D583）：瘦高黑体 + 紫眼（官方 2.9 格高近似 2.7）
    mobBox(mm, g, 0.4, 1.4, 0.4, 0x1a1a24, 0, 1.5, 0);
    const head = new THREE.Group();
    head.position.set(0, 2.3, 0);
    mobBox(mm, head, 0.44, 0.36, 0.44, 0x1a1a24, 0, 0.18, 0);
    mobBox(mm, head, 0.34, 0.06, 0.02, 0xc84ad8, 0, 0.2, 0.23); // 紫眼条
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.12, 1.3, 0.12, 0x1a1a24, -0.22, 0.65, 0);
    mobBox(mm, g, 0.12, 1.3, 0.12, 0x1a1a24, 0.22, 0.65, 0);
    // 第12波：搬起方块的展示盒（双臂前方；默认隐藏，applyEndermanCarry 开关并按方块着色）
    const carry = mobBox(mm, g, 0.5, 0.5, 0.5, 0x8a8a8a, 0, 2.0, -0.42);
    carry.visible = false;
    mm.carryMesh = carry;
  } else if (type === 'vex') {
    // 恼鬼（D497）：小型灰身 + 双翼
    mobBox(mm, g, 0.36, 0.42, 0.3, 0x9a9ab2, 0, 0.5, 0);
    mm.wings = [];
    for (const sx of [-1, 1]) {
      const wing = new THREE.Group(); wing.position.set(sx * 0.12, 0.66, 0);
      mobBox(mm, wing, 0.42, 0.08, 0.14, 0xd8d8e8, sx * 0.18, 0, 0);
      g.add(wing); mm.wings.push(wing);
    }
  } else if (type === 'minecart') {
    // 矿车（D472）：车斗 + 两对轮（近似官方 Minecart）
    mobBox(mm, g, 0.9, 0.4, 0.62, 0x9a9aa2, 0, 0.36, 0);
    mobBox(mm, g, 0.7, 0.08, 0.42, 0x6a6a72, 0, 0.6, 0);
    mobBox(mm, g, 0.12, 0.24, 0.1, 0x3d3d42, -0.3, 0.12, 0.3);
    mobBox(mm, g, 0.12, 0.24, 0.1, 0x3d3d42, 0.3, 0.12, 0.3);
  } else if (type === 'boat') {
    // 船（D39）：敞口船体（三段盒近似）
    mobBox(mm, g, 1.25, 0.32, 0.65, 0x8a5a2a, 0, 0.16, 0);
    mobBox(mm, g, 1.25, 0.18, 0.1, 0x6a4a20, 0, 0.4, 0.3);
    mobBox(mm, g, 1.25, 0.18, 0.1, 0x6a4a20, 0, 0.4, -0.3);
  } else if (type === 'wolf') {
    // 狼（D68）：灰色四足 + 尾巴；红色项圈小盒常驻模型（驯服时可见——官方 Collar 为红色染色，
    // 与羊毛盒同思路合并进模型组，不新增运行时对象；池化复位为隐藏）
    mobBox(mm, g, 0.4, 0.42, 0.78, 0xb4b4b4, 0, 0.6, 0.05);   // 躯干
    const head = new THREE.Group();
    head.position.set(0, 0.78, -0.52);
    mobBox(mm, head, 0.34, 0.32, 0.34, 0xc2c2c2, 0, 0.12, 0);  // 头
    mobBox(mm, head, 0.09, 0.13, 0.06, 0x8e8e8e, -0.1, 0.32, 0.04); // 耳
    mobBox(mm, head, 0.09, 0.13, 0.06, 0x8e8e8e, 0.1, 0.32, 0.04);
    mobBox(mm, head, 0.1, 0.1, 0.12, 0x3a3a3a, 0, 0.1, -0.22); // 吻部
    g.add(head);
    mm.head = head;
    mm.collar = mobBox(mm, g, 0.38, 0.12, 0.36, 0xb02e26, 0, 0.7, -0.42); // 红色项圈（官方 Collar）
    mm.collar.visible = false;
    mobBox(mm, g, 0.12, 0.12, 0.42, 0x9e9e9e, 0, 0.66, 0.52);  // 尾
    for (const [lx, lz] of [[-0.14, -0.26], [0.14, -0.26], [-0.14, 0.3], [0.14, 0.3]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.42, lz);
      mobBox(mm, piv, 0.14, 0.42, 0.14, 0xa8a8a8, 0, -0.21, 0);
      g.add(piv); mm.legs.push(piv);
    }
  }
  if (type === 'wolf') { // 第9波：狼铠外观盒（默认隐藏，applyWolfArmor 开关）
    mm.wolfArmorMesh = mobBox(mm, g, 0.46, 0.26, 0.82, 0x9a8a6a, 0, 0.62, 0.05);
    mm.wolfArmorMesh.visible = false;
    const wm = mm.wolfArmorMesh.material as THREE.MeshBasicMaterial;
    mm.wolfArmorMat = mm.mats.find(p => p.mat === wm);
  } else if (type === 'cat') {
    // 猫（D72）：小四足（虎斑棕近似）；驯服判定走状态而非外观（官方 11 种花色本项目不做，边界）
    mobBox(mm, g, 0.34, 0.3, 0.58, 0x8a5a2a, 0, 0.36, 0.04);   // 躯干
    const head = new THREE.Group();
    head.position.set(0, 0.5, -0.38);
    mobBox(mm, head, 0.26, 0.24, 0.26, 0x96662e, 0, 0.1, 0);   // 头
    mobBox(mm, head, 0.07, 0.09, 0.05, 0x7a4c20, -0.08, 0.26, 0); // 耳
    mobBox(mm, head, 0.07, 0.09, 0.05, 0x7a4c20, 0.08, 0.26, 0);
    mobBox(mm, head, 0.06, 0.04, 0.02, 0x4ac14a, -0.06, 0.12, -0.14); // 绿眼
    mobBox(mm, head, 0.06, 0.04, 0.02, 0x4ac14a, 0.06, 0.12, -0.14);
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.08, 0.08, 0.34, 0x7a4c20, 0, 0.44, 0.42);  // 尾
    for (const [lx, lz] of [[-0.11, -0.2], [0.11, -0.2], [-0.11, 0.22], [0.11, 0.22]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.24, lz);
      mobBox(mm, piv, 0.1, 0.24, 0.1, 0x7f5224, 0, -0.12, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'spider') {
    // 蜘蛛（D71）：深色大腹 + 头胸部 + 红眼；八足以 4 组盒近似（官方比例）
    mobBox(mm, g, 0.85, 0.5, 0.85, 0x2c2428, 0, 0.5, 0.28);    // 腹部
    mobBox(mm, g, 0.55, 0.42, 0.5, 0x3a3038, 0, 0.5, -0.42);   // 头胸部
    mobBox(mm, g, 0.1, 0.1, 0.02, 0xc02020, -0.12, 0.58, -0.68); // 红眼
    mobBox(mm, g, 0.1, 0.1, 0.02, 0xc02020, 0.12, 0.58, -0.68);
    mobBox(mm, g, 0.07, 0.07, 0.02, 0x901818, -0.05, 0.44, -0.68);
    mobBox(mm, g, 0.07, 0.07, 0.02, 0x901818, 0.05, 0.44, -0.68);
    for (const [lx, lz] of [[-0.5, -0.42], [0.5, -0.42], [-0.5, 0.28], [0.5, 0.28]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, lz);
      mobBox(mm, piv, 0.55, 0.1, 0.1, 0x241c20, lx < 0 ? -0.24 : 0.24, -0.06, 0); // 侧伸节肢
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'phantom') {
    // 幻翼（D72）：蓝灰飞行体 + 双翼 + 尾（官方 Phantom 比例近似；无腿）
    mobBox(mm, g, 0.5, 0.28, 0.9, 0x4a5a6a, 0, 0.3, 0.1);      // 身体
    const head = new THREE.Group();
    head.position.set(0, 0.34, -0.58);
    mobBox(mm, head, 0.4, 0.26, 0.4, 0x556a7a, 0, 0, 0);
    mobBox(mm, head, 0.12, 0.08, 0.02, 0x3ac14a, -0.11, 0.03, -0.21); // 绿眼
    mobBox(mm, head, 0.12, 0.08, 0.02, 0x3ac14a, 0.11, 0.03, -0.21);
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.24, 0.18, 0.55, 0x40505e, 0, 0.3, 0.78);   // 尾
    mm.wings = [];
    for (const sx of [-1, 1]) {
      const wing = new THREE.Group(); wing.position.set(sx * 0.18, 0.34, 0.1);
      mobBox(mm, wing, 0.7, 0.06, 0.5, 0x45566a, sx * 0.38, 0, 0);
      g.add(wing); mm.wings.push(wing);
    }
  } else if (type === 'ghast') {
    // 恶魂（R77，官方 /w/Ghast）：4 格大白立方体 + 9 条触手 + 红眼缝（官方默认闭眼为竖缝）。
    // 身体 3.6 立方（hitbox 4×4 略缩防贴脸穿模）、中心 y=2.4（视觉 ~4.2 格贴合 hitbox）。
    mobBox(mm, g, 3.6, 3.6, 3.6, 0xececec, 0, 2.4, 0);           // 身体
    mobBox(mm, g, 0.08, 0.5, 0.08, 0x3a2828, -0.5, 2.8, -1.82);  // 左眼缝
    mobBox(mm, g, 0.08, 0.5, 0.08, 0x3a2828, 0.5, 2.8, -1.82);   // 右眼缝
    mobBox(mm, g, 0.3, 0.4, 0.06, 0x2a1e1e, 0, 1.9, -1.82);      // 嘴
    for (const [tx, tz] of [[-1.3, -1.3], [0, -1.3], [1.3, -1.3], [-1.3, 0], [0, 0], [1.3, 0], [-1.3, 1.3], [0, 1.3], [1.3, 1.3]] as const) {
      mobBox(mm, g, 0.34, 2.0, 0.34, 0xd8d8d4, tx, 0.2, tz);     // 9 触手（官方 9 条）
    }
  } else if (type === 'armorstand') {
    // 盔甲架（R14-A D411）：十字横臂立柱 + 底座（官方比例近似；本项目不展示盔甲——边界）
    mobBox(mm, g, 0.14, 0.1, 0.5, 0xb8a888, 0, 0.05, 0);     // 底座
    mobBox(mm, g, 0.12, 0.95, 0.12, 0xc8b898, 0, 0.56, 0);   // 立柱
    mobBox(mm, g, 0.62, 0.1, 0.1, 0xc8b898, 0, 0.92, 0);     // 横臂
    mobBox(mm, g, 0.2, 0.2, 0.14, 0xc8b898, 0, 1.14, 0);     // 头
  } else if (type === 'vindicator') {
    // 卫道士（R13-B D381）：灰皮肤村民型 + 铁斧（官方绿宝石眼近似为亮点）
    mobBox(mm, g, 0.5, 0.85, 0.36, 0x9aa2ac, 0, 0.95, 0);    // 躯干
    mobBox(mm, g, 0.34, 0.34, 0.3, 0x8a929c, 0, 1.6, -0.05); // 头
    mobBox(mm, g, 0.1, 0.06, 0.02, 0x2a3a2a, -0.08, 1.66, -0.21); // 左眼（暗绿）
    mobBox(mm, g, 0.1, 0.06, 0.02, 0x2a3a2a, 0.08, 1.66, -0.21);
    const vArmR = new THREE.Group(); vArmR.position.set(0.34, 1.25, -0.18); // 持斧臂枢轴
    mobBox(mm, vArmR, 0.08, 0.5, 0.08, 0xb0b8c0, 0, -0.2, 0);
    mobBox(mm, vArmR, 0.1, 0.34, 0.14, 0xd8dde2, 0.06, 0.03, -0.06);   // 铁斧
    g.add(vArmR); mm.arms = [vArmR];
    for (const [lx, lz] of [[-0.12, -0.1], [0.12, -0.1], [-0.12, 0.1], [0.12, 0.1]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.55, lz);
      mobBox(mm, piv, 0.14, 0.56, 0.14, 0x7e8792, 0, -0.28, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'horse' || type === 'donkey' || type === 'mule') {
    // 马/驴/骡（R13-A D375 + R86）：四足大模型；马棕鬃黑、驴灰长耳、骡棕灰短耳
    const horse = type === 'horse', mule = type === 'mule';
    const bodyC = horse ? 0xa8743a : mule ? 0x8a6a4a : 0x8a8a84;
    const maneC = horse ? 0x4a3520 : mule ? 0x5a4230 : 0x5a5a56;
    const headC = horse ? 0x9a6834 : mule ? 0x8a6244 : 0x7e7e78;
    mobBox(mm, g, 0.72, 0.72, 1.45, bodyC, 0, 1.05, 0.02);   // 躯干
    mobBox(mm, g, 0.42, 0.52, 0.62, headC, 0, 1.45, -0.95);  // 头颈
    mobBox(mm, g, 0.3, 0.42, 0.14, maneC, 0, 1.62, -0.62);   // 鬃/颈背
    if (horse) mobBox(mm, g, 0.34, 0.3, 0.18, maneC, 0, 1.62, -0.4);
    else if (mule) { mobBox(mm, g, 0.08, 0.28, 0.06, headC, -0.14, 1.82, -0.95); mobBox(mm, g, 0.08, 0.28, 0.06, headC, 0.14, 1.82, -0.95); } // 骡短耳
    else { mobBox(mm, g, 0.08, 0.34, 0.06, headC, -0.14, 1.86, -0.95); mobBox(mm, g, 0.08, 0.34, 0.06, headC, 0.14, 1.86, -0.95); } // 驴长耳
    mobBox(mm, g, 0.24, 0.5, 0.22, bodyC, 0, 0.62, 0.78);    // 臀尾根
    for (const [lx, lz] of [[-0.24, -0.5], [0.24, -0.5], [-0.24, 0.52], [0.24, 0.52]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.72, lz);
      mobBox(mm, piv, 0.18, 0.74, 0.18, horse ? 0x8a5e2e : mule ? 0x745840 : 0x6e6e68, 0, -0.37, 0);
      g.add(piv); mm.legs.push(piv);
    }
    if (horse) { // 马铠外观盒（默认隐藏；仅成年马可装备，见 entities.equipHorseArmor）
      mm.horseArmorMesh = mobBox(mm, g, 0.78, 0.46, 1.2, 0x8a5a2a, 0, 1.14, 0.02);
      mm.horseArmorMesh.visible = false;
      const am = mm.horseArmorMesh.material as THREE.MeshBasicMaterial;
      mm.horseArmorMat = mm.mats.find(p => p.mat === am);
    }
  } else if (type === 'camel') {
    // 骆驼（R86 官方 /w/Camel）：高驼峰 + 长颈，hitbox 1.7×2.375（模型按盒近似）
    const BODY = 0xd8b878, DARK = 0x8a6a3a, SAND = 0xc8a868;
    mobBox(mm, g, 0.95, 0.85, 1.55, BODY, 0, 1.35, 0.05);       // 躯干
    mobBox(mm, g, 0.7, 0.45, 0.75, BODY, 0, 1.9, 0.1);          // 驼峰
    mobBox(mm, g, 0.34, 1.0, 0.34, SAND, 0, 1.95, -0.8);        // 长颈
    const head = new THREE.Group();
    head.position.set(0, 2.35, -0.95);
    mobBox(mm, head, 0.4, 0.34, 0.55, BODY, 0, 0.1, 0);         // 头
    mobBox(mm, head, 0.12, 0.08, 0.06, 0x2a1e12, -0.13, 0.2, -0.29); // 眼
    mobBox(mm, head, 0.12, 0.08, 0.06, 0x2a1e12, 0.13, 0.2, -0.29);
    mobBox(mm, head, 0.08, 0.16, 0.06, DARK, -0.14, 0.36, 0.12); // 耳
    mobBox(mm, head, 0.08, 0.16, 0.06, DARK, 0.14, 0.36, 0.12);
    g.add(head); mm.head = head;
    mobBox(mm, g, 0.18, 0.5, 0.2, DARK, 0, 1.2, 0.9);           // 尾
    for (const [lx, lz] of [[-0.32, -0.55], [0.32, -0.55], [-0.32, 0.55], [0.32, 0.55]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.85, lz);
      mobBox(mm, piv, 0.2, 0.85, 0.2, SAND, 0, -0.425, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'parrot') {
    // 鹦鹉（R86 官方 /w/Parrot）：小型鸟体 + 双翼 + 钩喙 + 长尾
    mobBox(mm, g, 0.3, 0.34, 0.42, 0x3ac14a, 0, 0.5, 0.02);     // 躯干
    const head = new THREE.Group();
    head.position.set(0, 0.72, -0.18);
    mobBox(mm, head, 0.24, 0.22, 0.24, 0x44d054, 0, 0.1, 0);    // 头
    mobBox(mm, head, 0.1, 0.12, 0.14, 0xd8c838, 0, 0.02, -0.18); // 喙
    mobBox(mm, head, 0.06, 0.06, 0.04, 0x1a1a1a, -0.08, 0.14, -0.12); // 眼
    mobBox(mm, head, 0.06, 0.06, 0.04, 0x1a1a1a, 0.08, 0.14, -0.12);
    g.add(head); mm.head = head;
    mm.wings = [];
    for (const sx of [-1, 1]) {
      const wing = new THREE.Group(); wing.position.set(sx * 0.1, 0.62, 0.02);
      mobBox(mm, wing, 0.08, 0.3, 0.14, 0x2aa83a, sx * 0.14, 0, 0);
      g.add(wing); mm.wings.push(wing);
    }
    mobBox(mm, g, 0.12, 0.1, 0.42, 0xd8c838, 0, 0.42, 0.32);     // 长尾
    for (const [lx, lz] of [[-0.08, -0.06], [0.08, -0.06]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.28, lz);
      mobBox(mm, piv, 0.05, 0.24, 0.05, 0xc8a838, 0, -0.12, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'ocelot') {
    // 豹猫（R86 官方 /w/Ocelot）：黄色猫科 + 斑点纹 + 长尾（比猫略大）
    mobBox(mm, g, 0.38, 0.32, 0.7, 0xe8c860, 0, 0.4, 0.04);     // 躯干
    const head = new THREE.Group();
    head.position.set(0, 0.56, -0.44);
    mobBox(mm, head, 0.3, 0.26, 0.28, 0xe8c860, 0, 0.1, 0);     // 头
    mobBox(mm, head, 0.09, 0.1, 0.05, 0x8a6a2a, -0.09, 0.28, 0); // 耳
    mobBox(mm, head, 0.09, 0.1, 0.05, 0x8a6a2a, 0.09, 0.28, 0);
    mobBox(mm, head, 0.08, 0.05, 0.02, 0x2a5a2a, -0.07, 0.13, -0.15); // 眼
    mobBox(mm, head, 0.08, 0.05, 0.02, 0x2a5a2a, 0.07, 0.13, -0.15);
    g.add(head); mm.head = head;
    mobBox(mm, g, 0.08, 0.08, 0.46, 0x8a6a2a, 0, 0.48, 0.5);     // 尾
    mobBox(mm, g, 0.18, 0.12, 0.12, 0x8a6a2a, -0.16, 0.5, -0.1); // 肩部斑点
    mobBox(mm, g, 0.18, 0.12, 0.12, 0x8a6a2a, 0.16, 0.5, 0.1);
    for (const [lx, lz] of [[-0.12, -0.24], [0.12, -0.24], [-0.12, 0.26], [0.12, 0.26]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.28, lz);
      mobBox(mm, piv, 0.11, 0.28, 0.11, 0xd8b850, 0, -0.14, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'slime') {
    // 史莱姆（R12-A D343）：半透绿立方 + 内芯 + 眼嘴（体型由生成时 group.scale 分档：大1/中0.55/小0.32）
    const body = mobBox(mm, g, 0.9, 0.9, 0.9, 0x5fae52, 0, 0.45, 0);
    (body.material as THREE.MeshBasicMaterial).transparent = true; (body.material as THREE.MeshBasicMaterial).opacity = 0.72;
    mobBox(mm, g, 0.5, 0.5, 0.5, 0x4a8a40, 0, 0.32, 0);       // 内芯
    mobBox(mm, g, 0.12, 0.1, 0.04, 0x1c2a18, -0.16, 0.55, -0.46); // 左眼
    mobBox(mm, g, 0.12, 0.1, 0.04, 0x1c2a18, 0.16, 0.55, -0.46);  // 右眼
    mobBox(mm, g, 0.16, 0.06, 0.04, 0x1c2a18, 0, 0.36, -0.46);    // 嘴
  } else if (type === 'fox') {
    // 狐狸（R10-F D297）：橙躯 + 白尾尖 + 立耳（官方比例近似）
    mobBox(mm, g, 0.5, 0.45, 0.9, 0xd07830, 0, 0.5, 0.02);   // 躯干
    mobBox(mm, g, 0.32, 0.3, 0.32, 0xd88438, 0, 0.66, -0.58); // 头
    mobBox(mm, g, 0.08, 0.14, 0.06, 0xb86424, -0.1, 0.84, -0.56); // 左耳
    mobBox(mm, g, 0.08, 0.14, 0.06, 0xb86424, 0.1, 0.84, -0.56);  // 右耳
    mobBox(mm, g, 0.1, 0.08, 0.06, 0x2a2a2a, -0.08, 0.66, -0.75); // 左眼
    mobBox(mm, g, 0.1, 0.08, 0.06, 0x2a2a2a, 0.08, 0.66, -0.75);  // 右眼
    mobBox(mm, g, 0.22, 0.22, 0.55, 0xd07830, 0, 0.62, 0.62);   // 尾
    mobBox(mm, g, 0.2, 0.18, 0.14, 0xf0f0ec, 0, 0.66, 0.92);    // 尾尖（白）
    const carry = mobBox(mm, g, 0.14, 0.12, 0.18, 0xd8b048, 0, 0.58, -0.8); // R70 嘴部叼物盒（默认隐藏）
    carry.visible = false;
    mm.carryMesh = carry;
    for (const [lx, lz] of [[-0.16, -0.3], [0.16, -0.3], [-0.16, 0.3], [0.16, 0.3]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.3, lz);
      mobBox(mm, piv, 0.12, 0.3, 0.12, 0x8a4a18, 0, -0.15, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'bee') {
    // 蜜蜂（R10-G D299）：黄黑条纹悬飞体 + 半透翅（官方比例近似）
    mobBox(mm, g, 0.55, 0.45, 0.65, 0xe8b83a, 0, 0.55, 0);    // 体
    mobBox(mm, g, 0.57, 0.12, 0.12, 0x3a3226, 0, 0.58, -0.18); // 纹1
    mobBox(mm, g, 0.57, 0.12, 0.12, 0x3a3226, 0, 0.58, 0.08);  // 纹2
    mobBox(mm, g, 0.1, 0.1, 0.05, 0x2a2a2a, -0.12, 0.62, -0.34); // 眼
    mobBox(mm, g, 0.1, 0.1, 0.05, 0x2a2a2a, 0.12, 0.62, -0.34);
    mm.wings = [];
    for (const sx of [-1, 1]) {
      const wing = new THREE.Group(); wing.position.set(sx * 0.16, 0.82, -0.05);
      const wMesh = mobBox(mm, wing, 0.34, 0.03, 0.2, 0xd8e8f0, sx * 0.24, 0, 0);
      (wMesh.material as THREE.MeshBasicMaterial).transparent = true; (wMesh.material as THREE.MeshBasicMaterial).opacity = 0.65;
      g.add(wing); mm.wings.push(wing);
    }
  } else if (type === 'guardian') {
    // 守卫者（R10-B D287）：青绿独眼方块体 + 尾鳍（官方比例近似；激光用 near-attack 通道复用）
    mobBox(mm, g, 0.85, 0.75, 0.85, 0x5a8d7a, 0, 0.6, 0);    // 主体
    mobBox(mm, g, 0.55, 0.4, 0.3, 0x4d7d6b, 0, 0.55, -0.55); // 头部前伸
    mobBox(mm, g, 0.16, 0.16, 0.06, 0xe8a13a, 0, 0.62, -0.72); // 中央独眼（橙）
    mm.tail = new THREE.Group(); mm.tail.position.set(0, 0.6, 0.45);
    mobBox(mm, mm.tail, 0.5, 0.5, 0.18, 0x4d7d6b, 0, 0, 0.1);   // 尾鳍根
    mobBox(mm, mm.tail, 0.7, 0.6, 0.08, 0x43705f, 0, 0, 0.27);  // 尾鳍
    g.add(mm.tail);
    for (const [lx, lz] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.3, lz);
      mobBox(mm, piv, 0.12, 0.3, 0.12, 0x4d7d6b, 0, -0.15, 0); // 短鳍足
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'squid') {
    // 鱿鱼（R7-C D205）：蓝灰头足体 + 触手 4 组盒近似（官方比例）
    mobBox(mm, g, 0.7, 0.7, 0.7, 0x4a6a8a, 0, 0.55, 0);   // 头/体
    mobBox(mm, g, 0.5, 0.3, 0.5, 0x43607e, 0, 0.2, 0);    // 下体
    mobBox(mm, g, 0.1, 0.08, 0.02, 0x18222e, -0.14, 0.62, -0.36); // 眼
    mobBox(mm, g, 0.1, 0.08, 0.02, 0x18222e, 0.14, 0.62, -0.36);
    for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.12, lz);
      mobBox(mm, piv, 0.12, 0.36, 0.12, 0x3e5a78, 0, -0.18, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'pillager') {
    // 掠夺者（D73）：灰袍人形 + 交叉持弩（复用骷髅人形体型）
    mobBox(mm, g, 0.5, 0.72, 0.28, 0x5a5a52, 0, 0.84, 0);      // 躯干（灰袍）
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xb0a090, 0, 0.2, 0);
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, -0.1, 0.24, -0.205); // 眼
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, 0.1, 0.24, -0.205);
    mobBox(mm, head, 0.3, 0.06, 0.02, 0x4a3a2e, 0, 0.32, -0.205);     // 连眉（官方 unibrow）
    g.add(head);
    mm.head = head;
    const pArmL = new THREE.Group(); pArmL.position.set(-0.28, 1.16, -0.1);
    const pArmR = new THREE.Group(); pArmR.position.set(0.28, 1.16, -0.1);
    mobBox(mm, pArmL, 0.13, 0.5, 0.13, 0x514f48, 0, -0.1, 0); // 左臂（持弩前伸）
    mobBox(mm, pArmR, 0.13, 0.5, 0.13, 0x514f48, 0, -0.1, 0);  // 右臂
    g.add(pArmL); g.add(pArmR); mm.arms = [pArmL, pArmR];
    mobBox(mm, g, 0.09, 0.09, 0.5, 0x6a4a2a, 0, 1.0, -0.38);     // 弩身
    mobBox(mm, g, 0.36, 0.06, 0.08, 0x4a4a44, 0, 1.0, -0.6);     // 弩臂
    for (const lx of [-0.12, 0.12]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, 0);
      mobBox(mm, piv, 0.16, 0.48, 0.16, 0x454440, 0, -0.24, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'irongolem') {
    // 铁傀儡（D70）：大盒身 + 长臂 + 短腿 + 鼻（官方 Iron Golem 比例近似）
    mobBox(mm, g, 0.9, 0.85, 0.5, 0xb8b8b4, 0, 1.32, 0);       // 躯干
    const head = new THREE.Group();
    head.position.set(0, 2.0, 0);
    mobBox(mm, head, 0.5, 0.5, 0.5, 0xc6c6c2, 0, 0.22, 0);
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x3a2a1a, -0.11, 0.3, -0.26); // 眼
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x3a2a1a, 0.11, 0.3, -0.26);
    mobBox(mm, head, 0.12, 0.28, 0.06, 0x9a8a6a, 0, 0.14, -0.27);   // 鼻
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.26, 1.15, 0.26, 0xa8a8a4, -0.6, 1.05, 0);  // 长臂（左）
    mobBox(mm, g, 0.26, 1.15, 0.26, 0xa8a8a4, 0.6, 1.05, 0);   // 长臂（右）
    mobBox(mm, g, 0.3, 0.24, 0.3, 0x9a9a96, -0.6, 0.42, 0);    // 手
    mobBox(mm, g, 0.3, 0.24, 0.3, 0x9a9a96, 0.6, 0.42, 0);
    for (const lx of [-0.2, 0.2]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.9, 0);
      mobBox(mm, piv, 0.32, 0.9, 0.32, 0x9e9e9a, 0, -0.45, 0);
      g.add(piv); mm.legs.push(piv);
    }
    // R46-D1231：真裂纹层（官方 crackiness 4 档 → 3 层裂纹盒；材质独立不进 mats，压暗不污染裂纹色）
    {
      const mkCrack = (w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Group) => {
        const geo = new THREE.BoxGeometry(w, h, d);
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x4a4a48 }));
        mesh.position.set(x, y, z);
        parent.add(mesh);
        return mesh;
      };
      const l1 = new THREE.Group(); // stage≥1：躯干正面横裂 + 头顶细缝
      mkCrack(0.62, 0.045, 0.02, 0.08, 1.55, 0.26, l1);
      mkCrack(0.05, 0.30, 0.02, -0.14, 2.12, 0.26, l1);
      const l2 = new THREE.Group(); // stage≥2：侧面竖裂 + 左臂根部
      mkCrack(0.02, 0.40, 0.05, -0.45, 1.35, 0.0, l2);
      mkCrack(0.30, 0.045, 0.02, 0.18, 1.18, 0.26, l2);
      mkCrack(0.02, 0.22, 0.02, 0.16, 2.05, 0.26, l2);
      const l3 = new THREE.Group(); // stage≥3：碎裂网（躯干背/右/腿根）
      mkCrack(0.02, 0.36, 0.05, 0.45, 1.30, 0.0, l3);
      mkCrack(0.02, 0.30, 0.05, 0.0, 1.42, 0.26, l3);
      mkCrack(0.36, 0.045, 0.02, -0.05, 0.95, 0.26, l3);
      mkCrack(0.02, 0.26, 0.02, -0.3, 2.16, 0.26, l3);
      for (const layer of [l1, l2, l3]) layer.visible = false;
      mm.cracks = [l1, l2, l3];
      g.add(l1); g.add(l2); g.add(l3);
    }
  } else { // villager 村民
    mobBox(mm, g, 0.5, 0.85, 0.34, 0x7a5b3a, 0, 0.85, 0);
    mobBox(mm, g, 0.56, 0.18, 0.4, 0x6a4f34, 0, 1.12, 0);
    mobBox(mm, g, 0.4, 0.12, 0.12, 0x6a4f34, 0, 1.0, -0.2);
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(mm, head, 0.42, 0.42, 0.42, 0xc8a080, 0, 0.2, 0);
    mobBox(mm, head, 0.1, 0.26, 0.1, 0xb08860, 0, 0.1, -0.24);
    mobBox(mm, head, 0.36, 0.05, 0.02, 0x4a3a2a, 0, 0.3, -0.215);
    g.add(head);
    mm.head = head;
  }
  if (type === 'dragon') {
    // R32 末影龙（Boss）：黑紫盒体组合（身/头/双翼/尾三节/洋红自发光双眼）
    const BODY = 0x1a1420, WING = 0x2a2036, EYE = 0xd06ad0;
    mobBox(mm, g, 4, 2.5, 7, BODY, 0, 2.2, 0);            // 躯干
    mobBox(mm, g, 2.5, 2.5, 3, BODY, 0, 3.0, 4.6);        // 头颈
    mobBox(mm, g, 6, 0.3, 3.5, WING, -4.5, 3.4, 0);       // 左翼
    mobBox(mm, g, 6, 0.3, 3.5, WING, 4.5, 3.4, 0);        // 右翼
    mobBox(mm, g, 1.2, 1.2, 2.5, BODY, 0, 2.0, -4.6);     // 尾 1
    mobBox(mm, g, 1.0, 1.0, 2.4, BODY, 0, 1.8, -7.0);     // 尾 2
    mobBox(mm, g, 0.8, 0.8, 2.2, BODY, 0, 1.6, -9.3);     // 尾 3
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshBasicMaterial({ color: EYE }));
    eyeL.position.set(-0.7, 3.3, 6.0); g.add(eyeL);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshBasicMaterial({ color: EYE }));
    eyeR.position.set(0.7, 3.3, 6.0); g.add(eyeR);
    mm.head = g;
  }
  if (type === 'wither') {
    // R34 凋灵（Boss）：三头+躯干+肋骨竖条+尾椎（灰黑配色，白色自发光眼）
    const BODY = 0x252528, RIB = 0x8a8a92, EYE = 0xe8e8ff;
    mobBox(mm, g, 1.6, 1.6, 1.6, BODY, 0, 3.6, 0);      // 中央头
    mobBox(mm, g, 0.8, 0.8, 0.8, BODY, -1.2, 3.3, -0.2); // 左肩头
    mobBox(mm, g, 0.8, 0.8, 0.8, BODY, 1.2, 3.3, -0.2);  // 右肩头
    mobBox(mm, g, 1.2, 2.2, 1.2, BODY, 0, 1.8, 0);       // 躯干
    mobBox(mm, g, 0.3, 2.0, 0.2, RIB, -0.5, 1.8, 0.3);   // 肋 1
    mobBox(mm, g, 0.3, 1.7, 0.2, RIB, 0, 1.8, 0.3);      // 肋 2
    mobBox(mm, g, 0.3, 1.5, 0.2, RIB, 0.5, 1.8, 0.3);    // 肋 3
    mobBox(mm, g, 0.8, 0.8, 1.6, BODY, 0, 0.9, -0.5);    // 尾椎
    const eyeC = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.1), new THREE.MeshBasicMaterial({ color: EYE }));
    eyeC.position.set(0, 3.9, 0.85); g.add(eyeC);
    mm.head = g;
  } else if (type === 'shulker') {
    // R53 潜影贝（官方 /w/Shulker 1×1 壳体近似）：淡紫底座 + 淡紫壳 + 淡黄头部。
    // 壳体张合/瞬移未实现（边界）；碰撞体 {1,1} 在 entities 的 MOB_BODY_OVERRIDE 旁表。
    mobBox(mm, g, 0.86, 0.4, 0.86, 0x9a7ba0, 0, 0.2, 0);  // 底座
    mobBox(mm, g, 1.0, 0.68, 1.0, 0xa876b8, 0, 0.72, 0);  // 壳
    const head = new THREE.Group();
    head.position.set(0, 0.66, 0);
    mobBox(mm, head, 0.36, 0.36, 0.36, 0xdcc48a, 0, 0.16, 0); // 探出头
    g.add(head);
    mm.head = head;
  } else if (type === 'goat') {
    // 第9波：山羊（官方 0.9×1.3）——白灰四足 + 双角 + 胡须
    mobBox(mm, g, 0.7, 0.58, 0.95, 0xd8d0c0, 0, 0.92, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.18, -0.58);
    mobBox(mm, head, 0.4, 0.36, 0.45, 0xe0d8c8, 0, 0.12, 0);
    mobBox(mm, head, 0.08, 0.2, 0.08, 0xc8b898, -0.12, 0.38, 0.02); // 角
    mobBox(mm, head, 0.08, 0.2, 0.08, 0xc8b898, 0.12, 0.38, 0.02);
    mobBox(mm, head, 0.08, 0.12, 0.05, 0xc8b898, -0.18, 0.16, -0.1); // 耳
    mobBox(mm, head, 0.08, 0.12, 0.05, 0xc8b898, 0.18, 0.16, -0.1);
    mobBox(mm, head, 0.12, 0.16, 0.06, 0xe8e0d4, 0, -0.08, -0.22); // 胡须
    g.add(head); mm.head = head;
    for (const [lx, lz] of [[-0.24, -0.3], [0.24, -0.3], [-0.24, 0.34], [0.24, 0.34]]) {
      const piv = new THREE.Group(); piv.position.set(lx, 0.46, lz); g.add(piv);
      mobBox(mm, piv, 0.14, 0.46, 0.14, 0xc8bfae, 0, -0.23, 0); mm.legs.push(piv);
    }
  } else if (type === 'panda') {
    // 第9波：熊猫（官方 1.3×1.25）——白身黑肢黑耳黑眼圈
    mobBox(mm, g, 1.0, 0.8, 1.15, 0xe8e8e8, 0, 0.98, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.25, -0.68);
    mobBox(mm, head, 0.65, 0.58, 0.55, 0xe8e8e8, 0, 0.16, 0);
    mobBox(mm, head, 0.18, 0.18, 0.06, 0x2a2a2e, -0.16, 0.28, -0.28); // 黑眼圈
    mobBox(mm, head, 0.18, 0.18, 0.06, 0x2a2a2e, 0.16, 0.28, -0.28);
    mobBox(mm, head, 0.16, 0.16, 0.08, 0x2a2a2e, -0.22, 0.46, 0.02); // 耳
    mobBox(mm, head, 0.16, 0.16, 0.08, 0x2a2a2e, 0.22, 0.46, 0.02);
    mobBox(mm, head, 0.12, 0.1, 0.06, 0x2a2a2e, 0, 0.04, -0.28); // 鼻
    g.add(head); mm.head = head;
    for (const [lx, lz] of [[-0.3, -0.34], [0.3, -0.34], [-0.3, 0.38], [0.3, 0.38]]) {
      const piv = new THREE.Group(); piv.position.set(lx, 0.48, lz); g.add(piv);
      mobBox(mm, piv, 0.2, 0.48, 0.2, 0x2a2a2e, 0, -0.24, 0); mm.legs.push(piv);
    }
  } else if (type === 'axolotl') {
    // 第9波：美西螈（官方 0.75×0.42）——粉体 + 外鳃三对 + 尾鳍
    mobBox(mm, g, 0.5, 0.28, 0.8, 0xf0a0b8, 0, 0.3, 0.04);
    mm.tail = new THREE.Group(); mm.tail.position.set(0, 0.3, 0.42);
    mobBox(mm, mm.tail, 0.3, 0.1, 0.5, 0xe890a8, 0, 0, 0.18); // 尾
    g.add(mm.tail);
    const head = new THREE.Group();
    head.position.set(0, 0.34, -0.5);
    mobBox(mm, head, 0.4, 0.28, 0.36, 0xf0a0b8, 0, 0.06, 0);
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      mobBox(mm, head, 0.06, 0.16, 0.06, 0xe86a96, sx * 0.24, 0.1 + i * 0.09, 0.04);
    }
    g.add(head); mm.head = head;
    for (const [lx, lz] of [[-0.2, -0.22], [0.2, -0.22], [-0.2, 0.24], [0.2, 0.24]]) {
      const piv = new THREE.Group(); piv.position.set(lx, 0.24, lz); g.add(piv);
      mobBox(mm, piv, 0.1, 0.2, 0.1, 0xe890a8, 0, -0.1, 0); mm.legs.push(piv);
    }
  } else if (type === 'frog') {
    // 第9波：青蛙（官方 0.5×0.5）——矮胖 + 鼓眼 + 四腿
    mobBox(mm, g, 0.42, 0.2, 0.5, 0x6a8a4a, 0, 0.3, 0.02);
    const head = new THREE.Group();
    head.position.set(0, 0.36, -0.28);
    mobBox(mm, head, 0.42, 0.2, 0.32, 0x7aa05a, 0, 0.02, 0);
    mobBox(mm, head, 0.1, 0.1, 0.1, 0xe8e8c8, -0.12, 0.16, -0.06);
    mobBox(mm, head, 0.1, 0.1, 0.1, 0xe8e8c8, 0.12, 0.16, -0.06);
    mobBox(mm, head, 0.05, 0.05, 0.03, 0x1a1a1a, -0.12, 0.18, -0.12);
    mobBox(mm, head, 0.05, 0.05, 0.03, 0x1a1a1a, 0.12, 0.18, -0.12);
    g.add(head); mm.head = head;
    for (const [lx, lz] of [[-0.16, -0.2], [0.16, -0.2], [-0.18, 0.24], [0.18, 0.24]]) {
      const piv = new THREE.Group(); piv.position.set(lx, 0.2, lz); g.add(piv);
      mobBox(mm, piv, 0.1, 0.2, 0.12, 0x5a7a3a, 0, -0.1, 0); mm.legs.push(piv);
    }
  } else if (type === 'tadpole') {
    // 第9波：蝌蚪（官方 0.3×0.2）——圆头 + 长尾，无腿
    mobBox(mm, g, 0.2, 0.16, 0.3, 0x4a5a3a, 0, 0.18, -0.06);
    mm.tail = new THREE.Group(); mm.tail.position.set(0, 0.18, 0.12);
    mobBox(mm, mm.tail, 0.12, 0.08, 0.4, 0x3a4a2a, 0, 0, 0.16); // 尾
    g.add(mm.tail);
    mobBox(mm, g, 0.05, 0.05, 0.03, 0xe8e8c8, -0.06, 0.22, -0.2);
    mobBox(mm, g, 0.05, 0.05, 0.03, 0xe8e8c8, 0.06, 0.22, -0.2);
    mm.head = g;
  } else if (type === 'sniffer') {
    // 第9波：嗅探兽（官方 1.9×1.75）——大体 + 长鼻 + 耳 + 四柱腿
    mobBox(mm, g, 1.4, 0.9, 1.9, 0x6a8a5a, 0, 1.05, 0.1);
    const head = new THREE.Group();
    head.position.set(0, 1.35, -1.15);
    mobBox(mm, head, 0.75, 0.65, 0.75, 0x7a9a6a, 0, 0.1, 0);
    mobBox(mm, head, 0.5, 0.42, 0.55, 0x8aa87a, 0, -0.08, -0.55); // 长鼻
    mobBox(mm, head, 0.12, 0.24, 0.08, 0x5a7a4a, -0.38, 0.28, 0); // 耳
    mobBox(mm, head, 0.12, 0.24, 0.08, 0x5a7a4a, 0.38, 0.28, 0);
    mobBox(mm, head, 0.1, 0.1, 0.05, 0x1a2a1a, -0.2, 0.22, -0.38);
    mobBox(mm, head, 0.1, 0.1, 0.05, 0x1a2a1a, 0.2, 0.22, -0.38);
    g.add(head); mm.head = head;
    mobBox(mm, g, 0.18, 0.5, 0.18, 0x5a7a4a, 0, 1.0, 1.0); // 尾
    for (const [lx, lz] of [[-0.5, -0.6], [0.5, -0.6], [-0.5, 0.7], [0.5, 0.7]]) {
      const piv = new THREE.Group(); piv.position.set(lx, 0.6, lz); g.add(piv);
      mobBox(mm, piv, 0.26, 0.6, 0.26, 0x5a7a4a, 0, -0.3, 0); mm.legs.push(piv);
    }
  } else if (type === 'armadillo') {
    // 第9波：犰狳（官方 0.7×0.65）——分节甲壳 + 短腿 + 尾
    mobBox(mm, g, 0.6, 0.38, 0.8, 0x9a7a5a, 0, 0.38, 0.02);
    mobBox(mm, g, 0.7, 0.3, 0.92, 0x8a6a4a, 0, 0.55, 0.02); // 甲壳
    for (let i = -1; i <= 1; i++) mobBox(mm, g, 0.72, 0.04, 0.12, 0x6a4a32, 0, 0.7, i * 0.24);
    const head = new THREE.Group();
    head.position.set(0, 0.42, -0.55);
    mobBox(mm, head, 0.3, 0.26, 0.32, 0xaa8a68, 0, 0, 0);
    mobBox(mm, head, 0.14, 0.1, 0.18, 0x8a6a4a, 0, -0.06, -0.2);
    g.add(head); mm.head = head;
    mobBox(mm, g, 0.14, 0.1, 0.3, 0x7a5a3a, 0, 0.42, 0.55); // 尾
    for (const [lx, lz] of [[-0.22, -0.26], [0.22, -0.26], [-0.22, 0.3], [0.22, 0.3]]) {
      const piv = new THREE.Group(); piv.position.set(lx, 0.26, lz); g.add(piv);
      mobBox(mm, piv, 0.12, 0.26, 0.12, 0x7a5a3a, 0, -0.13, 0); mm.legs.push(piv);
    }
  } else if (type === 'elder_guardian') {
    // 第10波：远古守卫者（官方 2×2 大体）——守卫者放大版 + 更深青绿甲壳 + 橙色独眼
    mobBox(mm, g, 1.7, 1.5, 1.7, 0x527a6a, 0, 1.2, 0);
    mobBox(mm, g, 1.1, 0.8, 0.6, 0x466a5c, 0, 1.1, -1.1);
    mobBox(mm, g, 0.32, 0.32, 0.08, 0xe8a13a, 0, 1.24, -1.44);
    mobBox(mm, g, 1.0, 1.0, 0.36, 0x466a5c, 0, 1.2, 1.1);
    mobBox(mm, g, 1.4, 1.2, 0.16, 0x3d5c50, 0, 1.2, 1.44);
    for (const [lx, lz] of [[-0.56, -0.56], [0.56, -0.56], [-0.56, 0.56], [0.56, 0.56]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.6, lz);
      mobBox(mm, piv, 0.24, 0.6, 0.24, 0x466a5c, 0, -0.3, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'silverfish' || type === 'endermite') {
    // 第10波：蠹虫（银灰分节）/ 末影螨（紫黑分节）——小体三节 + 短足
    const silver = type === 'silverfish';
    const body = silver ? 0x9a9a9a : 0x4a2a5a;
    const seg = silver ? 0x7a7a7a : 0x3a1e48;
    const eye = silver ? 0x2a2a2e : 0xe86ae8;
    mobBox(mm, g, 0.32, 0.2, 0.3, body, 0, 0.14, -0.12);
    mobBox(mm, g, 0.4, 0.22, 0.28, body, 0, 0.15, 0.14);
    mobBox(mm, g, 0.28, 0.18, 0.24, seg, 0, 0.14, 0.36);
    mobBox(mm, g, 0.08, 0.06, 0.03, eye, -0.08, 0.2, -0.28);
    mobBox(mm, g, 0.08, 0.06, 0.03, eye, 0.08, 0.2, -0.28);
    for (const [lx, lz] of [[-0.16, -0.12], [0.16, -0.12], [-0.18, 0.08], [0.18, 0.08], [-0.14, 0.28], [0.14, 0.28]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.1, lz);
      mobBox(mm, piv, 0.05, 0.12, 0.05, seg, 0, -0.06, 0);
      g.add(piv); mm.legs.push(piv);
    }
    mm.head = g;
  } else if (type === 'giant') {
    // 第10波：巨人（官方 12 格高、无 AI）——僵尸轮廓放大约 6 倍
    mobBox(mm, g, 3.2, 6.2, 1.7, 0x4a7d4a, 0, 7.0, 0);
    const head = new THREE.Group();
    head.position.set(0, 10.2, 0);
    mobBox(mm, head, 2.2, 2.2, 2.2, 0x5a9e4a, 0, 0, 0);
    mobBox(mm, head, 0.42, 0.36, 0.08, 0x1c2e18, -0.52, 0.32, -1.14);
    mobBox(mm, head, 0.42, 0.36, 0.08, 0x1c2e18, 0.52, 0.32, -1.14);
    g.add(head); mm.head = head;
    for (const lx of [-2.1, 2.1]) {
      mobBox(mm, g, 0.9, 5.2, 0.9, 0x3f6b3f, lx, 7.4, 0);
    }
    for (const lx of [-0.8, 0.8]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 4.2, 0);
      mobBox(mm, piv, 1.2, 4.2, 1.2, 0x2a4a8a, 0, -2.1, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'skeleton_horseman') {
    // 第10波：骷髅骑士（骷髅马陷阱复合体）——骷髅马骨架 + 骑手骷髅（无独立骑乘实体，边界见 alignment）
    const spec = creatureModel('skeleton_horse');
    if (spec) {
      const legCount = 4, bodyN = Math.max(0, spec.boxes.length - legCount);
      spec.boxes.forEach((b, i2) => {
        if (i2 < bodyN) { mobBox(mm, g, b.w, b.h, b.d, b.color, b.x, b.y, b.z); return; }
        const piv = new THREE.Group(); piv.position.set(b.x, b.y + b.h / 2, b.z);
        g.add(piv); mobBox(mm, piv, b.w, b.h, b.d, b.color, 0, -b.h / 2, 0); mm.legs.push(piv);
      });
      const rider = new THREE.Group();
      rider.position.set(0, 1.32, 0.02);
      mobBox(mm, rider, 0.34, 0.56, 0.22, 0xd8d8d0, 0, 0.3, 0); // 躯干
      const rh = new THREE.Group();
      rh.position.set(0, 0.64, 0);
      mobBox(mm, rh, 0.38, 0.36, 0.36, 0xe4e4dc, 0, 0.16, 0);
      mobBox(mm, rh, 0.09, 0.09, 0.02, 0x222222, -0.09, 0.2, -0.19);
      mobBox(mm, rh, 0.09, 0.09, 0.02, 0x222222, 0.09, 0.2, -0.19);
      rider.add(rh); mm.head = rh;
      for (const lx of [-0.26, 0.26]) {
        mobBox(mm, rider, 0.1, 0.42, 0.1, 0xd0d0c8, lx, 0.34, -0.08);
      }
      g.add(rider);
    }
  } else {
    // R39-F：12 新生物统一走 creatureModel 参数化构建（盒序 = 身体件在前、腿盒垫底）
    const spec = creatureModel(type);
    if (spec) {
      const legTypes = new Set(['polar_bear', 'sea_turtle', 'skeleton_horse', 'llama', 'hoglin', 'wither_skeleton', 'strider', 'zombified_piglin']);
      const legCount = legTypes.has(type) ? (type === 'wither_skeleton' || type === 'zombified_piglin' ? 2 : 4) : 0;
      const bodyN = Math.max(0, spec.boxes.length - legCount);
      spec.boxes.forEach((b, i) => {
        if (i < bodyN) { mobBox(mm, g, b.w, b.h, b.d, b.color, b.x, b.y, b.z); return; }
        const piv = new THREE.Group(); piv.position.set(b.x, b.y + b.h / 2, b.z);
        g.add(piv);
        mobBox(mm, piv, b.w, b.h, b.d, b.color, 0, -b.h / 2, 0);
        mm.legs.push(piv);
      });
      for (const e of spec.eyes) mobBox(mm, g, 0.14, 0.14, 0.08, e.color, e.x, e.y, e.z);
      mm.head = g;
    }
  }
  if (type === 'llama') { // R86 羊驼地毯外观（官方 carpet；项目以羊毛块近似，默认隐藏）
    mm.carpetMesh = mobBox(mm, g, 0.62, 0.06, 0.96, 0xe6e6e6, 0, 1.67, 0.05);
    mm.carpetMesh.visible = false;
    const cm = mm.carpetMesh.material as THREE.MeshBasicMaterial;
    mm.carpetMat = mm.mats.find(p => p.mat === cm);
  }
  return mm;
}
/* —— 剪羊毛 —— 官方：剪刀剪未剪毛的羊得 1–3 羊毛，羊变无毛；吃草或用发射器恢复。
   本项目简化：剪毛后 60–120 秒自行长回（不要求吃草），且 sheared 状态不写入存档。
   Day9：羊毛外观按 m.color 着色（白色 = 既有常量，视觉零回归）；sheared 是贴身羊皮色，与 color 无关。
   剪过毛的羊染色 → 长回的羊毛就是新色（官方 dyed→sheared→regrow 保留新色）。 */
/** R41 狼项圈默认色（官方 Collar 默认红）。 */
export const WOLF_COLLAR_DEFAULT = 0xb02e26;
/** R41 染料物品 → 项圈色（取染料物品的程序化色；骨粉=白、墨囊=黑由 sheepColorOfDye 谓词放行）。 */
export function collarHexOf(dyeType: number): number {
  return ITEMS[dyeType]?.col ?? WOLF_COLLAR_DEFAULT;
}
/** 狼毛色变体（D517）：按 color 序号着色狼的躯干/头/耳材质（跳过红色项圈）。 */
export function applyWolfVariant(m: { type: string; color?: number; mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }>; collar?: THREE.Mesh; collarColor?: number }): void {
  if (m.type !== 'wolf') return;
  const v = WOLF_VARIANTS[(m.color ?? 0) % WOLF_VARIANTS.length]!;
  const collarMat = m.collar?.material as THREE.MeshBasicMaterial | undefined;
  for (const pm of m.mats) {
    if (pm.mat === collarMat) continue; // R41：项圈按材质引用跳过（此前按颜色判据，项圈染色后会误染成毛色）
    pm.base.setRGB(v[0]! / 255, v[1]! / 255, v[2]! / 255);
    pm.mat.color.copy(pm.base);
  }
  // R41：项圈恢复为当前染色（无染色 = 默认红）
  if (collarMat) { const hex = m.collarColor ?? WOLF_COLLAR_DEFAULT; collarMat.color.setHex(hex); const pm = m.mats.find(p => p.mat === collarMat); if (pm) pm.base.setHex(hex); }
}
/** R41 狼项圈染色（官方 /w/Wolf：染料右键驯服狼 → 项圈变色，可反复换色）。
 *  项圈材质在 mats 注册表里（mobBox 统一注册），改 base 色 → 池化复位 copy(base) 跟随。 */
export function applyCollarColor(m: { type: string; collar?: THREE.Mesh; mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }>; collarColor?: number }, hex: number): void {
  if (m.type !== 'wolf' || !m.collar) return;
  m.collarColor = hex;
  const collarMat = m.collar.material as THREE.MeshBasicMaterial;
  collarMat.color.setHex(hex);
  const pm = m.mats.find(p => p.mat === collarMat);
  if (pm) pm.base.setHex(hex);
}
export function applyShearedLook(m: Mob) {
  if (!m.woolMesh || !m.woolMat) return;
  const s = m.sheared ? SHEARED_SCALE : WOOL_SCALE;
  m.woolMesh.scale.set(s[0], s[1], s[2]);
  m.woolMat.base.setHex(m.sheared ? SHEARED_BODY_COLOR : sheepWoolHex(m.color ?? 0));
}
/* —— D166 猫毛色变体：花色序号由出生锚点 home 推导（catVariantIndex），每次生成重染
 * （模型池按类型共享，与羊 applyShearedLook 同一模式）。模型盒注册序（buildMobModel 的
 * cat 分支）：0 躯干、1 头、2/3 耳、4/5 眼、6 尾、7–10 四腿 —— 只染 body/head/ear/leg，
 * 眼睛保持绿色。 —— */
export function applyCatVariant(m: Mob) {
  const hx = m.home ? m.home.x : Math.round(m.pos.x);
  const hz = m.home ? m.home.z : Math.round(m.pos.z);
  const v = catVariantIndex(hx, hz);
  m.variant = v;
  const c = CAT_VARIANTS[v];
  const setBase = (i: number, hex: number) => {
    const e = m.mats[i];
    if (e) { e.base.setHex(hex); e.mat.color.setHex(hex); }
  };
  setBase(0, c.body); setBase(1, c.head); setBase(2, c.ear); setBase(3, c.ear);
  setBase(6, c.leg); // 尾
  for (let i = 7; i <= 10; i++) setBase(i, c.leg);
}
/* —— D173/D174 官方装备生成：僵尸/骷髅戴盔（区域难度概率）。头盔盒常驻模型（默认隐藏），
 * applyHelmet 按档位显示并染色；日光燃烧跳过（官方：戴盔生物不在日光下燃烧），
 * 死亡按官方装备掉落概率掉落对应头盔（killMob）。 —— */
export function applyHelmet(m: Mob, tier: number) {
  if (tier <= 0 || tier >= HELMET_ITEM_OF_TIER.length) { m.helmetTier = undefined; return; }
  m.helmetTier = tier;
  const mat = (m as unknown as { helmetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color } }).helmetMat;
  if (m.helmetMesh) m.helmetMesh.visible = true;
  if (mat) { const hex = HELMET_COLOR_OF_TIER[tier] ?? 0xd8d8d8; mat.base.setHex(hex); mat.mat.color.setHex(hex); }
}
/* —— R70 狐狸叼物（官方 /w/Fox held item 近似）：嘴部小盒开关。itemId 仅作语义记录，
 * 视觉为通用小盒（不按物品着色/形变——边界）；池化模型复位隐藏（resetMobModel）。 —— */
export function applyFoxCarry(m: { type: string; carryMesh?: THREE.Mesh; carryItem?: number }, itemId: number): void {
  if (m.type !== 'fox') return;
  m.carryItem = itemId > 0 ? itemId : undefined;
  if (m.carryMesh) m.carryMesh.visible = itemId > 0;
}
/** 第12波 末影人搬方块：双臂前方小盒显隐 + 按方块着近似色（通用盒，不按方块形变——同狐狸口径）。
 *  blockId = 0 隐藏；池化模型复位（resetMobModel）隐藏并恢复灰色。 */
export function applyEndermanCarry(m: { type: string; carryMesh?: THREE.Mesh }, blockId: number): void {
  if (m.type !== 'enderman' || !m.carryMesh) return;
  m.carryMesh.visible = blockId > 0;
  if (blockId <= 0) return;
  const mat = m.carryMesh.material as THREE.MeshBasicMaterial;
  mat.color.setHex(endermanCarryColor(blockId));
}
/* —— R86 马铠外观：马躯干上的护甲盒按材质染色（官方 5 材质）；0 = 隐藏。 —— */
export function applyHorseArmor(m: { type: string; horseArmorMesh?: THREE.Mesh; horseArmorMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color } }, item: number): void {
  if (m.type !== 'horse' || !m.horseArmorMesh) return;
  m.horseArmorMesh.visible = item > 0;
  if (item <= 0) return;
  const hex = ITEMS[item]?.col ?? 0x8a5a2a;
  if (m.horseArmorMat) { m.horseArmorMat.base.setHex(hex); m.horseArmorMat.mat.color.setHex(hex); }
}
/* —— R86 羊驼地毯外观：羊毛方块 → 对应 16 色（项目以羊毛块近似 carpet）。 —— */
export function applyLlamaCarpet(m: { type: string; carpetMesh?: THREE.Mesh; carpetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color } }, woolBlock: number): void {
  if (m.type !== 'llama' || !m.carpetMesh) return;
  m.carpetMesh.visible = woolBlock > 0;
  if (woolBlock <= 0) return;
  const hex = sheepWoolHex(Math.max(0, woolColorIndexOfBlock(woolBlock)));
  if (m.carpetMat) { m.carpetMat.base.setHex(hex); m.carpetMat.mat.color.setHex(hex); }
}

/* —— 第16波：村民群系皮肤（官方 /w/Villager 七群系外观的项目子集）——
 * 村民模型盒注册序：0 长袍 / 1 肩部 / 2 下摆；头脸/鼻/眉不染色（保持肤色）。
 * 池化模型按 type 共享，生成/读档时按 spawnMobAt 的 variant 重染。 */
export function applyVillagerVariant(m: { type: string; variant?: number; mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }> }): void {
  if (m.type !== 'villager') return;
  const ROBE: ReadonlyArray<readonly [number, number]> = [
    [0x7a5b3a, 0x5e4428], // 0 平原（旧版棕色）
    [0x3a5a7a, 0x2a4460], // 1 针叶林（蓝袍）
    [0x8ab0c8, 0x6a90aa], // 2 雪原（浅蓝）
    [0x8a6a2a, 0x6a4e1c], // 3 热带草原（赭黄）
    [0x6a8a3a, 0x4e6a26], // 4 草甸（黄绿）
    [0x3a7a4a, 0x285e36], // 5 丛林（绿）
  ];
  const [robe, trim] = ROBE[(m.variant ?? 0) % ROBE.length]!;
  for (const [i, hex] of [[0, robe], [1, trim], [2, trim]] as const) {
    const e = m.mats[i];
    if (e) { e.base.setHex(hex); e.mat.color.setHex(hex); }
  }
}

/* —— 第9波：变体外观（熊猫棕色/美西螈五色/青蛙三色；池化模型按 type 共享，生成/读档时重染）——
 * 盒注册序见 buildMobModel：panda(0 身/1 头/2-3 黑圈/4-5 耳/6 鼻/7-10 腿)、
 * axolotl(0 身/1 尾/2 头/3-8 鳃/9-12 腿)、frog(0 身/1 头/2-5 眼/6-9 腿)。 */
export function applyW9Variant(m: { type: string; color?: number; mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }> }): void {
  const set = (i: number, hex: number) => {
    const e = m.mats[i];
    if (e) { e.base.setHex(hex); e.mat.color.setHex(hex); }
  };
  const c = m.color ?? 0;
  if (m.type === 'panda') {
    const body = c === 6 ? 0x9a6b4a : 0xe8e8e8; // 棕色变体
    const limb = c === 6 ? 0x4a3220 : 0x2a2a2e;
    set(0, body); set(1, body); set(2, limb); set(3, limb); set(4, limb); set(5, limb); set(6, limb);
    for (let i = 7; i <= 10; i++) set(i, limb);
  } else if (m.type === 'axolotl') {
    // 0 身 1 尾 2 头 3-8 鳃 9-12 腿
    const pale = [0xf0a0b8, 0x7a5a3a, 0xe8c040, 0x5ac8c8, 0x4a6ae8];
    const gill = [0xe86a96, 0xc87a50, 0xf0e070, 0x8ae8e8, 0x8a9af8];
    const lc = pale[c % pale.length]!;
    const gc = gill[c % gill.length]!;
    set(0, lc); set(1, lc); set(2, lc);
    for (let i = 3; i <= 8; i++) set(i, gc);
    for (let i = 9; i <= 12; i++) set(i, gc);
  } else if (m.type === 'frog') {
    const cols = [0xe08a3a, 0x6a8a4a, 0x4a9a5a];
    const fc = cols[c % cols.length]!;
    set(0, fc); set(1, fc);
    for (let i = 6; i <= 9; i++) set(i, fc);
  }
}
/* —— 第9波：狼铠外观（装备时显示躯干盒；耐久耗尽/卸下时隐藏）。 —— */
export function applyWolfArmor(m: { type: string; wolfArmorMesh?: THREE.Mesh; wolfArmorMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color }; wolfArmorDur?: number }, equipped: boolean): void {
  if (m.type !== 'wolf' || !m.wolfArmorMesh) return;
  m.wolfArmorMesh.visible = equipped;
}
