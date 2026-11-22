/* 第15波（交互方块与生长系）：告示牌 / 悬挂式告示牌文字与编辑
 *
 * 设计：
 *   - 文字按坐标存运行时 Map（不落方块 ID——NBT 语义的项目近似），随存档 signs 字段持久化；
 *   - 站立牌朝向存 sign_facing.ts 零依赖侧表（与文字记录同步恢复）；
 *   - 右键打开自包含 textarea（同 R80 命名牌输入条模式）；Enter 保存 / Shift+Enter 换行 / Esc 取消；
 *   - 世界内文字：准星指向告示牌时显示 DOM 浮层（不新建世界网格/纹理——性能守则第 3 条）；
 *   - 4 行 × 每行 15 字符（官方 Sign 编辑框口径，超长截断）。
 */
import { T } from './config';
import { isAnySign, SIGN_LINES, SIGN_LINE_CHARS } from './blocks';
import { markSaveDirty } from './savedata';
import { setStandingSignFacing, standingSignFacingOf, clearStandingSignFacing } from './sign_facing';

export interface SignRecord { facing: number; lines: string[] }
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
const signs = new Map<string, SignRecord>();

/** 放置时登记（空白文字 + 站立朝向）。读档恢复同入口。 */
export function registerSign(x: number, y: number, z: number, facing = 0, lines?: string[]): void {
  const f = ((facing | 0) % 4 + 4) % 4;
  signs.set(keyOf(x, y, z), { facing: f, lines: lines ? lines.slice(0, SIGN_LINES) : [] });
  if (standingSignFacingOf(x, y, z) !== f) setStandingSignFacing(x, y, z, f);
}
/** 告示牌文字（未登记返回空数组）。 */
export function signTextAt(x: number, y: number, z: number): string[] {
  return signs.get(keyOf(x, y, z))?.lines.slice() ?? [];
}
/** 站立式朝向（未登记默认 0）。 */
export function signFacingAt(x: number, y: number, z: number): number {
  return signs.get(keyOf(x, y, z))?.facing ?? standingSignFacingOf(x, y, z);
}
/** 移除记录（破坏/替换时由 world 钩子与 interaction 调用）。 */
export function removeSignAt(x: number, y: number, z: number): void {
  if (signs.delete(keyOf(x, y, z))) markSaveDirty();
  clearStandingSignFacing(x, y, z);
}
/** 写入文字（保存时调用）：清洗行（去尾空白、截断 15 字符、最多 4 行）。 */
export function setSignText(x: number, y: number, z: number, lines: string[]): void {
  const rec = signs.get(keyOf(x, y, z));
  if (!rec) return;
  rec.lines = lines.slice(0, SIGN_LINES).map(l => l.replace(/\s+$/g, '').slice(0, SIGN_LINE_CHARS));
  markSaveDirty();
}
/** 序列化（save.ts 经 globalThis 钩子调用，避免循环导入）。 */
export function serializeSigns(): Record<string, [number, string[]]> {
  const out: Record<string, [number, string[]]> = {};
  for (const [k, r] of signs) out[k] = [r.facing, r.lines.slice()];
  return out;
}
/** 恢复（校验在 savedata；这里再做防御性截断）。 */
export function restoreSigns(obj: unknown): void {
  signs.clear();
  if (!obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (!Array.isArray(v) || v.length !== 2) continue;
    const facing = v[0], raw = v[1];
    if (!Number.isInteger(facing) || !Array.isArray(raw)) continue;
    const [x, y, z] = k.split(',').map(Number);
    if (![x, y, z].every(Number.isFinite)) continue;
    const lines = raw.filter((s): s is string => typeof s === 'string')
      .slice(0, SIGN_LINES).map(s => s.slice(0, SIGN_LINE_CHARS));
    registerSign(x!, y!, z!, facing as number, lines);
  }
}
(globalThis as Record<string, unknown>).__signSerializer = serializeSigns;
(globalThis as Record<string, unknown>).__signRestorer = restoreSigns;
(globalThis as Record<string, unknown>).__mcSignRemoved = (x: number, y: number, z: number) => removeSignAt(x, y, z);

