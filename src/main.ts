import { FANTASY_WORLD } from './config';
/* 我的世界 — 网页版 · 入口
 * 主循环 + 自动化测试 + 演示参数。
 * 由 Vite 从 src/ 的 ES 模块依赖图构建并加载。
 */
import { AC, AUTOTEST, EYE, H, PH, PW, SEA, STEP, WALK, _setAttackT, _setBobAmp, _setCamMode, _setCreative, _setCurBright, _setFlying, _setFpFallback, _setHurtT, _setLastPC, _setPendingIdx, _setWalkPhase, attackT, bobAmp, camMode, creative, curBright, dayTime, dead, flying, fpFallback, hurtT, lastPC, params, pendingIdx, reducedMotion, SEED, settings, sndLPF, walkPhase } from './config';
import { AIR, BLOCKS, CANDLE, DIRT, FURNACE, GLOWSTONE, GRASS, IRON_ORE, IT_COAL, IT_IRON_INGOT, LEAVES, LOG, SAND, SNOW, STONE, TORCH, TORCH_PX, WATER } from './blocks';
import { biomeAt, circleCenter, citadelCenter, colossusCenter, computeTops, continentCenter, crystalCenter, dungeonCenter, heightAt, pyramidCenter, ringCenter, ruinCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter } from './worldgen';
import { chunkEdits, chunks, ckey, getBlock, getChunk, setBlock } from './world';
import { getLightRaw, relightRegion } from './lighting';
import { uDayUniform, uTimeUniform, updateChunks, updateSectorCulling, buildChunkMesh } from './mesher';
import { CLOUD_PERIOD, DAY_HOR, DAY_TOP, NIGHT_HOR, NIGHT_TOP, SUNSET_HOR, SUNSET_TOP, _grayC, _horC, _topC, camera, cloudMat, cloudTex, clouds, moon, postProcessing, renderer, scene, smaaEnabled, smooth01, stars, sun, sunDir, uSkyHor, uSkyTop } from './render';
import { raycast } from './targeting';
import { initWasm, W } from './wasm/wasm';
import { initStream } from './stream';
import { initCache } from './cache';
import { applySaveData, initSave, loadGame } from './save';
import { spawnBubbles, updateArrows, updateBubbles, updateDrops, updateFlames, updateLightUniforms, updateParticles, updateSmoke } from './fx';
import { _setWeather, _setWeatherT, updatePrecip, updateWeather, wCur, weather, weatherT, weatherTarget } from './weather';
import { SPAWN, isSolid, keys, physicsStep, player, targetFov } from './player';
import { _setSwingT, addItem, heldGroup, selIdx, selectSlot, slots, swingT, totalItems, updateHeld, updateHotbar } from './inventory';
import { closeInventory, openInventory, setCreative, showToast } from './creative';
import { _setMapOpen, drawHUDCompass, drawMap, ensureMapBase, mapOpen, mapOverlay, markExplored, updateSteve } from './map';
import { mobs, restoreMobs, serializeMobs, spawnMobAt, updateMobs } from './entities';
import { locked, overlayEl } from './input';
import { breakBlock, camDir, tryPlace, updateInteraction } from './interaction';
import { deleteFurnaceRecord, getFurnace, updateFurnaces } from './furnace';
import { resetFluid, updateFluid } from './fluid';
import { updateDebug, updateStatusUI, waterOverlayEl } from './survival';
import { touchPlaying } from './touch';
import { updateWonderFx } from './wonder_fx';


