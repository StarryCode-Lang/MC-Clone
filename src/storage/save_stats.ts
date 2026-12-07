/* 存档写入统计（零依赖模块）
 *
 * 目的：把「一次自动存档到底花了什么」变成可读数字 —— 序列化耗时、指纹耗时、
 *      IndexedDB 写入（同步克隆 + 事务完成）、备份轮转耗时、写出记录条数 / 段数。
 *      供性能探针与调试面读取（globalThis.__mcSaveStats），热路径不写日志。
 *
 * 计数口径：
 *   buildMsLast  —— buildSave() 组装 SaveData 的耗时（纯内存）
 *   fpMsLast     —— 段内容指纹（结构哈希）计算耗时
 *   putSyncMsLast—— IndexedDB put 的同步部分（结构化克隆在主线程完成）耗时
 *   putMsLast    —— 从发起到事务 complete 的总耗时（含磁盘 I/O 等待）
 *   mainThreadMsLast —— 主线程被占用的总时长（序列化 + 指纹 + 克隆 + 提交）
 *   recordsLast / segmentsWrittenLast —— 本次写出的记录条数 / 段数
 */
export interface SaveStats {
  saves: number;
  unchanged: number;
  clean: number;
  busy: number;
  failed: number;
  buildMsLast: number;
  fpMsLast: number;
  putSyncMsLast: number;
  putMsLast: number;
  backupMsLast: number;
  totalMsLast: number;
  mainThreadMsLast: number;
  recordsLast: number;
  /** 上次备份轮转写出的记录条数。 */
  backupRecordsLast: number;
  segmentsWrittenLast: number;
  segmentsSkippedLast: number;
  /** 上次写出的段 id（探针据此核算实际写入字节）。 */
  writtenSegments: string[];
  /** 上次写出的区块编辑键（分段落盘：改一格只重写该区块记录）。 */
  writtenChunks: string[];
  /** 上次备份轮转写出的段 id。 */
  backupWrittenSegments: string[];
  /** 上次备份轮转写出的区块编辑键。 */
  backupWrittenChunks: string[];
  /** 当前落盘格式：legacy = 旧版单条大记录；segmented = 分段增量。 */
  format: 'legacy' | 'segmented';
}

export const saveStats: SaveStats = {
  saves: 0,
  unchanged: 0,
  clean: 0,
  busy: 0,
  failed: 0,
  buildMsLast: 0,
  fpMsLast: 0,
  putSyncMsLast: 0,
  putMsLast: 0,
  backupMsLast: 0,
  totalMsLast: 0,
  mainThreadMsLast: 0,
  recordsLast: 0,
  backupRecordsLast: 0,
  segmentsWrittenLast: 0,
  segmentsSkippedLast: 0,
  writtenSegments: [],
  writtenChunks: [],
  backupWrittenSegments: [],
  backupWrittenChunks: [],
  format: 'legacy',
};

(globalThis as Record<string, unknown>).__mcSaveStats = saveStats;
