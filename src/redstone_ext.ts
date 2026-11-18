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
  isSweetBerryBush, isR67Cube, isEndStoneBrick, isNether2Cube, // R78 下界群系地表整格 // R77 末地石砖（整格）/ R67 甜浆果丛（十字面）/ 黑石家族·平滑·切制石族·仙人掌（整格）
} from './blocks';
import { berryStageOf } from './crops'; // R67：浆果丛阶段侧表（渲染高度随阶段缩放；crops 无反向依赖，无环）
import { getBlock, setBlock, chunks } from './world';
import { scene } from './render';
import { atlasTex } from './atlas';
import { tileUV } from './tileuv';
import { matFurniture } from './mesher_materials';
import { getLightRaw } from './lighting';
import { LC_T } from './blocks';
import { dayTime, H, NETHER_WORLD, END_WORLD } from './config';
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

/** R55 旗帜/玻璃板：挂靠轴向按四邻无状态判定所需的世界坐标（未传时用默认朝向）。 */
export function blockGeoFor(t: number, x?: number, y?: number, z?: number): THREE.BufferGeometry | null {
  if (isDaylightSensor(t)) return boxGeo([178, 179, 179, 179, 179, 179], { y0: 0, y1: 0.375 });
  if (isTargetBlock(t)) return boxGeo([181, 181, 180, 180, 180, 180]);
  if (isPiston(t)) return boxGeo(pistonTiles(pistonDir(t), isStickyPiston(t)));
  // 并发批次（D583-612）的 ext 方块：锻造台 / 末地传送门框架——直接按 BLOCKS 的 tiles 出盒体，
  // 否则它们只存在于旁表里、没有任何网格（不可见的可碰撞方块）。
  if (isSmithingTable(t) || isEndPortalFrame(t)) {
    const B = BLOCKS[t];
    return B && B.tiles ? boxGeo(B.tiles as unknown as FaceTiles) : null;
  }
  // R40 粘液块 / 蜂蜜块：ext 旁表方块，必须在此出盒体，否则是「不可见的可碰撞方块」。
  // 官方 honey 碰撞箱 14×15 px、slime 半透明——本项目按整格不透明近似（边界见 alignment）。
  if (t === SLIME_BLOCK || t === HONEY_BLOCK) {
    const B = BLOCKS[t];
    return B && B.tiles ? boxGeo(B.tiles as unknown as FaceTiles) : null;
  }
  // R48 下界维度：下界岩 / 传送门框架 / 门体——ext 旁表方块，同 R40 模式出盒体
  //（门体半透明按不透明近似，与粘液块同边界）。
  // R52 末地维度：末地石（实心整格）/ 末地传送门门体（非实心整格，星空贴图按不透明近似）。
  // R53 末地城：末影水晶（柱顶运行时放置，弹射物碎裂）/ 紫珀块（末地城建筑块掉落物放置身份）
  // —— 同「ext 旁表方块必须在此出盒体」模式，否则是不可见的可碰撞方块。
  if (t === NETHERRACK || t === OBSIDIAN_PORTAL_FRAME || t === PORTAL_GATE
    || isEndStone(t) || isEndPortalTile(t) || isEndCrystal(t) || isPurpur(t) || isBeehive(t)) {
    const B = BLOCKS[t];
    return B && B.tiles ? boxGeo(B.tiles as unknown as FaceTiles) : null;
  }
  // R52 紫颂植物（ext 847）：十字面植物几何（参考 u8 植物跨面渲染）。
  if (isChorusPlant(t)) {
    const B = BLOCKS[t];
    return B && B.tiles ? crossGeo(B.tiles[0]) : null;
  }
  // R55 旗帜（ext 852/856/857）：杆 + 布两段盒体；挂靠方向按四邻实心墙无状态判定
  //（朝向不进方块 ID——号段不足，读档重建无状态，见 blocktables 号段注释）。
  if (isBanner(t)) return bannerGeo(t, x, y, z);
  // R57 拉杆/按钮附着变体（ext 858-887）：底板 + 摇杆/按钮薄盒按编码面组装（面方向在方块 ID
  // 内，无需邻接判定）。非实心薄片（不进 EXT_SOLID，同基础件「地面小件不碰撞」语义）。
  if (isAttachVariant(t)) return attachVariantGeo(t);
  // R59 楼梯/台阶/墙（ext 888-899）：三阶楼梯（朝向侧表）/ 半格台阶 / 基座+四凸柱墙——
  // 多盒 mergeGeos 组合（ext 旁表出盒模式）。
  if (isDecoShape(t)) return decoShapeGeo(t, x, y, z);
  // R67 甜浆果丛（ext 921）：十字面植物（紫颂植物 crossGeo 同族），高度随生长阶段缩放
  //（阶段侧表 crops.berryStageOf，读档归零——同蜂巢蜜_level 边界）。
  if (isSweetBerryBush(t)) return berryBushGeo(t, x, y, z);
  // R67 整格实心 ext（黑石家族 922-924 / 平滑·切制石族 925-928 / 仙人掌 929）：BLOCKS.tiles
  // 出整格盒体（R40 粘液块/蜂巢同款模式，否则是不可见的可碰撞方块）。
  if (isR67Cube(t) || isEndStoneBrick(t)) { // R77 末地石砖（945）整格盒体同款（R40 粘液块模式）
    const B = BLOCKS[t];
    return B && B.tiles ? boxGeo(B.tiles as unknown as FaceTiles) : null;
  }
  // R55 染色玻璃板（ext 850/853-855）：全高薄板（GLASS_PANE 607 同族薄片渲染），
  // 轴向按 x/z 邻接无状态判定（连接实心/同类板 → 沿该轴摊开，否则默认 x 轴）。
  // R78 下界群系地表（灵魂沙 946 / 绯红菌岩 947 / 诡异菌岩 948）：BLOCKS.tiles 出整格盒体
  //（R67/R77 整格同款模式，否则是不可见的可碰撞方块；玄武岩三角洲地表走既有 BASALT 923 的 isR67Cube 分支）。
  if (isNether2Cube(t)) {
    const B = BLOCKS[t];
    return B && B.tiles ? boxGeo(B.tiles as unknown as FaceTiles) : null;
  }
  if (isStainedPane(t)) return stainedPaneGeo(t, x, y, z);
  if (isPistonHead(t)) {
    const d = pistonHeadDir(t);
    const near = d === 0 ? { x0: -0.5, x1: -0.25 } : d === 1 ? { x0: 0.25, x1: 0.5 }
      : d === 2 ? { y0: 0, y1: 0.25 } : d === 3 ? { y0: 0.75, y1: 1 }
        : d === 4 ? { z0: -0.5, z1: -0.25 } : { z0: 0.25, z1: 0.5 };
    return boxGeo([184, 184, 184, 184, 184, 184], near);
  }
  return null;
}

