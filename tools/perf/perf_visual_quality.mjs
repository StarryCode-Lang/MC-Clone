// ============================================================================
// 三档写实光影 / 真实游玩循环的 2K 浏览器性能探针（npm script: perf:visual-quality）
//
// 【v2 口径修正（相对旧版 tools/perf/perf_visual_quality.mjs 的三处缺陷）】
//   1) 预热期位移不再计入速度分子：采样窗口只在预热结束后开始，速度/位移的分子分母
//      都取同一窗口 [t0,t1] 内的数据；旧版把预热期间的位移算进分子、分母却只用
//      窗口时长，导致 105 m/s 飞行被报成约 416 m/s。
//   2) 探针不再另起物理循环：页面走 src/main.ts 的完整玩法循环（输入/物理/交互/
//      生物/天气/区块流送都在 main.ts 内推进）。探针只做两件事——注入输入状态
//      （keys.*）与只读观测帧/位置/速度/缺口；物理步由主循环 fixed-step 推进。
//      驱动开关：URL 参数 ?probe=1（src/main.ts 内 probeDrive）；缺省不影响玩法与性能。
//   3) coreMissing 拆成四类分别计数（定义见下「缺口分类口径」），不再把
//      “数据未到 / 网格未到 / 空区块 / 已建未显示”混成一个数。
//
// 【指标定义与窗口规则】
//   窗口 window：预热结束 t0 → 采样结束 t1。除预热本身外，所有时长/位移/速度/帧统计
//     都只使用 [t0,t1] 内的数据；t0、t1 两处都记录 position、velocity（含 yaw/pitch
//     与升降分量）、有效输入状态、引擎帧计数、呈现帧计数。
//   有效帧 / 剔除帧规则：
//     · 有效帧：帧间位移可由真实物理解释的帧。位置速度按“逐帧积分有效增量”计算。
//     · 剔除帧（非物理位置跳变 teleport jump）：单帧水平/3D 位移 > JUMP_THRESHOLD_M
//       （8 m/帧）。物理任何模式水平速度上限 105 m/s，最差帧率 ~15fps 单帧 ≤7 m，
//       8 m/帧 远超物理可达、又低于传送/重生回位量级；超过即判定位置被物理之外的
//       路径改写（载具跟随、重生/回位、传送门、场景布置残留等），该帧间增量不计入
//       速度分子，事件写入 speed.teleportJumps（时点/幅度/上下文：onGround/inWater/
//       dead/health/riding/速度矢量）供归因。剔除只影响位置速度，不剔除帧本身的
//       帧间隔/FPS/缺口统计；不靠加大预热时间掩盖跳变。
//   引擎帧 engine frame：src/frame_clock.ts frameNo 增量（animate() 实际执行次数）。
//   呈现帧 presented frame：探针观测 rAF 回调次数（≈浏览器上屏帧数）。两者交叉核对，
//     正常差值应 ≤1；差值过大会说明观测循环与主循环脱节。
//   位置速度：水平 speedH = hypot(Δx,Δz)/Δt；3D speed3 = hypot(Δx,Δy,Δz)/Δt。
//   速度矢量交叉核对：窗口内 player.vel 水平/3D 幅值均值；与位置速度的误差百分比。
//   帧间隔 dt：相邻呈现帧 rAF 时间戳差（ms）。
//   p50/p95/p99：帧间隔分位数（ms）；avgMs：平均帧间隔；maxMs：最长帧。
//   1% low：最慢 1% 帧的平均帧间隔（low1PctMs）及其倒数 FPS（low1PctFps）。
//   超帧比例：dt > 帧预算的帧占比。90Hz 预算 11.1ms（overBudgetRatio）；另报
//     dt > 16.7ms（over16Ratio）。FPS = 呈现帧数 ×1000 / 窗口时长。
//
// 【缺口分类口径（coreMissing.perCategory）】
//   dataPending      数据未到：区块记录缺失或 chunk.data === null（区块数据尚未从
//                    生成/缓存/worker 返回，或已被远景内存管理释放）。
//   meshPending     所需网格未到：data 已到、区块非空，但 mesh/wmesh 均未建立
//                    （网格尚未构建/上传）。
//   emptyHandled    空区块已正确处理：data 已到、无网格，但区块确实无可见几何
//                    （maxY ≤ 0 且不含水源）——属于正确结果，不计缺口。
//   meshBuiltNotShown 网格已建未显示：组网格已存在，但该区块槽位缺失/被摘出场景/
//                    不可见（已建几何未进入可见集或被剔除）。组网格尚未提交同步的
//                    暂态归入 meshPending（reason=groupSyncPending），不计此类。
//   lodFarHandled   远景 LOD 接管（辅助口径，不计缺口）。
//   legacy coreMissing = dataPending + meshPending + meshBuiltNotShown（可见缺口合计），
//     与旧版 coreMissingMax / coreMissingFrames 字段对应，仅作向后兼容。
//
// 【向后兼容】原有字段名全部保留（origin/end/requestedSpeedMps/measuredSpeedMps/
//   warmupMs/sampleMs/frameCount/avgMs/p05Ms/p50Ms/p90Ms/p99Ms/maxMs/over*Ms/
//   drs*/coreMissingMax/coreMissingFrames/streamFinal/farPerfFinal/fov*/gpuMsP50/
//   cpuMsP50/frames 等）；新指标只新增字段，不删旧字段。
//
// 用法：
//   node tools/perf/perf_visual_quality.mjs                          # 默认 1 档画质 × idle/walk/fly
//   node tools/perf/perf_visual_quality.mjs --qualities 1 --modes fly --ms 10000 --warm-ms 12000
//   node tools/perf/perf_visual_quality.mjs --headless             # 软件渲染诊断（结论不可外推真实显卡）
//
// 【矩阵扩展参数（E 包 2K@90 性能矩阵）】
//   --world natural|fantasy|nether|end   世界类型，缺省 natural。拼进 URL ?world=，
//                                        与 src/config.ts 的 FANTASY/NETHER/END_WORLD 开关对应。
//   --gamemode auto|survival|creative     生存/创造轴，缺省 auto（沿用旧口径：walk=生存，
//                                        idle/fly=创造）。切模式走页面内真实命令路径
//                                        （/gamemode，executeCommand → HUD/触屏按钮同步），
//                                        命令模块不可用时退回 config setter + 全局门面。
//   --demo                                 显式打开 ?demo=1（定点落位/景点传送，src/demo.ts
//                                        runDemo）。缺省关闭：矩阵量测不挂 demo=1，改用
//                                        ?playing=1&probe=1 驱动，避免定点传送污染速度与
//                                        帧统计（上一轮 idle/walk 虚高即 demo 瞬移造成）。
//   固定口径（矩阵批）：--drs 关闭由 URL ?drs=0 实现；RD=16、FOV=80、seed=1337。
// ============================================================================
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../../test/browser/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const eq = argv.find(v => v.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = name => argv.includes(name);

// --query "k=v,k=v"：拼进页面 URL 的自定义旋钮（同名 key 覆盖内置默认，含 ?drs=0）。
// --mn N 是等价糖（内部追加 mn=N）；显式 --query mn=… 优先，便于把糖当默认值用。
const queryOverrides = (() => {
  const out = new Map();
  const raw = arg('--query', '') || '';
  for (const piece of String(raw).split(',')) {
    const s = piece.trim();
    if (!s) continue;
    const i = s.indexOf('=');
    if (i <= 0) throw new Error(`--query 片段必须是 k=v，收到 ${JSON.stringify(s)}`);
    out.set(s.slice(0, i).trim(), s.slice(i + 1).trim());
  }
  const mn = arg('--mn', null);
  if (mn != null && !out.has('mn')) out.set('mn', String(mn));
  return out;
})();

const outDir = path.resolve(root, arg('--out', 'test/artifacts/perf-probe'));
const width = Number(arg('--width', '2560'));
const height = Number(arg('--height', '1440'));
const rd = Number(arg('--rd', '16'));
const fov = Number(arg('--fov', '80'));
const seed = Number(arg('--seed', '1337'));
const sampleMs = Number(arg('--ms', '10000'));
const warmMs = Number(arg('--warm-ms', '12000'));
const port = Number(arg('--port', '8792'));          // 独立端口（≥8791），不占用 8765
const debugPort = Number(arg('--debug-port', '9462'));
const qualities = (arg('--qualities', '1')).split(',').map(Number);
const modes = (arg('--modes', 'idle,walk,fly')).split(',').filter(Boolean);
const supportedModes = ['idle', 'walk', 'sprint', 'jump', 'cruise', 'fly'];
const headless = has('--headless');
// --software：强制 ANGLE/SwiftShader 软件光栅（诊断口径，结果不可外推真实显卡）。
const softwareGL = has('--software');
const withAudit = has('--with-audit'); // 默认只跑场景帧采样；加此开关才执行切档尖峰与地图审计
const coreRadius = Number(arg('--core-radius', '2')); // 缺口判定近景区块半径（±R）
const world = (arg('--world', 'natural') || 'natural').toLowerCase();
const GAMEMODES = ['auto', 'survival', 'creative'];
const gamemode = (arg('--gamemode', 'auto') || 'auto').toLowerCase();
const demo = has('--demo'); // 缺省关：矩阵量测不带 demo=1，避免 runDemo 定点传送污染统计
const profile = path.join(root, 'node_modules/.tmp', `visual-quality-v2-${Date.now()}`);

if (has('--help') || has('-h')) {
  console.log([
    '用法: node tools/perf/perf_visual_quality.mjs [选项]',
    '',
    '矩阵扩展参数:',
    '  --world natural|fantasy|nether|end   世界类型（默认 natural）',
    '  --gamemode auto|survival|creative     模式轴（默认 auto：walk=生存，idle/fly=创造）',
    '  --demo                                 显式挂 ?demo=1 定点落位（默认关，矩阵量测不用）',
    '  --query "k=v,k=v"                       追加/覆盖页面 URL 旋钮（同名 key 以它为准，含 drs）',
    '  --mn <n>                                --query mn=<n> 的等价糖（mn/apply 单变量 A/B 用）',
    '',
    '既有参数:',
    '  --out <dir>            产物目录（默认 test/artifacts/perf-probe）',
    '  --width <px>           视口宽（默认 2560）  --height <px>（默认 1440）',
    '  --rd <n>               视距（默认 16）        --fov <n>（默认 80）',
    '  --seed <n>             种子（默认 1337）',
    '  --ms <n>               采样毫秒（默认 10000） --warm-ms <n> 预热毫秒（默认 12000）',
    '  --port <n>             Vite 端口（默认 8792） --debug-port <n> 调试端口（默认 9462）',
    '  --qualities <list>     画质档 0,1,2（默认 1，逗号分隔）',
    '  --modes <list>         运动 idle,walk,sprint,jump,cruise,fly（默认 idle,walk,fly）',
    '  --headless             无头模式（软件渲染诊断，结论不可外推）',
    '  --with-audit           切档尖峰 + 地图审计（默认只跑场景帧采样）',
    '  --core-radius <n>      缺口判定近景半径（默认 2）',
  ].join('\n'));
  process.exit(0);
}
if (!['natural', 'fantasy', 'nether', 'end'].includes(world)) {
  throw new Error(`--world 必须是 natural|fantasy|nether|end，收到 ${world}`);
}
if (modes.length === 0 || modes.some(mode => !supportedModes.includes(mode))) {
  throw new Error(`--modes 支持 ${supportedModes.join(',')}`);
}
if (!GAMEMODES.includes(gamemode)) {
  throw new Error(`--gamemode 必须是 ${GAMEMODES.join('|')}，收到 ${gamemode}`);
}

// URL 装配：矩阵口径固定 ?drs=0（DRS 关闭，renderScale=1）；demo=1 仅在 --demo 显式打开时挂。
// --query / --mn 的覆盖统一走 applyQuery，保证「同名 key 以 --query 为准」在所有导航点一致。
function applyQuery(p) {
  for (const [k, v] of queryOverrides) p.set(k, v);
  return p;
}
function buildUrl(quality) {
  const p = new URLSearchParams({
    world, fresh: '1', seed: String(seed), rd: String(rd), fov: String(fov),
    quality: String(quality), time: '6000', playing: '1', probe: '1',
    profile: '1', gputimer: '1', hand: '0', drs: '0',
  });
  if (demo) p.set('demo', '1');
  return `http://localhost:${port}/?${applyQuery(p).toString()}`;
}

const TARGET_FRAME_MS_90 = 1000 / 90;  // 11.11ms
const TARGET_FRAME_MS_60 = 1000 / 60;  // 16.67ms

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* 启动期重试 */ }
    await pause(200);
  }
  throw new Error('等待超时');
}

