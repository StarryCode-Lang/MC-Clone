import { SEED_STORAGE_KEY } from './config';
/* 我的世界 — 网页版
 * 主菜单 / 设置 / 帮助界面与中英文切换
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { T, _setFovBase, _setLang, applySettings, effRes, fovBase, lang, muted, saveSettings, settings, sndMaster, touchSens } from './config';
import { ensureSmaa, setSmaa } from './render';
import { BOOKSHELF, BRICKS, COAL_ORE, COBBLE, COPPER_BLOCK, COPPER_ORE, DIAMOND_ORE, DIRT, EMERALD_BLOCK, EMERALD_ORE, GOLD_ORE, GRASS, GRASS_JUNGLE, GRASS_SWAMP, GRAVEL, ICE, IRON_ORE, ITEMS, LEAVES, LOG, PLANKS, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TALL_GRASS, WOOL_BLUE, WOOL_RED, WOOL_WHITE, isItem } from './blocks';
import { selIdx, slots, selectSlot, updateHeld, updateHotbar } from './inventory';
import { lockPointer } from './input';
import { SEED, FANTASY_WORLD } from './config';
import { clearSave, hasSave } from './save';
import { IS_TOUCH_DEVICE } from './device';


/* ============================================================
   主菜单 / 设置界面 / 帮助界面
============================================================ */
const menuViews = {
  main: document.getElementById('menuMain'),
  settings: document.getElementById('menuSettings'),
  help: document.getElementById('menuHelp'),
};
function showMenu(v) { for (const k in menuViews) menuViews[k].style.display = k === v ? 'flex' : 'none'; }
// “开始”和“继续”统一走入场路径，不需要先进设置界面。
const btnPlay = document.getElementById('btnPlay') as HTMLButtonElement;
btnPlay.addEventListener('click', () => {
  btnPlay.dataset.started = '1';
  btnPlay.textContent = T('continueGame');
  if (!IS_TOUCH_DEVICE) lockPointer();
});
/* —— 存档菜单：有存档时「开始游戏」变为「继续游戏」（存档已在启动时自动应用），并显示「新世界」—— */
const btnNewWorld = document.getElementById('btnNewWorld') as HTMLElement;
const btnWorldStyle = document.createElement('button');
btnWorldStyle.className = 'mcbtn'; btnWorldStyle.id = 'btnWorldStyle';
btnWorldStyle.style.letterSpacing = '1px';
btnNewWorld.parentElement.appendChild(btnWorldStyle);
btnWorldStyle.addEventListener('click', () => {
  const url = new URL(location.href);
  url.searchParams.delete('struct'); url.searchParams.delete('fresh'); url.searchParams.delete('demo');
  url.searchParams.set('world', FANTASY_WORLD ? 'natural' : 'fantasy');
  location.href = url.href;
});
hasSave().then((ok) => {
  if (!ok) return;
  btnNewWorld.style.display = '';
  const bp = document.getElementById('btnPlay');
  if (bp.dataset.started !== '1') bp.textContent = T('continueGame');
});
btnNewWorld.addEventListener('click', async () => {
  await clearSave();
  try { localStorage.setItem(SEED_STORAGE_KEY, String((Math.random() * 4294967296) >>> 0)); } catch (e) { }
  location.href = location.pathname + (FANTASY_WORLD ? '?world=fantasy' : '');
});
document.getElementById('btnSettings').addEventListener('click', () => showMenu('settings'));
document.getElementById('btnHelp').addEventListener('click', () => showMenu('help'));
document.getElementById('btnSetBack').addEventListener('click', () => showMenu('main'));
document.getElementById('btnHelpBack').addEventListener('click', () => showMenu('main'));
// —— 设置项绑定（实时生效 + 本地保存）——
const elRes = document.getElementById('setRes') as HTMLSelectElement, elSens = document.getElementById('setSens') as HTMLInputElement;
const elFov = document.getElementById('setFov') as HTMLInputElement, elBob = document.getElementById('setBob') as HTMLSelectElement, elVol = document.getElementById('setVol') as HTMLInputElement;
const elRd = document.getElementById('setRd') as HTMLSelectElement, elLang = document.getElementById('setLang') as HTMLSelectElement;
const elSmaa = document.getElementById('setSmaa') as HTMLSelectElement;
/* —— 新增设置行（动态注入，不改 index.html）：触屏视角灵敏度 + 减弱动效 —— */
function addSetRow(after: HTMLElement, labelId: string, control: HTMLElement, valId: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'setRow'; // 复用现有 .setRow 网格样式（110px 标签 / 控件 / 64px 值）
  const lb = document.createElement('label'); lb.id = labelId;
  const val = document.createElement('span'); val.className = 'val'; val.id = valId;
  row.append(lb, control, val);
  after.parentNode!.insertBefore(row, after.nextSibling);
  return row;
}
// 触屏灵敏度滑条：紧跟「视角灵敏度」一行之后（复用其 range 参数与样式）
const elTsens = document.createElement('input') as HTMLInputElement;
elTsens.id = 'setTsens'; elTsens.type = 'range'; elTsens.min = '0.4'; elTsens.max = '2'; elTsens.step = '0.1';
const elTsensRow = addSetRow(document.querySelector('#setSens')!.closest('.setRow') as HTMLElement, 'setTsensL', elTsens, 'setTsensV');
// 减弱动效开关：开/关下拉（复用 setBob 的选项文案），排在触屏灵敏度之后
const elRm = document.createElement('select') as HTMLSelectElement;
elRm.id = 'setRm'; elRm.innerHTML = '<option value="1">开</option><option value="0">关</option>';
const elRmRow = addSetRow(elTsensRow, 'setRmL', elRm, 'setRmV');
function refreshSettingsUI() {
  elRes.value = String(settings.res);
  document.getElementById('setResV').textContent = settings.res > 0 ? Math.round(settings.res * 100) + '%' : '原生 ' + Math.round(effRes() * 100) + '%';
  elSmaa.value = settings.smaa === false ? '0' : '1';
  elRd.value = String(settings.rd);
  document.getElementById('setRdV').textContent = settings.rd + ' 区块';
  elSens.value = String(settings.sens);
  document.getElementById('setSensV').textContent = settings.sens.toFixed(1) + 'x';
  elTsens.value = String(touchSens());
  document.getElementById('setTsensV').textContent = touchSens().toFixed(1) + 'x';
  elRm.value = settings.rm ? '1' : '0';
  document.getElementById('setRmV').textContent = settings.rm ? T('on') : T('off');
  elFov.value = String(settings.fov);
  document.getElementById('setFovV').textContent = settings.fov + '°';
  elBob.value = String(settings.bob);
  elVol.value = String(settings.vol);
  document.getElementById('setVolV').textContent = Math.round(settings.vol * 100) + '%';
}
elRes.addEventListener('change', () => { settings.res = parseFloat(elRes.value); saveSettings(); applySettings(); refreshSettingsUI(); });
elSmaa.addEventListener('change', () => { setSmaa(elSmaa.value === '1'); ensureSmaa(); saveSettings(); refreshSettingsUI(); });
elRd.addEventListener('change', () => { settings.rd = parseInt(elRd.value, 10); saveSettings(); applySettings(); refreshSettingsUI(); });
elSens.addEventListener('input', () => { settings.sens = parseFloat(elSens.value); saveSettings(); refreshSettingsUI(); });
elTsens.addEventListener('input', () => { settings.tsens = parseFloat(elTsens.value) || 1; saveSettings(); refreshSettingsUI(); });
elRm.addEventListener('change', () => { settings.rm = elRm.value === '1'; saveSettings(); refreshSettingsUI(); });
elFov.addEventListener('input', () => { settings.fov = parseInt(elFov.value); _setFovBase(settings.fov); saveSettings(); refreshSettingsUI(); });
elBob.addEventListener('change', () => { settings.bob = parseFloat(elBob.value); saveSettings(); refreshSettingsUI(); });
elVol.addEventListener('input', () => { settings.vol = parseFloat(elVol.value); if (sndMaster && !muted) sndMaster.gain.value = settings.vol; saveSettings(); refreshSettingsUI(); });
elLang.addEventListener('change', () => { _setLang(elLang.value); settings.lang = lang; saveSettings(); applyLang(); });
refreshSettingsUI();
/* —— 语言切换：刷新所有界面文本 —— */
function applyLang() {
  document.title = lang === 'en' ? 'MCC — Minecraft-style Sandbox' : 'MCC — 我的世界风格沙盒';
  btnPlay.textContent = btnPlay.dataset.started === '1' ? T('continueGame') : T('play');
  btnNewWorld.textContent = T('btnNewWorld');
  btnWorldStyle.textContent = lang === 'en' ? (FANTASY_WORLD ? 'Switch to natural world' : 'Open fantasy / legacy world') : (FANTASY_WORLD ? '切换到自然世界' : '进入奇观世界 / 旧存档');
  document.getElementById('chestTitleEl').textContent = T('chestTitle');
  document.getElementById('chestHintEl').textContent = T('chestHint');
  document.getElementById('craftTitleEl').textContent = T('craftTitle');
  document.getElementById('craftHintEl').textContent = T('craftHint');
  document.getElementById('btnSettings').textContent = T('settings');
  document.getElementById('btnHelp').textContent = T('help');
  document.getElementById('btnSetBack').textContent = T('back');
  document.getElementById('btnHelpBack').textContent = T('back');
  document.getElementById('btnRespawn').textContent = T('respawn');
  document.getElementById('btnSpawn').textContent = T('goSpawn');
  document.getElementById('deathTitle').textContent = T('death');
  document.getElementById('mapTitleEl').textContent = T('mapTitle');
  document.getElementById('mapHintEl').textContent = T('mapHint');
  document.getElementById('menuTitle').textContent = 'MCC';
  document.getElementById('menuSub').textContent = T('menuSub');
  document.getElementById('menuHint').textContent = T(IS_TOUCH_DEVICE ? 'touchMenuHint' : 'menuHint');
  document.getElementById('settingsTitle').textContent = T('settingsTitle');
  document.getElementById('helpTitle').textContent = T('helpTitle');
  document.getElementById('invTitleEl').textContent = T('invTitle');
  document.getElementById('invHintEl').textContent = T('invHint');
  document.getElementById('helpTipEl').textContent = T('helpTip');
  for (const [id, k] of [['setResL', 'setRes'], ['setSmaaL', 'setSmaa'], ['setRdL', 'setRdL'], ['setSensL', 'setSens'], ['setTsensL', 'setTsens'], ['setRmL', 'setRm'], ['setFovL', 'setFov'], ['setBobL', 'setBob'], ['setVolL', 'setVol'], ['setLangL', 'setLang']]) {
    document.getElementById(id).textContent = T(k);
  }
  const resOpts = ['res0', 'res1', 'res15', 'res2', 'res3'];
  [...elRes.options].forEach((o, i) => { o.textContent = T(resOpts[i]); });
  const rdOpts = ['rd8', 'rd16', 'rd24', 'rd32', 'rd48', 'rd64', 'rd96', 'rd128'];
  [...elRd.options].forEach((o, i) => { o.textContent = T(rdOpts[i]); });
  elBob.options[0].textContent = T('on');
  elBob.options[1].textContent = T('off');
  elRm.options[0].textContent = T('on');
  elRm.options[1].textContent = T('off');
  const rows = IS_TOUCH_DEVICE
    ? [['thMove', 'thMoveD'], ['thLook', 'thLookD'], ['thAction', 'thActionD'], ['thJump', 'thJumpD'], ['thBar', 'thBarD']]
    : [['hMove', 'hMoveD'], ['hLook', 'hLookD'], ['hJump', 'hJumpD'], ['hShore', 'hShoreD'], ['hShift', 'hShiftD'], ['hCtrl', 'hCtrlD'], ['hDblW', 'hDblWD'], ['hQ', 'hQD'], ['hBow', 'hBowD'], ['hDbl', 'hDblD'], ['hMine', 'hMineD'], ['hAtk', 'hAtkD'], ['hPlace', 'hPlaceD'], ['hE', 'hED'], ['hV', 'hVD'], ['hNum', 'hNumD'], ['hM', 'hMD'], ['hF5', 'hF5D'], ['hMap', 'hMapD'], ['hSurv', 'hSurvD']];
  document.getElementById('helpGrid').innerHTML = rows.map(([a, b]) => `<span><b>${T(a)}</b></span><span>${T(b)}</span>`).join('');
  elLang.value = lang;
  refreshSettingsUI();
  document.dispatchEvent(new Event('mcc-languagechange'));
}
applyLang();