/* ============================================================
   MAIN LOOP
============================================================ */
export let last = performance.now() / 1000, acc = 0, frameNo = 0;
let _frameAvgMs = 16.7; // 滚动平均帧时长（EMA，供自适应流送预算）
function animate() {
  requestAnimationFrame(animate);
  // renderer.init 未就绪（部分环境长时间 pending）：跳过本帧渲染，循环保持
  if (!rendererReady) return;
  const now = performance.now() / 1000;
  let dt = Math.min(0.1, now - last);
  last = now;
  frameNo++;

  // fixed-step physics
  acc += dt;
  while (acc >= STEP) { physicsStep(STEP); acc -= STEP; }

  // camera
  camera.rotation.order = 'YXZ';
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
  _setAttackT(Math.max(0, attackT - dt));
  _setHurtT(Math.max(0, hurtT - dt));

  // —— 昼夜交替（官方时间轴：1日 = 24000 tick = 20 分钟）——
  const phi = (dayTime / 24000) * Math.PI * 2; // 0=日出 6000=正午 12000=日落 18000=午夜
  sunDir.set(Math.cos(phi) * 0.92, Math.sin(phi), 0.26).normalize();
  const el = sunDir.y;
  const dayF = smooth01((el + 0.05) / 0.27);           // 0 深夜 → 1 白天
  const duskF = Math.max(0, 1 - Math.abs(el) / 0.22);  // 日出/日落峰值
  _topC.copy(NIGHT_TOP).lerp(DAY_TOP, dayF).lerp(SUNSET_TOP, duskF * 0.5).lerp(_grayC, wCur.gray * 0.8);
  _horC.copy(NIGHT_HOR).lerp(DAY_HOR, dayF).lerp(SUNSET_HOR, duskF * 0.85);
  _horC.lerp(_grayC, wCur.gray * 0.85);
  // 天空渐变改为 GPU 端混合：只上传顶部/地平线两个 vec3 uniform（与原顶点色公式一致）
  uSkyTop.value.set(_topC.r, _topC.g, _topC.b);
  uSkyHor.value.set(_horC.r, _horC.g, _horC.b);
  updateWeather(dt);
  const b = 0.22 + 0.78 * dayF; // 世界亮度（天气削弱）
  _setCurBright(b * wCur.dim);
  uDayUniform.value.setRGB(b * (0.86 + 0.14 * dayF), b * (0.88 + 0.12 * dayF) * (1 - 0.22 * duskF), b * (0.95 + 0.05 * dayF) * (1 - 0.38 * duskF)).multiplyScalar(wCur.dim);
  cloudMat.color.setScalar((0.35 + 0.65 * dayF) * (1 - wCur.gray * 0.4));
  cloudMat.opacity = wCur.cloudO * 0.85;
  uTimeUniform.value = now;
  stars.material.opacity = (1 - dayF) * 0.85;
  stars.visible = dayF < 0.98;
  stars.rotation.y += dt * 0.008;
  sun.position.copy(camera.position).addScaledVector(sunDir, 430);
  sun.lookAt(camera.position);
  sun.visible = el > -0.25;
  sun.material.color.setRGB(1, 0.95 - 0.35 * duskF, 0.85 - 0.55 * duskF);
  moon.position.copy(camera.position).addScaledVector(sunDir, -430);
  moon.lookAt(camera.position);
  moon.visible = el < 0.25;

  // underwater effect
  if (player.headInWater) {
    waterOverlayEl.style.display = 'block';
    scene.fog.color.setHex(0x1d4f9c); scene.fog.near = 2; scene.fog.far = 28;
  } else {
    waterOverlayEl.style.display = 'none';
    scene.fog.color.copy(_horC); scene.fog.near = wCur.fogN; scene.fog.far = wCur.fogF;
  }
  if (sndLPF) sndLPF.frequency.setTargetAtTime(player.headInWater ? 650 : 20000, AC.currentTime, 0.12);

  if (locked || AUTOTEST || touchPlaying) updateInteraction(dt);

  // held item swing
  if (swingT > 0) {
    _setSwingT(Math.max(0, swingT - dt * 3.5));
    const k = Math.sin(swingT * Math.PI);
    heldGroup.rotation.x = -k * 0.8;
    heldGroup.position.y = -0.55 - k * 0.12;
    heldGroup.position.z = -0.85 - k * 0.18;
  }

  // 自适应流送预算：按近期平均帧时长缩放（EMA），帧耗时长时压低预算、宽裕时提高
  _frameAvgMs = _frameAvgMs * 0.95 + dt * 1000 * 0.05;
  const chunkBudget = Math.max(2, Math.min(24, _frameAvgMs * 0.35));
  // 菜单背景优先把出生点附近生成完整；进入游戏后回到更保守的帧预算。
  updateChunks(locked ? Math.min(8, chunkBudget) : Math.max(10, chunkBudget), locked ? 8 : 12);
  updateSectorCulling(); // 方位角扇区剔除：隐藏相机背后远处扇区（O(扇区)/帧）
  updateParticles(dt);
  updateSmoke(dt);   // 燃烧烟雾（池化粒子）
  updateDrops(dt, now);
  updateArrows(dt);
  updateFlames(now);
  updateLightUniforms();
  updateWonderFx(now);
  updateBubbles(dt, now);
  // 减弱动效（无障碍）：缩 dt → 雨雪更稀疏、下落更缓（粒子重生率同步降低，视觉更平静）
  updatePrecip(reducedMotion() ? dt * 0.35 : dt, now);
  if (player.headInWater && Math.random() < dt * 5) spawnBubbles();
  markExplored();
  drawHUDCompass();
  if (mapOpen) drawMap();
  updateSteve(dt);
  updateMobs(dt);
  updateFurnaces(dt); // 熔炉实时冶炼（界面关闭仍继续）
  updateFluid(dt);    // 简化流体 tick（有界队列；仅玩家改动触发，世界生成不受影响）
  updateStatusUI();
  updateDebug(dt);

  // 天空固定在世界；云层只按云纹周期网格跳转，避免飞行时云层与玩家同步移动
  window.__sky.position.copy(camera.position);
  const cloudX = Math.round(camera.position.x / CLOUD_PERIOD) * CLOUD_PERIOD;
  const cloudZ = Math.round(camera.position.z / CLOUD_PERIOD) * CLOUD_PERIOD;
  clouds.position.set(cloudX, 192, cloudZ);
  // 贴图偏移与云平面的网格锚定同步，跨越周期时无突跳；风向漂移保持缓慢。
  cloudTex.offset.x = (cloudX / CLOUD_PERIOD + now * 0.0035) % 1;
  cloudTex.offset.y = (-cloudZ / CLOUD_PERIOD + now * 0.002) % 1;

  if (smaaEnabled && postProcessing.ready) postProcessing.pp.render(); else renderer.render(scene, camera);
}

/* ============================================================
   AUTOTEST (headless smoke test, ?autotest=1)
============================================================ */
window.GAME = { player, keys, slots, selIdx, getBlock, setBlock, heightAt, chunkCount: () => chunks.size, breakBlock, tryPlace, selectSlot: i => selectSlot(i), addItem, totalItems, raycast, camDir, camera, setCreative, openInventory, closeInventory, showToast, getLightRaw,
  getFurnace, updateFurnaces, updateFluid, serializeMobs, restoreMobs,
  get creative() { return creative; }, get flying() { return flying; }, get dayTime() { return dayTime; } };
