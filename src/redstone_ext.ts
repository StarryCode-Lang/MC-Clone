/* 我的世界 — 网页版
 * 红石 V（D613）运行时：扩展方块段的阳光探测器 / 目标方块 / 活塞的渲染与状态机。
 * 纯规则（信号曲线 / 命中强度 / 推动规划）在 redstone_ext_rules.ts（零 world 依赖，契约可测）。
 *
 * 为什么走 ext 旁表：u8 方块号段 0-255 在 R15 已用满，活塞 6 朝向 × 开关态 + 活塞头 6 朝向
 * 至少需要 36 个 ID（D463 起 >255 的方块统一走 Chunk.ext 旁表 + 专用池化渲染）。
 * 渲染与画/箱盖同型：独立小网格（不进区块贪心网格/光照/wasm），共享图集与地形光照曲线
 * （matFurniture + shade/skyl/blockl 顶点属性），因此昼夜与火把亮度与地形一致。
 *
 * 模拟强度（0-15）不落在方块 ID 上：由本模块的运行时表按「世界时间 + 天气」或「命中点」重算，
 * 供 redstone.ts 的线 BFS 取种子（官方 Daylight Detector/Target 都是模拟电源）。
 */
import * as THREE from 'three';
import {
  AIR, isDaylightSensor, sensorInverted, sensorLit, sensorOf, sensorToggleInverted,
  isTargetBlock, TARGET_BLOCK, TARGET_BLOCK_ON, isPiston, isStickyPiston, pistonDir, pistonExtended, pistonId,
  isPistonHead, pistonHeadDir, pistonHeadId, PISTON_DIRS, isSmithingTable, isEndPortalFrame, BLOCKS, SOLID,
  isPane, isBars, isLantern, isAmethystBlock, isCherryLog, isCherryLeaves, isRailFamily,
  SLIME_BLOCK, HONEY_BLOCK, isStickyStructureBlock,
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE,
  END_STONE, END_PORTAL_TILE, CHORUS_PLANT, isEndPortalTile, isChorusPlant, isEndStone, END_PORTAL_FRAME,
  isEndCrystal, isPurpur,
  BEEHIVE, isBeehive, isBanner, isStainedPane, GLASS_PANE, // R54 蜂巢 / R55 旗帜·染色玻璃板
  isAttachVariant, attachFaceOf, attachVariantOn, isLever, isButton, // R57 拉杆/按钮附着变体（ext 858-887）
  isComparator, comparatorDir, REPEATER_DIRS, // R71 比较器输出强度刻度（朝向轴/族判定）
  isStairBlock, isSlabBlock, isWallBlock, isDecoShape, // R59 楼梯/台阶/墙（ext 888-899）
  isSweetBerryBush, isR67Cube, isEndStoneBrick, isNether2Cube, isGeoCube, // R78 下界群系地表整格 // R77 末地石砖（整格）/ R67 甜浆果丛（十字面）/ 黑石家族·平滑·切制石族·仙人掌（整格）/ R81 地质本体 33 块（963-995）
  isTrappedChest, isWeightedPlate, isHayBlock, // R79 快赢补丁：陷阱箱/测重板/干草块（ext 949-961 出盒渲染）
  isDyedCandle, isExtBed, extBedColorOf, bedIsHead, // R82 染色蜡烛/染色床（ext 1139-1295 出盒渲染）
  isCoralPlant, isCoralFan, isR82Cube, // R82 珊瑚株/扇（十字面/半高十字）+ R82 整格段（动画兜底）
  isMushroomPlant, isKelp, isCocoa, cocoaAgeOf, cocoaFaceOf, COCOA_DIRS, isBamboo, isBambooShoot, isGlowVine,
  isW9Plant, // 第9波：火把花/瓶子草（十字面）
  isCakeBlock, cakeBitesOf, isComposter, composterLevelOf, isScaffolding, // R85（第7波）农业/食物方块
  // 第13波 红石基础件（ext 1900-1942）
  isTrapdoor, trapdoorOpenDir, trapdoorStateOf, trapdoorBaseOf, trapdoorOpen,
  isFence, isFenceGate, fenceGateOpen, isBell, isLightningRod, isRsTorchWall, rsTorchWallFace, RS_TORCH_WALL_DIRS,
  // 第14波：铜门 / 讲台 / 垂滴叶 / 合成器
  isCopperDoor, copperDoorOpen, isLectern, lecternHasBook, isBigDripleaf, bigDripleafTiltOf, isSmallDripleaf,
  isCrafter,
  isSoulTorch, isPortalGate, SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX, SOUL_TORCH_PZ, SOUL_TORCH_NZ,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, isNetherR83Cube,
  // 第15波：梯子/告示牌/悬挂牌/上半台阶/紫水晶芽/滴水石锥
  isLadder, ladderFaceOf, isSignStand, isSignWall, signWallFaceOf, isHangingSignCeil, isHangingSignWall,
  hangingSignWallFaceOf, isTopSlab, isAmethystBud, amethystBudFaceOf, amethystBudStageOf,
  isPointedDripstone, dripstoneOrientOf, dripstoneThicknessOf,
  END_GATEWAY, isEndGateway, isChorusFlower, // 第12波：末地折跃门 / 紫颂花
  EXT_SOLID,
} from './blocks';
import { standingSignFacingOf } from './sign_facing';
import { findPortalInterior, portalScaleFor } from './portal_rules';
import { noteLightningRod } from './lightning_rod';
import { updateDripleaf, resetDripleafRuntime } from './dripleaf'; // 第14波：大型垂滴叶倾斜状态机
import { berryStageOf } from './crops'; // R67：浆果丛阶段侧表（渲染高度随阶段缩放；crops 无反向依赖，无环）
import { ckey, ckeyDecode, getBlock, setBlock } from './world';
import { extCells, extCellsArray, extCellKey } from './ext_registry'; // 第0波：ext 增量登记表（消灭周期全扫 chunks.values()）
import { scene } from './render';
import { atlasTex } from './atlas';
import { tileUV } from './tileuv';
import { matFurniture } from './mesher_materials';
import { getLightRaw } from './lighting';
import { LC_T } from './blocks';
import { dayTime, H, NETHER_WORLD, END_WORLD, FANTASY_WORLD, SEA } from './config';
import { weather } from './weather';
import { markSaveDirty } from './savedata';
import {
  daylightLevel, daylightInvertedLevel, targetLevelFromHit, pistonPlan, stickyPullTarget,
  pistonReplaceable, pistonImmovable,
} from './redstone_ext_rules';
import { comparatorOutputColor } from './redstone_rules'; // R71 刻度色（纯规则层零 world 依赖，无环）
import { stickyGroupPlan, pistonEntityEffect } from './sticky_rules';
import {
  beginAnim, animCellPosition, animCellKeys, animDone, headAnimCell,
  type PistonAnimCell, type PistonAnimJob,
} from './piston_anim';
import { player } from './player';
import { achvNetherEnter, achvEndEnter } from './achievements'; // R62 成就接线（R79）：维度切换结算处触发
import { heightAt } from './worldgen'; // R52：END 出口门体放置取世界中心地表高（worldgen 不反向依赖本模块，无环）

export const redstoneExtStats = { sensors: 0, targets: 0, pistons: 0, extends: 0, retracts: 0, blocked: 0, pulses: 0, portals: 0 };
(globalThis as { __mcRedstoneExt?: unknown }).__mcRedstoneExt = redstoneExtStats;

/** 目标方块命中脉冲时长（官方：箭/三叉戟 20 刻 = 1s）。 */
const TARGET_PULSE_SECONDS = 1.0;
/** 活塞伸缩延迟（官方 2 游戏刻 = 0.1s）。 */
const PISTON_DELAY_SECONDS = 0.1;
/** 对账节拍（0.25s）：ext 表稀疏，代价与已放置的扩展方块数同阶。 */
const SWEEP_SECONDS = 0.25;

/* ============================================================
   几何：6 面盒（顺序 = 顶 / 底 / +x / -x / +z / -z，与 BLOCKS.tiles 一致）
============================================================ */
type FaceTiles = readonly [number, number, number, number, number, number];
const FACE_SHADE = [1.0, 0.5, 0.62, 0.62, 0.8, 0.8] as const;
/** 每个面法线对应的 4 个角（局部 -0.5..0.5，y 以格底为 0）。 */
const FACE_CORNERS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[-0.5, 1, -0.5], [-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 1, -0.5]],       // 顶
  [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]],       // 底
  [[0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5]],         // +x
  [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.5], [-0.5, 1, -0.5]],     // -x
  [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]],         // +z
  [[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]],     // -z
];

interface BoxOpts {
  /** 局部 y 范围（默认整格 0..1）。 */
  y0?: number; y1?: number;
  /** 局部 x/z 范围（默认 -0.5..0.5）。 */
  x0?: number; x1?: number; z0?: number; z1?: number;
  sky?: number; blk?: number;
}

/** 生成一个带图集 UV / 面明暗 / 光照属性的盒体几何（家具材质所需顶点属性）。 */
function boxGeo(tiles: FaceTiles, o: BoxOpts = {}): THREE.BufferGeometry {
  const x0 = o.x0 ?? -0.5, x1 = o.x1 ?? 0.5, y0 = o.y0 ?? 0, y1 = o.y1 ?? 1, z0 = o.z0 ?? -0.5, z1 = o.z1 ?? 0.5;
  const sky = o.sky ?? 1, blk = o.blk ?? 0;
  const pos: number[] = [], uv: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], ind: number[] = [];
  for (let f = 0; f < 6; f++) {
    const [u0, v0, u1, v1] = tileUV(tiles[f]);
    const vi = pos.length / 3;
    for (const c of FACE_CORNERS[f]) {
      pos.push(c[0] < 0 ? x0 : x1, c[1] < 0.5 ? y0 : y1, c[2] < 0 ? z0 : z1);
      skyl.push(sky); blockl.push(blk);
      shade.push(FACE_SHADE[f]);
    }
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute('skyl', new THREE.Float32BufferAttribute(skyl, 1));
  g.setAttribute('blockl', new THREE.Float32BufferAttribute(blockl, 1));
  g.setIndex(ind);
  g.computeBoundingSphere();
  return g;
}

/** 活塞某朝向的 6 面贴图：正面（朝向 dir）用活塞面/粘液面，其余用侧/顶贴图。 */
function pistonTiles(dir: number, sticky: boolean): FaceTiles {
  const face = sticky ? 183 : 182;
  const t: [number, number, number, number, number, number] = [186, 186, 185, 185, 185, 185];
  const faceIdx = dir === 0 ? 2 : dir === 1 ? 3 : dir === 2 ? 0 : dir === 3 ? 1 : dir === 4 ? 4 : 5;
  t[faceIdx] = face;
  return t;
}

/** 十字面植物几何（R52 紫颂植物 ext 847）：两片对角交叉面片，正反面各复制一份索引
 *  （matFurniture 是 FrontSide 单面材质，复制反向索引实现双面）。uv 取方块贴图首槽，
 *  与 u8 植物的十字面渲染同语义。y1 = 植物顶高（R67 甜浆果丛按生长阶段缩放 0.3-1.0，
 *  默认 1 = 全高，紫颂植物不变）。 */
function crossGeo(tile: number, y1 = 1): THREE.BufferGeometry {
  const [u0, v0, u1, v1] = tileUV(tile);
  const pos: number[] = [], uv: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], ind: number[] = [];
  const quads: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
    [[-0.5, 0, -0.5], [0.5, 0, 0.5], [0.5, y1, 0.5], [-0.5, y1, -0.5]], // 对角面 1
    [[-0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, y1, -0.5], [-0.5, y1, 0.5]], // 对角面 2
  ];
  for (const q of quads) {
    const vi = pos.length / 3;
    for (const c of q) { pos.push(c[0], c[1], c[2]); shade.push(0.85); skyl.push(1); blockl.push(0); }
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3, vi, vi + 2, vi + 1, vi, vi + 3, vi + 2); // 双面
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute('skyl', new THREE.Float32BufferAttribute(skyl, 1));
  g.setAttribute('blockl', new THREE.Float32BufferAttribute(blockl, 1));
  g.setIndex(ind);
  g.computeBoundingSphere();
  return g;
}

/* ============================================================
   渲染池
============================================================ */
const meshes = new Map<string, THREE.Mesh>();
/** 网格对应的方块 ID（用于判断是否需要重建几何：活塞伸缩/探测器开关会换 ID）。 */
const meshTypes = new Map<string, number>();
const pool: THREE.Mesh[] = [];
const cellKey = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

/** 合并两段 boxGeo 几何（属性布局一致：position/uv/shade/skyl/blockl + 索引偏移拼接）。 */
function mergeGeos(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'uv', 'shade', 'skyl', 'blockl']) {
    const aa = a.getAttribute(name) as THREE.BufferAttribute, ba = b.getAttribute(name) as THREE.BufferAttribute;
    const arr = new Float32Array(aa.array.length + ba.array.length);
    arr.set(aa.array as Float32Array, 0); arr.set(ba.array as Float32Array, aa.array.length);
    g.setAttribute(name, new THREE.BufferAttribute(arr, aa.itemSize));
  }
  const ia = a.getIndex()!, ib = b.getIndex()!;
  const ind = new Uint16Array(ia.count + ib.count);
  for (let i = 0; i < ia.count; i++) ind[i] = ia.getX(i);
  const off = (a.getAttribute('position') as THREE.BufferAttribute).count;
  for (let i = 0; i < ib.count; i++) ind[ia.count + i] = ib.getX(i) + off;
  g.setIndex(new THREE.BufferAttribute(ind, 1));
  g.computeBoundingSphere();
  a.dispose(); b.dispose();
  return g;
}

/** 四邻实心判定（旗帜挂靠墙 / 玻璃板摊开轴向共用）：u8 实心 + 蜂巢 + 各类玻璃板。 */
function paneAnchor(t: number): boolean {
  return SOLID[t] === 1 || isBeehive(t) || isStainedPane(t) || t === GLASS_PANE;
}
/** 旗帜几何（R55）：木杆（原木 tile 4，1/16 见方全高）+ 布幔薄板（羊毛色 tile，上半段，
 *  从杆摊开半格、薄向贴靠墙面）。dir = 0/1/2/3 → 墙在 +x/-x/+z/-z（四邻无状态判定，
 *  朝向不进方块 ID——号段不足，读档即重建，见 blocktables 号段注释）。 */
const BANNER_GEOS = new Map<string, THREE.BufferGeometry>();
function bannerGeo(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  let dir = 1;
  if (x !== undefined && y !== undefined && z !== undefined) {
    if (paneAnchor(getBlock(x + 1, y, z))) dir = 0;
    else if (paneAnchor(getBlock(x - 1, y, z))) dir = 1;
    else if (paneAnchor(getBlock(x, y, z + 1))) dir = 2;
    else if (paneAnchor(getBlock(x, y, z - 1))) dir = 3;
  }
  const key = t + ':' + dir;
  let g = BANNER_GEOS.get(key);
  if (g) return g;
  const cloth = B.tiles[0] as number;
  const pole = boxGeo([4, 4, 4, 4, 4, 4], { x0: -0.03125, x1: 0.03125, z0: -0.03125, z1: 0.03125, y0: 0, y1: 1 });
  const clothOpts =
    dir === 0 ? { x0: 0, x1: 0.5, z0: -0.5, z1: -0.4375 }   // 墙在 +x → 布向 +x 摊开、z 向薄贴
      : dir === 1 ? { x0: -0.5, x1: 0, z0: -0.5, z1: -0.4375 }
        : dir === 2 ? { x0: -0.5, x1: -0.4375, z0: 0, z1: 0.5 }
          : { x0: -0.5, x1: -0.4375, z0: -0.5, z1: 0 };
  const clothGeo = boxGeo([cloth, cloth, cloth, cloth, cloth, cloth], { ...clothOpts, y0: 0.5, y1: 1 });
  g = mergeGeos(pole, clothGeo);
  BANNER_GEOS.set(key, g);
  return g;
}
/** 染色玻璃板几何（R55）：全高薄板（厚 1/16，GLASS_PANE 607 同族薄片渲染）。轴向：
 *  x 邻接实心/同类板 → x 轴摊开；其次 z 轴；都无 → 默认 x 轴（孤板）。 */
