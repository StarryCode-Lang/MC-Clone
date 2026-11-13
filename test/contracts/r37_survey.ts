/* 契约测试：R37 世界普查 —— node 直跑：node test/contracts/r37_survey.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r37_survey.ts —— SurveyEntry / SURVEY_RADIUS / surveyWorld /
 *                               surveyText / SURVEY_KINDS
 *
 * 覆盖：
 *   1. 奇观世界（setWorldGenContext(1337, true)）surveyWorld(8,8)：非空、每项
 *      count >= 1 且 nearest >= 0、按 nearest 升序
 *   2. SURVEY_KINDS.length >= 40（28 奇观 + 19 自然 = 47）
 *   3. surveyText 含「世界普查」与「最近」
 *   4. 奇观门控：切自然世界同点普查，FANTASY 限定类（giza/citadel 等）计数为 0
 *      （实现为零命中不产出 —— 不出现在结果中），无门控类仍命中
 *   5. 性能守卫：单次 surveyWorld < 200ms
 *
 * 运行方式与 r32_altar.ts 同构：src 模块以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的 rolldown 打包为
 * 单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'r37_survey_entry.ts');
writeFileSync(entryPath, `
import * as S from '../../src/wonder_r37_survey';
import { setWorldGenContext } from '../../src/worldgen';
export { S, setWorldGenContext };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r37_survey_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const S = M.S;

  /* —— 1. 奇观世界普查：非空 / 计数与最近距离合法 / 升序 —— */
  M.setWorldGenContext(1337, true);
  const t0 = Date.now();
  const res = S.surveyWorld(8, 8);
  const dtFirst = Date.now() - t0;
  check(res.length >= 1, `奇观世界 (8,8) 半径 ${S.SURVEY_RADIUS} 普查非空（实际 ${res.length} 类命中）`);
  check(res.every((e: any) => e.count >= 1 && e.nearest >= 0),
    `每项 count >= 1 且 nearest >= 0（异常项: ${res.filter((e: any) => e.count < 1 || e.nearest < 0).map((e: any) => e.kind).join(',') || '无'}）`);
  let sorted = true;
  for (let i = 1; i < res.length; i++) if (res[i]!.nearest < res[i - 1]!.nearest) sorted = false;
  check(sorted, `按 nearest 升序（首项 ${res[0].kind} ${res[0].nearest} 格）`);

  /* —— 2. 全类型清单 —— */
  check(S.SURVEY_KINDS.length >= 40, `SURVEY_KINDS >= 40 类（实际 ${S.SURVEY_KINDS.length}）`);

  /* —— 3. 普查文本 —— */
  const text = S.surveyText(8, 8);
  check(text.includes('世界普查') && text.includes('最近'), 'surveyText 含「世界普查」与「最近」');

  /* —— 4. 奇观门控：自然世界 FANTASY 限定类计数为 0（零命中不产出）—— */
  M.setWorldGenContext(1337, false);
  const nat = S.surveyWorld(8, 8);
  const fantasyOnly = ['giza', 'citadel', 'colossus', 'babel', 'orbital', 'inverted', 'crystal', 'helios', 'wonder', 'ring'];
  const leaked = fantasyOnly.filter(k => {
    const e = nat.find((x: any) => x.kind === k);
    return e != null && e.count !== 0;
  });
  check(leaked.length === 0, `FANTASY 限定类在自然世界计数为 0（泄漏: ${leaked.join(',') || '无'}）`);
  const giza = nat.find((x: any) => x.kind === 'giza');
  check(giza === undefined || giza.count === 0, 'giza 在自然世界普查中不出现（计数为 0）');
  check(nat.length >= 1, `自然世界普查仍非空（无门控类正常命中，实际 ${nat.length} 类）`);

  /* —— 5. 性能守卫：单次普查 < 200ms（约 4.7k 格 hash2 门控，命令一次性调用）—— */
  const t1 = Date.now();
  S.surveyWorld(8, 8);
  const dt = Date.now() - t1;
  check(dt < 200, `surveyWorld 耗时 < 200ms（实际 ${dt}ms，首次 ${dtFirst}ms）`);

  console.log(`R37 SURVEY CONTRACTS PASS: ${checks} checks`);
}
run(M);
