/* 我的世界 — 网页版
 * 酿造台（D62）：3 个瓶位 + 材料格 + 燃料格，官方 20 秒 / 400 tick 一次酿造。
 *
 * 官方依据（minecraft.wiki，D62 抓取，见 docs/minecraft-alignment.md 参考段）：
 *   /w/Brewing —— 水瓶 + 下界疣 = 粗制的药水；粗制 + 材料 = 效果药水
 *     （糖→迅捷、闪烁的西瓜片→治疗、恶魂之泪→再生、烈焰粉→力量、蜘蛛眼→剧毒）；
 *     任意药水 + 火药 = 对应喷溅药水；单次酿造 20 秒（400 tick）。
 *   /w/Brewing_Stand —— 燃料为烈焰粉，1 份 = 20 次酿造；燃料在**开始**酿造时消耗。
 *
 * 本项目边界（无下界维度，材料来源按项目已有物品替代，已写入 alignment）：
 *   - 下界疣 / 烈焰粉：女巫掉落（官方女巫不掉；本项目没有下界要塞，作为唯一稳定来源）；
 *   - 闪烁的西瓜片 → 西瓜片；恶魂之泪 → 金胡萝卜；蜘蛛眼 → 腐肉（沿用旧工作台配方的替代关系）。
 *
 * 状态按方块坐标存储（Map "x,y,z" → { b[3], i, f, uses, prog }），随存档 brews 字段持久化；
 * 界面关闭后继续酿造（与熔炉同语义）。面板 DOM 动态创建，复用 chest.ts 的格子工具。
 */
import { IT_BLAZE_POWDER } from './blocks';
import {
  BOTTLE_ITEMS, BREW_FUEL_USES, BREW_RECIPES, BREW_SECONDS, brewActiveSlots, brewResultOf, isBrewIngredient,
} from './brew_rules';
import { T } from './config';
import { achvBrewer } from './achievements';
import { slots, updateHeld, updateHotbar } from './inventory';
import { iconFor } from './creative';
import { keys, player } from './player';
import { _setMouseL, _setMouseR, lockPointer, releaseGameInput } from './input';
import { markSaveDirty, serializeBrews, deserializeBrews } from './savedata';
import { sndBrewDone, sndClick } from './audio';
import { drawStack, makeCell, mergeInto } from './chest';
import { spawnBrewParticles, spawnDrop } from './fx';
import type { BrewSave, ItemStack } from './types';

export {
  BOTTLE_ITEMS, BREW_FUEL_USES, BREW_RECIPES, BREW_SECONDS, brewResultOf, isBrewIngredient,
};
/** 该材料能作用于这批瓶位（包装 brew_rules 的纯函数，接受 BrewSave）。 */
export function brewActiveSlotsOf(st: BrewSave): number[] {
  return brewActiveSlots(st.b, st.i ? st.i.type : null);
}

/* ============================================================
   状态存储
============================================================ */
export const brewState = new Map<string, BrewSave>();
const bkeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

export function getBrew(x: number, y: number, z: number): BrewSave {
  const k = bkeyOf(x, y, z);
  let st = brewState.get(k);
  if (!st) {
    st = { b: [null, null, null], i: null, f: null, uses: 0, prog: 0 };
    brewState.set(k, st);
    markSaveDirty();
  }
  return st;
}

export function deleteBrewRecord(x: number, y: number, z: number) {
  if (brewState.delete(bkeyOf(x, y, z))) markSaveDirty();
}

/** 破坏酿造台：内容物散落 + 删除记录（方块本体走通用 drop 路径）。 */
export function dropBrewContents(x: number, y: number, z: number) {
  const k = bkeyOf(x, y, z);
  const st = brewState.get(k);
  if (!st) return;
  const all = [...st.b, st.i, st.f];
  for (const s of all) {
    if (!s) continue;
    for (let i = 0; i < s.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, s.type, 0, 0, 0.6);
  }
  brewState.delete(k);
  markSaveDirty();
}