const PANE_GEOS = new Map<string, THREE.BufferGeometry>();
function stainedPaneGeo(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  let axis = 'x';
  if (x !== undefined && y !== undefined && z !== undefined) {
    if (paneAnchor(getBlock(x + 1, y, z)) || paneAnchor(getBlock(x - 1, y, z))) axis = 'x';
    else if (paneAnchor(getBlock(x, y, z + 1)) || paneAnchor(getBlock(x, y, z - 1))) axis = 'z';
  }
  const key = t + ':' + axis;
  let g = PANE_GEOS.get(key);
  if (g) return g;
  const tiles = B.tiles as unknown as FaceTiles;
  g = axis === 'x'
    ? boxGeo(tiles, { z0: -0.03125, z1: 0.03125 })
    : boxGeo(tiles, { x0: -0.03125, x1: 0.03125 });
  PANE_GEOS.set(key, g);
  return g;
}

/** R57 拉杆/按钮附着变体（ext 858-887）几何：基础 ID（地面附着）走 mesher 特判（u8 数据区），
 *  墙面/天花板变体在此出盒（ext 旁表渲染模式）。附着面编码在方块 ID 内（attachFaceOf），
 *  无需邻接判定（与旗帜/玻璃板的「读档重建无状态」不同——变体朝向随 chunkEdits 持久化）。
 *  坐标约定：w 轴 = 支撑面法线（w=0 贴附支撑面，向格内增长），u 轴 = 侧墙竖轴 / 顶底面 x 轴，
 *  v 轴 = 面内另一轴。尺寸对齐 mesher 基础件：底板 0.375×0.125×0.375、摇杆截面 1/8 长 5/16、
 *  按钮 0.25 见方（按下 1/16 薄）。视觉边界：摇杆为直立贴墙/伸出近似，非官方斜杆——
 *  boxGeo 只出轴对齐盒，斜杆需专用几何，留后续。 */
const ATTACH_VARIANT_GEOS = new Map<number, THREE.BufferGeometry>();
function attachBox(face: number, u0: number, u1: number, v0: number, v1: number, w0: number, w1: number): BoxOpts {
  if (face === 1) return { y0: 1 - w1, y1: 1 - w0, x0: u0, x1: u1, z0: v0, z1: v1 }; // 顶面悬挂（支撑在 y+1）
  if (face === 2) return { x0: 1 - w1, x1: 1 - w0, y0: u0, y1: u1, z0: v0, z1: v1 }; // 支撑在 +x
  if (face === 3) return { x0: w0, x1: w1, y0: u0, y1: u1, z0: v0, z1: v1 };         // 支撑在 -x
  if (face === 4) return { z0: 1 - w1, z1: 1 - w0, x0: u0, x1: u1, y0: v0, y1: v1 }; // 支撑在 +z
  return { z0: w0, z1: w1, x0: u0, x1: u1, y0: v0, y1: v1 };                          // 支撑在 -z
}
function attachVariantGeo(t: number): THREE.BufferGeometry | null {
  const cached = ATTACH_VARIANT_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const face = attachFaceOf(t);
  if (face < 1) return null;
  const on = attachVariantOn(t);
  const tiles = B.tiles as unknown as FaceTiles;
  let g: THREE.BufferGeometry;
  if (isLever(t)) {
    const plate = boxGeo(tiles, attachBox(face, 0.3125, 0.6875, 0.3125, 0.6875, 0, 0.125));
    // 摇杆：关 = 贴墙沿 u 轴（-u 侧，同 mesher 基础件左倾）；开 = 伸出垂直于支撑面（+u 侧）
    const stick = boxGeo(tiles, attachBox(face, on ? 0.5625 : 0.3125, on ? 0.6875 : 0.4375, 0.4375, 0.5625, 0.125, 0.4375));
    g = mergeGeos(plate, stick);
  } else {
    if (!isButton(t)) return null;
    g = boxGeo(tiles, attachBox(face, 0.375, 0.625, 0.375, 0.625, 0, on ? 0.0625 : 0.125)); // 按钮按下变薄
  }
  ATTACH_VARIANT_GEOS.set(t, g);
  return g;
}

/* R59 建筑装饰 III（ext 888-899）：楼梯/台阶/墙几何（ext 旁表出盒模式）。
 * 楼梯：三阶盒体（底 1/3 全底面 / 中 2/3 后半 / 顶全高后 1/3），朝向 = 上升方向（0=+x 1=-x
 *   2=+z 3=-z），放置时按玩家视线登记（registerStairFacing 运行时侧表，同发射器 D444 先例；
 *   读档回退默认朝向 0=+x——朝向不入档，同旗帜读档重建语义）。
 * 台阶：半格薄板（y0=0 y1=0.5，同 EXT_TOP_HEIGHTS 0.5 碰撞顶面）；上半板变体号段不足不做。
 * 墙：整底面基座（y0..0.75）+ 四角 1/4 见方凸柱到顶（轮廓凸起简化）。
 * 碰撞：12 块实心 EXT_SOLID；台阶部分顶面 0.5 走 EXT_TOP_HEIGHTS（玩家 blockTopHeight 通道）；
 *   楼梯/墙整格（阶梯形碰撞需多盒碰撞通道——blockTopHeight 单值表达不了分面高度，整格近似，
 *   同探测器 R41 先例）。
 * 面序换算：BLOCKS.tiles 是 mesher FACES 序 [+x,-x,顶,底,+z,-z]（mesher.ts FACES 定义），
 *   本文件 boxGeo 的 FACE_CORNERS 是 [顶,底,+x,-x,+z,-z]——砂岩族非均匀 tiles 需按序换算，
 *   其余三族全 faces 单 tile 换算为恒等。（既有 ext 出盒代码直传 BLOCKS.tiles——非均匀 tiles
 *   的面序口径差异此处只记录不回改。）
 * 几何缓存：楼梯按 (id, dir) 键缓存（朝向侧表变化 → 新键），台阶/墙按 id 缓存——同
 *   BANNER_GEOS/PANE_GEOS/ATTACH_VARIANT_GEOS 池化模式。 */
const DECO_SHAPE_GEOS = new Map<string, THREE.BufferGeometry>();
/** 楼梯朝向侧表（0=+x 1=-x 2=+z 3=-z = 上升方向，放置时登记；读档回退 0=+x）。 */
const STAIR_FACING = new Map<string, number>();
/** 放置楼梯时登记朝向：视线主轴 = 上升方向（官方 Stairs：高位背离放置者，半砖面朝玩家）。
 *  供 interaction.tryPlace 在 setBlock 后调用（同 registerDispenser/registerObserver 接线模式）。 */
