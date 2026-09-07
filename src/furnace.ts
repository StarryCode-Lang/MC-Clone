import { IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER } from './blocks';
/* 我的世界 — 网页版
 * 熔炉容器：输入 / 燃料 / 产出 三格 + 进度箭头与火焰余量，实时熔炼。
 * 主循环每帧 tick（updateFurnaces），界面关闭同样继续冶炼；状态按方块坐标存储
 * （Map "x,y,z" → { i, f, o, prog, burn, burnMax }），由存档系统持久化（save ver 2 新增 furnaces 字段）。
 * 面板 DOM 动态创建（复用 chest.ts 的格子/堆叠/绘制工具，样式与箱子面板一致，避免改 index.html）。
 * 简化说明：燃烧不改变方块外观（无点亮贴图）；产出格只取不放。
 */
import { T } from './config';
import { COBBLE, COPPER_ORE, GLASS, GOLD_ORE, IRON_ORE, IT_BEEF_RAW, IT_COD, IT_COD_COOKED, IT_COAL, IT_COPPER_INGOT, IT_GOLD_INGOT, IT_IRON_INGOT, IT_PORK_RAW, IT_PORKCHOP, IT_STEAK, IT_STICK, LOG, PLANKS, SAND, STONE } from './blocks';
import { slots, updateHeld, updateHotbar } from './inventory';
import { iconFor } from './creative';
import { keys, player } from './player';
import { _setMouseL, _setMouseR, lockPointer } from './input';
import { markSaveDirty, serializeFurnaces, deserializeFurnaces } from './savedata';
import { sndClick } from './audio';
import { spawnDrop } from './fx';
import { drawStack, makeCell, mergeInto } from './chest';


/* ============================================================
   熔炼配方 / 燃料表
============================================================ */
export const SMELT_SECONDS = 10; // 单件熔炼时长（秒，约官方值）
/* —— 熔炼配方：输入 → 产出（官方炉方；钻石/绿宝石矿直接掉宝石，不入炉）—— */
const SMELTS = new Map([
  [IT_RAW_IRON, IT_IRON_INGOT], [IT_RAW_GOLD, IT_GOLD_INGOT], [IT_RAW_COPPER, IT_COPPER_INGOT],
  [IRON_ORE, IT_IRON_INGOT],    // 铁矿石 → 铁锭
  [GOLD_ORE, IT_GOLD_INGOT],    // 金矿石 → 金锭
  [COPPER_ORE, IT_COPPER_INGOT],// 铜矿石 → 铜锭
  [SAND, GLASS],              // 沙 → 玻璃
  [COBBLE, STONE],            // 圆石 → 石头
  [IT_PORK_RAW, IT_PORKCHOP], // 生猪排 → 熟猪排
  [IT_BEEF_RAW, IT_STEAK],    // 生牛肉 → 牛排
  [IT_COD, IT_COD_COOKED],    // 鳕鱼 → 烤鳕鱼
]);
/* —— 燃料热值（可熔炼件数，近似官方：煤 8 / 木板·原木 1.5 / 木棍 0.5）—— */
const FUELS = new Map([
  [IT_COAL, 8],
  [PLANKS, 1.5],
  [LOG, 1.5],
  [IT_STICK, 0.5],
]);
export function isSmeltable(type) { return SMELTS.has(type); }
export function isFuel(type) { return FUELS.has(type); }


/* ============================================================
   熔炉状态存储
============================================================ */
export const furnaceState = new Map(); // "x,y,z" → { i, f, o, prog, burn, burnMax }
const fkeyOf = (x, y, z) => x + ',' + y + ',' + z;
export function getFurnace(x, y, z) {
  const k = fkeyOf(x, y, z);
  let st = furnaceState.get(k);
  if (!st) {
    st = { i: null, f: null, o: null, prog: 0, burn: 0, burnMax: 1 };
    furnaceState.set(k, st);
    markSaveDirty();
  }
  return st;
}
/* —— 破坏熔炉：内容物散落 + 删除记录（方块本体由 B.drop 通用路径掉落）—— */
export function dropFurnaceContents(x, y, z) {
  const k = fkeyOf(x, y, z);
  const st = furnaceState.get(k);
  if (st) {
    for (const s of [st.i, st.f, st.o]) if (s) for (let i = 0; i < s.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, s.type, 0, 0, 0.6);
    furnaceState.delete(k);
    markSaveDirty();
  }
}
/* —— 创造模式破坏：只清记录不掉落（与箱子行为一致）—— */
export function deleteFurnaceRecord(x, y, z) {
  if (furnaceState.delete(fkeyOf(x, y, z))) markSaveDirty();
}
/* —— 实时熔炼 tick（主循环每帧调用；界面关闭同样继续）——
 * 返回本帧是否有状态变化（供测试断言）。 */
