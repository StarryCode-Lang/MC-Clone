import { IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER } from './blocks';
import { NETHERRACK, NETHER_BRICKS, CRACKED_NETHER_BRICKS, IT_NETHER_BRICK, BASALT, SMOOTH_BASALT } from './blocks'; // R83 下界炉方
import { IT_CHORUS_FRUIT, IT_POPPED_CHORUS_FRUIT } from './blocks'; // 第12波：紫颂果 → 爆裂紫颂果
/* 我的世界 — 网页版
 * 熔炉容器：输入 / 燃料 / 产出 三格 + 进度箭头与火焰余量，实时熔炼。
 * 主循环每帧 tick（updateFurnaces），界面关闭同样继续冶炼；状态按方块坐标存储
 * （Map "x,y,z" → { i, f, o, prog, burn, burnMax }），由存档系统持久化（save ver 2 新增 furnaces 字段）。
 * 面板 DOM 动态创建（复用 chest.ts 的格子/堆叠/绘制工具，样式与箱子面板一致，避免改 index.html）。
 * 燃烧中炉口发光并发出 13 级方块光（切换方块 ID，见 syncFurnaceLit）；产出格只取不放。
 */
import { T } from './config';
import { BOOKSHELF, CHEST, COBBLE, IT_SALMON, IT_SALMON_COOKED, COPPER_ORE, CRAFTING_TABLE, GLASS, GOLD_ORE, IRON_ORE, furnaceFrontDir, IT_BEEF_RAW, IT_BOW, IT_COD, IT_COD_COOKED, IT_COAL, IT_COPPER_INGOT, IT_CROSSBOW, IT_GOLD_INGOT, IT_HOE_W, IT_IRON_INGOT, IT_PICK_W, IT_PORK_RAW, IT_PORKCHOP, IT_RABBIT_COOKED, IT_RABBIT_RAW, IT_ROD, IT_SHOVEL_W, IT_SWORD_W, IT_STEAK, IT_STICK, LOG, PLANKS, SAND, STONE, IT_POTATO, IT_BAKED_POTATO, IT_MUTTON_RAW, IT_MUTTON_COOKED, IT_CHICKEN_RAW, IT_CHICKEN_COOKED, furnaceLitOf, furnaceUnlitOf, isFurnace, isLitFurnace, isSmoker, isBlastFurnace, COBBLED_DEEPSLATE, DEEPSLATE, RED_SANDSTONE, SMOOTH_RED_SANDSTONE, SPONGE, WET_SPONGE, IT_KELP, IT_DRIED_KELP, DRIED_KELP_BLOCK, IT_BAMBOO, BAMBOO_BLOCK, SCAFFOLDING } from './blocks'; // R85 海带/竹/干海带块
import { chunks, ckey, getBlock, setBlock } from './world';
import { slots, updateHeld, updateHotbar } from './inventory';
import { iconFor } from './creative';
import { keys, player } from './player';
import { _setMouseL, _setMouseR, lockPointer, releaseGameInput } from './input';
import { markSaveDirty, serializeFurnaces, deserializeFurnaces } from './savedata';
import { SND_RANGE, attenuationGain, setFurnaceCrackle, sndClick, sndFurnaceCrackle } from './audio';
import { emitFlame, emitSmoke, spawnDrop } from './fx';
import { drawStack, makeCell, mergeInto } from './chest';
import type { FurnaceSave, ItemStack } from './types';
import { transferStack } from './stack_ops';
import { addXp, smeltXp } from './experience';