/* ============================================================
   酿造 tick（20 秒 / 次；燃料在开始时消耗）
============================================================ */
/** 推进所有酿造台。返回是否有可见状态变化（供面板重绘）；只有离散事件（取燃料/出瓶/中断）才标记存档脏。 */
export function updateBrews(dt: number): boolean {
  let changed = false, dirty = false;
  for (const [bk, st] of brewState) {
    const active = brewActiveSlotsOf(st);
    if (active.length === 0) {
      if (st.prog !== 0) { st.prog = 0; changed = true; dirty = true; }
      continue;
    }
    // 燃料：剩余次数不足时从燃料格取 1 份烈焰粉（官方在开始酿造时消耗）
    if (st.uses <= 0) {
      if (st.f && st.f.type === IT_BLAZE_POWDER && st.f.count > 0) {
        st.f.count--;
        if (st.f.count <= 0) st.f = null;
        st.uses = BREW_FUEL_USES;
        changed = true; dirty = true;
      } else {
        if (st.prog !== 0) { st.prog = 0; changed = true; dirty = true; }
        continue;
      }
    }
    st.prog += dt;
    changed = true;
    if (st.prog >= BREW_SECONDS) {
      st.prog = 0;
      achvBrewer(); // R8-A D225 酿造师（首次酿造成功）
      for (const k of active) {
        const s = st.b[k];
        if (!s) continue;
        const to = brewResultOf(s.type, st.i!.type);
        if (to === null) continue;
        s.type = to;
        s.dur = undefined;
        s.ench = undefined;
      }
      if (st.i) {
        st.i.count--;
        if (st.i.count <= 0) st.i = null;
      }
      st.uses = Math.max(0, st.uses - 1);
      dirty = true;
      // R19 酿造完成反馈（官方 Brewing_Stand）：台顶紫色粒子上冒 + 短促上扬双音。
      // 坐标从状态 Map 的键解析（方块坐标）；无音频设备 / 无渲染时两条路径各自静默降级。
      const parts = bk.split(',');
      const bx = +parts[0], by = +parts[1], bz = +parts[2];
      if (Number.isFinite(bx) && Number.isFinite(by) && Number.isFinite(bz)) {
        sndBrewDone({ x: bx + 0.5, y: by + 1, z: bz + 0.5 });
        spawnBrewParticles(bx + 0.5, by + 0.9, bz + 0.5);
      }
    }
  }
  if (dirty) markSaveDirty();
  return changed;
}

/* —— 存档序列化 / 恢复（save.ts 经全局钩子调用，避免循环导入）—— */
export function serializeBrewMap() { return serializeBrews(brewState); }
export function restoreBrews(obj: unknown) {
  const m = deserializeBrews(obj);
  brewState.clear();
  for (const [k, st] of m) brewState.set(k, st);
}
globalThis.__brewSerializer = serializeBrewMap;
globalThis.__brewRestorer = restoreBrews;

/* ============================================================
   界面（动态 DOM，样式与熔炉面板一致）
============================================================ */
const panel = document.createElement('div');
panel.id = 'brewPanel';
panel.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:10px;padding:16px 20px;background:rgba(16,18,26,0.93);border:2px solid #565a6e;border-radius:8px;pointer-events:auto;z-index:21;max-height:86vh;overflow:auto;';
const titleEl = document.createElement('div');
titleEl.className = 'invTitle';
titleEl.style.cssText = 'color:#fff;font-size:15px;font-weight:700;letter-spacing:3px;';
panel.appendChild(titleEl);

// 上排：材料格 → 进度箭头 → 燃料格
const topRow = document.createElement('div');
topRow.style.cssText = 'display:flex;align-items:center;gap:12px;';
panel.appendChild(topRow);
const ingCell = makeCell(topRow);
const arrowCv = document.createElement('canvas');
arrowCv.width = 64; arrowCv.height = 32;
arrowCv.style.cssText = 'width:64px;height:32px;image-rendering:pixelated;';
topRow.appendChild(arrowCv);
const fuelCell = makeCell(topRow);

// 下排：3 个瓶位
const bottleRow = document.createElement('div');
bottleRow.style.cssText = 'display:flex;align-items:center;gap:10px;';
panel.appendChild(bottleRow);
const bottleCells = [makeCell(bottleRow), makeCell(bottleRow), makeCell(bottleRow)];

const fuelText = document.createElement('div');
fuelText.className = 'invHint';
fuelText.style.cssText = 'color:#c8a060;font-size:12px;';
panel.appendChild(fuelText);

const invRowEl = document.createElement('div');
invRowEl.style.cssText = 'display:grid;grid-template-columns:repeat(9,54px);gap:4px;margin-top:4px;';
panel.appendChild(invRowEl);
const hintEl = document.createElement('div');
hintEl.className = 'invHint';
hintEl.style.cssText = 'color:#9a9aa8;font-size:12px;';
panel.appendChild(hintEl);
document.body.appendChild(panel);