/* —— 编辑框（自包含 overlay，同 R80 命名牌输入条）—— */
let editor: HTMLTextAreaElement | null = null;
let hintEl: HTMLDivElement | null = null;
let editTarget: { x: number; y: number; z: number } | null = null;

function ensureEditor(): void {
  if (editor) return;
  editor = document.createElement('textarea');
  editor.id = 'signEditor';
  editor.rows = 4;
  editor.maxLength = SIGN_LINES * (SIGN_LINE_CHARS + 1);
  editor.style.cssText = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:60;display:none;' +
    'width:min(420px,72vw);height:92px;padding:8px 12px;resize:none;font:14px monospace;color:#fff;' +
    'background:rgba(0,0,0,.78);border:1px solid #8a6a3a;border-radius:4px;outline:none;line-height:1.35;';
  editor.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); closeSignEditor(); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitSignEditor(); }
  });
  document.body.appendChild(editor);
  hintEl = document.createElement('div');
  hintEl.style.cssText = 'position:fixed;left:50%;bottom:calc(18% + 96px);transform:translateX(-50%);z-index:60;display:none;' +
    'font:12px monospace;color:#d8c8a0;text-shadow:0 1px 0 #000;pointer-events:none;';
  hintEl.textContent = T('signHint');
  document.body.appendChild(hintEl);
}
/** 右键告示牌：打开编辑框（已有文字回填）。 */
export function openSignEditor(x: number, y: number, z: number): void {
  ensureEditor();
  // 命令 /setblock 等方式放置的牌没有登记记录：补一条空白记录，保证可编辑/可落档。
  if (!signs.has(keyOf(x, y, z))) registerSign(x, y, z, 0);
  editTarget = { x, y, z };
  if (editor) { editor.style.display = 'block'; editor.value = signTextAt(x, y, z).join('\n'); }
  if (hintEl) hintEl.style.display = 'block';
  setTimeout(() => editor?.focus(), 0);
}
function closeSignEditor(): void {
  editTarget = null;
  if (editor) { editor.style.display = 'none'; editor.blur(); }
  if (hintEl) hintEl.style.display = 'none';
}
function commitSignEditor(): void {
  const tgt = editTarget;
  if (!tgt || !editor) return;
  setSignText(tgt.x, tgt.y, tgt.z, editor.value.split('\n'));
  closeSignEditor();
}
/** 测试/autotest 钩子。 */
export function resetSignEditor(): void {
  closeSignEditor();
  if (editor) { editor.remove(); editor = null; }
  if (hintEl) { hintEl.remove(); hintEl = null; }
}
export function signEditorState(): { open: boolean; text: string; target: { x: number; y: number; z: number } | null } {
  return { open: !!editor && editor.style.display === 'block', text: editor?.value ?? '', target: editTarget };
}
export function signCount(): number { return signs.size; }
export function resetSigns(): void { signs.clear(); resetSignEditor(); }

/* —— 准星指向时的文字浮层（与 R80 生物名牌同型 DOM 覆盖层）—— */
let labelEl: HTMLDivElement | null = null;
export function updateSignLabel(target: { x: number; y: number; z: number; b: number } | null): void {
  if (!labelEl) {
    labelEl = document.createElement('div');
    labelEl.style.cssText = 'position:fixed;left:50%;bottom:27%;transform:translateX(-50%);z-index:40;pointer-events:none;display:none;' +
      'white-space:pre;text-align:center;font:bold 14px monospace;color:#fff;text-shadow:1px 1px 0 #202020;opacity:.95;';
    document.body.appendChild(labelEl);
  }
  const isSign = target && isAnySign(target.b);
  const lines = isSign ? signTextAt(target!.x, target!.y, target!.z) : [];
  if (isSign && lines.some(l => l.length > 0)) {
    labelEl.textContent = lines.join('\n');
    labelEl.style.display = 'block';
  } else labelEl.style.display = 'none';
}