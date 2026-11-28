/* 契约测试共享脚手架（供 test/contracts/*.ts 共用）
 *
 * 背景：91 个契约每个都重复一遍「写入口 ts → rolldown 打包 → 写 bundle → import → 清理」
 * 的样板（约 2900 行逐字重复）。本文件把这套样板收敛成两个入口：
 *   - bundleContract(name, opts)：打包并 import 一个契约 bundle，返回模块命名空间；
 *   - makeChecker()：assert.ok 式断言包装 + 活计数器。
 *
 * 不变量（重构后必须保持）：
 *   1. 断言表达式、失败信息文本、check 条数完全由各契约文件原样保留，本文件不参与判定；
 *   2. 每个契约的 banner（浏览器全局 shim）逐字保留，见下方 BANNER_* 常量；
 *   3. rolldown 的 input 键 / transform / plugins 逐个契约保留，不做统一化；
 *   4. 临时目录固定在 node_modules/.tmp-contracts.<pid> —— 与 test/contracts_group_runner.mjs
 *      同层，保证入口文件里 '../../src/...' 的相对深度与原契约完全一致。
 */
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

/** 进程隔离的临时目录（入口文件与 bundle 都落在这里，深度与原契约一致）。 */
export const TMP_DIR = path.join(ROOT, 'node_modules', `.tmp-contracts.${process.pid}`);
// 契约可能在调用 bundleContract 之前先往该目录写辅助模块（钩子/桩），故这里先建好。
mkdirSync(TMP_DIR, { recursive: true });

/** 同进程内多契约的序号：文件名带序号，避免同进程内互相覆盖。 */
let seq = 0;

/** 桩模式：
 *  - leaf     原契约 leafStubs 变体：限定 '/src/' 导入方或入口文件，用 match 的第 2 组取模块名；
 *  - importer 原契约 stubPlugin 变体：限定导入方路径，模块名取 './xxx' 形式；
 *  - relpath  原契约 r80_mobs 变体：按相对路径形态直接取模块名。 */
export type StubMode = 'leaf' | 'importer' | 'relpath';

export interface StubSpec {
  /** 模块名 → 桩源码。 */
  sources: Record<string, string>;
  /** 模块名匹配正则（leaf/importer 模式使用）。 */
  match?: RegExp;
  mode?: StubMode;
}

export interface BundleOptions {
  /** 入口 ts 源码（放在 TMP_DIR 下，入口内用 '../../src/...' 引真实模块）。 */
  entrySource: string;
  /** 浏览器全局 shim，注入 bundle 顶部（缺省 = 空 banner，与原契约一致）。 */
  banner?: string;
  /** rolldown 的 input 键（对应原契约的 input: { key: entryPath }）。 */
  inputName?: string;
  /** 入口文件名（不含 .ts）。部分契约的桩插件按入口文件名匹配导入方，必须逐字保留。 */
  entryFile?: string;
  /** rolldown transform 选项；不传 = 与原契约一致（不启用 transform）。 */
  transform?: unknown;
  /** 额外插件（与桩插件叠加）。 */
  plugins?: unknown[];
  /** 桩插件（内部按 name 构造，保证与入口文件名的匹配规则一致）。 */
  stub?: StubSpec;
  /** 额外的临时模块（钩子/桩文件），键为同目录下的相对文件名。 */
  extraFiles?: Record<string, string>;
  /** platform（默认 'node'）。 */
  platform?: string;
  /** 临时目录覆盖（默认进程隔离目录）。少数契约的入口用 '../../../src/...' 三级相对路径，
   *  需要一个三级深度的目录（node_modules/.tmp/<name>-<pid>）。 */
  tmpDir?: string;
}