/** 动画临时网格的几何：ext 专用几何优先，普通方块按 BLOCKS tiles 出盒体。 */
function geoForAnim(t: number): THREE.BufferGeometry | null {
  return blockGeoFor(t) ?? (BLOCKS[t]?.tiles ? boxGeo(BLOCKS[t].tiles as unknown as FaceTiles) : null);
}

function acquire(key: string, geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh {
  const m = pool.pop() ?? new THREE.Mesh(geo, matFurniture);
  m.geometry = geo;
  m.position.set(x + 0.5, y, z + 0.5);
  m.renderOrder = 2;
  m.frustumCulled = false;
  scene.add(m);
  meshes.set(key, m);
  return m;
}

/** 按当前光照刷新一个网格的 skyl/blockl（0.8^(15-l) 曲线，与地形一致）。 */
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
  for (const [, m] of meshes) { scene.remove(m); m.geometry.dispose(); pool.push(m); }
  meshes.clear();
  meshTypes.clear();
}

/* ============================================================
   状态表
============================================================ */
/** 阳光探测器当前模拟强度（0-15），键 = 世界坐标。 */
const sensorLevels = new Map<string, number>();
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
/** 供 redstone.ts 的线 BFS 取种子：该格作为电源时的模拟强度（0 = 非模拟电源）。 */
export function analogLevelAt(x: number, y: number, z: number, t: number): number {
  const k = cellKey(x, y, z);
  if (isDaylightSensor(t)) return sensorLevels.get(k) ?? 0;
  if (t === TARGET_BLOCK_ON) return targetPulses.get(k)?.level ?? 15;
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
/** 打火石右键下界传送门框架顶部：门洞（框架上方一格）生成单格 PORTAL_GATE。
 *  简化边界：无 4×5 门框校验、无门体朝向（单格门体）——见 docs/minecraft-alignment.md。
 *  返回是否点火成功（供 input 层提示；框架格不对/门洞被占 → false）。 */
export function ignitePortal(x: number, y: number, z: number): boolean {
  if (getBlock(x, y, z) !== OBSIDIAN_PORTAL_FRAME) return false;
  if (y + 1 >= H || getBlock(x, y + 1, z) !== AIR) return false;
  setBlock(x, y + 1, z, PORTAL_GATE);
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
 *  其余 URL 参数保留——seed/struct 等显式参数随行）。 */
function switchDimension(target: string): void {
  const u = new URL(location.href);
  u.searchParams.set('world', target);
  location.href = u.toString();
}
/** 玩家站入门体格累计计时；离开即清零（官方 Portal 站入延迟的简化近似）。
 *  R48 下界门体（PORTAL_GATE）：fantasy/natural → nether；nether/END 会话 → fantasy
 *  （R52 末地出口复用 ext 844，竖在世界中心）。
 *  R52 末地门体（END_PORTAL_TILE）：fantasy/natural → end（nether/END 会话不检查——目的地自身）。 */
function updatePortalStanding(dt: number): void {
  const bx = Math.floor(player.pos.x), by = Math.floor(player.pos.y + 0.4), bz = Math.floor(player.pos.z);
  const cell = getBlock(bx, by, bz);
  const inGate = cell === PORTAL_GATE;
  const inEndTile = !NETHER_WORLD && !END_WORLD && isEndPortalTile(cell);
  if (!inGate && !inEndTile) { portalStandT = 0; return; }
  portalStandT += dt;
  if (portalStandT >= PORTAL_STAND_SECONDS) {
    portalStandT = 0;
    switchDimension(inGate ? ((NETHER_WORLD || END_WORLD) ? 'fantasy' : 'nether') : 'end');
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
  const rain = weather === 'rain' || weather === 'snow';
  for (const c of chunks.values()) {
    const ex = c.ext;
    if (!ex) continue;
    for (const [i, t] of ex) {
      if (!isDaylightSensor(t)) continue;
      const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
      const wx = c.cx * 16 + lx, wz = c.cz * 16 + lz;
      const k = cellKey(wx, y, wz);
      // R47：天空光传播与 refreshSensor 同式（屋顶下自动变暗）——0.25s 节拍路径此前漏乘
      // 天空光比例（只有右键立即路径生效），R75+R76 契约按官方语义两路径行为级锁定。
      const skyR = (getLightRaw(wx, y, wz) >> 4) / 15;
      const level = Math.round((sensorInverted(t) ? daylightInvertedLevel(dayTime, rain) : daylightLevel(dayTime, rain)) * skyR);
      sensorLevels.set(k, level);
      const want = sensorOf(t, level > 0);
      if (want !== t) setBlock(wx, y, wz, want); // setBlock → notifyRedstone → 网络重算
    }
  }
  redstoneExtStats.sensors = sensorLevels.size;
}

/** 单个探测器立刻重算（右键切反相后不等 0.25s 节拍）。 */
function refreshSensor(x: number, y: number, z: number): void {
  const t = getBlock(x, y, z);
  if (!isDaylightSensor(t)) return;
  const rain = weather === 'rain' || weather === 'snow';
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

/** 摘除一组格子键上的正式网格（动画接管期间不显示旧位置/旧状态）。 */
function releaseMeshesAt(keys: Iterable<string>): void {
  for (const k of keys) {
    const m = meshes.get(k);
    if (!m) continue;
    scene.remove(m);
    m.geometry.dispose();
    pool.push(m);
    meshes.delete(k);
    meshTypes.delete(k);
  }
}

/** 立即完结一个动画（网格归还池，格子交还正式对账）。 */
function finishAnim(idx: number): void {
  const track = animJobs[idx];
  for (const it of track.items) { scene.remove(it.mesh); it.mesh.geometry.dispose(); pool.push(it.mesh); }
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
    const m = pool.pop() ?? new THREE.Mesh(geo, matFurniture);
    m.geometry = geo;
    const [fx, fy, fz] = animCellPosition(job, clock, i);
    m.position.set(fx + 0.5, fy, fz + 0.5);
    m.renderOrder = 2;
    m.frustumCulled = false;
    scene.add(m);
    applyLight(geo, job.cells[i].from[0], job.cells[i].from[1], job.cells[i].from[2]);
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
   渲染对账
============================================================ */
function syncSweep(): void {
  const want = new Set<string>();
  const repairs: Array<[number, number, number, number]> = [];
  let pistons = 0;
  // R41：动画接管期的格子跳过对账（动画完结帧会把 sweepT 归零立即补上正式网格）
  const animLock = new Set<string>();
  for (const track of animJobs) for (const k of track.keys) animLock.add(k);
  for (const c of chunks.values()) {
    const ex = c.ext;
    if (!ex) continue;
    for (const [i, t] of ex) {
      if (isAmethystBlock(t) || isCherryLog(t) || isCherryLeaves(t) || isRailFamily(t) || isPane(t) || isBars(t) || isLantern(t)) continue;
      const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
      const wx = c.cx * 16 + lx, wz = c.cz * 16 + lz;
      const k = cellKey(wx, y, wz);
      if (animLock.has(k)) continue;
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
        // 同格方块状态变了（活塞伸缩 / 探测器开关 / 目标命中）：换几何、保留网格实例
        cur.geometry.dispose();
        cur.geometry = geo;
        meshTypes.set(k, t);
        applyLight(geo, wx, y, wz);
        continue;
      }
      applyLight(geo, wx, y, wz);
      acquire(k, geo, wx, y, wz);
      meshTypes.set(k, t);
    }
  }
  for (const [k, m] of meshes) {
    if (want.has(k)) continue;
    scene.remove(m);
    m.geometry.dispose();
    pool.push(m);
    meshes.delete(k);
    meshTypes.delete(k);
  }
  redstoneExtStats.pistons = pistons;
  // 自愈落盘放在遍历之后（避免在 ext Map 迭代中增删条目）
  for (const [x, y, z, t] of repairs) setBlock(x, y, z, pistonId(pistonDir(t), false, isStickyPiston(t)));
  tickSweep(); // R71 比较器输出强度刻度对账（侧表驱动，与 ext 网格同节拍）
}

/** 每帧推进（暂停时不调用）：动画 → 计时 → 状态机 → 0.25s 渲染对账（动画完结帧立即对账）。 */
export function updateRedstoneExt(dt: number): void {
  clock += dt;
  if (END_WORLD && !endExitDone && clock > 0.5) ensureEndExitGate(); // R52：END 中心出口门体（一次性）
  const animsSettled = updateAnims();
  updateTargets();
  updatePistons();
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
  targetPulses.clear();
  pistonQueue.clear();
  STAIR_FACING.clear(); // R59：楼梯朝向侧表（测试隔离）
  clock = 0;
  sweepT = 0;
  portalStandT = 0;
  endExitDone = false;
}

/** 诊断：当前渲染网格数与状态表规模。 */
export function redstoneExtState() {
  return { meshes: meshes.size, sensors: sensorLevels.size, targets: targetPulses.size, queued: pistonQueue.size, anims: animJobs.length, comparatorLevels: comparatorLevels.size };
}

/* 供 redstone.ts 经 globalThis 钩子调用（避免 redstone → redstone_ext → render 的直连 import
 * 把渲染链拉进契约桩；同 chest/showToast、minecart 的既有约定）。 */
(globalThis as { __mcAnalogLevel?: unknown }).__mcAnalogLevel = analogLevelAt;
(globalThis as { __mcNotifyPistonPower?: unknown }).__mcNotifyPistonPower = notifyPistonPower;
// R71 比较器输出强度侧表写入钩子：redstone.ts 每次网络重算后对网络内比较器调用
//（强度 1-15 不进方块 ID；level<=0 = 输出熄灭 → 从侧表移除，刻度条随 syncSweep 对账消失）。
(globalThis as { __mcComparatorLevel?: unknown }).__mcComparatorLevel = (x: number, y: number, z: number, level: number) => {
  const k = cellKey(x, y, z);
  if (level > 0) comparatorLevels.set(k, Math.max(1, Math.min(15, Math.round(level))));
  else comparatorLevels.delete(k);
};

void sensorLit;