export function registerStairFacing(x: number, y: number, z: number, dx: number, dz: number): void {
  const dir = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 0 : 1) : (dz > 0 ? 2 : 3);
  STAIR_FACING.set(x + ',' + y + ',' + z, dir);
  markDecoBatchDirty(x, y, z); // 第0波：合批后朝向变化置脏对应区块批
}
/** 读取楼梯朝向（未登记 / 未传坐标 → 默认 0=+x）。 */
function stairFacingOf(x?: number, y?: number, z?: number): number {
  if (x === undefined || y === undefined || z === undefined) return 0;
  return STAIR_FACING.get(x + ',' + y + ',' + z) ?? 0;
}
/** 上升轴局部区间 [a0,a1]（0=放置面起点 → 0.5=高侧）→ 盒体参数（横轴全宽）。 */
function stairAxis(dir: number, a0: number, a1: number): BoxOpts {
  if (dir === 0) return { x0: a0, x1: a1 };
  if (dir === 1) return { x0: -a1, x1: -a0 };
  if (dir === 2) return { z0: a0, z1: a1 };
  return { z0: -a1, z1: -a0 };
}
/** BLOCKS.tiles（mesher FACES 序 [+x,-x,顶,底,+z,-z]）→ boxGeo FaceTiles（[顶,底,+x,-x,+z,-z]）。 */
function tilesBoxOrder(B: { tiles?: number[] }): FaceTiles {
  const t = B.tiles as unknown as number[];
  return [t[2], t[3], t[0], t[1], t[4], t[5]];
}
function decoShapeGeo(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  // 第15波：梯子/告示牌/悬挂牌/上半台阶/紫水晶芽簇/滴水石锥
  if (isLadder(t) || isSignStand(t) || isSignWall(t) || isHangingSignCeil(t) || isHangingSignWall(t)
    || isTopSlab(t) || isAmethystBud(t) || isPointedDripstone(t)) return w15Geo(t, x, y, z);
  // 第13波：活板门/栅栏/栅栏门/钟/墙面火把/避雷针（合批几何；函数声明提升，缓存表在模块尾部）
  if (isTrapdoor(t)) return trapdoorGeo(t);
  if (isFence(t)) return fenceGeo(t, x, y, z);
  if (isFenceGate(t)) return fenceGateGeo(t);
  if (isBell(t)) return bellGeo(t);
  if (isRsTorchWall(t)) return wallTorchGeo(t);
  if (isLightningRod(t)) return lightningRodGeo(t);
  if (isCopperDoor(t)) return copperDoorGeo(t); // 第14波：铜门薄板（关/开）
  if (isLectern(t)) return lecternGeo(t);       // 第14波：讲台（有书加书页盒）
  if (isBigDripleaf(t)) return bigDripleafGeo(t); // 第14波：大型垂滴叶（4 倾斜档）
  if (isSoulTorch(t)) return soulTorchGeo(t); // R83：灵魂火把（站立/四向墙式）
  if (t === NETHER_BRICK_STAIRS || t === NETHER_BRICK_SLAB) return netherBrickShapeGeo(t); // R83 下界砖三形件
  if (isPortalGate(t) || isEndPortalTile(t)) return cubeGeo(t); // R83/R52：门体（合批后必须给几何）
  // R82/R85/第9波静态件合批几何（按 type 缓存共享）：
  // 珊瑚块（EXT_GRID 数据区主通道；旧存档/历史旁表的同 ID 仍走此 cube 兜底）/ 陷阱箱 / 末地折跃门 / 珊瑚株·扇 /
  // 染色蜡烛·床 / 十字面植物 / 可可果 / 蛋糕 / 堆肥桶 / 脚手架 / 测重板 / 紫颂植物·花。
  if (isR82Cube(t) || isTrappedChest(t) || isEndGateway(t)) return cubeGeo(t);
  if (isCoralPlant(t) || isCoralFan(t)) return coralGeo(t);
  if (isDyedCandle(t)) return dyedCandleGeo(t);
  if (isExtBed(t)) return extBedGeo(t);
  if (isMushroomPlant(t) || isKelp(t) || isBamboo(t) || isGlowVine(t) || isW9Plant(t) || isSmallDripleaf(t)) return w7CrossGeo(t);
  if (isCocoa(t)) return cocoaGeo(t);
  if (isCakeBlock(t)) return cakeGeo(t);
  if (isComposter(t)) return composterGeo(t);
  if (isScaffolding(t)) return scaffoldGeo(t);
  if (isWeightedPlate(t)) return weightedPlateGeo(t);
  if (isChorusPlant(t) || isChorusFlower(t)) return chorusGeo(t);
  const tiles = tilesBoxOrder(B);
  if (isStairBlock(t)) {
    const dir = stairFacingOf(x, y, z);
    const key = t + ':' + dir;
    const cached = DECO_SHAPE_GEOS.get(key);
    if (cached) return cached;
    const bottom = boxGeo(tiles, { ...stairAxis(dir, -0.5, 0.5), y0: 0, y1: 1 / 3 });   // 底阶：全底面
    const middle = boxGeo(tiles, { ...stairAxis(dir, 0, 0.5), y0: 1 / 3, y1: 2 / 3 });  // 中阶：后半
    const top = boxGeo(tiles, { ...stairAxis(dir, 1 / 6, 0.5), y0: 2 / 3, y1: 1 });     // 顶阶：后 1/3
    const g = mergeGeos(mergeGeos(bottom, middle), top);
    DECO_SHAPE_GEOS.set(key, g);
    return g;
  }
  if (isSlabBlock(t)) {
    const key = t + ':s';
    let g = DECO_SHAPE_GEOS.get(key);
    if (!g) { g = boxGeo(tiles, { y0: 0, y1: 0.5 }); DECO_SHAPE_GEOS.set(key, g); }
    return g;
  }
  if (isWallBlock(t)) {
    const key = t + ':w';
    let g = DECO_SHAPE_GEOS.get(key);
    if (!g) {
      g = boxGeo(tiles, { y0: 0, y1: 0.75 }); // 基座：整底面
      const q = 0.125; // 凸柱半宽（截面 1/4 见方，中心 ±0.25 四角）
      for (const [px, pz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) {
        g = mergeGeos(g, boxGeo(tiles, { x0: px - q, x1: px + q, z0: pz - q, z1: pz + q, y0: 0, y1: 1 }));
      }
      DECO_SHAPE_GEOS.set(key, g);
    }
    return g;
  }
  return null;
}

/** R67 甜浆果丛（ext 921）几何：十字面植物（crossGeo 同族），高度随生长阶段缩放
 *  （0 幼株 0.3 / 1 0.5 / 2 0.75 / 3 成熟 1.0；阶段侧表 crops.berryStages，读档归零边界）。
 *  按 (tile, 阶段) 缓存——同 BANNER_GEOS/PANE_GEOS 池化模式。 */
const BERRY_BUSH_GEOS = new Map<string, THREE.BufferGeometry>();
const BERRY_BUSH_HEIGHTS: readonly number[] = [0.3, 0.5, 0.75, 1.0];
function berryBushGeo(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const stage = x !== undefined && y !== undefined && z !== undefined ? Math.min(3, Math.max(0, berryStageOf(x, y, z))) : 0;
  const key = tile + ':' + stage;
  let g = BERRY_BUSH_GEOS.get(key);
  if (!g) { g = crossGeo(tile, BERRY_BUSH_HEIGHTS[stage]!); BERRY_BUSH_GEOS.set(key, g); }
  return g;
}

/* —— R82（第4波）：染色蜡烛 / 染色床 / 珊瑚株·扇几何（ext 旁表出盒模式）——
 * 蜡烛：单支小烛身盒体（0.375 见方 × 高 0.375，官方 1 支蜡烛近似；火苗粒子不做——u8 蜡烛
 *   火苗为动态精灵，ext 旁表无该通道，边界记录）。按 (id) 缓存共享。
 * 床：整格宽 × 9/16 高薄盒（u8 床 mesher 模型同型，BED_TOP_HEIGHT 口径）；床头顶 61 /
 *   床脚顶 73 由 BLOCKS tiles 表达，boxGeo 按 tiles 出盒。按 (id) 缓存共享。
 * 珊瑚株：全高十字面（crossGeo，紫颂植物同族）；珊瑚扇：半高十字面（crossGeo y1=0.5，
 *   官方扇为贴地半高近似）。按 (tile, y1) 缓存共享（同 BERRY_BUSH_GEOS 模式）。 */
const R82_CANDLE_GEOS = new Map<number, THREE.BufferGeometry>();
function dyedCandleGeo(t: number): THREE.BufferGeometry | null {
  let g = R82_CANDLE_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = B.tiles as unknown as FaceTiles;
  g = boxGeo(tiles, { x0: 0.375, x1: 0.625, y0: 0, y1: 0.375, z0: 0.375, z1: 0.625 });
  R82_CANDLE_GEOS.set(t, g);
  return g;
}
const R82_BED_GEOS = new Map<number, THREE.BufferGeometry>();
function extBedGeo(t: number): THREE.BufferGeometry | null {
  let g = R82_BED_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = tilesBoxOrder(B); // mesher FACES 序 → boxGeo FaceTiles 序
  g = boxGeo(tiles, { y0: 0, y1: 9 / 16 }); // 官方床 9/16 高整格宽薄盒（u8 mesher 同型）
  R82_BED_GEOS.set(t, g);
  return g;
}
const R82_CORAL_GEOS = new Map<string, THREE.BufferGeometry>();
function coralGeo(t: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const y1 = isCoralFan(t) ? 0.5 : 1;
  const key = tile + ':' + y1;
  let g = R82_CORAL_GEOS.get(key);
  if (!g) { g = crossGeo(tile, y1); R82_CORAL_GEOS.set(key, g); }
  return g;
}

/* —— R85（第7波）：可可果 / 蛋糕分片 / 堆肥桶等级 / 脚手架 ——
 * 全部按 (type[, level]) 缓存共享（性能守则：不每格新建 BufferGeometry）。
 * 可可果：贴着附着面（COCOA_DIRS）出小块，尺寸随 age 增大；蛋糕：14/16 宽 × 半高，分片缩宽；
 * 堆肥桶：四壁 + 底 + 内填物（高度 = level/7）；脚手架：四角立柱 + 顶面横杆。 */
const R85_COCOA_GEOS = new Map<number, THREE.BufferGeometry>();
function cocoaGeo(t: number): THREE.BufferGeometry | null {
  const cached = R85_COCOA_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const age = Math.max(0, cocoaAgeOf(t));
  const face = Math.max(0, cocoaFaceOf(t));
  const half = 0.16 + age * 0.05; // age 0/1/2 → 0.32/0.42/0.52 截面
  const depth = 0.14 + age * 0.04;
  let opts: BoxOpts;
  if (face === 0) opts = { z0: -0.5, z1: -0.5 + depth, x0: -half, x1: half, y0: 0.5 - half, y1: 0.5 + half };
  else if (face === 1) opts = { x0: -0.5, x1: -0.5 + depth, z0: -half, z1: half, y0: 0.5 - half, y1: 0.5 + half };
  else if (face === 2) opts = { z0: 0.5 - depth, z1: 0.5, x0: -half, x1: half, y0: 0.5 - half, y1: 0.5 + half };
  else opts = { x0: 0.5 - depth, x1: 0.5, z0: -half, z1: half, y0: 0.5 - half, y1: 0.5 + half };
  const tile = B.tiles[0] as number;
  const g = boxGeo([tile, tile, tile, tile, tile, tile], opts);
  R85_COCOA_GEOS.set(t, g);
  return g;
}
const R85_CAKE_GEOS = new Map<number, THREE.BufferGeometry>();
function cakeGeo(t: number): THREE.BufferGeometry | null {
  const cached = R85_CAKE_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const bites = Math.max(0, cakeBitesOf(t));
  const half = 7 / 16 - bites * (1 / 16); // 每吃一片从一侧缩 1px（视觉近似）
  const tiles = tilesBoxOrder(B); // mesher FACES 序 → boxGeo FaceTiles 序（顶/底 502、侧 503）
  const g = boxGeo(tiles, { x0: -half, x1: half, z0: -7 / 16, z1: 7 / 16, y0: 0, y1: 0.5 });
  R85_CAKE_GEOS.set(t, g);
  return g;
}
const R85_COMPOSTER_GEOS = new Map<number, THREE.BufferGeometry>();
function composterGeo(t: number): THREE.BufferGeometry | null {
  const cached = R85_COMPOSTER_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const level = Math.max(0, composterLevelOf(t));
  const side = tilesBoxOrder(B); // 顶/底 507（堆肥面）、四壁 506（木桶侧）
  const wall = 1 / 16;
  // 底 + 四壁（木桶）；顶部开口，内部填堆肥（tile 2 泥土棕近似，高度随等级）
  let g = boxGeo(side, { y0: 0, y1: wall });
  g = mergeGeos(g, boxGeo(side, { x0: -0.5, x1: -0.5 + wall, y0: 0, y1: 1, z0: -0.5, z1: 0.5 }));
  g = mergeGeos(g, boxGeo(side, { x0: 0.5 - wall, x1: 0.5, y0: 0, y1: 1, z0: -0.5, z1: 0.5 }));
  g = mergeGeos(g, boxGeo(side, { x0: -0.5 + wall, x1: 0.5 - wall, y0: 0, y1: 1, z0: -0.5, z1: -0.5 + wall }));
  g = mergeGeos(g, boxGeo(side, { x0: -0.5 + wall, x1: 0.5 - wall, y0: 0, y1: 1, z0: 0.5 - wall, z1: 0.5 }));
  if (level > 0) {
    const fillY = wall + (level / 7) * (1 - wall * 2);
    g = mergeGeos(g, boxGeo([2, 2, 2, 2, 2, 2], { x0: -0.5 + wall, x1: 0.5 - wall, y0: wall, y1: fillY, z0: -0.5 + wall, z1: 0.5 - wall }));
  }
  R85_COMPOSTER_GEOS.set(t, g);
  return g;
}
const R85_SCAFFOLD_GEOS = new Map<number, THREE.BufferGeometry>();
function scaffoldGeo(t: number): THREE.BufferGeometry | null {
  const cached = R85_SCAFFOLD_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = tilesBoxOrder(B); // 顶/底 501（横杆面）、侧 500（竹架侧）
  const side = tiles;
  const topTile = tiles[0] ?? 501; // FaceTiles[0] = 顶面
  const top = [topTile, topTile, topTile, topTile, topTile, topTile] as FaceTiles;
  const q = 1 / 16, inner = 0.5 - q;
  let g = boxGeo(side, { x0: -0.5, x1: -0.5 + q, y0: 0, y1: 1, z0: -0.5, z1: -0.5 + q });
  g = mergeGeos(g, boxGeo(side, { x0: 0.5 - q, x1: 0.5, y0: 0, y1: 1, z0: -0.5, z1: -0.5 + q }));
  g = mergeGeos(g, boxGeo(side, { x0: -0.5, x1: -0.5 + q, y0: 0, y1: 1, z0: 0.5 - q, z1: 0.5 }));
  g = mergeGeos(g, boxGeo(side, { x0: 0.5 - q, x1: 0.5, y0: 0, y1: 1, z0: 0.5 - q, z1: 0.5 }));
  // 顶面横杆（两轴各两根，官方脚手架可行走顶面近似）
  for (const off of [-inner, inner]) {
    g = mergeGeos(g, boxGeo(top, { x0: -0.5, x1: 0.5, y0: 1 - q * 2, y1: 1, z0: off - q / 2, z1: off + q / 2 }));
  }
  R85_SCAFFOLD_GEOS.set(t, g);
  return g;
}

/* —— 第13波 红石基础件几何（ext 1900-1942）——
 * 全部按 (type[, 邻接掩码]) 缓存共享（性能守则不每格新建 BufferGeometry）。
 * 活板门：关态 3/16 薄板（下半/上半）/ 开态 3/16 竖板贴面；栅栏：中心柱 1.5 高 + 四向双横杆
 *（邻接掩码由 fenceAnchor 计算）；栅栏门：关态 1.5 高薄板 / 开态竖板；钟：顶梁 + 钟体 + 下沿；
 * 避雷针：底座 + 细杆；墙面红石火把：贴支撑面的 2/16 粗小棍。 */
const W13_TRAPDOOR_GEOS = new Map<number, THREE.BufferGeometry>();
function trapdoorGeo(t: number): THREE.BufferGeometry | null {
  let g = W13_TRAPDOOR_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const st = trapdoorStateOf(t);
  let opts: BoxOpts;
  if (st === 0) opts = { y0: 0, y1: 3 / 16 };
  else if (st === 1) opts = { y0: 1 - 3 / 16, y1: 1 };
  else {
    const dir = st - 2;
    opts = dir === 0 ? { x0: 0.5 - 3 / 16, x1: 0.5 }
      : dir === 1 ? { x0: -0.5, x1: -0.5 + 3 / 16 }
        : dir === 2 ? { z0: 0.5 - 3 / 16, z1: 0.5 }
          : { z0: -0.5, z1: -0.5 + 3 / 16 };
  }
  const tiles = [tile, tile, tile, tile, tile, tile] as FaceTiles;
  g = boxGeo(tiles, opts);
  W13_TRAPDOOR_GEOS.set(t, g);
  return g;
}

const W13_FENCE_GEOS = new Map<string, THREE.BufferGeometry>();
/** 栅栏连接判定：同类栅栏/栅栏门/实心方块（u8 SOLID + ext EXT_SOLID）。 */
function fenceAnchor(t: number): boolean {
  if (isFence(t) || isFenceGate(t)) return true;
  return t > 255 ? EXT_SOLID.has(t) : SOLID[t] === 1;
}
function fenceGeo(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  let mask = 0;
  if (x !== undefined && y !== undefined && z !== undefined) {
    if (fenceAnchor(getBlock(x + 1, y, z))) mask |= 1;
    if (fenceAnchor(getBlock(x - 1, y, z))) mask |= 2;
    if (fenceAnchor(getBlock(x, y, z + 1))) mask |= 4;
    if (fenceAnchor(getBlock(x, y, z - 1))) mask |= 8;
  }
  const key = t + ':' + mask;
  const cached = W13_FENCE_GEOS.get(key);
  if (cached) return cached;
  const tile = B.tiles[0] as number;
  const box = (o: BoxOpts): THREE.BufferGeometry => boxGeo([tile, tile, tile, tile, tile, tile] as FaceTiles, o);
  const q = 1 / 8, r = 1 / 16;
  let g = box( { x0: -q, x1: q, y0: 0, y1: 1.5, z0: -q, z1: q } ); // 中心柱
  const rails = (o: BoxOpts) => {
    g = mergeGeos(g, box({ ...o, y0: 0.375, y1: 0.5 }));
    g = mergeGeos(g, box({ ...o, y0: 0.75, y1: 0.875 }));
  };
  if (mask & 1) rails({ x0: q, x1: 0.5, z0: -r, z1: r });
  if (mask & 2) rails({ x0: -0.5, x1: -q, z0: -r, z1: r });
  if (mask & 4) rails({ z0: q, z1: 0.5, x0: -r, x1: r });
  if (mask & 8) rails({ z0: -0.5, z1: -q, x0: -r, x1: r });
  W13_FENCE_GEOS.set(key, g);
  return g;
}

const W13_GATE_GEOS = new Map<number, THREE.BufferGeometry>();
function fenceGateGeo(t: number): THREE.BufferGeometry | null {
  let g = W13_GATE_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const tiles = [tile, tile, tile, tile, tile, tile] as FaceTiles;
  g = fenceGateOpen(t)
    ? boxGeo(tiles, { x0: -0.5, x1: -0.4375, y0: 0, y1: 1.5, z0: -0.5, z1: 0.5 }) // 开：竖板贴 -x 侧
    : boxGeo(tiles, { x0: -0.5, x1: 0.5, y0: 0, y1: 1.5, z0: -0.0625, z1: 0.0625 }); // 关：薄板
  W13_GATE_GEOS.set(t, g);
  return g;
}

const W13_BELL_GEOS = new Map<number, THREE.BufferGeometry>();
function bellGeo(t: number): THREE.BufferGeometry | null {
  let g = W13_BELL_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const box = (o: BoxOpts): THREE.BufferGeometry => boxGeo([tile, tile, tile, tile, tile, tile] as FaceTiles, o);
  g = box({ x0: -0.375, x1: 0.375, y0: 0.9375, y1: 1, z0: -0.0625, z1: 0.0625 }); // 顶梁
  g = mergeGeos(g, box({ x0: -0.25, x1: 0.25, y0: 0.375, y1: 0.9375, z0: -0.25, z1: 0.25 })); // 钟体
  g = mergeGeos(g, box({ x0: -0.3125, x1: 0.3125, y0: 0.3125, y1: 0.375, z0: -0.3125, z1: 0.3125 })); // 下沿
  W13_BELL_GEOS.set(t, g);
  return g;
}

const W13_ROD_GEOS = new Map<number, THREE.BufferGeometry>();
function lightningRodGeo(t: number): THREE.BufferGeometry | null {
  let g = W13_ROD_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const boxes = [tile, tile, tile, tile, tile, tile] as FaceTiles;
  g = boxGeo(boxes, { x0: -0.1875, x1: 0.1875, y0: 0, y1: 0.0625, z0: -0.1875, z1: 0.1875 });
  g = mergeGeos(g, boxGeo(boxes, { x0: -0.03125, x1: 0.03125, y0: 0.0625, y1: 1, z0: -0.03125, z1: 0.03125 }));
  W13_ROD_GEOS.set(t, g);
  return g;
}

const W13_WALL_TORCH_GEOS = new Map<number, THREE.BufferGeometry>();
function wallTorchGeo(t: number): THREE.BufferGeometry | null {
  let g = W13_WALL_TORCH_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const face = rsTorchWallFace(t);
  const r = 1 / 16, w = 2 / 16;
  const opts: BoxOpts = face === 2 ? { x0: 0.5 - w, x1: 0.5, z0: -r, z1: r, y0: 3 / 16, y1: 10 / 16 }
    : face === 3 ? { x0: -0.5, x1: -0.5 + w, z0: -r, z1: r, y0: 3 / 16, y1: 10 / 16 }
      : face === 4 ? { z0: 0.5 - w, z1: 0.5, x0: -r, x1: r, y0: 3 / 16, y1: 10 / 16 }
        : { z0: -0.5, z1: -0.5 + w, x0: -r, x1: r, y0: 3 / 16, y1: 10 / 16 };
  g = boxGeo([tile, tile, tile, tile, tile, tile] as FaceTiles, opts);
  W13_WALL_TORCH_GEOS.set(t, g);
  return g;
}

/* —— 第14波几何：铜门 / 讲台 / 大型垂滴叶（ext 旁表出盒 + deco 合批）——
 * 全部按 (id) 缓存共享；状态在 ID 内，setBlock → ext 登记 → deco 批次重建。
 * 铜门沿用 u8 门薄板语义（关 = 北缘 / 开 = 西缘，0.1875 厚；开态 EXT_SOLID 不收 → 可穿过）。
 * 讲台：底座柱 + 台面 + 有书时的书页盒（书页 tile 698 由 atlas 第14波段绘制）。
 * 大型垂滴叶：茎 + 叶面；4 倾斜档用叶面尺寸/高度近似（0 平展 → 3 收拢下垂）。 */
const W14_DOOR_GEOS = new Map<number, THREE.BufferGeometry>();
function copperDoorGeo(t: number): THREE.BufferGeometry | null {
  let g = W14_DOOR_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = tilesBoxOrder(B);
  g = copperDoorOpen(t) ? boxGeo(tiles, { x0: -0.5, x1: -0.5 + 0.1875 }) : boxGeo(tiles, { z0: -0.5, z1: -0.5 + 0.1875 });
  W14_DOOR_GEOS.set(t, g);
  return g;
}
const W14_LECTERN_GEOS = new Map<number, THREE.BufferGeometry>();
function lecternGeo(t: number): THREE.BufferGeometry | null {
  const cached = W14_LECTERN_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = tilesBoxOrder(B);
  let g = boxGeo(tiles, { x0: -0.25, x1: 0.25, z0: -0.25, z1: 0.25, y0: 0, y1: 0.5 }); // 底座柱
  g = mergeGeos(g, boxGeo(tiles, { x0: -0.4, x1: 0.4, z0: -0.4, z1: 0.4, y0: 0.5, y1: 0.625 })); // 台面
  if (lecternHasBook(t)) {
    const book = [tiles[0], tiles[1], 698, 698, tiles[4], tiles[5]] as FaceTiles; // 书页 698（atlas 第14波）
    g = mergeGeos(g, boxGeo(book, { x0: -0.3, x1: 0.3, z0: -0.2, z1: 0.2, y0: 0.625, y1: 0.75 }));
    g = mergeGeos(g, boxGeo(book, { x0: -0.3, x1: 0.3, z0: -0.2, z1: 0.2, y0: 0.75, y1: 0.8125 })); // 立起的书页
  }
  W14_LECTERN_GEOS.set(t, g);
  return g;
}
const W14_DRIPLEAF_GEOS = new Map<number, THREE.BufferGeometry>();
function bigDripleafGeo(t: number): THREE.BufferGeometry | null {
  const cached = W14_DRIPLEAF_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = tilesBoxOrder(B);
  const tilt = bigDripleafTiltOf(t);
  const leaf = [[1, 0.875, 0.95], [0.82, 0.78, 0.86], [0.62, 0.68, 0.76], [0.42, 0.56, 0.64]][Math.max(0, Math.min(3, tilt))]!;
  let g = boxGeo(tiles, { x0: -0.08, x1: 0.08, z0: -0.08, z1: 0.08, y0: 0, y1: leaf[2] }); // 茎
  g = mergeGeos(g, boxGeo(tiles, { x0: -leaf[0], x1: leaf[0], z0: -leaf[0], z1: leaf[0], y0: leaf[1], y1: leaf[2] })); // 叶面
  W14_DRIPLEAF_GEOS.set(t, g);
  return g;
}

/* —— 第15波几何：梯子 / 告示牌 / 悬挂牌 / 上半台阶 / 紫水晶芽簇 / 滴水石锥 ——
 * 全部按 (type[, 站立朝向]) 缓存共享（DECO_SHAPE 同款池化；禁止每格新建）。 */
const W15_GEOS = new Map<string, THREE.BufferGeometry>();
function w15Geo(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tiles = tilesBoxOrder(B);
  if (isLadder(t)) {
    const face = ladderFaceOf(t);
    const key = 'lad:' + face;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    let g = boxGeo(tiles, attachBox(face, 0.05, 0.95, 0.05, 0.95, 0, 0.0625)); // 背板
    for (const u of [0.22, 0.48, 0.74]) g = mergeGeos(g, boxGeo(tiles, attachBox(face, u, u + 0.06, 0.05, 0.95, 0.0625, 0.125))); // 横档
    W15_GEOS.set(key, g);
    return g;
  }
  if (isSignStand(t)) {
    const f = x !== undefined && y !== undefined && z !== undefined ? standingSignFacingOf(x, y, z) : 0;
    const key = 'sign:' + f;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    const post = boxGeo(tiles, { x0: -0.06, x1: 0.06, z0: -0.06, z1: 0.06, y0: 0, y1: 0.5 });
    const board = (f === 0 || f === 2)
      ? boxGeo(tiles, { x0: -0.42, x1: 0.42, z0: -0.06, z1: 0.06, y0: 0.45, y1: 1 })
      : boxGeo(tiles, { x0: -0.06, x1: 0.06, z0: -0.42, z1: 0.42, y0: 0.45, y1: 1 });
    const g = mergeGeos(post, board);
    W15_GEOS.set(key, g);
    return g;
  }
  if (isSignWall(t)) {
    const face = signWallFaceOf(t);
    const key = 'wsign:' + face;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    const g = boxGeo(tiles, attachBox(face, 0.12, 0.88, 0.08, 0.88, 0, 0.08));
    W15_GEOS.set(key, g);
    return g;
  }
  if (isHangingSignCeil(t)) {
    const key = 'hang:c';
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    let g = boxGeo(tiles, { x0: -0.45, x1: 0.45, z0: -0.12, z1: 0.12, y0: 0.3, y1: 0.66 }); // 板
    for (const cx of [-0.34, 0.34]) g = mergeGeos(g, boxGeo(tiles, { x0: cx - 0.025, x1: cx + 0.025, z0: -0.025, z1: 0.025, y0: 0.66, y1: 1 })); // 吊链
    W15_GEOS.set(key, g);
    return g;
  }
  if (isHangingSignWall(t)) {
    const face = hangingSignWallFaceOf(t);
    const key = 'hang:' + face;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    let g = boxGeo(tiles, attachBox(face, 0.12, 0.68, 0.28, 0.72, 0, 0.1)); // 板
    for (const u of [0.2, 0.6]) g = mergeGeos(g, boxGeo(tiles, attachBox(face, u, u + 0.05, 0.56, 0.6, 0.1, 0.32))); // 托架
    W15_GEOS.set(key, g);
    return g;
  }
  if (isTopSlab(t)) {
    const key = 'tslab:' + t;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    const g = boxGeo(tiles, { y0: 0.5, y1: 1 });
    W15_GEOS.set(key, g);
    return g;
  }
  if (isAmethystBud(t)) {
    const key = 'ame:' + t;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    const face = amethystBudFaceOf(t), stage = amethystBudStageOf(t);
    const size = [0.22, 0.32, 0.42, 0.58][Math.max(0, Math.min(3, stage))]!;
    const h = size / 2;
    let o: BoxOpts;
    if (face === 0) o = { x0: 0, x1: size, y0: 0.5 - h, y1: 0.5 + h, z0: 0.5 - h, z1: 0.5 + h };
    else if (face === 1) o = { x0: 1 - size, x1: 1, y0: 0.5 - h, y1: 0.5 + h, z0: 0.5 - h, z1: 0.5 + h };
    else if (face === 2) o = { x0: 0.5 - h, x1: 0.5 + h, y0: 0, y1: size, z0: 0.5 - h, z1: 0.5 + h };
    else if (face === 3) o = { x0: 0.5 - h, x1: 0.5 + h, y0: 1 - size, y1: 1, z0: 0.5 - h, z1: 0.5 + h };
    else if (face === 4) o = { x0: 0.5 - h, x1: 0.5 + h, y0: 0.5 - h, y1: 0.5 + h, z0: 0, z1: size };
    else o = { x0: 0.5 - h, x1: 0.5 + h, y0: 0.5 - h, y1: 0.5 + h, z0: 1 - size, z1: 1 };
    const g = boxGeo(tiles, o);
    W15_GEOS.set(key, g);
    return g;
  }
  if (isPointedDripstone(t)) {
    const key = 'drip:' + t;
    const cached = W15_GEOS.get(key);
    if (cached) return cached;
    const orient = dripstoneOrientOf(t), th = dripstoneThicknessOf(t);
    const box = (y0: number, y1: number, w: number): THREE.BufferGeometry => orient === 0
      ? boxGeo(tiles, { x0: 0.5 - w, x1: 0.5 + w, z0: 0.5 - w, z1: 0.5 + w, y0, y1 })
      : boxGeo(tiles, { x0: 0.5 - w, x1: 0.5 + w, z0: 0.5 - w, z1: 0.5 + w, y0: 1 - y1, y1: 1 - y0 });
    let g: THREE.BufferGeometry;
    if (th === 0) g = mergeGeos(box(0, 0.18, 0.06), box(0.18, 0.46, 0.11));
    else if (th === 1) g = mergeGeos(box(0, 0.3, 0.11), box(0.3, 0.76, 0.18));
    else if (th === 2) g = box(0, 1, 0.24);
    else g = box(0, 1, 0.34);
    W15_GEOS.set(key, g);
    return g;
  }
  return null;
}

/** 第13波静态/半静态 ext 件：走 deco 按区块合批（单区块每格 Mesh 上限守则）。 */
function isBatchShape(t: number): boolean {
  return isDecoShape(t) || isTrapdoor(t) || isFence(t) || isFenceGate(t) || isBell(t) || isRsTorchWall(t) || isLightningRod(t)
    || isCopperDoor(t) || isLectern(t) || isBigDripleaf(t) // 第14波：铜门/讲台/大型垂滴叶
    || isSoulTorch(t) || t === NETHER_BRICK_STAIRS || t === NETHER_BRICK_SLAB // R83：灵魂火把/下界砖三形件
    || isPortalGate(t) || isEndPortalTile(t) // R83：多格门体按区块合批（单区块门体 Mesh 上限守则）
    || isLadder(t) || isSignStand(t) || isSignWall(t) || isHangingSignCeil(t) || isHangingSignWall(t)
    || isTopSlab(t) || isAmethystBud(t) || isPointedDripstone(t) // 第15波：交互件/上半台阶/芽簇/石锥
    // R82/R85/第9波静态件：珊瑚块（世界生成走 ext 旁表）/珊瑚株·扇/染色蜡烛·床/十字面植物/
    // 可可果/蛋糕/堆肥桶/脚手架/测重板/陷阱箱——全部按区块合批，避免单区块逐格 Mesh 超 64。
    || isR82Cube(t) || isTrappedChest(t) || isCoralPlant(t) || isCoralFan(t)
    || isDyedCandle(t) || isExtBed(t)
    || isMushroomPlant(t) || isKelp(t) || isBamboo(t) || isGlowVine(t) || isW9Plant(t) || isSmallDripleaf(t)
    || isCocoa(t) || isCakeBlock(t) || isComposter(t) || isScaffolding(t)
    || isWeightedPlate(t) || isChorusPlant(t) || isChorusFlower(t) || isEndGateway(t);
  // 性能守则第3条：新世界网格按区块合批或 InstancedMesh——以上静态件不再走每格 Mesh。
}

/* R85 十字面植物（蘑菇/海带/竹/竹笋/洞穴藤蔓）：按 (tile, 高度) 缓存共享——
 * 性能守则要求几何不得每格新建（crossGeo 同 tile/高度恒同几何）。 */
const W7_CROSS_GEOS = new Map<string, THREE.BufferGeometry>();
function w7CrossGeo(t: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const height = isBambooShoot(t) ? 0.45 : isMushroomPlant(t) ? 0.65 : 1;
  const key = tile + ':' + height;
  let g = W7_CROSS_GEOS.get(key);
  if (!g) { g = crossGeo(tile, height); W7_CROSS_GEOS.set(key, g); }
  return g;
}

/* —— 第0波：整格/单盒族几何按 (type) 缓存共享 ——
 * 此前 SLIME/HONEY、下界岩/传送门框架、R67 整格、下界群系地表、干草块、陷阱箱等分支
 * 每格 blockGeoFor 都新建 BufferGeometry（几百格 = 几百份几何，"每格新建"是重构点 2 的
 * 首要内存爆点）。boxGeo 是纯 (tiles, opts) 函数——同 (type) 恒同几何，缓存一份共享；
 * 几何不 dispose（与 BANNER_GEOS/DECO_SHAPE_GEOS 同约定）。 */
const CUBE_GEOS = new Map<number, THREE.BufferGeometry>();
function cubeGeo(t: number): THREE.BufferGeometry | null {
  let g = CUBE_GEOS.get(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  g = boxGeo(tilesBoxOrder(B));
  CUBE_GEOS.set(t, g);
  return g;
}

/* —— R83 下界深化几何（按 type 缓存共享；灵魂火把/下界砖楼梯·台阶）—— */
const R83_SOUL_TORCH_GEOS = new Map<number, THREE.BufferGeometry>();
function soulTorchGeo(t: number): THREE.BufferGeometry | null {
  const cached = R83_SOUL_TORCH_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const tiles = [tile, tile, tile, tile, tile, tile] as FaceTiles;
  let g: THREE.BufferGeometry;
  if (t === SOUL_TORCH) { // 站立式
    g = boxGeo(tiles, { x0: -0.0625, x1: 0.0625, z0: -0.0625, z1: 0.0625, y0: 0, y1: 0.625 });
  } else if (t === SOUL_TORCH_PX) { // +x 墙面
    g = boxGeo(tiles, { x0: 0.75, x1: 0.875, z0: -0.0625, z1: 0.0625, y0: 0.375, y1: 0.875 });
  } else if (t === SOUL_TORCH_NX) { // -x 墙面
    g = boxGeo(tiles, { x0: -0.875, x1: -0.75, z0: -0.0625, z1: 0.0625, y0: 0.375, y1: 0.875 });
  } else if (t === SOUL_TORCH_PZ) { // +z 墙面
    g = boxGeo(tiles, { x0: -0.0625, x1: 0.0625, z0: 0.75, z1: 0.875, y0: 0.375, y1: 0.875 });
  } else { // -z 墙面
    g = boxGeo(tiles, { x0: -0.0625, x1: 0.0625, z0: -0.875, z1: -0.75, y0: 0.375, y1: 0.875 });
  }
  R83_SOUL_TORCH_GEOS.set(t, g);
  return g;
}
const R83_BRICK_GEOS = new Map<number, THREE.BufferGeometry>();
function netherBrickShapeGeo(t: number): THREE.BufferGeometry | null {
  const cached = R83_BRICK_GEOS.get(t);
  if (cached) return cached;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  const tiles = [tile, tile, tile, tile, tile, tile] as FaceTiles;
  const g = t === NETHER_BRICK_SLAB
    ? boxGeo(tiles, { y0: 0, y1: 0.5 })
    : mergeGeos(
      boxGeo(tiles, { y0: 0, y1: 0.5 }),
      boxGeo(tiles, { z0: -0.5, z1: 0, y0: 0.5, y1: 1 }), // 上半阶后半（无朝向状态的固定造型）
    );
  R83_BRICK_GEOS.set(t, g);
  return g;
}

/* —— 动态/单盒件几何缓存 ——
 * 性能守则：几何按 (type,状态) 缓存共享，blockGeoFor 每次调用不得 new BufferGeometry。
 * 这些类型不进合批（状态机/动画需要独立网格），但几何仍按 type 复用；共享几何不 dispose
 *（与 BANNER_GEOS/DECO_SHAPE_GEOS 同约定，网格摘除只归还 Mesh 实例）。 */
const STATIC_GEOS = new Map<string, THREE.BufferGeometry>();
function cachedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = STATIC_GEOS.get(key);
  if (!g) { g = make(); STATIC_GEOS.set(key, g); }
  return g;
}
function sensorGeo(): THREE.BufferGeometry {
  return cachedGeo('sensor', () => boxGeo([178, 179, 179, 179, 179, 179], { y0: 0, y1: 0.375 }));
}
function targetGeo(): THREE.BufferGeometry {
  return cachedGeo('target', () => boxGeo([181, 181, 180, 180, 180, 180]));
}
function pistonGeo(t: number): THREE.BufferGeometry {
  return cachedGeo('piston:' + t, () => boxGeo(pistonTiles(pistonDir(t), isStickyPiston(t))));
}
function pistonHeadGeo(t: number): THREE.BufferGeometry {
  return cachedGeo('phead:' + t, () => {
    const d = pistonHeadDir(t);
    const near = d === 0 ? { x0: -0.5, x1: -0.25 } : d === 1 ? { x0: 0.25, x1: 0.5 }
      : d === 2 ? { y0: 0, y1: 0.25 } : d === 3 ? { y0: 0.75, y1: 1 }
        : d === 4 ? { z0: -0.5, z1: -0.25 } : { z0: 0.25, z1: 0.5 };
    return boxGeo([184, 184, 184, 184, 184, 184], near);
  });
}
function weightedPlateGeo(t: number): THREE.BufferGeometry {
  const tile = BLOCKS[t]?.tiles?.[0] ?? 538;
  return cachedGeo('wplate:' + tile, () => boxGeo([tile, tile, tile, tile, tile, tile], { y0: 0, y1: 0.0625 }));
}
/** R52/第12波 紫颂植物/花：crossGeo 按 tile 缓存（此前每次 blockGeoFor 新建几何）。 */
function chorusGeo(t: number): THREE.BufferGeometry | null {
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  const tile = B.tiles[0] as number;
  return cachedGeo('chorus:' + tile, () => crossGeo(tile));
}

/** R55 旗帜/玻璃板：挂靠轴向按四邻无状态判定所需的世界坐标（未传时用默认朝向）。 */
export function blockGeoFor(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  if (isSoulTorch(t)) return soulTorchGeo(t);
  if (t === NETHER_BRICK_STAIRS || t === NETHER_BRICK_SLAB) return netherBrickShapeGeo(t);
  if (isNetherR83Cube(t)) return cubeGeo(t);
  if (isDaylightSensor(t)) return sensorGeo();
  if (isTargetBlock(t)) return targetGeo();
  if (isPiston(t)) return pistonGeo(t);
  // 第0波：NETHERRACK/END_STONE/PURPUR 整格成员回归数据区网格主通道后，此分支只为
  // 活塞动画（geoForAnim 对 grid 块的临时出盒）兜底；缓存几何共享。
  if (isSmithingTable(t) || isEndPortalFrame(t)) return cubeGeo(t);
  // R40 粘液块 / 蜂蜜块：第0波起整格成员落数据区（EXT_GRID），此分支为活塞动画兜底。
  // 官方 honey 碰撞箱 14×15 px、slime 半透明——本项目按整格不透明近似（边界见 alignment）。
  if (t === SLIME_BLOCK || t === HONEY_BLOCK) return cubeGeo(t);
  // R48/R52/R53：下界岩/传送门框架/门体、末地石/传送门门体、末影水晶/紫珀/蜂巢——
  // 下界岩/末地石/紫珀第0波起落数据区（动画兜底）；其余仍为旁表渲染（缓存共享）。
  if (t === NETHERRACK || t === OBSIDIAN_PORTAL_FRAME || t === PORTAL_GATE
    || isEndStone(t) || isEndPortalTile(t) || isEndCrystal(t) || isPurpur(t) || isBeehive(t)
    || isEndGateway(t)) { // 第12波：末地折跃门（同门体 cubeGeo；非实心、站入传送）
    return cubeGeo(t);
  }
  // R52 紫颂植物（ext 847）+ 第12波 紫颂花（ext 1800）：十字面植物几何（同族 tile 换装）。
  if (isChorusPlant(t) || isChorusFlower(t)) return chorusGeo(t);
  // R55 旗帜（ext 852/856/857）：杆 + 布两段盒体；挂靠方向按四邻实心墙无状态判定
  //（朝向不进方块 ID——号段不足，读档重建无状态，见 blocktables 号段注释）。
  if (isBanner(t)) return bannerGeo(t, x, y, z);
  // R57 拉杆/按钮附着变体（ext 858-887）：底板 + 摇杆/按钮薄盒按编码面组装（面方向在方块 ID
  // 内，无需邻接判定）。非实心薄片（不进 EXT_SOLID，同基础件「地面小件不碰撞」语义）。
  if (isAttachVariant(t)) return attachVariantGeo(t);
  // R59 楼梯/台阶/墙（ext 888-899）：三阶楼梯（朝向侧表）/ 半格台阶 / 基座+四凸柱墙——
  // 多盒 mergeGeos 组合（ext 旁表出盒模式）。
  if (isBatchShape(t)) return decoShapeGeo(t, x, y, z); // 第13波：含活板门/栅栏/门/钟/墙火把/避雷针
  // R67 甜浆果丛（ext 921）：十字面植物（紫颂植物 crossGeo 同族），高度随生长阶段缩放
  //（阶段侧表 crops.berryStageOf，读档归零——同蜂巢蜜_level 边界）。
  if (isSweetBerryBush(t)) return berryBushGeo(t, x, y, z);
  // R67 整格实心 ext（黑石家族 922-928 / 仙人掌 929）+ R77 末地石砖（945）+ R78 下界群系地表
  //（946-948）+ 干草块（962）+ R81 地质本体 33 块（963-995）：第0波起全部为 EXT_GRID 成员落数据区
  //——此分支只剩活塞动画兜底（缓存几何共享；陷阱箱 950-957 仍为旁表状态件，走 cubeGeo 缓存）。
  // R82：混凝土/粉末/木材族/珊瑚块/海绵/雕刻南瓜/南瓜灯同为 EXT_GRID 整格段（isR82Cube），
  //   珊瑚礁世界生成经 ext 旁表落格（extworldgen setExt——珊瑚块旁表成员同样走本兜底渲染）。
  if (isR67Cube(t) || isEndStoneBrick(t) || isNether2Cube(t) || isHayBlock(t) || isTrappedChest(t) || isGeoCube(t) || isR82Cube(t)) {
    return cubeGeo(t);
  }
  // R82 染色蜡烛（ext 1139-1154）：单支小烛身（u8 CANDLE mesher 特判只走 u8 数据区路径，
  //   ext 旁表出盒渲染在此——同 R79 陷阱箱边界）；染色床（ext 1168-1295）：9/16 薄盒；
  //   珊瑚株（全高十字）/ 珊瑚扇（半高十字）。
  if (isDyedCandle(t)) return dyedCandleGeo(t);
  if (isExtBed(t)) return extBedGeo(t);
  if (isCoralPlant(t) || isCoralFan(t)) return coralGeo(t);
  // R85（第7波）：蘑菇/海带/竹/洞穴藤蔓十字面；可可果贴面小块；蛋糕半格分片；堆肥桶四壁+填充；
  // 脚手架四柱+顶杆。全部按 type 缓存（蛋糕/堆肥/可可尺寸随状态在 type 内，仍一 type 一几何）。
  if (isMushroomPlant(t) || isKelp(t) || isBamboo(t) || isGlowVine(t) || isW9Plant(t) || isSmallDripleaf(t)) return w7CrossGeo(t);
  if (isCocoa(t)) return cocoaGeo(t);
  if (isCakeBlock(t)) return cakeGeo(t);
  if (isComposter(t)) return composterGeo(t);
  if (isScaffolding(t)) return scaffoldGeo(t);
  // R55 染色玻璃板（ext 850/853-855）：全高薄板（GLASS_PANE 607 同族薄片渲染），
  // 轴向按 x/z 邻接无状态判定（连接实心/同类板 → 沿该轴摊开，否则默认 x 轴）。
  if (isWeightedPlate(t)) return weightedPlateGeo(t);
  if (isStainedPane(t)) return stainedPaneGeo(t, x, y, z);
  if (isPistonHead(t)) return pistonHeadGeo(t);
  return null;
}

/** 动画临时网格的几何：ext 专用几何优先，普通方块按 BLOCKS tiles 出盒体。
 *  兜底盒体按 type 缓存共享（动画网格数量有限且轮流复用；不得每次 new BufferGeometry）。 */
const ANIM_FALLBACK_GEOS = new Map<number, THREE.BufferGeometry>();
function geoForAnim(t: number): THREE.BufferGeometry | null {
  const g = blockGeoFor(t);
  if (g) return g;
  const B = BLOCKS[t];
  if (!B?.tiles) return null;
  let fb = ANIM_FALLBACK_GEOS.get(t);
  if (!fb) { fb = boxGeo(tilesBoxOrder(B)); ANIM_FALLBACK_GEOS.set(t, fb); }
  return fb;
}

/* —— 逐网格光照实例 ——
 * 几何缓存（STATIC_GEOS/DECO_SHAPE_GEOS/CUBE_GEOS…）按 type 共享，绝不能被逐格写
 * skyl/blockl：同 type 多格各用各的光照，写共享几何会让「最后写入者」覆盖全部格，且每拍
 * 反复上传同一缓冲。这里把 position/uv/shade/index 继续与缓存基几何共享同一 BufferAttribute
 *（零顶点复制），skyl/blockl 逐 Mesh 独立；网格池化复用时按顶点数复用光照数组，状态切换
 * 只重绑基属性引用，不新建/不 dispose 任何共享几何。 */
interface MeshLitGeo { geo: THREE.BufferGeometry; sky: Float32Array; blk: Float32Array }
interface MeshLitUserData { litGeo?: MeshLitGeo }
/** 逐网格光照几何按顶点数池化：网格切换基几何（cube/cross 顶点数不同）时回收旧lit、复用同尺寸，
 *  避免每次切换 new BufferGeometry/数组造成 GL 缓冲泄漏与每拍分配。 */
const LIT_POOL = new Map<number, MeshLitGeo[]>();
function takeLit(count: number): MeshLitGeo {
  const p = LIT_POOL.get(count);
  const hit = p?.pop();
  if (hit) return hit;
  const sky = new Float32Array(count), blk = new Float32Array(count);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('skyl', new THREE.BufferAttribute(sky, 1));
  geo.setAttribute('blockl', new THREE.BufferAttribute(blk, 1));
  return { geo, sky, blk };
}
function giveLit(lit: MeshLitGeo): void {
  const n = lit.sky.length;
  let p = LIT_POOL.get(n);
  if (!p) { p = []; LIT_POOL.set(n, p); }
  p.push(lit);
}
/** 给网格绑定基几何的静态属性 + 写入该格光照，返回网格专属的渲染几何。 */
function bindMeshGeometry(m: THREE.Mesh, base: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  const pos = base.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  let lit = (m.userData as MeshLitUserData).litGeo;
  if (!lit || lit.sky.length !== count) {
    if (lit) giveLit(lit);
    lit = takeLit(count);
    (m.userData as MeshLitUserData).litGeo = lit;
  }
  const geo = lit.geo;
  geo.setAttribute('position', pos);
  geo.setAttribute('uv', base.getAttribute('uv') as THREE.BufferAttribute);
  geo.setAttribute('shade', base.getAttribute('shade') as THREE.BufferAttribute);
  geo.setIndex(base.getIndex());
  if (base.boundingSphere) geo.boundingSphere = base.boundingSphere;
  else geo.computeBoundingSphere();
  const raw = getLightRaw(x, y, z);
  lit.sky.fill(LC_T[raw >> 4]);
  lit.blk.fill(LC_T[raw & 15]);
  (geo.getAttribute('skyl') as THREE.BufferAttribute).needsUpdate = true;
  (geo.getAttribute('blockl') as THREE.BufferAttribute).needsUpdate = true;
  return geo;
}

function acquire(key: string, geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh {
  const m = pool.pop() ?? new THREE.Mesh(geo, matFurniture);
  m.geometry = bindMeshGeometry(m, geo, x, y, z); // 共享基几何只读；光照属性逐网格
  m.position.set(x + 0.5, y, z + 0.5);
  m.renderOrder = 2;
  m.frustumCulled = true; // 第0波：真实包围球视锥剔除（此前 false = 全量提交，ext 网格越多提交越多）
  scene.add(m);
  meshes.set(key, m);
  return m;
}

/* ============================================================
   第0波：静态三形（楼梯/台阶/墙）按区块合批
   —— 重构点 2「静态 ext 方块按区块合并几何，每格 Mesh 仅保留有状态机的动态元件」。
   楼梯/台阶/墙是 ext 旁表里数量最大的静态族（玩家建筑成片放置），此前每格一个 Mesh
   + 每拍逐顶点 applyLight。合批后每区块一个 Mesh（frustumCulled=true），光照在建批时
   烘焙；对账时逐格比对光照值，变化才置脏重建（重建有每拍预算）。
   楼梯朝向登记（registerStairFacing）/ 动画摘除（releaseMeshesAt）置脏对应区块批。
============================================================ */
interface DecoBatch {
  mesh: THREE.Mesh | null;
  /** 批内格（cellKey → [x, y, z, t, bakedLight]） */
  cells: Map<string, { x: number; y: number; z: number; t: number; light: number }>;
  dirty: boolean;
}
const DECO_BATCHES = new Map<number, DecoBatch>(); // 数值区块键 → 批
/** 单拍批重建上限（超出滚动到下一拍；模式对齐 crops.ts CROP_TICK_BUDGET）。 */
const DECO_REBUILD_BUDGET = 8;
/** 单拍批巡检上限：脏批重建 + clean 批光照比对 + 成员一致性都只处理游标起的这么多批，
 *  不再每拍全量遍历 DECO_BATCHES/批内格。 */
const DECO_SCAN_BUDGET = 32;
let decoBudgetCursor = 0;
/** 批键数组缓存：只在批增删时重建（此前每拍 [...DECO_BATCHES.keys()] 全量分配）。 */
let decoKeys: number[] = [];
let decoKeysDirty = true;
/** 批几何临时合流暂存（属性布局与 boxGeo 一致：position/uv/shade/skyl/blockl + 索引）。 */
function buildDecoBatch(batch: DecoBatch, cx: number, cz: number): THREE.BufferGeometry | null {
  if (batch.cells.size === 0) return null;
  const pos: number[] = [], uv: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], ind: number[] = [];
  const wx0 = cx * 16, wz0 = cz * 16;
  for (const { x, y, z, t } of batch.cells.values()) {
    const geo = decoShapeGeo(t, x, y, z);
    if (!geo) continue;
    const srcPos = geo.getAttribute('position') as THREE.BufferAttribute;
    const srcUv = geo.getAttribute('uv') as THREE.BufferAttribute;
    const srcShade = geo.getAttribute('shade') as THREE.BufferAttribute;
    const raw = getLightRaw(x, y, z);
    const sky = LC_T[raw >> 4], blk = LC_T[raw & 15];
    const base = pos.length / 3;
    for (let i = 0; i < srcPos.count; i++) {
      pos.push(srcPos.getX(i) + x + 0.5 - wx0, srcPos.getY(i) + y, srcPos.getZ(i) + z + 0.5 - wz0);
      uv.push(srcUv.getX(i), srcUv.getY(i));
      shade.push(srcShade.getX(i));
      skyl.push(sky); blockl.push(blk);
    }
    const idx = geo.getIndex()!;
    for (let i = 0; i < idx.count; i++) ind.push(base + idx.getX(i));
  }
  if (!ind.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute('skyl', new THREE.Float32BufferAttribute(skyl, 1));
  g.setAttribute('blockl', new THREE.Float32BufferAttribute(blockl, 1));
  g.setIndex(ind);
  g.computeBoundingSphere();
  return g;
}
/** 登记/变更一格批成员：只有新格或 (type) 变化才置脏；光照变化由 decoLightCheck 在
 *  巡检预算内检测。旧实现每次调用无条件 b.dirty=true，导致 syncSweep 每 0.25s 扫到
 *  静态件就整批重建（每拍 new BufferGeometry + dispose），静态批退化为持续 churn。 */
function decoBatchTouch(cx: number, cz: number): DecoBatch {
  const k = ckey(cx, cz);
  let b = DECO_BATCHES.get(k);
  if (!b) {
    b = { mesh: null, cells: new Map(), dirty: true };
    DECO_BATCHES.set(k, b);
    decoKeysDirty = true;
  }
  return b;
}
function decoBatchSet(x: number, y: number, z: number, t: number): void {
  const b = decoBatchTouch(x >> 4, z >> 4);
  const k = extCellKey(x, y, z);
  const prev = b.cells.get(k);
  if (prev) {
    // 同格同 type：几何不变。只有 type 或烘焙光照真的变了才置脏——syncSweep 每 0.25s
    // 会对窗口内静态件调用本函数，无条件置脏会让静态批持续整批重建。
    const light = getLightRaw(x, y, z);
    if (prev.t !== t || prev.light !== light) {
      prev.t = t;
      prev.light = light;
      b.dirty = true;
    }
    return;
  }
  b.cells.set(k, { x, y, z, t, light: getLightRaw(x, y, z) });
  b.dirty = true;
}
function decoBatchRemove(x: number, y: number, z: number): void {
  const b = DECO_BATCHES.get(ckey(x >> 4, z >> 4));
  if (b && b.cells.delete(extCellKey(x, y, z))) b.dirty = true;
}
/** 外部置脏入口（楼梯朝向登记 / 活塞动画摘除；调用方坐标为世界格坐标）。 */
export function markDecoBatchDirty(x: number, y: number, z: number): void {
  const b = DECO_BATCHES.get(ckey(x >> 4, z >> 4));
  if (b) b.dirty = true;
}
/** 对账：游标起按 DECO_SCAN_BUDGET 巡检（成员一致性 → 光照比对 → 脏批重建）。
 *  重建另有 DECO_REBUILD_BUDGET；预算耗尽时脏批保持 dirty，下一拍继续。 */
function decoBatchSweep(): void {
  const n = DECO_BATCHES.size;
  if (!n) { decoBudgetCursor = 0; return; }
  if (decoKeysDirty) { decoKeys = [...DECO_BATCHES.keys()]; decoKeysDirty = false; }
  const keys = decoKeys;
  const scan = Math.min(keys.length, DECO_SCAN_BUDGET);
  let rebuild = DECO_REBUILD_BUDGET;
  for (let i = 0; i < scan; i++) {
    const k = keys[(decoBudgetCursor + i) % keys.length]!;
    const b = DECO_BATCHES.get(k);
    if (!b) continue;
    // 成员一致性（本批有界）：登记表已无该格 / 已换成非批形状 → 摘除并置脏
    let removed = false;
    for (const key of b.cells.keys()) {
      const cur = extCells.get(key);
      if (cur === undefined || !isBatchShape(cur)) { b.cells.delete(key); removed = true; }
    }
    if (removed) b.dirty = true;
    if (b.cells.size === 0) {
      if (b.mesh) { scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh = null; }
      DECO_BATCHES.delete(k);
      decoKeysDirty = true;
      if (rebuild > 0) rebuild--;
      continue;
    }
    if (!b.dirty && !decoLightCheck(b)) continue;
    if (rebuild <= 0) continue; // 重建预算耗尽：保持 dirty，下一拍继续
    const cx = ckeyDecode(k)[0], cz = ckeyDecode(k)[1];
    const geo = buildDecoBatch(b, cx, cz);
    if (b.mesh && !geo) { scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh = null; }
    else if (geo) {
      if (b.mesh) { b.mesh.geometry.dispose(); b.mesh.geometry = geo; }
      else {
        b.mesh = new THREE.Mesh(geo, matFurniture);
        b.mesh.position.set(cx * 16, 0, cz * 16);
        b.mesh.renderOrder = 2;
        b.mesh.frustumCulled = true;
        scene.add(b.mesh);
      }
    }
    for (const c of b.cells.values()) c.light = getLightRaw(c.x, c.y, c.z);
    b.dirty = false;
    rebuild--;
  }
  decoBudgetCursor = (decoBudgetCursor + scan) % keys.length;
}
/** 逐格光照比对（与烘焙值不一致 → 置脏；不重建，只标记——下一拍按预算重建）。 */
function decoLightCheck(b: DecoBatch): boolean {
  let changed = false;
  for (const c of b.cells.values()) {
    if (getLightRaw(c.x, c.y, c.z) !== c.light) { changed = true; break; }
  }
  if (changed) b.dirty = true;
  return changed;
}
/** 测试隔离/卸载：清掉全部批（区块卸载时按区块键调用）。 */
export function decoBatchDisposeChunk(cx: number, cz: number): void {
  const k = ckey(cx, cz);
  const b = DECO_BATCHES.get(k);
  if (b) {
    if (b.mesh) { scene.remove(b.mesh); b.mesh.geometry.dispose(); }
    DECO_BATCHES.delete(k);
    decoKeysDirty = true;
  }
}
/** 诊断：批数量与批内格总数。 */
export function decoBatchState(): { batches: number; cells: number } {
  let cells = 0;
  for (const b of DECO_BATCHES.values()) cells += b.cells.size;
  return { batches: DECO_BATCHES.size, cells };
}

/** 按当前光照刷新一个网格的 skyl/blockl（0.8^(15-l) 曲线，与地形一致）。
 *  只能传 bindMeshGeometry 生成的逐网格几何（或批几何）——共享缓存几何绝不写光照。 */
function applyLight(geo: THREE.BufferGeometry, x: number, y: number, z: number): void {
  const raw = getLightRaw(x, y, z);
  const sky = LC_T[raw >> 4], blk = LC_T[raw & 15];
  const sa = geo.getAttribute('skyl') as THREE.BufferAttribute;
  const ba = geo.getAttribute('blockl') as THREE.BufferAttribute;
  let dirty = false;
  for (let i = 0; i < sa.count; i++) {
    if (sa.getX(i) !== sky) { sa.setX(i, sky); dirty = true; }
    if (ba.getX(i) !== blk) { ba.setX(i, blk); dirty = true; }
  }
  if (dirty) { sa.needsUpdate = true; ba.needsUpdate = true; }
}

function releaseAll(): void {
  // 几何全部按 type 缓存共享（STATIC_GEOS/DECO_SHAPE_GEOS 等），只回收 Mesh 实例，不 dispose。
  for (const [, m] of meshes) { scene.remove(m); pool.push(m); }
  meshes.clear();
  meshTypes.clear();
}

/* ============================================================
   状态表
============================================================ */
/** 阳光探测器当前模拟强度（0-15），键 = 世界坐标。 */
const sensorLevels = new Map<string, number>();
/** 阳光探测器专用登记集合（syncSweep 发现/更新；updateSensors 只遍历此表，
 *  不再每 0.25s 全扫 extCellsArray——登记上限 32768）。 */
const sensorCells = new Map<string, number>();
/** 探测器增量发现预算（登记表按游标轮转；典型规模 <2048 时每拍全覆盖）与更新预算。 */
const SENSOR_SCAN_BUDGET = 2048;
const SENSOR_UPDATE_BUDGET = 512;
let sensorScanCursor = 0;
let sensorCursor = 0;
let sensorList: string[] = [];
let sensorListDirty = true;
function sensorKeyList(): string[] {
  if (sensorListDirty) { sensorList = [...sensorCells.keys()]; sensorListDirty = false; }
  return sensorList;
}
/** 目标方块命中强度与到期时刻。 */
const targetPulses = new Map<string, { level: number; due: number }>();
/** 活塞待执行动作（延迟 0.1s，官方 2 游戏刻）。 */
const pistonQueue = new Map<string, { powered: boolean; due: number }>();
/** R41 活塞移动动画（渲染层）：数据已瞬时写入，动画期间由临时网格按线性插值接管视觉。 */
interface AnimTrack { job: PistonAnimJob; keys: string[]; items: Array<{ i: number; mesh: THREE.Mesh }> }
const animJobs: AnimTrack[] = [];
/** 时钟（秒）。 */
let clock = 0;
let sweepT = 0;

/* ============================================================
   对外：模拟强度 / 命中 / 供能
============================================================ */
/** 供 redstone.ts 的线 BFS 取种子：该格作为电源时的模拟强度（0 = 非模拟电源）。
 *  R79：测重板信号走 redstone.ts 的 __mcWeightedPlateLevels 侧表（官方 /w/Weighted_Pressure_Plate：
 *  轻质 = 实体数、重质 = ceil(实体数/10)——踩踏计数在 redstone.ts，本模块只桥接查询）。 */
export function analogLevelAt(x: number, y: number, z: number, t: number): number {
  const k = cellKey(x, y, z);
  if (isDaylightSensor(t)) return sensorLevels.get(k) ?? 0;
  if (t === TARGET_BLOCK_ON) return targetPulses.get(k)?.level ?? 15;
  if (isWeightedPlate(t)) {
    const w = (globalThis as Record<string, unknown>).__mcWeightedPlateLevels as ((x: number, y: number, z: number) => number) | undefined;
    return w ? w(x, y, z) : 15; // 钩子未注册（契约桩）→ ON 态按满强度 15 兜底（rsSourcePower 语义）
  }
  return 0;
}

/** 弹射物命中目标方块（lx/ly/lz = 命中点相对方块中心的偏移，各轴 -0.5..0.5）。
 *  官方：箭/三叉戟持续 20 刻（1s），强度按命中点距中心的距离 1-15。
 *  命中点落在方块表面 → 法线轴偏移恒为 ±0.5，先按最大轴归一化掉，再取面内距离。 */
export function hitTargetBlock(x: number, y: number, z: number, lx: number, ly: number, lz: number): boolean {
  const t = getBlock(x, y, z);
  if (!isTargetBlock(t)) return false;
  const ax = Math.abs(lx), ay = Math.abs(ly), az = Math.abs(lz);
  let fx = lx, fy = ly, fz = lz;
  if (ax >= ay && ax >= az) fx = 0; else if (ay >= az) fy = 0; else fz = 0;
  const level = targetLevelFromHit(fx, fy, fz);
  const k = cellKey(x, y, z);
  targetPulses.set(k, { level, due: clock + TARGET_PULSE_SECONDS });
  if (t !== TARGET_BLOCK_ON) setBlock(x, y, z, TARGET_BLOCK_ON);
  redstoneExtStats.pulses++;
  return true;
}

/** redstone.ts 在每次网络重算后调用：活塞按供能态排队伸缩（延迟 0.1s）。 */
export function notifyPistonPower(x: number, y: number, z: number, powered: boolean): void {
  const t = getBlock(x, y, z);
  if (!isPiston(t)) return;
  if (pistonExtended(t) === powered) return;
  pistonQueue.set(cellKey(x, y, z), { powered, due: clock + PISTON_DELAY_SECONDS });
}

/** 右键阳光探测器：普通 ⇄ 反相（官方「use 键切换」）。 */
export function toggleDaylightSensor(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isDaylightSensor(t)) return false;
  setBlock(x, y, z, sensorToggleInverted(t));
  refreshSensor(x, y, z); // 立刻按新模式重算（官方：切换时即时更新一次信号）
  return true;
}

/* ============================================================
   R48 下界传送门：打火石点火 + 站入切换维度
============================================================ */
/** 打火石右键下界传送门框架：按官方 2×3..21×21 内口洪水填充整面门体。
 *  R83：从单格门体升级为多格门体（portal_rules.findPortalInterior 纯函数；黑曜石与
 *  OBSIDIAN_PORTAL_FRAME 都视为框架）。返回是否点火成功（框架/内口不成立 → false）。 */
export function ignitePortal(x: number, y: number, z: number): boolean {
  const found = findPortalInterior(getBlock, x, y, z);
  if (!found) return false;
  for (const [wx, wy, wz] of found.cells) {
    if (wy < 1 || wy >= H) return false;
    setBlock(wx, wy, wz, PORTAL_GATE);
  }
  redstoneExtStats.portals++;
  markSaveDirty();
  return true;
}

/** 末地传送门激活：末影之眼右键 END_PORTAL_FRAME（input.ts mousedown 接线）。
 *  简化边界（同 nether ignitePortal 的单格门体口径）：无 12 框架布局校验、无「逐框架填充」状态——
 *  右键任一框架即视为整座门填充完毕，在框架簇质心格生成单格 END_PORTAL_TILE（质心被占则取
 *  右键框架上方一格）；扫描半径 3 取同层框架算质心（官方门体 3×3 内口的近似）。
 *  返回是否激活成功（供 input 层提示；门体格被占 → false）。 */
export function activateEndPortal(x: number, y: number, z: number): boolean {
  if (getBlock(x, y, z) !== END_PORTAL_FRAME) return false;
  let cx = 0, cz = 0, n = 0;
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    if (getBlock(x + dx, y, z + dz) === END_PORTAL_FRAME) { cx += x + dx; cz += z + dz; n++; }
  }
  if (n > 0) { cx = Math.round(cx / n); cz = Math.round(cz / n); } else { cx = x; cz = z; }
  const py = getBlock(cx, y, cz) === AIR ? y : y + 1; // 质心被框架/方块占（单框架情形）→ 门体落框架上方
  if (py >= H || getBlock(cx, py, cz) !== AIR) return false;
  setBlock(cx, py, cz, END_PORTAL_TILE);
  redstoneExtStats.portals++;
  markSaveDirty();
  return true;
}

