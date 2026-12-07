import { validateSaveData } from '../savedata.ts';
import type { SaveData } from '../types';

export const SAVE_BACKUP_FORMAT = 'mcc-world-backup-v1' as const;
export type WorldSlot = 'fantasy' | 'natural' | 'nether' | 'end';

export interface BackupWorld {
  slot: WorldSlot;
  data: SaveData;
}

export interface SaveBackup {
  format: typeof SAVE_BACKUP_FORMAT;
  exportedAt: number;
  worlds: BackupWorld[];
}

/** 四世界家族全集（与 config.ts WorldFamily 一致；此处不引 config，保持备份模块零依赖）。 */
export const WORLD_SLOTS: readonly WorldSlot[] = ['fantasy', 'natural', 'nether', 'end'];

/**
 * 从 worldStyle 串解析世界家族。
 * 返回 null = 无法判定家族（旧档缺字段 / 陌生串）——调用方不得默认按 natural 放行。
 */
export function familyOfStyle(style: string | undefined): WorldSlot | null {
  if (!style) return null;
  if (style === 'fantasy') return 'fantasy';
  const m = /^(natural|fantasy|nether|end)-v(\d+)$/.exec(style);
  return m ? (m[1] as WorldSlot) : null;
}

/** 槽位与家族是否一致（封装条目写回前的硬校验）。 */
export function styleMatchesSlot(data: SaveData, slot: WorldSlot): boolean {
  const family = familyOfStyle(data.worldStyle);
  return family !== null && family === slot;
}

export function createSaveBackup(worlds: BackupWorld[]): SaveBackup {
  return { format: SAVE_BACKUP_FORMAT, exportedAt: Date.now(), worlds };
}

/**
 * 解析导出封装。
 * - 单条旧档（validateSaveData 直接通过）→ 挂到 legacySlot，家族由目标槽位推断；
 * - 封装条目：必须四槽之一、校验通过、家族与槽位一致、封装内无重复槽位。
 * 家族无法判定的条目直接拒绝（不默认 natural）。
 */
export function parseSaveBackup(value: unknown, legacySlot: WorldSlot): BackupWorld[] | null {
  if (validateSaveData(value)) return [{ slot: legacySlot, data: value }];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.format !== SAVE_BACKUP_FORMAT || !Array.isArray(candidate.worlds) || candidate.worlds.length < 1 || candidate.worlds.length > 4) return null;

  const seen = new Set<WorldSlot>();
  const worlds: BackupWorld[] = [];
  for (const entry of candidate.worlds) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const item = entry as Record<string, unknown>;
    if (typeof item.slot !== 'string' || !WORLD_SLOTS.includes(item.slot as WorldSlot)) return null;
    const slot = item.slot as WorldSlot;
    if (seen.has(slot)) return null;
    if (!validateSaveData(item.data) || !styleMatchesSlot(item.data, slot)) return null;
    seen.add(slot);
    worlds.push({ slot, data: item.data as SaveData });
  }
  return worlds;
}
