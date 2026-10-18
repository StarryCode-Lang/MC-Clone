/* 无头回归入口（?autotest=1）。仅在显式参数开启时创建测试面板和测试流程。 */
import { AUTOTEST, H, PH, PW, _setCreative, _setFlying, _setLastPC, _setPendingIdx, creative, dayTime } from './config';
import { AIR, BLOCKS, CANDLE, CARROT_S0, CARROT_S7, DIRT, FARMLAND_M7, FURNACE, FURNACE_NX, GLOWSTONE, GRASS, IRON_ORE, IT_APPLE, IT_CARROT, IT_COAL, IT_GAPPLE, IT_HELMET, IT_IRON_INGOT, IT_POTATO, IT_SEEDS, IT_WHEAT, POTATO_S0, POTATO_S7, STONE, TORCH, TORCH_PX, WATER, WHEAT, WHEAT_S0, cropKindOf, cropStageOf } from './blocks';
import { computeTops, heightAt } from './worldgen';
import { chunkEdits, chunks, getBlock, getChunk, setBlock } from './world';
import { getLightRaw, relightRegion } from './lighting';
import { buildChunkMesh } from './mesher';
import { scene } from './render';
import { W } from './wasm/wasm';
import { projectileCount, spawnArrow, updateArrows, updateDrops, updateParticles } from './fx';
import { SPAWN, drainFood, isSolid, keys, physicsStep, player } from './player';
import { addItem, helmetOnHead, selIdx, slots, selectSlot, totalItems, updateHeld, updateHotbar } from './inventory';
import { killMob, mobs, restoreMobs, serializeMobs, spawnMobAt, updateMobs } from './entities';
import { breakBlock, tryPlace, updateInteraction } from './interaction';
import { blockLoot } from './mining';
import { deleteFurnaceRecord, getFurnace, updateFurnaces } from './furnace';
import { deserializeFluidFlow, resetFluid, serializeFluidFlow, updateFluid } from './fluid';
import { cropTrackCount, forceCropGrowth, resetCrops } from './crops';
import { _setMouseR, locked, overlayEl } from './input';
import type { Chunk } from './chunktypes';
import { runStreamFaultProbe } from './stream';
import { headPivot } from './steve';