/** 站入门体触发维度切换的时长（秒）。 */
const PORTAL_STAND_SECONDS = 1.5;
let portalStandT = 0;
/** 维度切换：fantasy ⇄ nether ⇄ end（location.href 整页跳转；种子走各自维度槽，
 *  其余 URL 参数保留——seed/struct 等显式参数随行）。
 *  R62 成就接线（R79 落地）：跨维度传送结算处触发「下界来客/末地行者」（unlock 内部幂等，
 *  仅首次进入弹出）；fantasy 回程不触发（官方成就只对首次进入下界/末地）。 */
function switchDimension(target: string): void {
  if (target === 'nether') achvNetherEnter();
  else if (target === 'end') achvEndEnter();
  const u = new URL(location.href);
  u.searchParams.set('world', target);
  // R83：8:1 坐标映射（进入下界 floor(/8)，返回主世界 ×8）。坐标经 URL 随整页跳转携带，
  // 到达世界由 main.ensureArrivalPortal 在出生/存档载入后落到门体旁并搭安全平台。
  const from = END_WORLD ? 'end' : NETHER_WORLD ? 'nether' : FANTASY_WORLD ? 'fantasy' : 'natural';
  const scale = portalScaleFor(from, target);
  if (scale) {
    u.searchParams.set('px', String(scale(player.pos.x)));
    u.searchParams.set('pz', String(scale(player.pos.z)));
    u.searchParams.set('portal', '1');
  } else {
    u.searchParams.delete('px'); u.searchParams.delete('pz'); u.searchParams.delete('portal');
  }
  location.href = u.toString();
}