export function buildItemModel(id) {
  const it = ITEMS[id];
  const g = new THREE.Group();
  const B = (w, h, d, c, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  if (it.kind === 'sword') {
    B(0.06, 0.26, 0.06, 0x6b4a26, 0, -0.2, 0);
    B(0.2, 0.05, 0.06, 0x3a2a16, 0, -0.05, 0);
    B(0.08, 0.55, 0.035, it.col, 0, 0.26, 0);
    B(0.05, 0.12, 0.03, it.col, 0, 0.57, 0);
  } else if (it.kind === 'pick') {
    B(0.055, 0.55, 0.055, 0x6b4a26, 0, -0.05, 0);
    B(0.4, 0.09, 0.07, it.col, 0, 0.24, 0);
    B(0.1, 0.07, 0.07, it.col, -0.22, 0.17, 0);
    B(0.1, 0.07, 0.07, it.col, 0.22, 0.17, 0);
  } else if (it.kind === 'axe') {
    B(0.055, 0.55, 0.055, 0x6b4a26, 0, -0.05, 0);
    B(0.09, 0.26, 0.07, it.col, -0.05, 0.22, 0);
    B(0.07, 0.12, 0.07, it.col, -0.01, 0.35, 0);
  } else if (it.kind === 'bow') {
    // 弓：弧形弓臂 + 弓弦
    for (let k = 0; k < 6; k++) {
      const yy = -0.3 + k * 0.12;
      const zz = Math.sin(k / 5 * Math.PI) * 0.14;
      B(0.06, 0.14, 0.06, 0x6b4a26, 0, yy, -zz);
    }
    B(0.015, 0.62, 0.015, 0xe8e2d0, 0, 0, 0.14);
  } else if (it.kind === 'shovel') {
    B(0.055, 0.55, 0.055, 0x6b4a26, 0, -0.05, 0);
    B(0.15, 0.2, 0.06, it.col, 0, 0.3, 0);
  } else if (it.kind === 'helmet') {
    B(0.3, 0.22, 0.3, it.col, 0, 0.02, 0);
    B(0.36, 0.05, 0.36, it.col, 0, -0.11, 0);
  } else if (it.col) {
    // 通用掉落模型：按物品主色的小方块（食物 / 材料 / 投掷物等）
    B(0.22, 0.22, 0.22, it.col, 0, 0, 0);
    B(0.08, 0.08, 0.08, 0xffffff, 0.06, 0.06, 0.06);
  } else {
    B(0.22, 0.2, 0.22, 0xe03030, 0, 0, 0);
    B(0.05, 0.09, 0.05, 0x5a3a1a, 0, 0.14, 0);
    B(0.1, 0.04, 0.05, 0x4a8f2a, 0.06, 0.16, 0);
  }
  if (it.kind === 'seeds') {
    g.clear();
    for (const [x, y] of [[-0.08, 0.06], [0.03, -0.03], [0.09, 0.11], [-0.03, 0.15], [0.06, 0.02]]) B(0.05, 0.05, 0.05, 0x5a9e2a, x, y, 0);
  }
  return g;
}
export const STONY = new Set([STONE, COBBLE, STONE_BRICKS, BRICKS, COAL_ORE, IRON_ORE, DIAMOND_ORE, GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK, SANDSTONE, ICE]);
export const WOODY = new Set([LOG, PLANKS, BOOKSHELF]);
export const SOFTY = new Set([DIRT, SAND, GRAVEL, GRASS, GRASS_SWAMP, GRASS_JUNGLE, SNOW]);
export const SHEARY = new Set([LEAVES, WOOL_WHITE, WOOL_RED, WOOL_BLUE, TALL_GRASS]); // 剪刀高效处理植物/羊毛
export function heldItem() { const s = slots[selIdx]; return s && isItem(s.type) ? ITEMS[s.type] : null; }