let autoTestFn = null;
if (AUTOTEST) {
  overlayEl.style.display = 'none';
  const tl = document.createElement('div');
  tl.id = 'testlog';
  tl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;background:rgba(0,0,0,.75);color:#fff;font:13px Consolas,monospace;padding:8px 12px;white-space:pre;';
  document.body.appendChild(tl);
  window.addEventListener('error', e => { tl.textContent += 'PAGEERROR: ' + e.message + ' @' + (e.filename || '') + ':' + e.lineno + '\n' + (e.error && e.error.stack ? String(e.error.stack).split('\n').slice(1, 4).join('\n') + '\n' : ''); });
  window.addEventListener('unhandledrejection', e => { tl.textContent += 'REJECTION: ' + (e.reason && e.reason.stack || e.reason) + '\n'; });
  const log = (name, ok, info) => {
    console.log(`TEST:${name}:${ok ? 'PASS' : 'FAIL'}${info ? ' [' + info + ']' : ''}`);
    tl.textContent += `TEST:${name}:${ok ? 'PASS' : 'FAIL'}${info ? ' [' + info + ']' : ''}\n`;
    document.title = 'AUTOTEST ' + (ok ? 'PASS' : 'FAIL');
  };
  // timer-based frame wait: works under virtual time even when rAF is throttled
  const waitFrames = (n: number) => new Promise<void>(r => {
    let c = 0;
    const t = setInterval(() => { if (++c >= n) { clearInterval(t); r(); } }, 16);
  });
  log('start', true, 'autotest booted');
  autoTestFn = async () => {
    const playButton = document.getElementById('btnPlay') as HTMLButtonElement;
    playButton.click(); // 无用户手势的无头环境会拒绝 Pointer Lock，必须仍能一次进入
    const gameCanvas = document.getElementById('game') as HTMLCanvasElement;
    const crosshair = document.getElementById('crosshair') as HTMLElement;
    log('single-click-entry', locked && overlayEl.style.display === 'none' && gameCanvas.style.cursor === 'none' && document.documentElement.classList.contains('game-input') && getComputedStyle(crosshair).display !== 'none', `locked=${locked} overlay=${overlayEl.style.display} cursor=${gameCanvas.style.cursor}`);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }));
    log('escape-cursor-release', !locked && overlayEl.style.display === 'flex' && gameCanvas.style.cursor === 'default' && !document.documentElement.classList.contains('game-input') && getComputedStyle(crosshair).display === 'none', `locked=${locked} overlay=${overlayEl.style.display} cursor=${gameCanvas.style.cursor}`);
    playButton.click();
    log('overlay-clickable', getComputedStyle(overlayEl).pointerEvents !== 'none', 'pointerEvents=' + getComputedStyle(overlayEl).pointerEvents);
    // warm up: let chunk streaming finish before gameplay tests
    for (let i = 0; i < 900; i++) {
      await waitFrames(1);
      let m = 0; for (const c of chunks.values()) if (c.mesh || c.wmesh) m++;
      if (m >= 30) break;
    }
    { // wasm 内核健康检查：已加载、高度与地形可用、网格化计时
      const hx = heightAt(19, 25), hz = heightAt(25, 30);
      const b0 = getBlock(19, hx, 25);
      let solid = 0;
      for (let x = -16; x < 16; x++) for (let z = -16; z < 16; z++) {
        const bb = getBlock(x, heightAt(x, z), z);
        if (bb !== AIR && bb !== WATER) solid++;
      }
      const t0 = performance.now();
      let acc = 0;
      for (let k = 0; k < 2000; k++) acc += heightAt(-2000 + k, 500 - k);
      const t1 = performance.now();
      const meshMs = W ? (() => {
        const c = getChunk(2, 2);
        if (!c.light) relightRegion(2, 2);
        const t2 = performance.now();
        buildChunkMesh(c);
        return performance.now() - t2;
      })() : -1;
      const ok = !!W && hx >= 2 && hx <= 470 && b0 !== AIR && solid === 1024 && acc !== 0;
      log('wasm-kernel', ok, `W=${W ? 'on' : 'off'} h=${hx} b=${b0} solid=${solid} heightAt2000=${(t1 - t0).toFixed(1)}ms mesh1chunk=${meshMs.toFixed(1)}ms`);
    }
    // 1. settle on ground —— 确定性：直接泵物理步（渲染帧率不影响判定）
    for (let i = 0; i < 300; i++) physicsStep(1 / 60);
    const grounded = player.onGround;
    log('spawn-grounded', grounded, `y=${player.pos.y.toFixed(2)}`);
    // 2. jump — pump physicsStep directly for determinism (same code path as the game loop)
    const pump = (n: number, step?: number) => { for (let i = 0; i < n; i++) physicsStep(step || 1 / 60); };
    {
      pump(10); // ensure settled
      const jy0 = player.pos.y; let peak = jy0;
      keys.Space = true;
      for (let i = 0; i < 40; i++) { physicsStep(1 / 60); peak = Math.max(peak, player.pos.y); }
      keys.Space = false;
      for (let i = 0; i < 200 && !player.onGround; i++) physicsStep(1 / 60);
      log('jump', peak - jy0 > 1.0 && peak - jy0 < 1.7, `apex +${(peak - jy0).toFixed(2)}`);
    }
    // 3. walk forward
    {
      const sx = player.pos.x, sz = player.pos.z;
      keys.KeyW = true; pump(120); keys.KeyW = false; pump(10);
      const dist = Math.hypot(player.pos.x - sx, player.pos.z - sz);
      log('walk', dist > 4, `${dist.toFixed(1)} blocks in 2s`);
    }
    // 4. collision: stone wall ahead, walk into it
    {
      player.yaw = -Math.PI / 2; player.pitch = 0; // face +x
      pump(10);
      const bx = Math.floor(player.pos.x + 2), by = Math.floor(player.pos.y), bz = Math.floor(player.pos.z);
      setBlock(bx, by, bz, STONE); setBlock(bx, by + 1, bz, STONE);
      keys.KeyW = true; pump(90); keys.KeyW = false;
      const stopped = player.pos.x <= bx - PW + 0.05;
      const inside = isSolid(getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.1), Math.floor(player.pos.z)));
      log('collision', stopped && !inside, `x=${player.pos.x.toFixed(2)} wallFace=${bx - PW}`);
      setBlock(bx, by, bz, AIR); setBlock(bx, by + 1, bz, AIR);
      player.yaw = 0.65; pump(10);
    }
    // 5. mine block below feet -> inventory
    {
      const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
      const by = Math.floor(player.pos.y) - 1;
      const before = getBlock(bx, by, bz);
      const n0 = totalItems();
      breakBlock({ x: bx, y: by, z: bz, b: before });
      for (let i = 0; i < 90; i++) updateDrops(1 / 60, i / 60); // 确定性模拟掉落物飞行与拾取
      const got = getBlock(bx, by, bz) === AIR && totalItems() === n0 + 1;
      log('mine-collect', got, `broke ${BLOCKS[before].name}, items ${n0}->${totalItems()}`);
      setBlock(bx, by, bz, before);
      await waitFrames(40); // settle back on restored ground
    }
    // 6. place selected block into a guaranteed-air cell above ground
    {
      selectSlot(0);
      if (!slots[selIdx]) addItem(GRASS);
      await waitFrames(2);
      const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
      let ay = Math.floor(player.pos.y + PH) + 1; // first air cell above the player's head
      while (ay < H - 1 && getBlock(bx, ay, bz) !== AIR) ay++;
      const n0 = totalItems();
      tryPlace({ x: bx, y: ay - 1, z: bz, fx: 0, fy: 1, fz: 0 });
      await waitFrames(5);
      const placedB = getBlock(bx, ay, bz);
      log('place', placedB !== AIR && totalItems() === n0 - 1, `placed ${BLOCKS[placedB]?.name ?? 'air'} at y=${ay}, items ${n0}->${totalItems()}`);
      setBlock(bx, ay, bz, AIR);
    }
    // 7. 创造模式：飞行 + 无限放置 + 昼夜时钟
    {
      _setCreative(true);
      _setFlying(true); // 模拟双击空格开启
      const fy0 = player.pos.y;
      keys.Space = true; pump(30); keys.Space = false;
      const rose = player.pos.y - fy0;
      keys.ControlLeft = true; pump(20); keys.ControlLeft = false;
      _setFlying(false);
      pump(150); // 落地
      // 创造放置不消耗
      slots[0] = { type: STONE, count: 7 };
      updateHotbar(); updateHeld();
      const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
      let ay = Math.floor(player.pos.y + PH) + 1;
      while (ay < H - 1 && getBlock(bx, ay, bz) !== AIR) ay++;
      tryPlace({ x: bx, y: ay - 1, z: bz, fx: 0, fy: 1, fz: 0 });
      const inf = getBlock(bx, ay, bz) === STONE && slots[0] && slots[0].count === 7;
      setBlock(bx, ay, bz, AIR);
      slots[0] = null; updateHotbar(); updateHeld();
      // 昼夜时钟推进（20 tick/秒）
      const t0 = dayTime;
      pump(240, 1 / 120); // 240 × 1/120s = 2 模拟秒 = 40 tick
      log('creative-fly-place', rose > 2 && inf, `rose ${rose.toFixed(1)}, count stays 7, placed stone`);
      log('daynight-clock', dayTime - t0 >= 39.9 && dayTime - t0 <= 40.1, `+${(dayTime - t0).toFixed(1)} ticks/2s (expect 40), time ${(dayTime | 0)}`);
      _setCreative(false);
    }
    // 8. 光照：地表明亮 / 深处黑暗 / 蜡烛照明（直接清空整条竖直到世界顶，排除巨构/树冠遮挡）
    {
      const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
      const cxx = bx >> 4, czz = bz >> 4;
      const cc = getChunk(cxx, czz);
      const k = cxx + ',' + czz;
      let em = chunkEdits.get(k);
      if (!em) { em = new Map(); chunkEdits.set(k, em); }
      for (let yy = 13; yy < H; yy++) {
        const ii = (bx & 15) + (bz & 15) * 16 + yy * 256;
        cc.data[ii] = AIR; em.set(ii, AIR);
      }
      computeTops(cc);
      relightRegion(cxx, czz);
      setBlock(bx, 10, bz, AIR); setBlock(bx, 11, bz, AIR); setBlock(bx, 12, bz, STONE);
      const skyDeep = getLightRaw(bx, 10, bz) >> 4;
      const skySurf = getLightRaw(bx, heightAt(bx, bz) + 1, bz) >> 4;
      setBlock(bx, 10, bz, CANDLE);
      const candleLit = getLightRaw(bx, 11, bz) & 15;
      setBlock(bx, 10, bz, STONE); setBlock(bx, 11, bz, STONE); setBlock(bx, 12, bz, STONE);
      const hgt = Math.min(H - 2, heightAt(bx, bz));
      for (let yy = 13; yy < hgt; yy++) setBlock(bx, yy, bz, DIRT);
      setBlock(bx, hgt, bz, GRASS);
      log('lighting', skyDeep === 0 && skySurf === 15 && candleLit === 2, `sky deep=${skyDeep} surf=${skySurf} candle=${candleLit}`);
    }
    // 8.5 增量光照差分：随机编辑走 delta 路径，定期与全量重算逐字节比对
    {
      const cx0 = Math.floor(player.pos.x / 16), cz0 = Math.floor(player.pos.z / 16);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const ch = getChunk(cx0 + dx, cz0 + dz); if (!ch.light) relightRegion(cx0 + dx, cz0 + dz); }
      let seedN = 20260902;
      const R = () => (seedN = (seedN * 1664525 + 1013904223) | 0, ((seedN >>> 8) & 0xffffff) / 0x1000000);
      let mismatches = 0, edits = 0, firstInfo = '';
      const keyOf = (dx, dz) => (cx0 + dx) + ',' + (cz0 + dz);
      for (let step = 0; step < 240; step++) {
        const x = Math.floor(player.pos.x) + ((R() * 22) | 0) - 11;
        const z = Math.floor(player.pos.z) + ((R() * 22) | 0) - 11;
        const y = Math.max(1, heightAt(x, z) + ((R() * 8) | 0) - 6);
        const oldT = getBlock(x, y, z);
        const roll = R();
        const t = roll < 0.45 ? AIR : roll < 0.75 ? STONE : roll < 0.9 ? GLOWSTONE : WATER;
        if (t === oldT) continue;
        setBlock(x, y, z, t);
        edits++;
        if (edits % 8 === 0) {
          const snap = new Map();
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const ch = chunks.get(keyOf(dx, dz));
            snap.set(ch, ch.light.slice());
          }
          relightRegion(cx0, cz0); // 全量重算（成为后续编辑的基线）
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const ch = chunks.get(keyOf(dx, dz));
            const a = snap.get(ch), b = ch.light;
            if (a.length !== b.length && !firstInfo) firstInfo = `len ${a.length}vs${b.length}`;
            const n = Math.min(a.length, b.length);
            for (let q = 0; q < n; q++) if (a[q] !== b[q]) {
              mismatches++;
              if (!firstInfo) {
                const qy = (q / 256) | 0, qrem = q - qy * 256, qx = qrem % 16, qz = (qrem / 16) | 0;
                const wx = (cx0 + dx) * 16 + qx, wz = (cz0 + dz) * 16 + qz;
                let col = '';
                for (let yy = Math.min(H - 1, qy + 3); yy >= Math.max(1, qy - 6); yy--) {
                  const ii = qx + qz * 16 + yy * 256;
                  const sIdx = qx + (wz >> 4) * 0 + qz * 16 + yy * 256;
                  col += `${yy}:t=${ch.data[ii]},d=${a[ii]},f=${b[ii]} `;
                }
                firstInfo = `step${step} ch(${dx},${dz})@(${qx},${qz},${qy}) delta=${a[q]} full=${b[q]} | ${col}`;
              }
              break;
            }
          }
        }
      }
      log('lighting-delta', mismatches === 0, `edits=${edits} mismatches=${mismatches} ${firstInfo}`);
    }
    // 9. 动物：生成 + 存活 + 移动
    {
      const mx = Math.floor(player.pos.x) + 4, mz = Math.floor(player.pos.z);
      const m = spawnMobAt(mx, mz, 'pig');
      const n0 = mobs.length;
      pump(120);
      log('mobs', n0 >= 1 && mobs.includes(m) && (m.moving || m.timer > 0), `${mobs.length} 只动物在场（含1只猪）`);
    }
    // 10. world sanity
    {
      let solid = 0;
      for (let x = -16; x < 16; x++) for (let z = -16; z < 16; z++) {
        const b = getBlock(x, heightAt(x, z), z);
        if (b !== AIR && b !== WATER) solid++;
      }
      log('terrain', solid > 400, `solid surface cols=${solid}/1024`);
    }
    // 14. 火把：光照 14 级 + 墙式依附 + 支撑破坏联动
    {
      const bx = Math.floor(player.pos.x) + 3, bz = Math.floor(player.pos.z);
      const gy = heightAt(bx, bz);
      setBlock(bx, gy + 1, bz, TORCH);
      const lit = getLightRaw(bx, gy + 2, bz) & 15; // 火把上方一格的方块光（源 14 → 邻 13）
      setBlock(bx + 2, gy + 2, bz, STONE);
      setBlock(bx + 3, gy + 2, bz, TORCH_PX); // 附于 (bx+2) 的 +x 壁面
      const wallOk = getBlock(bx + 3, gy + 2, bz) === TORCH_PX;
      setBlock(bx, gy + 1, bz, AIR);
      setBlock(bx + 2, gy + 2, bz, AIR); // 拆支撑 → 墙式火把应随之掉落
      const popped = getBlock(bx + 3, gy + 2, bz) === AIR;
      log('torch', lit >= 13 && wallOk && popped, `light=${lit} wallTorch=${wallOk} popOnBreak=${popped}`);
    }
    // 15. 地下岩层：地表以下必须是石头（不得出现空洞）
    {
      const bx = Math.floor(player.pos.x) + 6, bz = Math.floor(player.pos.z);
      const gy = heightAt(bx, bz);
      let solid = 0, airN = 0;
      for (let dy = 3; dy <= 10; dy++) {
        const b = getBlock(bx, gy - dy, bz);
        if (b === AIR || b === WATER) airN++; else solid++;
      }
      log('underground', solid >= 8 && airN === 0, `solid=${solid} air=${airN} (of 8, gy=${gy})`);
    }
    // 16. 挖掘串联：挖开表土后下层完整（无空洞），且不引发连锁清空
    {
      const bx = Math.floor(player.pos.x) - 6, bz = Math.floor(player.pos.z);
      const gy = heightAt(bx, bz);
      breakBlock({ x: bx, y: gy, z: bz, b: getBlock(bx, gy, bz) });
      breakBlock({ x: bx, y: gy - 1, z: bz, b: getBlock(bx, gy - 1, bz) });
      breakBlock({ x: bx, y: gy - 2, z: bz, b: getBlock(bx, gy - 2, bz) });
      const deep = [];
      for (let dy = 4; dy <= 8; dy++) deep.push(getBlock(bx, gy - dy, bz));
      const allSolid = deep.every(b => b !== AIR && b !== WATER);
      log('dig-down', allSolid, `deep=${deep.map(b => BLOCKS[b] ? BLOCKS[b].name : b).join(',')}`);
    }
    // 17. 用户坐标探测：出生点旁 (17-21, 25-29) 的地下柱（用户报告挖开是空洞）
    {
      let airCols = 0, info = '';
      for (const [px, pz] of [[19, 25], [17, 27], [21, 29]]) {
        const gy = heightAt(px, pz);
        const col = [];
        for (let y = Math.max(1, gy - 8); y <= gy; y++) col.push(getBlock(px, y, pz));
        const airCnt = col.filter(b => b === AIR || b === WATER).length;
        if (airCnt > 2) airCols++;
        info += `${px},${pz}@h${gy}:${col.map(b => b.toString(16).padStart(2, '0')).join('')} `;
      }
      log('spawn-underground', airCols === 0, info);
    }
    // 18. 深挖复现：沙滩沙柱一路挖到基岩（用户场景：沙子沉降 + 深挖后周边是否被掏空）
    {
      const px = 19, pz = 25;
      const gy = heightAt(px, pz);
      for (let y = gy; y >= 1; y--) {
        const b = getBlock(px, y, pz);
        if (b !== AIR && b !== WATER) breakBlock({ x: px, y, z: pz, b });
      }
      // 挖完后：本列应只剩空气；周边列地下必须仍然完整
      const neighbors = [];
      for (const [nx, nz] of [[px + 2, pz], [px - 2, pz], [px, pz + 2], [px, pz - 2]]) {
        const gy2 = heightAt(nx, nz);
        for (let dy = 3; dy <= 8; dy++) {
          const b = getBlock(nx, gy2 - dy, nz);
          if (b === AIR || b === WATER) neighbors.push(`${nx},${nz},${gy2 - dy}=AIR`);
        }
      }
      const selfBottom = getBlock(px, 1, pz);
      log('deep-dig', neighbors.length === 0, `voids=${neighbors.length} ${neighbors.slice(0, 4).join(' ')} bottom=${BLOCKS[selfBottom] ? BLOCKS[selfBottom].name : selfBottom}`);
    }
    // 19. 流送往返：飞远触发数据释放/卸载 → 飞回重建 → 地下仍必须完整（用户场景）
    {
      _setCreative(true); _setFlying(true);
      player.pos.set(800.5, 120, 800.5); player.vel.set(0, 0, 0);
      _setLastPC(null); _setPendingIdx(0);
      for (let i = 0; i < 150; i++) await waitFrames(1); // 远处流送（老区块卸载/数据释放）
      player.pos.set(19.5, 90, 30.5); player.vel.set(0, 0, 0);
      _setLastPC(null); _setPendingIdx(0);
      for (let i = 0; i < 500 && !(player.onGround); i++) await waitFrames(1); // 飞回 + 重建
      for (let i = 0; i < 60; i++) await waitFrames(1);
      let airN = 0, samples = 0;
      for (const [px, pz] of [[17, 27], [21, 29], [23, 31], [25, 33]]) {
        const gy = heightAt(px, pz);
        for (let dy = 3; dy <= 8; dy++) {
          samples++;
          const b = getBlock(px, gy - dy, pz);
          if (b === AIR || b === WATER) airN++;
        }
      }
      _setFlying(false); _setCreative(false);
      // 视觉复现：回到出生点后挖一口 2×2 深井并看向它（配合 --screenshot 检查渲染空洞）
      _setCreative(true);
      for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) {
        const px = 27 + dx, pz = 29 + dz;
        for (let y = heightAt(px, pz); y > heightAt(px, pz) - 7 && y > 1; y--) {
          const b = getBlock(px, y, pz);
          if (b !== AIR && b !== WATER) breakBlock({ x: px, y, z: pz, b });
        }
      }
      player.pos.set(30.5, heightAt(30, 29) + 3, 29.5); player.vel.set(0, 0, 0);
      player.yaw = Math.PI * 0.5; player.pitch = -0.55; // 朝井看
      _setCreative(false);
      log('roundtrip', airN === 0, `airAfterRoundtrip=${airN}/${samples}`);
    }
    // 20. 熔炉：放置 → 投入铁矿石+煤 → 泵 11s → 产出铁锭（实时冶炼，不依赖界面打开）
    {
      const bx = Math.floor(player.pos.x) + 9, bz = Math.floor(player.pos.z) + 3;
      const gy = heightAt(bx, bz);
      setBlock(bx, gy + 1, bz, FURNACE);
      const st = getFurnace(bx, gy + 1, bz);
      st.i = { type: IRON_ORE, count: 2 };
      st.f = { type: IT_COAL, count: 1 };
      updateFurnaces(11); // 一次泵完 11s（≥10s 单件时长；煤热值 8 件 → 燃烧余量应 >0）
      const outOk = !!st.o && st.o.type === IT_IRON_INGOT && st.o.count === 1 && !!st.i && st.i.count === 1;
      const burnOk = st.burn > 60; // 80s 燃时 - 11s ≈ 69s
      setBlock(bx, gy + 1, bz, AIR);
      deleteFurnaceRecord(bx, gy + 1, bz);
      log('furnace-smelt', outOk && burnOk, `out=${st.o ? st.o.type + '×' + st.o.count : 'none'} burn=${st.burn.toFixed(1)}`);
    }
    // 21. 简化流体：空中石台引水 → 水平扩散 3 格（+4 处不入水）；移除源 → 流动格反向干涸
    {
      const px = Math.floor(player.pos.x) + 14, pz = Math.floor(player.pos.z) + 6;
      const py = Math.min(H - 4, heightAt(px, pz) + 30); // 空中隔离平台，避开地表零散水体
      for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, STONE);
        setBlock(px + i, py + 1, pz + j, AIR);
        setBlock(px + i, py + 2, pz + j, AIR);
      }
      setBlock(px, py + 1, pz, WATER); // 源
      for (let i = 0; i < 60; i++) updateFluid(1 / 60);
      const spreadOk = getBlock(px + 1, py + 1, pz) === WATER && getBlock(px + 2, py + 1, pz) === WATER
        && getBlock(px + 3, py + 1, pz) === WATER && getBlock(px + 4, py + 1, pz) === AIR;
      setBlock(px, py + 1, pz, AIR); // 拆源 → 反向 tick 干涸
      for (let i = 0; i < 160; i++) updateFluid(1 / 60);
      const dryOk = getBlock(px + 1, py + 1, pz) === AIR && getBlock(px + 2, py + 1, pz) === AIR && getBlock(px + 3, py + 1, pz) === AIR;
      for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, AIR);
        setBlock(px + i, py + 1, pz + j, AIR);
      }
      resetFluid();
      log('fluid-flow', spreadOk && dryOk, `spread=${spreadOk} dry=${dryOk}`);
    }
    // 22. 实体存档往返：序列化 → 清场 → 恢复（类型集合一致）
    {
      spawnMobAt(Math.floor(player.pos.x) + 2, Math.floor(player.pos.z) + 2, 'sheep');
      const snap = serializeMobs();
      const types0 = mobs.filter(m => m.dying === undefined).map(m => m.type).sort().join(',');
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      const n = restoreMobs(snap);
      const types1 = mobs.map(m => m.type).sort().join(',');
      log('mob-save', n > 0 && n === snap.length && types1 === types0, `${n}/${snap.length} restored [${types1}]`);
    }
    console.log('TEST:DONE');
    tl.textContent += 'TEST:DONE\n';
  };
}
// demo mode for visual verification: pre-filled hotbar + held item
if (params.get('demo') === '1') {
  overlayEl.style.display = 'none';
  for (let i = 0; i < 3; i++) { addItem(GRASS); addItem(DIRT); addItem(STONE); addItem(LOG); addItem(LEAVES); addItem(SAND); }
  selectSlot(3);
  player.pitch = -0.08;
  if (params.get('yaw') !== null && params.get('yaw') !== '') player.yaw = parseFloat(params.get('yaw'));
  if (params.get('pitch') !== null && params.get('pitch') !== '') player.pitch = parseFloat(params.get('pitch'));
  if (params.get('view') === '3') _setCamMode(1);
  if (params.get('inv') === '1') openInventory();
  if (params.get('map') === '1') { _setMapOpen(true); mapOverlay.style.display = 'flex'; ensureMapBase(true); markExplored(); }
  if (params.get('cave') === '1') { // 地下洞窟演示：蜡烛 + 荧石 + 火把照明
    const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
    for (let dy = 10; dy <= 12; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 3; dz++) setBlock(bx + dx, dy, bz + dz, AIR);
    setBlock(bx - 1, 10, bz - 1, CANDLE);
    setBlock(bx, 10, bz + 1, CANDLE);
    setBlock(bx, 12, bz, GLOWSTONE);
    setBlock(bx - 1, 11, bz + 2, TORCH_PX); // 墙式火把（附左壁）
    setBlock(bx + 1, 10, bz + 3, TORCH);    // 地面火把
    player.pos.set(bx + 0.5, 10, bz + 3.5);
    player.vel.set(0, 0, 0);
    player.pitch = -0.06; player.yaw = 0;
  }
  const bioW = params.get('biome'); // 传送到指定群系
  if (bioW) {
    let found = null;
    for (let i = 0; i < 4000 && !found; i++) {
      const a = i * 2.39996, r = 8 + i * 9;
      const x = Math.floor(player.pos.x + Math.cos(a) * r), z = Math.floor(player.pos.z + Math.sin(a) * r);
      if (biomeAt(x, z) === bioW) found = [x, z];
    }
    if (found) { const h2 = heightAt(found[0], found[1]); player.pos.set(found[0] + 0.5, h2 + 2, found[1] + 0.5); }
  }
  if (params.get('village') === '1') { // 传送到最近村庄
    const r0x = Math.floor(player.pos.x / 160), r0z = Math.floor(player.pos.z / 160);
    let v = null;
    for (let rad = 0; rad < 8 && !v; rad++) {
      for (let dz = -rad; dz <= rad && !v; dz++) for (let dx = -rad; dx <= rad && !v; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
        v = villageCenter(r0x + dx, r0z + dz) || null;
      }
    }
    if (v) { const h2 = heightAt(v.x + 8, v.z + 8); player.pos.set(v.x + 8.5, h2 + 2, v.z + 8.5); player.yaw = Math.PI * 0.8; }
  }
  const w0 = params.get('weather'); // 指定天气
  if (w0) { const tg = weatherTarget(w0); if (tg) { _setWeather(w0); _setWeatherT(9999); Object.assign(wCur, tg); } }
  const st = params.get('struct'); // 传送到指定文明遗迹
  if (st === 'mountain') {
    // 出生点 600 格内搜索最高山峰（解析式：peak 判据与 genChunkData 地表逻辑一致 ——
    // h>=140 雪、h>=96 石；且 h>90 处不长树，topType 必然等于地表逻辑结果，无需生成区块。
    // 旧版逐样本 getChunk 会在同步循环里生成 1.2 万个区块（~1.5GB）导致 OOM 黑屏）
    let best = null, bestH = 0, bestNat = null, bestNatH = 0;
    for (let i = 0; i < 12000; i++) {
      const a = i * 2.39996, r = 8 + i * 0.05;
      const x = Math.floor(player.pos.x + Math.cos(a) * r), z = Math.floor(player.pos.z + Math.sin(a) * r);
      const h = heightAt(x, z);
      if (h > bestH) { bestH = h; best = [x, z]; }
      if (h > bestNatH && h >= 96) { bestNatH = h; bestNat = [x, z]; } // h>=96 → 地表为石/雪（自然山顶）
    }
    const target = bestNat || best, targetH = bestNat ? bestNatH : bestH;
    if (target) {
      _setCreative(true); _setFlying(true);
      const dx = SPAWN.x - target[0], dz = SPAWN.z - target[1];
      const dl = Math.hypot(dx, dz) || 1;
      player.pos.set(target[0] + dx / dl * 130, targetH + 60, target[1] + dz / dl * 130);
      player.vel.set(0, 0, 0);
      player.pitch = -0.3;
      player.yaw = Math.atan2(-(target[0] + 0.5 - player.pos.x), -(target[1] + 0.5 - player.pos.z));
    }
  } else if (st) {
    const cfg: any = { sky: [224, skyCenter], ruin: [104, ruinCenter], dungeon: [88, dungeonCenter], pyramid: [152, pyramidCenter], wizard: [136, wizardCenter], circle: [104, circleCenter], ring: [408, ringCenter], wonder: [240, wonderCenter], citadel: [368, citadelCenter], colossus: [368, colossusCenter], crystal: [560, crystalCenter], ziggurat: [450, zigguratCenter], continent: [600, continentCenter] }[st];
    if (cfg) {
      let f = null;
      const r0x = Math.floor(player.pos.x / cfg[0]), r0z = Math.floor(player.pos.z / cfg[0]);
      for (let rad = 0; rad < 10 && !f; rad++) {
        for (let dz = -rad; dz <= rad && !f; dz++) for (let dx = -rad; dx <= rad && !f; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
          const cand = cfg[1](r0x + dx, r0z + dz);
          if (cand && (st !== 'ruin' && st !== 'wonder' || biomeAt(cand.x, cand.z) === 'plains')) f = cand;
        }
      }
        if (f) {
        if (st === 'sky') { _setCreative(true); _setFlying(true); player.pos.set(f.x + 7.5, f.iy + 2.5, f.z + 7.5); player.vel.set(0, 0, 0); player.pitch = 0.08; player.yaw = Math.PI * 0.25; }
        else if (st === 'ruin') { player.pos.set(f.x + 6.5, f.h + 3, f.z + 6.5); player.pitch = -0.12; player.yaw = Math.PI * 0.25; }
        else if (st === 'pyramid') { player.pos.set(f.x + 9.5, heightAt(f.x + 9, f.z + 9) + 2, f.z + 9.5); player.pitch = -0.05; player.yaw = Math.PI * 0.25; }
        else if (st === 'wizard') { player.pos.set(f.x + 7.5, heightAt(f.x + 7, f.z + 7) + 2, f.z + 7.5); player.pitch = 0.35; player.yaw = Math.PI * 0.3; }
        else if (st === 'circle') { player.pos.set(f.x + 9.5, heightAt(f.x + 9, f.z + 9) + 2, f.z + 9.5); player.pitch = -0.1; player.yaw = Math.PI * 0.25; }
        else if (st === 'ring') { _setCreative(true); _setFlying(true); player.pos.set(f.x + 24.5, f.y + 2.5, f.z + 0.5); player.vel.set(0, 0, 0); player.pitch = 0.12; player.yaw = Math.PI / 2; }
        else if (st === 'wonder') { _setCreative(true); _setFlying(true); player.pos.set(f.x + 70, Math.min(H - 8, 330), f.z + 70); player.vel.set(0, 0, 0); player.pitch = 0.15; player.yaw = Math.PI * 1.25; }
        else if (st === 'citadel') { _setCreative(true); _setFlying(true); player.pos.set(f.x + 42, Math.min(H - 8, f.h + 30), f.z + 42); player.vel.set(0, 0, 0); player.pitch = -0.42; player.yaw = Math.PI * 1.25; }
        else if (st === 'colossus') { player.pos.set(f.x + 2, heightAt(f.x + 2, f.z + 24) + 3, f.z + 24); player.pitch = 0.28; player.yaw = 0; }
        else if (st === 'crystal') { // 水晶田：cdist= 距场心距离（大距离 → 地平线剪影视图；小距离 → 真实网格视图）
          _setCreative(true); _setFlying(true);
          const cd = Math.min(3000, Math.max(120, parseFloat(params.get('cdist')) || 260));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          player.pos.set(px, Math.min(H - 20, f.h + Math.max(70, cd * 0.22)), pz); player.vel.set(0, 0, 0);
          player.pitch = -0.24;
          player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else if (st === 'ziggurat') { // 神庙金字塔：400×400 基座（cdist 默认 450 → 全貌剪影视角）
          _setCreative(true); _setFlying(true);
          const cd = Math.min(3000, Math.max(150, parseFloat(params.get('cdist')) || 450));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          player.pos.set(px, Math.min(H - 20, f.h + Math.max(80, cd * 0.22)), pz); player.vel.set(0, 0, 0);
          player.pitch = -0.22;
          player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else if (st === 'continent') { // 浮空大陆：巨型浮岛（cdist 默认 600 → 顶面全貌）
          _setCreative(true); _setFlying(true);
          const cd = Math.min(4000, Math.max(200, parseFloat(params.get('cdist')) || 600));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          player.pos.set(px, Math.min(H - 20, f.topY + cd * 0.18), pz); player.vel.set(0, 0, 0);
          player.pitch = -0.18;
          player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else { player.pos.set(f.x + 0.5, f.y + 1.05, f.z + 0.5); player.vel.set(0, 0, 0); player.pitch = -0.05; }
      }
    }
  }
}
// wasm 体素内核就绪后继续（失败回退 JS 实现）；随后 IndexedDB 缓存与 worker 池异步就绪
await initWasm();
await initCache(SEED, !FANTASY_WORLD);
// —— 存档：启动时自动应用（在区块大量生成前回放 chunkEdits），主菜单「开始游戏」即继续 ——
await initSave();
{
  const saved = (params.get('fresh') === '1' || AUTOTEST) ? null : await loadGame();
  if (saved && saved.seed === SEED) {
    applySaveData(saved);
    updateHotbar(); updateHeld();
    selectSlot((applySaveData as any).pendingSel ?? 0);
  }
}
// worker 池：gen/mesh 移出主线程（不可用或失败时自动回退主线程同步路径；pool=0 强制关闭）
if (params.get('pool') !== '0') await initStream(SEED, SEA);
// ?bench=1：实时 CPU 基准（墙钟计时），输出 #bench 节点供无头读取
if (params.get('bench') === '1') {
  const wall = () => Date.now();
  let t0 = wall(); let acc = 0;
  for (let k = 0; k < 200000; k++) acc += heightAt((k * 7919) % 100000 - 50000, (k * 104729) % 100000 - 50000);
  const tHeight = wall() - t0;
  const genN = 12;
  t0 = wall();
  for (let k = 0; k < genN; k++) getChunk((k - 6) * 4, (k % 5) * 4);
  const tGen = wall() - t0;
  t0 = wall();
  for (let k = 0; k < genN; k++) { const c = chunks.get(ckey((k - 6) * 4, (k % 5) * 4)); if (c) relightRegion((k - 6) * 4, (k % 5) * 4); }
  const tLight = wall() - t0;
  t0 = wall();
  for (let k = 0; k < genN; k++) { const c = chunks.get(ckey((k - 6) * 4, (k % 5) * 4)); if (c) buildChunkMesh(c); }
  const tMesh = wall() - t0;
  const d = document.createElement('div');
  d.id = 'bench';
  const backend = (renderer as any).backend ? ((renderer as any).backend.isWebGPUBackend ? 'webgpu' : 'webgl2') : 'webgl';
  d.textContent = JSON.stringify({ backend, wasm: !!W, heightAt200k: +tHeight.toFixed(0), gen12: +tGen.toFixed(0), light12: +tLight.toFixed(0), mesh12: +tMesh.toFixed(0), acc: acc | 0 });
  document.body.appendChild(d);
}
// renderer.init 在部分环境（虚拟时间/慢 GPU）下长时间 pending——
// 非阻塞初始化，就绪前 animate 跳过渲染（requestAnimationFrame 保持循环）
let rendererReady = false;
let frames = 0;
renderer.init().then(() => {
  rendererReady = true;
}).catch((e: any) => {
  rendererReady = true;
  console.warn('[renderer] init 失败:', e);
});
animate();
if (AUTOTEST && autoTestFn) autoTestFn();