/** R83：跨维度到达后的安全落点 + 回程门体（2×3 内口 / 4×5 框架的黑曜石门）。
 *  main.ts 在存档载入/出生定位之后调用一次（params.portal === '1' 时）。返回是否搭建。 */
export function ensureArrivalPortal(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  if (!q.get('portal')) return false;
  // 映射坐标经 URL 携带；存档载入会写回上次玩家位置，故优先用 px/pz。
  const qx = Number.parseInt(q.get('px') || '', 10), qz = Number.parseInt(q.get('pz') || '', 10);
  const px = Number.isFinite(qx) ? qx : Math.floor(player.pos.x);
  const pz = Number.isFinite(qz) ? qz : Math.floor(player.pos.z);
  const gy = NETHER_WORLD ? Math.max(SEA + 1, heightAt(px, pz) + 2) : Math.max(3, heightAt(px, pz) + 1);
  // 清出 7×5×5 空间（含框架/门体/玩家落点）
  for (let dx = -2; dx <= 4; dx++) for (let dz = -2; dz <= 2; dz++) {
    for (let dy = 0; dy <= 4; dy++) setBlock(px + dx, gy + dy, pz + dz, AIR);
    setBlock(px + dx, gy - 1, pz + dz, OBSIDIAN_PORTAL_FRAME); // 3 格厚安全平台
  }
  // 框架：内口 2 宽 × 3 高（x 轴展开）
  for (let dy = -1; dy <= 3; dy++) {
    setBlock(px - 1, gy + dy, pz, OBSIDIAN_PORTAL_FRAME);
    setBlock(px + 2, gy + dy, pz, OBSIDIAN_PORTAL_FRAME);
  }
  for (let dx = 0; dx <= 1; dx++) {
    setBlock(px + dx, gy - 1, pz, OBSIDIAN_PORTAL_FRAME);
    setBlock(px + dx, gy + 3, pz, OBSIDIAN_PORTAL_FRAME);
    for (let dy = 0; dy <= 2; dy++) setBlock(px + dx, gy + dy, pz, PORTAL_GATE);
  }
  player.pos.set(px + 3.5, gy + 0.02, pz + 0.5); // 门旁落点（避免站入门体立即回传）
  player.vel.set(0, 0, 0);
  redstoneExtStats.portals++;
  markSaveDirty();
  // 到达参数一次性：清掉 URL 的 portal/px/pz，避免刷新页面再次清场传送。
  try {
    const u = new URL(location.href);
    u.searchParams.delete('portal'); u.searchParams.delete('px'); u.searchParams.delete('pz');
    if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', u.toString());
  } catch { /* file:// 等环境 replaceState 不可用：保留参数不影响本会话 */ }
  return true;
}
/** 玩家站入门体格累计计时；离开即清零（官方 Portal 站入延迟的简化近似）。
 *  R48 下界门体（PORTAL_GATE）：fantasy/natural → nether；nether/END 会话 → fantasy
 *  （R52 末地出口复用 ext 844，竖在世界中心）。
 *  R52 末地门体（END_PORTAL_TILE）：fantasy/natural → end；END 会话内 → fantasy（终末之池出口，
 *  第12波补全——龙死后 3×3 池门即官方 Exit Portal 的返回语义）。
 *  第12波 末地折跃门（END_GATEWAY）：END 会话内同维度传送——主岛门 → 外岛落点；
 *  外岛回程门 → 主岛中心旁 (8,8)。 */