/** 构造桩插件：三种匹配语义逐字沿用原契约的 resolveId/load 实现。 */
function makeStubPlugin(name: string, spec: StubSpec, entryBase: string) {
  const mode = spec.mode ?? 'leaf';
  const sources = spec.sources;
  return {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (mode === 'relpath') {
        // ./x（src 内部相对引用）与 ../../src/x（虚拟入口直引）统一映射到桩
        const m = /^(?:\.\.?\/)+(?:src\/)?([a-z_]+)$/.exec(source);
        if (m && sources[m[1]] !== undefined) return 'stub:' + m[1];
        return null;
      }
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (mode === 'leaf') {
        if (!imp.includes('/src/') && !imp.includes(entryBase)) return null;
        const m = spec.match!.exec(source.replace(/^\.\//, ''));
        return m ? 'stub:' + m[2] : null;
      }
      // importer
      if (!spec.match!.test(imp)) return null;
      const m = /^\.\/([a-z_]+)$/.exec(source);
      if (m && sources[m[1]] !== undefined) return 'stub:' + m[1];
      return null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? sources[id.slice(5)] : null;
    },
  };
}

/** `?url` 是 Vite 专有后缀，裸 rolldown 不认（Windows 报 ERROR_INVALID_NAME）——
 *  契约不测 wasm 内核，这里替换成占位 URL（逐字沿用 r65_r66 的实现）。 */
export function wasmUrlStubPlugin(name: string) {
  return {
    name: name + '-wasm-url-stub',
    resolveId(source: string) {
      return /\.wasm\?url$/.test(source) ? 'stub:wasm-url' : null;
    },
    load(id: string) {
      return id === 'stub:wasm-url' ? "export default 'mcvoxel.wasm';" : null;
    },
  };
}

/**
 * 打包并 import 一个契约 bundle。
 *
 * 流程与原契约逐字一致：写入口 ts → rolldown(input/platform[/transform][/plugins]) →
 * generate({format:'esm', banner}) → 写 bundle → import → 尽力清理临时文件。
 */
export async function bundleContract(name: string, opts: BundleOptions): Promise<any> {
  const dir = opts.tmpDir ?? TMP_DIR;
  mkdirSync(dir, { recursive: true });
  // 入口文件名逐字沿用原契约（桩插件靠它识别「来自入口的导入」），仅追加序号防同进程覆盖。
  const id = seq++;
  const entryPath = path.join(dir, `${opts.entryFile ?? name + '_entry'}_${id}.ts`);
  for (const [rel, src] of Object.entries(opts.extraFiles ?? {})) {
    writeFileSync(path.join(dir, rel), src);
  }
  writeFileSync(entryPath, opts.entrySource);
  const plugins = [...(opts.plugins ?? [])];
  if (opts.stub) plugins.push(makeStubPlugin(name, opts.stub, opts.entryFile ?? name + '_entry') as never);
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [opts.inputName ?? name]: entryPath },
    platform: opts.platform ?? 'node',
    ...(opts.transform === undefined ? {} : { transform: opts.transform }),
    ...(plugins.length ? { plugins } : {}),
  });
  const banner = opts.banner ?? '';
  const gen = await built.generate({ format: 'esm', banner });
  await built.close();
  // 多分片输出：主入口与 worker 入口共享模块时 rolldown 会额外切出共享 chunk，
  // 入口 chunk 以相对路径 import 它们 —— 只落盘入口 chunk 会 ERR_MODULE_NOT_FOUND，
  // 其余分片必须一并写出（按本 bundle 独立目录，避免并行契约互串）。
  const chunks = gen.output as Array<{ code: string; fileName: string; isEntry?: boolean }>;
  const entryChunk = chunks.find((c) => c.isEntry) ?? chunks[0];
  const others = chunks.filter((c) => c !== entryChunk);
  let bundlePath: string;
  if (others.length === 0) {
    bundlePath = path.join(dir, `${name}_${id}.mjs`);
    writeFileSync(bundlePath, entryChunk.code);
  } else {
    const outDir = path.join(dir, `${name}_${id}_out`);
    mkdirSync(outDir, { recursive: true });
    for (const c of others) writeFileSync(path.join(outDir, c.fileName), c.code);
    // banner 必须落在入口 chunk（多分片时 rolldown 可能只注入到 output[0]）。
    const code = banner && !entryChunk.code.includes(banner) ? banner + entryChunk.code : entryChunk.code;
    bundlePath = path.join(outDir, `${name}_${id}.mjs`);
    writeFileSync(bundlePath, code);
  }
  const M = await import(pathToFileURL(bundlePath).href);
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete 阈值可能 fail-closed */ }
  return M;
}

/** 活计数器：既是数字（valueOf/toString），又能直接进 JSON.stringify（toJSON）。 */
export interface Counter {
  /** 手动补记一条断言（原契约里零散的 checks++ 用它）。 */
  inc(): void;
  valueOf(): number;
  toString(): string;
  toJSON(): number;
}

export interface Checker {
  /** assert.ok 式断言：失败即抛 AssertionError（带 message）。计数先自增后断言，与原契约同序。 */
  check(ok: unknown, message: string): void;
  /** 当前断言计数（活引用）。 */
  readonly checks: Counter;
}

