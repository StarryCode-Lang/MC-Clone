/* 契约：R92 生存/创造快捷切换按钮 —— node test/contracts/wave19_mode_button.ts
 * 一个自打包 bundle：真实 mode_button.ts + config/creative/DOM 桩。
 * 覆盖：模式标签、toggle 翻转、按钮文字与配色同步、点击/未锁定 V/输入框聚焦跳过、
 *       指针锁定交给 input.ts、全局 __syncModeButton 钩子、config._setCreative 自动同步。 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.window = globalThis;
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = (fn) => { fn(); return 0; };
class FakeEl {
  constructor(id) { this.id = id; this.textContent = ''; this.attrs = {}; this.listeners = {};
    this.style = {}; this.offsetParent = {};
    this._creative = false; this.classList = { toggle: (_c, on) => { this._creative = !!on; },
      add() {}, remove() {}, contains: () => this._creative }; }
  getBoundingClientRect() {
    const s = this.style || {}, w = 72, h = 30;
    const num = (v) => typeof v === 'string' && v.endsWith('px') ? parseFloat(v) : null;
    const left = num(s.left) ?? (num(s.right) !== null ? globalThis.innerWidth - num(s.right) - w : 0);
    const top = num(s.top) ?? (num(s.bottom) !== null ? globalThis.innerHeight - num(s.bottom) - h : 0);
    return { left, top, right: left + w, bottom: top + h, width: w, height: h };
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {} }); }
}
globalThis.HTMLInputElement = class HTMLInputElement {};
globalThis.HTMLTextAreaElement = class HTMLTextAreaElement {};
globalThis.HTMLSelectElement = class HTMLSelectElement {};
globalThis.__els = { btnMode: new FakeEl('btnMode'), tBtnMode: new FakeEl('tBtnMode') };
globalThis.document = {
  getElementById: (id) => globalThis.__els[id] || null,
  addEventListener(type, fn) { (globalThis.__docListeners ||= {})[type] = ((globalThis.__docListeners || {})[type] || []).concat(fn); },
  activeElement: null, pointerLockElement: null,
};
`;

const CONFIG_STUB = `
export let creative = false;
export const lang = 'zh';
export function T(k) { return k === 'modeCreative' ? '创造' : k === 'modeSurvival' ? '生存' : k; }
export function _setCreative(v) {
  creative = v;
  const sync = globalThis.__syncModeButton;
  if (sync) sync();
}
export function setCreativeFlag(v) { creative = v; } // 测试直接改状态（不触发钩子）
`;
const CREATIVE_STUB = `
import { _setCreative, T } from './config';
export function setCreative(on) { _setCreative(on); }
export function showToast() {}
`;

const entryPath = path.join(tmpDir, 'wave19_mode_button_entry.ts');
writeFileSync(entryPath, `
import { initModeButton, toggleGameMode, syncModeButton, modeLabel, layoutModeButton } from '../../src/mode_button';
export { initModeButton, toggleGameMode, syncModeButton, modeLabel, layoutModeButton };
export { creative, setCreativeFlag } from './config';
`);
const { rolldown } = await import('rolldown');
const stubs: Record<string, string> = { config: CONFIG_STUB, creative: CREATIVE_STUB };
const built = await rolldown({
  input: { wave19_mode_button: entryPath }, platform: 'node',
  plugins: [{
    name: 'mode-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes('wave19_mode_button_entry') && !imp.startsWith('stub:')) return null;
      const m = /^(?:\.\.\/\.\.\/)?\.?\/?(config|creative)$/.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[1] : null;
    },
    load(id: string) { return id.startsWith('stub:') ? stubs[id.slice(5)] : null; },
  } as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const file = path.join(tmpDir, 'wave19_mode_button.mjs');
writeFileSync(file, gen.output[0].code);
const M = await import(pathToFileURL(file).href) as Record<string, any>;
try { rmSync(file, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const g = globalThis as any;
const hud = g.__els.btnMode, touch = g.__els.tBtnMode;

/* ===== 1. 初始化与标签 ===== */
M.initModeButton();
check(M.modeLabel() === '生存', '初始生存模式标签');
check(hud.textContent === '生存 · V' && touch.textContent === '生存', 'HUD/触屏按钮初始文字');
check(!hud._creative && !touch._creative, '初始非创造配色');
check(typeof g.__syncModeButton === 'function', '全局 __syncModeButton 已注册（供 config._setCreative 调用）');