export function createAutotest(): (() => Promise<void>) | null {
  if (!AUTOTEST) return null;
  overlayEl.style.display = 'none';
  const tl = document.createElement('div');
  tl.id = 'testlog';
  tl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;background:rgba(0,0,0,.75);color:#fff;font:13px Consolas,monospace;padding:8px 12px;white-space:pre;';
  document.body.appendChild(tl);
  window.addEventListener('error', e => { tl.textContent += 'PAGEERROR: ' + e.message + ' @' + (e.filename || '') + ':' + e.lineno + '\n' + (e.error && e.error.stack ? String(e.error.stack).split('\n').slice(1, 4).join('\n') + '\n' : ''); });
  window.addEventListener('unhandledrejection', e => { tl.textContent += 'REJECTION: ' + (e.reason && e.reason.stack || e.reason) + '\n'; });
  const log = (name: string, ok: boolean, info?: string) => {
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
  const autoTestFn = async () => {
    const playButton = document.getElementById('btnPlay') as HTMLButtonElement;
    playButton.click(); // 无用户手势的无头环境会拒绝 Pointer Lock，必须仍能一次进入
    const gameCanvas = document.getElementById('game') as HTMLCanvasElement;
    const crosshair = document.getElementById('crosshair') as HTMLElement;
    log('single-click-entry', locked && overlayEl.style.display === 'none' && gameCanvas.style.cursor === 'none' && document.documentElement.classList.contains('game-input') && getComputedStyle(crosshair).display !== 'none', `locked=${locked} overlay=${overlayEl.style.display} cursor=${gameCanvas.style.cursor}`);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }));
    log('escape-cursor-release', !locked && overlayEl.style.display === 'flex' && gameCanvas.style.cursor === 'default' && !document.documentElement.classList.contains('game-input') && getComputedStyle(crosshair).display === 'none', `locked=${locked} overlay=${overlayEl.style.display} cursor=${gameCanvas.style.cursor}`);
    playButton.click();
    log('overlay-clickable', getComputedStyle(overlayEl).pointerEvents !== 'none', 'pointerEvents=' + getComputedStyle(overlayEl).pointerEvents);
    {
      const probe = runStreamFaultProbe();
      log('worker-fault-recovery', Object.values(probe).every(Boolean), JSON.stringify(probe));
    }
    // warm up: let chunk streaming finish before gameplay tests
    for (let i = 0; i < 900; i++) {
      await waitFrames(1);
      let m = 0; for (const c of chunks.values()) if (c.mesh || c.wmesh) m++;
      if (m >= 30) break;
    }
    { // wasm 内核健康检查：已加载、高度与地形可用、网格化计时
      const hx = heightAt(19, 25);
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
    {
      const beforeMobs = mobs.length;
      const beforeScene = scene.children.length;
      for (let i = 0; i < 100; i++) {
        const mob = spawnMobAt(Math.floor(player.pos.x) + 3, Math.floor(player.pos.z) + 3, 'villager');
        killMob(mob);
        mob.dying = 0;
        updateMobs(0);
        updateParticles(1);
      }
      log('mob-lifecycle-100', mobs.length === beforeMobs && scene.children.length === beforeScene,
        `mobs=${beforeMobs}->${mobs.length} scene=${beforeScene}->${scene.children.length}`);
    }
    {
      const old0 = slots[0], old1 = slots[1], oldSelection = selIdx, beforeChildren = headPivot.children.length;
      slots[0] = { type: IT_HELMET, count: 1 };
      slots[1] = null;
      for (let i = 0; i < 100; i++) { selectSlot(0); selectSlot(1); }
      const released = helmetOnHead === null && headPivot.children.length === beforeChildren;
      slots[0] = old0; slots[1] = old1; selectSlot(oldSelection);
      log('equipment-replace-100', released, `helmet=${helmetOnHead ? 'present' : 'released'} headChildren=${beforeChildren}->${headPivot.children.length}`);
    }
    {
      const bx = Math.floor(player.pos.x) + 7, by = Math.floor(player.pos.y) + 5, bz = Math.floor(player.pos.z);
      const saved: Array<[number, number]> = [];
      for (let x = bx - 4; x <= bx; x++) { saved.push([x, getBlock(x, by, bz)]); setBlock(x, by, bz, x === bx ? STONE : AIR); }
      const beforeScene = scene.children.length;
      const beforeProjectiles = projectileCount();
      for (let i = 0; i < 100; i++) {
        spawnArrow(bx - 3.5, by + 0.5, bz + 0.5, 54, 0, 0, 3);
        updateArrows(0.1);
      }
      const blocked = projectileCount() === beforeProjectiles && scene.children.length === beforeScene;
      for (const [x, block] of saved) setBlock(x, by, bz, block);
      log('projectile-thin-wall-100', blocked, `projectiles=${beforeProjectiles}->${projectileCount()} scene=${beforeScene}->${scene.children.length}`);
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
      tryPlace({ x: bx, y: ay - 1, z: bz, b: getBlock(bx, ay - 1, bz), fx: 0, fy: 1, fz: 0 });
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
      tryPlace({ x: bx, y: ay - 1, z: bz, b: getBlock(bx, ay - 1, bz), fx: 0, fy: 1, fz: 0 });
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
      const ccData = cc.data;
      if (!ccData) throw new Error(`Autotest chunk ${cxx},${czz} has no voxel data`);
      const k = cxx + ',' + czz;
      let em = chunkEdits.get(k);
      if (!em) { em = new Map<number, number>(); chunkEdits.set(k, em); }
      for (let yy = 13; yy < H; yy++) {
        const ii = (bx & 15) + (bz & 15) * 16 + yy * 256;
        ccData[ii] = AIR; em.set(ii, AIR);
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
      const R = (): number => (seedN = (seedN * 1664525 + 1013904223) | 0, ((seedN >>> 8) & 0xffffff) / 0x1000000);
      let mismatches = 0, edits = 0, firstInfo = '';
      const keyOf = (dx: number, dz: number): string => (cx0 + dx) + ',' + (cz0 + dz);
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
          const snap = new Map<Chunk, Uint8Array>();
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const ch = chunks.get(keyOf(dx, dz));
            if (!ch?.light) throw new Error(`Autotest chunk ${keyOf(dx, dz)} has no light data`);
            snap.set(ch, ch.light.slice());
          }
          relightRegion(cx0, cz0); // 全量重算（成为后续编辑的基线）
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const ch = chunks.get(keyOf(dx, dz));
            if (!ch?.data || !ch.light) throw new Error(`Autotest chunk ${keyOf(dx, dz)} is incomplete after relight`);
            const a = snap.get(ch), b = ch.light;
            if (!a) throw new Error(`Autotest light snapshot ${keyOf(dx, dz)} is missing`);
            if (a.length !== b.length && !firstInfo) firstInfo = `len ${a.length}vs${b.length}`;
            const n = Math.min(a.length, b.length);
            for (let q = 0; q < n; q++) if (a[q] !== b[q]) {
              mismatches++;
              if (!firstInfo) {
                const qy = (q / 256) | 0, qrem = q - qy * 256, qx = qrem % 16, qz = (qrem / 16) | 0;
                let col = '';
                for (let yy = Math.min(H - 1, qy + 3); yy >= Math.max(1, qy - 6); yy--) {
                  const ii = qx + qz * 16 + yy * 256;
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
      const deep: number[] = [];
      for (let dy = 4; dy <= 8; dy++) deep.push(getBlock(bx, gy - dy, bz));
      const allSolid = deep.every(b => b !== AIR && b !== WATER);
      log('dig-down', allSolid, `deep=${deep.map(b => BLOCKS[b] ? BLOCKS[b].name : b).join(',')}`);
    }
    // 17. 用户坐标探测：出生点旁 (17-21, 25-29) 的地下柱（用户报告挖开是空洞）
    {
      let airCols = 0, info = '';
      for (const [px, pz] of [[19, 25], [17, 27], [21, 29]]) {
        const gy = heightAt(px, pz);
        const col: number[] = [];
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
      const neighbors: string[] = [];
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
    // 20b. 熔炉朝向：面向 +x 放置 → 炉口朝 -x（朝玩家）；四个朝向共用同一容器记录
    {
      const bx = Math.floor(player.pos.x) + 11, bz = Math.floor(player.pos.z) + 3;
      const gy = heightAt(bx, bz);
      const prevYaw = player.yaw, prevPitch = player.pitch, prevSlot = slots[selIdx];
      _setCreative(true);
      player.yaw = -Math.PI / 2; player.pitch = 0; // 视线 +x
      slots[selIdx] = { type: FURNACE, count: 1 };
      tryPlace({ x: bx, y: gy, z: bz, b: getBlock(bx, gy, bz), fx: 0, fy: 1, fz: 0 });
      const placed = getBlock(bx, gy + 1, bz);
      const recOk = !!getFurnace(bx, gy + 1, bz);
      setBlock(bx, gy + 1, bz, AIR); deleteFurnaceRecord(bx, gy + 1, bz);
      slots[selIdx] = prevSlot; player.yaw = prevYaw; player.pitch = prevPitch; _setCreative(false);
      log('furnace-facing', placed === FURNACE_NX && recOk, `placed=${placed} rec=${recOk}`);
    }
    // 21. 简化流体：空中石台引水 → 水平扩散 8 格（官方 flowdistance 8；+9 处不入水）；移除源 → 流动格反向干涸
    {
      const px = Math.floor(player.pos.x) + 14, pz = Math.floor(player.pos.z) + 6;
      const py = Math.min(H - 4, heightAt(px, pz) + 30); // 空中隔离平台，避开地表零散水体
      for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
        setBlock(px + i, py, pz + j, STONE);
        setBlock(px + i, py + 1, pz + j, AIR);
        setBlock(px + i, py + 2, pz + j, AIR);
      }
      setBlock(px, py + 1, pz, WATER); // 源
      for (let i = 0; i < 150; i++) updateFluid(1 / 60); // 2.5s ≥ 8 层 × 0.25s
      let spreadOk = true;
      for (let d = 1; d <= 8; d++) if (getBlock(px + d, py + 1, pz) !== WATER) spreadOk = false;
      if (getBlock(px + 9, py + 1, pz) !== AIR) spreadOk = false;
      setBlock(px, py + 1, pz, AIR); // 拆源 → 反向 tick 干涸
      for (let i = 0; i < 200; i++) updateFluid(1 / 60);
      let dryOk = true;
      for (let d = 1; d <= 8; d++) if (getBlock(px + d, py + 1, pz) !== AIR) dryOk = false;
      for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
        setBlock(px + i, py, pz + j, AIR);
        setBlock(px + i, py + 1, pz + j, AIR);
      }
      resetFluid();
      log('fluid-flow', spreadOk && dryOk, `spread=${spreadOk} dry=${dryOk}`);
    }
    // 21b. 固定 tick 分层 + 流动层级持久化：每 tick 只推进 1 层；序列化 → resetFluid → 反序列化后拆源仍能反向干涸
    {
      resetFluid();
      const px = Math.floor(player.pos.x) + 14, pz = Math.floor(player.pos.z) + 6;
      const py = Math.min(H - 4, heightAt(px, pz) + 30);
      for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, STONE);
        setBlock(px + i, py + 1, pz + j, AIR);
      }
      setBlock(px, py + 1, pz, WATER); // 源
      for (let i = 0; i < 40; i++) updateFluid(1 / 60); // 40 帧 = 2 tick（0.25s/tick）
      const snap = serializeFluidFlow();
      const lvlAt = (dx: number) => { const c = snap.find(c => c[0] === px + dx && c[1] === py + 1 && c[2] === pz); return c ? c[3] : 0; };
      const srcExcluded = !snap.some(c => c[0] === px && c[1] === py + 1 && c[2] === pz); // 源不入表
      const layered = lvlAt(1) === 1 && lvlAt(2) === 2 && lvlAt(3) === 0; // 每 tick 推进 1 层，2 tick 只到 +2
      resetFluid();
      deserializeFluidFlow(snap);
      setBlock(px, py + 1, pz, AIR); // 拆源 → 反序列化回来的流动格必须仍按流动语义干涸
      for (let i = 0; i < 200; i++) updateFluid(1 / 60);
      const dryOk = getBlock(px + 1, py + 1, pz) === AIR && getBlock(px + 2, py + 1, pz) === AIR;
      for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, AIR);
        setBlock(px + i, py + 1, pz + j, AIR);
      }
      resetFluid();
      log('fluid-persist', srcExcluded && layered && dryOk,
        `cells=${snap.length} lvl(+1,+2)=${lvlAt(1)},${lvlAt(2)} src=${srcExcluded} dry=${dryOk}`);
    }
    // 21c. 进食：按住右键 1.6s 才结算（官方 Food：1.61s / 32 tick）；提前松手不消耗；
    //      饱和度先于饥饿值被扣且不超过饥饿值；饥饿值已满时只有金苹果可进食（官方例外）。
    {
      const prevCreative = creative;
      _setCreative(false);
      const prevHunger = player.hunger, prevSat = player.saturation, prevHealth = player.health;
      const prevPos = player.pos.clone(), prevPitch = player.pitch, prevYaw = player.yaw;
      // 移到无方块的高空并抬头，避免右键命中箱子/熔炉而打开容器（进食会被容器界面中断）
      player.pos.set(SPAWN.x, H - 8, SPAWN.z); player.pitch = 1.5; player.yaw = 0; player.vel.set(0, 0, 0);
      player.hunger = 10; player.saturation = 0; player.health = 20;
      slots[selIdx] = { type: IT_APPLE, count: 2 }; updateHotbar();
      _setMouseR(true);
      for (let i = 0; i < 8; i++) updateInteraction(0.1); // 0.8s < 1.6s
      const notEaten = (slots[selIdx]?.count ?? 0) === 2 && player.hunger === 10;
      const slowed = player.eatT > 0;
      for (let i = 0; i < 12; i++) updateInteraction(0.1); // 累计 2.0s ≥ 1.6s
      const eaten = (slots[selIdx]?.count ?? 0) === 1 && player.hunger === 14 && Math.abs(player.saturation - 2.4) < 1e-6;
      _setMouseR(false); updateInteraction(0.1);
      const eatTReset = player.eatT === 0;
      // 饥饿值已满：普通食物不可进食
      player.hunger = 20; player.saturation = 20;
      _setMouseR(true);
      for (let i = 0; i < 20; i++) updateInteraction(0.1);
      const fullBlocked = (slots[selIdx]?.count ?? 0) === 1;
      _setMouseR(false); updateInteraction(0.1);
      // 金苹果例外：满饥饿值仍可进食，并回满血（heal 效果）
      slots[selIdx] = { type: IT_GAPPLE, count: 1 }; player.health = 10; updateHotbar();
      _setMouseR(true);
      for (let i = 0; i < 20; i++) updateInteraction(0.1);
      const gappleOk = slots[selIdx] === null && player.health === 20 && player.saturation <= player.hunger;
      _setMouseR(false); updateInteraction(0.1);
      // 饱和度先于饥饿值被扣（官方 Hunger：foodSaturationLevel 先耗尽）
      player.hunger = 12; player.saturation = 0.5;
      drainFood(0.5);
      const satFirst = player.saturation === 0 && player.hunger === 12;
      drainFood(1);
      const thenHunger = player.saturation === 0 && player.hunger === 11;
      slots[selIdx] = null; updateHotbar();
      player.pos.copy(prevPos); player.pitch = prevPitch; player.yaw = prevYaw;
      player.hunger = prevHunger; player.saturation = prevSat; player.health = prevHealth;
      _setCreative(prevCreative);
      log('eating', notEaten && slowed && eaten && eatTReset && fullBlocked && gappleOk && satFirst && thenHunger,
        `hold=${notEaten} slow=${slowed} eat=${eaten} reset=${eatTReset} full=${fullBlocked} gapple=${gappleOk} satFirst=${satFirst} hungerAfter=${thenHunger}`);
    }
    // 21d. 农业循环：耕地 → 三种作物 → 随机刻生长（强制推进）→ 成熟收获 → 失去支撑断裂
    {
      resetCrops();
      const px = Math.floor(player.pos.x) + 22, pz = Math.floor(player.pos.z) + 10;
      const py = Math.min(H - 4, heightAt(px, pz) + 26);
      for (let i = -1; i <= 3; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, STONE);
        setBlock(px + i, py + 1, pz + j, AIR);
        setBlock(px + i, py + 2, pz + j, AIR);
      }
      for (let i = 0; i < 3; i++) setBlock(px + i, py, pz, FARMLAND_M7);
      setBlock(px, py + 1, pz, WHEAT_S0);
      setBlock(px + 1, py + 1, pz, CARROT_S0);
      setBlock(px + 2, py + 1, pz, POTATO_S0);
      const trackedOk = cropTrackCount() === 3;
      forceCropGrowth();
      const stageOk = cropStageOf(getBlock(px, py + 1, pz)) === 1
        && cropStageOf(getBlock(px + 1, py + 1, pz)) === 1
        && cropStageOf(getBlock(px + 2, py + 1, pz)) === 1;
      for (let i = 0; i < 6; i++) forceCropGrowth();
      const matureOk = getBlock(px, py + 1, pz) === WHEAT
        && getBlock(px + 1, py + 1, pz) === CARROT_S7
        && getBlock(px + 2, py + 1, pz) === POTATO_S7
        && cropKindOf(CARROT_S7) === 1 && cropKindOf(POTATO_S7) === 2;
      // 收获数量：random 固定 0.5 → 小麦种子 3、胡萝卜/马铃薯 2+3=5、毒马铃薯 0
      const wheatDrops = blockLoot(WHEAT, null, () => 0.5);
      const carrotDrops = blockLoot(CARROT_S7, null, () => 0.5);
      const potatoDrops = blockLoot(POTATO_S7, null, () => 0.5);
      const dropOk = wheatDrops.some(d => d.type === IT_WHEAT && d.count === 1)
        && wheatDrops.some(d => d.type === IT_SEEDS && d.count === 3)
        && carrotDrops[0].type === IT_CARROT && carrotDrops[0].count === 5
        && potatoDrops[0].type === IT_POTATO && potatoDrops[0].count === 5;
      const youngOk = blockLoot(WHEAT_S0, null, () => 0.5)[0].type === IT_SEEDS
        && blockLoot(CARROT_S0, null, () => 0.5)[0].type === IT_CARROT
        && blockLoot(POTATO_S0, null, () => 0.5)[0].type === IT_POTATO;
      // 支撑消失（耕地变泥土）→ 作物断裂并消失
      setBlock(px + 2, py, pz, DIRT);
      forceCropGrowth();
      const uprootOk = getBlock(px + 2, py + 1, pz) === AIR;
      for (let i = -1; i <= 3; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, AIR);
        setBlock(px + i, py + 1, pz + j, AIR);
      }
      resetCrops();
      log('crops', trackedOk && stageOk && matureOk && dropOk && youngOk && uprootOk,
        `track=${trackedOk} stage=${stageOk} mature=${matureOk} drop=${dropOk} young=${youngOk} uproot=${uprootOk}`);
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
  return autoTestFn;
}
