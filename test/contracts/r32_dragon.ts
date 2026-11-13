/* 契约测试：R32-B 末影龙 Boss 纯逻辑 —— node 直跑：node test/contracts/r32_dragon.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r32_dragon.ts —— DRAGON_STATS / PHASES / dragonNextPhase / dragonSteer /
 *                               buildDragonMesh / ritualProgress / DRAGON_ACHIEVEMENT
 *
 * 覆盖：
 *   1. DRAGON_STATS：hp 200、dmg 10、exp 500、eggItem === 633（工作站 629-632 之后的空闲 ext 段）
 *   2. dragonNextPhase 状态机表驱动（含 hp<50 狂暴提前冲撞）
 *   3. dragonSteer 纯度：冻结入参不抛错、JSON 快照不变；orbit 期望点水平距 altar ≈ orbitR ±2
 *   4. ritualProgress：30s 单步 done；10s ×3 累计 done 且 charged≈1；10s ×1 charged≈0.33
 *   5. buildDragonMesh：返回 THREE.Group、children ≥ 8（身+头+2翼+3尾+2眼）、parent === null（场景无关）
 *   6. DRAGON_ACHIEVEMENT.id === 'freeTheEnd'
 *   7. THREE / hash2 打包后 import 正常
 *
 * 运行方式与 r31_mansion.ts 同构：src 模块以无扩展名说明符互相引用，用项目自带的 rolldown
 * 打包为单文件 ESM 后 import。本模块只依赖 three + noise（无 config/浏览器全局访问），
 * 无需 DOM shim 与渲染桩。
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
const entryPath = path.join(tmpDir, 'r32_dragon_entry.ts');
writeFileSync(entryPath, `
import * as A from '../../src/wonder_r32_dragon';
import { hash2 } from '../../src/noise';
import * as THREE from 'three';
export { A, hash2, THREE };
`);

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm' });
await built.close();
const bundlePath = path.join(tmpDir, `r32_dragon_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A, THREE = M.THREE;

  /* —— 1. 属性表 —— */
  check(A.DRAGON_STATS.hp === 200, `hp 200（实际 ${A.DRAGON_STATS.hp}）`);
  check(A.DRAGON_STATS.dmg === 10, `dmg 10（实际 ${A.DRAGON_STATS.dmg}）`);
  check(A.DRAGON_STATS.exp === 500, `exp 500（实际 ${A.DRAGON_STATS.exp}）`);
  check(A.DRAGON_STATS.eggItem === 633, `eggItem === 633（实际 ${A.DRAGON_STATS.eggItem}）`);
  check(A.DRAGON_STATS.orbitR === 24 && A.DRAGON_STATS.hitW === 7 && A.DRAGON_STATS.hitH === 4,
    `orbitR 24 / hitbox 7×4（实际 ${A.DRAGON_STATS.orbitR}/${A.DRAGON_STATS.hitW}×${A.DRAGON_STATS.hitH}）`);

  /* —— 2. dragonNextPhase 状态机表驱动 —— */
  check(JSON.stringify(A.PHASES) === JSON.stringify(['orbit', 'charge', 'rest']),
    `PHASES = [orbit, charge, rest]（实际 ${A.PHASES.join(',')}）`);
  const cases: Array<[string, number, number, number, string]> = [
    ['orbit', 12.1, 200, 0.2, 'charge'], // 12s 到时 + rand<0.6 → 冲撞
    ['orbit', 12.1, 200, 0.8, 'rest'],   // 12s 到时 + rand≥0.6 → 恢复
    ['charge', 4.1, 200, 0.5, 'orbit'],  // 冲撞 4s 结束回盘旋
    ['rest', 3.1, 200, 0.5, 'orbit'],    // 恢复 3s 结束回盘旋
    ['orbit', 13, 40, 0.2, 'charge'],    // hp<50 且 rand<0.3 → 狂暴提前冲撞
  ];
  for (const [phase, phaseT, hp, rand, want] of cases) {
    const got = A.dragonNextPhase(phase as any, phaseT, hp, rand);
    check(got === want, `dragonNextPhase(${phase},${phaseT},hp${hp},${rand}) → ${want}（实际 ${got}）`);
  }

  /* —— 3. dragonSteer 纯度 + orbit 轨道半径 —— */
  const pos = Object.freeze({ x: 10, y: 30, z: -8 });
  const altar = Object.freeze({ x: 100, y: 64, z: 200 });
  const snapP = JSON.stringify(pos), snapA = JSON.stringify(altar);
  for (const ph of A.PHASES) {
    let pt: any = null;
    try { pt = A.dragonSteer(pos, altar, ph, 1, 5.5); } catch (e) { check(false, `dragonSteer(${ph}) 冻结入参不应抛错：${e}`); }
    check(pt != null && Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z),
      `dragonSteer(${ph}) 返回有限坐标（实际 ${pt ? `${pt.x.toFixed(1)},${pt.y.toFixed(1)},${pt.z.toFixed(1)}` : 'null'}）`);
  }
  check(JSON.stringify(pos) === snapP && JSON.stringify(altar) === snapA, 'dragonSteer 不修改入参（JSON 快照一致）');
  const orb = A.dragonSteer(pos, altar, 'orbit', 1, 5.5);
  const hd = Math.hypot(orb.x - altar.x, orb.z - altar.z);
  check(Math.abs(hd - A.DRAGON_STATS.orbitR) <= 2, `orbit 期望点水平距 altar ≈ orbitR=24 ±2（实际 ${hd.toFixed(2)}）`);

  /* —— 4. ritualProgress —— */
  const r1 = A.ritualProgress(30, 0);
  check(r1.done === true && r1.charged >= 1, `dt=30 → done true（charged=${r1.charged}）`);
  let acc = 0, done3 = false;
  for (let i = 0; i < 3; i++) { const r = A.ritualProgress(10, acc); acc = r.charged; done3 = r.done; }
  check(done3 === true && Math.abs(acc - 1) < 1e-9, `累计 dt=10 ×3 → done true、charged≈1（实际 done=${done3}, charged=${acc}）`);
  const r10 = A.ritualProgress(10, 0);
  check(Math.abs(r10.charged - 1 / 3) < 0.01 && r10.done === false, `dt=10 ×1 → charged≈0.33 未完成（实际 ${r10.charged.toFixed(3)}, done=${r10.done}）`);

  /* —— 5. buildDragonMesh —— */
  const g = A.buildDragonMesh();
  check(g instanceof THREE.Group, `buildDragonMesh 返回 THREE.Group（实际 ${g ? g.constructor.name : 'null'}）`);
  check(g.children.length >= 8, `children ≥ 8（身+头+2翼+3尾+2眼，实际 ${g.children.length}）`);
  check(g.parent === null, '场景无关（未 add 到任何 scene，parent === null）');

  /* —— 6. 成就 —— */
  check(A.DRAGON_ACHIEVEMENT.id === 'freeTheEnd' && A.DRAGON_ACHIEVEMENT.zh === '解放末地' && A.DRAGON_ACHIEVEMENT.en === 'Free the End',
    `DRAGON_ACHIEVEMENT = freeTheEnd / 解放末地 / Free the End（实际 ${A.DRAGON_ACHIEVEMENT.id}）`);

  /* —— 7. THREE / hash2 打包后可用 —— */
  check(typeof THREE.Group === 'function', 'THREE 打包后 import 正常（Group 构造器可用）');
  check(M.hash2(1, 2, 3) === M.hash2(1, 2, 3), 'hash2 确定性（同参同值，dragonSteer 相位偏移依赖）');

  console.log(`R32 DRAGON CONTRACTS PASS: ${checks} checks`);
}

run(M);