/* ===== 2. 点击按钮切换 ===== */
hud.click();
check(M.creative === true, '点击 HUD 按钮 → 创造模式');
check(M.modeLabel() === '创造' && hud.textContent === '创造 · V', '按钮文字同步为创造');
check(hud._creative && touch._creative, '创造态配色同步（HUD + 触屏）');
check(hud.attrs['aria-label'].includes('创造'), 'aria-label 随模式更新');
hud.click();
check(M.creative === false && hud.textContent === '生存 · V', '再次点击 → 回到生存（可逆）');

/* ===== 3. toggleGameMode / syncModeButton 纯入口 ===== */
M.toggleGameMode();
check(M.creative === true, 'toggleGameMode 翻转');
M.setCreativeFlag(false); // 模拟 /gamemode / 读档直接改状态
M.syncModeButton();
check(hud.textContent === '生存 · V', 'syncModeButton 可手动对齐外部状态');
M.toggleGameMode();
check(M.creative === true, '恢复创造态');

/* ===== 4. 未锁定按 V 生效，输入框聚焦/锁定态跳过 ===== */
const key = (init: any = {}) => {
  const e = { code: 'KeyV', repeat: false, preventDefault() { this.prevented = true; }, prevented: false, ...init };
  for (const fn of (g.__docListeners || {}).keydown || []) fn(e);
  return e;
};
M.setCreativeFlag(false); M.syncModeButton();
const e1 = key();
check(M.creative === true && e1.prevented, '未锁定且无输入框 → V 切换并阻止默认');
M.setCreativeFlag(false); M.syncModeButton();
g.document.activeElement = new g.HTMLInputElement();
key();
check(M.creative === false, '输入框聚焦时 V 不切换（命令条/命名框安全）');
g.document.activeElement = null;
g.document.pointerLockElement = { fake: true };
key();
check(M.creative === false, '指针锁定时交给 input.ts，本模块不重复切换');
g.document.pointerLockElement = null;
key({ code: 'KeyW' });
check(M.creative === false, '非 V 键不响应');

/* ===== 5. 幂等 ===== */
M.setCreativeFlag(false); M.syncModeButton();
M.initModeButton();
check(hud.textContent === '生存 · V', '重复 init 不破坏状态（幂等）');

/* ===== 6. 视口自适应布局 ===== */
delete g.__els.tBtnMode; // 模拟桌面（无触屏按钮），让锚点判定只含 HUD 硬约束
g.innerWidth = 1280; g.innerHeight = 720;
M.layoutModeButton();
check(hud.style.top === '95px' && hud.style.right === '13px', `宽屏默认锚点（指南针下方右侧）: top=${hud.style.top} right=${hud.style.right}`);
check(g.__mcLayoutDebug.chosen === 0, '宽屏选中第 1 锚点');
g.innerWidth = 320; g.innerHeight = 240;
M.layoutModeButton();
check(hud.style.left === '8px' && hud.style.top === '8px', `极矮窗口退到左上角: left=${hud.style.left} top=${hud.style.top}`);
check(g.__mcLayoutDebug.chosen === 1, '极矮窗口选中第 2 锚点（避免压住血量条）');
check(hud.style.fontSize !== '' && hud.style.padding !== '', '字号/内边距随视口缩放');
g.innerWidth = 1920; g.innerHeight = 1080;
M.layoutModeButton();
check(hud.style.top === '98px' && hud.style.fontSize === '14px', '放大窗口后重新排布且字号回升');

/* ===== 7. 源码守卫 ===== */
{
  const src = readFileSync(path.join(root, 'src', 'mode_button.ts'), 'utf8');
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  const touch = readFileSync(path.join(root, 'src', 'touch.ts'), 'utf8');
  check(/addEventListener\('resize'/.test(src) && /ResizeObserver/.test(src), '监听 resize + HUD 元素 ResizeObserver');
  check(/clamp\(/.test(html) && /max-width:calc\(100vw/.test(html), 'CSS 用 clamp/视口单位而非固定断点');
  check(!/@media \(max-width:560px\) \{ #btnMode/.test(html), '不再有把按钮固定到 84px 的错误断点');
  check(/clamp\(/.test(touch) && /#tBtnMode/.test(touch), '触屏模式按钮同样随视口缩放');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
