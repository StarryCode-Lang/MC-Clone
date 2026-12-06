import { END_WORLD, FANTASY_WORLD, NETHER_WORLD, WORLD_FAMILY } from './config';
import { initModeButton } from './mode_button'; // R92：生存/创造快捷按钮
import { drsFrame, drsState, drsScale } from './drs'; // 动态分辨率 + 90fps 帧时间守门
/* 我的世界 — 网页版 · 入口
 * 主循环 + 自动化测试 + 演示参数。
 * 由 Vite 从 src/ 的 ES 模块依赖图构建并加载。
 */
import { AC, AUTOTEST, EYE, SEA, STEP, WALK, _setAttackT, _setBobAmp, _setCreative, _setCurBright, _setFlying, _setFpFallback, _setHurtT, _setLastPC, _setPendingIdx, _setWalkPhase, attackT, bobAmp, camMode, dayTime, dead, flying, hurtT, params, reducedMotion, SEED, settings, sndLPF, walkPhase } from './config';
import { columnTops, getBlock, chunks, ckey, isChunkDataLoaded } from './world';
import { WATER } from './blocks';
import { uDayUniform, uTimeUniform, updateChunks, updateSectorCulling } from './mesher';
import { CLOUD_PERIOD, DAY_HOR, DAY_TOP, GPU_TIMER, JUPITER_HOR, JUPITER_TOP, NIGHT_HOR, NIGHT_TOP, SUNSET_HOR, SUNSET_TOP, _grayC, _horC, _topC, camera, cloudMat, cloudTex, cloudTex2, clouds, clouds2, moon, postProcessing, renderer, scene, setSmaa, smaaEnabled, smooth01, stars, sun, sunDir, sunGlow, uGlowAmt, uSkyHor, uSkyTop, uSunDir, applyFogAtmosphereTint } from './render';
import { initWasm } from './wasm/wasm';
import { visualQuality } from './lighting_quality';
import { initStream } from './stream';
import { initCache } from './cache';
import { applySaveData, initSave, loadGame, pendingSavedSelection, takePendingCursorDrops } from './save';
import { bubbleTick } from './survival';
import { spawnBubbles, spawnDrop, updateArrows, updateDrops, updateFlames, updateLightUniforms, updateParticles, updateSmoke, burst } from './fx';
import { updatePrecip, updateWeather, wCur, setColumnTopSource, setPrecipViewpointSource } from './weather';
import { isSolid, physicsStep, player, targetFov } from './player';
import { _setSwingT, handItemModel, heldGroup, heldItemModel, selectSlot, swingT, updateHeld, updateHotbar } from './inventory';
import { drawHUDCompass, drawHUDNavigation, drawMap, mapOpen, markExplored } from './map';
import { updateSteve, type HeldModels } from './steve';
import { updateMobs, mobs, killMob } from './entities';
import { beaconBuffAt, BEACON_TIERS, beaconEffectsFor, updateBeaconBeams } from './wonder_r35_beacon';
import { updateTrialSpawners, registerTrialDropSink } from './trial_chamber';
import { updateFrostedIce } from './frosted_ice';
import { beaconPlaced, conduitPlaced } from './interaction';
import { conduitBuffAt, conduitStateAt, conduitFullyPowered } from './conduit_rules';
import { addEffect } from './effects';
/* R92：试炼密室掉落出口接 fx.spawnDrop（trial_chamber 不直接 import fx，避免渲染依赖成环）。 */
registerTrialDropSink((x, y, z, type, count) => {
  for (let i = 0; i < count; i++) spawnDrop(x, y, z, type);
});
let beaconTickAcc = 0;
/* —— 画质自适应（帧率优先）——
 * 实测：SMAA 后处理在 Iris Xe 上单项吃掉约 7 FPS（79.3 → 86.5，p95 22.2ms → 13ms）。
 * 用户口径「受限时优先保证帧率」→ 帧时间分布尾部持续超出垂直同步预算时关闭抗锯齿。
 * 判定用 **p90 窗口**（120 帧）而非均值/EMA：均值被加载尖峰污染、EMA 在阈值附近抖动
 * 会导致反复开关（每次重建后处理管线 = 一次明显卡顿，实测反而更慢）。
 * 迟滞：关闭阈值 p90 > 周期×1.5，恢复阈值 p90 < 周期×1.02 且连续 3 次判定。 */
let aaDisplayPeriodMs = 16.7;  // 显示周期（启动期用最小帧间隔校正）
let aaPeriodSamples = 0;
const aaWindow: number[] = [];  // 最近 120 帧的帧时间
// 云层漂移累加器（秒×速率）：减弱动效开启时停止累加，关闭后从原位继续，不产生突跳。
let cloudDrift1X = 0, cloudDrift1Y = 0, cloudDrift2X = 0, cloudDrift2Y = 0;
let aaCheckTick = 0, aaIdleChecks = 0;
/** 近景信标筛选的复用数组（每帧重建，避免 filter 的每帧分配） */
const _nearBeacons: Array<{ x: number; y: number; z: number }> = [];
let conduitTickAcc = 0, conduitAtkAcc = 0;
/** 水下 LPF 当前状态（两态脏检查：值变化才发 setTargetAtTime） */
let sndLpfUnderwater: boolean | null = null;
/** updateSteve 的每帧参数：复用对象避免每帧字面量分配（首帧前由 prof('steve') 内赋值） */
const _steveRefs: HeldModels = { heldGroup: null!, heldItemModel: null, handItemModel: null };
/** 信标 1s 节拍的可用子集：距离/高度门控 + 区块加载判定，只为「必然无增益 / 会触发同步生成」
 *  的登记早退。门控口径与 beaconBuffAt 内部判定一致（水平半径取最高等级 = BEACON_TIERS 末项，
 *  竖直 |dy| ≤ 12）；这里只做早退、不改变判定——是否生效仍由 beaconBuffAt 逐层数基座决定。 */
