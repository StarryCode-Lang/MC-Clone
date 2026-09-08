import { IT_STICK, IT_WHEAT, IT_BREAD, IT_STRING, IT_ARROW, IT_FLINT, IT_BOOK, IT_GLOWSTONE_DUST, GLOWSTONE, BOOKSHELF, STONE, IT_PICK_D, IT_PICK_G, IT_SWORD_D, IT_SWORD_G, IT_AXE_D, IT_SHOVEL_D } from './blocks';
/* 我的世界 — 网页版
 * 合成系统（配方列表 UI）：按背包内容实时列出可合成配方，点击即合成
 * E 键在生存模式打开（创造模式 E 仍是物品库）。
 * 冶炼类（铁矿→铁锭 / 沙→玻璃等）已迁移至熔炉（furnace.ts，右键方块打开）；
 * 此处保留 铁块⇄铁锭 双向配方作为旧档兼容（旧简化配方产出的铁块可分解为锭）。
 */
import { T } from './config';
import { BED, CHEST, COBBLE, COPPER_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK, FURNACE, GOLD_BLOCK, IRON_BLOCK, IT_AXE_G, IT_AXE_I, IT_BOW, IT_COAL, IT_COPPER_INGOT, IT_DIAMOND, IT_EMERALD, IT_FEATHER, IT_GOLD_INGOT, IT_IRON_INGOT, IT_PICK_I, IT_PICK_S, IT_PICK_W, IT_SHEARS, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, LOG, nameOf, PLANKS, STONE_BRICKS, TORCH, WOOL_WHITE } from './blocks';
import { slots, updateHeld, updateHotbar, selIdx } from './inventory';
import { showToast, iconFor } from './creative';
import { keys } from './player';
import { _setMouseL, _setMouseR, lockPointer, overlayEl, releaseGameInput } from './input';
import { sndClick } from './audio';
import { markSaveDirty } from './savedata';
import { craftStacksAtomic } from './stack_ops';

/* —— 配方表：out 产出 / n 数量 / cost 消耗 [[物品,数量],...] —— */
export type RecipeCost = readonly [type: number, count: number];
export interface Recipe {
  out: number;
  n: number;
  cost: RecipeCost[];
}
export const RECIPES: Recipe[] = [
  { out: IT_STICK, n: 4, cost: [[PLANKS, 2]] },
  { out: IT_BREAD, n: 1, cost: [[IT_WHEAT, 3]] },
  { out: IT_ARROW, n: 4, cost: [[IT_FLINT, 1], [IT_STICK, 1], [IT_FEATHER, 1]] },
  { out: BOOKSHELF, n: 1, cost: [[PLANKS, 6], [IT_BOOK, 3]] },
  { out: GLOWSTONE, n: 1, cost: [[IT_GLOWSTONE_DUST, 4]] },
  { out: IT_PICK_D, n: 1, cost: [[IT_DIAMOND, 3], [IT_STICK, 2]] },
  { out: IT_PICK_G, n: 1, cost: [[IT_GOLD_INGOT, 3], [IT_STICK, 2]] },
  { out: IT_SWORD_D, n: 1, cost: [[IT_DIAMOND, 2], [IT_STICK, 1]] },
  { out: IT_SWORD_G, n: 1, cost: [[IT_GOLD_INGOT, 2], [IT_STICK, 1]] },
  { out: IT_AXE_D, n: 1, cost: [[IT_DIAMOND, 3], [IT_STICK, 2]] },
  { out: IT_SHOVEL_D, n: 1, cost: [[IT_DIAMOND, 1], [IT_STICK, 2]] },
  { out: PLANKS, n: 4, cost: [[LOG, 1]] },
  { out: TORCH, n: 4, cost: [[IT_COAL, 1], [IT_STICK, 1]] },
  { out: IT_SWORD_W, n: 1, cost: [[PLANKS, 2], [IT_STICK, 1]] },
  { out: IT_PICK_W, n: 1, cost: [[PLANKS, 3], [IT_STICK, 2]] },
  { out: IT_SWORD_S, n: 1, cost: [[COBBLE, 2], [IT_STICK, 1]] },
  { out: IT_PICK_S, n: 1, cost: [[COBBLE, 3], [IT_STICK, 2]] },
  { out: IT_SWORD_I, n: 1, cost: [[IT_IRON_INGOT, 2], [IT_STICK, 1]] }, 
  { out: IT_PICK_I, n: 1, cost: [[IT_IRON_INGOT, 3], [IT_STICK, 2]] },
  { out: IT_AXE_I, n: 1, cost: [[IT_IRON_INGOT, 3], [IT_STICK, 2]] },
  { out: IT_SHOVEL_I, n: 1, cost: [[IT_IRON_INGOT, 1], [IT_STICK, 2]] },
  { out: IRON_BLOCK, n: 1, cost: [[IT_IRON_INGOT, 9]] },            // 官方压缩配方：9 锭 → 铁块
  { out: IT_IRON_INGOT, n: 9, cost: [[IRON_BLOCK, 1]] },           
  { out: GOLD_BLOCK, n: 1, cost: [[IT_GOLD_INGOT, 9]] },            // 官方压缩配方：9 金锭 ⇄ 金块（双向）
  { out: IT_GOLD_INGOT, n: 9, cost: [[GOLD_BLOCK, 1]] },
  { out: DIAMOND_BLOCK, n: 1, cost: [[IT_DIAMOND, 9]] },            // 9 钻石 ⇄ 钻石块（双向）
  { out: IT_DIAMOND, n: 9, cost: [[DIAMOND_BLOCK, 1]] },
  { out: COPPER_BLOCK, n: 1, cost: [[IT_COPPER_INGOT, 9]] },        // 9 铜锭 ⇄ 铜块（双向）
  { out: IT_COPPER_INGOT, n: 9, cost: [[COPPER_BLOCK, 1]] },
  { out: EMERALD_BLOCK, n: 1, cost: [[IT_EMERALD, 9]] },            // 9 绿宝石 ⇄ 绿宝石块（双向）
  { out: IT_EMERALD, n: 9, cost: [[EMERALD_BLOCK, 1]] },
  { out: IT_SHOVEL_W, n: 1, cost: [[PLANKS, 1], [IT_STICK, 2]] },                 
  { out: IT_SHOVEL_S, n: 1, cost: [[COBBLE, 1], [IT_STICK, 2]] },    
  { out: IT_SHOVEL_G, n: 1, cost: [[IT_GOLD_INGOT, 1], [IT_STICK, 2]] },
  { out: IT_AXE_G, n: 1, cost: [[IT_GOLD_INGOT, 3], [IT_STICK, 2]] },   
  { out: IT_SHEARS, n: 1, cost: [[IT_IRON_INGOT, 2]] },            
  { out: FURNACE, n: 1, cost: [[COBBLE, 8]] },                      // 熔炉：圆石×8（官方配方）
  { out: CHEST, n: 1, cost: [[PLANKS, 8]] },
  { out: BED, n: 1, cost: [[WOOL_WHITE, 3], [PLANKS, 3]] },
  { out: STONE_BRICKS, n: 4, cost: [[STONE, 4]] },
  { out: IT_BOW, n: 1, cost: [[IT_STICK, 3], [IT_STRING, 3]] },
];