/* ============================================================
   熔炼配方 / 燃料表
============================================================ */
export const SMELT_SECONDS = 10; // 单件熔炼时长（秒，约官方值）
/* —— 熔炼配方：输入 → 产出（官方炉方；钻石/绿宝石矿直接掉宝石，不入炉）—— */
const SMELTS = new Map<number, number>([
  [IT_RAW_IRON, IT_IRON_INGOT], [IT_RAW_GOLD, IT_GOLD_INGOT], [IT_RAW_COPPER, IT_COPPER_INGOT],
  [IRON_ORE, IT_IRON_INGOT],    // 铁矿石 → 铁锭
  [GOLD_ORE, IT_GOLD_INGOT],    // 金矿石 → 金锭
  [COPPER_ORE, IT_COPPER_INGOT],// 铜矿石 → 铜锭
  [617, 618], // R29：远古残骸 → 下界合金碎片（官方炉方；物品段 616+，勿用常量防循环导入）
  [SAND, GLASS],              // 沙 → 玻璃
  [COBBLE, STONE],            // 圆石 → 石头
  [COBBLED_DEEPSLATE, DEEPSLATE], // R81 官方炉方：深板岩圆石 → 深板岩（/w/Deepslate smelting）
  [RED_SANDSTONE, SMOOTH_RED_SANDSTONE], // R81 官方炉方：红砂岩 → 平滑红砂岩（/w/Red_Sandstone smelting）
  [WET_SPONGE, SPONGE], // R82 官方炉方：湿海绵 → 海绵（/w/Sponge smelting）
  [IT_KELP, IT_DRIED_KELP], // R85 官方炉方：海带 → 干海带（/w/Kelp smelting）
  [IT_CHORUS_FRUIT, IT_POPPED_CHORUS_FRUIT], // 第12波 官方炉方：紫颂果 → 爆裂紫颂果（/w/Popped_Chorus_Fruit）
  [NETHERRACK, IT_NETHER_BRICK], // R83 官方炉方：下界岩 → 下界砖
  [NETHER_BRICKS, CRACKED_NETHER_BRICKS], // R83 官方炉方：下界砖块 → 裂纹下界砖块
  [BASALT, SMOOTH_BASALT], // R83 官方炉方：玄武岩 → 平滑玄武岩
  [IT_PORK_RAW, IT_PORKCHOP], // 生猪排 → 熟猪排
  [IT_RABBIT_RAW, IT_RABBIT_COOKED], // D135：生兔肉 → 熟兔肉（官方）
  [IT_BEEF_RAW, IT_STEAK],    // 生牛肉 → 牛排
  [IT_COD, IT_COD_COOKED],    // 鳕鱼 → 烤鳕鱼
  [IT_SALMON, IT_SALMON_COOKED], // D193 生鲑鱼 → 熟鲑鱼（官方炉方）
  [IT_POTATO, IT_BAKED_POTATO], // 马铃薯 → 烤马铃薯（官方炉方）
  [IT_MUTTON_RAW, IT_MUTTON_COOKED],   // 生羊肉 → 熟羊肉
  [IT_CHICKEN_RAW, IT_CHICKEN_COOKED], // 生鸡肉 → 熟鸡肉
]);
/* —— 燃料热值（可熔炼件数，近似官方：煤 8 / 木板·原木 1.5 / 木棍 0.5）—— */
const FUELS = new Map<number, number>([
  [IT_COAL, 8],
  [PLANKS, 1.5],
  [LOG, 1.5],
  [IT_STICK, 0.5],
  // D128 官方燃料表补全：木质方块 1.5 / 木质工具 1（官方 minecraft.wiki/w/Furnace 物品燃烧表近似）
  [CRAFTING_TABLE, 1.5], [CHEST, 1.5], [BOOKSHELF, 1.5],
  [IT_BOW, 1.5], [IT_ROD, 1.5], [IT_CROSSBOW, 1.5],
  [IT_SWORD_W, 1], [IT_PICK_W, 1], [IT_SHOVEL_W, 1], [IT_HOE_W, 1],
  // R85 官方燃料：干海带块 20 件 / 竹块 1.5 / 竹子 0.5 / 脚手架 0.5
  [DRIED_KELP_BLOCK, 20], [BAMBOO_BLOCK, 1.5], [IT_BAMBOO, 0.5], [SCAFFOLDING, 0.5],
]);
/** 第15波高炉：官方只熔矿石/金属（本项目 SMELTS 内的矿石/生金属/远古残骸子集）。 */
const BLAST_INPUTS: ReadonlySet<number> = new Set([IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IRON_ORE, GOLD_ORE, COPPER_ORE, 617]);
export function isSmeltable(type: number) { return SMELTS.has(type); }
export function isFuel(type: number) { return FUELS.has(type); }