/** 断言包装：check(ok, msg) 语义与原契约的 assert.ok 式断言完全一致。 */
export function makeChecker(): Checker {
  let n = 0;
  const checks: Counter = {
    inc() { n++; },
    valueOf() { return n; },
    toString() { return String(n); },
    toJSON() { return n; },
  };
  return {
    check(ok: unknown, message: string) { n++; assert.ok(ok, message); },
    checks,
  };
}

/* ---- 各契约共用的浏览器全局 shim（逐字保留自原契约的 BANNER） ---- */

/** 19 个契约共用：anvil_grindstone.ts, batch10.ts, batch6c.ts, batch9.ts, bed_geometry.ts, crafting_grid.ts … */
export const BANNER_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/** 6 个契约共用：atlas_capacity.ts, r73_r74.ts, r77_deco.ts, r79_quick_wins.ts, w7_agri.ts, wave14_copper_automation.ts */
export const BANNER_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/** 11 个契约共用：batch6a.ts, batch6b.ts, batch7a.ts, batch7b.ts, redstone.ts, redstone7.ts … */
export const BANNER_MIN = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

/** 2 个契约共用：batch7c.ts, batch7d.ts */
export const BANNER_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

/** 1 个契约共用：batch8a.ts */
export const BANNER_PROXY_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
// 2D 上下文代理：吞掉任意属性读写与方法调用（makePixIcon 的 fillRect/fillStyle 等）
const ctx2d = new Proxy({}, {
  get: (t, p) => (p === 'measureText' ? () => ({ width: 0 }) : () => {}),
  set: () => true,
});
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => ctx2d, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

/** 1 个契约共用：batch8b.ts */
export const BANNER_PROXY_BODY_PERF_DOC_2 = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const ctx2d = new Proxy({}, {
  get: (t, p) => (p === 'measureText' ? () => ({ width: 0 }) : () => {}),
  set: () => true,
});
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => ctx2d, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

/** 3 个契约共用：batch_r58.ts, dye_sheep.ts, r69_r70.ts */
export const BANNER_HTML_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/** 5 个契约共用：batchc.ts, creeper.ts, difficulty.ts, enchant_combat.ts, wave16_explore.ts */
export const BANNER_RAF_CTX_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

/** 3 个契约共用：batchd.ts, r62_cmds.ts, r63_r64.ts */
export const BANNER_RAF_CTX_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

/** 3 个契约共用：batche.ts, batchf.ts, batchg.ts */
export const BANNER_RAF_CTX_BODY_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
`;

/** 1 个契约共用：batchi.ts */
export const BANNER_RAF_CTX_BODY_DOC_2 = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
`;