const panel = document.getElementById('craftPanel') as HTMLElement;
const listEl = document.getElementById('craftList') as HTMLElement;
if (!panel || !listEl) throw new Error('Missing crafting UI elements');
export let isCraftOpen = false;

/* —— 背包物品计数 —— */
function countOf(type: number): number {
  let n = 0;
  for (const s of slots) if (s && s.type === type) n += s.count;
  return n;
}
function craft(r: Recipe): void {
  if (!craftStacksAtomic(slots, r.cost, r.out, r.n)) { showToast(T('craftNo')); return; }
  showToast(T('craftMake').replace('{0}', nameOf(r.out)));
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld();
  rebuild();
}
function rebuild(): void {
  listEl.innerHTML = '';
  for (const r of RECIPES) {
    const ok = r.cost.every(([t, q]) => countOf(t) >= q);
    const row = document.createElement('div');
    row.className = 'craftRow' + (ok ? '' : ' no');
    row.setAttribute('role', 'button'); row.tabIndex = ok ? 0 : -1;
    const cv = document.createElement('canvas');
    cv.width = 48; cv.height = 48;
    const g = cv.getContext('2d');
    if (!g) continue;
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(r.out), 0, 0);
    row.appendChild(cv);
    const nm = document.createElement('span');
    nm.className = 'cName';
    nm.textContent = nameOf(r.out) + (r.n > 1 ? ' ×' + r.n : '');
    row.appendChild(nm);
    const cost = document.createElement('span');
    cost.className = 'cCost';
    cost.textContent = r.cost.map(([t, q]) => nameOf(t) + '×' + q).join(' + ');
    row.appendChild(cost);
    if (ok) {
      row.setAttribute('aria-label', nameOf(r.out) + (r.n > 1 ? ' ×' + r.n : ''));
      row.addEventListener('click', () => craft(r));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); craft(r); } });
    }
    listEl.appendChild(row);
  }
}
export function openCrafting() {
  if (isCraftOpen) return;
  isCraftOpen = true;
  releaseGameInput(false);
  rebuild();
  panel.classList.add('open');
  for (const k in keys) keys[k] = false;
  _setMouseR(false); _setMouseL(false);
}
export function closeCrafting(backToPause = false) {
  if (!isCraftOpen) return;
  isCraftOpen = false;
  panel.classList.remove('open');
  if (backToPause) overlayEl.style.display = 'flex';
  else {
    lockPointer();
  }
}