/* ============================================================
   熔炉状态存储
============================================================ */
export const furnaceState = new Map<string, FurnaceSave>(); // "x,y,z" → { i, f, o, prog, burn, burnMax, xp? }（xp = 待领经验，随存档持久化）
const fkeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
export function getFurnace(x: number, y: number, z: number): FurnaceSave {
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
export function dropFurnaceContents(x: number, y: number, z: number) {
  const k = fkeyOf(x, y, z);
  const st = furnaceState.get(k);
  if (st) {
    for (const s of [st.i, st.f, st.o]) if (s) for (let i = 0; i < s.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, s.type, 0, 0, 0.6);
    // 官方：破坏熔炉会掉落储存的经验（本项目没有经验球实体，直接结算给玩家）
    if (st.xp) { addXp(st.xp); st.xp = 0; }
    furnaceState.delete(k);
    markSaveDirty();
  }
}
/* —— 创造模式破坏：只清记录不掉落（与箱子行为一致）—— */
export function deleteFurnaceRecord(x: number, y: number, z: number) {
  if (furnaceState.delete(fkeyOf(x, y, z))) markSaveDirty();
}
/* —— 燃烧态方块外观同步（C02）——
 * 燃烧中的熔炉换成点亮 ID（炉口发光 + 13 级方块光），熄火换回普通朝向 ID。
 * 只同步「区块已加载」的熔炉：未加载的等它重新进入视野后由周期性扫描补上，
 * 这样不会因为远处的熔炉把区块提前生成出来。 */
let litSweepT = 0;
let smokeT = 0;
function syncFurnaceLit(key: string, st: FurnaceSave) {
  const parts = key.split(',');
  if (parts.length !== 3) return;
  const x = +parts[0], y = +parts[1], z = +parts[2];
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  if (!chunks.has(ckey(x >> 4, z >> 4))) return;
  const cur = getBlock(x, y, z);
  if (!isFurnace(cur)) return;
  if (isSmoker(cur) || isBlastFurnace(cur)) return; // R74 烟熏炉 / 第15波高炉：无点亮变体（单 ID），不切方块 ID 保持身份
  const wantLit = st.burn > 0;
  if (wantLit === isLitFurnace(cur)) return;
  setBlock(x, y, z, wantLit ? furnaceLitOf(cur) : furnaceUnlitOf(cur));
}
/* —— 实时熔炼 tick（主循环每帧调用；界面关闭同样继续）——
 * 返回本帧是否有状态变化（供测试断言）。 */
export function updateFurnaces(dt: number) {
  let changed = false;
  for (const [key, st] of furnaceState) {
    if (!st.i && !st.f && st.burn <= 0 && st.prog <= 0) continue; // 空炉快速跳过
    const parts = key.split(',');
    const bx = parts.length === 3 ? +parts[0] : NaN, by = parts.length === 3 ? +parts[1] : NaN, bz = parts.length === 3 ? +parts[2] : NaN;
    // R74：烟熏炉熔炼进度 ×2（官方 Smoker 100 ticks vs 熔炉 200 ticks；SMELTS 全表共用不限定食物——边界记录）
    // 第15波：高炉同样 ×2，但只接受矿石/生金属/远古残骸（BLAST_INPUTS）。
    const curBlock = Number.isFinite(bx) && Number.isFinite(by) && Number.isFinite(bz) ? getBlock(bx, by, bz) : 0;
    const blast = isBlastFurnace(curBlock);
    const rate = isSmoker(curBlock) || blast ? 2 : 1;
    const out = st.i ? SMELTS.get(st.i.type) : undefined;
    const canSmelt = out !== undefined && (!blast || BLAST_INPUTS.has(st.i!.type)) && (!st.o || (st.o.type === out && st.o.count < 64));
    if (st.burn > 0) st.burn = Math.max(0, st.burn - dt);
    if (st.burn <= 0) {
      // 熄火：有可熔物且有燃料 → 点火并消耗 1 份燃料
      const fuelValue = st.f ? FUELS.get(st.f.type) : undefined;
      if (canSmelt && st.f && fuelValue !== undefined) {
        st.burnMax = st.burn = fuelValue * SMELT_SECONDS;
        st.f.count--;
        if (st.f.count <= 0) st.f = null;
        changed = true;
      } else st.prog = 0;
    }
    if (st.burn > 0 && canSmelt && st.i && out !== undefined) {
      st.prog += dt * rate;
      if (st.prog >= SMELT_SECONDS) { // 一件出炉
        st.prog = 0;
        const inputType = st.i.type; // 先取输入类型：下面可能把输入格清空
        st.i.count--;
        if (st.i.count <= 0) st.i = null;
        if (st.o) st.o.count++; else st.o = { type: out, count: 1 };
        // 熔炼经验（官方 Smelting）：按输入物品累计，取出产物时才结算
        st.xp = (st.xp ?? 0) + smeltXp(inputType);
        changed = true;
      }
    } else if (st.prog > 0) st.prog = Math.max(0, st.prog - dt * 2); // 无火回退
  }
  // 燃烧态外观：状态变化时立即同步；否则每 0.5s 扫一遍（补上刚加载的区块 / 读档后的首次点亮）
  litSweepT -= dt;
  if (changed || litSweepT <= 0) {
    litSweepT = 0.5;
    for (const [key, st] of furnaceState) syncFurnaceLit(key, st);
  }
  // 冒烟 / 火苗 / 噼啪声：官方燃烧中的熔炉有 smoke 与 flame 粒子、13 级光与随机 fire_crackle（16 格）。
  // 全部走池化粒子与惰性音频，稳态零分配；只在玩家 24 格内的已加载区块执行。
  smokeT -= dt;
  if (smokeT <= 0) {
    smokeT = 0.16;
    let crackle = 0;
    for (const [key, st] of furnaceState) {
      if (st.burn <= 0) continue;
      const parts = key.split(',');
      if (parts.length !== 3) continue;
      const x = +parts[0], y = +parts[1], z = +parts[2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const dx = x + 0.5 - player.pos.x, dz = z + 0.5 - player.pos.z;
      if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
      if (!chunks.has(ckey(x >> 4, z >> 4))) continue;
      emitSmoke(x + 0.5, y + 1.02, z + 0.5);
      const dist = Math.hypot(dx, y + 0.5 - player.pos.y, dz);
      const gain = attenuationGain(dist);
      if (gain > crackle) crackle = gain;
      if (dist <= SND_RANGE) { // 炉口正前方冒火苗（朝向由方块 ID 决定）
        const [fx, fz] = furnaceFrontDir(getBlock(x, y, z));
        emitFlame(x + 0.5 + fx * 0.52, y + 0.5, z + 0.5 + fz * 0.52);
      }
    }
    setFurnaceCrackle(crackle);
    if (crackle > 0 && Math.random() < 0.28) sndFurnaceCrackle(crackle);
  }
  if (changed) markSaveDirty();
  if (furnaceOpen && (changed || performance.now() - lastDrawAt >= 100)) { lastDrawAt = performance.now(); redraw(); } // 进度按可见频率刷新
  return changed;
}

/* —— 存档序列化 / 恢复（save.ts 经全局钩子调用，避免循环导入）—— */
export function serializeFurnaceMap() { return serializeFurnaces(furnaceState); }
export function restoreFurnaces(obj: unknown) {
  const m = deserializeFurnaces(obj);
  furnaceState.clear();
  for (const [k, st] of m) furnaceState.set(k, st);
}
globalThis.__furnaceSerializer = serializeFurnaceMap;
globalThis.__furnaceRestorer = restoreFurnaces;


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
let curFurnace: ReturnType<typeof getFurnace> | null = null; // 当前打开熔炉的状态对象
let cursorStack: ItemStack | null = null; // 鼠标手持堆
let lastDrawAt = 0;
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => cursorStack ? { type: cursorStack.type, count: cursorStack.count } : null);
const hotCells: ReturnType<typeof makeCell>[] = [];
for (let i = 0; i < 9; i++) hotCells.push(makeCell(invRowEl));

function redraw() {
  if (!curFurnace) return;
  drawStack(inCell.cv, inCell.cnt, curFurnace.i);
  drawStack(fuelCell.cv, fuelCell.cnt, curFurnace.f);
  drawStack(outCell.cv, outCell.cnt, curFurnace.o);
  for (let i = 0; i < 9; i++) drawStack(hotCells[i].cv, hotCells[i].cnt, slots[i]);
  // 进度箭头（灰底 + 白色填充按熔炼进度）
  const g = arrowCv.getContext('2d');
  if (!g) throw new Error('2D canvas is required for the furnace progress indicator');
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
  if (!f) throw new Error('2D canvas is required for the furnace fuel indicator');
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
  if (!g) throw new Error('2D canvas is required for the furnace cursor');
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
  if (!furnaceOpen) return;
  cursorCv.style.left = (e.clientX - 16) + 'px';
  cursorCv.style.top = (e.clientY - 16) + 'px';
});

