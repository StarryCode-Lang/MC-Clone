// 全量测试编排：node test/run_all.mjs（npm run test:all）
// 顺序：Node 侧快测（wasm 差分 / 表漂移 / 结构奇偶 / 缓存编解码）→ 无头浏览器 autotest。
// R11-B 提速：独立契约文件全部并行（fastcheck 同款编排，≈串行 1/4 时长）；
//   首两个重步骤（远景列 / gameplay 主契约）与其余 node 工具测试并行组 A，浏览器类保持串行收尾。
// 并行组任一失败 → 收集全部结果后统一报错（不再「首个失败即停」，方便一次看全）。
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const parityOutDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(parityOutDir, { recursive: true });

/* —— 串行前置：无（全部可并行）—— */
const parallelSteps = [
  ['远景多层结构与表面合并', 'node', ['test/far_columns_test.mjs']],
  ['采集、材质坐标、自然世界规则', 'node', ['test/run_contracts.mjs']],
  ['铁砧/砂轮契约（Day1）', 'node', ['test/contracts/anvil_grindstone.ts']],
  ['青金石契约（Day2）', 'node', ['test/contracts/lapis.ts']],
  ['R27 巨构内部活化契约', 'node', ['test/contracts/r27_interior.ts']],
  ['R28 奇观探索契约', 'node', ['test/contracts/r28_explore.ts']],
  ['R29 下界合金契约', 'node', ['test/contracts/r29_alloy.ts']],
  ['R30 村民工作站契约', 'node', ['test/contracts/r30_station.ts']],
  ['R31 绿林府邸契约', 'node', ['test/contracts/r31_mansion.ts']],
  ['R32 末地祭坛契约', 'node', ['test/contracts/r32_altar.ts']],
  ['R32 末影龙契约', 'node', ['test/contracts/r32_dragon.ts']],
  ['R33 埋藏宝藏契约', 'node', ['test/contracts/r33_buried.ts']],
  ['R34 凋灵契约', 'node', ['test/contracts/r34_wither.ts']],
  ['R35 信标契约', 'node', ['test/contracts/r35_beacon.ts']],
  ['R36 附魔III契约', 'node', ['test/contracts/r36_ench3.ts']],
  ['R37 世界普查契约', 'node', ['test/contracts/r37_survey.ts']],
  ['R39a 陶瓦族契约', 'node', ['test/contracts/r39a_terracotta.ts']],
  ['R39b 染色玻璃/地毯契约', 'node', ['test/contracts/r39b_glass_carpet.ts']],
  ['R39c 石族契约', 'node', ['test/contracts/r39c_stone.ts']],
  ['R39d 世界族契约', 'node', ['test/contracts/r39d_world.ts']],
  ['R39e 物品族契约', 'node', ['test/contracts/r39e_items.ts']],
  ['R39f 生物族契约', 'node', ['test/contracts/r39f_creatures.ts']],
  ['R39 manifest 总验收', 'node', ['test/contracts/r39_manifest.ts']],
  ['R40 粘液块/蜂蜜块契约', 'node', ['test/contracts/r40_sticky.ts']],
  ['R41 活塞动画/实体推挤契约', 'node', ['test/contracts/r41_piston_anim.ts']],
  ['R48 下界维度契约（地形/号段/传送门）', 'node', ['test/contracts/nether.ts']],
  ['R52 末地维度契约（虚空岛/号段/紫颂果）', 'node', ['test/contracts/end.ts']],
  ['R53 末地城契约（水晶/紫珀塔/鞘翅/龙回血）', 'node', ['test/contracts/end_city.ts']],
  ['R54+R55 农业自动化/装饰契约（蜂巢/授粉/断蒂/旗帜/玻璃板）', 'node', ['test/contracts/r54_r55.ts']],
  ['R58 繁殖深化/动物 AI 契约（冷却/汇合/幼崽跟随/羊吃草/鸡下蛋/panic）', 'node', ['test/contracts/batch_r58.ts']],
  ['R59 建筑装饰 III 契约（楼梯/台阶/墙 号段/tiles 复用/EXT_SOLID/blockGeoFor 多盒/朝向侧表）', 'node', ['test/contracts/r59_deco.ts']],
  ['R60 环境氛围契约（巨构音色/粒子色/雷声延迟/室内雨声）', 'node', ['test/contracts/r60_ambient.ts']],
  ['R61 建筑装饰 IV 契约（染色陶瓦三形/玻璃板扩展 号段/tiles 复用/EXT_SOLID/blockGeoFor/挑战光柱）', 'node', ['test/contracts/r61_deco2.ts']],
  ['R62 命令深化/成就扩展契约（配方解锁/效果清除/xp 子命令/按类清除/doFireTick/相对坐标）', 'node', ['test/contracts/r62_cmds.ts']],
  ['R63+R64 生物 III/药水附魔确认契约（史莱姆跳跃步态/女巫投药·骷髅走位·幻翼俯冲确认/强效长效链/fireres 边界/Soul Speed·Swift Sneak）', 'node', ['test/contracts/r63_r64.ts']],
  ['R65+R66 命令深化 II/性能监控/音效扩展/粒子增强契约（summon 三维坐标/title 副标题/playsound/分段热点/节拍脉冲/粒子生命周期）', 'node', ['test/contracts/r65_r66.ts']],
  ['R67+R68 农业 III/装饰 V 契约（甜浆果丛生长·采集·骨粉/仙人掌自动收获断蒂/黑石家族·平滑·切制石族 号段/tiles 复用/EXT_SOLID/blockGeoFor）', 'node', ['test/contracts/r67_r68.ts']],
  ['R69+R70 生物 IV/音效空间化契约（掠夺者巡逻队沿路点行走/狐狸睡觉·叼物/sndMobAt PannerNode 3D/巡逻号角/存档不落档）', 'node', ['test/contracts/r69_r70.ts']],
  ['R71+R72 红石 VIII/音效 III/粒子 III 契约（比较器输出强度刻度运行时色调调制/红石线形状贴图边界/维度环境音/爆炸距离衰减/粒子重力浮力/传送门粒子）', 'node', ['test/contracts/r71_r72.ts']],
  ['R73+R74 建筑装饰 VI/烹饪扩展契约（安山岩·闪长岩·花岗岩楼梯/台阶/墙 号段/tiles 复用/EXT_SOLID/blockGeoFor 多盒/烟熏炉 2× 熔炼生效·保持身份/烧烤链覆盖）', 'node', ['test/contracts/r73_r74.ts']],
  ['R75+R76 附魔扩展/红石 IX 确认契约（Mending·诅咒·冰霜行者注册与费用区间/经验修补行为级/QC/探测器天空光缩放两路径/比较器容量读数）', 'node', ['test/contracts/r75_r76.ts']],
  ['R77 建筑装饰 VII 契约（瓷砖/海晶石三形+末地石砖 号段/tiles 复用/EXT_SOLID/blockGeoFor/石英砖·末地石砖官方配方）', 'node', ['test/contracts/r77_deco.ts']],
  ['R78 下界群系契约（netherBiomeAt 确定性/地表 ext 登记/号段/EXT_SOLID/生成表群系分流/灵魂沙减速/恶魂音色）', 'node', ['test/contracts/nether2.ts']],
  ['R51 锻造台契约（升级映射/耐久附魔继承/残骸直炼）', 'node', ['test/contracts/smithing.ts']],
  ['附魔深测契约（Day3）', 'node', ['test/contracts/enchant_deep.ts']],
  ['合成网格契约（Day4）', 'node', ['test/contracts/crafting_grid.ts']],
  ['经验球契约（Day5）', 'node', ['test/contracts/orbs.ts']],
  ['难度分级契约（Day10）', 'node', ['test/contracts/difficulty.ts']],
  ['新作物契约（Day8）', 'node', ['test/contracts/crops2.ts']],
  ['床几何契约（Day6）', 'node', ['test/contracts/bed_geometry.ts']],
  ['水位与箱子契约（Day7）', 'node', ['test/contracts/water_chest.ts']],
  ['染料与羊契约（Day9）', 'node', ['test/contracts/dye_sheep.ts']],
  ['红石契约（Day11）', 'node', ['test/contracts/redstone.ts']],
  ['红石 V 契约（D613：探测器/目标方块/活塞）', 'node', ['test/contracts/redstone_ext.ts']],
  ['R57 拉杆/按钮附着编码契约（强充能精确化/附着变体/BUD 边界）', 'node', ['test/contracts/redstone7.ts']],
  ['村民交易契约（Day13）', 'node', ['test/contracts/trading.ts']],
  ['战斗保护附魔契约（Day15+24）', 'node', ['test/contracts/enchant_combat.ts']],
  ['苦力怕契约（Day14）', 'node', ['test/contracts/creeper.ts']],
  ['展示框/成就/雷暴契约（Day16-18）', 'node', ['test/contracts/batchc.ts']],
  ['命令/食物/性能守护契约（Day19-22+29）', 'node', ['test/contracts/batchd.ts']],
  ['音符/雪片/备份契约（Day25-28）', 'node', ['test/contracts/batche.ts']],
  ['爆炸/门/蛛网/药水契约（D31-35）', 'node', ['test/contracts/batchf.ts']],
  ['女巫/雪傀儡/骑乘/船契约（D36-39）', 'node', ['test/contracts/batchg.ts']],
  ['成就II/音符红石契约（D46-47）', 'node', ['test/contracts/batchi.ts']],
  ['丛林神庙/村庄铁匠铺契约（D48）', 'node', ['test/contracts/batchj.ts']],
  ['世界生成III契约（D80-85）', 'node', ['test/contracts/world3.ts']],
  ['R6-A 生物行为契约（D163-168）', 'node', ['test/contracts/batch6a.ts']],
  ['R6-B 战斗与装备契约（D169-174）', 'node', ['test/contracts/batch6b.ts']],
  ['R6-C 袭击系统契约（D175-180）', 'node', ['test/contracts/batch6c.ts']],
  ['R7-A/B/C/D 批次契约', 'node', ['test/contracts/batch7a.ts']],
  ['R7-B 药水扩展契约', 'node', ['test/contracts/batch7b.ts']],
  ['R7-C 海洋契约', 'node', ['test/contracts/batch7c.ts']],
  ['R7-D 地牢补全契约（D211-216）', 'node', ['test/contracts/batch7d.ts']],
  ['R8-A UI与成就契约（D223-228）', 'node', ['test/contracts/batch8a.ts']],
  ['R8-B 命令深化契约（D229-234）', 'node', ['test/contracts/batch8b.ts']],
  ['R9-B/F 世界与变体生物契约（D253-268）', 'node', ['test/contracts/batch9.ts']],
  ['R12 史莱姆/附魔契约（D343+）', 'node', ['test/contracts/batch10.ts']],
  ['物品转移与合成事务', 'node', ['tools/stack_ops_test.mjs']],
  ['存档事务与并发修订', 'node', ['tools/save_transaction_test.mjs']],
  ['存档编解码与校验', 'node', ['tools/save_roundtrip_test.mjs']],
  ['多种子 JS/WASM/Worker 世界生成一致性', 'node', ['tools/worldgen_wasm_parity_test.mjs']],
  ['渲染初始化与可选管线故障恢复', 'node', ['tools/render_recovery_test.mjs']],
  ['delta_light 差分测试 (wasm)', 'node', ['tools/delta_test.mjs']],
  ['方块表漂移检查', 'node', ['tools/table_drift_check.mjs']],
  ['区块缓存编解码 round-trip', 'node', ['tools/cache_codec_test.mjs']],
  ['罗盘方向公式', 'node', ['test/compass_check.js']],
  ['结构生成奇偶校验 (vs baseline)', 'node', ['tools/structure_parity_check.mjs',
    path.join(parityOutDir, 'parity_last.json'), '--baseline', 'tools/parity_baseline.json']],
];
/* —— 浏览器类必须串行收尾（GPU 互抢会假失败）——
 * R43 精简：触屏审计移至 npm run test:touch（独立按需跑，平时不重复消耗 ~10s）—— */