/** 2 个契约共用：batchj.ts, lod_urgent.ts */
export const BANNER_NAV = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ navigator 只读 */ }
`;

/** 2 个契约共用：end.ts, end_city.ts */
export const BANNER_END_BODY_DOC = `
globalThis.location = new URL('http://localhost/?world=end&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

/** 1 个契约共用：honey_compost.ts */
export const BANNER_HTML_BODY_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {},
  classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {}, setAttribute() {},
  getContext: () => null, width: 0, height: 0, textContent: '', title: '', parentNode: null, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
`;

/** 1 个契约共用：nether.ts */
export const BANNER_NETHER_BODY_DOC = `
globalThis.location = new URL('http://localhost/?world=nether&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

/** 2 个契约共用：nether2.ts, r89_nether_deep.ts */
export const BANNER_NETHER_RAF_CTX_DOC = `
globalThis.location = new URL('http://localhost/?world=nether&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

/** 2 个契约共用：r27_r37_families.ts, r39_families.ts */
export const BANNER_FANTASY_DOC = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/** 2 个契约共用：r40_sticky.ts, r41_piston_anim.ts */
export const BANNER_BODY_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

/** 2 个契约共用：r59_deco.ts, r61_deco2.ts */
export const BANNER_CTX_HTML_BODY_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.devicePixelRatio = 1;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.getComputedStyle = () => ({ display: 'block', getPropertyValue: () => '' });
// 契约只走纯逻辑路径，但整包图里仍有模块作用域的 DOM 触碰（menus.ts 的
// document.querySelector(...).closest(...)、brew/furnace 的 document.body.appendChild、
// main/input 的 window.addEventListener…）→ 假 DOM 需覆盖这些形状，否则导入即抛。
// 2D 上下文用 Proxy 兜底：任何未实现的绘制方法一律空转（契约不校验像素）。
const fakeCtx2d = () => {
  const known = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createConicGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 0 }),
  };
  const store = Object.create(null);
  return new Proxy(store, {
    get(t, p) {
      if (p in t) return t[p];
      if (p in known) return known[p];
      if (typeof p === 'symbol') return undefined;
      return () => {};
    },
    set(t, p, v) { t[p] = v; return true; },
  });
};
const fakeEl = () => {
  const el = { appendChild() {}, removeChild() {}, insertBefore() {}, append() {}, remove() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    style: {}, dataset: {}, setAttribute() {}, getAttribute: () => null,
    getContext: (kind) => (kind === '2d' ? fakeCtx2d() : null),
    width: 0, height: 0, value: '', checked: false, textContent: '', innerHTML: '', title: '',
    selectedIndex: 0, children: [], childNodes: [], nextSibling: null, parentNode: null,
    options: [{ textContent: '', value: '' }, { textContent: '', value: '' }],
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    closest: () => fakeEl(), querySelector: () => fakeEl(), querySelectorAll: () => [],
    focus() {}, blur() {}, click() {} };
  el.parentNode = el; // 元素自引用：parentNode.insertBefore(...) 链可空转
  return el;
};
globalThis.document = {
  getElementById: () => fakeEl(), createElement: () => fakeEl(),
  querySelector: () => fakeEl(), querySelectorAll: () => [],
  body: fakeEl(), documentElement: fakeEl(), pointerLockElement: null,
  title: '', visibilityState: 'visible',
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, exitPointerLock() {},
};
`;

/** 2 个契约共用：r65_r66.ts, wave19_polish.ts */
export const BANNER_RAF_CTX_BODY_PERF_DOC_2 = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeGradient = () => ({ addColorStop() {} });
const fakeCtx = {
  fillStyle: '', strokeStyle: '', globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
  drawImage() {}, clearRect() {}, fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
  save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {}, setLineDash() {},
  createRadialGradient: fakeGradient, createLinearGradient: fakeGradient, createPattern() { return null; },
  getImageData() { return { data: new Uint8ClampedArray(4) }; }, putImageData() {},
};
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
const __created = [];
globalThis.__created = __created;
globalThis.document = { getElementById: () => fakeEl(), createElement: () => { const el = fakeEl(); __created.push(el); return el; }, addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

/** 2 个契约共用：r71_r72.ts, r75_r76.ts */
export const BANNER_RAF_CTX_HTML_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeGradient = () => ({ addColorStop() {} });
const fakeCtx = {
  fillStyle: '', strokeStyle: '', globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
  drawImage() {}, clearRect() {}, fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
  save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {}, setLineDash() {},
  createRadialGradient: fakeGradient, createLinearGradient: fakeGradient, createPattern() { return null; },
  getImageData() { return { data: new Uint8ClampedArray(4) }; }, putImageData() {},
};
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

/** 4 个契约共用：r80_mobs.ts, r86_wave8.ts, r87_wave9.ts, r88_hostile_spawners.ts */
export const BANNER_HTML_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/** 1 个契约共用：r84_brew_wave6.ts */
export const BANNER_PERF = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

/** 2 个契约共用：trading.ts, village_economy.ts */
export const BANNER_DOC_2 = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {}, getContext: () => ({ clearRect() {}, setTransform() {}, drawImage() {}, fillRect() {}, fillText() {} }), width: 0, height: 0, textContent: '' });
globalThis.document = { getElementById: () => null, createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

/** 3 个契约共用：water_chest.ts, wire_wasm.ts, world_far_read.ts */
export const BANNER_DOC_3 = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null,
  addEventListener() {}, removeEventListener() {} };
`;

/** 1 个契约共用：wave12_end_deep.ts */
export const BANNER_END_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?world=end&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, textContent: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {},
  removeEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/** 1 个契约共用：wave15_interactive_growth.ts */
export const BANNER_RAF_HTML_BODY_PERF_DOC = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, textContent: '', innerHTML: '', title: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/** 2 个契约共用：wave16_fire.ts, wave17_survival.ts */
export const BANNER_DOC_4 = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { getElementById: () => null, createElement: () => ({ getContext: () => null }), addEventListener() {} };
`;

/** 1 个契约共用：wave19_light.ts */
export const BANNER_RAF = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
`;

/** 1 个契约共用：wave19_mode_button.ts */
export const BANNER_RAF_DOC = `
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