// ----------------------------------------------------------------------------
// 页面侧采集脚本（在浏览器内执行；只读观测 + 注入输入，不推进物理）
// ----------------------------------------------------------------------------
const PAGE_COLLECT = `
async function pageCollect(kind, start, opts) {
  const r = await import('/src/render.ts');
  const { player, keys, targetFov } = await import('/src/player.ts');
  const c = await import('/src/config.ts');
  const { drsState } = await import('/src/drs.ts');
  const { chunks, ckey } = await import('/src/world.ts');
  const { streamDiagnostics } = await import('/src/stream.ts');
  const { farPerfStats } = await import('/src/far_lod.ts');
  const { chunkGroupDiagnostics } = await import('/src/chunk_group.ts');
  const { WATER } = await import('/src/blocks.ts');
  const w = await import('/src/weather.ts');
  // frameNo 在上一轮拆到了叶子模块 src/frame_clock.ts（main.ts 反向导出会让
  // main ↔ mesher/stream 成环，堵死动态分包）。探针跟着改指，否则 engineFrame 恒 undefined。
  const clockMod = await import('/src/frame_clock.ts');
  const { heightAt, treeAt } = await import('/src/worldgen.ts');
  const SEA = c.SEA;

  // 单帧位移跳变阈值（m/帧）：见文件头「有效帧/剔除帧规则」。
  const JUMP_THRESHOLD_M = 8;

  const FOV = opts.fov, RD = opts.rd, R = opts.coreRadius;
  const SAMPLE_MS = opts.sampleMs, WARM_MS = opts.warmMs;

  // ---- 场景布置：只改输入/状态，不调用 physicsStep、不另起物理循环 ----
  for (const k of ['KeyW','KeyS','KeyA','KeyD','ShiftLeft','ShiftRight','ControlLeft','ControlRight','Space']) keys[k] = false;
  // 模式轴：--gamemode auto（旧口径 walk=生存 / idle·fly=创造）| survival | creative。
  // 优先走页面内真实命令路径（/gamemode → executeCommand，与玩家手动切模式同一条代码路径，
  // HUD/触屏按钮经全局门面同步）；命令模块导入失败时退回 config setter + __setGameMode 门面。
  const GM = opts.gamemode || 'auto';
  const flight = kind === 'fly' || kind === 'cruise';
  const wantCreative = GM === 'creative' || (GM === 'auto' && (flight || kind === 'idle'));
  let cmdResult = null, cmdFallback = false;
  try {
    const cmds = await import('/src/commands.ts');
    cmdResult = cmds.executeCommand(wantCreative ? '/gamemode creative' : '/gamemode survival');
  } catch {
    cmdFallback = true;
  }
  c._setCreative(wantCreative);
  (globalThis).__setGameMode?.(wantCreative);
  c._setFlying(flight && wantCreative);
  c._setFastFlight(kind === 'fly');
  c._setFovBase(FOV);
  c._setDayTime(6000);
  Object.assign(w.wCur, { fogN: RD * 16 * 1.65, fogF: RD * 16 * 2.85, cloudO: 0.8, dim: 1, rain: 0, snow: 0, gray: 0 });

  // 确定性寻找 64 格内无树、坡度平缓的固定机位（沿用旧版口径）。
  let x = start.x, z = start.z, ground = heightAt(x, z);
  outer: for (let radius = 0; radius <= 64; radius += 8) for (let a = 0; a < 12; a++) {
    const cx = Math.floor(start.x + Math.cos(a / 12 * Math.PI * 2) * radius);
    const cz = Math.floor(start.z + Math.sin(a / 12 * Math.PI * 2) * radius);
    const hs = [heightAt(cx, cz), heightAt(cx + 3, cz), heightAt(cx - 3, cz), heightAt(cx, cz + 3), heightAt(cx, cz - 3)];
    if (Math.max(...hs) - Math.min(...hs) > 2 || hs[0] <= SEA + 2) continue;
    if (treeAt(cx, cz) || treeAt(cx + 3, cz) || treeAt(cx - 3, cz) || treeAt(cx, cz + 3) || treeAt(cx, cz - 3)) continue;
    x = cx + 0.5; z = cz + 0.5; ground = hs[0]; break outer;
  }
  const y = flight ? Math.max(ground + 56, SEA + 52) : ground + 1;
  player.pos.set(x, y, z);
  player.vel.set(0, 0, 0);
  player.yaw = 0.65; player.pitch = flight ? 0 : -0.08;
  player.onGround = !flight; player.inWater = false; player.headInWater = false;
  c._setBobAmp(0); c._setWalkPhase(0);
  r.camera.fov = FOV; r.camera.updateProjectionMatrix();

  // ---- 预热：真实 main.ts 循环在 ?probe=1 下自行推进物理/流送；探针等待即可 ----
  await new Promise(res => setTimeout(res, WARM_MS));

  const snap = () => ({
    t: performance.now(),
    x: player.pos.x, y: player.pos.y, z: player.pos.z,
    vx: player.vel.x, vy: player.vel.y, vz: player.vel.z,
    yaw: player.yaw, pitch: player.pitch,
    keys: { KeyW: !!keys.KeyW, KeyS: !!keys.KeyS, KeyA: !!keys.KeyA, KeyD: !!keys.KeyD,
             ShiftLeft: !!(keys.ShiftLeft || keys.ShiftRight), ControlLeft: !!(keys.ControlLeft || keys.ControlRight), Space: !!keys.Space },
    engineFrame: clockMod.frameNo,
    dead: !!c.dead, health: player.health, onGround: player.onGround, inWater: player.inWater,
    riding: !!(globalThis.__mcRiding && globalThis.__mcRiding()),
  });

  // 注入前进输入（只改输入状态；物理由主循环消费）。idle 不注入。
  keys.KeyW = kind !== 'idle';
  keys.ShiftLeft = kind === 'sprint';
  keys.Space = kind === 'jump';

  // ---- 采样窗口：探针 rAF 仅做只读观测 ----
  // 兜底：rAF 被浏览器后台节流/窗口遮挡停摆时，墙钟到期也必须收口，
  // 不能让探针 Promise 永久挂起（旧 smoke 出现过 unsettled top-level await）。
  let samplingDeadlineHit = false;
  const frames = [];
  let presented = 0;
  const t0 = performance.now();
  let last = t0;
  const startSnap = snap();
  let prevPos = { x: startSnap.x, y: startSnap.y, z: startSnap.z };

  const classifyCore = () => {
    const cx0 = Math.floor(player.pos.x / 16), cz0 = Math.floor(player.pos.z / 16);
    const cats = { dataPending: 0, meshPending: 0, emptyHandled: 0, meshBuiltNotShown: 0, lodFarHandled: 0 };
    const detail = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const cx = cx0 + dx, cz = cz0 + dz;
      const ch = chunks.get(ckey(cx, cz));
      if (!ch || ch.data == null) { cats.dataPending++; detail.push({ cx, cz, cat: 'dataPending' }); continue; }
      if (ch.lodFar) { cats.lodFarHandled++; detail.push({ cx, cz, cat: 'lodFarHandled' }); continue; }
      const hasMesh = !!(ch.mesh || ch.wmesh);
      if (!hasMesh) {
        const empty = ch.maxY <= 0 && !ch.data.includes(WATER);
        if (empty) cats.emptyHandled++; else cats.meshPending++;
        detail.push({ cx, cz, cat: empty ? 'emptyHandled' : 'meshPending' });
        continue;
      }
      const g = chunkGroupDiagnostics(cx, cz);
      const terrOk = !ch.mesh || (g.terrain && g.terrain.meshExists && g.terrain.slotPresent && g.terrain.meshInScene && g.terrain.visible);
      const watOk = !ch.wmesh || (g.water && g.water.meshExists && g.water.slotPresent && g.water.meshInScene && g.water.visible);
      if (terrOk && watOk) { detail.push({ cx, cz, cat: 'shown' }); continue; }
      // 组网格尚未建立/提交（脏队列待同步）：几何虽建但可见提交未完成，属上传延迟，归 meshPending 暂态；
      // 只有组网格已存在、却槽位缺失/被摘出场景/不可见，才计为“已建未显示”。
      const groupReady = g.groupKnown && (!ch.mesh || !!g.terrain?.meshExists) && (!ch.wmesh || !!g.water?.meshExists);
      if (!groupReady) { cats.meshPending++; detail.push({ cx, cz, cat: 'meshPending', reason: 'groupSyncPending' }); }
      else { cats.meshBuiltNotShown++; detail.push({ cx, cz, cat: 'meshBuiltNotShown' }); }
    }
    return { ...cats, total: (2 * R + 1) * (2 * R + 1), detail };
  };

  await new Promise(resolve => {
    let settled = false;
    const finish = () => { if (settled) return; settled = true; clearTimeout(deadline); resolve(); };
    const deadline = setTimeout(() => { samplingDeadlineHit = true; finish(); }, SAMPLE_MS + 2500);
    const tick = now => {
      const dt = now - last; last = now; presented++;
      const s = snap();
      const jdx = s.x - prevPos.x, jdy = s.y - prevPos.y, jdz = s.z - prevPos.z;
      const jumpDH = Math.hypot(jdx, jdz), jumpD3 = Math.hypot(jdx, jdy, jdz);
      const isJump = jumpD3 > JUMP_THRESHOLD_M;
      frames.push({
        t: +(now - t0).toFixed(3), dt: +dt.toFixed(4),
        x: +s.x.toFixed(3), y: +s.y.toFixed(3), z: +s.z.toFixed(3),
        vx: +s.vx.toFixed(4), vy: +s.vy.toFixed(4), vz: +s.vz.toFixed(4),
        yaw: +s.yaw.toFixed(5), pitch: +s.pitch.toFixed(5),
        keys: s.keys, engineFrame: s.engineFrame, presentedFrame: presented,
        jump: isJump, jumpDeltaM: +jumpD3.toFixed(3),
        state: { dead: s.dead, health: s.health, onGround: s.onGround, inWater: s.inWater, riding: s.riding },
        jumpCtx: isJump ? { onGround: s.onGround, inWater: s.inWater, dead: s.dead, health: s.health, riding: s.riding } : null,
        fov: +r.camera.fov.toFixed(4), targetFov: +targetFov.toFixed(4),
        drsScale: +c.effectivePixelRatio().toFixed(5), drs: drsState(),
        smaaEnabled: r.smaaEnabled, ppReady: r.postProcessing.ready,
        ppQuality: r.postProcessing.quality, ppLoading: !!r.postProcessing.loading,
        gpuMs: window.__mcGpuMs ?? null,
        cpuMs: +(window.__mcFrameCpuMs || 0).toFixed(4),
        core: classifyCore(),
        stream: streamDiagnostics(), farPerf: farPerfStats(),
        gfx: (() => { const info = r.renderer?.info; const mem = performance.memory || null; return { callsCumulative: info?.render?.calls ?? null, triangles: info?.render?.triangles ?? null, drawCalls: info?.render?.drawCalls ?? null, geometries: info?.memory?.geometries ?? null, textures: info?.memory?.textures ?? null, jsHeap: mem ? { used: mem.usedJSHeapSize, total: mem.totalJSHeapSize, limit: mem.jsHeapSizeLimit } : null }; })(),
      });
      prevPos = { x: s.x, y: s.y, z: s.z };
      if (now - t0 >= SAMPLE_MS) return finish();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const endSnap = snap();
  keys.KeyW = keys.ShiftLeft = keys.Space = false;

  // ---- 窗口内聚合 ----
  const elapsedMs = endSnap.t - startSnap.t;
  const durS = Math.max(1e-6, elapsedMs / 1000);
  const rawDx = endSnap.x - startSnap.x, rawDy = endSnap.y - startSnap.y, rawDz = endSnap.z - startSnap.z;
  const rawDispH = Math.hypot(rawDx, rawDz), rawDisp3 = Math.hypot(rawDx, rawDy, rawDz);

  // 逐帧积分有效位移：被判定为非物理跳变的帧间增量不计入速度分子（见文件头规则）。
  let dispHEff = 0, disp3Eff = 0, excludedJumpH = 0;
  const jumpEvents = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    const sdx = b.x - a.x, sdy = b.y - a.y, sdz = b.z - a.z;
    const dH = Math.hypot(sdx, sdz), d3 = Math.hypot(sdx, sdy, sdz);
    if (b.jump) {
      excludedJumpH += dH;
      jumpEvents.push({ frameIndex: b.presentedFrame, tMs: b.t, from: { x: a.x, y: a.y, z: a.z }, to: { x: b.x, y: b.y, z: b.z }, dx: +sdx.toFixed(3), dy: +sdy.toFixed(3), dz: +sdz.toFixed(3), horizontalM: +dH.toFixed(3), deltaM: +d3.toFixed(3), ctx: b.jumpCtx });
    } else { dispHEff += dH; disp3Eff += d3; }
  }
  const speedH = dispHEff / durS, speed3 = disp3Eff / durS;
  const rawSpeedH = rawDispH / durS;
  const velH = frames.map(f => Math.hypot(f.vx, f.vz));
  const vel3 = frames.map(f => Math.hypot(f.vx, f.vy, f.vz));
  const avg = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0;
  const velHAvg = avg(velH), vel3Avg = avg(vel3);
  const speedErrPct = velHAvg > 1e-6 ? Math.abs(speedH - velHAvg) / velHAvg * 100 : null;

  const times = frames.map(f => f.dt);
  const sorted = times.slice().sort((a, b) => a - b);
  const quantile = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
  const avgMs = avg(times);
  const slowN = Math.max(1, Math.ceil(times.length * 0.01));
  const slowest = times.slice().sort((a, b) => b - a).slice(0, slowN);
  const low1PctMs = avg(slowest);
  const overBudget = times.filter(v => v > 1000 / 90).length;
  const over16 = times.filter(v => v > 1000 / 60).length;

  // 缺口分类聚合
  const catKeys = ['dataPending', 'meshPending', 'emptyHandled', 'meshBuiltNotShown', 'lodFarHandled'];
  const perCatMax = {}, perCatFrames = {};
  for (const k of catKeys) {
    perCatMax[k] = Math.max(...frames.map(f => f.core[k]), 0);
    perCatFrames[k] = frames.filter(f => f.core[k] > 0).length;
  }
  const legacyGap = frames.map(f => f.core.dataPending + f.core.meshPending + f.core.meshBuiltNotShown);
  const coreMissingMax = Math.max(...legacyGap, 0);
  const coreMissingFrames = legacyGap.filter(v => v > 0).length;

  const engineFrames = endSnap.engineFrame - startSnap.engineFrame;
  const presentedFrames = frames.length;
  const scales = frames.map(f => f.drsScale);
  const gpu = frames.map(f => f.gpuMs).filter(v => typeof v === 'number');
  const gpuP50 = gpu.length ? gpu.sort((a, b) => a - b)[Math.floor(gpu.length * 0.5)] : null;
  const cpuSorted = frames.map(f => f.cpuMs).sort((a, b) => a - b);
  const cpuP50 = cpuSorted.length ? cpuSorted[Math.floor(cpuSorted.length * 0.5)] : 0;

  // 几何/内存聚合：三角面、draw call、几何体/纹理数、JS 堆（WASM 线性内存与 GPU 显存
  // 浏览器未暴露只读接口，报告中记“不可分/未暴露”，不臆测数字）。
  const gfxFrames = frames.map(f => f.gfx).filter(Boolean);
  const nums = arr => arr.filter(v => typeof v === 'number');
  const gfx = {
    callsCumulativeAvg: +avg(nums(gfxFrames.map(g => g.callsCumulative))).toFixed(1),
    trianglesAvg: +avg(nums(gfxFrames.map(g => g.triangles))).toFixed(1),
    trianglesMax: nums(gfxFrames.map(g => g.triangles)).length ? Math.max(...nums(gfxFrames.map(g => g.triangles))) : null,
    drawCallsAvg: +avg(nums(gfxFrames.map(g => g.drawCalls))).toFixed(1),
    drawCallsMax: nums(gfxFrames.map(g => g.drawCalls)).length ? Math.max(...nums(gfxFrames.map(g => g.drawCalls))) : null,
    geometries: nums(gfxFrames.map(g => g.geometries)).length ? Math.max(...nums(gfxFrames.map(g => g.geometries))) : null,
    textures: nums(gfxFrames.map(g => g.textures)).length ? Math.max(...nums(gfxFrames.map(g => g.textures))) : null,
    jsHeapUsedMax: nums(gfxFrames.map(g => g.jsHeap?.used)).length ? Math.max(...nums(gfxFrames.map(g => g.jsHeap?.used))) : null,
    jsHeapUsedAvg: +avg(nums(gfxFrames.map(g => g.jsHeap?.used))).toFixed(0),
    jsHeapLimit: gfxFrames.map(g => g.jsHeap?.limit).find(v => typeof v === 'number') ?? null,
    wasmHeap: '未暴露（探针无只读接口）',
    gpuMemory: '未暴露（浏览器无只读接口）',
    note: 'WebGPU 后端逐帧 triangles/drawCalls 在只读采样时点已被异步编码后清零；callsCumulative 为累计渲染调用旁证。该后端下逐帧几何批次数不可分。',
  };

  const requested = { idle: 0, walk: c.WALK, jump: c.WALK, sprint: c.SPRINT, cruise: c.FLY_SPEED, fly: c.FLY_BOOST_SPEED * c.FAST_FLIGHT_MULT }[kind];
  const states = {};
  for (const f of frames) {
    const key = \`\${f.smaaEnabled}:\${f.ppReady}:\${f.ppQuality}\`;
    states[key] = (states[key] || 0) + 1;
  }

  return {
    // ---- 向后兼容字段 ----
    origin: { x: +startSnap.x.toFixed(3), y: +startSnap.y.toFixed(3), z: +startSnap.z.toFixed(3), yaw: +startSnap.yaw.toFixed(5), pitch: +startSnap.pitch.toFixed(5) },
    end: { x: +endSnap.x.toFixed(3), y: +endSnap.y.toFixed(3), z: +endSnap.z.toFixed(3), yaw: +endSnap.yaw.toFixed(5), pitch: +endSnap.pitch.toFixed(5) },
    requestedSpeedMps: requested,
    measuredSpeedMps: +speedH.toFixed(3),
    warmupMs: WARM_MS, sampleMs: SAMPLE_MS,
    frameCount: frames.length,
    avgMs: +avgMs.toFixed(3),
    p05Ms: +quantile(0.05).toFixed(3), p50Ms: +quantile(0.5).toFixed(3),
    p90Ms: +quantile(0.9).toFixed(3), p95Ms: +quantile(0.95).toFixed(3), p99Ms: +quantile(0.99).toFixed(3),
    maxMs: +Math.max(...times).toFixed(3),
    over11_1Ms: overBudget, over16_7Ms: over16, over33_3Ms: times.filter(v => v > 33.3).length,
    drsScaleMin: Math.min(...scales), drsScaleMax: Math.max(...scales), drsScaleFinal: scales.at(-1),
    drsScaleChanges: scales.filter((v, i) => i > 0 && Math.abs(v - scales[i - 1]) > 0.001).length,
    smaaPipelineStates: states,
    coreMissingMax, coreMissingFrames,
    streamFinal: frames.at(-1)?.stream ?? null, farPerfFinal: frames.at(-1)?.farPerf ?? null,
    fovMin: Math.min(...frames.map(f => f.fov)), fovMax: Math.max(...frames.map(f => f.fov)),
    targetFovMin: Math.min(...frames.map(f => f.targetFov)), targetFovMax: Math.max(...frames.map(f => f.targetFov)),
    gpuMsP50: gpuP50 == null ? null : +gpuP50.toFixed(4),
    cpuMsP50: +cpuP50.toFixed(4),
    frameProfile: window.__frameProfile ?? null,
    sceneObjects: r.scene.children.length,
    mobs: (await import('/src/entities.ts')).mobs.length,
    gfx,
    postProcessing: { ready: r.postProcessing.ready, quality: r.postProcessing.quality, features: r.postProcessing.features },
    gamemode: { requested: GM, appliedCreative: wantCreative, actualCreative: c.creative, command: cmdResult, fallback: cmdFallback, flying: c.flying },
    frames,

    // ---- v2 新增字段 ----
    window: {
      startMs: +startSnap.t.toFixed(3), endMs: +endSnap.t.toFixed(3), durationMs: +elapsedMs.toFixed(3),
      engineFrames, presentedFrames, samplingDeadlineHit,
      frameDelta: { engine: engineFrames, presented: presentedFrames, diff: Math.abs(engineFrames - presentedFrames), match: Math.abs(engineFrames - presentedFrames) <= 1 },
    },
    speed: {
      requestedMps: requested,
      positionBasedHorizontalMps: +speedH.toFixed(3),
      positionBased3dMps: +speed3.toFixed(3),
      rawPositionBasedHorizontalMps: +rawSpeedH.toFixed(3),
      velocityBasedHorizontalMps: +velHAvg.toFixed(3),
      velocityBased3dMps: +vel3Avg.toFixed(3),
      crossCheckErrorPct: speedErrPct == null ? null : +speedErrPct.toFixed(2),
      displacement: { dx: +rawDx.toFixed(3), dy: +rawDy.toFixed(3), dz: +rawDz.toFixed(3), horizontal: +rawDispH.toFixed(3), vertical: +rawDy.toFixed(3) },
      effectiveDisplacement: { horizontal: +dispHEff.toFixed(3), threeD: +disp3Eff.toFixed(3) },
      teleportJumps: {
        count: jumpEvents.length,
        excludedHorizontalM: +excludedJumpH.toFixed(3),
        thresholdM: JUMP_THRESHOLD_M,
        events: jumpEvents,
      },
    },
    input: { start: startSnap.keys, end: endSnap.keys },
    coreMissing: {
      radius: R,
      definitions: {
        dataPending: '区块记录缺失或 data===null：区块数据尚未返回/已被释放',
        meshPending: 'data 已到、区块非空，但 mesh/wmesh 均未建立，或组网格尚未提交同步（未建/上传延迟，含 groupSyncPending 暂态）',
        emptyHandled: 'data 已到、无网格，但区块确实无可见几何（maxY≤0 且不含水源），不计缺口',
        meshBuiltNotShown: '组网格已存在，但该区块槽位缺失/被摘出场景/不可见（已建几何未进入可见集或被剔除）',
        lodFarHandled: '远景 LOD 接管，不计缺口',
      },
      perCategoryMax: perCatMax, perCategoryFrames: perCatFrames,
      legacyMax: coreMissingMax, legacyFrames: coreMissingFrames,
      final: frames.at(-1)?.core ?? null,
    },
    quantiles: {
      p50Ms: +quantile(0.5).toFixed(3), p95Ms: +quantile(0.95).toFixed(3), p99Ms: +quantile(0.99).toFixed(3),
      low1PctMs: +low1PctMs.toFixed(3), low1PctFps: low1PctMs > 0 ? +(1000 / low1PctMs).toFixed(2) : null,
      overBudgetRatio: +(overBudget / Math.max(1, frames.length)).toFixed(4),
      over16Ratio: +(over16 / Math.max(1, frames.length)).toFixed(4),
      fps: +(presentedFrames * 1000 / elapsedMs).toFixed(2),
    },
  };
}
`;

