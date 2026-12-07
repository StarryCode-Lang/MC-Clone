/* 我的世界 — 网页版
 * 主菜单 / 设置 / 帮助界面与中英文切换
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { RD, SEED_STORAGE_KEY, WORLD_FAMILY, T, _setFovBase, _setLang, applySettings, effRes, lang, muted, saveSettings, settings, sndMaster, touchSens } from './config';
import { setSmaa, setVisualQuality } from './render';
import { visualQuality } from './lighting_quality';
import { ITEMS, isBlockItem, isItem } from './blocks';
import { selIdx, slots } from './inventory';
import { lockPointer, releaseGameInput, resumeGameInput } from './input';
import { FANTASY_WORLD } from './config';
import { clearSave, exportWorldBackup, hasSave, importWorldBackup, restoreFromBackupSlot } from './save';
import { IS_TOUCH_DEVICE } from './device';
import { DIFF_EASY, DIFF_HARD, DIFF_NORMAL, DIFF_PEACEFUL, DIFF_LABELS, difficulty, setDifficulty } from './mobrules';
import { showToast } from './creative';
import { unlocked } from './achievements';
import { ADVANCEMENT_TABS, advancementProgress, advancementVisible, allAdvancements, tabProgress } from './advancements';
import { stats, statsCategories } from './stats';
import { closePanelAndResume, createOverlayPanel, markPanelOpen, registerPanel, setPanelOpen } from './ui/panels';
import { getUiMode, watchOverlayMode } from './ui/mode';
import { initGuiScale } from './ui/scale';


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
let currentMenu: MenuView = 'main';
function showMenu(v: MenuView) {
  const lastMenu = currentMenu;
  currentMenu = v;
  for (const k of Object.keys(menuViews) as MenuView[]) menuViews[k].style.display = k === v ? 'flex' : 'none';
  // 返回主菜单时把焦点还给「刚才进来的那个按钮」；从启动直接进主菜单时聚焦主操作。
  const focus = v === 'main'
    ? (lastMenu === 'settings' ? byId('btnSettings') : lastMenu === 'help' ? byId('btnHelp') : byId('btnPlay'))
    : menuViews[v].querySelector<HTMLElement>('h2');
  if (focus) {
    if (v !== 'main') focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
  }
  menuViews[v].scrollTo(0, 0);
}
/* Esc 派发：监听提到 document。此前挂在 #overlay 上 —— 点一下遮罩空白处焦点落到 body，
 * Esc 就完全失效（实拍验证：设置面板里点空白后按 Esc 无反应）。按 UI 模式派发：
 *   设置 / 帮助 → 返回主菜单；暂停层 → 回到游戏；标题菜单 → 无操作。
 * 面板 / 地图的 Esc 仍由 input.ts 的面板栈与地图分支处理（此处早退，避免重复关闭）。 */
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const t = event.target;
  // 输入控件内的 Esc 归控件自己（配方书搜索框 / 铁砧改名 / 下拉 / 滑条）
  if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement
    || t instanceof HTMLTextAreaElement) return;
  const mode = getUiMode();
  if (mode !== 'menu' && mode !== 'paused') return;
  event.preventDefault();
  if (currentMenu !== 'main') { showMenu('main'); return; }
  // 暂停层 Esc = 继续游戏。用 resumeGameInput 而不是 lockPointer：Chrome 会把
  // 同一个 Esc 当成「退出指针锁」，请求原生锁会被立刻退回来。
  if (mode === 'paused') resumeGameInput();
});
/* overlay 的 display 变化 → UI 模式（menu / paused / playing）。用 MutationObserver 收敛
 * 五处直接写 overlayEl.style.display 的调用点（input.ts / ui/panels.ts / touch.ts /
 * crafting.ts / crafter_ui.ts），避免再制造一处真源分裂。 */