const BEACON_MAX_RANGE = BEACON_TIERS[BEACON_TIERS.length - 1];
const BEACON_V_REACH = 12; // 与 wonder_r35_beacon.BEACON_V_REACH 同口径（该常量未导出）
function nearbyLoadedBeacons(): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (const b of beaconPlaced) {
    const bx = Math.floor(b.x), by = Math.floor(b.y), bz = Math.floor(b.z);
    if (Math.abs(player.pos.x - bx) > BEACON_MAX_RANGE || Math.abs(player.pos.z - bz) > BEACON_MAX_RANGE) continue;
    if (Math.abs(player.pos.y - by) > BEACON_V_REACH) continue;
    // 未加载/已释放区块：跳过（beaconBuffAt 的 scan 会经 getBlock 同步重建区块）
    if (!isChunkDataLoaded(bx >> 4, bz >> 4)) continue;
    out.push(b);
  }
  return out;
}
/** 潮涌核心 1s/2s 节拍的可用子集：先做距离门控 + 区块加载判定，再调用会 getBlock 的
 *  conduitStateAt——玩家远离后残留登记不再对 data=null 的区块触发同步重生成。 */
function nearbyLoadedConduits(): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (const c of conduitPlaced) {
    const dx = c.x - player.pos.x, dz = c.z - player.pos.z;
    if (dx * dx + dz * dz > 128 * 128) continue; // 最大激活半径 96 + 余量
    const ch = chunks.get(ckey(c.x >> 4, c.z >> 4));
    if (!ch || !ch.data) continue; // 未加载/已释放：跳过扫描（不触发 getChunk 同步生成）
    out.push(c);
  }
  return out;
}
import { updateRaid } from './raid';
import { updateGossip } from './gossip'; // 第18波：村民声望衰减（20 分钟节拍，O(登记数)）
import { setAudioListener } from './audio';
import { locked } from './input';
import { showToast } from './creative';
import { camDir, updateInteraction } from './interaction';
import { updateFurnaces } from './furnace';
import { updateBrews, refreshBrewPanel } from './brew';
import { effectRemaining, updateEffects } from './effects';
import { uNightVision } from './mesher_materials';
import { updateXpUI } from './experience';
import { updateChestLid } from './chest_lid';
import { updateFluid } from './fluid';
import { updateCrops } from './crops';
import { updateGeologyGrowth } from './geology_growth'; // 第15波：紫水晶母岩/滴水石锥生长（登记制）
import { updateScaffolding } from './scaffold_rules'; // R90：脚手架无支撑掉落（0.5s 拍 + 预算轮转）
import { updateChorus } from './chorus'; // 第12波：紫颂花生长（登记制 3s 节拍 + 预算）
import { updateRedstone } from './redstone';
import { updateTripwire } from './tripwire';
import { updateHoppers } from './hopper';
import { updateObservers } from './observer';
import { updateRails } from './rails';
import { updateRedstoneExt, ensureArrivalPortal } from './redstone_ext';
import './sticky_rules'; // R40：注册 globalThis.__mcStickyRules（player.ts 走钩子，不新增 import 打断契约桩）
import { updateFrames } from './frames';
import { updatePaintings } from './painting';
import { updateLightning } from './lightning';
import { updateFires } from './fire_registry'; // 第16波：落雷引燃火焰限时熄灭 + 站入伤害
import { updateCampfires } from './campfire'; // 第17波：营火烹饪槽（0.5s 拍 + 预算）
import { updateCaveAmbience } from './audio';
import { getLightRaw } from './lighting';
import { columnTopAt } from './weather';
import { updateTnt } from './tnt';
import { setAchvNotifier, achvNetherEnter, achvEndEnter } from './achievements';
import { updateDebug, updateStatusUI, setArmorVisualsRefresher, waterOverlayEl } from './survival';
import { touchPlaying } from './touch';
import { updateWonderFx } from './wonder_fx';
import { refreshSaveMenu } from './menus';
import { installDefaultDebugSurface } from './debug_boot';
import { runBench } from './bench';
import { runDemo } from './demo';
import { rendererState, startRenderer } from './renderer_boot';
import { bumpFrameNo as frameNoBump } from './frame_clock';


/* ============================================================
   MAIN LOOP
============================================================ */
export let last = performance.now() / 1000, acc = 0;
/* 帧号在叶子模块 src/frame_clock.ts：mesher.ts 与 stream.ts 反向 import 它，若仍从 main
 * 导出就会形成 main → mesher/stream → main 的模块环，堵死入口模块的动态分包。
 * 本轮 mesher/stream 已改指叶子模块，main 侧的兼容转出随之删除。 */
let _frameAvgMs = 16.7; // 滚动平均帧时长（EMA，供自适应流送预算）
/* R42 帧分段计时（?profile=1 或 AUTOTEST 开启；默认零开销直调）：
 * 每 30 帧把各段平均毫秒 dump 到 window.__frameProfile，供审计工件记录帧预算构成。 */
const PROFILING = params.get('profile') === '1' || AUTOTEST;
/* 性能探针只读观测开关（?probe=1）：仅 perf 探针在没有指针锁定/触屏的环境下，
 * 让主循环按「游玩中」推进物理/交互/生物/天气/流送——探针本身只注入输入并观测，
 * 不另起物理循环。缺省（无此参数）时本标记恒为 false，玩法与性能行为零变化。 */
