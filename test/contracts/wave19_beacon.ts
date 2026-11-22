/* 契约测试：Wave19 信标补全（增益选择数据层 + DOM 浮层 + 光束）—— node 直跑：
 *   node test/contracts/wave19_beacon.ts
 *
 * 覆盖：
 *   A. 数据层（wonder_r35_beacon，纯逻辑，无 document 环境）
 *      1. beaconPowerSlots：tier 0/1/2/3/4 → 0/1/1/2/2（越界等级向端点钳制）
 *      2. beaconRegenAmp：tier 0/1/2/3/4 → 0/0/1/0/2
 *      3. setBeaconPower：写入 / 同槽覆盖 / 越界槽位拒绝 / 未知效果拒绝
 *      4. beaconEffectsFor：tier1 speed 只 1 项；tier2 追加再生 I；tier4 追加再生 II；
 *         tier0 空；tier3 双选 2 项（未选第二项时不硬塞默认）
 *      5. openBeaconUI 在无 document 环境返回 false 且不抛
 *   B. 光束（three 真实：真 Scene/Geometry/Material）
 *      6. 每个信标一根圆柱：半径 0.35 / 高 320 / additive / transparent / depthWrite=false /
 *         位置贴方块中心 + 默认青白；已选效果改色；透明度呼吸；列表变化增删
 *   C. DOM 浮层（beacon_ui 真实 + 迷你 fake DOM）
 *      7. 标题「信 标」、tier1 → 1 列 5 按钮、颜色边框、当前选择高亮
 *      8. 点击写入选择并关闭；tier3 → 2 列 10 按钮、副槽写入；E / Esc 关闭；tier0 拒绝
 *
 * 运行方式（同 r65_r66 自打包模式）：rolldown 自打包；blocks 以桩替换（信标纯逻辑不依赖
 * 方块表真实数值），three 走真实模块。A 包无 banner（验证无 document 降级），B 包注入
 * 迷你 DOM 桩（appendChild/remove/addEventListener/click/dataset/style）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* 迷你 DOM 桩（仅覆盖 beacon_ui 使用的 API）：元素带 style/dataset/children/listeners，
 * addEventListener 记录、click()/dispatch() 触发；document 记录 keydown 监听。 */
