/* 我的世界 — 网页版
 * 生存 HUD（自 survival.ts 解耦）：血量/饥饿/氧气/护甲/状态效果条 + F3 调试行 + 水下覆盖层。
 * updateStatusUI 每帧驱动 difficultySurvivalTick（survival 域）；对 survival 的取值导入
 * 是设计内依赖（survival 不反向引用 HUD）。既有导入路径（'../survival'）经 re-export 不变。
 */
import { SEED, SEA, T, creative, dayCount, dayTime, dead, flying, lang } from '../config';
import { nameOf } from '../blocks';
import { biomeAt, overworldBiomeKeyAt, netherBiomeNameAt } from '../worldgen';
import { chunks } from '../world';
import { weather } from '../weather';
import { player } from '../player';
import { getLightRaw } from '../lighting';
import { makePixIcon } from '../creative';
import { activeEffects, effectRemaining, effectSummary } from '../effects';
import { armorPoints } from '../armor';
import { target } from '../interaction';
import { difficultySurvivalTick } from '../survival';
import { difficulty, regionalDifficulty } from '../mobrules';
import { isHudChromeVisible } from './mode';

const HEART_MAP = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const FOOD_MAP = ['...MMMM', '..MMMMM', '..MMMM.', '.BMMM..', 'BB.....', 'B......'];
const BUBBLE_MAP = ['.XXX.', 'XWXXX', 'XXXXX', 'XXXXX', '.XXX.'];
/* 护甲条图标（官方 HUD：盔甲胸形，10 个图标 = 20 点，每图标 2 点）。 */
const ARMOR_MAP = ['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..'];
/* 状态效果图标（D86：官方 HUD 效果图标简化——6×6 像素符 + 剩余秒数；绘制在效果条，见 updateStatusUI）。 */
const EFFECT_SPRITES: Record<string, { map: string[]; col: string }> = {
  poison: { map: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..'], col: '#4e9331' },
  regeneration: { map: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], col: '#cd5cab' },
  speed: { map: ['...XX..', '..XXX..', '.XXXX..', 'XXXXXX.', '..XXX..', '...X...'], col: '#7cafc6' },
  strength: { map: ['XXXXXX.', 'XXXXXXX', 'XX..XXX', 'XX..XXX', 'XXXXXXX', '.XXXXX.'], col: '#932423' },
  absorption: { map: ['.XXXXX.', 'XX..XXX', 'XX..XXX', '.XXXXX.', '..XXX..', '...X...'], col: '#f2c53d' },
  hunger: { map: ['....XX.', '...XXX.', '..XXX..', '.XXX...', 'BXX....', 'BB.....'], col: '#c07a2a' },
  weakness: { map: ['XXXXXX.', 'XXXXXXX', 'XXX..XX', 'XXX..XX', 'XXXXXXX', '.XXXXX.'], col: '#7a828c' },
  badOmen: { map: ['XX..XX.', '.X..X..', '..XX...', '.X..X..', 'XX..XX.', '......X'], col: '#b0a030' },   // D175 不祥之兆（双角）
  heroVillage: { map: ['.XXXX.', 'XXXXXX', 'XX.XXX', 'XXXXXX', '.XXXX.', '..XX..'], col: '#f2c53d' },  // D178 村庄英雄（金盾）
  nausea: { map: ['.XXXX.', 'XX..XX', 'X.XX.X', 'X.XX.X', 'XX..XX', '.XXXX.'], col: '#3a7d44' },      // D196 反胃（螺旋）
  waterBreathing: { map: ['..XXX..', '.XXXXX.', 'XX.X.XX', 'XX...XX', '.XXXXX.', '..XXX..'], col: '#2a5ac8' }, // D197 水肺（气泡）
  nightVision: { map: ['XX..XX.', 'XXXXXX.', 'XXX..XX', 'XXX..XX', 'XXXXXX.', 'XX..XX.'], col: '#1a1a8a' },   // D198 夜视（眼）
  slowFalling: { map: ['XX...XX', 'XX..XXX', '.XXXXX.', '..XXX..', '..XXX..', '...X...'], col: '#9ac8d8' },  // D199 缓降（羽）
  jumpBoost: { map: ['...X...', '..XXX..', '.XXXXX.', 'XX.X.XX', '...X...', '..XXX..'], col: '#8ac83a' },    // D200 跳跃（上箭头）
  invisibility: { map: ['......', '.XXXX.', 'X.XX.X', 'X.XX.X', '.XXXX.', '......'], col: '#b0b0c8' },      // D201 隐身（空相）
  slowness: { map: ['XXXXXX.', '......X', 'XXXXXX.', '......X', 'XXXXXX.', '......X'], col: '#7a8a9a' },    // D203 缓慢（蜗行）
  haste: { map: ['..X.X..', '.XXXXX.', 'X.XXX.X', '.XXXXX.', '..XXX..', '...X...'], col: '#d0a23f' },       // 第5波 急迫（镐形）
  // 第6波缺失效果补全（官方 HUD 效果图标简化——同 D86 像素符口径）
  fireres: { map: ['...X...', '..XXX..', '.XXXXX.', '.X.X.X.', '..XXX..', '.X...X.'], col: '#f0a020' },     // 抗火（火苗）
  luck: { map: ['...X...', '..XXX..', '.XXXXX.', '..XXX..', '...X...', '..X.X..'], col: '#3ac14a' },       // 幸运（四叶）
  blindness: { map: ['.......', '.XXXXX.', 'XX...XX', 'X..X..X', 'XX...XX', '.XXXXX.'], col: '#2a2a30' },  // 失明（闭眼）
  darkness: { map: ['.XXXXX.', 'XX...XX', 'X.....X', 'X.....X', 'XX...XX', '.XXXXX.'], col: '#20202a' },  // 黑暗（黑幕）
  saturation: { map: ['...XX..', '..XXXX.', '.XXXXXX', '.XXXXXX', '..XXXX.', '...XX..'], col: '#c07a2a' }, // 饱和（食物）
  healthBoost: { map: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], col: '#e83a3a' }, // 生命提升（心）
  glowing: { map: ['...X...', '.X...X.', '..XXX..', 'XX.X.XX', '..XXX..', '.X...X.'], col: '#f2f2a0' },    // 发光（光晕）
  conduitPower: { map: ['..XXX..', '.X...X.', 'X..X..X', 'X..X..X', '.X...X.', '..XXX..'], col: '#2a9ac8' }, // 潮涌能量（导管环）
  windCharged: { map: ['X......', '.XX....', '..XXX..', '...XXXX', '..XXX..', '.XX....'], col: '#b8e8f0' }, // 蓄风（风纹）
  weaving: { map: ['X..X..X', '.X.X.X.', '..XXX..', 'XX...XX', '..XXX..', '.X.X.X.'], col: '#e0e0e8' },    // 盘丝（蛛网）
  oozing: { map: ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..'], col: '#7ac86a' },     // 渗浆（粘液）
  infested: { map: ['..X....', '.XXX...', 'XXXXX..', '.XXX.X.', '..X.X.X', '...X...'], col: '#8a8a50' },  // 虫蚀（蠹虫）
  mining_fatigue: { map: ['..XXX..', '.X...X.', 'X..X..X', 'X.XXX.X', '.X...X.', '..XXX..'], col: '#6a7a8a' }, // 第10波：挖掘疲劳（龟壳/迟缓镐形）
};
/** R8-A D226 官方 8 相月循环名（满月 → 新月）；F3 与交互时钟共用。 */
export const MOON_NAMES = ['满月', '亏凸月', '下弦月', '残月', '新月', '娥眉月', '上弦月', '盈凸月'];
const heartFull = makePixIcon(HEART_MAP, { X: '#e83a3a' });
const heartEmpty = makePixIcon(HEART_MAP, { X: '#3f3f3f' });
const heartHalf = (() => {
  const c = document.createElement('canvas');
  c.width = heartFull.width; c.height = heartFull.height;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for half-heart icon');
  g.drawImage(heartEmpty, 0, 0);
  g.drawImage(heartFull, 0, 0, Math.ceil(heartFull.width / 2), heartFull.height, 0, 0, Math.ceil(heartFull.width / 2), heartFull.height);
  return c;
})();
const foodFull = makePixIcon(FOOD_MAP, { M: '#c07a2a', B: '#e8e2d0' });
const foodEmpty = makePixIcon(FOOD_MAP, { M: '#3f3f3f', B: '#4a4a4a' });
const armorFull = makePixIcon(ARMOR_MAP, { X: '#d8d8d8' });
const armorEmpty = makePixIcon(ARMOR_MAP, { X: '#3f3f3f' });
const armorHalf = (() => {
  const c = document.createElement('canvas');
  c.width = armorFull.width; c.height = armorFull.height;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for half-armor icon');
  g.drawImage(armorEmpty, 0, 0);
  g.drawImage(armorFull, 0, 0, Math.ceil(armorFull.width / 2), armorFull.height, 0, 0, Math.ceil(armorFull.width / 2), armorFull.height);
  return c;
})();
const bubbleIcon = makePixIcon(BUBBLE_MAP, { X: '#cfe9ff', W: '#ffffff' });
const heartsEl = document.getElementById('hearts') as HTMLElement;
const armorRowEl = document.getElementById('armorRow') as HTMLElement;
const hungerEl = document.getElementById('hunger') as HTMLElement;
const airRowEl = document.getElementById('airRow') as HTMLElement;
const effectRowEl = document.getElementById('effectRow') as HTMLElement | null;
const statusEl = document.getElementById('status') as HTMLElement;
if (!heartsEl || !hungerEl || !airRowEl || !statusEl || !armorRowEl) throw new Error('Missing survival HUD elements');
function buildRow(el: HTMLElement): HTMLCanvasElement[] {
  const arr: HTMLCanvasElement[] = [];
  for (let i = 0; i < 10; i++) {
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 14;
    el.appendChild(cv);
    arr.push(cv);
  }
  return arr;
}
const heartCvs = buildRow(heartsEl), foodCvs = buildRow(hungerEl), airCvs = buildRow(airRowEl), armorCvs = buildRow(armorRowEl);
function drawStat(cv: HTMLCanvasElement, icon: CanvasImageSource | null) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  if (icon) g.drawImage(icon, 0, 0);
}
/** 效果条：canvas 池（每效果一个 26×16 画布，像素符 + 剩余秒数），随效果集变化增删。 */
const effectCvs: HTMLCanvasElement[] = [];
function drawEffectIcon(cv: HTMLCanvasElement, id: string, seconds: number) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  const sp = EFFECT_SPRITES[id];
  if (!sp) return;
  const s = 2; // 6×6 符 → 12×12
  g.fillStyle = sp.col;
  for (let y = 0; y < sp.map.length; y++) for (let x = 0; x < sp.map[y].length; x++) {
    if (sp.map[y][x] === 'X') g.fillRect(1 + x * s, 1 + y * s, s, s);
  }
  g.fillStyle = '#fff';
  g.font = '7px monospace';
  g.fillText(String(Math.ceil(seconds)), 14, 14);
}
/* 效果条「是否需要重绘」的无分配判定：
   原实现每帧 activeEffects.map(...).join(',') 造一个数组 + 字符串；
   改为逐项比对 id/amp/秒（无分配、无字符串），效果一变化就立即重绘。 */
