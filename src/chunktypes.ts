/* 区块记录统一类型 —— world.ts / stream.ts / mesher.ts 共用的单一 Chunk 形状
 * 以前 world.ts（~26 行）与 stream.ts（gen 处理）各自 ad-hoc 定义对象字面量，字段漂移无类型保护。
 * 本接口是超集：包含 mesher.ts 在使用的全部可选字段（bots/botType/emitters/meshDispatched/_lit），
 * 使各处赋值均可通过类型检查。 */

export interface Chunk {
  farColumns?: import('./far_columns').FarColumns;
  cx: number;
  cz: number;
  /** 方块数据 16*16*H；被远景内存管理释放后为 null（编辑记录保留在 chunkEdits） */
  data: Uint8Array | null;
  /** 扩展方块旁表（D463）：cellIdx → 方块 ID（仅 >255 的方块；u8 数据区这些格为 AIR）。
   *  不进区块网格（专用池化渲染，同画/箱盖模式）；重建时由 chunkEdits 回放恢复。 */
  ext?: Map<number, number> | null;
  /** 光照解 256*(maxY+2)；未补光 / 被释放时为 null */
  light: Uint8Array | null;
  /** 主线程网格（THREE.Mesh）与 worker 网格结果；只暴露区块生命周期实际需要的最小接口。 */
  mesh: THREE.Mesh | null;
  wmesh: THREE.Mesh | null;
  /** 列最高方块 y / 顶块类型（远景 LOD 依赖） */
  maxY: number;
  tops: Int16Array | null;
  topType: Uint8Array | null;
  /** 悬浮柱底 / 底块类型（远景巨构侧壁依赖） */
  bots: Int16Array | null;
  botType: Uint8Array | null;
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