let gatewayCooldown = 0;
function teleportPlayerNear(x: number, z: number): void {
  let tx = x, tz = z, th = heightAt(tx, tz);
  if (th <= 2) {
    for (const [ox, oz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [0, 0]] as const) {
      const h = heightAt(x + ox, z + oz);
      if (h > 2) { tx = x + ox; tz = z + oz; th = h; break; }
    }
  }
  if (th <= 2) return; // 落点无地面：原地不动（防坠虚空）
  player.pos.set(tx + 0.5, th + 1.02, tz + 0.5);
  player.vel.set(0, 0, 0);
}
function updatePortalStanding(dt: number): void {
  gatewayCooldown = Math.max(0, gatewayCooldown - dt);
  const bx = Math.floor(player.pos.x), by = Math.floor(player.pos.y + 0.4), bz = Math.floor(player.pos.z);
  const cell = getBlock(bx, by, bz);
  const inGate = cell === PORTAL_GATE;
  const inEndTile = !NETHER_WORLD && isEndPortalTile(cell); // 下界不响应末地门体（沿用 R52 口径）
  const inEndGateway = END_WORLD && isEndGateway(cell);
  if (!inGate && !inEndTile && !inEndGateway) { portalStandT = 0; return; }
  if (inEndGateway && gatewayCooldown > 0) { portalStandT = 0; return; } // 传送后冷却（避免落点旁立即回传）
  portalStandT += dt;
  if (portalStandT >= PORTAL_STAND_SECONDS) {
    portalStandT = 0;
    if (inEndGateway) {
      // 第12波：折跃门同维度传送（A 主岛边缘 → 外岛；B 外岛 → 主岛中心旁）
      // 主岛站点由 entities.ensureEndGateway 在建门时缓存（globalThis）；目的地计算在 worldgen。
      // 两者都经钩子取，避免把 end_rules/worldgen 的新依赖塞进全部契约桩。
      const site = ((globalThis as Record<string, unknown>).__mcEndGatewaySite as { x: number; z: number } | undefined)
        ?? { x: 0, z: 96 };
      const destFn = (globalThis as Record<string, unknown>).__mcEndGatewayDestination as
        ((x: number, z: number) => { x: number; z: number }) | undefined;
      const dest = destFn ? destFn(site.x, site.z) : { x: site.x * 5.4, z: site.z * 5.4 };
      const atDest = Math.hypot(bx - dest.x, bz - dest.z) < 12;
      if (atDest) teleportPlayerNear(8, 8);
      else teleportPlayerNear(dest.x + 2, dest.z);
      gatewayCooldown = 3;
      return;
    }
    switchDimension(inGate ? ((NETHER_WORLD || END_WORLD) ? 'fantasy' : 'nether') : (END_WORLD ? 'fantasy' : 'end'));
  }
}

