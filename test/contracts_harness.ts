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
export function relativeStubName(source: string): string | undefined {
  return /^(?:\.\.?\/)+(?:[a-z_][\w]*\/)*([a-z_][\w]*)(?:\.ts)?$/.exec(source)?.[1];
}

function makeStubPlugin(name: string, spec: StubSpec, entryBase: string) {
  const mode = spec.mode ?? 'leaf';
  const sources = spec.sources;
  return {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      const relativeModule = relativeStubName(source);
      if (mode === 'relpath') {
        if (relativeModule && sources[relativeModule] !== undefined) return 'stub:' + relativeModule;
        return null;
      }
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (mode === 'leaf') {
        if (!imp.includes('/src/') && !imp.includes(entryBase)) return null;
        const m = spec.match!.exec(source.replace(/^\.\//, '')) ??
          (relativeModule ? spec.match!.exec(relativeModule) : null);
        return m ? 'stub:' + m[2] : null;
      }
      // importer
      if (!spec.match!.test(imp)) return null;
      if (relativeModule && sources[relativeModule] !== undefined) return 'stub:' + relativeModule;
      return null;
    },
    load(id: string) {
      if (!id.startsWith('stub:')) return null;
      const mod = id.slice(5);
      const src = sources[mod];
      // 27+9 背包：src/save.ts 直接 import 了 inventory 的 backpack/BACKPACK_SLOTS/refreshStorageUI。
      // 各契约的 inventory 桩不逐字维护这三个新增导出，这里统一补齐（桩只为满足链接，不参与断言）。
      if (mod === 'inventory' && src !== undefined && !/BACKPACK_SLOTS/.test(src)) {
        return src + '\nexport const BACKPACK_SLOTS = 27;\nexport const backpack = new Array(27).fill(null);\nexport function refreshStorageUI() {}';
      }
      return src;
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
  let built;
  try {
    built = await rolldown({
      input: { [opts.inputName ?? name]: entryPath },
      platform: opts.platform ?? 'node',
      ...(opts.transform === undefined ? {} : { transform: opts.transform }),
      ...(plugins.length ? { plugins } : {}),
    });
  } catch (err) {
    // 打包期错误（如桩缺导出 MISSING_EXPORT）带上契约名，便于成组运行时定位。
    throw new Error(`[契约 ${name}] 打包失败: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
  const banner = opts.banner ?? '';
  let gen;
  try {
    gen = await built.generate({ format: 'esm', banner });
  } catch (err) {
    throw new Error(`[契约 ${name}] 产物生成失败: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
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

/* ---- 常用桩库：跨契约逐字重复的桩源码（从 test/contracts/*.ts 的高频版本原样收录） ----
 * 背景：68 个契约各自手写 STUB_SOURCE，其中大量桩段逐字重复（input/inventory/creative/
 * armor/savedata/lighting…）。本表按「出现频次最高的逐字版本」收录这些桩源；契约文件里用
 * `SHARED_STUBS.input` 等引用替换各自的手写副本，打包输入与原文件逐字节一致（CRLF 版本
 * 以 \r\n 转义原样保留）。
 * 约定：同名导出但行为不同的变体绝不合并，用后缀区分（input_sprint / input_locked 等）；
 * 与 SHARED_STUBS 值仅换行符或语句顺序不同的版本也按原值保留（不强行归并）。 */
export const SHARED_STUBS: Record<string, string> = {
  /** 19 处逐字共用（batch7c / lapis / smithing / r80_mobs / wave12_end_deep 等） */
  input: 'export function _setMouseL() {} export function _setMouseR() {}\nexport function lockPointer() {} export function releaseGameInput() {}\nexport const overlayEl = { style: {} };',
  /** 6 契约共用（batchc / creeper / difficulty / nether2 / r89_nether_deep / wave16_explore） */
  input_sprint: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\nexport function releaseGameInput() {}\nexport const sprintLatch = false;',
  /** 6 契约共用（batchd / batche / batchf / batchg / r62_cmds / r63_r64） */
  input_locked: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\nexport function releaseGameInput() {}\nexport const sprintLatch = false;\nexport const overlayEl = null;\nexport const locked = false;',
  /** 12 处逐字共用（batch7c / crafting_grid / lapis / r80_mobs / wave12_end_deep 等） */
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\nexport function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  /** 4 契约共用（difficulty / nether2 / r89_nether_deep / wave16_explore） */
  inventory_add: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function addItem() { return true; }',
  /** 3 契约共用（batchd / r62_cmds / r63_r64；given 记录 addItem 调用） */
  inventory_given: 'export const given = [];\nexport const selIdx = 0;\nexport const slots = [];\nexport function addItem(type) { given.push(type); return true; }\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function drawDurability() {}\nexport function selectSlot() {}\nexport function maxStackFor() { return 64; }\nexport function addItems() {}\nexport function durabilityFor() { return 0; }',
  /** 3 契约共用（batch_r58 / dye_sheep / r69_r70） */
  inventory_return: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\nexport function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\nexport function returnStackToHotbar() { return false; } export function swapSelectedWith() {}\nexport function addStackAtomic() { return false; }',
  /** 2 契约共用（batchf / batchg） */
  inventory_swing: 'export const given = [];\nexport const selIdx = 0;\nexport const slots = [null,null,null,null,null,null,null,null,null];\nexport function addItem() { return true; }\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function drawDurability() {}\nexport function selectSlot() {}\nexport function maxStackFor() { return 64; }\nexport function addItems() {}\nexport function durabilityFor() { return 0; }\nexport function swing() {}',
  /** 16 处逐字共用（batch7c / bed_geometry / crafting_grid / lapis / smithing 等） */
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  /** 5 契约共用（creeper / difficulty / nether2 / r89_nether_deep / wave16_explore） */
  creative_pix: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  /** 6 契约共用（batchd/r62/r63 与 batche/f/g；导出集合一致仅语句顺序不同） */
  creative_ui: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }\nexport function itemSpriteGeometry() { return {}; }\nexport function itemSpriteMaterial() { return {}; }\nexport function iconFor() { return document.createElement("canvas"); }\nexport const creative = false;\nexport function setCreative() {}\nexport function openInventory() {}\nexport function closeInventory() {}',
  /** 15 处逐字共用（batch_r58 / crafting_grid / lapis / r80_mobs / wave12_end_deep 等） */
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\nexport function unequipArmor() {}',
  /** 12 处逐字共用（batch7c / crafting_grid / lapis / smithing / w7_agri 等） */
  player_keys: 'export const keys = {};',
  /** 3 契约共用（r77_deco / r81_geology / r82_dye_wood） */
  player_pos: 'export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };\r\nexport const keys = {};',
  /** 2 契约共用（batchd / r62_cmds） */
  player_phys: 'export function isSolid() { return false; }\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport function setRespawnPos() {}\nexport const keys = {};\nexport const player = { pos: { x: 8.5, y: 64, z: 8.5, set(x,y,z){ this.x=x; this.y=y; this.z=z; } }, vel: { x:0, y:0, z:0, set(){} }, health: 20, hunger: 20, saturation: 5 };',
  /** 2 契约共用（r59_deco / r61_deco2） */
  player_full: '\r\nexport const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };\r\nexport const keys = {};\r\nexport const KEY_ALIAS = {};\r\nexport const respawnPos = { x: 0, y: 64, z: 0 };\r\nexport function setRespawnPos() {}\r\nexport function isSolid() { return false; }\r\nexport const BED_TOP_HEIGHT = 0.5625;\r\nexport const BED_FALL_DAMAGE_FACTOR = 1;\r\nexport function opaqueCullNeighbor() { return false; }\r\nexport function blockTopHeight() { return 1; }\r\nexport function drainFood() {}\r\nexport function addExhaustion() {}\r\nexport function physicsStep() {}\r\nexport let targetFov = 70;\r\nexport const SPAWN = { x: 0, y: 64, z: 0 };\r\n// 与 src/player.ts:70-92 语义对齐：复位无返回；快照返回 14 项瞬态累加器（桩值归零/ false）。\r\nexport function resetPlayerTransient() {\r\n  player.onGround = false; player.inWater = false; player.headInWater = false; player.eatT = 0;\r\n}\r\nexport function playerTransientSnapshot() {\r\n  return { eatT: player.eatT, onGround: player.onGround, inWater: player.inWater, headInWater: player.headInWater,\r\n    lavaT: 0, stepAcc: 0, swimAcc: 0, drownT: 0, regenT: 0, starveT: 0, hurtT: 0, attackT: 0,\r\n    shieldBlocking: false, shieldBlockT: 0 };\r\n}\r\n',
  /** 9 契约共用（atlas_capacity / r27_r37_families / r81_geology / w7_agri / world_far_read 等） */
  savedata: 'export function markSaveDirty() {}',
  /** 2 契约共用（r77_deco / r79_quick_wins） */
  savedata_furnaces: 'export function markSaveDirty() {}\r\nexport function serializeFurnaces(m) { return JSON.stringify([...m]); }\r\nexport function deserializeFurnaces(s) { return new Map(); }',
  /** 2 契约共用（r59_deco / r61_deco2；整包存档序列化族） */
  savedata_full: '\r\nexport const saveDirty = false;\r\nexport const saveRevision = 0;\r\nexport function markSaveDirty() {}\r\nexport function clearSaveDirty() {}\r\nexport function serializeEdits() { return []; }\r\nexport function deserializeEdits() {}\r\nexport function serializeSlot() { return null; }\r\nexport function serializeSlots() { return []; }\r\nexport function deserializeSlot() {}\r\nexport function deserializeSlots() {}\r\nexport function serializeEntities() { return []; }\r\nexport function deserializeEntities() {}\r\nexport function serializeEffects() { return []; }\r\nexport function deserializeEffects() {}\r\nexport function serializeFurnaces() { return []; }\r\nexport function deserializeFurnaces() {}\r\nexport function serializeBrews() { return []; }\r\nexport function deserializeBrews() {}\r\nexport function serializeDispensers() { return []; }\r\nexport function deserializeDispensers() {}\r\nexport function serializeHoppers() { return []; }\r\nexport function deserializeHoppers() {}\r\nexport function validateSaveData() { return true; }\r\nexport function migrateSaveData() {}\r\nexport function remapLegacyItemId(t) { return t; }\r\nexport const MAX_ENCH_ENTRIES = 0;\r\nexport function validSlot() { return true; }\r\n',
  /** 18 契约共用（batchc-e/f/g / creeper / difficulty / r62 / r63_r64 等） */
  lighting: 'export function getLightRaw() { return 0; }',
  /** 9 契约共用（crops2 / r54_r55 / r67_r68 / r73_r74 / r77 / r79 / r81 / r82 / w7_agri） */
  lighting_f0: 'export function getLightRaw() { return 0xf0; }',
  /** 2 契约共用（r59_deco / r61_deco2） */
  lighting_relight: '\r\nexport function getLightRaw() { return 0xf0; }\r\nexport function relightRegion() {}\r\nexport function relightBlockDelta() {}\r\n',
  /** 11 契约共用（batch_r58 / creeper / difficulty / dye_sheep / nether2 / r69_r70 / r80 等） */
  weather_arr: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  /** 3 契约共用（batchd / r62_cmds / r63_r64） */
  weather_toggle: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };\nexport function __setWeather(v) { weather = v; }\nexport function _setWeather(v) { weather = v; }\nexport function _setWeatherT(v) {}\nexport function columnTopAt() { return -1; }',
  /** 3 契约共用（batche / batchf / batchg） */
  weather_view: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };\nexport function columnTopAt() { return -1; }\nexport function weatherTarget() { return { fogN: 10, fogF: 100, dim: 1, rain: 0, snow: 0, gray: 0, cloudO: 0.8 }; }\nexport function _setWeather() {}\nexport function _setWeatherT() {}',
  /** 3 契约共用（crops2 / r54_r55 / w7_agri） */
  weather_wcur: 'export const wCur = { rain: 0 };',
  /** 2 契约共用（r59_deco / r61_deco2） */
  weather_full: '\r\nexport let weather = \'clear\';\r\nexport const weatherTarget = \'clear\';\r\nexport const wCur = { fogN: 0, fogF: 0, cloudO: 0, dim: 1, rain: 0, snow: 0, gray: 0 };\r\nexport function updateWeather() {}\r\nexport function setColumnTopSource() {}\r\nexport function setPrecipViewpointSource() {}\r\nexport const precipStats = { drops: 0 };\r\nexport function precipBlocked() { return false; }\r\nexport function columnTopAt() { return 0; }\r\nexport function updatePrecip() {}\r\nexport function _setWeather() {}\r\nexport function _setWeatherT() {}\r\n',
  /** 8 处逐字共用（atlas_capacity / enchant_combat / r67_r68 / r73_r74 / r77 / r79 / r81 / r82） */
  render_scene: 'export const scene = { add() {}, remove() {} };',
  /** 11 处逐字共用（batch_r58 / creeper / difficulty / dye_sheep / nether2 / orbs / r69_r70 / r80 等） */
  render_cam: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  /** 5 契约共用（batche / batchf / batchg / batchi / wave16_explore） */
  render_cam_simple: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0 } };',
  /** 3 契约共用（batchd / r62_cmds / r63_r64） */
  render_added: 'export const added = [];\nexport const scene = { add(m) { added.push(m); }, remove() {} };\nexport const camera = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0 } };',
  /** 2 契约共用（r59_deco / r61_deco2；整包渲染面） */
  render_full: '\r\nexport const scene = { add() {}, remove() {}, traverse() {}, fog: null, background: null };\r\nexport const camera = {\r\n  position: { x: 0, y: 0, z: 0, set() {}, copy() {}, addScaledVector() {} },\r\n  rotation: { order: \'YXZ\', x: 0, y: 0, z: 0 },\r\n  fov: 75, aspect: 1, near: 0.1, far: 1700,\r\n  add() {}, updateProjectionMatrix() {}, lookAt() {}, translateX() {}, translateY() {},\r\n};\r\nexport const renderer = { domElement: {}, setSize() {}, setPixelRatio() {}, render() {} };\r\nexport const canvas = { style: {}, tabIndex: 0, width: 0, height: 0,\r\n  focus() {}, requestPointerLock() {}, addEventListener() {}, removeEventListener() {}, getContext: () => null };\r\nexport const sunDir = { x: 0, y: 1, z: 0 };\r\nexport function ensureSmaa() {}\r\nexport function setSmaa() {}\r\nexport function setVisualQuality() {}\r\nexport const smaaEnabled = false;\r\nexport const postProcessing = { pp: null };\r\nexport const CLOUD_PERIOD = 64;\r\nexport const DAY_TOP = 1; export const DAY_HOR = 0.2;\r\nexport const NIGHT_TOP = 0.05; export const NIGHT_HOR = 0.02;\r\nexport const SUNSET_TOP = 0.4; export const SUNSET_HOR = 0.15;\r\nexport const _topC = { r: 0, g: 0, b: 0 };\r\nexport const _horC = { r: 0, g: 0, b: 0 };\r\nexport const _grayC = { r: 0, g: 0, b: 0 };\r\nexport const uSkyTop = { value: null }; export const uSkyHor = { value: null };\r\nexport const uSunDir = { value: null }; export const uGlowAmt = { value: 0 };\r\nexport const skyGeo = null; export const skyWeights = null;\r\nexport const stars = null; export const sun = null; export const sunGlow = null; export const moon = null;\r\nexport const cloudTex = null; export const cloudTex2 = null;\r\nexport const cloudMat = null; export const cloudMat2 = null;\r\nexport const clouds = null; export const clouds2 = null;\r\nexport function smooth01(x) { return x; }\r\n',
  /** 3 契约共用（batchd / batchi / r62_cmds） */
  world_map: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
  /** 3 契约共用（nether2 / r89_nether_deep / wave16_explore） */
  world_chunk: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }\nexport const ckeyDecode = () => [0, 0];\nexport function getChunk() { return null; }',
  /** 2 契约共用（creeper / difficulty） */
  world_getchunk: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }\nexport function getChunk() { return null; }',
  /** 2 契约共用（r77_deco / r79_quick_wins） */
  world_store: '\r\nconst store = new Map();\r\nexport const chunks = new Map();\r\nexport const ckey = (cx, cz) => cx + \',\' + cz;\r\nexport const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）\r\nexport function getBlock(x, y, z) {\r\n  if (y < 0 || y >= 512) return 0;\r\n  return store.get(x + \',\' + y + \',\' + z) ?? 0;\r\n}\r\nexport function setBlock(x, y, z, t) { store.set(x + \',\' + y + \',\' + z, t); }\r\n',
  /** 2 契约共用（r59_deco / r61_deco2） */
  world_full: '\r\nconst store = new Map();\r\nexport const chunks = new Map();\r\nexport const chunkEdits = new Map();\r\nexport const dirtyMeshes = new Map();\r\nexport const ckey = (cx, cz) => cx + \',\' + cz;\r\nexport function getBlock(x, y, z) {\r\n  if (y < 0 || y >= 512) return 0;\r\n  return store.get(x + \',\' + y + \',\' + z) ?? 0;\r\n}\r\nexport function setBlock(x, y, z, t) { store.set(x + \',\' + y + \',\' + z, t); }\r\nexport function getChunk() { return null; }\r\nexport function applyChunkEdits() {}\r\nexport function registerChunkExtCells() {} // 第0波：增量登记钩子（桩为 no-op）\r\nexport const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）\r\nexport function flushDirtyMeshes() {}\r\nexport function columnTops() { return new Map(); }\r\nexport function beginBlockBatch() {}\r\nexport function endBlockBatch() {}\r\nexport function setSyncGenAnchor() {} // getBlock 同步重建边界锚点（桩为 no-op）\r\n',
  /** 5 契约共用（batchd / batche / nether2 / r89_nether_deep / wave16_explore） */
  fx_all: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
  /** 3 契约共用（creeper / difficulty / r62_cmds） */
  fx_particles: 'export function spawnParticles() {} export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}',
  /** 3 契约共用（crops2 / r54_r55 / r67_r68；spawnDrop 捕获到 __drops） */
  fx_drops: 'export function spawnDrop(x, y, z, type) { (globalThis.__drops ||= []).push({ x, y, z, type }); }',
  /** 2 契约共用（r77_deco / r81_geology） */
  fx_flame: 'export function spawnDrop() {} export function emitFlame() {} export function emitSmoke() {}',
  /** 7 契约共用（batch_r58 / bed_geometry / dye_sheep / r69_r70 / r80_mobs 等） */
  survival_damage: 'export function damage() {}',
  /** 5 契约共用（batchc / batchd / batchf / r62_cmds / r63_r64） */
  survival_hits: 'export const hits = [];\nexport function damage(n, cause) { hits.push([n, cause]); }',
  /** 10 处逐字共用（batch7c / batch8a / crafting_grid / lapis / r83 / smithing / w7_agri 等） */
  audio_click: 'export function sndClick() {}',
  /** 3 契约共用（enchant_combat / village_economy / w7_agri） */
  audio_playnoise: 'export function playNoise() {}',
  /** 5 契约共用（batchd / batche / batchg / r62_cmds / r63_r64） */
  audio_full: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndClick() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}',
  /** 4 契约共用（creeper / difficulty / nether2 / r89_nether_deep） */
  audio_mob: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}\nexport function sndClick() {}\nexport function sndLand() {}\nexport function sndSplash() {}\nexport function sndStep() {}',
  /** 13 契约共用（batchc-e/f/g / bed_geometry / creeper / difficulty / nether2 / r62 / r63_r64 等） */
  menus: 'export function heldItem() { return null; }',
  /** 9 契约共用（batchd-e/f/g / bed_geometry / creeper / difficulty / r62 / r63_r64） */
  crops_trample: 'export function trampleFarmland() {}',
  /** 3 契约共用（nether2 / r89_nether_deep / wave16_explore；带甜浆果阶段探针） */
  crops_berry: 'export function trampleFarmland() {}\nexport function berryStageOf() { return 0; }',
  /** 9 契约共用（nether2 / r67_r68 / r73_r74 / r77 / r79 / r81 / r82 / r89 / wave16_explore） */
  atlas_tex: 'export const atlasTex = {};',
  /** 9 契约共用（nether2 / r67_r68 / r73_r74 / r77 / r79 / r81 / r82 / r89 / wave16_explore） */
  mesher_furniture: 'export const matFurniture = {};',
  /** 2 契约共用（r59_deco / r61_deco2） */
  mesher_full: '\r\nexport const uDayUniform = { value: 0 };\r\nexport const uLightsUniform = { value: [] };\r\nexport const uTimeUniform = { value: 0 };\r\nexport const uNightVision = { value: 0 };\r\nexport const matOpaque = {};\r\nexport const matTerrain = {};\r\nexport const matWater = {};\r\nexport const matFarTerrain = {};\r\nexport const matHorizon = {};\r\nexport const matWaterFar = {};\r\nexport const matWaterDirect = {};\r\nexport const matFurniture = {};\r\n',
  /** 2 契约共用（r59_deco / r61_deco2；tileUV 公式按 src/tileuv.ts 原样实现） */
  atlas_full: '\r\n// atlas.ts 是 DOM 模块（模块作用域建 canvas + getContext(\'2d\')），必须桩掉。\r\n// tileUV/TILE_PAD 是 atlas.ts 对 ./tileuv 的转出（mesher.ts:12 从 \'./atlas\' 取 tileUV），\r\n// 这里按 src/tileuv.ts 原样实现同一公式（纯函数，数值与真实实现一致）。\r\nexport const TILE_PAD = 0.0006;\r\nexport const ATLAS_COLS = 8;\r\nexport const ATLAS_ROWS = 44;\r\nexport const ATLAS_W = ATLAS_COLS * 128;\r\nexport const ATLAS_H = ATLAS_ROWS * 128;\r\nexport const tileCell = (t) => [t % ATLAS_COLS, (t / ATLAS_COLS) | 0];\r\nexport function tileUV(t) {\r\n  const [cx, cy] = tileCell(t);\r\n  const x0 = cx * 128 + 32, y0 = cy * 128 + 32;\r\n  return [x0 / ATLAS_W + TILE_PAD, 1 - (y0 + 64) / ATLAS_H + TILE_PAD, (x0 + 64) / ATLAS_W - TILE_PAD, 1 - y0 / ATLAS_H - TILE_PAD];\r\n}\r\nexport const atlasTex = {};\r\nexport const atlasCanvas = { width: ATLAS_W, height: ATLAS_H, getContext: () => null };\r\nexport const atlasCanvasW = ATLAS_W, atlasCanvasH = ATLAS_H;\r\nexport const tileAvg = [];\r\n',
  /** 7 契约共用（batchc-e/f/g / r62 / r63_r64；camDir 朝 +z） */
  interaction_fwd: 'export function camDir() { return { x: 0, y: 0, z: 1 }; }',
  /** 5 契约共用（creeper / difficulty / nether2 / r89_nether_deep / wave16_explore；target 可变探针） */
  interaction_target: 'export let target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  /** 6 契约共用（batch_r58 / dye_sheep / r69_r70 / r80_mobs 等；camDir 朝 -z） */
  interaction_back: 'export function camDir() { return { x: 0, y: 0, z: -1 }; }',
  /** 3 契约共用（batche / batchf / batchg） */
  experience_xp: 'export let xpTotal = 0;\nexport function setXpTotal(v) { xpTotal = v; }\nexport function addXp() {}\nexport function xpForLevelCheck() { return 0; }\nexport function levelFromXp() { return 0; }',
  /** 3 契约共用（batche / batchf / batchg） */
  fluid_serial: 'export function deserializeFluidFlow() {}\nexport function serializeFluidFlow() { return []; }',
  /** 4 契约共用（r77_deco / r79_quick_wins / r81_geology / r82_dye_wood） */
  chorus: 'export function noteChorusFlower() {}',
  /** 4 契约共用（r77_deco / r79_quick_wins / r81_geology / r82_dye_wood） */
  end_rules: 'export function endGatewaySite() { return null; }',
  /** 3 契约共用（r77_deco / r81_geology / r82_dye_wood） */
  worldgen_gate: 'export function heightAt() { return 64; } export function endGatewayDestination() { return null; }',
};