const cursorCv = document.createElement('canvas');
cursorCv.width = 40; cursorCv.height = 40;
cursorCv.style.cssText = 'position:fixed;width:40px;height:40px;pointer-events:none;z-index:60;image-rendering:pixelated;display:none;';
document.body.appendChild(cursorCv);

export let brewingOpen = false;
let curBrew: BrewSave | null = null;
let cursorStack: ItemStack | null = null;
let lastDrawAt = 0;
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => cursorStack ? { type: cursorStack.type, count: cursorStack.count } : null);
const hotCells: ReturnType<typeof makeCell>[] = [];
for (let i = 0; i < 9; i++) hotCells.push(makeCell(invRowEl));

function redraw() {
  if (!curBrew) return;
  drawStack(ingCell.cv, ingCell.cnt, curBrew.i);
  drawStack(fuelCell.cv, fuelCell.cnt, curBrew.f);
  for (let i = 0; i < 3; i++) drawStack(bottleCells[i].cv, bottleCells[i].cnt, curBrew.b[i] ?? null);
  for (let i = 0; i < 9; i++) drawStack(hotCells[i].cv, hotCells[i].cnt, slots[i]);
  // 进度箭头（灰底 + 白色填充按酿造进度）
  const g = arrowCv.getContext('2d');
  if (!g) throw new Error('2D canvas is required for the brewing progress indicator');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 64, 32);
  const path = () => {
    g.beginPath();
    g.moveTo(4, 12); g.lineTo(40, 12); g.lineTo(40, 5); g.lineTo(60, 16); g.lineTo(40, 27); g.lineTo(40, 20); g.lineTo(4, 20); g.closePath();
  };
  g.fillStyle = '#3a3a46';
  path(); g.fill();
  const p = Math.max(0, Math.min(1, curBrew.prog / BREW_SECONDS));
  if (p > 0) {
    g.save(); path(); g.clip();
    g.fillStyle = '#e8e8f0';
    g.fillRect(0, 0, 4 + 56 * p, 32);
    g.restore();
  }
  const active = brewActiveSlotsOf(curBrew);
  fuelText.textContent = `${T('brewFuel')} ${curBrew.uses}${active.length ? '' : ' · ' + T('brewIdle')}`;
  drawCursor();
}

function drawCursor() {
  const g = cursorCv.getContext('2d');
  if (!g) throw new Error('2D canvas is required for the brewing cursor');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 40, 40);
  if (cursorStack) {
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(cursorStack.type, cursorStack.tint), -4, -4, 48, 48); // R86 染色皮革
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.fillText(String(cursorStack.count), 22, 38);
    cursorCv.style.display = 'block';
  } else cursorCv.style.display = 'none';
}
document.addEventListener('mousemove', (e) => {
  if (!brewingOpen) return;
  cursorCv.style.left = (e.clientX - 16) + 'px';
  cursorCv.style.top = (e.clientY - 16) + 'px';
});

/** 通用取放：accept 过滤该格允许放入的物品（null = 不限）。 */
function slotClick(get: () => ItemStack | null, set: (v: ItemStack | null) => void, accept?: (type: number) => boolean) {
  const cur = get();
  if (cursorStack && accept && !accept(cursorStack.type)) return;
  if (cur && cursorStack && cur.type === cursorStack.type) {
    const rest = mergeInto(cur, cursorStack);
    set(cur);
    cursorStack = rest;
  } else {
    set(cursorStack);
    cursorStack = cur || null;
  }
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMoveHotbar(i: number) {
  const s = slots[i];
  if (!s || !curBrew) return;
  if (BOTTLE_ITEMS.has(s.type)) {
    const k = curBrew.b.findIndex(v => !v);
    if (k >= 0) { curBrew.b[k] = s; slots[i] = null; }
  } else if (s.type === IT_BLAZE_POWDER) {
    if (!curBrew.f) { curBrew.f = s; slots[i] = null; }
    else if (curBrew.f.type === s.type) slots[i] = mergeInto(curBrew.f, s);
  } else if (isBrewIngredient(s.type)) {
    if (!curBrew.i) { curBrew.i = s; slots[i] = null; }
    else if (curBrew.i.type === s.type) slots[i] = mergeInto(curBrew.i, s);
  }
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMoveToHotbar(get: () => ItemStack | null, set: (v: ItemStack | null) => void) {
  const s = get();
  if (!s) return;
  let left = s.count;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const d = slots[i];
    if (d && d.type === s.type && d.count < 64) {
      const move = Math.min(64 - d.count, left);
      d.count += move; left -= move;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i]) continue;
    slots[i] = { type: s.type, count: left, dur: s.dur, ench: s.ench };
    left = 0;
  }
  set(left > 0 ? { ...s, count: left } : null);
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}

