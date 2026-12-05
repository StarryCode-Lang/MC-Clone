/* 区块记录统一类型 —— world.ts / stream.ts / mesher.ts 共用的单一 Chunk 形状
 * 以前 world.ts（~26 行）与 stream.ts（gen 处理）各自 ad-hoc 定义对象字面量，字段漂移无类型保护。
 * 本接口是超集：包含 mesher.ts 在使用的全部可选字段（bots/botType/emitters/meshDispatched/_lit），
 * 使各处赋值均可通过类型检查。 */

export interface Chunk {
  farColumns?: import('./far_columns').FarColumns;
  cx: number;
  cz: number;
  /** 方块数据 16*16*H（第0波：u16 方块 ID 全域——整格 ext 方块与 u8 方块同语义落格，
   *  见 blocktables.EXT_GRID_IDS）；被远景内存管理释放后为 null（编辑记录保留在 chunkEdits） */
  data: Uint16Array | null;
  /** CR-02：首次玩家编辑前的纯生成底图快照（含存档层 chunkEdits 回放、不含本会话实时编辑）。
   *  释放入 IndexedDB 缓存时只缓存这份未编辑底图；实时编辑永远由 chunkEdits 回放，避免
   *  「缓存底图已含编辑 + 命中后再回放一次」的脏底图 / 重复落格。从未被编辑过的区块为 undefined。 */
  baseData?: Uint16Array | null;
  /** 扩展方块旁表（D463 → 第0波收窄）：cellIdx → 方块 ID（仅 >255 且非整格的状态件：
   *  楼梯/台阶/墙三形、活塞/门/陷阱箱、蜂巢、旗帜/玻璃板、轨道、压力板等——整格方块
   *  已回归数据区网格主通道）。不进区块网格（专用池化渲染，同画/箱盖模式）；
   *  重建时由 chunkEdits 回放恢复。 */
  ext?: Map<number, number> | null;
  /** 光照解 256*(maxY+2)；未补光 / 被释放时为 null */
  light: Uint8Array | null;
  /** 主线程网格（THREE.Mesh）与 worker 网格结果；只暴露区块生命周期实际需要的最小接口。 */
  mesh: THREE.Mesh | null;
  wmesh: THREE.Mesh | null;
  /** 列最高方块 y / 顶块类型（远景 LOD 依赖；第0波 u16——顶块可以是 ext 整格 ID） */
  maxY: number;
  tops: Int16Array | null;
  topType: Uint16Array | null;
  /** 悬浮柱底 / 底块类型（远景巨构侧壁依赖） */
  bots: Int16Array | null;
  botType: Uint16Array | null;
  /** 远景归类：true = 由合并组网格负责 */
  lodFar: boolean;
  /** 数据曾被释放标记（重建时回放 chunkEdits 并复位） */
  dataFreed: boolean;
  /** 网格版本号：编辑递增，使在途 worker 结果 / worker 数据缓存过期 */
  meshVer?: number;
  /** 全量光照已解标记（增量光照 delta_light 前置条件） */
  _lit?: boolean;
  /** 光源列表（lighting.ts / worker light 消息写回） */
  emitters?: { x: number; y: number; z: number; t: number }[];
  /** 网格派发帧号（worker 在途超 180 帧未建网时同步兜底） */
  meshDispatched?: number;
}

import type * as THREE from 'three';
