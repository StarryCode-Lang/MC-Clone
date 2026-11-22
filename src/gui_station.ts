/* 我的世界 — 网页版
 * 工作格（铁砧 / 砂轮 / 锻造台）共用的「物品进/出快捷栏」逻辑。
 *
 * 背景：铁砧、砂轮、锻造台三块界面不做鼠标手持堆，点击输入格 = 放入当前选中的快捷栏格 /
 * 取回到快捷栏；关闭界面时强制回收。六个函数的实现此前在三处逐字重复（docs/remaining-issues.md
 * 2.3），语义完全一致（锻造台多一格，其余逐行相同），故抽成本工厂。
 *
 * 依赖注入而非直接 import：这些界面在 node 契约里以桩模块替换 inventory/creative/input 等
 * （见 test/contracts/smithing.ts 的 uiStubs —— 桩只按「引用方路径」生效），本模块若直接
 * import inventory 会把浏览器重依赖（three/atlas）拉进 node 打包。因此快捷栏数组、选中格、
 * 掉落生成与重绘全部由调用方传入，本模块保持零运行时依赖（只有类型）。
 *
 * 语义（与重构前 anvil.ts 的六个函数逐条一致）：
 *  - givePlayer：先当前选中格，再按 0..8 找空位；都满 → false。
 *  - dropAtFeet：按 count 逐个 spawnDrop（不保留耐久/附魔，与附魔台 returnItem 既有边界一致）；
 *    界面未打开（pos 为 null）时落在 0,0,0。
 *  - takeBack：进快捷栏，放不下留在格内（光标序列化钩子保证不丢）。
 *  - clearSlotToHotbar：关闭界面时的强制回收，放不下掉在脚下。
 *  - putSelected：整堆移入输入格并清空当前选中格。
 *  - slotClick：有则取回、否则放入，最后重绘。
 */
import type { ItemStack } from './types';

export interface StationPos { x: number; y: number; z: number }

export interface StationIoOptions {
  /** 输入格数量（铁砧/砂轮 2、锻造台 3）。 */
  slotCount: number;
  /** 读输入格（越界由调用方的 slotRef/slotSet 负责映射）。 */
  getSlot(slot: number): ItemStack | null;
  /** 写输入格。 */
  setSlot(slot: number, v: ItemStack | null): void;
  /** 快捷栏实时数组的 getter（9 格，直接读写，不拷贝）。必须是惰性 getter：
   *  这些界面模块会被拉进 node 契约的打包图，inventory↔creative 存在循环依赖，
   *  顶层直接取 `slots` 会在模块求值期触发 TDZ。 */
  getSlots(): Array<ItemStack | null>;
  /** 当前选中的快捷栏格（每次调用现取，保证界面上切换选中格后生效）。 */
  getSelIdx(): number;
  /** 方块坐标；界面未打开时返回 null（掉落退化到原点）。 */
  pos(): StationPos | null;
  updateHotbar(): void;
  updateHeld(): void;
  markSaveDirty(): void;
  /** 掉落实体生成（fx.spawnDrop）；hold 固定 0.5，与重构前一致。dropWhenFull=false 时不需要。 */
  spawnDrop?(x: number, y: number, z: number, type: number, vx: number, vy: number, vz: number, hold?: number): void;
  /** 关闭回收时快捷栏放不下是否掉在脚下（默认 true = 铁砧/砂轮语义）；
   *  false = 留在格内（锻造台既有语义，靠光标序列化钩子落档）。 */
  dropWhenFull?: boolean;
  /** 界面重绘（各模块的 draw()）。 */
  redraw(): void;
}

export interface StationIo {
  /** 进快捷栏：先当前选中格，再 0..8 找空；失败返回 false。 */
  givePlayer(st: ItemStack): boolean;
  /** 快捷栏放不下时掉在脚下。 */
  dropAtFeet(st: ItemStack): void;
  /** 点击输入格取回（放不下留在格内）。 */
  takeBack(slot: number): void;
  /** 关闭界面时的强制回收（放不下掉脚下）。 */
  clearSlotToHotbar(slot: number): void;
  /** 点击输入格放入（当前选中格整堆移入）。 */
  putSelected(slot: number): void;
  /** 输入格点击分派：有物品取回、空则放入，并重绘。 */
  slotClick(slot: number): void;
}

export function createStationIo(o: StationIoOptions): StationIo {
  const inRange = (slot: number): boolean => slot >= 0 && slot < o.slotCount;

  function givePlayer(st: ItemStack): boolean {
    const slots = o.getSlots();
    const sel = o.getSelIdx();
    if (!slots[sel]) { slots[sel] = st; return true; }
    for (let i = 0; i < 9; i++) if (!slots[i]) { slots[i] = st; return true; }
    return false;
  }

  function dropAtFeet(st: ItemStack): void {
    if (!o.spawnDrop) return; // dropWhenFull=false 的界面不会走到这里（见 clearSlotToHotbar）
    const p = o.pos();
    const x = p ? p.x + 0.5 : 0, y = p ? p.y + 1 : 0, z = p ? p.z + 0.5 : 0;
    for (let i = 0; i < st.count; i++) o.spawnDrop(x, y, z, st.type, 0, 0, 0.5);
  }

  function takeBack(slot: number): void {
    if (!inRange(slot)) return;
    const cur = o.getSlot(slot);
    if (!cur) return;
    if (givePlayer(cur)) o.setSlot(slot, null);
    o.updateHotbar(); o.updateHeld(); o.markSaveDirty();
  }

  function clearSlotToHotbar(slot: number): void {
    if (!inRange(slot)) return;
    const cur = o.getSlot(slot);
    if (!cur) return;
    if (givePlayer(cur)) { o.setSlot(slot, null); return; }
    if (o.dropWhenFull === false) return; // 留在格内，等光标序列化钩子落档
    dropAtFeet(cur);
    o.setSlot(slot, null);
  }

  function putSelected(slot: number): void {
    if (!inRange(slot)) return;
    const slots = o.getSlots();
    const sel = o.getSelIdx();
    const s = slots[sel];
    if (!s) return;
    o.setSlot(slot, s);
    slots[sel] = null;
    o.updateHotbar(); o.updateHeld(); o.markSaveDirty();
  }

  function slotClick(slot: number): void {
    if (!inRange(slot)) return;
    if (o.getSlot(slot)) takeBack(slot);
    else putSelected(slot);
    o.redraw();
  }

  return { givePlayer, dropAtFeet, takeBack, clearSlotToHotbar, putSelected, slotClick };
}