watchOverlayMode(byId('overlay'));
/* 图标尺寸吸附到图集 16px 逻辑像素网格的整数倍（设备像素）。 */
initGuiScale();
// “开始”和“继续”统一走入场路径，不需要先进设置界面。
const btnPlay = byId<HTMLButtonElement>('btnPlay');
btnPlay.addEventListener('click', () => {
  btnPlay.dataset.started = '1';
  btnPlay.textContent = T('continueGame');
  if (!IS_TOUCH_DEVICE) lockPointer();
});
/* 启动时把焦点放到主操作上：此前启动后从不调用 showMenu('main')，主菜单没有初始焦点，
 * 键盘用户按 Tab 的第一个可聚焦元素是 #btnMode（HUD 模式按钮，按 Enter 会直接改游戏模式）。
 * node 契约的迷你 DOM 元素没有 focus：守卫掉，别在模块求值期炸。 */
if (typeof btnPlay.focus === 'function') btnPlay.focus({ preventScroll: true });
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
    showToast(T('backupNone'));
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
    showToast(T('backupEmpty'));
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
    if (file) showToast(T('backupTooLarge'));
    return;
  }
  try {
    const result = await importWorldBackup(JSON.parse(await file.text()));
    if (!result) throw new Error('invalid backup');
    showToast(T('backupImported').replace('{0}', String(result.imported)));
    location.href = `${location.pathname}?${result.slot === 'fantasy' ? 'world=fantasy&' : ''}seed=${result.seed}`;
  } catch {
    showToast(T('backupInvalid'));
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
  location.href = location.pathname + '?world=' + WORLD_FAMILY;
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
function addSetRow(after: HTMLElement, labelId: string, control: HTMLElement, valId?: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'setRow';
  const lb = document.createElement('label'); lb.id = labelId; lb.htmlFor = control.id;
  if (control.tagName === 'SELECT') control.className = 'uiInput';
  row.append(lb, control);
  if (valId) {
    const val = document.createElement('span');
    val.className = 'val'; val.id = valId;
    row.append(val);
  }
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
const elRmRow = addSetRow(elTsensRow, 'setRmL', elRm);
// 写实画质分档：经典保留原帧率，均衡默认开启 AO/泛光/ACES，电影档追加 SSR 近似反射与更高质量 GTAO。
const elVisuals = document.createElement('select') as HTMLSelectElement;
elVisuals.id = 'setVisuals';
elVisuals.innerHTML = '<option value="0"></option><option value="1"></option><option value="2"></option>';
const elVisualsRow = addSetRow(elRmRow, 'setVisualsL', elVisuals);
/* —— 难度下拉（Day10）：4 档（0 和平 / 1 简单 / 2 普通 / 3 困难，默认普通），会话内状态即时生效；
 *    存档接线（SaveData.difficulty / localStorage）由集成者后续处理，本行不写 settings —— */
const elDiff = document.createElement('select') as HTMLSelectElement;
elDiff.id = 'setDiff';
elDiff.innerHTML = [DIFF_PEACEFUL, DIFF_EASY, DIFF_NORMAL, DIFF_HARD].map(v => `<option value="${v}"></option>`).join('');
addSetRow(elVisualsRow, 'setDiffL', elDiff);
function refreshDifficultyUI() {
  elDiff.value = String(difficulty);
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
  byId('setRdV').textContent = RD + (lang === 'en' ? ' chunks' : ' 区块');
  elSens.value = String(settings.sens);
  byId('setSensV').textContent = settings.sens.toFixed(1) + 'x';
  elTsens.value = String(touchSens());
  byId('setTsensV').textContent = touchSens().toFixed(1) + 'x';
  elRm.value = settings.rm ? '1' : '0';
  elVisuals.value = String(visualQuality);
  elFov.value = String(settings.fov);
  byId('setFovV').textContent = settings.fov + '°';
  elBob.value = String(settings.bob);
  elVol.value = String(settings.vol);
  byId('setVolV').textContent = Math.round(settings.vol * 100) + '%';
  refreshDifficultyUI();
}
elRes.addEventListener('change', () => { settings.res = parseFloat(elRes.value); saveSettings(); applySettings(); refreshSettingsUI(); });
elSmaa.addEventListener('change', () => { setSmaa(elSmaa.value === '1'); saveSettings(); refreshSettingsUI(); });
elRd.addEventListener('change', () => { settings.rd = parseInt(elRd.value, 10); saveSettings(); applySettings(); refreshSettingsUI(); });
elSens.addEventListener('input', () => { settings.sens = parseFloat(elSens.value); saveSettings(); refreshSettingsUI(); });
elTsens.addEventListener('input', () => { settings.tsens = parseFloat(elTsens.value) || 1; saveSettings(); refreshSettingsUI(); });
elRm.addEventListener('change', () => { settings.rm = elRm.value === '1'; saveSettings(); refreshSettingsUI(); });
elVisuals.addEventListener('change', () => {
  const quality = parseInt(elVisuals.value, 10);
  if (quality !== 0 && quality !== 1 && quality !== 2) return;
  setVisualQuality(quality);
  saveSettings();
  refreshSettingsUI();
  showToast(T('visuals' + quality));
});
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
  byId('craftHintEl').textContent = T(byId('craftPanel').dataset.span === '2' ? 'craftHint2' : 'craftHint');
  // 各工作台面板的标题 / 提示（此前切英文后仍是中文）
  byId('enchantTitleEl').textContent = T('enchantTitle');
  byId('enchantHintEl').textContent = T('enchantHint');
  byId('anvilTitleEl').textContent = T('anvilTitle');
  byId('anvilHintEl').textContent = T('anvilHint');
  byId('grindstoneTitleEl').textContent = T('grindstoneTitle');
  byId('grindstoneHintEl').textContent = T('grindstoneHint');
  byId('smithingTitleEl').textContent = T('smithingTitle');
  byId('smithingHintEl').textContent = T('smithingHint');
  byId('tradeTitleEl').textContent = T('tradeTitle');
  byId('tradeHintEl').textContent = T('tradeHint');
  byId('crafterTitleEl').textContent = T('crafterTitle');
  byId('crafterHintEl').textContent = T('crafterHint');
  byId('crafterClose').textContent = T('uiClose');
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
  byId('menuSub').textContent = T({ natural: 'menuSub', fantasy: 'menuFantasy', nether: 'menuNether', end: 'menuEnd' }[WORLD_FAMILY]);
  byId('menuHint').textContent = T(IS_TOUCH_DEVICE ? 'touchMenuHint' : 'menuHint');
  byId('settingsTitle').textContent = T('settingsTitle');
  byId('helpTitle').textContent = T('helpTitle');
  byId('invTitleEl').textContent = T('invTitle');
  byId('invHintEl').textContent = T('invHint');
  byId('helpTipEl').textContent = T('helpTip');
  for (const [id, k] of [['setResL', 'setRes'], ['setSmaaL', 'setSmaa'], ['setRdL', 'setRdL'], ['setSensL', 'setSens'], ['setTsensL', 'setTsens'], ['setRmL', 'setRm'], ['setVisualsL', 'setVisuals'], ['setDiffL', 'diffL'], ['setFovL', 'setFov'], ['setBobL', 'setBob'], ['setVolL', 'setVol'], ['setLangL', 'setLang']]) {
    byId(id).textContent = T(k);
  }
  const resOpts = ['res0', 'res1', 'res15', 'res2', 'res3'];
  [...elRes.options].forEach((o, i) => { o.textContent = T(resOpts[i]); });
  for (const option of elRd.options) option.textContent = T('rd' + option.value);
  [...elVisuals.options].forEach((o, i) => { o.textContent = T('visuals' + i); });
  elBob.options[0].textContent = T('on');
  elBob.options[1].textContent = T('off');
  elRm.options[0].textContent = T('on');
  elRm.options[1].textContent = T('off');
  [...elDiff.options].forEach((o, i) => { o.textContent = T(DIFF_LABELS[i] ?? ''); });
  const rows = IS_TOUCH_DEVICE
    ? [['thMove', 'thMoveD'], ['thLook', 'thLookD'], ['thAction', 'thActionD'], ['thJump', 'thJumpD'], ['thBar', 'thBarD']]
    : [['hMove', 'hMoveD'], ['hLook', 'hLookD'], ['hJump', 'hJumpD'], ['hShore', 'hShoreD'], ['hShift', 'hShiftD'], ['hCtrl', 'hCtrlD'], ['hDblW', 'hDblWD'], ['hQ', 'hQD'], ['hBow', 'hBowD'], ['hDbl', 'hDblD'], ['hX', 'hXD'], ['hMine', 'hMineD'], ['hAtk', 'hAtkD'], ['hPlace', 'hPlaceD'], ['hE', 'hED'], ['hV', 'hVD'], ['hNum', 'hNumD'], ['hM', 'hMD'], ['hF5', 'hF5D'], ['hMap', 'hMapD'], ['hSurv', 'hSurvD']];
  byId('helpGrid').innerHTML = rows.map(([a, b]) => `<span><b>${T(a)}</b></span><span>${T(b)}</span>`).join('');
  elLang.value = lang;
  refreshSettingsUI();
  document.dispatchEvent(new Event('mcc-languagechange'));
}
applyLang();

export function heldItem() { const s = slots[selIdx]; return s && isItem(s.type) && !isBlockItem(s.type) ? ITEMS[s.type] : null; }

/* ============================================================
   成就页（D98）：只读面板，L 键开关（E / Esc 关闭）
============================================================ */
let achvEl: HTMLElement | null = null;
let achvBody: HTMLElement | null = null;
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
    // 统一浮层面板（共享工厂，见 src/ui/panels.ts）
    const p = createOverlayPanel({
      id: 'achvPanel', className: 'text',
      parent: (document.getElementById('hud') || document.body) as HTMLElement,
    });
    achvEl = p.el;
    achvBody = p.bodyEl;
    achvEl.style.width = 'min(420px,92vw)';
    achvEl.style.maxHeight = '70vh';
  }
  if (achvBody) achvBody.innerHTML = renderAchv();
  setPanelOpen(achvEl, true);
  achvOpen = true;
  markPanelOpen('achvPanel');
  releaseGameInput(false);
}
export function closeAchvPanel(): void {
  if (!achvOpen || !achvEl) return;
  setPanelOpen(achvEl, false);
  achvOpen = false;
  closePanelAndResume();
}
/* —— 面板注册表：与其它面板同一套显隐 / 关闭语义 —— */
registerPanel({ id: 'achvPanel', isOpen: () => achvOpen, close: () => closeAchvPanel(), hotkeys: false });
export function toggleAchvPanel(): void { if (achvOpen) closeAchvPanel(); else openAchvPanel(); }