// 切档尖峰观测：机位静止，记录切换前后原始帧；第二次切换区分首次编译与热切换。
const PAGE_SWITCH = `
async function pageSwitch(from, to, repeat) {
  const r = await import('/src/render.ts');
  const c = await import('/src/config.ts');
  const { player, keys } = await import('/src/player.ts');
  keys.KeyW = keys.ShiftLeft = keys.Space = false;
  player.vel.set(0, 0, 0); player.onGround = true;
  c._setDayTime(6000);
  r.camera.fov = 80; r.camera.updateProjectionMatrix();
  await new Promise(res => setTimeout(res, 1500));
  const frames = [];
  let last = performance.now();
  const start = last;
  let switched = false;
  await new Promise(resolve => {
    const tick = now => {
      const dt = now - last; last = now;
      frames.push({ t: +(now - start).toFixed(3), dt: +dt.toFixed(4), quality: r.postProcessing.quality, ready: r.postProcessing.ready, loading: !!r.postProcessing.loading });
      if (!switched && now - start >= 700) {
        switched = true;
        setTimeout(() => { r.setVisualQuality(to); window.__vqSwitchAt = performance.now(); }, 0);
      }
      if (now - start >= 3500) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const post = frames.filter(f => f.t >= 0.7);
  const sorted = post.map(f => f.dt).sort((a, b) => a - b);
  const ready = frames.find(f => f.t >= 0.7 && (f.quality === 0 ? !f.loading : f.ready && !f.loading) && f.quality === to);
  return {
    from, to, repeat: repeat ? 'warm' : 'first',
    frameCount: frames.length, postFrameCount: post.length,
    p50Ms: +sorted[Math.floor(sorted.length * 0.5)].toFixed(3),
    p90Ms: +sorted[Math.floor(sorted.length * 0.9)].toFixed(3),
    p99Ms: +sorted[Math.floor(sorted.length * 0.99)].toFixed(3),
    maxMs: +Math.max(...post.map(f => f.dt)).toFixed(3),
    over33Ms: post.filter(f => f.dt > 33.3).length,
    readyAfterMs: ready ? +(ready.t - 0.7).toFixed(3) : null,
    finalReady: r.postProcessing.ready, finalQuality: r.postProcessing.quality, finalError: r.postProcessing.error ?? null,
    frames,
  };
}
`;