const probeDrive = params.get('probe') === '1';
const profAcc: Record<string, number> = {};
/** 当前帧在主循环内消耗的 CPU 毫秒（供性能探针区分「CPU 瓶颈」与「GPU 瓶颈」） */
let frameCpuMs = 0;
(globalThis as Record<string, unknown>).__mcFrameCpuMs = 0;
/** 每段的最大单帧耗时（30 帧窗口内的峰值）——用来定位「哪一段把帧顶出预算」。 */
const profMax: Record<string, number> = {};
let profN = 0;
function prof(name: string, fn: () => void): void {
  if (!PROFILING) { fn(); return; }
  const t = performance.now();
  fn();
  const dt = performance.now() - t;
  frameCpuMs += dt;
  profAcc[name] = (profAcc[name] ?? 0) + dt;
  if (dt > (profMax[name] ?? 0)) profMax[name] = dt;
}
function profFrameEnd(): void {
  if (!PROFILING) return;
  if (++profN >= 30) {
    const avg: Record<string, number> = { frames: profN };
    for (const k in profAcc) avg[k] = Math.round(profAcc[k] / profN * 100) / 100;
    // 峰值（窗口内最大单帧耗时）：定位帧尖峰来源
    const peak: Record<string, number> = {};
    for (const k in profMax) peak[k] = Math.round(profMax[k] * 100) / 100;
    avg.peak = peak as unknown as number;
    (window as unknown as Record<string, unknown>).__frameProfile = avg;
    profN = 0;
    for (const k in profAcc) profAcc[k] = 0;
    for (const k in profMax) profMax[k] = 0;
  }
}
/** DRS 状态对外暴露（性能探针/诊断取证；只读快照，由 drs.ts 每帧回写） */
(window as unknown as Record<string, unknown>).__mcDrs = { ...drsState(), scale: drsScale() };
(window as unknown as Record<string, unknown>).__mcRd = (await import('./config')).RD;
function animate() {
  requestAnimationFrame(animate);
  // renderer.init 未就绪（部分环境长时间 pending）：跳过本帧渲染，循环保持
  if (!rendererState.ready) return;
  const now = performance.now() / 1000;
  let dt = Math.min(0.1, now - last);
  last = now;
  frameNoBump();

  // 帧时间守门：先按上一帧的真实间隔评估，再决定本帧内部渲染分辨率（输出尺寸不变）
  // playing 标记：只有真正在玩（锁定指针 / 触屏游戏 / 性能探针的 ?playing=1）时才做质量自适应，
  // 菜单与首次铺块阶段的尖峰不进判定——否则一进场就把视距砸到下限。
  (globalThis as unknown as Record<string, unknown>).__mcPlaying = locked || touchPlaying || params.get('playing') === '1' || probeDrive;
  drsFrame(dt * 1000);

  // fixed-step physics
  const simulationActive = locked || AUTOTEST || touchPlaying || probeDrive;
  prof('physics', () => {
    acc += dt;
    if (simulationActive) {
      // 追帧螺旋防护：dt 上限 0.1s + STEP=1/60 意味着一次卡顿后单帧最多补 6 个
      // 物理步，每步约 26 次 getBlock —— 越补越慢、越慢越补（死亡螺旋）。
      // 现限制单帧最多 3 步（50ms 物理时间），多余积压直接丢弃：
      // 允许轻微「时间膨胀」，换来帧率优先（用户口径：受限时优先保证帧率）。
      let steps = 0;
      while (acc >= STEP && steps < 3) { physicsStep(STEP); acc -= STEP; steps++; }
      if (acc > STEP) acc = 0;
    } else acc = 0; // Pause does not accumulate a burst of simulation steps.
  });

  // camera
  prof('camera', () => {
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, 10 * dt);
    camera.updateProjectionMatrix();
  }

  // 行走镜头摆动 + 手持物品随步摆动（walkPhase 同时驱动第三人称四肢动画）
  // 减弱动效（无障碍）：禁用镜头摆动与手持摆动（bobAmp 归零即静止，第三人称四肢动画不受影响）
  const hsp = Math.hypot(player.vel.x, player.vel.z);
  const bobTarget = (player.onGround && !flying && hsp > 0.4 && !reducedMotion()) ? Math.min(1, hsp / WALK) * settings.bob : 0;
  _setBobAmp(bobAmp + (bobTarget - bobAmp) * Math.min(1, 9 * dt));
  if (hsp > 0.4 && player.onGround && !flying) _setWalkPhase(walkPhase + dt * (5 + hsp * 2.2));
  if (bobAmp > 0.005 && settings.bob > 0) {
    camera.translateY(Math.sin(walkPhase) * 0.048 * bobAmp);
    camera.translateX(Math.cos(walkPhase * 0.5) * 0.026 * bobAmp);
    heldGroup.position.x = 0.55 + Math.cos(walkPhase * 0.5) * 0.018 * bobAmp;
  } else heldGroup.position.x = 0.55;

  // 第三人称相机（背面 / 正面，防穿墙后移；封闭空间自动回退第一人称）
  _setFpFallback(false);
  if ((camMode === 1 || camMode === 2) && !dead) {
    const fwd = camDir();
    const sgn = camMode === 1 ? -1 : 1;
    let dist = 4;
    for (let d2 = 0.4; d2 <= 4; d2 += 0.15) {
      const sx = camera.position.x + fwd.x * sgn * d2, sy = camera.position.y + fwd.y * sgn * d2, sz = camera.position.z + fwd.z * sgn * d2;
      if (isSolid(getBlock(Math.floor(sx), Math.floor(sy), Math.floor(sz)))) { dist = Math.max(0.5, d2 - 0.3); break; }
    }
    camera.position.addScaledVector(fwd, sgn * dist);
    if (isSolid(getBlock(Math.floor(camera.position.x), Math.floor(camera.position.y), Math.floor(camera.position.z)))) {
      _setFpFallback(true); // 拉回后仍在实体内（洞穴等封闭空间）：本帧回退第一人称
      camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
      camera.rotation.y = player.yaw;
      camera.rotation.x = player.pitch;
    } else if (camMode === 2) {
      camera.rotation.y = player.yaw + Math.PI;
      camera.rotation.x = -player.pitch;
    }
  }
  });
  prof('camera', () => {
    _setAttackT(Math.max(0, attackT - dt));
    _setHurtT(Math.max(0, hurtT - dt));
  });

  // —— 昼夜交替（官方时间轴：1日 = 24000 tick = 20 分钟）——
  prof('sky', () => {
  const phi = (dayTime / 24000) * Math.PI * 2; // 0=日出 6000=正午 12000=日落 18000=午夜
  sunDir.set(Math.cos(phi) * 0.92, Math.sin(phi), 0.26).normalize();
  const el = sunDir.y;
  const dayF = smooth01((el + 0.05) / 0.27);           // 0 深夜 → 1 白天
  const duskF = Math.max(0, 1 - Math.abs(el) / 0.22);  // 日出/日落峰值
  _topC.copy(NIGHT_TOP).lerp(DAY_TOP, dayF).lerp(SUNSET_TOP, duskF * 0.5).lerp(_grayC, wCur.gray * 0.8);
  _horC.copy(NIGHT_HOR).lerp(DAY_HOR, dayF).lerp(SUNSET_HOR, duskF * 0.85);
  _horC.lerp(_grayC, wCur.gray * 0.85);
  // 奇观世界：天空压成木星云带的暖褐/奶油色调（昼夜与天气仍由上面计算）
  if (FANTASY_WORLD) {
    _topC.lerp(JUPITER_TOP, 0.46);
    _horC.lerp(JUPITER_HOR, 0.34);
  }
  // 天空渐变改为 GPU 端混合：只上传顶部/地平线两个 vec3 uniform（与原顶点色公式一致）
  uSkyTop.value.set(_topC.r, _topC.g, _topC.b);
  uSkyHor.value.set(_horC.r, _horC.g, _horC.b);
  if (simulationActive) updateWeather(dt);
  const b = 0.22 + 0.78 * dayF; // 世界亮度（天气削弱）
  _setCurBright(b * wCur.dim);
  uDayUniform.value.setRGB(b * (0.86 + 0.14 * dayF), b * (0.88 + 0.12 * dayF) * (1 - 0.22 * duskF), b * (0.95 + 0.05 * dayF) * (1 - 0.38 * duskF)).multiplyScalar(wCur.dim);
  cloudMat.color.setScalar((0.35 + 0.65 * dayF) * (1 - wCur.gray * 0.4));
  cloudMat.opacity = wCur.cloudO * 0.85;
  uTimeUniform.value = now;
  uNightVision.value = effectRemaining('nightVision') > 0 || effectRemaining('conduitPower') > 0 ? 1 : 0; // D198 夜视地板 + 第6波潮涌能量夜视
  // D196 官方 Nausea：屏幕轻微摇摆（程序化近似；不改移动/判定）
  camera.rotation.z = effectRemaining('nausea') > 0 ? Math.sin(now * 2.2) * 0.035 : 0;
  stars.material.opacity = (1 - dayF) * 0.85;
  stars.visible = dayF < 0.98;
  stars.rotation.y += dt * 0.008;
  sun.position.copy(camera.position).addScaledVector(sunDir, 430);
  sun.lookAt(camera.position);
  sun.visible = el > -0.25;
  sun.material.color.setRGB(1, 0.95 - 0.35 * duskF, 0.85 - 0.55 * duskF);
  // R42 画质：天空散射辉光同步（uSunDir 每帧、uGlowAmt 按 duskF）
  uSunDir.value.copy(sunDir).normalize();
  const glowAmt = el > -0.1 ? 0.35 + 0.55 * duskF : 0;
  uGlowAmt.value = glowAmt;
  // sunGlow 光晕面片跟随太阳（此前为死对象：常驻原点白付一个 additive draw call）
  sunGlow.position.copy(camera.position).addScaledVector(sunDir, 450);
  sunGlow.lookAt(camera.position);
  sunGlow.visible = glowAmt > 0.01;
  sunGlow.material.opacity = 0.3 * glowAmt;
  moon.position.copy(camera.position).addScaledVector(sunDir, -430);
  moon.lookAt(camera.position);
  moon.visible = el < 0.25;
  });

  // underwater effect
  prof('sky', () => {
  const sceneFog = scene.fog;
  if (!sceneFog || !('near' in sceneFog)) throw new Error('Linear scene fog was not initialized');
  // 第6波官方 Blindness / Darkness：近距离黑雾（失明更近更实；黑暗带脉动——官方 "pulsating darkening"）
  const blind = effectRemaining('blindness') > 0;
  const dark = effectRemaining('darkness') > 0;
  if (blind || dark) {
    waterOverlayEl?.style && (waterOverlayEl.style.display = player.headInWater ? 'block' : 'none');
    sceneFog.color.setHex(0x000000);
    sceneFog.near = blind ? 1.5 : 3;
    sceneFog.far = blind ? 9 : 15 + Math.sin(now * 3) * 3;
  } else if (player.headInWater) {
    waterOverlayEl?.style && (waterOverlayEl.style.display = 'block');
    sceneFog.color.setHex(0x1d4f9c); sceneFog.near = 2; sceneFog.far = 28;
  } else {
    waterOverlayEl?.style && (waterOverlayEl.style.display = 'none');
    sceneFog.color.copy(_horC); applyFogAtmosphereTint(sceneFog.color); sceneFog.near = wCur.fogN; sceneFog.far = wCur.fogF;
  }
  // 两态 LPF：值变化才发 setTargetAtTime（每帧发会让 WebAudio 时间线事件表无谓增长）
  if (sndLPF && AC && sndLpfUnderwater !== player.headInWater) {
    sndLpfUnderwater = player.headInWater;
    sndLPF.frequency.setTargetAtTime(player.headInWater ? 650 : 20000, AC.currentTime, 0.12);
  }
  // 听者跟随相机：生物叫声按 16 格衰减（未进入游戏时也保持最新位置）
  setAudioListener(camera.position.x, camera.position.y, camera.position.z);
  });

  prof('interaction', () => {
    if (locked || AUTOTEST || touchPlaying || probeDrive) updateInteraction(dt);
  });

  // held item swing
  prof('camera', () => {
    if (swingT > 0) {
      _setSwingT(Math.max(0, swingT - dt * 3.5));
      const k = Math.sin(swingT * Math.PI);
      heldGroup.rotation.x = -k * 0.8;
      heldGroup.position.y = -0.55 - k * 0.12;
      heldGroup.position.z = -0.85 - k * 0.18;
    }
  });

  // 自适应流送预算：按近期平均帧时长缩放（EMA），帧耗时长时压低预算、宽裕时提高
  prof('streaming', () => {
    _frameAvgMs = _frameAvgMs * 0.95 + dt * 1000 * 0.05;
    // R42：旧公式封顶 8ms 且在 EMA≤16.7 时恒为 8——流送高峰预算顶格把帧吃穿到 11ms+。
    // 帧预算：同步回退路径（pool=0）单块生成/补光可达数毫秒，4ms 上限仍会周期性越过
    // 90Hz 的 11.1ms 帧窗；封顶降到 3ms（超时后由游标续扫），把多数场景的 p99 从
    // 22ms 拉回单帧节拍，收敛速度仅线性放缓。
    // 105m/s 直线飞行时 3ms 用满即可跟上需求（实测派发 171-173 块/秒 = 新增列速度），
    // 抬到 4.2ms 派发量不变、整帧 JS 反而多 1ms，故维持 3ms（?cbu=N 保留作 A/B）。
    const cbu = Number.parseFloat(params.get('cbu') || '');
    const budgetBase = Number.isFinite(cbu) && cbu > 0 ? cbu : 3;
    const chunkBudget = Math.max(1, Math.min(budgetBase, budgetBase * 16.7 / Math.max(16.7, _frameAvgMs)));
    // 诊断/实验：?cb=N 固定每帧流送预算上限（定位"新块建网格的 GPU 上传尖峰"）
    const cbCap = Number.parseInt(params.get('cb') || '', 10);
    const effBudget = Number.isFinite(cbCap) && cbCap > 0 ? Math.min(chunkBudget, cbCap) : chunkBudget;
    // 每帧最多处理多少个「近景流送动作」（网格派发 / 补光请求 / 远景标记之外的近景工作）。
    // 历史：固定 1 个/帧时，同帧出现 2 个以上网格回包会把这一帧顶到 22.2ms（正好丢一次 vsync），
    // 于是把回包改成入队 + 按帧时间预算消化（stream.ts pumpMeshReplies）后，派发侧可以放开：
    // 实测 1 个/帧时近景只能以 ~30 块/秒的速度长细节，105m/s 飞行/转镜时近景外圈长期停在
    // 远景低模（近景缺口 p90 84 块、最久 1.8s）；放开到 4 个/帧后缺口 p90 降到 10 块，
    // 而帧时间分布不变（p99 11.4-11.5ms，over16 约占 0.9% 帧，与放开前同量级）。
    // 只有开局前 1 秒放开到 4 个/帧（此时还没有帧预算概念，先把出生点铺满）。
    const mnCap = Number.parseInt(params.get('mn') || '', 10);
    // 只在真正在玩（锁指针/触屏/playing=1）时收紧；菜单、世界加载与审计场景仍放开 4 个，
    // 否则远景 LOD/出生点铺块会慢 4 倍，审计等不到结构出现。
    const meshN = Number.isFinite(mnCap) && mnCap > 0 ? mnCap : 4;
    // 菜单背景优先把出生点附近生成完整；进入游戏后回到更保守的帧预算。
    updateChunks(effBudget, meshN);
    updateSectorCulling(); // 方位角扇区剔除：隐藏相机背后远处扇区（O(扇区)/帧）
    updateLightUniforms();
  });
  prof('fx', () => {
    if (simulationActive) {
      updateParticles(dt);
      updateSmoke(dt);   // 燃烧烟雾（池化粒子）
      updateDrops(dt, now);
      updateArrows(dt);
      updateFlames(now);
      updateWonderFx(now);
    // 减弱动效（无障碍）：缩 dt → 雨雪更稀疏、下落更缓（粒子重生率同步降低，视觉更平静）
      updatePrecip(reducedMotion() ? dt * 0.35 : dt, now);
      if (player.headInWater && Math.random() < dt * 5) spawnBubbles();
    }
  });
  prof('hud', () => {
    markExplored();
    drawHUDCompass();
    drawHUDNavigation();
    if (mapOpen) drawMap();
  });
  prof('steve', () => { _steveRefs.heldGroup = heldGroup; _steveRefs.heldItemModel = heldItemModel; _steveRefs.handItemModel = handItemModel; updateSteve(dt, _steveRefs); });
  // 截图/演示：?hand=0 隐藏第一人称手持方块（updateSteve 每帧会重置 visible，因此在其后覆盖）
  if (params.get('hand') === '0') heldGroup.visible = false;
  prof('sim', () => {
    if (simulationActive) {
    updateMobs(dt);
    updateTrialSpawners(dt); // R92：试炼刷怪笼波次（内部 0.5s 节拍 + ≤8 笼/拍预算）
    updateFrostedIce(dt);    // R92：霜冰 5s 融回水（内部 1s 节拍）
    beaconTickAcc += dt;
    if (beaconTickAcc >= 1) {
      beaconTickAcc = 0;
      const nearBeacons = nearbyLoadedBeacons();
      const buff = beaconBuffAt({ x: player.pos.x, y: player.pos.y, z: player.pos.z }, nearBeacons, getBlock);
      if (buff) {
        // R92：增益由「最近的在范围内信标」的已选效果决定（官方取最高等级信标；同等级取最近）。
        let src: { x: number; y: number; z: number } | null = null;
        let bestD = Infinity;
        for (const nb of nearBeacons) {
          const d = (nb.x - player.pos.x) ** 2 + (nb.z - player.pos.z) ** 2;
          if (d < bestD) { bestD = d; src = nb; }
        }
        const effs = src ? beaconEffectsFor(src.x, src.y, src.z, buff.level) : [];
        for (const e of effs) addEffect(e.id, e.seconds, e.amp);
      }
    }
    // —— 第6波潮涌核心：1s 节拍激活判定 + 增益；完整框架每 2s 电击 8 格内敌对水生生物 4 点 ——
    conduitTickAcc += dt;
    if (conduitTickAcc >= 1) {
      conduitTickAcc = 0;
      const nearConduits = nearbyLoadedConduits();
      const cbuff = conduitBuffAt({ x: player.pos.x, y: player.pos.y, z: player.pos.z }, nearConduits, getBlock);
      // 官方：接触水或雨时生效（项目口径 = 在水中/头在水中/降雨中）
      if (cbuff && (player.inWater || player.headInWater || wCur.rain > 0.3)) addEffect('conduitPower', 5, 0);
      conduitAtkAcc += 1;
      if (conduitAtkAcc >= 2) {
        conduitAtkAcc = 0;
        for (const c of nearConduits) {
          const st = conduitStateAt(c.x, c.y, c.z, getBlock);
          if (!conduitFullyPowered(st)) continue;
          let target: (typeof mobs)[number] | null = null, bestD = 64;
          for (const m of mobs) {
            if (m.dying !== undefined || !m.hostile) continue;
            const d2 = (m.pos.x - c.x) ** 2 + (m.pos.y - c.y) ** 2 + (m.pos.z - c.z) ** 2;
            if (d2 > bestD || getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.5), Math.floor(m.pos.z)) !== WATER) continue;
            bestD = d2; target = m;
          }
          if (target) { // 官方：4 点魔法伤害（每 2s 单体）
            target.health -= 4; target.hurtT = 0.3; target.flee = 2.5; target.moving = true;
            burst(target.pos.x, target.pos.y + 0.8, target.pos.z, 0x58c8e8);
            if (target.health <= 0 && target.dying === undefined) killMob(target);
          }
          break; // 每拍只结算一个完整框架核心（官方单体口径）
        }
      }
    }
    updateRaid(dt); // 袭击系统（R6-C D175-180）：触发/波次/胜利/失败判定
    updateGossip(dt); // 第18波：声望/八卦衰减计时（1200s 一次；无登记时 O(1)）
    updateFurnaces(dt); // 熔炉实时冶炼（暂停时停止）
    updateBrews(dt);    // 酿造台实时酿造（D62；暂停时停止）
    refreshBrewPanel(); // 酿造面板 10Hz 重绘（未打开时直接返回）
    updateFluid(dt);    // 简化流体 tick（有界队列；仅玩家改动触发，世界生成不受影响）
    updateCrops(dt);    // 耕地湿度 / 作物生长 tick（登记制有界批处理；暂停时停止）
    updateGeologyGrowth(dt); // 第15波：紫水晶母岩/滴水石锥生长（0.25s 拍 + 预算轮转；暂停时停止）
    updateScaffolding(dt); // R90 脚手架：0.5s 拍，每拍 512 格预算轮转扫玩家 ±8 格（无支撑整块掉落；暂停时停止）
    updateChorus(dt);   // 第12波：紫颂花生长（3s 拍 + 64 预算轮转；暂停时停止）
    updateRedstone(dt); // 红石网络重算 + 按钮计时（有界预算；暂停时停止）
    updateTripwire(dt); // 绊线激活轮询 + 钩脉冲到期（D440；暂停时停止）
    updateHoppers(dt);  // 漏斗 0.4s 传输节拍（D448；暂停时停止）
    updateObservers(dt); // 观察者 0.1s 扫描 + 脉冲到期（D453；暂停时停止）
    updateRails(dt);     // 轨道渲染对账 + 探测铁轨矿车检测（D466；0.5s 节拍）
    updateRedstoneExt(dt); // 探测器/目标方块/活塞 状态机 + ext 渲染对账（D613；0.25s 节拍）
    updateFrames(dt);   // 展示框 sprite 与区块加载状态对账（0.5s 一次）
    updatePaintings(dt); // 画（Painting）：支撑校验 + 远离时隐藏（0.5s 一次）
    updateLightning(dt); // 雷暴闪电（Day18）：暴雨中随机落雷 + 命中伤害
    updateFires(dt);     // 第16波：火焰到期熄灭（0.5s 拍 + 64 条预算；暂停时停止）
    updateCampfires(dt); // 第17波：营火烹饪推进 / 失效方块注销（0.5s 拍 + 32 条预算）
    updateTnt(dt);   // TNT 引信（D31）：白闪脉动与爆炸
    // 洞穴氛围音（D52）：玩家在黑暗地下（头顶列顶下方 ≥3 格且光照 <4）时随机低鸣
    {
      const topHere = columnTopAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
      const lv = getLightRaw(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.5), Math.floor(player.pos.z));
      const undergroundDark = topHere >= 0 && player.pos.y < topHere - 3 && (lv & 15) < 4 && (lv >> 4) < 4;
      updateCaveAmbience(dt, undergroundDark);
    }
    bubbleTick(dt); // D145 水下呼出气泡
    updateEffects(dt);  // 状态效果（中毒/再生/吸收/饥饿；暂停时停止）
    updateStatusUI();
    }
  });
  prof('debug', () => {
    updateDebug(dt);
    updateXpUI();       // 经验条：按等级与进度脏检查，未变化时零绘制
    updateChestLid(dt); // 开盖动画：容器界面期间世界暂停，但盖子仍要动
  });

  // 天空固定在世界；云层只按云纹周期网格跳转，避免飞行时云层与玩家同步移动
  prof('sky', () => {
    window.__sky?.position.copy(camera.position);
    const cloudX = Math.round(camera.position.x / CLOUD_PERIOD) * CLOUD_PERIOD;
    const cloudZ = Math.round(camera.position.z / CLOUD_PERIOD) * CLOUD_PERIOD;
    clouds.position.set(cloudX, 192, cloudZ);
    // 贴图偏移与云平面的网格锚定同步，跨越周期时无突跳；风向漂移保持缓慢。
    // 「减弱动效」开启时冻结漂移（用累加器而非把 now 置零，切换开关不会产生位置突跳）。
    if (!reducedMotion()) {
      cloudDrift1X += dt * 0.0035; cloudDrift1Y += dt * 0.002;
      cloudDrift2X += dt * -0.002; cloudDrift2Y += dt * 0.0014;
    }
    cloudTex.offset.x = (cloudX / CLOUD_PERIOD + cloudDrift1X) % 1;
    cloudTex.offset.y = (-cloudZ / CLOUD_PERIOD + cloudDrift1Y) % 1;
    // R42 画质：第二层高薄云反向缓漂（clouds2 尺寸 1.6×，锚定减幅制造视差层次）
    clouds2.position.set(cloudX * 0.4, 240, cloudZ * 0.4);
    cloudTex2.offset.x = (cloudX / CLOUD_PERIOD + cloudDrift2X) % 1;
    cloudTex2.offset.y = (-cloudZ / CLOUD_PERIOD + cloudDrift2Y) % 1;
  });

  prof('render', () => {
    // 画质自适应：经典档可关闭 SMAA；写实档由 DRS 调整分辨率，避免反复重建后处理。
    if (visualQuality === 0) {
      const frameMs = dt * 1000;
      if (aaPeriodSamples < 180 && frameMs > 0) {
        aaPeriodSamples++;
        if (frameMs < aaDisplayPeriodMs) aaDisplayPeriodMs = frameMs;
      }
      aaWindow.push(frameMs);
      if (aaWindow.length > 120) aaWindow.shift();
      if (++aaCheckTick >= 60 && aaWindow.length >= 120) {
        aaCheckTick = 0;
        const sorted = aaWindow.slice().sort((a, b) => a - b);
        const p90 = sorted[Math.floor(sorted.length * 0.9)];
        if (smaaEnabled) {
          aaIdleChecks = 0;
          if (p90 > aaDisplayPeriodMs * 1.5) { setSmaa(false); showToast('性能不足：已关闭抗锯齿以保持帧率'); }
        } else {
          if (p90 < aaDisplayPeriodMs * 1.02) { if (++aaIdleChecks >= 3) { aaIdleChecks = 0; setSmaa(true); } }
          else aaIdleChecks = 0;
        }
      }
    }
    // R92：信标光束（additive 圆柱；仅渲染玩家 96 格内的登记信标，避免远景开销）
    if (simulationActive && beaconPlaced.length) {
      // 复用同一个数组（每帧 filter 会新建数组 → 无谓分配）
      const near = _nearBeacons;
      near.length = 0;
      for (const b of beaconPlaced) if (Math.abs(b.x - player.pos.x) < 96 && Math.abs(b.z - player.pos.z) < 96) near.push(b);
      updateBeaconBeams(scene, dt, near);
    }
    const pp = postProcessing.pp;
    if (postProcessing.ready && pp) pp.render(); else renderer.render(scene, camera);
    // P1：GPU 时间戳（?gputimer=1）。后端不支持时 resolve 返回 null，不写字段。
    if (GPU_TIMER) {
      const resolve = (renderer as unknown as { resolveTimestampsAsync?: (t?: string) => Promise<number | null> }).resolveTimestampsAsync;
      if (resolve) void resolve.call(renderer, 'render').then((ms) => {
        if (ms != null && Number.isFinite(ms)) (window as unknown as Record<string, unknown>).__mcGpuMs = Math.round(ms * 1000) / 1000;
      }).catch(() => { /* 能力缺失：静默 */ });
    }
  });
  (globalThis as Record<string, unknown>).__mcFrameCpuMs = frameCpuMs;
  frameCpuMs = 0;
  profFrameEnd();
}

