import { validateSaveData } from './savedata.ts';
import type { SaveData } from './types';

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

function styleMatchesSlot(data: SaveData, slot: WorldSlot) {
  if (data.worldStyle === undefined) return true;
  return slot === 'fantasy'
    ? data.worldStyle === 'fantasy' || data.worldStyle.startsWith('fantasy-v')
    : data.worldStyle === 'natural-v1'
      || (slot === 'nether' && data.worldStyle?.startsWith('nether-v'))
      || (slot === 'end' && data.worldStyle?.startsWith('end-v')); // R52：末地存档槽（导出流程当前只覆盖 fantasy/natural，同 nether 边界）
}

export function createSaveBackup(worlds: BackupWorld[]): SaveBackup {
  return { format: SAVE_BACKUP_FORMAT, exportedAt: Date.now(), worlds };
}

export function parseSaveBackup(value: unknown, legacySlot: WorldSlot): BackupWorld[] | null {
  if (validateSaveData(value)) return [{ slot: legacySlot, data: value }];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.format !== SAVE_BACKUP_FORMAT || !Array.isArray(candidate.worlds) || candidate.worlds.length < 1 || candidate.worlds.length > 2) return null;

  const seen = new Set<WorldSlot>();
  const worlds: BackupWorld[] = [];
  for (const entry of candidate.worlds) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const item = entry as Record<string, unknown>;
    if ((item.slot !== 'fantasy' && item.slot !== 'natural') || seen.has(item.slot)) return null;
    if (!validateSaveData(item.data) || !styleMatchesSlot(item.data, item.slot)) return null;
    seen.add(item.slot);
    worlds.push({ slot: item.slot, data: item.data });
  }
  return worlds;
}