export function updateFurnaces(dt) {
  let changed = false;
  for (const st of furnaceState.values()) {
    if (!st.i && !st.f && st.burn <= 0 && st.prog <= 0) continue; // 空炉快速跳过
    const out = st.i ? SMELTS.get(st.i.type) : undefined;
    const canSmelt = out !== undefined && (!st.o || (st.o.type === out && st.o.count < 64));
    if (st.burn > 0) st.burn = Math.max(0, st.burn - dt);
    if (st.burn <= 0) {
      // 熄火：有可熔物且有燃料 → 点火并消耗 1 份燃料
      if (canSmelt && st.f && FUELS.has(st.f.type)) {
        st.burnMax = st.burn = FUELS.get(st.f.type) * SMELT_SECONDS;
        st.f.count--;
        if (st.f.count <= 0) st.f = null;
        changed = true;
      } else st.prog = 0;
    }
    if (st.burn > 0 && canSmelt) {
      st.prog += dt;
      if (st.prog >= SMELT_SECONDS) { // 一件出炉
        st.prog = 0;
        st.i.count--;
        if (st.i.count <= 0) st.i = null;
        if (st.o) st.o.count++; else st.o = { type: out, count: 1 };
        changed = true;
      }
    } else if (st.prog > 0) st.prog = Math.max(0, st.prog - dt * 2); // 无火回退
  }
  if (changed) markSaveDirty();
  if (furnaceOpen) redraw(); // 界面打开时实时刷新箭头/火焰/格子
  return changed;
}

/* —— 存档序列化 / 恢复（save.ts 经全局钩子调用，避免循环导入）—— */
export function serializeFurnaceMap() { return serializeFurnaces(furnaceState); }
export function restoreFurnaces(obj) {
  const m = deserializeFurnaces(obj);
  furnaceState.clear();
  for (const [k, st] of m) furnaceState.set(k, st);
}
(globalThis as any).__furnaceSerializer = serializeFurnaceMap;
(globalThis as any).__furnaceRestorer = restoreFurnaces;


/* ============================================================
   熔炉界面（动态 DOM，复用箱子面板样式）
============================================================ */
const panel = document.createElement('div');
panel.id = 'furnacePanel';
panel.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:10px;padding:16px 20px;background:rgba(16,18,26,0.93);border:2px solid #565a6e;border-radius:8px;pointer-events:auto;z-index:21;max-height:86vh;overflow:auto;';
const titleEl = document.createElement('div');
titleEl.className = 'invTitle';
titleEl.style.cssText = 'color:#fff;font-size:15px;font-weight:700;letter-spacing:3px;';
panel.appendChild(titleEl);

const smeltRow = document.createElement('div');
smeltRow.style.cssText = 'display:flex;align-items:center;gap:12px;';
panel.appendChild(smeltRow);
const inCell = makeCell(smeltRow);    // 输入格
const arrowCv = document.createElement('canvas');
arrowCv.width = 64; arrowCv.height = 32;
arrowCv.style.cssText = 'width:64px;height:32px;image-rendering:pixelated;';
smeltRow.appendChild(arrowCv);
const outCell = makeCell(smeltRow);   // 产出格（只取不放）
const fuelRow = document.createElement('div');
fuelRow.style.cssText = 'display:flex;align-items:center;gap:12px;margin-top:2px;';
panel.appendChild(fuelRow);
const flameCv = document.createElement('canvas');
flameCv.width = 28; flameCv.height = 28;
flameCv.style.cssText = 'width:28px;height:28px;image-rendering:pixelated;';
fuelRow.appendChild(flameCv);
const fuelCell = makeCell(fuelRow);   // 燃料格
const invRowEl = document.createElement('div');
invRowEl.style.cssText = 'display:grid;grid-template-columns:repeat(9,54px);gap:4px;margin-top:4px;';
panel.appendChild(invRowEl);
const hintEl = document.createElement('div');
hintEl.className = 'invHint';
hintEl.style.cssText = 'color:#9a9aa8;font-size:12px;';
panel.appendChild(hintEl);
document.body.appendChild(panel);