/* ============================================================
   AUTOTEST (headless smoke test, ?autotest=1)
============================================================ */
installDefaultDebugSurface();
updateHeld(); // 手持模型与护甲外观首帧就位（此时 mesher 的 matOpaque 已初始化）
// R62 成就接线（R79 落地）：从下界/末地会话直接启动时触发「下界来客/末地行者」
//（R62 注释的 main.ts 启动分支接线点；unlock 内部幂等——读档已有该成就则静默）。
// 经传送门进入的路径在 redstone_ext.switchDimension（跨世界传送结算处）触发。
if (NETHER_WORLD) achvNetherEnter();
if (END_WORLD) achvEndEnter();
setColumnTopSource(columnTops); // 降水遮挡用「列最高方块」；只读已加载区块
// 成就解锁 → 系统提示条（Day17；achievements 不直接依赖 creative，经回调注入避免环）
setAchvNotifier((a) => showToast(`✔ ${a.zh} · ${a.en}`));
setPrecipViewpointSource(() => player.pos); // 遮挡/雨声以玩家眼位为锚点（相机在无头环境不跟随）
// 护甲碎掉后刷新第三人称外观（survival → inventory 的注入点，避免模块环）
setArmorVisualsRefresher(() => { updateHeld(); });
// autotest.ts（3085 行）只在 ?autotest=1 时需要，静态引入会把它压进首屏包。
// 上一轮同一实验 0/104 全红，根因是 main ↔ mesher/stream 的模块环（动态块等 main 求值、
// main 又 await 该块，互等死锁），不是 dump-dom 取不到分包——环已在本轮拆掉，故可重放。
let autoTestFn: (() => Promise<void>) | null = null;
if (AUTOTEST) {
  const { createAutotest } = await import('./autotest');
  autoTestFn = createAutotest();
}
runDemo();
/* —— 启动等待并行化（本轮）：GPU 设备/管线初始化与下面的 wasm→缓存→存档链互不依赖，
 * 原来串行执行 = 首帧白白多等一整段渲染器初始化。这里先把 renderer.init 起起来，
 * 让它在存储链执行期间完成；帧循环仍由 rendererState.ready 把关，行为不变。
 * 实测口径见 tools/boot_attrib_probe.mjs（renderer_ready - saveReady 就是被叠掉的那段）。 */