const _effectIds: string[] = [];
const _effectAmps: number[] = [];
const _effectSecs: number[] = [];
function effectRowDirty(): boolean {
  const list = activeEffects;
  if (list.length !== _effectIds.length) return true;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (_effectIds[i] !== e.id || _effectAmps[i] !== e.amp || _effectSecs[i] !== Math.ceil(e.t)) return true;
  }
  return false;
}
function rememberEffectRow(): void {
  const list = activeEffects;
  _effectIds.length = list.length; _effectAmps.length = list.length; _effectSecs.length = list.length;
  for (let i = 0; i < list.length; i++) {
    _effectIds[i] = list[i].id; _effectAmps[i] = list[i].amp; _effectSecs[i] = Math.ceil(list[i].t);
  }
}
function updateEffectRow() {
  if (!effectRowEl) return;
  const list = activeEffects;
  while (effectCvs.length < list.length) {
    const cv = document.createElement('canvas');
    cv.width = 26; cv.height = 16;
    effectRowEl.appendChild(cv);
    effectCvs.push(cv);
  }
  for (let i = 0; i < effectCvs.length; i++) {
    const cv = effectCvs[i];
    if (i < list.length) {
      cv.style.display = 'block';
      drawEffectIcon(cv, list[i].id, list[i].t);
    } else cv.style.display = 'none';
  }
}
let shownHealth = -1, shownFood = -1, shownAir = -1, shownArmor = -1;
let statusShown = '';        // #status 当前 display（避免每帧写 inline style）

