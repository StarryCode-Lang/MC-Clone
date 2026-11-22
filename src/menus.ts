import { SEED_STORAGE_KEY } from './config';
/* 我的世界 — 网页版
 * 主菜单 / 设置 / 帮助界面与中英文切换
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { T, _setFovBase, _setLang, applySettings, effRes, lang, muted, saveSettings, settings, sndMaster, touchSens } from './config';
import { ensureSmaa, setSmaa } from './render';
import { BOOKSHELF, BRICKS, COAL_ORE, COBBLE, COPPER_BLOCK, COPPER_ORE, DIAMOND_ORE, DIRT, EMERALD_BLOCK, EMERALD_ORE, GOLD_ORE, GRASS, GRASS_JUNGLE, GRASS_SWAMP, GRAVEL, ICE, IRON_ORE, ITEMS, LEAVES, LOG, PLANKS, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TALL_GRASS, WOOL_BLUE, WOOL_RED, WOOL_WHITE, isBlockItem, isItem } from './blocks';
import { selIdx, slots } from './inventory';
import { lockPointer, releaseGameInput } from './input';
import { FANTASY_WORLD } from './config';
import { clearSave, exportWorldBackup, hasSave, importWorldBackup, restoreFromBackupSlot } from './save';
import { IS_TOUCH_DEVICE } from './device';
import { DIFF_EASY, DIFF_HARD, DIFF_NORMAL, DIFF_PEACEFUL, DIFF_LABELS, difficulty, setDifficulty } from './mobrules';
import { showToast } from './creative';
import { unlocked } from './achievements';
import { ADVANCEMENT_TABS, advancementProgress, advancementVisible, allAdvancements, tabProgress } from './advancements';
import { stats, statsCategories } from './stats';


/* ============================================================
   主菜单 / 设置界面 / 帮助界面
============================================================ */
function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required menu element: ${id}`);
  return el as T;
}
const menuViews = {
  main: byId('menuMain'),
  settings: byId('menuSettings'),
  help: byId('menuHelp'),
};
type MenuView = keyof typeof menuViews;
function showMenu(v: MenuView) {
  for (const k of Object.keys(menuViews) as MenuView[]) menuViews[k].style.display = k === v ? 'flex' : 'none';
}
// “开始”和“继续”统一走入场路径，不需要先进设置界面。
const btnPlay = byId<HTMLButtonElement>('btnPlay');
btnPlay.addEventListener('click', () => {
  btnPlay.dataset.started = '1';
  btnPlay.textContent = T('continueGame');
  if (!IS_TOUCH_DEVICE) lockPointer();
});
/* —— 存档菜单：有存档时「开始游戏」变为「继续游戏」（存档已在启动时自动应用），并显示「新世界」—— */
const btnNewWorld = byId('btnNewWorld');
const btnWorldStyle = document.createElement('button');
btnWorldStyle.className = 'mcbtn'; btnWorldStyle.id = 'btnWorldStyle';
btnWorldStyle.style.letterSpacing = '1px';
btnNewWorld.parentElement?.appendChild(btnWorldStyle);
const btnExportSave = document.createElement('button');
btnExportSave.className = 'mcbtn'; btnExportSave.id = 'btnExportSave'; btnExportSave.style.letterSpacing = '1px';
const btnImportSave = document.createElement('button');
btnImportSave.className = 'mcbtn'; btnImportSave.id = 'btnImportSave'; btnImportSave.style.letterSpacing = '1px';
const importInput = document.createElement('input');
importInput.type = 'file'; importInput.accept = '.json,application/json'; importInput.hidden = true;
btnNewWorld.parentElement?.append(btnExportSave, btnImportSave, importInput);
const btnRestoreBackup = document.createElement('button');
btnRestoreBackup.className = 'mcbtn'; btnRestoreBackup.id = 'btnRestoreBackup'; btnRestoreBackup.style.letterSpacing = '1px';
btnNewWorld.parentElement?.append(btnRestoreBackup);
btnRestoreBackup.addEventListener('click', async () => {
  // D120：把最新备份槽写回主档并整页重载（restorePending 期间自动保存被挂起）
  const ok = await restoreFromBackupSlot(0);
  if (!ok) {
    alert(lang === 'en' ? 'No usable backup was found.' : '没有可用的备份。');
    return;
  }
  location.reload();
});
btnWorldStyle.addEventListener('click', () => {
  const url = new URL(location.href);
  url.searchParams.delete('struct'); url.searchParams.delete('fresh'); url.searchParams.delete('demo');
  url.searchParams.set('world', FANTASY_WORLD ? 'natural' : 'fantasy');
  location.href = url.href;
});
btnExportSave.addEventListener('click', async () => {
  const backup = await exportWorldBackup();
  if (!backup) {
    alert(lang === 'en' ? 'No saved world was found in this browser.' : '当前浏览器中还没有可备份的世界。');
    return;
  }
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = `mcc-worlds-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
});
btnImportSave.addEventListener('click', () => importInput.click());
importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  importInput.value = '';
  if (!file || file.size > 50 * 1024 * 1024) {
    if (file) alert(lang === 'en' ? 'The backup file is too large.' : '备份文件过大，无法导入。');
    return;
  }
  try {
    const result = await importWorldBackup(JSON.parse(await file.text()));
    if (!result) throw new Error('invalid backup');
    alert(lang === 'en' ? `Imported ${result.imported} world(s).` : `已导入 ${result.imported} 个世界。`);
    location.href = `${location.pathname}?${result.slot === 'fantasy' ? 'world=fantasy&' : ''}seed=${result.seed}`;
  } catch {
    alert(lang === 'en' ? 'This is not a valid MCC world backup.' : '该文件不是有效的 MCC 世界备份。');
  }
});
export function refreshSaveMenu() {
  return hasSave().then((ok) => {
  if (!ok) return;
  btnNewWorld.style.display = '';
  const bp = byId<HTMLButtonElement>('btnPlay');
  if (bp.dataset.started !== '1') bp.textContent = T('continueGame');
  });
}
// The save store is opened by main.ts during bootstrap.  Refreshing here at
// module evaluation races that initialization and can transiently hide the
// Continue action; main performs the first refresh after initSave resolves.
btnNewWorld.addEventListener('click', async () => {
  if (!await clearSave()) return;
  try { localStorage.setItem(SEED_STORAGE_KEY, String((Math.random() * 4294967296) >>> 0)); } catch (e) { }
  location.href = location.pathname + (FANTASY_WORLD ? '?world=fantasy' : '');
});
byId('btnSettings').addEventListener('click', () => showMenu('settings'));
byId('btnHelp').addEventListener('click', () => showMenu('help'));
byId('btnSetBack').addEventListener('click', () => showMenu('main'));
byId('btnHelpBack').addEventListener('click', () => showMenu('main'));
// —— 设置项绑定（实时生效 + 本地保存）——
const elRes = byId<HTMLSelectElement>('setRes'), elSens = byId<HTMLInputElement>('setSens');
const elFov = byId<HTMLInputElement>('setFov'), elBob = byId<HTMLSelectElement>('setBob'), elVol = byId<HTMLInputElement>('setVol');
const elRd = byId<HTMLSelectElement>('setRd'), elLang = byId<HTMLSelectElement>('setLang');
const elSmaa = byId<HTMLSelectElement>('setSmaa');
/* —— 新增设置行（动态注入，不改 index.html）：触屏视角灵敏度 + 减弱动效 —— */
function addSetRow(after: HTMLElement, labelId: string, control: HTMLElement, valId: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'setRow'; // 复用现有 .setRow 网格样式（110px 标签 / 控件 / 64px 值）
  const lb = document.createElement('label'); lb.id = labelId; lb.htmlFor = control.id;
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
/* —— 难度下拉（Day10）：4 档（0 和平 / 1 简单 / 2 普通 / 3 困难，默认普通），会话内状态即时生效；
 *    存档接线（SaveData.difficulty / localStorage）由集成者后续处理，本行不写 settings —— */
const elDiff = document.createElement('select') as HTMLSelectElement;
elDiff.id = 'setDiff';
elDiff.innerHTML = [DIFF_PEACEFUL, DIFF_EASY, DIFF_NORMAL, DIFF_HARD].map(v => `<option value="${v}"></option>`).join('');
addSetRow(elRmRow, 'setDiffL', elDiff, 'setDiffV');
function refreshDifficultyUI() {
  elDiff.value = String(difficulty);
  byId('setDiffV').textContent = T(DIFF_LABELS[difficulty] ?? 'diffNormal');
  // 和平档在值列补充官方语义提示（diffPeacefulHint）
  byId('setDiffV').title = difficulty === DIFF_PEACEFUL ? T('diffPeacefulHint') : '';
  elDiff.title = difficulty === DIFF_PEACEFUL ? T('diffPeacefulHint') : '';
}
elDiff.addEventListener('change', () => {
  const v = setDifficulty(parseInt(elDiff.value, 10));
  showToast(T('diffChanged').replace('{0}', T(DIFF_LABELS[v] ?? 'diffNormal')));
  refreshDifficultyUI();
});
function refreshSettingsUI() {
  elRes.value = String(settings.res);
  byId('setResV').textContent = settings.res > 0 ? Math.round(settings.res * 100) + '%' : '原生 ' + Math.round(effRes() * 100) + '%';
  elSmaa.value = settings.smaa === false ? '0' : '1';
  elRd.value = String(settings.rd);
  byId('setRdV').textContent = settings.rd + ' 区块';
  elSens.value = String(settings.sens);
  byId('setSensV').textContent = settings.sens.toFixed(1) + 'x';
  elTsens.value = String(touchSens());
  byId('setTsensV').textContent = touchSens().toFixed(1) + 'x';
  elRm.value = settings.rm ? '1' : '0';
  byId('setRmV').textContent = settings.rm ? T('on') : T('off');
  elFov.value = String(settings.fov);
  byId('setFovV').textContent = settings.fov + '°';
  elBob.value = String(settings.bob);
  elVol.value = String(settings.vol);
  byId('setVolV').textContent = Math.round(settings.vol * 100) + '%';
  refreshDifficultyUI();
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
  document.documentElement.lang = lang;
  btnPlay.textContent = btnPlay.dataset.started === '1' ? T('continueGame') : T('play');
  btnNewWorld.textContent = T('btnNewWorld');
  btnWorldStyle.textContent = lang === 'en' ? (FANTASY_WORLD ? 'Switch to natural world' : 'Open fantasy / legacy world') : (FANTASY_WORLD ? '切换到自然世界' : '进入奇观世界 / 旧存档');
  btnExportSave.textContent = lang === 'en' ? 'Download world backup' : '下载存档备份';
  btnImportSave.textContent = lang === 'en' ? 'Import world backup' : '导入存档备份';
  btnRestoreBackup.textContent = lang === 'en' ? 'Restore latest backup' : '恢复最新备份';
  byId('chestTitleEl').textContent = T('chestTitle');
  byId('chestHintEl').textContent = T('chestHint');
  byId('craftTitleEl').textContent = T('craftTitle');
  byId('craftHintEl').textContent = T('craftHint');
  byId('btnSettings').textContent = T('settings');
  byId('btnHelp').textContent = T('help');
  byId('btnSetBack').textContent = T('back');
  byId('btnHelpBack').textContent = T('back');
  byId('btnRespawn').textContent = T('respawn');
  byId('btnSpawn').textContent = T('goSpawn');
  byId('deathTitle').textContent = T('death');
  byId('mapTitleEl').textContent = T('mapTitle');
  byId('mapHintEl').textContent = T('mapHint');
  byId('menuTitle').textContent = 'MCC';
  byId('menuSub').textContent = T('menuSub');
  byId('menuHint').textContent = T(IS_TOUCH_DEVICE ? 'touchMenuHint' : 'menuHint');
  byId('settingsTitle').textContent = T('settingsTitle');
  byId('helpTitle').textContent = T('helpTitle');
  byId('invTitleEl').textContent = T('invTitle');
  byId('invHintEl').textContent = T('invHint');
  byId('helpTipEl').textContent = T('helpTip');
  for (const [id, k] of [['setResL', 'setRes'], ['setSmaaL', 'setSmaa'], ['setRdL', 'setRdL'], ['setSensL', 'setSens'], ['setTsensL', 'setTsens'], ['setRmL', 'setRm'], ['setDiffL', 'diffL'], ['setFovL', 'setFov'], ['setBobL', 'setBob'], ['setVolL', 'setVol'], ['setLangL', 'setLang']]) {
    byId(id).textContent = T(k);
  }
  const resOpts = ['res0', 'res1', 'res15', 'res2', 'res3'];
  [...elRes.options].forEach((o, i) => { o.textContent = T(resOpts[i]); });
  const rdOpts = ['rd8', 'rd16', 'rd24', 'rd32', 'rd48', 'rd64', 'rd96', 'rd128'];
  [...elRd.options].forEach((o, i) => { o.textContent = T(rdOpts[i]); });
  elBob.options[0].textContent = T('on');
  elBob.options[1].textContent = T('off');
  elRm.options[0].textContent = T('on');
  elRm.options[1].textContent = T('off');
  [...elDiff.options].forEach((o, i) => { o.textContent = T(DIFF_LABELS[i] ?? ''); });
  const rows = IS_TOUCH_DEVICE
    ? [['thMove', 'thMoveD'], ['thLook', 'thLookD'], ['thAction', 'thActionD'], ['thJump', 'thJumpD'], ['thBar', 'thBarD']]
    : [['hMove', 'hMoveD'], ['hLook', 'hLookD'], ['hJump', 'hJumpD'], ['hShore', 'hShoreD'], ['hShift', 'hShiftD'], ['hCtrl', 'hCtrlD'], ['hDblW', 'hDblWD'], ['hQ', 'hQD'], ['hBow', 'hBowD'], ['hDbl', 'hDblD'], ['hMine', 'hMineD'], ['hAtk', 'hAtkD'], ['hPlace', 'hPlaceD'], ['hE', 'hED'], ['hV', 'hVD'], ['hNum', 'hNumD'], ['hM', 'hMD'], ['hF5', 'hF5D'], ['hMap', 'hMapD'], ['hSurv', 'hSurvD']];
  byId('helpGrid').innerHTML = rows.map(([a, b]) => `<span><b>${T(a)}</b></span><span>${T(b)}</span>`).join('');
  elLang.value = lang;
  refreshSettingsUI();
  document.dispatchEvent(new Event('mcc-languagechange'));
}
applyLang();

export function buildItemModel(id: number) {
  const it = ITEMS[id];
  const g = new THREE.Group();
  const B = (w: number, h: number, d: number, c: number, x: number, y: number, z: number) => {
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
export function heldItem() { const s = slots[selIdx]; return s && isItem(s.type) && !isBlockItem(s.type) ? ITEMS[s.type] : null; }


/* ============================================================
   成就页（D98）：只读面板，L 键开关（E / Esc 关闭）
============================================================ */
let achvEl: HTMLElement | null = null;
export let achvOpen = false;
function renderAchv(): string {
  const prog = advancementProgress();
  const nodes = allAdvancements();
  const frameColor = (f: string) => f === 'challenge' ? '#e878c8' : f === 'goal' ? '#f2c53d' : '#b8c8e8';
  const sections = ADVANCEMENT_TABS.map(tab => {
    const tp = tabProgress(tab.id);
    const label = lang === 'en' ? tab.en : tab.zh;
    const rows = nodes.filter(n => n.tab === tab.id).map(n => {
      const got = unlocked.has(n.id);
      const visible = advancementVisible(n.id);
      const name = got || visible ? (lang === 'en' ? n.en : n.zh) : '???';
      const color = frameColor(n.frame);
      const indent = Math.min(10, n.depth) * 10;
      return '<div style="opacity:' + (got ? 1 : visible ? 0.45 : 0.22) + ';margin:1px 0;padding-left:' + indent
        + 'px;border-left:' + (n.depth > 0 ? '1px solid rgba(140,150,180,0.25)' : '0') + ';">'
        + '<span style="color:' + color + ';">' + (got ? '✔' : visible ? '✖' : '·') + '</span> <b>' + name + '</b>'
        + (n.frame !== 'task' ? ' <span style="font-size:11px;color:' + color + ';">[' + (n.frame === 'goal' ? '目标' : '挑战') + ']</span>' : '')
        + '</div>';
    }).join('');
    return '<div style="margin-top:8px;font-weight:700;color:#d8d8e8;">' + label + '（' + tp.done + '/' + tp.total + '）</div>' + rows;
  }).join('');
  // 第18波分类统计：进度页底部显示最近的分项摘要（方块/物品/生物）
  const cat = statsCategories(3);
  const sum = (rows: Array<{key: string | number; count: number}>) => rows.map(r => String(r.key) + '×' + r.count).join('/') || '—';
  const statLine = '<div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(140,150,180,0.3);opacity:0.75;">'
    + (lang === 'en' ? 'Stats · ' : '统计 · ')
    + (lang === 'en' ? 'mined ' : '挖掘 ') + sum(cat.mined) + ' · '
    + (lang === 'en' ? 'mobs ' : '击杀 ') + sum(cat.kills) + '</div>';
  const title = lang === 'en'
    ? ('Advancements (' + prog.done + '/' + prog.total + ')')
    : ('进度（' + prog.done + '/' + prog.total + '）');
  return '<div style="font-weight:700;margin-bottom:8px;">' + title + '</div>' + sections + statLine +
    '<div style="margin-top:8px;opacity:0.6;">' + (lang === 'en' ? 'E / Esc to close' : 'E / Esc 关闭') + '</div>';
}
export function openAchvPanel(): void {
  if (achvOpen) return;
  if (!achvEl) {
    achvEl = document.createElement('div');
    achvEl.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:420px;max-height:70vh;overflow-y:auto;background:rgba(20,20,28,0.92);border:2px solid #6a6a78;border-radius:8px;padding:14px 18px;color:#e8e8f0;font:13px/1.7 sans-serif;z-index:30;display:none;';
    document.body.appendChild(achvEl);
  }
  achvEl.innerHTML = renderAchv();
  achvEl.style.display = 'block';
  achvOpen = true;
  releaseGameInput(false);
}
export function closeAchvPanel(): void {
  if (!achvOpen || !achvEl) return;
  achvEl.style.display = 'none';
  achvOpen = false;
  lockPointer();
}
export function toggleAchvPanel(): void { if (achvOpen) closeAchvPanel(); else openAchvPanel(); }

/* ============================================================
   统计页（R14-C D419）：只读面板，J 键开关（E / Esc 关闭）
============================================================ */
let statsEl: HTMLElement | null = null;
export let statsOpen = false;
const STATS_ZH: Record<string, string> = {
  mined: '挖掘方块', placed: '放置方块', crafted: '合成物品', kills: '击杀生物', deaths: '死亡次数',
  distance: '移动距离（格）', playTime: '游玩时长（秒）', arrowsShot: '射出箭矢', shieldBlocks: '盾牌格挡', fishCaught: '钓鱼次数',
};
function renderStats(): string {
  const lang2 = lang;
  const rows = Object.keys(stats).map(k => '<div style="margin:2px 0;"><b>' + (lang2 === 'en' ? k : (STATS_ZH[k] ?? k)) + '</b>：' + Math.round((stats as unknown as Record<string, number>)[k] * 10) / 10 + '</div>').join('');
  const title = lang2 === 'en' ? 'Statistics' : '统计';
  return '<div style="font-weight:700;margin-bottom:8px;">' + title + '</div>' + rows +
    '<div style="margin-top:8px;opacity:0.6;">' + (lang2 === 'en' ? 'E / Esc to close' : 'E / Esc 关闭') + '</div>';
}
export function openStatsPanel(): void {
  if (statsOpen) return;
  if (!statsEl) {
    statsEl = document.createElement('div');
    statsEl.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:380px;max-height:70vh;overflow-y:auto;background:rgba(20,20,28,0.92);border:2px solid #6a6a78;border-radius:8px;padding:14px 18px;color:#e8e8f0;font:13px/1.7 sans-serif;z-index:30;display:none;';
    document.body.appendChild(statsEl);
  }
  statsEl.innerHTML = renderStats();
  statsEl.style.display = 'block';
  statsOpen = true;
  releaseGameInput(false);
}
export function closeStatsPanel(): void {
  if (!statsOpen || !statsEl) return;
  statsEl.style.display = 'none';
  statsOpen = false;
  lockPointer();
}
export function toggleStatsPanel(): void { if (statsOpen) closeStatsPanel(); else openStatsPanel(); }