const PAGE_MAP = `
async function pageMap(world) {
  const m = await import('/src/map.ts');
  const c = await import('/src/config.ts');
  c._setDayTime(6000);
  m.closeMap(); m.openMap();
  await new Promise(res => setTimeout(res, 500));
  const button = document.getElementById('mapScaleBtn');
  const canvas = document.getElementById('mapCanvas');
  const levels = [];
  for (let i = 0; i < 4; i++) {
    const t = performance.now();
    button.click();
    const syncMs = performance.now() - t;
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let k = 0; k < pixels.length; k += 257) hash = Math.imul(hash ^ pixels[k], 16777619);
    levels.push({ level: i, label: button.textContent, syncMs: +syncMs.toFixed(3), canvasHash: hash >>> 0, width: canvas.width, height: canvas.height, icons: m.mapIcons.length, center: m.mapCenter });
  }
  return levels;
}
`;

const results = {
  schema: 'mc-visual-quality-perf-v2',
  meta: {
    at: new Date().toISOString(), node: process.version,
    viewport: { width, height, deviceScaleFactor: 1 },
    rd, fov, seed, sampleMs, warmupMs: warmMs, qualities, modes, headless, coreRadius,
    world, gamemode, demo, drsDisabled: (queryOverrides.get('drs') ?? '0') === '0',
    customQuery: Object.fromEntries(queryOverrides),
    method: '真实 main.ts 玩法循环（?probe=1 驱动）；探针只注入输入与只读观测；预热后同一窗口采样；位置速度与速度矢量/引擎帧与呈现帧交叉核对',
    targetFrameMs: TARGET_FRAME_MS_90, caveat: null,
  },
  renderer: null, scenarios: {}, switches: [], map: {}, errors: [], pageUrls: [],
};