let _tickLast = 0; // 难度生存 tick 的帧间 dt 测量（updateStatusUI 无 dt 入参，主循环每帧调用一次）
export function updateStatusUI() {
  // 只在游玩态显示：此前只判 !creative && !dead，主菜单 / 暂停层面板后面血条与饥饿条
  // 完全透出（实拍 ux-01-menu / ux-08-paused）。CSS 侧另有 data-ui-mode 的 !important 兜底。
  const show = !creative && !dead && isHudChromeVisible();
  // 每帧写 inline style 会让浏览器重算 #status 下 40 个 canvas 的样式/布局：
  // 改为「值变化才写」。
  const wantDisplay = show ? 'block' : 'none';
  if (statusShown !== wantDisplay) { statusShown = wantDisplay; statusEl.style.display = wantDisplay; }
  if (!show) { _tickLast = 0; return; }
  // 难度生存 tick（Day10）：饥饿地板 / 和平回满。dt 自测（上限 0.1s，与主循环节流一致）
  const now = performance.now();
  const tickDt = _tickLast > 0 ? Math.min(0.1, (now - _tickLast) / 1000) : 0;
  _tickLast = now;
  difficultySurvivalTick(tickDt);
  const health = Math.ceil(player.health);
  const food = Math.floor(player.hunger);
  const air = player.headInWater || player.air < 10 ? Math.ceil(player.air) : 0;
  const armor = armorPoints();
  // 效果条（D86）：无分配脏检查 —— 效果集/时长变化即刻重绘（不再定时延迟，
  // 否则「加效果后立刻看 HUD」会慢一拍）。
  if (effectRowDirty()) { updateEffectRow(); rememberEffectRow(); }
  // 按图标实际可见的等级更新每一行。跑步的小数饥饿值变化不会刷新生命或护甲。
  if (health !== shownHealth) {
    shownHealth = health;
    for (let i = 0; i < 10; i++) {
      const value = health - i * 2;
      drawStat(heartCvs[i], value >= 2 ? heartFull : value === 1 ? heartHalf : heartEmpty);
    }
  }
  if (food !== shownFood) {
    shownFood = food;
    for (let i = 0; i < 10; i++) drawStat(foodCvs[i], food > i * 2 ? foodFull : foodEmpty);
  }
  if (air !== shownAir) {
    shownAir = air;
    for (let i = 0; i < 10; i++) drawStat(airCvs[i], air > i ? bubbleIcon : null);
  }
  if (armor !== shownArmor) {
    shownArmor = armor;
    armorRowEl.style.display = armor > 0 ? 'flex' : 'none';
    for (let i = 0; i < 10 && armor > 0; i++) {
      const value = armor - i * 2;
      drawStat(armorCvs[i], value >= 2 ? armorFull : value === 1 ? armorHalf : armorEmpty);
    }
  }
}