/* —— 鼠标手持堆光标（与箱子界面同款）—— */
const cursorCv = document.createElement('canvas');
cursorCv.width = 40; cursorCv.height = 40;
cursorCv.style.cssText = 'position:fixed;width:40px;height:40px;pointer-events:none;z-index:60;image-rendering:pixelated;display:none;';
document.body.appendChild(cursorCv);

export let furnaceOpen = false;
let curFurnace: any = null; // 当前打开熔炉的状态对象
let cursorStack: { type: number, count: number } | null = null; // 鼠标手持堆
const hotCells: any[] = [];
for (let i = 0; i < 9; i++) hotCells.push(makeCell(invRowEl));

function redraw() {
  if (!curFurnace) return;
  drawStack(inCell.cv, inCell.cnt, curFurnace.i);
  drawStack(fuelCell.cv, fuelCell.cnt, curFurnace.f);
  drawStack(outCell.cv, outCell.cnt, curFurnace.o);
  for (let i = 0; i < 9; i++) drawStack(hotCells[i].cv, hotCells[i].cnt, slots[i]);
  // 进度箭头（灰底 + 白色填充按熔炼进度）
  const g = arrowCv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 64, 32);
  g.fillStyle = '#3a3a46';
  g.beginPath();
  g.moveTo(4, 12); g.lineTo(40, 12); g.lineTo(40, 5); g.lineTo(60, 16); g.lineTo(40, 27); g.lineTo(40, 20); g.lineTo(4, 20); g.closePath();
  g.fill();
  const p = Math.max(0, Math.min(1, curFurnace.prog / SMELT_SECONDS));
  if (p > 0) {
    g.save();
    g.beginPath();
    g.moveTo(4, 12); g.lineTo(40, 12); g.lineTo(40, 5); g.lineTo(60, 16); g.lineTo(40, 27); g.lineTo(40, 20); g.lineTo(4, 20); g.closePath();
    g.clip();
    g.fillStyle = '#e8e8f0';
    g.fillRect(0, 0, 4 + 56 * p, 32);
    g.restore();
  }
  // 火焰余量（灰底 + 橙焰按燃烧剩余比例，自下而上）
  const f = flameCv.getContext('2d');
  f.setTransform(1, 0, 0, 1, 0, 0);
  f.clearRect(0, 0, 28, 28);
  f.fillStyle = '#3a3a46';
  f.fillRect(8, 4, 12, 22);
  const bf = curFurnace.burnMax > 0 ? Math.max(0, Math.min(1, curFurnace.burn / curFurnace.burnMax)) : 0;
  if (bf > 0) {
    f.fillStyle = '#e07818';
    const h = Math.round(20 * bf);
    f.fillRect(10, 24 - h, 8, h);
    f.fillStyle = '#ffce54';
    f.fillRect(12, 22 - Math.round(12 * bf), 4, Math.round(12 * bf));
  }
  drawCursor();
}
function drawCursor() {
  const g = cursorCv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 40, 40);
  if (cursorStack) {
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(cursorStack.type), -4, -4, 48, 48);
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.fillText(String(cursorStack.count), 22, 38);
    cursorCv.style.display = 'block';
  } else cursorCv.style.display = 'none';
}
document.addEventListener('mousemove', (e) => {
  if (!furnaceOpen) return;
  cursorCv.style.left = (e.clientX - 16) + 'px';
  cursorCv.style.top = (e.clientY - 16) + 'px';
});