let browser, server, ws;
try {
  await fs.mkdir(outDir, { recursive: true });
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok);

  const chrome = await resolveSpawnableBrowser();
  const launchArgs = [
    ...browserArgs(chrome),
    '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`,
    '--no-first-run', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
    ...(softwareGL ? ['--use-gl=angle', '--use-angle=swiftshader', '--disable-gpu-compositing'] : ['--enable-gpu']),
    // 自动化 headed 窗口可能被系统判定为后台/遮挡而暂停 rAF；探针依赖真实呈现帧，
    // 关闭后台定时器节流、窗口遮挡后台化与渲染器后台化（仅影响本自动化实例）。
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
    `--window-size=${width},${height}`, 'about:blank',
  ];
  if (headless) launchArgs.unshift('--headless=new');
  browser = spawn(chrome, launchArgs, { stdio: 'ignore', windowsHide: true });

  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debugPort}/json`)).json();
    return pages.find(p => p.type === 'page' && p.url === 'about:blank') || pages.find(p => p.type === 'page');
  });
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id); pending.delete(message.id);
      message.error ? request?.reject(new Error(JSON.stringify(message.error))) : request?.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') results.errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') results.errors.push(message.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 500));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails).slice(0, 700));
    return response.result.value;
  };
  // PAGE_URL：编排器据此断言 --query / --mn 旋钮真的出现在了页面 URL 上（而不是只进了日志）。
  const printPageUrl = async tag => {
    const href = await evaluate('location.href');
    console.log(`PAGE_URL ${href}`);
    results.pageUrls.push({ tag, url: href });
  };
  const screenshot = async name => {
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,250)))))`);
    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    await fs.writeFile(path.join(outDir, name), Buffer.from(shot.data, 'base64'));
  };
  const runPage = async (script, fn, args = []) => {
    const expression = `(()=>{${script};return (${fn})(${args.map(a => JSON.stringify(a)).join(',')});})()`;
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        // 看门狗：页面侧 Promise 因 rAF 节流/挂起未决时，Node 侧 90s 收口，避免整轮永久挂起。
        let deadline;
        const watchdog = new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error(`probe watchdog: ${fn} exceeded 90000ms`)), 90000);
        });
        try { return await Promise.race([evaluate(expression), watchdog]); }
        finally { clearTimeout(deadline); }
      }
      catch (error) {
        lastError = error;
        if (!/Failed to fetch dynamically imported module/.test(String(error))) throw error;
        await pause(400);
      }
    }
    throw lastError;
  };

  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.bringToFront');

  await send('Page.navigate', { url: buildUrl(1) });
  await until(() => evaluate('location.origin === "http://localhost:' + port + '" && !!document.querySelector("#game")'), 60000);
  await printPageUrl('boot');

  results.renderer = await evaluate(`(async()=>{
    let adapter=null, adapterError=null;
    if(navigator.gpu){try{adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});}catch(e){adapterError=String(e);}}
    const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');
    const ext=gl&&gl.getExtension('WEBGL_debug_renderer_info');
    return {userAgent:navigator.userAgent,webgpu:!!navigator.gpu,adapter:adapter?{vendor:adapter.info?.vendor||null,architecture:adapter.info?.architecture||null,device:adapter.info?.device||null,description:adapter.info?.description||null}:null,adapterError,webglRenderer:gl?(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'):null};
  })()`);
  const rendererText = [results.renderer.adapter?.description, results.renderer.adapter?.architecture, results.renderer.webglRenderer].filter(Boolean).join(' | ');
  const software = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(rendererText);
  results.meta.software = software;
  results.meta.rendererText = rendererText;
  results.meta.caveat = software
    ? '软件渲染，不可作为 2K@90 结论；数据仅用于功能回归与相对趋势。'
    : '检测到硬件 GPU 字符串；仍需结合显示器刷新率与后台负载解释，不把单次采样当作绝对保证。';

  for (const quality of qualities) {
    await send('Page.navigate', { url: buildUrl(quality) });
    await until(() => evaluate('!!window.GAME'), 90000);
    await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');const q=${quality};return !r.postProcessing.loading&&(r.postProcessing.quality===q)&&(q===0?(!r.postProcessing.pp||r.postProcessing.ready):r.postProcessing.ready)})()`), 90000);
    await until(() => evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const x=Math.floor(player.pos.x/16),z=Math.floor(player.pos.z/16);for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(x+dx,z+dz));if(!c||(!c.mesh&&!c.wmesh))return false;}return true})()`), 90000).catch(() => results.errors.push(`quality=${quality}: 核心区预热未完全收敛`));
    await printPageUrl(`quality=${quality}`);

    // rAF 活性自检：主循环帧计数必须在 600ms 内推进，否则说明呈现帧被系统节流/挂起，直接报错而不是死等。
    const alive = await evaluate(`(async()=>{const m=await import('/src/frame_clock.ts');const a=m.frameNo;await new Promise(r=>setTimeout(r,600));return {before:a,after:m.frameNo,alive:m.frameNo>a}})()`);
    if (!alive?.alive) throw new Error(`主循环 rAF 未推进（frameNo ${alive?.before}→${alive?.after}），呈现帧被节流或挂起`);

    const environment = await until(() => evaluate(`(async()=>{const c=await import('/src/config.ts');const r=await import('/src/render.ts');const l=await import('/src/lighting_quality.ts');const {SPAWN}=await import('/src/worldgen.ts');const d=await import('/src/drs.ts');const db=r.canvas.getContext('webgl2')||r.canvas.getContext('webgl');return {quality:l.visualQuality,backend:r.renderer.backend?.isWebGPUBackend?'webgpu':'webgl2',pixelRatio:r.renderer.getPixelRatio(),url:location.href,viewport:{clientWidth:document.documentElement.clientWidth,clientHeight:document.documentElement.clientHeight,innerWidth:window.innerWidth,innerHeight:window.innerHeight,devicePixelRatio:window.devicePixelRatio},canvas:{width:r.canvas.width,height:r.canvas.height},drawingBuffer:db?{width:db.drawingBufferWidth,height:db.drawingBufferHeight}:null,world:{fantasy:c.FANTASY_WORLD,nether:c.NETHER_WORLD,end:c.END_WORLD,natural:!c.FANTASY_WORLD&&!c.NETHER_WORLD&&!c.END_WORLD},gamemode:{creative:c.creative,flying:c.flying},rd:c.RD,fovBase:c.fovBase,seed:c.SEED,spawn:SPAWN,drs:d.drsState(),drsScale:d.drsScale(),features:r.postProcessing.features,smaa:r.smaaEnabled}})()`), 15000);
    const start = environment.spawn;
    const result = { environment, modes: {} };
    for (const mode of modes) {
      results.meta.current = `world=${world} gamemode=${gamemode} quality=${quality} mode=${mode}`;
      try {
        result.modes[mode] = await runPage(PAGE_COLLECT, 'pageCollect', [mode, start, { fov, rd, coreRadius, sampleMs, warmMs, gamemode }]);
        await evaluate(`document.querySelectorAll('#overlay,#hud,.uiPanel').forEach(e=>e.style.visibility='hidden')`);
        await screenshot(`q${quality}-${mode}-end.png`);
        await evaluate(`document.querySelectorAll('#overlay,#hud,.uiPanel').forEach(e=>e.style.visibility='')`);
        const q2 = result.modes[mode].quantiles;
        console.log(`quality=${quality} mode=${mode}: fps=${q2.fps} p50=${result.modes[mode].p50Ms} p95=${q2.p95Ms} p99=${q2.p99Ms} speed=${result.modes[mode].measuredSpeedMps} m/s err=${result.modes[mode].speed.crossCheckErrorPct}% gap=${result.modes[mode].coreMissing.legacyMax}`);
      } catch (error) {
        results.errors.push(`mode=${mode}: ${String(error).slice(0, 300)}`);
        result.modes[mode] = { error: String(error).slice(0, 500), measuredSpeedMps: null };
      }
    }
    results.scenarios[quality] = result;
  }

  if (withAudit) {
    // 切档尖峰：1→2→1→0→1，覆盖升级/降级/往返，各执行首次/热切换。
    const transitionResult = { environment: results.scenarios[qualities.at(-1)]?.environment, transitions: [] };
    for (const repeat of [false, true]) {
      for (const [from, to] of [[1, 2], [2, 1], [1, 0], [0, 1]]) {
        const current = await evaluate(`(async()=>{const r=await import('/src/render.ts');r.setVisualQuality(${from});await new Promise(res=>setTimeout(res,500));return r.postProcessing.ready})()`);
        if (!current) await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');const q=${from};return !r.postProcessing.loading&&(q===0?(!r.postProcessing.pp||r.postProcessing.ready):r.postProcessing.ready)})()`), 90000);
        const data = await runPage(PAGE_SWITCH, 'pageSwitch', [from, to, repeat]);
        transitionResult.transitions.push(data);
        console.log(`switch ${from}->${to} ${repeat ? 'warm' : 'first'}: max=${data.maxMs}ms ready=${data.readyAfterMs}ms`);
      }
    }
    results.switches = transitionResult;

    // 地图缩放同步重建时间（DOM 驱动，与物理循环无关）。
    results.map = { worlds: {} };
    for (const w0 of ['natural', 'fantasy']) {
      const mp = new URLSearchParams({ world: w0, fresh: '1', seed: String(seed), rd: String(rd), fov: String(fov), time: '6000', quality: '1', playing: '1', probe: '1', profile: '1' });
      if (demo) mp.set('demo', '1');
      await send('Page.navigate', { url: `http://localhost:${port}/?${applyQuery(mp).toString()}` });
      await until(() => evaluate('!!window.GAME'), 90000);
      await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');return r.postProcessing.ready&&!r.postProcessing.loading})()`), 90000);
      await printPageUrl(`map=${w0}`);
      await pause(1500);
      results.map.worlds[w0] = await runPage(PAGE_MAP, 'pageMap', [w0]);
      await screenshot(`map-${w0}-zoom4.png`);
    }
  } else {
    results.switches = { transitions: [] };
    results.map = { worlds: {} };
  }
  results.meta.completedAt = new Date().toISOString();
} catch (error) {
  results.error = String(error?.stack ?? error);
  process.exitCode = 1;
} finally {
  ws?.close(); browser?.kill(); server?.kill();
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }).catch(() => {});
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
  // 契约：--out 是「目录」。result.json 是该目录的稳定入口（供离线编排器断言可解析）；
  // results.json 继续写，因为 perf_matrix_run / perf_matrix_smoke 按旧名读取。
  await fs.writeFile(path.join(outDir, 'result.json'), JSON.stringify(results, null, 2));
}
const summaryScenarios = {};
for (const [q, s] of Object.entries(results.scenarios)) {
  summaryScenarios[q] = {};
  for (const [m, v] of Object.entries(s.modes)) {
    summaryScenarios[q][m] = {
      fps: v.quantiles.fps, p50: v.p50Ms, p95: v.quantiles.p95Ms, p99: v.quantiles.p99Ms,
      speed: v.measuredSpeedMps, speedErrPct: v.speed.crossCheckErrorPct, gap: v.coreMissing.legacyMax,
    };
  }
}
console.log(JSON.stringify({ meta: results.meta, renderer: results.renderer, error: results.error, output: outDir, scenarios: summaryScenarios }, null, 2));
// 稳定的末行标记：编排器用 exitCode + result.json + 本行三件套判定，不再猜自由文本。
// ok 只表达「没有致命错误」；errors[] 里的非致命条目（如核心区预热未收敛）仍然计入信号。
console.log(`PERF_RESULT out=${path.join(outDir, 'result.json')} ok=${results.error ? 0 : 1} scenarios=${Object.keys(results.scenarios).join(',') || '-'} errors=${results.errors.length}`);