const serialSteps = [
  ['无头浏览器 autotest (101 项)', 'node', ['test/run_autotest.mjs']],
];

/* —— 并行组：有界并发 worker pool ——
 * 无界 spawn（约 66 个进程同时 rolldown 打包）会打满 Windows 页面文件：
 *   rolldown-worker 报 "os error 1455 页面文件太小"、V8 OOM、safe-delete 守卫 spawnSync UNKNOWN，
 *   表现为大批契约「假失败」而串行单跑全绿。限到 6 路后既保留并行提速，又不再抢资源。
 * 可用 MCC_TEST_JOBS 覆盖并发度。 */
const CONCURRENCY = Math.max(1, Math.min(parallelSteps.length,
  Number.parseInt(process.env.MCC_TEST_JOBS || '', 10) || 6));
let failed = 0;
const failures = [];
const node = process.execPath;
let cursor = 0;
const runOne = ([label, cmd, args]) => new Promise((resolve) => {
  const child = spawn(cmd === 'node' ? node : cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('exit', code => {
    const ok = code === 0;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
    if (!ok) { failed = code || 1; failures.push([label, out]); }
    resolve();
  });
  child.on('error', (e) => {
    console.log(`FAIL ${label} (spawn error)`);
    failed = 1; failures.push([label, String(e)]);
    resolve();
  });
});
const t0 = Date.now();
console.log(`[run_all] 并行组 ${parallelSteps.length} 项 / 并发度 ${CONCURRENCY}`);
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (cursor < parallelSteps.length) {
    const i = cursor++;
    await runOne(parallelSteps[i]);
  }
}));
if (failures.length) {
  for (const [label, out] of failures) {
    console.error(`\n===== ${label} 失败详情（末 12 行）=====`);
    console.error(out.split('\n').slice(-12).join('\n'));
  }
}
if (failed === 0) console.log(`\n[run_all] 并行组全绿（${parallelSteps.length} 项 / ${((Date.now() - t0) / 1000).toFixed(1)}s）`);

/* —— 串行收尾：浏览器审计（任一失败即停）—— */
for (const [label, cmd, args] of serialSteps) {
  console.log(`\n===== ${label} =====`);
  const r = spawnSync(cmd === 'node' ? node : cmd, args, { cwd: root, stdio: 'inherit', shell: false });
  if (r.error) { console.error(`[${label}] 启动失败: ${r.error.message}`); failed = 1; break; }
  if (r.status !== 0) { console.error(`[${label}] FAILED (exit ${r.status})`); failed = r.status || 1; break; }
}
console.log(failed === 0 ? '\nTEST:ALL PASS' : `\nTEST:ALL FAILED (exit ${failed})`);
process.exit(failed);