/* —— 格子点击：输入/燃料格 = 通用取放（与箱子同规则）；产出格 = 只取不放 —— */
function slotClickSt(st, field) {
  const cur = st[field];
  if (cur && cursorStack && cur.type === cursorStack.type) {
    const rest = mergeInto(cur, cursorStack); // 同类合并：目标格保留合并后的堆，鼠标只留剩余
    st[field] = cur;
    cursorStack = rest;
  } else {
    st[field] = cursorStack;
    cursorStack = cur || null;
  }
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function outputClick(st) {
  if (!st.o) return;
  if (!cursorStack) { cursorStack = st.o; st.o = null; }
  else if (cursorStack.type === st.o.type && cursorStack.count < 64) {
    const move = Math.min(64 - cursorStack.count, st.o.count);
    cursorStack.count += move; st.o.count -= move;
    if (st.o.count <= 0) st.o = null;
  } else return;
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMoveHotbar(i) {
  // 快捷栏 → 熔炉：可熔物进输入格，燃料进燃料格
  const s = slots[i];
  if (!s || !curFurnace) return;
  const dst = SMELTS.has(s.type) ? 'i' : FUELS.has(s.type) ? 'f' : null;
  if (!dst) return;
  const t = curFurnace[dst];
  if (!t) { curFurnace[dst] = s; slots[i] = null; }
  else if (t.type === s.type) { const rest = mergeInto(t, s); slots[i] = rest; }
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMoveToHotbar(slotRef) {
  // 熔炉格 → 快捷栏（先并堆再找空位）
  const s = slotRef.get();
  if (!s) return;
  for (let j = 0; j < 9 && s.count > 0; j++) {
    const t = slots[j];
    if (t && t.type === s.type && t.count < 64) { const keep = mergeInto(t, s); if (!keep) break; }
  }
  if (s.count > 0) for (let j = 0; j < 9; j++) if (!slots[j]) { slots[j] = s; s.count = 0; break; }
  slotRef.set(s.count > 0 ? s : null);
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
inCell.el.addEventListener('click', (e) => {
  if (!curFurnace) return;
  if (e.shiftKey) quickMoveToHotbar({ get: () => curFurnace.i, set: v => curFurnace.i = v });
  else slotClickSt(curFurnace, 'i');
});
fuelCell.el.addEventListener('click', (e) => {
  if (!curFurnace) return;
  if (e.shiftKey) quickMoveToHotbar({ get: () => curFurnace.f, set: v => curFurnace.f = v });
  else slotClickSt(curFurnace, 'f');
});
outCell.el.addEventListener('click', (e) => {
  if (!curFurnace) return;
  if (e.shiftKey) quickMoveToHotbar({ get: () => curFurnace.o, set: v => curFurnace.o = v });
  else outputClick(curFurnace);
});
for (let i = 0; i < 9; i++) {
  hotCells[i].el.addEventListener('click', (e) => {
    if (!curFurnace) return;
    if (e.shiftKey) quickMoveHotbar(i); else slotClickSt(slots, i);
  });
}

/* —— 打开 / 关闭（与箱子面板同流程）—— */
export function openFurnace(x, y, z) {
  if (furnaceOpen) return;
  curFurnace = getFurnace(x, y, z);
  furnaceOpen = true;
  titleEl.textContent = T('furnaceTitle');
  hintEl.textContent = T('furnaceHint');
  panel.style.display = 'flex';
  _setMouseL(_setMouseR(false));
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  redraw();
}
export function closeFurnace(backToPause = false) {
  if (!furnaceOpen) return;
  furnaceOpen = false;
  // 手里没放回去的堆：先尝试放回输入/燃料格与快捷栏，否则就地掉落
  if (cursorStack) {
    let s = cursorStack;
    if (curFurnace) {
      if (!curFurnace.i) { curFurnace.i = s; s = null; }
      else if (!curFurnace.f) { curFurnace.f = s; s = null; }
    }
    if (s && s.count > 0) for (let i = 0; i < 9 && s; i++) if (!slots[i]) { slots[i] = s; s = null; }
    if (s && s.count > 0) for (let i = 0; i < s.count; i++) spawnDrop(player.pos.x, player.pos.y + 0.5, player.pos.z, s.type, 0, 0, 0.5);
    cursorStack = null;
  }
  curFurnace = null;
  panel.style.display = 'none';
  drawCursor();
  markSaveDirty();
  if (backToPause) {
    const ov = document.getElementById('overlay');
    if (ov) ov.style.display = 'flex';
  } else lockPointer();
}
/* —— E / Esc 关闭（input.ts 不感知熔炉面板，这里自行监听）—— */
document.addEventListener('keydown', (e) => {
  if (!furnaceOpen) return;
  const code = e.code;
  if (code === 'KeyE' || code === 'Escape') { e.preventDefault(); closeFurnace(); }
  else if (/^Digit[1-9]$/.test(code)) { /* 交由全局快捷栏切换处理 */ }
});
