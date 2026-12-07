/* 为自动化和诊断集中挂载运行时接口。 */
import { creative, dayTime, flying } from './config';
import { beginBlockBatch, chunks, endBlockBatch, getBlock, setBlock } from './world';
import { heightAt } from './worldgen';
import { getLightRaw } from './lighting';
import { keys, player } from './player';
import { camera } from './render';
import { raycast } from './targeting';
import { breakBlock, camDir, tryPlace } from './interaction';
import { addItem, selectSlot, slots, selIdx, totalItems } from './inventory';
import { closeInventory, openInventory, setCreative, showToast } from './creative';
import { getFurnace, updateFurnaces } from './furnace';
import { updateFluid } from './fluid';
import { restoreMobs, serializeMobs } from './entities';
import { executeCommand } from './commands';

export function installDefaultDebugSurface(): void {
  window.GAME = {
    player, keys, slots, selIdx, getBlock, setBlock, heightAt,
    chunkCount: () => chunks.size,
    breakBlock, tryPlace, selectSlot: (i: number) => selectSlot(i), addItem, totalItems,
    raycast, camDir, camera, setCreative, openInventory, closeInventory, showToast,
    getLightRaw, getFurnace, updateFurnaces, updateFluid, serializeMobs, restoreMobs,
    get creative() { return creative; },
    get flying() { return flying; },
    get dayTime() { return dayTime; },
    command: (cmd: string) => executeCommand(cmd),
    beginBatch: () => beginBlockBatch(),
    endBatch: () => endBlockBatch(),
  };
}