/* ============================================================
   HUD
============================================================ */
export const debugEl = document.getElementById('debug') as HTMLElement | null;
export const waterOverlayEl = document.getElementById('waterOverlay') as HTMLElement | null;
let fps = 0, fpsAcc = 0, fpsN = 0, lastDbg = 0;
export function updateDebug(dt: number) {
  fpsAcc += dt; fpsN++;
  const now = performance.now();
  if (now - lastDbg > 300) {
    fps = Math.round(fpsN / fpsAcc);
    fpsAcc = 0; fpsN = 0; lastDbg = now;
    const p = player.pos;
    let meshes = 0; for (const c of chunks.values()) if (c.mesh) meshes++;
    const look = target ? nameOf(target.b) : '—';
    const tH = Math.floor((dayTime / 1000 + 6) % 24);
    const tM = Math.floor((dayTime % 1000) / 1000 * 60);
    // R78 下界群系名细分（map.ts 同口径；自然世界 bioName 表零破坏）
    const bioName = biomeAt(Math.floor(p.x), Math.floor(p.z)) === 'nether'
      ? netherBiomeNameAt(Math.floor(p.x), Math.floor(p.z))
      : T(overworldBiomeKeyAt(Math.floor(p.x), Math.floor(p.z)));
    const facing = ['北 N', '西 W', '南 S', '东 E'][((Math.round(player.yaw / (Math.PI / 2)) % 4) + 4) % 4];
    if (!debugEl) return;
    debugEl.textContent =
      `${lang === 'en' ? 'Minecraft' : '我的世界'} (${lang === 'en' ? 'seed' : '种子'} ${SEED})  ${fps} FPS\n` +
      `${lang === 'en' ? 'XYZ' : '坐标'}: ${p.x.toFixed(1)} / ${p.y.toFixed(1)} / ${p.z.toFixed(1)}\n` +
      `${T('dbgChunks')}: ${meshes} ${T('dbgMeshed')} / ${chunks.size} ${T('dbgCached')}\n` +
      `${T('dbgMode')}: ${creative ? T('mCreat') : T('mSurv')}${flying ? ' · ' + T('flyTag') : ''}   ${T('dbgTime')}: ${String(tH).padStart(2, '0')}:${String(tM).padStart(2, '0')}\n` +
      `${T('biomeL')}: ${bioName}   ${T('facingL')}: ${facing}   ${T('weatherL')}: ${T('w' + weather[0].toUpperCase() + weather.slice(1))}\n` +
      `${T('dbgLook')}: ${look}` + (effectSummary() ? `\n${T('dbgLook')}: ${effectSummary()}` : '')
      + `\n${lang === 'en' ? 'day' : '游戏日'}: ${dayCount + 1}   ${lang === 'en' ? 'light' : '光照'}: ${getLightRaw(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) >> 4}`
      + `   ${lang === 'en' ? 'moon' : '月相'}: ${MOON_NAMES[dayCount % 8]}` // R8-A D226
      + `   ${lang === 'en' ? 'regional' : '区域难度'}: ${regionalDifficulty(dayCount, dayCount % 8, Math.max(0, SEA - p.y), difficulty).toFixed(2)}`;
  }
}

