/* 自动化调试面初始化。
 * debug_surface.ts 只定义接口；这里集中绑定运行时对象，避免主循环承担测试桥接依赖。
 */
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
import { installGameDebugSurface } from './debug_surface';
import { executeCommand } from './commands';

export function installDefaultDebugSurface(): void {
  installGameDebugSurface({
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
  });
}