ingCell.el.addEventListener('click', (e) => {
  const st = curBrew;
  if (!st) return;
  if (e.shiftKey) quickMoveToHotbar(() => st.i, v => st.i = v);
  else slotClick(() => st.i, v => st.i = v, isBrewIngredient);
});
fuelCell.el.addEventListener('click', (e) => {
  const st = curBrew;
  if (!st) return;
  if (e.shiftKey) quickMoveToHotbar(() => st.f, v => st.f = v);
  else slotClick(() => st.f, v => st.f = v, t => t === IT_BLAZE_POWDER);
});
for (let k = 0; k < 3; k++) {
  const cell = bottleCells[k];
  cell.el.addEventListener('click', (e) => {
    const st = curBrew;
    if (!st) return;
    if (e.shiftKey) quickMoveToHotbar(() => st.b[k] ?? null, v => st.b[k] = v);
    else slotClick(() => st.b[k] ?? null, v => st.b[k] = v, t => BOTTLE_ITEMS.has(t));
  });
}
for (let i = 0; i < 9; i++) {
  hotCells[i].el.addEventListener('click', (e) => {
    if (!curBrew) return;
    if (e.shiftKey) quickMoveHotbar(i);
    else slotClick(() => slots[i], v => slots[i] = v);
  });
  hotCells[i].el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hotCells[i].el.click(); } });
}

export function openBrewing(x: number, y: number, z: number) {
  if (brewingOpen) return;
  curBrew = getBrew(x, y, z);
  brewingOpen = true;
  globalThis.__brewOpen = true;
  titleEl.textContent = T('brewTitle');
  hintEl.textContent = T('brewHint');
  panel.style.display = 'flex';
  releaseGameInput(false);
  _setMouseR(false); _setMouseL(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  redraw();
}
export function closeBrewing(backToPause = false) {
  if (!brewingOpen) return;
  brewingOpen = false;
  globalThis.__brewOpen = false;
  if (cursorStack) {
    let s: ItemStack | null = cursorStack;
    if (curBrew) {
      if (!curBrew.i) { curBrew.i = s; s = null; }
      else if (!curBrew.f) { curBrew.f = s; s = null; }
    }
    if (s && s.count > 0) for (let i = 0; i < 9 && s; i++) if (!slots[i]) { slots[i] = s; s = null; }
    if (s && s.count > 0) for (let i = 0; i < s.count; i++) spawnDrop(player.pos.x, player.pos.y + 0.5, player.pos.z, s.type, 0, 0, 0.5);
    cursorStack = null;
  }
  curBrew = null;
  panel.style.display = 'none';
  drawCursor();
  markSaveDirty();
  if (backToPause) {
    const ov = document.getElementById('overlay');
    if (ov) ov.style.display = 'flex';
  } else lockPointer();
}
document.addEventListener('keydown', (e) => {
  if (!brewingOpen) return;
  const code = e.code;
  if (code === 'KeyE' || code === 'Escape') { e.preventDefault(); closeBrewing(); }
});

/* —— 面板刷新（主循环按 10Hz 调用，仅在打开时）—— */
export function refreshBrewPanel(now = performance.now()) {
  if (!brewingOpen) return;
  if (now - lastDrawAt < 100) return;
  lastDrawAt = now;
  redraw();
}

/* ============================================================
   测试钩子
============================================================ */
export function brewOpenForTest(x: number, y: number, z: number) { closeBrewing(); openBrewing(x, y, z); }
export function brewStateSnapshot(x: number, y: number, z: number) {
  const st = getBrew(x, y, z);
  return {
    bottles: st.b.map(s => s ? { type: s.type, count: s.count } : null),
    ing: st.i ? { type: st.i.type, count: st.i.count } : null,
    fuel: st.f ? { type: st.f.type, count: st.f.count } : null,
    uses: st.uses,
    prog: st.prog,
    active: brewActiveSlotsOf(st).length,
  };
}
/** 测试：清空所有酿造台状态（隔离用例）。 */
export function resetBrews(): void { brewState.clear(); }