startRenderer();
// wasm 体素内核就绪后继续（失败回退 JS 实现）；随后 IndexedDB 缓存与 worker 池异步就绪
await initWasm();
// 缓存命名空间按「世界家族 + 生成版本 + 种子」隔离（CR-01）。
// 旧调用传的是 `!FANTASY_WORLD` 布尔：自然/下界/末地三世界都落到 natural 命名空间，
// 同种子同坐标会互相串档（S4 已复现）。这里改传规范化的 WORLD_FAMILY。
await initCache(SEED, WORLD_FAMILY);
// —— 存档：启动时自动应用（在区块大量生成前回放 chunkEdits），主菜单「开始游戏」即继续 ——
await initSave();
await refreshSaveMenu();
{
  const saved = (params.get('fresh') === '1' || AUTOTEST) ? null : await loadGame();
  if (saved && saved.seed === SEED && applySaveData(saved)) {
    for (const s of takePendingCursorDrops()) for (let i = 0; i < s.count; i++) spawnDrop(player.pos.x, player.pos.y + 0.5, player.pos.z, s.type, 0, 0, 0.5);
    updateHotbar(); updateHeld();
    selectSlot(pendingSavedSelection);
  } else if (FANTASY_WORLD && !params.get('struct')) {
    // 奇观世界新档：出生在最近的奇观地标旁、面朝它（第一眼就是奇观而不是普通地形）。
    // R43：struct 参数（demo 定点传送）优先——wonderSpawnAnchor 会覆盖 demo 的位置设置。
    // 只在这个分支查找奇观出生锚点。worldgen 还有静态调用方，会参与首屏构建。
    const { wonderSpawnAnchor } = await import('./worldgen');
    const a = wonderSpawnAnchor();
    if (a) { player.pos.set(a.x, a.y, a.z); player.yaw = a.yaw; }
  }
  // R83：经传送门跨维度到达（?portal=1&px=&pz=）——存档载入后再落到映射坐标旁的安全平台，
  // 并搭一座回程门体（8:1 坐标映射见 portal_rules/redstone_ext.switchDimension）。
  ensureArrivalPortal();
}
// worker 池：gen/mesh 移出主线程（不可用或失败时自动回退主线程同步路径；pool=0 强制关闭）
if (params.get('pool') !== '0') await initStream(SEED, SEA);
// ?bench=1：实时 CPU 基准（墙钟计时），输出 #bench 节点供无头读取。
runBench();
// renderer.init 在部分环境（虚拟时间/慢 GPU）下长时间 pending——
// 非阻塞初始化，就绪前 animate 跳过渲染（requestAnimationFrame 保持循环）。
// 本轮起渲染器初始化已前移到启动链开头（见 runDemo() 之后的 startRenderer），这里不再重复调用。
initModeButton(); // R92：HUD 模式按钮（DOM 已就绪）
animate();
if (AUTOTEST && autoTestFn) autoTestFn();

/* —— PWA：仅生产构建注册 Service Worker（离线可玩）。
 * 开发模式不注册，避免缓存 vite 模块破坏 HMR；AUTOTEST 也不注册，保持测试环境干净。 */
const prodBuild = (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD === true;
if (prodBuild && !AUTOTEST && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* 离线能力不可用时静默降级 */ });
  });
}