const DOM_BANNER = `
function __mkEl(tag) {
  const el = {
    tagName: tag, style: {}, dataset: {}, children: [], _listeners: {}, parentNode: null,
    textContent: '', className: '', id: '', type: '',
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    setAttribute(k, v) { this.dataset[k] = v; },
    addEventListener(t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); },
    removeEventListener(t, f) { const a = this._listeners[t]; if (a) { const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); } },
    dispatch(t, ev) { for (const f of (this._listeners[t] || []).slice()) f(ev); },
    click() { this.dispatch('click', { preventDefault() {} }); },
  };
  return el;
}
const __body = __mkEl('body');
const __docListeners = {};
globalThis.document = {
  createElement: __mkEl,
  body: __body,
  addEventListener(t, f) { (__docListeners[t] = __docListeners[t] || []).push(f); },
  removeEventListener(t, f) { const a = __docListeners[t]; if (a) { const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); } },
  dispatch(t, ev) { for (const f of (__docListeners[t] || []).slice()) f(ev); },
  getElementById() { return null; },
  pointerLockElement: null,
};
globalThis.window = globalThis;
`;

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp, banner: string) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[2] : null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const wasmUrlStub = {
    name: name + '-wasm-url-stub',
    resolveId(source: string) {
      return /\.wasm\?url$/.test(source) ? 'stub:wasm-url' : null;
    },
    load(id: string) {
      return id === 'stub:wasm-url' ? "export default 'mcvoxel.wasm';" : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never, wasmUrlStub as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner });
  await built.close();
  const outDir = path.join(tmpDir, name + '_out');
  mkdirSync(outDir, { recursive: true });
  const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
  for (const c of gen.output) {
    if (c === entryChunk) continue;
    writeFileSync(path.join(outDir, c.fileName), c.code);
  }
  const bundlePath = path.join(outDir, name + '.mjs');
  writeFileSync(bundlePath, entryChunk.code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const approx = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/* 信标模块只依赖 blocks 的 7 个常量（基座集合 + 配方），以桩替换避免拉入整张方块表。 */
const BLOCKS_STUB = `
export const GLASS = 11, OBSIDIAN = 35, IT_NETHER_STAR = 635;
export const IRON_BLOCK = 31, GOLD_BLOCK = 32, DIAMOND_BLOCK = 33, EMERALD_BLOCK = 53, COPPER_BLOCK = 52;
`;

const ENTRY = `
import * as B from '../../src/wonder_r35_beacon';
import * as UI from '../../src/beacon_ui';
import * as THREE from 'three';
export { B, UI, THREE };
`;

/* ==================== 包 A：数据层 + 光束（无 document） ==================== */
const A = await bundle('wave19_beacon', ENTRY, { blocks: BLOCKS_STUB }, /^(\.\.\/\.\.\/)?\.?\/?(blocks)$/, '');
{
  const B = A.B as {
    BEACON_POWER_LIST: ReadonlyArray<{ id: string; name: string; color: string; effectId: string; amp: number }>;
    BEACON_MAX_SLOTS: number;
    BEACON_BEAM_RADIUS: number;
    BEACON_BEAM_HEIGHT: number;
    BEACON_BEAM_DEFAULT_COLOR: number;
    beaconPowerSlots: (t: number) => number;
    beaconRegenAmp: (t: number) => number;
    setBeaconPower: (x: number, y: number, z: number, slot: number, id: string) => boolean;
    getBeaconPower: (x: number, y: number, z: number) => string[];
    beaconEffectsFor: (x: number, y: number, z: number, t: number) => Array<{ id: string; seconds: number; amp: number }>;
    updateBeaconBeams: (s: unknown, dt: number, list: Array<{ x: number; y: number; z: number }>) => void;
  };
  const UI = A.UI as {
    openBeaconUI: (x: number, y: number, z: number, tier: number) => boolean;
    beaconUIState: () => { open: boolean; x: number; y: number; z: number; tier: number; selected: string[] };
  };
  const THREE = A.THREE as typeof import('three');

  /* —— 1/2. 槽位与再生档位 —— */
  const slotCases: Array<[number, number]> = [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2]];
  for (const [t, want] of slotCases) {
    const got = B.beaconPowerSlots(t);
    check(got === want, `beaconPowerSlots(${t}) → ${want}（实际 ${got}）`);
  }
  check(B.beaconPowerSlots(5) === 2, '越界高等级向端点钳制（5 → 2）');
  const regenCases: Array<[number, number]> = [[0, 0], [1, 0], [2, 1], [3, 0], [4, 2]];
  for (const [t, want] of regenCases) {
    const got = B.beaconRegenAmp(t);
    check(got === want, `beaconRegenAmp(${t}) → ${want}（实际 ${got}）`);
  }

  /* —— 3. 选择表读写 —— */
  check(B.BEACON_POWER_LIST.length === 5, `增益列表 5 项（实际 ${B.BEACON_POWER_LIST.length}）`);
  const ids = B.BEACON_POWER_LIST.map(p => p.id);
  check(['speed', 'haste', 'resistance', 'jump_boost', 'strength'].every(id => ids.includes(id)), '官方 5 项 id 齐全');
  check(B.BEACON_POWER_LIST.every(p => /^#[0-9a-fA-F]{6}$/.test(p.color) && p.name.length > 0 && p.effectId.length > 0),
    '每项含中文名 / hex 颜色 / effectId');
  const jump = B.BEACON_POWER_LIST.find(p => p.id === 'jump_boost')!;
  check(jump.effectId === 'jumpBoost', `跳跃提升映射到 effects.ts 的 camelCase id（实际 ${jump.effectId}）`);

  const P = { x: 4, y: 70, z: -9 };
  check(JSON.stringify(B.getBeaconPower(P.x, P.y, P.z)) === '["speed"]', '未设置 → 默认 speed');
  check(B.setBeaconPower(P.x, P.y, P.z, 0, 'haste') === true, 'slot0 写入 haste');
  check(JSON.stringify(B.getBeaconPower(P.x, P.y, P.z)) === '["haste"]', '读回 slot0 = haste');
  check(B.setBeaconPower(P.x, P.y, P.z, 0, 'strength') === true, '同槽覆盖 strength');
  check(JSON.stringify(B.getBeaconPower(P.x, P.y, P.z)) === '["strength"]', '覆盖后读回 strength（长度仍 1）');
  check(B.setBeaconPower(P.x, P.y, P.z, 2, 'speed') === false, 'slot 2 越界拒绝');
  check(B.setBeaconPower(P.x, P.y, P.z, -1, 'speed') === false, 'slot -1 越界拒绝');
  check(B.setBeaconPower(P.x, P.y, P.z, 1.5, 'speed') === false, '非整数 slot 拒绝');
  check(B.setBeaconPower(P.x, P.y, P.z, 0, 'nope') === false, '未知效果拒绝');
  check(JSON.stringify(B.getBeaconPower(P.x, P.y, P.z)) === '["strength"]', '拒绝路径不改表');
  check(B.setBeaconPower(P.x, P.y, P.z, 1, 'resistance') === true, 'slot1 写入 resistance');
  check(JSON.stringify(B.getBeaconPower(P.x, P.y, P.z)) === '["strength","resistance"]', '双槽选择长度 2');
  // 读取返回副本：改动不污染表
  const snapshot = B.getBeaconPower(P.x, P.y, P.z);
  snapshot[0] = 'speed';
  check(JSON.stringify(B.getBeaconPower(P.x, P.y, P.z)) === '["strength","resistance"]', 'getBeaconPower 返回副本');

  /* —— 4. beaconEffectsFor —— */
  const Q = { x: -12, y: 64, z: 30 };
  check(B.beaconEffectsFor(Q.x, Q.y, Q.z, 0).length === 0, 'tier0 无效果');
  const e1 = B.beaconEffectsFor(Q.x, Q.y, Q.z, 1);
  check(e1.length === 1 && e1[0].id === 'speed' && e1[0].amp === 0, 'tier1 默认仅 speed I');
  const e2 = B.beaconEffectsFor(Q.x, Q.y, Q.z, 2);
  check(e2.length === 2 && e2[0].id === 'speed' && e2[1].id === 'regeneration' && e2[1].amp === 1,
    `tier2 = speed + 再生 I（实际 ${JSON.stringify(e2)}）`);
  const e3 = B.beaconEffectsFor(Q.x, Q.y, Q.z, 3);
  check(e3.length === 1, 'tier3 未选第二项时只有 1 项（不硬塞默认）');
  const e4 = B.beaconEffectsFor(Q.x, Q.y, Q.z, 4);
  check(e4.length === 2 && e4[1].id === 'regeneration' && e4[1].amp === 2,
    `tier4 = speed + 再生 II（实际 ${JSON.stringify(e4)}）`);
  B.setBeaconPower(Q.x, Q.y, Q.z, 0, 'haste');
  B.setBeaconPower(Q.x, Q.y, Q.z, 1, 'strength');
  const e4b = B.beaconEffectsFor(Q.x, Q.y, Q.z, 4);
  check(e4b.length === 3 && e4b[0].id === 'haste' && e4b[1].id === 'strength' && e4b[2].id === 'regeneration',
    `tier4 双选 + 再生 = 3 项（实际 ${JSON.stringify(e4b)}）`);
  const e1b = B.beaconEffectsFor(Q.x, Q.y, Q.z, 1);
  check(e1b.length === 1 && e1b[0].id === 'haste', 'tier1 只取主槽（副槽被截断）');
  const e2b = B.beaconEffectsFor(Q.x, Q.y, Q.z, 2);
  check(e2b.length === 2 && e2b[0].id === 'haste' && e2b[1].id === 'regeneration' && e2b[1].amp === 1,
    'tier2 只取主槽 + 再生 I（副槽不生效）');

  /* —— 5. 无 document 降级 —— */
  check((globalThis as Record<string, unknown>).document === undefined, '包 A 运行环境无 document（前提）');
  let uiThrew = false;
  let uiRet: boolean | null = null;
  try { uiRet = UI.openBeaconUI(1, 2, 3, 4); } catch { uiThrew = true; }
  check(uiThrew === false && uiRet === false, '无 document：openBeaconUI 返回 false 且不抛');
  const us = UI.beaconUIState();
  check(us.open === false && us.selected.length === 0, '无 document：beaconUIState 为关闭空态');

  /* —— 6. 光束 —— */
  const scene = new THREE.Scene();
  check(B.BEACON_BEAM_RADIUS === 0.35 && B.BEACON_BEAM_HEIGHT === 320, '光束常量 半径 0.35 / 高 320');
  B.updateBeaconBeams(scene, 1, []);
  check(scene.children.length === 0, '空列表不建光束');

  B.updateBeaconBeams(scene, 0, [{ x: 5, y: 70, z: -3 }]);
  check(scene.children.length === 1, '单信标建 1 根光束');
  const mesh = scene.children[0] as import('three').Mesh;
  const geo = mesh.geometry as import('three').CylinderGeometry;
  const mat = mesh.material as import('three').MeshBasicMaterial;
  check(geo.parameters.radiusTop === 0.35 && geo.parameters.radiusBottom === 0.35 && geo.parameters.height === 320,
    `圆柱参数 半径 0.35 / 高 320（实际 ${geo.parameters.radiusTop}/${geo.parameters.height}）`);
  check(mat.transparent === true && mat.depthWrite === false && mat.blending === THREE.AdditiveBlending,
    '材质 additive / transparent / 关闭深度写入');
  check(mesh.position.x === 5.5 && approx(mesh.position.y, 70 + 160, 1e-6) && mesh.position.z === -2.5,
    `光束落在方块中心且向上延伸（实际 ${mesh.position.x}/${mesh.position.y}/${mesh.position.z}）`);
  check(mat.color.getHex() === B.BEACON_BEAM_DEFAULT_COLOR, '未选择效果 → 默认青白');
  const op1 = mat.opacity;
  check(op1 >= 0.219 && op1 <= 0.321, `呼吸透明度在 [0.22,0.32]（实际 ${op1}）`);
  B.updateBeaconBeams(scene, 0.8, [{ x: 5, y: 70, z: -3 }]);
  check(Math.abs(mat.opacity - op1) > 1e-6, 'dt 推进后透明度随 sin 变化');

  B.setBeaconPower(5, 70, -3, 0, 'strength');
  B.updateBeaconBeams(scene, 0.1, [{ x: 5, y: 70, z: -3 }]);
  const strengthColor = parseInt('ff7b6b', 16);
  check(mat.color.getHex() === strengthColor, `首个已选效果改色（strength → #ff7b6b，实际 #${mat.color.getHexString()}）`);

  B.updateBeaconBeams(scene, 0.1, [{ x: 1, y: 2, z: 3 }]);
  check(scene.children.length === 1, '列表变化：旧光束移除、新光束保留 1 根');
  const moved = scene.children[0] as import('three').Mesh;
  check(moved.position.x === 1.5 && moved.position.z === 3.5, '新光束贴新信标位置');
  B.updateBeaconBeams(scene, 0.1, []);
  check(scene.children.length === 0, '信标移除后光束删除');

  let beamThrew = false;
  try {
    B.updateBeaconBeams(null as unknown as import('three').Scene, 0.1, [{ x: 0, y: 0, z: 0 }]);
  } catch { beamThrew = true; }
  check(beamThrew === false, 'scene 缺失：安全返回不抛');
}

/* ==================== 包 B：DOM 浮层（迷你 fake DOM） ==================== */
const C = await bundle('wave19_beacon_ui', ENTRY, { blocks: BLOCKS_STUB }, /^(\.\.\/\.\.\/)?\.?\/?(blocks)$/, DOM_BANNER);
{
  type FakeEl = {
    style: Record<string, string>;
    dataset: Record<string, string>;
    children: FakeEl[];
    textContent: string;
    click: () => void;
    dispatch: (t: string, ev: unknown) => void;
  };
  const B = C.B as {
    BEACON_POWER_LIST: ReadonlyArray<{ id: string; name: string; color: string }>;
    setBeaconPower: (x: number, y: number, z: number, slot: number, id: string) => boolean;
    getBeaconPower: (x: number, y: number, z: number) => string[];
  };
  const UI = C.UI as {
    openBeaconUI: (x: number, y: number, z: number, tier: number, onChoose?: (slot: number, id: string) => void) => boolean;
    closeBeaconUI: () => void;
    beaconUIState: () => { open: boolean; x: number; y: number; z: number; tier: number; selected: string[] };
  };
  const body = (globalThis as unknown as { document: { body: FakeEl; dispatch: (t: string, ev: unknown) => void } }).document.body;
  const doc = (globalThis as unknown as { document: { body: FakeEl; dispatch: (t: string, ev: unknown) => void } }).document;
  const walk = (el: FakeEl, out: FakeEl[] = []): FakeEl[] => {
    out.push(el);
    for (const c of el.children ?? []) walk(c, out);
    return out;
  };
  const panel = (): FakeEl | undefined => body.children.find(c => c.dataset && c.dataset.beacon === 'panel');
  const buttons = (): FakeEl[] => {
    const p = panel();
    return p ? walk(p).filter(e => e.dataset && e.dataset.power) : [];
  };

  /* —— 7. tier1：1 列 5 按钮 / 标题 / 边框 / 高亮 —— */
  let chose: Array<[number, string]> = [];
  const opened = UI.openBeaconUI(10, 70, 10, 1, (slot, id) => { chose.push([slot, id]); });
  check(opened === true, 'tier1 打开成功');
  const st = UI.beaconUIState();
  check(st.open === true && st.x === 10 && st.y === 70 && st.z === 10 && st.tier === 1, '状态记录坐标与等级');
  check(JSON.stringify(st.selected) === '["speed"]', '默认选择 speed 高亮数据');
  const p1 = panel();
  check(p1 != null, '动态创建浮层（不依赖 index.html）');
  const titleEl = walk(p1!).find(e => e.dataset && e.dataset.beacon === 'title');
  check(titleEl != null && titleEl.textContent === '信 标', '标题「信 标」');
  const btns1 = buttons();
  check(btns1.length === 5, `tier1 显示 5 个效果按钮（实际 ${btns1.length}）`);
  check(btns1.every(b => b.dataset.slot === '0'), 'tier1 全部属于主槽');
  const hasteBtn = btns1.find(b => b.dataset.power === 'haste')!;
  const hasteColor = B.BEACON_POWER_LIST.find(p => p.id === 'haste')!.color;
  check(hasteBtn.style.border === `2px solid ${hasteColor}`, `按钮颜色边框（${hasteBtn.style.border}）`);
  check(hasteBtn.textContent === '急迫', '按钮中文名');
  const speedBtn = btns1.find(b => b.dataset.power === 'speed')!;
  check(speedBtn.style.background.includes('0.3)') && hasteBtn.style.background.includes('0.85)'),
    '已有选择高亮（speed 亮 / haste 暗）');

  speedBtn.click();
  check(chose.length === 1 && chose[0][0] === 0 && chose[0][1] === 'speed', 'onChoose 回调收到槽位与效果');
  check(UI.beaconUIState().open === false && panel() === undefined, '点击后关闭浮层并移除 DOM');
  check(JSON.stringify(B.getBeaconPower(10, 70, 10)) === '["speed"]', '点击写入 setBeaconPower');

  /* —— 8. tier3：2 列 10 按钮 / 副槽写入 / E·Esc 关闭 / tier0 拒绝 —— */
  check(UI.openBeaconUI(20, 70, 20, 3) === true, 'tier3 打开成功');
  const btns3 = buttons();
  check(btns3.length === 10, `tier3 显示 2 列 × 5 = 10 按钮（实际 ${btns3.length}）`);
  check(btns3.filter(b => b.dataset.slot === '1').length === 5, '副槽 5 个按钮');
  const slot1Strength = btns3.find(b => b.dataset.slot === '1' && b.dataset.power === 'strength')!;
  slot1Strength.click();
  check(JSON.stringify(B.getBeaconPower(20, 70, 20)) === '["speed","strength"]',
    `副槽写入且主槽补默认 speed（实际 ${JSON.stringify(B.getBeaconPower(20, 70, 20))}）`);
  check(UI.beaconUIState().open === false, '副槽点击后同样关闭');

  UI.openBeaconUI(30, 70, 30, 4);
  check(UI.beaconUIState().open === true, 'tier4 再次打开');
  doc.dispatch('keydown', { key: 'Escape', preventDefault() {} });
  check(UI.beaconUIState().open === false && panel() === undefined, 'Esc 关闭浮层');
  UI.openBeaconUI(31, 70, 31, 4);
  doc.dispatch('keydown', { key: 'e', preventDefault() {} });
  check(UI.beaconUIState().open === false && panel() === undefined, 'E 键关闭浮层');

  check(UI.openBeaconUI(40, 70, 40, 0) === false && UI.beaconUIState().open === false, 'tier0 打开被拒绝');

  // 关闭清理不抛（重复调用安全）
  let closeThrew = false;
  try { UI.closeBeaconUI(); UI.closeBeaconUI(); } catch { closeThrew = true; }
  check(closeThrew === false, 'closeBeaconUI 幂等且不抛');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