/* ============================================================
   R52 末地出口：END 世界中心竖一 PORTAL_GATE（复用 ext 844），站入回 fantasy
============================================================ */
/** u8 数据区无法承载 ext 方块（worldgen 落格限制），出口门体由本模块在 END 会话内放置一次：
 *  世界中心 (0, heightAt(0,0)+1, 0)。惰性触发（clock > 0.5s 等出生区块就绪），成功/已占即置位。 */
let endExitDone = false;
function ensureEndExitGate(): void {
  const h = heightAt(0, 0);
  if (h <= 0 || h + 1 >= H) { endExitDone = true; return; } // 理论不可达（中心恒在岛内）——防呆
  if (getBlock(0, h + 1, 0) !== AIR) { endExitDone = true; return; } // 已放置/被玩家占用：不再重试
  setBlock(0, h + 1, 0, PORTAL_GATE);
  endExitDone = true;
}

/* ============================================================
   状态机：探测器 / 目标脉冲 / 活塞
============================================================ */
function updateSensors(): void {
  const rain = weather === 'rain' || weather === 'thunder' || weather === 'snow';
  // 增量发现：按预算轮转登记表，把探测器收入专用集合（首次放置当拍即可见；
  // 大登记表下分拍覆盖，不再每拍全表扫描）。
  const registry = extCellsArray();
  const rn = registry.length;
  if (rn) {
    const scan = Math.min(rn, SENSOR_SCAN_BUDGET);
    for (let i = 0; i < scan; i++) {
      const [k, t] = registry[(sensorScanCursor + i) % rn]!;
      if (isDaylightSensor(t)) {
        if (!sensorCells.has(k)) { sensorCells.set(k, t); sensorListDirty = true; }
        else if (sensorCells.get(k) !== t) sensorCells.set(k, t);
      } else if (sensorCells.delete(k)) {
        sensorLevels.delete(k);
        sensorListDirty = true;
      }
    }
    sensorScanCursor = (sensorScanCursor + scan) % rn;
  }
  // 探测器专用集合：每拍最多处理 SENSOR_UPDATE_BUDGET 个（条目多时轮转）。
  const keys = sensorKeyList();
  const n = keys.length;
  const scanU = Math.min(n, SENSOR_UPDATE_BUDGET);
  for (let i = 0; i < scanU; i++) {
    const k = keys[(sensorCursor + i) % n]!;
    const cur = extCells.get(k);
    if (cur === undefined || !isDaylightSensor(cur)) {
      // 已被破坏/替换：摘除专用登记（区块卸载后由发现扫描重新登记）
      sensorCells.delete(k);
      sensorLevels.delete(k);
      sensorListDirty = true;
      continue;
    }
    const t = cur;
    if (t !== sensorCells.get(k)) sensorCells.set(k, t);
    const [wx, y, wz] = k.split(',').map(Number);
    // R47：天空光传播与 refreshSensor 同式（屋顶下自动变暗）——0.25s 节拍路径此前漏乘
    // 天空光比例（只有右键立即路径生效），R75+R76 契约按官方语义两路径行为级锁定。
    const skyR = (getLightRaw(wx, y, wz) >> 4) / 15;
    const level = Math.round((sensorInverted(t) ? daylightInvertedLevel(dayTime, rain) : daylightLevel(dayTime, rain)) * skyR);
    sensorLevels.set(k, level);
    const want = sensorOf(t, level > 0);
    if (want !== t) setBlock(wx, y, wz, want); // setBlock → notifyRedstone → 网络重算
  }
  sensorCursor = n ? (sensorCursor + scanU) % n : 0;
  redstoneExtStats.sensors = sensorLevels.size;
}

/** 单个探测器立刻重算（右键切反相后不等 0.25s 节拍）。 */
function refreshSensor(x: number, y: number, z: number): void {
  const t = getBlock(x, y, z);
  if (!isDaylightSensor(t)) return;
  const rain = weather === 'rain' || weather === 'thunder' || weather === 'snow';
  // R47：天空光传播——level 按探测器所在格天空光比例缩放（refreshSensor 立即重算路径）
  // R75+R76 契约确认：r75_r76.ts 经 analogLevelAt 行为级锁定缩放（官方曲线 × skyR，round 取整；
  // 0.25s 节拍路径 updateRedstoneExt 内同式，见 tickSweep）。
  const skyR = (getLightRaw(x, y, z) >> 4) / 15;
  const level = Math.round((sensorInverted(t) ? daylightInvertedLevel(dayTime, rain) : daylightLevel(dayTime, rain)) * skyR);
  sensorLevels.set(cellKey(x, y, z), level);
  const want = sensorOf(t, level > 0);
  if (want !== t) setBlock(x, y, z, want);
}

function updateTargets(): void {
  for (const [k, p] of targetPulses) {
    if (clock < p.due) continue;
    targetPulses.delete(k);
    const [x, y, z] = k.split(',').map(Number);
    if (getBlock(x, y, z) === TARGET_BLOCK_ON) setBlock(x, y, z, TARGET_BLOCK);
  }
  redstoneExtStats.targets = targetPulses.size;
}

/** 摘除一组格子键上的正式网格（动画接管期间不显示旧位置/旧状态）。
 *  第0波：批内静态三形格改为置脏对应区块批（动画完结帧由 sweep 重建；批内光照不变，
 *  重建开销 ≈ 单区块三形数， bounded by DECO_REBUILD_BUDGET）。 */
function releaseMeshesAt(keys: Iterable<string>): void {
  for (const k of keys) {
    const m = meshes.get(k);
    if (!m) continue;
    scene.remove(m);
    pool.push(m); // 共享缓存几何不 dispose
    meshes.delete(k);
    meshTypes.delete(k);
  }
  for (const k of keys) {
    const [x, y, z] = k.split(',').map(Number);
    markDecoBatchDirty(x, y, z);
  }
}

/** 立即完结一个动画（网格归还池，格子交还正式对账）。 */
function finishAnim(idx: number): void {
  const track = animJobs[idx];
  for (const it of track.items) { scene.remove(it.mesh); pool.push(it.mesh); } // 几何为缓存共享，不 dispose
  animJobs.splice(idx, 1);
}

/** R41：登记活塞移动动画并摘除动画格的正式网格。
 *  与既有动画格子重叠时立即完结旧动画（其格子交还正式对账，避免双重接管）。 */
function startPistonAnim(cells: PistonAnimCell[]): void {
  const job = beginAnim(cells, clock);
  if (!job) return;
  const keys = animCellKeys(job);
  for (let i = animJobs.length - 1; i >= 0; i--) {
    if (animJobs[i].keys.some(k => keys.includes(k))) finishAnim(i);
  }
  releaseMeshesAt(keys);
  const items: AnimTrack['items'] = [];
  for (let i = 0; i < job.cells.length; i++) {
    const geo = geoForAnim(job.cells[i].t);
    if (!geo) continue;
    const [fx, fy, fz] = animCellPosition(job, clock, i);
    const m = pool.pop() ?? new THREE.Mesh(geo, matFurniture);
    // 动画网格同样不得写共享缓存几何的光照：逐网格实例化 skyl/blockl（起格光照）。
    m.geometry = bindMeshGeometry(m, geo, job.cells[i].from[0], job.cells[i].from[1], job.cells[i].from[2]);
    m.position.set(fx + 0.5, fy, fz + 0.5);
    m.renderOrder = 2;
    m.frustumCulled = false;
    scene.add(m);
    items.push({ i, mesh: m });
  }
  animJobs.push({ job, keys, items });
}

/** 每帧推进动画网格；返回「本帧有动画自然完结」——完结后下一帧立刻做渲染对账补上正式网格。 */
function updateAnims(): boolean {
  let finished = false;
  for (let i = animJobs.length - 1; i >= 0; i--) {
    const track = animJobs[i];
    if (animDone(track.job, clock)) { finishAnim(i); finished = true; continue; }
    for (const it of track.items) {
      const [fx, fy, fz] = animCellPosition(track.job, clock, it.i);
      it.mesh.position.set(fx + 0.5, fy, fz + 0.5);
    }
  }
  return finished;
}

/** R41：活塞移动对玩家的效果（官方：粘液块推入实体格 → 沿方向弹射 20 格/秒；
 *  站在被移块顶部 → 随块平移；纯规则在 sticky_rules.pistonEntityEffect）。 */
function applyEntityEffect(
  moves: ReadonlyArray<{ from: readonly [number, number, number]; to: readonly [number, number, number]; t: number }>,
  dir: number,
): void {
  const bx = Math.floor(player.pos.x), by = Math.floor(player.pos.y + 0.4), bz = Math.floor(player.pos.z);
  const eff = pistonEntityEffect(moves, dir, [[bx, by, bz], [bx, by + 1, bz]], [bx, Math.floor(player.pos.y - 0.1), bz]);
  if (eff.launch) { player.vel.x += eff.dx; player.vel.y += eff.dy; player.vel.z += eff.dz; }
  else if (eff.carry) { player.pos.x += eff.dx; player.pos.y += eff.dy; player.pos.z += eff.dz; }
}

/** 活塞伸出：先规划（任一格不可推则整体不伸出），再从远端向近端搬方块，最后放头。
 *  R40：直线链含粘液/蜂蜜块时改用「粘性组」规划（官方：整组 2×2×2 可由单活塞推动，
 *  slime↔honey 不粘连、带釉陶瓦忽略、12 格上限、不可移动方块阻挡则整体拒绝）。
 *  R41：数据瞬时写入不变，视觉由移动动画接管（u8 方块的区块网格不受 ext 动画层管辖）。 */
function extendPiston(x: number, y: number, z: number, t: number): void {
  const dir = pistonDir(t);
  const [dx, dy, dz] = PISTON_DIRS[dir] ?? PISTON_DIRS[0];
  const hx = x + dx, hy = y + dy, hz = z + dz;
  if (isStickyStructureBlock(getBlock(hx, hy, hz))) {
    const gp = stickyGroupPlan(getBlock, pistonReplaceable, pistonImmovable, x, y, z, dir, H);
    if (!gp.ok) { redstoneExtStats.blocked++; return; }
    // 先清空组内所有源格，再写目标格（3D 组内可能互为源/目标，直接逐格搬会互相覆盖）。
    for (const mv of gp.moves) setBlock(mv.from[0], mv.from[1], mv.from[2], AIR);
    for (const mv of gp.moves) setBlock(mv.to[0], mv.to[1], mv.to[2], mv.t);
    setBlock(hx, hy, hz, pistonHeadId(dir));
    setBlock(x, y, z, pistonId(dir, true, isStickyPiston(t)));
    redstoneExtStats.extends++;
    markSaveDirty();
    startPistonAnim([...gp.moves, headAnimCell([x, y, z], dir, pistonHeadId(dir), false)]);
    applyEntityEffect(gp.moves, dir);
    return;
  }
  const plan = pistonPlan(getBlock, x, y, z, dir, H);
  if (!plan.ok) { redstoneExtStats.blocked++; return; }
  for (let i = plan.chain.length - 1; i >= 0; i--) {
    const mv = plan.chain[i];
    setBlock(mv.to[0], mv.to[1], mv.to[2], mv.t);
  }
  // 近端那一格（原第一格）清空 → 放活塞头
  setBlock(hx, hy, hz, pistonHeadId(dir));
  setBlock(x, y, z, pistonId(dir, true, isStickyPiston(t)));
  redstoneExtStats.extends++;
  markSaveDirty();
  startPistonAnim([...plan.chain, headAnimCell([x, y, z], dir, pistonHeadId(dir), false)]);
  applyEntityEffect(plan.chain, dir);
}

/** 活塞收回：去头；粘性活塞把前方一格拉回。
 *  R41：头缩回体格的动画 + 粘性拉回方块随头缩回；收回为「拉」语义，不弹射（官方一致）。 */