/* —— 格子点击：输入/燃料格 = 通用取放（与箱子同规则）；产出格 = 只取不放 —— */
function slotClick(get: () => ItemStack | null, set: (value: ItemStack | null) => void) {
  const cur = get();
  if (cur && cursorStack && cur.type === cursorStack.type) {
    const rest = mergeInto(cur, cursorStack); // 同类合并：目标格保留合并后的堆，鼠标只留剩余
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
function outputClick(st: FurnaceSave) {
  if (!st.o) return;
  const before = st.o.count;
  if (!cursorStack) { cursorStack = st.o; st.o = null; }
  else if (cursorStack.type === st.o.type && cursorStack.count < 64) {
    const move = Math.min(64 - cursorStack.count, st.o.count);
    cursorStack.count += move; st.o.count -= move;
    if (st.o.count <= 0) st.o = null;
  } else return;
  // 取出产物才结算熔炼经验（官方：必须手动从界面取出；本项目没有漏斗，因此等价）
  const taken = before - (st.o ? st.o.count : 0);
  if (taken > 0 && st.xp) {
    const award = (st.xp / before) * taken;
    st.xp -= award;
    if (st.xp < 1e-6) st.xp = 0;
    addXp(award);
  }
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMoveHotbar(i: number) {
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
function quickMoveToHotbar(slotRef: { get: () => ItemStack | null; set: (value: ItemStack | null) => void }) {
  // 熔炉格 → 快捷栏（先并堆再找空位）
  const source = [slotRef.get()];
  if (!source[0]) return;
  transferStack(source, 0, slots);
  slotRef.set(source[0]);
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
inCell.el.addEventListener('click', (e) => {
  const furnace = curFurnace;
  if (!furnace) return;
  if (e.shiftKey) quickMoveToHotbar({ get: () => furnace.i, set: v => furnace.i = v });
  else slotClick(() => furnace.i, v => furnace.i = v);
});
inCell.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inCell.el.click(); } });
fuelCell.el.addEventListener('click', (e) => {
  const furnace = curFurnace;
  if (!furnace) return;
  if (e.shiftKey) quickMoveToHotbar({ get: () => furnace.f, set: v => furnace.f = v });
  else slotClick(() => furnace.f, v => furnace.f = v);
});
fuelCell.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fuelCell.el.click(); } });
outCell.el.addEventListener('click', (e) => {
  const furnace = curFurnace;
  if (!furnace) return;
  if (e.shiftKey) quickMoveToHotbar({ get: () => furnace.o, set: v => furnace.o = v });
  else outputClick(furnace);
});
outCell.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); outCell.el.click(); } });
for (let i = 0; i < 9; i++) {
  hotCells[i].el.addEventListener('click', (e) => {
    if (!curFurnace) return;
    if (e.shiftKey) quickMoveHotbar(i); else slotClick(() => slots[i], v => slots[i] = v);
  });
  hotCells[i].el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hotCells[i].el.click(); } });
}

/* —— 打开 / 关闭（与箱子面板同流程）—— */
export function openFurnace(x: number, y: number, z: number) {
  if (furnaceOpen) return;
  curFurnace = getFurnace(x, y, z);
  furnaceOpen = true;
  globalThis.__furnaceOpen = true;
  titleEl.textContent = T(isBlastFurnace(getBlock(x, y, z)) ? 'blastFurnaceTitle' : 'furnaceTitle');
  hintEl.textContent = T(isBlastFurnace(getBlock(x, y, z)) ? 'blastFurnaceHint' : 'furnaceHint');
  panel.style.display = 'flex';
  releaseGameInput(false);
  _setMouseR(false); _setMouseL(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  redraw();
}
export function closeFurnace(backToPause = false) {
  if (!furnaceOpen) return;
  furnaceOpen = false;
  globalThis.__furnaceOpen = false;
  // 手里没放回去的堆：先尝试放回输入/燃料格与快捷栏，否则就地掉落
  if (cursorStack) {
    let s: ItemStack | null = cursorStack;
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