/* ============================================================
   统计页（R14-C D419）：只读面板，J 键开关（E / Esc 关闭）
============================================================ */
let statsEl: HTMLElement | null = null;
let statsBody: HTMLElement | null = null;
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
    const p = createOverlayPanel({
      id: 'statsPanel', className: 'text',
      parent: (document.getElementById('hud') || document.body) as HTMLElement,
    });
    statsEl = p.el;
    statsBody = p.bodyEl;
    statsEl.style.width = 'min(380px,92vw)';
    statsEl.style.maxHeight = '70vh';
  }
  if (statsBody) statsBody.innerHTML = renderStats();
  setPanelOpen(statsEl, true);
  statsOpen = true;
  markPanelOpen('statsPanel');
  releaseGameInput(false);
}
export function closeStatsPanel(): void {
  if (!statsOpen || !statsEl) return;
  setPanelOpen(statsEl, false);
  statsOpen = false;
  closePanelAndResume();
}
registerPanel({ id: 'statsPanel', isOpen: () => statsOpen, close: () => closeStatsPanel(), hotkeys: false });
export function toggleStatsPanel(): void { if (statsOpen) closeStatsPanel(); else openStatsPanel(); }

/* 测试就绪信号：menus.ts 顶层的全部 UI 绑定（含设置面板控件）至此已挂完。
 * test/browser/ux_walkthrough.mjs 用它替代「静态 DOM 存在」判定，消除 dev server
 * transform 未完成时点击落空的竞态。 */
(window as { __mcUiReady?: boolean }).__mcUiReady = true;