function retractPiston(x: number, y: number, z: number, t: number): void {
  const dir = pistonDir(t);
  const [dx, dy, dz] = PISTON_DIRS[dir] ?? PISTON_DIRS[0];
  const hx = x + dx, hy = y + dy, hz = z + dz;
  const cells: PistonAnimCell[] = [headAnimCell([x, y, z], dir, pistonHeadId(dir), true)];
  if (isPistonHead(getBlock(hx, hy, hz))) {
    if (isStickyPiston(t)) {
      const pull = stickyPullTarget(getBlock, x, y, z, dir);
      if (pull) {
        setBlock(pull.from[0], pull.from[1], pull.from[2], AIR);
        setBlock(hx, hy, hz, pull.t);
        setBlock(x, y, z, pistonId(dir, false, true));
        redstoneExtStats.retracts++;
        markSaveDirty();
        // 拉回方块随头缩回一格（到原头格）；顶部实体随块移动（carry，无弹射）
        cells.push({ from: pull.from, to: [hx, hy, hz], t: pull.t });
        startPistonAnim(cells);
        applyEntityEffect([{ from: pull.from, to: [hx, hy, hz], t: pull.t }], dir);
        return;
      }
    }
    setBlock(hx, hy, hz, AIR);
  }
  setBlock(x, y, z, pistonId(dir, false, isStickyPiston(t)));
  redstoneExtStats.retracts++;
  markSaveDirty();
  startPistonAnim(cells);
}

function updatePistons(): void {
  if (!pistonQueue.size) return;
  for (const [k, job] of pistonQueue) {
    if (clock < job.due) continue;
    pistonQueue.delete(k);
    const [x, y, z] = k.split(',').map(Number);
    const t = getBlock(x, y, z);
    if (!isPiston(t)) continue;
    if (job.powered && !pistonExtended(t)) extendPiston(x, y, z, t);
    else if (!job.powered && pistonExtended(t)) retractPiston(x, y, z, t);
  }
}

/* ============================================================
   R71 比较器输出强度刻度（运行时色调调制渲染）
============================================================ */
/** 比较器输出强度侧表（redstone.ts 每次网络重算后经 __mcComparatorLevel 写入；键 = cellKey）。
 *  官方比较器输出端贴图随 1-15 强度变化——贴图变体需 15 强度 × 4 朝向 × 2 通断 = 120 tile，
 *  图集 352 槽已满（redstone_rules.comparatorOutputColor 注释同因）→ 改为运行时色调调制：
 *  输出端上方悬浮一条刻度指示薄条（独立小网格，不与 mesher 薄台贴图重叠、免 z-fighting），
 *  材质 color 按 comparatorOutputColor 红绿渐变调制，不需要新贴图。强度 0 / 格子不再是比较器
 *  → syncSweep 对账移除。MeshBasicMaterial 不受场景光照——输出端是「信号指示灯」语义，
 *  暗处可见与官方红石灯亮度一致，刻意为之。 */
const comparatorLevels = new Map<string, number>();
const comparatorTicks = new Map<string, THREE.Mesh>();
/** 每强度一个共享材质（0-15 共 16 个缓存，color = comparatorOutputColor(level)）。 */
const TICK_MATS = new Map<number, THREE.MeshBasicMaterial>();
function tickMaterial(level: number): THREE.MeshBasicMaterial {
  let m = TICK_MATS.get(level);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: comparatorOutputColor(level) }); TICK_MATS.set(level, m); }
  return m;
}
/** 刻度条几何（按朝向轴两份共享缓存：长 0.6 沿朝向 × 宽 0.14 × 厚 0.02，悬于薄台顶面上方；
 *  共享几何不 dispose——与 BANNER_GEOS 等 geometry 缓存同约定）。 */
const TICK_GEOS = new Map<string, THREE.BufferGeometry>();
function tickGeo(alongZ: boolean): THREE.BufferGeometry {
  const key = alongZ ? 'z' : 'x';
  let g = TICK_GEOS.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(alongZ ? 0.14 : 0.6, 0.02, alongZ ? 0.6 : 0.14);
    TICK_GEOS.set(key, g);
  }
  return g;
}
/** 刻度条渲染对账（syncSweep 0.25s 节拍调用）：侧表驱动——有强度建/换（几何随朝向轴、
 *  材质随强度），格子不再是比较器或强度归零则移除。 */
function tickSweep(): void {
  for (const [k, lv] of comparatorLevels) {
    const [x, y, z] = k.split(',').map(Number);
    const t = getBlock(x, y, z);
    if (!isComparator(t) || lv <= 0) { comparatorLevels.delete(k); continue; }
    const [fdx, fdz] = REPEATER_DIRS[comparatorDir(t)] ?? REPEATER_DIRS[0]!;
    const alongZ = fdx === 0;
    let m = comparatorTicks.get(k);
    if (!m) {
      m = new THREE.Mesh(tickGeo(alongZ), tickMaterial(lv));
      m.renderOrder = 2;
      m.frustumCulled = false;
      scene.add(m);
      comparatorTicks.set(k, m);
    }
    m.geometry = tickGeo(alongZ);
    m.material = tickMaterial(lv);
    m.position.set(x + 0.5 + fdx * 0.3, y + 0.138, z + 0.5 + fdz * 0.3);
  }
  for (const [k, m] of comparatorTicks) {
    if (comparatorLevels.has(k)) continue;
    scene.remove(m);
    comparatorTicks.delete(k);
  }
}
/** 契约/诊断：比较器输出强度侧表快照（redstone.ts __mcComparatorLevel 写入的运行时态）。 */
export function comparatorLevelState(): Array<{ x: number; y: number; z: number; level: number }> {
  const out: Array<{ x: number; y: number; z: number; level: number }> = [];
  for (const [k, lv] of comparatorLevels) {
    const [x, y, z] = k.split(',').map(Number);
    out.push({ x, y, z, level: lv });
  }
  return out;
}

/* ============================================================
   渲染对账（第0波：登记制 + 预算）
   此前每 0.25s 遍历 chunks.values() × 全部 ext 条目（区块数 × 旁表规模）；
   现按 ext_registry 增量登记表轮转遍历，单拍预算 EXT_SWEEP_BUDGET（超出滚动到下拍，
   模式对齐 crops.ts CROP_TICK_BUDGET）。静态三形（楼梯/台阶/墙）路由进按区块合批通道，
   其余每格 Mesh 仅保留有状态机的动态元件（活塞/探测器/目标/陷阱箱/门体等）。
============================================================ */
/** 单拍登记遍历预算（登记表远超预算时轮转覆盖；32768 上限 / 4096 ≈ 8 拍全覆盖）。
 *  清理只针对本拍实际扫描过的格（见 syncSweep 的 seen 集合），窗口外网格保持现有渲染，
 *  不因“本拍没扫到”被摘除后下一拍重建（滚动驱逐=持续 Mesh/几何 churn）。 */
const EXT_SWEEP_BUDGET = 4096;
let sweepCursor = 0;
function syncSweep(): void {
  const want = new Set<string>();
  const seen = new Set<string>();
  const repairs: Array<[number, number, number, number]> = [];
  let pistons = 0;
  // R41：动画接管期的格子跳过对账（动画完结帧会把 sweepT 归零立即补上正式网格）
  const animLock = new Set<string>();
  for (const track of animJobs) for (const k of track.keys) animLock.add(k);
  const registry = extCellsArray();
  const n = registry.length;
  const scanned = Math.min(n, EXT_SWEEP_BUDGET);
  for (let i = 0; i < scanned; i++) {
    const [k, t] = registry[(sweepCursor + i) % n]!;
    seen.add(k);
    // 第12波：紫颂花接入 chorus.ts 登记制生长（读档/区块重建/玩家放置统一经本 sweep 补登记）
    if (isChorusFlower(t)) {
      const [fx, fy, fz] = k.split(',').map(Number);
      // 经 globalThis 钩子登记（chorus.ts 在 main 侧挂接；契约桩环境无钩子 = 不生长，避免
      // redstone_ext 直接 import chorus → world → mesher 把 wasm 依赖拉进轻量契约）
      ((globalThis as Record<string, unknown>).__mcNoteChorus as ((x: number, y: number, z: number) => void) | undefined)?.(fx, fy, fz);
    }
    if (isAmethystBlock(t) || isCherryLog(t) || isCherryLeaves(t) || isRailFamily(t) || isPane(t) || isBars(t) || isLantern(t)) continue;
    const [wx, y, wz] = k.split(',').map(Number);
    if (animLock.has(k)) continue;
    if (isDaylightSensor(t) && !sensorCells.has(k)) { sensorCells.set(k, t); sensorListDirty = true; } // 探测器专用登记集合
    if (isBeehive(t)) {
      // 蜂巢索引（entities.nearestHive 只遍历蜂巢格，不再线性扫全部 ext 登记）
      ((globalThis as Record<string, unknown>).__mcNoteHive as ((x: number, y: number, z: number) => void) | undefined)?.(wx, y, wz);
    }
    if (isLightningRod(t)) noteLightningRod(wx, y, wz, t); // 第13波：读档/区块重建补登记避雷针
    if (isBatchShape(t)) { decoBatchSet(wx, y, wz, t); continue; } // 第0波：静态三形入批（第13波：红石基础件同批）
    if (isPiston(t)) {
      pistons++;
      // 自愈：活塞头被挖掉/被替换 → 活塞回到未伸出态（否则永远卡在伸出）
      if (pistonExtended(t)) {
        const [dx, dy, dz] = PISTON_DIRS[pistonDir(t)] ?? PISTON_DIRS[0];
        if (!isPistonHead(getBlock(wx + dx, y + dy, wz + dz))) repairs.push([wx, y, wz, t]);
      }
    }
    const cur = meshes.get(k);
    if (cur && meshTypes.get(k) === t) { applyLight(cur.geometry, wx, y, wz); want.add(k); continue; }
    const geo = blockGeoFor(t, wx, y, wz);
    if (!geo) continue;
    want.add(k);
    if (cur) {
      // 同格方块状态变了（活塞伸缩 / 探测器开关 / 目标命中）：换几何、保留网格实例。
      // 基几何来自模块缓存并与其它格共享，不 dispose；每网格光照实例重新绑定（不复制顶点）。
      cur.geometry = bindMeshGeometry(cur, geo, wx, y, wz);
      meshTypes.set(k, t);
      continue;
    }
    acquire(k, geo, wx, y, wz); // 内部绑定逐网格光照属性
    meshTypes.set(k, t);
  }
  sweepCursor = n ? (sweepCursor + scanned) % n : 0;
  // 批外清理：只摘除本拍扫描且不再需要的网格（登记已注销/已换非 mesh 路径）。
  // 窗口外的网格留到其登记被扫描到的那一拍再处理——避免 >预算登记时每拍摘除/重建抖动。
  // 例外：登记表里已没有该格（被挖掉/替换为 u8/区块卸载）时不依赖扫描窗口立即摘除，
  // 否则它永远不会再进入 seen，网格泄漏——存活判定与登记表保持一致。
  for (const [k, m] of meshes) {
    if (want.has(k) || animLock.has(k)) continue;
    if (!seen.has(k) && extCells.has(k)) continue;
    scene.remove(m);
    pool.push(m); // 几何为缓存共享/逐网格实例均不 dispose（见 bindMeshGeometry）
    meshes.delete(k);
    meshTypes.delete(k);
  }
  redstoneExtStats.pistons = pistons;
  // 自愈落盘放在遍历之后（避免在登记表迭代中增删条目）
  for (const [x, y, z, t] of repairs) setBlock(x, y, z, pistonId(pistonDir(t), false, isStickyPiston(t)));
  decoBatchSweep(); // 第0波：静态三形批对账（成员一致性/光照/重建均按预算）
  tickSweep(); // R71 比较器输出强度刻度对账（侧表驱动，与 ext 网格同节拍）
}

/** 每帧推进（暂停时不调用）：动画 → 计时 → 状态机 → 0.25s 渲染对账（动画完结帧立即对账）。 */
export function updateRedstoneExt(dt: number): void {
  clock += dt;
  if (END_WORLD && !endExitDone && clock > 0.5) ensureEndExitGate(); // R52：END 中心出口门体（一次性）
  const animsSettled = updateAnims();
  updateTargets();
  updatePistons();
  updateDripleaf(dt); // 第14波：大型垂滴叶倾斜（O(玩家所在格)，与门体计时同置早退之前）
  updatePortalStanding(dt); // R48：站入门体计时（必须在 sweep 早退之前——逐帧累计）
  sweepT -= dt;
  if (sweepT > 0 && !animsSettled) return;
  sweepT = SWEEP_SECONDS;
  updateSensors();
  syncSweep();
}

/** 测试隔离：清空渲染池与运行时表（不影响世界数据）。 */
export function resetRedstoneExtRuntime(): void {
  releaseAll();
  while (animJobs.length) finishAnim(animJobs.length - 1);
  for (const [, m] of comparatorTicks) scene.remove(m);
  comparatorTicks.clear();
  comparatorLevels.clear();
  sensorLevels.clear();
  sensorCells.clear();
  sensorList = [];
  sensorListDirty = true;
  sensorScanCursor = 0;
  sensorCursor = 0;
  targetPulses.clear();
  pistonQueue.clear();
  STAIR_FACING.clear(); // R59：楼梯朝向侧表（测试隔离）
  resetDripleafRuntime(); // 第14波：垂滴叶倾覆计时侧表
  for (const [, b] of DECO_BATCHES) { // 第0波：静态三形批（测试隔离）
    if (b.mesh) { scene.remove(b.mesh); b.mesh.geometry.dispose(); }
  }
  DECO_BATCHES.clear();
  decoKeys = [];
  decoKeysDirty = true;
  sweepCursor = 0;
  decoBudgetCursor = 0;
  clock = 0;
  sweepT = 0;
  portalStandT = 0;
  gatewayCooldown = 0; // 第12波：折跃门传送冷却（测试隔离）
  endExitDone = false;
}

/** 诊断：当前渲染网格数与状态表规模。 */
export function redstoneExtState() {
  return { meshes: meshes.size, sensors: sensorLevels.size, targets: targetPulses.size, queued: pistonQueue.size, anims: animJobs.length, comparatorLevels: comparatorLevels.size };
}

/* 供 redstone.ts 经 globalThis 钩子调用（避免 redstone → redstone_ext → render 的直连 import
 * 把渲染链拉进契约桩；同 chest/showToast、minecart 的既有约定）。 */
(globalThis as { __mcAnalogLevel?: unknown }).__mcAnalogLevel = analogLevelAt;
// 第13波：邻接几何置脏钩子（redstone.ts 在每次 setBlock 后调用）——栅栏连接/活板门状态变化
// 只影响所在区块批；点 + 6 邻的批都标脏（O(7) Map 查询，事件驱动非周期扫描）。
(globalThis as { __mcMarkDecoBatchDirty?: unknown }).__mcMarkDecoBatchDirty = (x: number, y: number, z: number) => {
  markDecoBatchDirty(x, y, z);
  markDecoBatchDirty(x + 1, y, z); markDecoBatchDirty(x - 1, y, z);
  markDecoBatchDirty(x, y + 1, z); markDecoBatchDirty(x, y - 1, z);
  markDecoBatchDirty(x, y, z + 1); markDecoBatchDirty(x, y, z - 1);
};
(globalThis as { __mcNotifyPistonPower?: unknown }).__mcNotifyPistonPower = notifyPistonPower;
// R71 比较器输出强度侧表写入钩子：redstone.ts 每次网络重算后对网络内比较器调用
//（强度 1-15 不进方块 ID；level<=0 = 输出熄灭 → 从侧表移除，刻度条随 syncSweep 对账消失）。
(globalThis as { __mcComparatorLevel?: unknown }).__mcComparatorLevel = (x: number, y: number, z: number, level: number) => {
  const k = cellKey(x, y, z);
  if (level > 0) comparatorLevels.set(k, Math.max(1, Math.min(15, Math.round(level))));
  else comparatorLevels.delete(k);
};

void sensorLit;
