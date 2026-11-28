/* 无头回归入口（?autotest=1）。仅在显式参数开启时创建测试面板和测试流程。 */
import { AUTOTEST, EYE, H, PH, PW, REACH, T, _setCreative, _setDayCount, _setDayTime, _setFallDist, _setFlying, _setLastPC, _setPendingIdx, _setRestT, _setShieldBlockT, _setShieldBlocking, creative, dayCount, dayTime, gameRules, restT, settings } from './config';
import { AIR, ANVIL, BED, BED_HEAD_PX, BED_PX, BLOCKS, BOOKSHELF, BREWING_STAND, ENCHANTING_TABLE, CANDLE, CARROT_S0, CARROT_S7, CHEST, CHEST_NX, COAL_ORE, DIAMOND_ORE, DIRT, FARMLAND_M7, FURNACE, FURNACE_LIT, FURNACE_NX, GLASS, GLOWSTONE, GRASS, GRINDSTONE, IRON_ORE, IT_APPLE, IT_BOW, IT_BOOK, IT_CARROT, IT_SWORD_W, IT_COAL, IT_ENCH_BOOK, IT_GAPPLE, IT_HELMET, IT_IRON_BOOTS, IT_IRON_INGOT, IT_LAPIS, IT_DYE_BLUE, IT_MUTTON_RAW, IT_POTATO, IT_PICK_D, IT_PICK_I, IT_PICK_W, IT_SEEDS, IT_WHEAT, IT_CHESTPLATE, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS, LAPIS_ORE, LOG, POTATO_S0, POTATO_S7, PLANKS, BEETROOT_S0, BEETROOT_S3, MELON, MELON_STEM0, SUGAR_CANE, STONE, TORCH, TORCH_PX, WATER, WHEAT, WHEAT_S0, WOOL_WHITE, bedFacingOf, bedIsHead, cropKindOf, cropStageOf,
  IT_WATER_BOTTLE, IT_NETHER_WART, IT_BLAZE_POWDER, IT_POTION_AWKWARD, IT_POTION_SPEED, IT_POTION_SPEED_EXT, IT_SUGAR, IT_GUNPOWDER, IT_POTION_POISON, IT_SPLASH_POISON, IT_SHIELD, IT_SPEAR_W, IRON_BLOCK, PUMPKIN, IT_MILK_BUCKET, IT_BUCKET, IT_BUCKET_W, IT_PAINTING, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_ARROW, IT_CROSSBOW, IT_ROD, IT_TRIDENT, IT_MACE, IT_ENCH_GOLDEN_APPLE, IT_FIREWORK_ROCKET, IT_FIREWORK_2, IT_FIREWORK_3, AMETHYST_BLOCK, IT_AMETHYST_SHARD, SOUL_SAND, soulSandSpeedFactor,
  // 附魔书用例 41 的「附魔→目标装备」映射：按 EnchantDef.kinds 选同 kind 物品（见用例内注释）
  IT_AXE_I, IT_SHOVEL_I, IT_HOE_W, IT_SHEARS, IT_IRON_LEGGINGS, durabilityFor } from './blocks'; // R78 下界群系冒烟（灵魂沙减速端点）
import { computeTops, heightAt, netherBiomeAt, netherBiomeNameAt } from './worldgen';
import { ckey, chunkEdits, chunks, getBlock, getChunk, setBlock } from './world';
import { getLightRaw, relightRegion } from './lighting';
import { raycast } from './targeting';
import { buildChunkMesh, disposeMeshGeo } from './mesher';
import { terrainMeshPoolStats } from './mesh_pool';
import { camera, scene } from './render';
import { W } from './wasm/wasm';
import { fireworkFlight, fxPoolStats, particlePoolStats, projectileCount, spawnArrow, spawnDrop, spawnParticles, spawnProj, spawnTridentForTest, updateArrows, updateDrops, updateParticles } from './fx';
import { SPAWN, drainFood, isSolid, keys, physicsStep, player } from './player';
import { addItem, addItems, selIdx, slots, selectSlot, totalItems, updateHeld, updateHotbar } from './inventory';
import { armorPoints, armorReduction, armorSlots, equipArmor, setArmorSlots, unequipArmor } from './armor';
import { applyCollarColor, collarHexOf } from './mob_models';
import { NETHER_SPAWN_TABLE, NETHER_BIOME_SPAWN_TABLES, NETHER_STRIDER_WEIGHT, applyTameCat, applyTameWolf, creeperLightningCharge, hasLOS, feedMob, killMob, leashMob, mobModelStats, mobs, netherBiomeSpawnPick, netherSpawnPick, repairGolem, restoreMobs, serializeMobs, shearMob, spawnMobAt, togglePetSit, trySpawnGolem, unleashMob, updateMobs, mountMob, dismountMob, getRiding, disposeMob } from './entities';
import { breakPainting, paintings, paintingStats, pickPainting, tryPlacePainting, updatePaintings } from './painting';
import { frameItem, frameRotation, rotateFrame, setFrameItem } from './frames';
import { ITEM_FRAME } from './blocks';
import { breakBlock, crossbowChargeForTest, crossbowLoadedForTest, sleepForTest, tryPickBlock, tryPlace, updateInteraction } from './interaction';
import { ENCHANTS, ENCH_LOYALTY, ENCH_MULTISHOT, ENCH_QUICK_CHARGE, TREASURE_ENCHANTS, enchantDef, enchantLevelForCost } from './enchants';
import { _setEnchantRandomForTest, closeEnchanting, enchantChoose, enchantPut, enchantState, openEnchanting } from './enchanting';
import { anvilState, anvilUiClose, anvilUiOpen, anvilUiPut, anvilUiTakeResult } from './anvil';
import { grindstoneState, grindstoneUiClose, grindstoneUiOpen, grindstoneUiPut, grindstoneUiTakeResult } from './grindstone';
import { blockLoot } from './mining';
import { deleteFurnaceRecord, getFurnace, updateFurnaces } from './furnace';
import { chestContents, chestBlockedAbove, chestOpen, chestViewState, closeChest, dropChestContents, openChest } from './chest';
import { chestLidState, updateChestLid } from './chest_lid';
import { deserializeFluidFlow, resetFluid, serializeFluidFlow, updateFluid } from './fluid';
import { cropTrackCount, forceCropGrowth, resetCrops } from './crops';
import { _setMouseR, locked, overlayEl } from './input';
import { MAX_VOICES, activeVoiceCount, attenuationGain, ghastVoice, reserveVoice, resetVoices, setAudioListener, spatialGain } from './audio';
import { _setWeather, columnTopAt, precipBlocked, precipStats, updatePrecip, wCur, weather } from './weather';
import type { Chunk } from './chunktypes';
import { runStreamFaultProbe } from './stream';
import { rendererState } from './renderer_boot';
import { headPivot } from './steve';
import { damage, resetHurtInvul, updateStatusUI } from './survival';
import { completeCommand, executeCommand } from './commands';
import { setDifficulty, DIFF_EASY, DIFF_PEACEFUL, DIFF_NORMAL, DIFF_HARD, mobMeleeDamage, hostileSpawnAllowed, phantomSpawnAllowed } from './mobrules';
import { mobDrops } from './mobrules';
import { absorptionPoints, addEffect, clearEffects, effectAmp, effectRemaining, removeEffect, updateEffects } from './effects';
import { addXp, levelFromXp, setXpTotal, updateXpUI, xpForLevel as xpForLevelCheck, xpTotal } from './experience';
import { clearOrbsForTest, orbStats, spawnOrbs, updateOrbs } from './orbs';
import { closeInventory, creativeFilterState, openInventory } from './creative';
import { BUTTON_STONE, BUTTON_STONE_ON, IT_TOTEM, IT_EMERALD, LEVER, RS_LAMP, RS_LAMP_LIT, RS_TORCH, RS_TORCH_OFF, RS_WIRE, REDSTONE_BLOCK, repeaterId, repeaterOn, repeaterCycleDelay, comparatorId, comparatorOn, comparatorToggleMode, tripwireHookId, tripwireHookOn, tripwireId, tripwireActive, isTripwireHook, DISPENSER, DROPPER, HOPPER, OBSERVER, OBSERVER_ON, isObserver, RAIL_X, RAIL_Z, RAIL_NX, RAIL_SX, PRAIL_X_OFF, PRAIL_X_ON, DRAIL_X_OFF, DRAIL_X_ON, isRailFamily, PLATE_STONE, RS_WIRE_END, rsSourcePower } from './blocks';
import { pressButton, redstoneStats, resetRedstoneRuntime, toggleLever, updateRedstone } from './redstone';
import { resetTripwireRuntime, tripwireBroken, tripwireAxisForTest, updateTripwire, notifyTripwire } from './tripwire';
import { registerDispenser, insertIntoDispenser, dispenserSlotsForTest, dispenserFaceForTest, notifyDispenserPower, deleteDispenserRecord } from './dispenser';
import { registerHopper, notifyHopperPower, deleteHopperRecord, hopperSlotsForTest, updateHoppers } from './hopper';
import { registerObserver, updateObservers } from './observer';
import { minecartStep } from './rails';
import { stampWorldgenExt } from './extworldgen';
import { resetRailsRuntime, updateRails } from './rails';
import { analogLevelAt, hitTargetBlock, redstoneExtState, resetRedstoneExtRuntime, toggleDaylightSensor, updateRedstoneExt } from './redstone_ext';
import { DAYLIGHT_SENSOR, DAYLIGHT_SENSOR_ON, DAYLIGHT_SENSOR_INV_ON, TARGET_BLOCK, TARGET_BLOCK_ON, pistonId, pistonExtended, isPistonHead, isPiston, pistonDir, isStickyPiston, SLIME_BLOCK, HONEY_BLOCK, IT_GLASS_BOTTLE, IT_HONEY_BOTTLE } from './blocks';
import { closeTrading, countItem, resetTrading, resetVillagerXp, setVillagerXp, tradingExecute, tradingOpenForTest, tradingRestockCheck, tradingState } from './trading';
import { brewOpenForTest, brewStateSnapshot, closeBrewing, getBrew, resetBrews, updateBrews } from './brew';
import { findShoreYaw } from './entities';
import { closeCrafting, craftTableClose, craftTableOpen, craftTableState, craftTableUiClear, craftTableUiPut, craftTableUiTakeResult, openCrafting, recipeBookState } from './crafting';

export function createAutotest(): (() => Promise<void>) | null {
  if (!AUTOTEST) return null;
  const DIAG = typeof location !== 'undefined' && location.search.includes('diag=1');
  let rafN = 0;
  if (DIAG) { const tick = () => { rafN++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  const tCreate = performance.now();
  const tReal0 = Date.now();
  overlayEl.style.display = 'none';
  const tl = document.createElement('div');
  tl.id = 'testlog';
  tl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;background:rgba(0,0,0,.75);color:#fff;font:13px Consolas,monospace;padding:8px 12px;white-space:pre;';
  document.body.appendChild(tl);
  const diag = (msg: string) => { if (!DIAG) return; console.log('DIAG ' + msg); tl.textContent += 'DIAG ' + msg + '\n'; };
  window.addEventListener('error', e => { tl.textContent += 'PAGEERROR: ' + e.message + ' @' + (e.filename || '') + ':' + e.lineno + '\n' + (e.error && e.error.stack ? String(e.error.stack).split('\n').slice(1, 4).join('\n') + '\n' : ''); });
  window.addEventListener('unhandledrejection', e => { tl.textContent += 'REJECTION: ' + (e.reason && e.reason.stack || e.reason) + '\n'; });
  // 逐用例耗时统计：浏览器 autotest 是验证流程里最贵的一环（~33s），
  // 把每条用例的耗时打进日志，才能看出时间花在哪一条上（决定精简取舍的依据）。
  const timings: Array<{ name: string; ms: number }> = [];
  let lastMark = performance.now();
  const log = (name: string, ok: boolean, info?: string) => {
    const now = performance.now();
    const dt = now - lastMark;
    lastMark = now;
    timings.push({ name, ms: dt });
    console.log(`TEST:${name}:${ok ? 'PASS' : 'FAIL'}[${dt.toFixed(0)}ms${info ? ' ' + info : ''}]`);
    tl.textContent += `TEST:${name}:${ok ? 'PASS' : 'FAIL'}[${dt.toFixed(0)}ms${info ? ' ' + info : ''}]\n`;
    document.title = 'AUTOTEST ' + (ok ? 'PASS' : 'FAIL');
  };
  // —— 帧等待 ——
  // 无头 dump-dom 运行时（--headless=new --dump-dom --virtual-time-budget）里
  // requestAnimationFrame 被 Chrome 的虚拟时间策略饿死：整套回归只跑出 ~30 帧，
  // 主循环的 updateChunks / physicsStep 几乎不推进（实测 900 次「等一帧」期间
  // chunks 恒为 0、网格数恒为 0）。按 16ms 一帧去等拿不到任何渲染/流送进展，
  // 只会把虚拟时钟白白推前（900 帧 = 14.4s）。
  // 改成「让出一次宏任务」：MessageChannel 的 postMessage 是纯任务（不挂定时器），
  // 既给事件循环一次排空机会（worker 消息 / IndexedDB 回调），又不推进虚拟时钟。
  const yieldChan = new MessageChannel();
  let yieldPending: (() => void) | null = null;
  yieldChan.port1.onmessage = () => { const r = yieldPending; yieldPending = null; if (r) r(); };
  const yieldTask = () => new Promise<void>(r => { yieldPending = r; yieldChan.port2.postMessage(0); });
  const waitFrames = async (n: number) => { for (let i = 0; i < n; i++) await yieldTask(); };
  // 条件等待：轮询到条件成立即返回；maxSteps 是超时兜底（防止条件永不可满足时挂死）
  const waitFor = async (cond: () => boolean, maxSteps = 60): Promise<boolean> => {
    for (let i = 0; i < maxSteps; i++) {
      if (cond()) return true;
      await waitFrames(1);
    }
    return cond();
  };
  // 分片：verify 用 4 个 Chrome 页面并行跑 4 个**成本均衡**的片段
  // （?autotest=1&shard=i&shards=4）。不传参时 SHARDS=1，四个片段都会执行 ——
  // 与原先的单页全量完全一致（便于排障）。
  //
  // 片段按「实测用例耗时」切（不是按代码行或用例数）。改造前只有 2 段，
  // 第 818 行是唯一真正的分片边界，两段用例数 36 : 68（76% 挤在一段）。
  // 现在按实测耗时把 19.2s 的用例总成本切成 4 段（4 分片实测：3.8/5.5/5.2/5.0s）：
  //   seg0 = 入口 4 例 + wasm-kernel..furnace-smelt ≈ 3.8s
  //   seg1 = furnace-facing..crops                ≈ 5.5s
  //   seg2 = mob-save..minecart                   ≈ 5.2s
  //   seg3 = redstoneext..nether2                 ≈ 5.0s
  // 用例一个也不劈开（每段都以整条用例为边界）。
  // SHARDS=2 时 seg0+seg1 / seg2+seg3 的归属与改造前的两段划分完全一致。
  const qp = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const SHARD = Math.max(0, Number.parseInt(qp.get('shard') || '0', 10) || 0);
  const SHARDS = Math.max(1, Number.parseInt(qp.get('shards') || '1', 10) || 1);
  const SEG_COUNT = 4;
  const inSeg = (i: number): boolean => SHARDS <= 1 || Math.floor((i * SHARDS) / SEG_COUNT) === SHARD;
  // 「本页第一个片段」判定：只有从出生点新开一页的片段才需要先落稳。
  // 改造前只有后半段（存档/战斗…）有这一步；按片段归属推广后：
  // 片段 2/3 属于旧的后半段 → 需要落稳；片段 0/1 属于旧的前半段 → 不需要。
  const firstOwnedSeg = (i: number): boolean => { for (let j = 0; j < i; j++) if (inSeg(j)) return false; return true; };
  const needsSettle = (i: number): boolean => SHARDS > 1 && i >= 2 && firstOwnedSeg(i);
  log('start', true, 'autotest booted');
  const autoTestFn = async () => {
    if (DIAG) diag(`bootAwait=${(performance.now() - tCreate).toFixed(0)}ms real=${Date.now() - tReal0}ms navReal=${Date.now() - performance.timeOrigin}ms raf=${rafN} t=${performance.now().toFixed(0)}`);
    const playButton = document.getElementById('btnPlay') as HTMLButtonElement;
    playButton.click(); // 无用户手势的无头环境会拒绝 Pointer Lock，必须仍能一次进入
    if (DIAG) diag(`afterClick=${(performance.now() - tCreate).toFixed(0)}ms raf=${rafN}`);
    if (inSeg(0)) {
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
    }
    // warm up: 出生点邻域的方块数据必须驻留，后续玩法用例（物理/光照/地形）都跑在真实区块上。
    // 原实现是「最多等 900 帧，直到 30 个区块建好网格」；无头环境下主循环拿不到动画帧，
    // 网格只由 updateChunks 构建 —— 提前退出条件（30 个带网格的区块）永不成立，
    // 900 帧（14.4s 虚拟时间）全部空转（实测 chunks 恒为 0、网格数恒为 0）。
    // 改为条件等待：按需生成出生点 3×3 邻域的区块数据（getChunk 兜底路径，与流送
    // 语义一致；这 3×3 正是 relightRegion 与 lighting 用例本来就会生成的同一批区块），
    // 条件成立即继续。
    {
      const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
      const resident = () => {
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const c = getChunk(pcx + dx, pcz + dz); // 按需生成（与流送兜底同路径）
          if (!c.data) return false;
        }
        return true;
      };
      await waitFor(resident, 30);
      if (DIAG) diag(`warm chunks=${chunks.size} t=${performance.now().toFixed(0)}`);
    }
    // —— 两个分片共享的测试工具（分片页面都要先声明）——
    const pump = (n: number, step?: number) => { for (let i = 0; i < n; i++) physicsStep(step || 1 / 60); };
    // 测试场景批量搭台/拆除：逐格 setBlock 的增量光照 BFS 占了 fluid-flow 等用例
    // 6 成以上时间（19×19 平台 ≈ 3.5s）。这些格子只用于隔离场景，随后会被断言/拆除，
    // 没有任何用例检查逐格编辑的中间光照；这里直接写区块数据并在最后统一
    // computeTops + relightRegion，最终世界状态与逐格 setBlock 收敛结果一致。
    // 仅用于「纯搭台/拆台」；会影响流体/刷怪/告示牌登记的改动仍走 setBlock。
    const stageBlocks = (cells: ReadonlyArray<readonly [number, number, number, number]>) => {
      const dirty = new Map<number, Chunk>();
      for (const [x, y, z, t] of cells) {
        const c = getChunk(x >> 4, z >> 4);
        const data = c.data;
        if (!data) throw new Error(`stageBlocks: chunk data unavailable ${c.cx},${c.cz}`);
        const i = (x & 15) + (z & 15) * 16 + y * 256;
        if (c.ext && c.ext.has(i)) { setBlock(x, y, z, t); continue; } // 旁表状态件：退回完整语义
        data[i] = t;
        const k = ckey(c.cx, c.cz);
        let em = chunkEdits.get(k);
        if (!em) { em = new Map<number, number>(); chunkEdits.set(k, em); }
        em.set(i, t);
        dirty.set(k, c);
      }
      for (const c of dirty.values()) { computeTops(c); relightRegion(c.cx, c.cz); }
    };
    const stageFill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number) => {
      const cells: Array<[number, number, number, number]> = [];
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells.push([x, y, z, t]);
      stageBlocks(cells);
    };
    // 分片 0：UI / wasm 内核 / 物理 / 早期玩法（到 crops 为止）。分片时另一个页面
    // 从下方「22. 实体存档往返」开始，两段共用上面的 click/warm/工具。缩进保持不变，
    // 让 diff 只体现分片边界。
    if (inSeg(0)) {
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
    { // 护甲装备槽：反复穿脱不新增模型（headPivot 子节点恒定；护甲盒只在模块求值时建一次）
      const beforeChildren = headPivot.children.length;
      const saved = armorSlots.slice();
      for (let i = 0; i < 100; i++) {
        equipArmor(0, { type: IT_HELMET, count: 1, dur: 165 });
        updateHeld();
        unequipArmor(0);
        updateHeld();
      }
      const released = armorSlots[0] === null && headPivot.children.length === beforeChildren;
      setArmorSlots(saved); updateHeld();
      log('equipment-replace-100', released, `helmet=${armorSlots[0] ? 'present' : 'released'} headChildren=${beforeChildren}->${headPivot.children.length}`);
    }
    {
      const bx = Math.floor(player.pos.x) + 7, by = Math.floor(player.pos.y) + 5, bz = Math.floor(player.pos.z);
      const saved: Array<[number, number]> = [];
      for (let x = bx - 4; x <= bx; x++) { saved.push([x, getBlock(x, by, bz)]); setBlock(x, by, bz, x === bx ? STONE : AIR); }
      const beforeScene = scene.children.length;
      const beforeProjectiles = projectileCount();
      const slotSnapshot = slots.slice();
      const prevRnd = Math.random; Math.random = () => 0.9; // D125 回收概率 1/3：钉死 0.9 → 本测试不产生掉落（不污染 fx-pool 基线）
      for (let i = 0; i < 100; i++) {
        spawnArrow(bx - 3.5, by + 0.5, bz + 0.5, 54, 0, 0, 3);
        updateArrows(0.1);
      }
      Math.random = prevRnd;
      for (let k = 0; k < 60 && fxPoolStats().drops > 0; k++) updateDrops(0.1, performance.now()); // D125 箭矢回收掉落物吸回玩家
      for (let i = 0; i < slots.length; i++) slots[i] = slotSnapshot[i] ?? null; // 还原背包（回收箭不入库）
      updateHotbar();
      const blocked = projectileCount() === beforeProjectiles && fxPoolStats().drops === 0 && scene.children.length === beforeScene;
      for (const [x, block] of saved) setBlock(x, by, bz, block);
      log('projectile-thin-wall-100', blocked, `projectiles=${beforeProjectiles}->${projectileCount()} drops=${fxPoolStats().drops} scene=${beforeScene}->${scene.children.length}`);
    }
    // 1. settle on ground —— 确定性：直接泵物理步（渲染帧率不影响判定）
    for (let i = 0; i < 300; i++) physicsStep(1 / 60);
    const grounded = player.onGround;
    log('spawn-grounded', grounded, `y=${player.pos.y.toFixed(2)}`);
    // 2. jump — pump physicsStep directly for determinism (same code path as the game loop)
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
      // 条件等待：玩家重新站回恢复后的地面（确定性：直接泵物理步，不依赖渲染帧率）
      for (let i = 0; i < 240 && !player.onGround; i++) physicsStep(1 / 60);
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
      const k = ckey(cxx, czz); // 第0波：数值区块键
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
      const keyOf = (dx: number, dz: number): number => ckey(cx0 + dx, cz0 + dz);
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
      const sampleCols: Array<[number, number]> = [[17, 27], [21, 29], [23, 31], [25, 33]];
      const homeChunks: Array<[number, number]> = [];
      for (const [px, pz] of sampleCols) {
        if (!homeChunks.some(([cx, cz]) => cx === (px >> 4) && cz === (pz >> 4))) homeChunks.push([px >> 4, pz >> 4]);
      }
      player.pos.set(800.5, 120, 800.5); player.vel.set(0, 0, 0);
      _setLastPC(null); _setPendingIdx(0);
      // 飞远 → 老区块数据释放（等价 mesher.updateChunks 远景内存管理的状态迁移：
      // data=null、light=null、_lit=false、dataFreed=true）。
      // 原实现是「等 150 帧让流送自己去卸载」：无头环境下主循环拿不到动画帧，
      // 卸载分支（按 frameNo 取模）根本不会触发 —— 实测 150 帧后 chunks 一如既往。
      for (const [cx, cz] of homeChunks) {
        const c = chunks.get(ckey(cx, cz));
        if (c && c.data !== null) { c.data = null; c.light = null; c._lit = false; c.dataFreed = true; }
      }
      // 条件等待：数据确实已释放（成立即继续，不再空等固定帧数）
      await waitFor(() => homeChunks.every(([cx, cz]) => { const c = chunks.get(ckey(cx, cz)); return !c || c.data === null; }), 10);
      player.pos.set(19.5, 90, 30.5); player.vel.set(0, 0, 0);
      _setLastPC(null); _setPendingIdx(0);
      // 飞回 + 重建：getChunk 在 data===null 时按噪声重生成并回放玩家编辑（与流送重建同路径）
      await waitFor(() => homeChunks.every(([cx, cz]) => !!getChunk(cx, cz).data), 10);
      // 回到近景 → 光照按流送语义重算（mesher 同款：回到近景时由 relightRegion 重建）
      for (const [cx, cz] of homeChunks) relightRegion(cx, cz);
      if (DIAG) diag(`rt chunks=${chunks.size} raf=${rafN} t=${performance.now().toFixed(0)}`);
      let airN = 0, samples = 0;
      for (const [px, pz] of sampleCols) {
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
    } // end seg 0
    // 分片段 1：熔炉朝向/床/流体/进食/农业（实测 ≈4.8s，与片段 0 的 ≈5.2s 均衡）。
    // 切点按实测用例耗时选：熔炉冶炼（≈1.3s）留在片段 0，片段 1 以最快的重用例 fluid-flow 为主体。
    if (inSeg(1)) {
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
    // 20c. 箱子朝向 + 开盖：面向 +x 放置 → 锁扣朝 -x；容器与开盖动画走同一开关
    {
      const bx = Math.floor(player.pos.x) + 11, bz = Math.floor(player.pos.z) + 5;
      const gy = heightAt(bx, bz);
      const prevYaw = player.yaw, prevPitch = player.pitch, prevSlot = slots[selIdx];
      _setCreative(true);
      player.yaw = -Math.PI / 2; player.pitch = 0; // 视线 +x
      slots[selIdx] = { type: CHEST, count: 1 };
      tryPlace({ x: bx, y: gy, z: bz, b: getBlock(bx, gy, bz), fx: 0, fy: 1, fz: 0 });
      const placed = getBlock(bx, gy + 1, bz);
      const recOk = !!chestContents.get(bx + ',' + (gy + 1) + ',' + bz);
      openChest(bx, gy + 1, bz, placed);
      const openedOk = chestOpen;
      for (let i = 0; i < 20; i++) updateChestLid(1 / 60); // 开盖动画推进
      const lidOpenOk = chestLidState().visible && chestLidState().open > 0.9;
      closeChest();
      const closedOk = !chestOpen;
      for (let i = 0; i < 40; i++) updateChestLid(1 / 60);
      const lidClosedOk = !chestLidState().visible;
      setBlock(bx, gy + 1, bz, AIR);
      chestContents.delete(bx + ',' + (gy + 1) + ',' + bz);
      slots[selIdx] = prevSlot; player.yaw = prevYaw; player.pitch = prevPitch; _setCreative(false);
      log('chest-facing', placed === CHEST_NX && recOk && openedOk && lidOpenOk && closedOk && lidClosedOk,
        `placed=${placed} rec=${recOk} open=${openedOk} lid=${lidOpenOk} close=${closedOk} lidOff=${lidClosedOk}`);
    }
    // 20d. 熔炉燃烧态：点火 → 方块换成点亮 ID（炉口发光、13 级方块光）；燃尽 → 恢复普通朝向
    {
      const bx = Math.floor(player.pos.x) + 11, bz = Math.floor(player.pos.z) + 7;
      const gy = heightAt(bx, bz);
      setBlock(bx, gy + 1, bz, FURNACE);
      const st = getFurnace(bx, gy + 1, bz);
      st.i = { type: IRON_ORE, count: 1 };
      st.f = { type: IT_COAL, count: 1 };
      updateFurnaces(0.1); // 点火
      const litOk = getBlock(bx, gy + 1, bz) === FURNACE_LIT && st.burn > 0;
      const lightOk = (getLightRaw(bx, gy + 1, bz) & 15) >= 13; // 炉口自身 13 级方块光
      updateFurnaces(0.2); // 触发 0.16s 的烟/火苗扫描
      const flameOk = particlePoolStats().flame > 0; // 官方：燃烧中的熔炉有 flame 粒子
      updateFurnaces(10.5); // 熔完一件（10s），仍有燃烧余量
      updateFurnaces(100); // 燃尽（煤 80s）
      const unlitOk = getBlock(bx, gy + 1, bz) === FURNACE && st.burn === 0;
      const outOk = !!st.o && st.o.type === IT_IRON_INGOT && st.o.count === 1;
      setBlock(bx, gy + 1, bz, AIR); deleteFurnaceRecord(bx, gy + 1, bz);
      log('furnace-lit', litOk && lightOk && flameOk && unlitOk && outOk,
        `lit=${litOk} light=${lightOk} flame=${flameOk} unlit=${unlitOk} out=${outOk}`);
    }
    // 20e. 双格床：床脚在点击处、床头沿视线方向；床头被占不放置；破坏任一半连带另一格
    {
      const px = Math.floor(player.pos.x) + 16, pz = Math.floor(player.pos.z) + 2;
      const py = Math.min(H - 4, heightAt(px, pz) + 24);
      for (let i = -2; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, STONE);
        setBlock(px + i, py + 1, pz + j, AIR);
        setBlock(px + i, py + 2, pz + j, AIR);
      }
      const prevYaw = player.yaw, prevPitch = player.pitch, prevSlot = slots[selIdx];
      _setCreative(true);
      player.yaw = -Math.PI / 2; player.pitch = 0; // 视线 +x
      slots[selIdx] = { type: BED, count: 2 };
      tryPlace({ x: px, y: py, z: pz, b: getBlock(px, py, pz), fx: 0, fy: 1, fz: 0 });
      const foot = getBlock(px, py + 1, pz), head = getBlock(px + 1, py + 1, pz);
      const shapeOk = foot === BED_PX && head === BED_HEAD_PX && bedFacingOf(foot) === 1
        && bedFacingOf(head) === 1 && bedIsHead(head) && !bedIsHead(foot);
      // 床头被占：整张床放不下，也不消耗物品
      setBlock(px + 4, py + 1, pz, STONE);
      const before = slots[selIdx]?.count ?? 0;
      tryPlace({ x: px + 3, y: py, z: pz, b: getBlock(px + 3, py, pz), fx: 0, fy: 1, fz: 0 });
      const blockedOk = getBlock(px + 3, py + 1, pz) === AIR && (slots[selIdx]?.count ?? 0) === before;
      // 破坏床脚：床头同时消失
      _setCreative(false);
      breakBlock({ x: px, y: py + 1, z: pz, b: foot });
      const clearedOk = getBlock(px, py + 1, pz) === AIR && getBlock(px + 1, py + 1, pz) === AIR;
      for (let i = -2; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, AIR);
        setBlock(px + i, py + 1, pz + j, AIR);
      }
      slots[selIdx] = prevSlot; player.yaw = prevYaw; player.pitch = prevPitch; _setCreative(false);
      log('bed', shapeOk && blockedOk && clearedOk, `shape=${shapeOk} blocked=${blockedOk} cleared=${clearedOk}`);
    }
    // 21. 简化流体：空中石台引水 → 水平扩散 8 格（官方 flowdistance 8；+9 处不入水）；移除源 → 流动格反向干涸
    {
      const px = Math.floor(player.pos.x) + 14, pz = Math.floor(player.pos.z) + 6;
      const py = Math.min(H - 4, heightAt(px, pz) + 30); // 空中隔离平台，避开地表零散水体
      stageFill(px - 9, py, pz - 9, px + 9, py, pz + 9, STONE);
      stageFill(px - 9, py + 1, pz - 9, px + 9, py + 2, pz + 9, AIR);
      setBlock(px, py + 1, pz, WATER); // 源
      for (let i = 0; i < 150; i++) updateFluid(1 / 60); // 2.5s ≥ 8 层 × 0.25s
      let spreadOk = true;
      for (let d = 1; d <= 8; d++) if (getBlock(px + d, py + 1, pz) !== WATER) spreadOk = false;
      if (getBlock(px + 9, py + 1, pz) !== AIR) spreadOk = false;
      setBlock(px, py + 1, pz, AIR); // 拆源 → 反向 tick 干涸
      for (let i = 0; i < 200; i++) updateFluid(1 / 60);
      let dryOk = true;
      for (let d = 1; d <= 8; d++) if (getBlock(px + d, py + 1, pz) !== AIR) dryOk = false;
      stageFill(px - 9, py, pz - 9, px + 9, py + 1, pz + 9, AIR);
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
      // 金苹果例外：满饥饿值仍可进食，并施加再生 II + 伤害吸收（官方效果，不再直接回满血）
      clearEffects();
      slots[selIdx] = { type: IT_GAPPLE, count: 1 }; player.health = 10; updateHotbar();
      _setMouseR(true);
      for (let i = 0; i < 20; i++) updateInteraction(0.1);
      const gappleOk = slots[selIdx] === null && player.saturation <= player.hunger
        && effectAmp('regeneration') === 1 && absorptionPoints() === 4 && effectRemaining('absorption') > 100;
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
      clearEffects(); // 金苹果施加的伤害吸收不能留给后面的战斗用例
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
    } // end seg 1
    // 分片段 2：存档/降水/战斗/合成/红石/交易/生物等前半段用例。
    if (inSeg(2)) {
    // 分片页面从同一出生点开始，先落稳（其它片段的 walk/fly 用例不在本页执行）。
    // 单页全量（SHARDS=1）不做这一步，保持原有连续状态不变。
    if (needsSettle(2)) for (let i = 0; i < 300; i++) physicsStep(1 / 60);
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
    // 23. 降水遮挡：屋顶挡住雨线（列最高方块判定），移开屋顶后恢复露天
    {
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
      // 屋顶必须高于该列现有最高方块（分片页面从出生点开始，可能正上方有树冠）；
      // 否则 roofTop/openTop 的“屋顶就是列顶”前提不成立。断言本身不变。
      // 注意 columnTopAt 是降水系统的缓存快照（可能滞后），这里直接扫实时方块。
      let topY = 0;
      for (let y = H - 1; y >= 0; y--) if (getBlock(px, y, pz) !== AIR) { topY = y; break; }
      const roofY = Math.min(H - 2, Math.max(Math.floor(player.pos.y + 1.6) + 3, topY + 2));
      const restore: Array<[number, number, number, number]> = [];
      const roofCells: Array<[number, number, number, number]> = [];
      for (let dx = -7; dx <= 7; dx++) {
        for (let dz = -7; dz <= 7; dz++) {
          const bx = px + dx, bz = pz + dz;
          restore.push([bx, roofY, bz, getBlock(bx, roofY, bz)]);
          roofCells.push([bx, roofY, bz, STONE]);
        }
      }
      stageBlocks(roofCells);
      // 分片页面可能出生在树下：清空玩家眼位到屋顶之间的天然遮挡，保证拆屋顶后确实露天；
      // 结束后原样恢复（只影响本用例的前提，断言条件不变）。
      const canopy: Array<[number, number, number, number]> = [];
      for (let y = Math.floor(player.pos.y + EYE); y < roofY; y++) canopy.push([px, y, pz, getBlock(px, y, pz)]);
      stageBlocks(canopy.map(([bx, by, bz]) => [bx, by, bz, AIR] as const));
      const prevWeather = weather, prevRain = wCur.rain, prevSnow = wCur.snow, prevRm = settings.rm;
      settings.rm = false; // 用全量雨线（700 条）保证遮挡计数有统计意义
      _setWeather('rain'); wCur.rain = 1; wCur.snow = 0;
      updatePrecip(0.016, 0);
      const roofTop = columnTopAt(px, pz);
      const sheltered = precipStats.sheltered;
      const hiddenRoof = precipStats.hidden, visibleRoof = precipStats.visible;
      stageBlocks(restore);
      updatePrecip(0.016, 0);
      const openShelter = precipStats.sheltered, hiddenOpen = precipStats.hidden, openTop = columnTopAt(px, pz);
      stageBlocks(canopy); // 恢复被临时清空的天然遮挡
      _setWeather(prevWeather); wCur.rain = prevRain; wCur.snow = prevSnow; settings.rm = prevRm;
      updatePrecip(0.016, 0);
      // 纯判定：方块占 [top, top+1)，其下被挡、其上露天；未加载列按露天
      const ruleOk = precipBlocked(roofY, roofY - 0.5) && !precipBlocked(roofY, roofY + 1) && !precipBlocked(-1, 0);
      log('precip-shelter', ruleOk && roofTop === roofY && openTop < roofY && sheltered && !openShelter && hiddenRoof >= hiddenOpen + 4 && visibleRoof > 0,
        `top=${roofTop}/${roofY}->${openTop} sheltered=${sheltered}->${openShelter} hidden=${hiddenRoof}->${hiddenOpen} visible=${visibleRoof}`);
    }
    // 24. 声音空间化：16 格线性衰减 + 一次性音效并发上限
    {
      setAudioListener(0, 0, 0);
      const near = attenuationGain(0), half = attenuationGain(8), far = attenuationGain(16), beyond = attenuationGain(64);
      const g0 = spatialGain(0, 0, 0), g8 = spatialGain(8, 0, 0), g24 = spatialGain(24, 0, 0);
      resetVoices();
      let granted = 0;
      for (let i = 0; i < MAX_VOICES + 3; i++) if (reserveVoice(0.5)) granted++;
      const capped = granted === MAX_VOICES && activeVoiceCount() === MAX_VOICES;
      resetVoices();
      log('audio-spatial', near === 1 && Math.abs(half - 0.5) < 1e-9 && far === 0 && beyond === 0 && g0 === 1 && Math.abs(g8 - 0.5) < 1e-9 && g24 === 0 && capped,
        `near=${near} half=${half} far=${far} spatial=${g0}/${g8}/${g24} voices=${granted}/${MAX_VOICES}`);
    }
    // 25. 生物视线与战斗门禁：骷髅隔墙不开火、拆墙后开火；僵尸近战按官方数值扣血
    {
      const prevCreative = creative, prevHealth = player.health;
      _setCreative(false);
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
      const py = Math.floor(player.pos.y);
      // 清出一条 1×2 的走廊，保证拆墙后视线确实通畅（地形高低不参与判定）
      {
        const cells: Array<[number, number, number, number]> = [];
        for (let x = px + 1; x <= px + 9; x++) for (let dz = -1; dz <= 1; dz++) {
          cells.push([x, py, pz + dz, STONE], [x, py + 1, pz + dz, AIR], [x, py + 2, pz + dz, AIR]);
        }
        stageBlocks(cells);
      }
      const wallX = px + 4;
      const wallCells: Array<[number, number, number, number]> = [];
      for (let dy = 1; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) wallCells.push([wallX, py + dy, pz + dz, STONE]);
      stageBlocks(wallCells);
      const sk = spawnMobAt(px + 8, pz, 'skeleton');
      sk.pos.set(px + 8.5, py + 1.02, pz + 0.5);
      const losBlocked = !hasLOS(sk.pos.x, sk.pos.y + 1.5, sk.pos.z, player.pos.x, player.pos.y + 0.9, player.pos.z);
      const before = projectileCount();
      for (let k = 0; k < 8; k++) { sk.shootT = 0; updateMobs(0.05); }
      const blockedShots = projectileCount() - before;
      stageBlocks(wallCells.map(([x, y, z]) => [x, y, z, AIR] as const));
      const losOpen = hasLOS(sk.pos.x, sk.pos.y + 1.5, sk.pos.z, player.pos.x, player.pos.y + 0.9, player.pos.z);
      const before2 = projectileCount();
      for (let k = 0; k < 8; k++) { sk.shootT = 0; updateMobs(0.05); }
      const openShots = projectileCount() - before2;
      // 僵尸：贴身在命中距离内且视线通畅时按 ZOMBIE.damage 扣血
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      const zb = spawnMobAt(px + 1, pz, 'zombie');
      zb.pos.set(player.pos.x + 1.2, py + 1.02, player.pos.z);
      zb.atkCd = 0;
      const hp0 = player.health;
      for (let k = 0; k < 4; k++) updateMobs(0.05);
      const hp1 = player.health;
      const stateOk = zb.aiState === 'chase' || zb.aiState === 'attack';
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      player.health = prevHealth;
      _setCreative(prevCreative);
      log('mob-los', losBlocked && losOpen && blockedShots === 0 && openShots > 0 && hp1 < hp0 && stateOk,
        `los=${losBlocked}/${losOpen} shots=${blockedShots}->${openShots} hp=${hp0}->${hp1} state=${zb.aiState}`);
    }
    // 26. 剪羊毛：剪刀剪未剪毛的羊得 1-3 个羊毛，羊变无毛且死亡不再掉羊毛；羊毛定时长回
    {
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z), py = Math.floor(player.pos.y);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        setBlock(px + dx, py, pz + dz, STONE);
        setBlock(px + dx, py + 1, pz + dz, AIR);
        setBlock(px + dx, py + 2, pz + dz, AIR);
      }
      const sh = spawnMobAt(px, pz, 'sheep');
      sh.pos.set(px + 0.5, py + 1.02, pz + 0.5);
      const woolHigh = shearMob(sh, () => 0.999);          // 上界 = 3
      const sheared = sh.sheared === true;
      const again = shearMob(sh, () => 0.5);               // 已剪毛：剪不到
      const dropsSheared = mobDrops('sheep', () => 0.5, false, true);
      const noWool = dropsSheared.every(d => d.type !== WOOL_WHITE);
      const mutton = dropsSheared.some(d => d.type === IT_MUTTON_RAW);
      // 吃草恢复（官方：sheared 羊吃草，草方块变泥土并长回羊毛）
      setBlock(px, py, pz, GRASS);
      sh.pos.set(px + 0.5, py + 1.02, pz + 0.5);
      sh.grazeT = 0.01;
      updateMobs(0.05);
      const regrown = sh.sheared === false && getBlock(px, py, pz) === DIRT;
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      log('shear', woolHigh === 3 && sheared && again === 0 && noWool && mutton && regrown,
        `wool=${woolHigh} sheared=${sheared} again=${again} noWool=${noWool} mutton=${mutton} grazed=${regrown}`);
    }
    // 26b. 护甲：点数累加、官方减伤公式、受伤扣耐久、溺水不被减免
    {
      const prevCreative = creative, prevHealth = player.health;
      _setCreative(false);
      const savedArmor = armorSlots.slice();
      setArmorSlots([
        { type: IT_DIAMOND_HELMET, count: 1, dur: 363 },
        { type: IT_DIAMOND_CHESTPLATE, count: 1, dur: 528 },
        { type: IT_DIAMOND_LEGGINGS, count: 1, dur: 495 },
        { type: IT_DIAMOND_BOOTS, count: 1, dur: 429 },
      ]);
      const pts = armorPoints();                        // 3+8+6+3 = 20
      const r8 = armorReduction(8, 20, 8);              // 官方：min(20, max(4, 18))/25 = 0.72
      player.health = 20;
      resetHurtInvul(); // R79 无敌帧：隔离上一用例残留的受击窗口
      damage(8, 'causeZombie');
      const taken = 20 - player.health;                 // 8 × 0.28 = 2.24 → 2（半颗心粒度）
      const worn = armorSlots[0]?.dur === 361 && armorSlots.every(s => s !== null);
      player.health = 20;
      resetHurtInvul();
      damage(1, 'causeDrown');                          // 溺水不被护甲减免
      const drown = 20 - player.health === 1;
      setArmorSlots(savedArmor); updateHeld();
      player.health = prevHealth;
      _setCreative(prevCreative);
      log('armor', pts === 20 && Math.abs(r8 - 0.72) < 1e-9 && Math.abs(taken - 2) < 1e-9 && worn && drown,
        `points=${pts} r8=${r8.toFixed(2)} taken=${taken} worn=${worn} drown=${drown}`);
    }
    // 26c. 繁殖：两只同类求爱 → 幼崽（体型 0.5 倍、双方 5 分钟冷却）；喂食幼崽缩短成长
    {
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z), py = Math.floor(player.pos.y);
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        setBlock(px + dx, py, pz + dz, STONE);
        setBlock(px + dx, py + 1, pz + dz, AIR);
        setBlock(px + dx, py + 2, pz + dz, AIR);
      }
      const a = spawnMobAt(px - 1, pz, 'cow'); a.pos.set(px - 0.5, py + 1.02, pz + 0.5);
      const b = spawnMobAt(px + 1, pz, 'cow'); b.pos.set(px + 1.5, py + 1.02, pz + 0.5);
      const la = feedMob(a, IT_WHEAT), lb = feedMob(b, IT_WHEAT);
      const before = mobs.length;
      updateMobs(0.6);                                  // breedTick 到点 → 生一只幼崽
      const baby = mobs.find(m => m.baby === true);
      const born = mobs.length === before + 1 && !!baby;
      const scaleOk = !!baby && Math.abs(baby.group.scale.x - 0.5) < 1e-6;
      const cdOk = a.breedCd === 300 && b.breedCd === 300;
      const g0 = baby ? (baby.growT ?? 0) : 0;
      const fed = baby ? feedMob(baby, IT_WHEAT) : 'refuse';
      const faster = baby ? (baby.growT ?? 0) < g0 : false;
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      log('breed', la === 'love' && lb === 'love' && born && scaleOk && cdOk && fed === 'baby' && faster,
        `love=${la}/${lb} born=${born} scale=${baby ? baby.group.scale.x : 0} cd=${a.breedCd} feed=${fed} grow=${g0.toFixed(0)}->${baby ? (baby.growT ?? 0).toFixed(0) : 0}`);
    }
    // 27. 状态效果：中毒按 1.25s 扣血但不致死、再生回血、伤害吸收优先抵扣
    {
      const prevHealth = player.health, prevCreative = creative;
      _setCreative(false);
      clearEffects();
      player.health = 10;
      addEffect('poison', 5, 0);
      for (let i = 0; i < 40; i++) updateEffects(0.1);      // 4s → 0.1/1.35/2.6/3.85 共 4 次结算
      const poisonHp = player.health;
      clearEffects();
      player.health = 1;
      addEffect('poison', 5, 0);
      for (let i = 0; i < 40; i++) updateEffects(0.1);
      const notLethal = player.health === 1;
      clearEffects();
      player.health = 10;
      addEffect('regeneration', 5, 1);                      // 再生 II：1.25s 一次
      for (let i = 0; i < 45; i++) updateEffects(0.1);
      const regenHp = player.health;
      clearEffects();
      player.health = 10;
      addEffect('absorption', 30, 0);                       // 4 点吸收
      const absBefore = absorptionPoints();
      resetHurtInvul();
      damage(3, 'causeFall');
      const hpAfterAbs = player.health, absLeft = absorptionPoints();
      resetHurtInvul();
      damage(3, 'causeFall');                               // 1 点吸收 + 2 点血
      const hpAfterBoth = player.health;
      clearEffects();
      player.health = prevHealth;
      _setCreative(prevCreative);
      log('effects',
        poisonHp === 6 && notLethal && regenHp >= 13 && regenHp <= 15
          && absBefore === 4 && hpAfterAbs === 10 && absLeft === 1 && hpAfterBoth === 8,
        `poison=${poisonHp} lethal=${!notLethal} regen=${regenHp} absorb=${absBefore}->${absLeft} hp=${hpAfterAbs}->${hpAfterBoth}`);
    }
    // 28. 运行时对象池：粒子/掉落物/箭矢/生物模型都不再每次新建 3D 对象（长测堆增长的回归门禁）
    {
      for (let i = mobs.length - 1; i >= 0; i--) { scene.remove(mobs[i].group); mobs.splice(i, 1); }
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z), py = Math.floor(player.pos.y);
      const p0 = fxPoolStats();
      const baseDrops = p0.drops, basePool = p0.dropPool;
      for (let i = 0; i < 10; i++) spawnParticles(px, py, pz, 0);
      const pBurst = fxPoolStats();
      for (let i = 0; i < 10; i++) updateParticles(0.2);
      const pSettled = fxPoolStats();
      // 掉落物：生成在玩家脚下 → 越过 hold 立即被吸附拾取 → Mesh 回到池
      for (let i = 0; i < 6; i++) spawnDrop(player.pos.x, player.pos.y + 0.9, player.pos.z, STONE, 0, 0, 0);
      const dLive = fxPoolStats();
      for (let i = 0; i < 12; i++) updateDrops(0.1, i * 0.1);
      const dSettled = fxPoolStats(); // 场上其余掉落物来自更早的用例，只比较增量
      // 箭矢：出膛即过期 → 回到池
      spawnArrow(player.pos.x + 3, player.pos.y + 2, player.pos.z, 0, 0, 0, 0);
      updateArrows(13);
      const aSettled = fxPoolStats();
      // 生物模型：生成 → 卸载后回到类型池（不销毁 Mesh）
      spawnMobAt(px, pz, 'cow');
      const mLive = mobModelStats();
      restoreMobs([]);
      const mPooled = mobModelStats();
      log('fx-pool',
        p0.particles.allocated === 4 && pBurst.particles.burst > 0 && pSettled.particles.burst === 0
          && pSettled.particles.allocated === 4
          && dLive.drops === baseDrops + 6 && dSettled.drops <= baseDrops + 6 && dSettled.dropPool >= basePool + 6 // 掉落物合并（每秒一次）允许数量减少
          && aSettled.arrows === 0 && aSettled.arrowPool >= 1
          && mLive.live === 1 && mPooled.pooled >= 1 && mPooled.live === 0,
        `particles=${pBurst.particles.burst}->${pSettled.particles.burst} alloc=${pSettled.particles.allocated} drops=${dLive.drops}->${dSettled.drops} dpool=${dSettled.dropPool} arrows=${aSettled.arrows} apool=${aSettled.arrowPool} mob=${mLive.live}->${mPooled.live} mpool=${mPooled.pooled}`);
    }
    // 29. 大箱子：相邻同朝向两箱合成 54 格（上三行左半 / 下三行右半）；破坏一半只掉该半内容
    {
      const bx = Math.floor(player.pos.x) + 13, bz = Math.floor(player.pos.z) + 9;
      const gy = heightAt(bx, bz);
      const y = gy + 1;
      const kA = bx + ',' + y + ',' + bz, kB = (bx + 1) + ',' + y + ',' + bz;
      const mk = (type: number, count: number) => { const arr: Array<{ type: number, count: number } | null> = new Array(27).fill(null); arr[0] = { type, count }; return arr; };
      setBlock(bx, y, bz, CHEST);          // 正面 +z → 左手方向 = +x，两箱沿 x 相邻
      setBlock(bx + 1, y, bz, CHEST);
      chestContents.set(kA, mk(STONE, 3));
      chestContents.set(kB, mk(DIRT, 5));
      openChest(bx, y, bz, CHEST);
      const largeView = chestViewState();
      for (let i = 0; i < 20; i++) updateChestLid(1 / 60);
      const wideLid = chestLidState().wide === true;
      closeChest();
      // 破坏左半：只掉该半内容，右半继续存在（可单独打开成 27 格小箱子）
      dropChestContents(bx, y, bz);
      const leftGone = !chestContents.has(kA);
      const rightKept = chestContents.get(kB)?.[0]?.count === 5;
      setBlock(bx, y, bz, AIR);
      openChest(bx + 1, y, bz, CHEST);
      const singleAfterBreak = chestViewState();
      closeChest();
      // 朝向不同不合并
      setBlock(bx, y, bz, CHEST_NX);
      setBlock(bx + 1, y, bz, CHEST);
      openChest(bx, y, bz, CHEST_NX);
      const mixedFacing = chestViewState();
      closeChest();
      setBlock(bx, y, bz, AIR); setBlock(bx + 1, y, bz, AIR);
      chestContents.delete(kA); chestContents.delete(kB);
      log('large-chest',
        largeView.size === 54 && largeView.halves === 2 && wideLid
          && leftGone && rightKept && singleAfterBreak.size === 27 && mixedFacing.size === 27,
        `size=${largeView.size} halves=${largeView.halves} wide=${wideLid} leftGone=${leftGone} right=${rightKept} after=${singleAfterBreak.size} mixed=${mixedFacing.size}`);
    }
    // 29b. 箱子开盖门禁（官方 Chest）：上方是完整不透明方块时打不开；玻璃不算阻挡
    {
      const bx = Math.floor(player.pos.x) + 15, bz = Math.floor(player.pos.z) + 9;
      const y = heightAt(bx, bz) + 1;
      setBlock(bx, y, bz, CHEST);
      setBlock(bx, y + 1, bz, STONE);
      const blocked = chestBlockedAbove(bx, y, bz);
      openChest(bx, y, bz, CHEST);
      const stayedClosed = chestViewState().open === false;
      setBlock(bx, y + 1, bz, GLASS); // 玻璃透明 → 不阻挡开盖
      const glassOk = !chestBlockedAbove(bx, y, bz);
      openChest(bx, y, bz, CHEST);
      const opened = chestViewState().open === true;
      closeChest();
      setBlock(bx, y + 1, bz, AIR); setBlock(bx, y, bz, AIR);
      log('chest-blocked', blocked && stayedClosed && glassOk && opened,
        `blocked=${blocked} closed=${stayedClosed} glassOk=${glassOk} opened=${opened}`);
    }
    // 30. 地形网格池：区块卸载后重建复用同一个 Mesh（RenderObject 缓存不再随探索累积）
    {
      const cc = getChunk(Math.floor(player.pos.x / 16), Math.floor(player.pos.z / 16));
      const s0 = terrainMeshPoolStats();
      buildChunkMesh(cc);
      const built = !!cc.mesh;
      disposeMeshGeo(cc.mesh); cc.mesh = null;
      const s1 = terrainMeshPoolStats();
      buildChunkMesh(cc);
      const s2 = terrainMeshPoolStats();
      const reused = !!cc.mesh && s2.creates === s1.creates;
      log('mesh-pool', built && s1.pooled > s0.pooled && reused,
        `built=${built} pooled=${s0.pooled}->${s1.pooled} creates=${s1.creates}->${s2.creates} reuses=${s2.reuses}`);
    }
    // 31. 经验：挖矿 0–2 / 3–7、击杀 5、幼崽 0、等级反解与 HUD 经验条、创造不给经验
    {
      const prevCreative = creative;
      _setCreative(false);
      setXpTotal(0);
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z), py = Math.floor(player.pos.y);
      const bx = px + 2, by = py + 1, bz = pz + 2;
      const oldB = getBlock(bx, by, bz);
      // 经验与掉落同门禁：手里得有够等级的镐
      const prevSlot0 = slots[0];
      slots[0] = { type: IT_PICK_D, count: 1, dur: 1561 };
      updateHotbar(); updateHeld();
      setBlock(bx, by, bz, COAL_ORE);
      breakBlock({ x: bx, y: by, z: bz, b: COAL_ORE });
      const mined = xpTotal;
      setBlock(bx, by, bz, DIAMOND_ORE);
      breakBlock({ x: bx, y: by, z: bz, b: DIAMOND_ORE });
      const diamond = xpTotal - mined;
      setBlock(bx, by, bz, oldB);
      // 击杀僵尸 = 5 点（死亡动画播完才结算；Day5 起以经验球飞向玩家后入账）
      setBlock(px + 3, py, pz, STONE);
      clearOrbsForTest(); // 隔离上一用例残留经验球
      const xpBeforeMob = xpTotal;
      const zb = spawnMobAt(px + 3, pz, 'zombie');
      zb.pos.set(px + 3.5, py + 1.02, pz + 0.5);
      killMob(zb);
      for (let i = 0; i < 600 && xpTotal - xpBeforeMob < 5; i++) updateMobs(0.05); // 30s 内必被磁性收集
      const mobGain = xpTotal - xpBeforeMob;
      clearOrbsForTest(); // 幼崽测量前清掉僵尸残余球，避免串扰
      // 幼崽不给经验
      setBlock(px - 3, py, pz, STONE);
      const xpBeforeBaby = xpTotal;
      const calf = spawnMobAt(px - 3, pz, 'cow');
      calf.pos.set(px - 2.5, py + 1.02, pz + 0.5);
      calf.baby = true;
      killMob(calf);
      for (let i = 0; i < 60; i++) updateMobs(0.05);
      const babyGain = xpTotal - xpBeforeBaby;
      // 等级：352 点 = 16 级；HUD 经验条可见；创造模式不获得经验
      setXpTotal(352);
      const lvl = levelFromXp(xpTotal);
      updateXpUI();
      const xpEl = document.getElementById('xpBar') as HTMLCanvasElement | null;
      const hudShown = !!xpEl && xpEl.style.display === 'block';
      // 布局：经验条在快捷栏正上方、血量行下方，且宽度与状态行一致
      let layoutOk = false;
      if (xpEl) {
        const xr = xpEl.getBoundingClientRect();
        const hr = (document.getElementById('hotbar') as HTMLElement).getBoundingClientRect();
        const sr = (document.getElementById('status') as HTMLElement).getBoundingClientRect();
        layoutOk = xr.top >= sr.bottom - 1 && xr.bottom <= hr.top + 1 && xr.width > 200;
      }
      _setCreative(true);
      const creativeGain = addXp(10);
      _setCreative(prevCreative);
      setXpTotal(0);
      updateXpUI();
      slots[0] = prevSlot0;
      updateHotbar(); updateHeld();
      log('xp',
        mined >= 0 && mined <= 2 && diamond >= 3 && diamond <= 7 && mobGain === 5 && babyGain === 0
          && lvl === 16 && hudShown && layoutOk && creativeGain === 0,
        `coal=${mined} diamond=${diamond} mob=${mobGain} baby=${babyGain} lvl=${lvl} hud=${hudShown} layout=${layoutOk} creative=${creativeGain}`);
    }
    // 32. 创造库分类 / 搜索：标签切换与搜索都只筛不丢（全部 ≥ 任一分类）
    {
      const prevCreative = creative;
      _setCreative(true);
      openInventory();
      const tabs = Array.from(document.querySelectorAll('#invTabs .invTab')) as HTMLElement[];
      const allCount = document.querySelectorAll('#invGrid .invSlot').length;
      const toolTab = tabs.find(t => t.textContent === T('catTools'));
      toolTab?.click();
      const toolCount = document.querySelectorAll('#invGrid .invSlot').length;
      const toolCat = creativeFilterState().cat;
      // 回到「全部」再搜索：剑类在「战斗」分类里，搜索应当跨分类命中
      tabs.find(t => t.textContent === T('catAll'))?.click();
      const search = document.getElementById('invSearch') as HTMLInputElement;
      search.value = '剑';
      search.dispatchEvent(new Event('input'));
      const swordCount = document.querySelectorAll('#invGrid .invSlot').length;
      const swordNames = Array.from(document.querySelectorAll('#invGrid .invSlot')).map(e => (e as HTMLElement).title);
      search.value = '';
      search.dispatchEvent(new Event('input'));
      const backAll = document.querySelectorAll('#invGrid .invSlot').length;
      closeInventory(false);
      _setCreative(prevCreative);
      log('creative-filter',
        tabs.length === 9 && allCount > 100 && toolCat === 'tools' && toolCount > 10 && toolCount < allCount
          && swordCount >= 5 && swordNames.every(n => n.includes('剑')) && backAll === allCount,
        `tabs=${tabs.length} all=${allCount} tools=${toolCount} sword=${swordCount} back=${backAll}`);
    }
    // 33. 耐久条：满耐久不画、受损按绿→红显示
    {
      const prev = slots[1];
      const cv = (document.querySelectorAll('#hotbar .slot canvas')[1] as HTMLCanvasElement);
      const g = cv.getContext('2d')!;
      slots[1] = { type: IT_PICK_W, count: 1, dur: 59 };
      updateHotbar();
      const fullA = g.getImageData(5, 43, 1, 1).data[3];
      slots[1] = { type: IT_PICK_W, count: 1, dur: 53 }; // 90%
      updateHotbar();
      const hi = g.getImageData(5, 43, 1, 1).data;
      slots[1] = { type: IT_PICK_W, count: 1, dur: 6 };  // 10%
      updateHotbar();
      const lo = g.getImageData(5, 43, 1, 1).data;
      slots[1] = prev;
      updateHotbar();
      log('durability-bar',
        fullA === 0 && hi[3] > 0 && lo[3] > 0 && hi[1] > hi[0] && lo[0] > lo[1],
        `full=${fullA} hi=${hi[0]},${hi[1]},${hi[2]} lo=${lo[0]},${lo[1]},${lo[2]}`);
    }
    // 34. 合成界面：可合成上限与缺料明细
    {
      const prev = slots.slice();
      for (let i = 0; i < 9; i++) slots[i] = null;
      slots[0] = { type: PLANKS, count: 4 };
      openCrafting();
      const rows = Array.from(document.querySelectorAll('#craftList .craftRow')) as HTMLElement[];
      const statusOf = (name: string) => {
        const row = rows.find(r => (r.querySelector('.cName')?.textContent ?? '').includes(name));
        return row?.querySelectorAll('.cCost')[1]?.textContent ?? '';
      };
      const stickStatus = statusOf('木棍');   // 木板×2 → 4 个木板可合成 2 次
      const swordStatus = statusOf('钻石剑'); // 背包没有钻石 → 缺料明细
      closeCrafting(false);
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      updateHotbar(); updateHeld();
      log('craft-status',
        stickStatus.includes('2') && swordStatus.includes('钻石'),
        `stick="${stickStatus}" sword="${swordStatus}"`);
    }
    // 35. 中键选取方块（pick block）：创造替换手持格、朝向变体归一、生存仅切换已有格。
    // 无头环境主循环可能不跑（渲染器未就绪）且 Pointer Lock 被拒 → locked=false，
    // 因此不走事件派发，直接以 raycast 命中调用 tryPickBlock（与其它测试同一风格）。
    {
      const prev = slots.slice(), prevSel = selIdx, prevCreative = creative;
      const prevYaw = player.yaw, prevPitch = player.pitch;
      const slotAt = (i: number) => slots[i]; // 经函数读取，绕开 TS 对索引赋值后的元素收窄
      const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
      const ty = Math.floor(player.pos.y + EYE);
      const tx = px, tz = pz - 2; // yaw=0/pitch=0 → camDir=(0,0,-1)，目标在眼前 2 格
      player.yaw = 0; player.pitch = 0;
      const eyeHit = () => raycast(player.pos.x, player.pos.y + EYE, player.pos.z, 0, 0, -1, REACH);
      selectSlot(8); slots[8] = null; updateHotbar();
      setBlock(tx, ty, tz, STONE);
      _setCreative(true); // autotest 默认生存模式：创造分支须显式开启
      tryPickBlock(eyeHit());
      const picked = slotAt(8)?.type === STONE;
      setBlock(tx, ty, tz, FURNACE_NX); // 朝向变体 → 应归一为 FURNACE
      tryPickBlock(eyeHit());
      const norm = slotAt(8)?.type === FURNACE;
      _setCreative(false); // 生存：快捷栏已有该物品 → 选中那一格；没有 → 不变
      for (let i = 0; i < 9; i++) slots[i] = null;
      slots[3] = { type: STONE, count: 64 };
      updateHotbar(); selectSlot(0);
      setBlock(tx, ty, tz, STONE);
      tryPickBlock(eyeHit());
      const surv = selIdx === 3;
      slots[0] = null; updateHotbar(); selectSlot(0); // 无该物品：保持原格（官方生存行为）
      const survMiss = selIdx === 0;
      setBlock(tx, ty, tz, AIR);
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); _setCreative(prevCreative);
      player.yaw = prevYaw; player.pitch = prevPitch;
      updateHotbar(); updateHeld();
      log('pick-block', picked && norm && surv && survMiss,
        `picked=${picked} norm=${norm} surv=${surv} miss=${survMiss}`);
    }
    // 36. 附魔台：书架提供附魔之力、3 个选项消耗 1/2/3 级、附魔写进物品、关闭时交还物品。
    {
      const prev = slots.slice(), prevSel = selIdx;
      const bx = Math.floor(player.pos.x) + 6, bz = Math.floor(player.pos.z) + 6;
      const by = Math.floor(player.pos.y) + 2;
      setBlock(bx, by, bz, ENCHANTING_TABLE);
      // R92 官方布局（/w/Enchanting_Table）：仅 5×5 外环 16 位 × 上下两层 = 32 书架（上限 15），
      // 内圈 dx/dz=±1 必须是空气，否则书架与附魔台之间无 one-block air gap 不计入。
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0) continue;
        const outer = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        setBlock(bx + dx, by, bz + dz, outer ? BOOKSHELF : AIR);
        setBlock(bx + dx, by + 1, bz + dz, outer ? BOOKSHELF : AIR);
      }
      setXpTotal(0); addXp(xpForLevelCheck(45)); // 45 级：15 书架时第三槽固定 30 级
      slots[8] = { type: IT_LAPIS, count: 8 }; // 官方：附魔还消耗 1/2/3 个青金石（2026-10-26 起）
      _setEnchantRandomForTest(() => 0.5); // 固定掷骰：选项费用稳定为 6/14/30，"递增"断言可复现
      openEnchanting(bx, by, bz);
      const st0 = enchantState();
      enchantPut(IT_PICK_D, 1, 1561);
      const st1 = enchantState();
      const before = st1.level;
      enchantChoose(2); // 第 3 个选项：15 书架时固定消耗 30 级
      const st2 = enchantState();
      const ench = st2.item?.ench ?? [];
      const gained = ench.length >= 2;
      const spent = st1.level - st2.level;
      closeEnchanting();
      _setEnchantRandomForTest(Math.random); // 还原掷骰，后续用例保持默认随机
      const back = slots.some(s => s?.type === IT_PICK_D && (s.ench?.length ?? 0) >= 2);
      // 清理
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0) continue;
        setBlock(bx + dx, by, bz + dz, AIR);
        setBlock(bx + dx, by + 1, bz + dz, AIR);
      }
      setBlock(bx, by, bz, AIR);
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      setXpTotal(0);
      log('enchant',
        st0.power === 15 && st1.offers.length === 3 && st1.offers.every((o, i) => o.lapis === i + 1)
          && st1.offers[2].cost === 30 && st1.offers[0].cost <= st1.offers[1].cost && st1.offers[1].cost <= st1.offers[2].cost
          && st1.offers.some(o => o.enchants.length > 0) && gained && spent === st1.offers[2].cost && back,
        `power=${st0.power} costs=${st1.offers.map(o => o.cost).join('/')} ench=[${ench.join(',')}] lv=${before}->${st2.level} back=${back}`);
    }
    // 37. 铁砧：两件受损铁镐合并耐久（+12% 奖励、封顶 250）、消耗 2 级（材料修复费）、结果带回快捷栏。
    {
      const prev = slots.slice(), prevSel = selIdx, prevCreative = creative;
      for (let i = 0; i < 9; i++) slots[i] = null;
      _setCreative(false); // XP/等级按生存语义结算
      setXpTotal(0); addXp(xpForLevelCheck(45));
      anvilUiOpen(Math.floor(player.pos.x) + 2, Math.floor(player.pos.y), Math.floor(player.pos.z));
      anvilUiPut(0, IT_PICK_I, 1, 100);
      anvilUiPut(1, IT_PICK_I, 1, 100);
      const st0 = anvilState();
      anvilUiTakeResult();
      const st1 = anvilState();
      anvilUiClose();
      const merged = slots.find(s => s?.type === IT_PICK_I);
      // 官方 Anvil mechanics：合并耐久 = 100+100+⌊250×0.12⌋=230；修理费 2 级
      const okAnvil = st0.cost === 2 && !st0.tooExpensive && st0.result?.dur === 230
        && st1.level === 45 - 2 && !!merged && merged.dur === 230 && st1.slots.every(s => !s);
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      setXpTotal(0); _setCreative(prevCreative);
      log('anvil', okAnvil, `cost=${st0.cost} dur=${st0.result?.dur} lv=45->${st1.level} back=${merged?.dur}`);
    }
    // 38. 砂轮：祛魔返还经验（锋利 III 花费区间下限 23 → 返还 ⌈23×50%..100%⌉ = 12..23）、结果无附魔。
    {
      const prev = slots.slice(), prevSel = selIdx, prevCreative = creative;
      for (let i = 0; i < 9; i++) slots[i] = null;
      _setCreative(false);
      setXpTotal(0);
      grindstoneUiOpen(Math.floor(player.pos.x) + 2, Math.floor(player.pos.y), Math.floor(player.pos.z));
      grindstoneUiPut(0, IT_PICK_D, 1, 1561, [0, 3]); // ENCH_SHARPNESS=0，等级 III
      const st0 = grindstoneState();
      grindstoneUiTakeResult();
      const credited = xpTotal; // 立即捕获：state 读数与 takeResult 各自掷骰，二者只比区间不比相等
      const st1 = grindstoneState();
      grindstoneUiClose();
      const cleaned = slots.find(s => s?.type === IT_PICK_D);
      const okGrind = st0.xp >= 12 && st0.xp <= 23 && !!st0.result && !(st0.result.ench?.length)
        && credited >= 12 && credited <= 23 && !!cleaned && !(cleaned.ench?.length) && cleaned.dur === 1561;
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      setXpTotal(0); _setCreative(prevCreative);
      log('grindstone', okGrind, `xp=${st0.xp} credited=${credited} ench=${JSON.stringify(st0.result?.ench ?? null)}`);
    }
    // 39. 青金石：附魔选项显示「等级 + 青金石×N」且两者同时扣除；无青金石时拒绝附魔。
    {
      const prev = slots.slice(), prevSel = selIdx;
      for (let i = 0; i < 9; i++) slots[i] = null;
      slots[8] = { type: IT_LAPIS, count: 5 };
      setXpTotal(0); addXp(xpForLevelCheck(10));
      const bx = Math.floor(player.pos.x) + 4, by = Math.floor(player.pos.y) + 2, bz = Math.floor(player.pos.z) + 4;
      setBlock(bx, by, bz, LAPIS_ORE); // 世界里确实能生成该方块（此处顺带验证 ID 可用）
      setBlock(bx, by + 1, bz, AIR);
      openEnchanting(bx, by + 1, bz);
      enchantPut(IT_PICK_W, 1, 59);
      const st0 = enchantState();
      enchantChoose(0); // 顶槽：消耗 1 青金石 + cost 级
      const st1 = enchantState();
      const spentLevels = st0.level - st1.level;
      const lapisSpent = (st0.lapis ?? 0) - (st1.lapis ?? 0);
      // 清空青金石再试：等级与物品都不应变化
      slots[8] = null;
      enchantPut(IT_PICK_D, 1, 1561);
      const lvBefore = enchantState().level;
      enchantChoose(0);
      const st2 = enchantState();
      closeEnchanting();
      setBlock(bx, by, bz, AIR);
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      setXpTotal(0);
      const okLapis = st0.offers[0].lapis === 1 && lapisSpent === 1 && spentLevels === st0.offers[0].cost
        && st2.level === lvBefore && st2.lapis === 0;
      log('lapis', okLapis, `cost=${st0.offers[0].cost} lapisSpent=${lapisSpent} lvSpent=${spentLevels} rejectLv=${st2.level}/${lvBefore}`);
    }
    // 40. 工作台 3×3（Day4）：原木 → 4 木板（shaped 平移无关）、配方书全量列出、Shift 连续合成受 64 上限。
    {
      const prev = slots.slice(), prevSel = selIdx;
      for (let i = 0; i < 9; i++) slots[i] = null;
      slots[0] = { type: LOG, count: 5 };
      const bx = Math.floor(player.pos.x) + 2, by = Math.floor(player.pos.y), bz = Math.floor(player.pos.z) + 2;
      craftTableOpen(bx, by, bz);
      const book0 = recipeBookState();
      craftTableUiPut(4, LOG, 1); // 居中放置：shaped 平移匹配
      const st0 = craftTableState();
      craftTableUiTakeResult(); // 取出 4 木板
      const st1 = craftTableState();
      // Shift 连续合成：剩余 4 根原木 → 4 次合成 16 木板（材料约束）
      for (let k = 0; k < 4; k++) { craftTableUiPut(4, LOG, 1); craftTableUiTakeResult(true); }
      const planks = slots.filter(s => s?.type === PLANKS).reduce((a, s) => a + (s?.count ?? 0), 0);
      craftTableUiClear();
      craftTableClose();
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      const okCraft3 = book0.count === 488 && !!st0.result && st0.result.type === PLANKS && st0.result.count === 4
        && !st1.result && planks === 20;
      log('craft3', okCraft3, `book=${book0.count} out=${st0.result?.type}x${st0.result?.count} planks=${planks}`);
    }
    // 40b. R41 容器返还：蜂蜜块反向拆解（官方 1 块 + 4 瓶 → 4 蜂蜜瓶，玻璃瓶消耗即返还）。
    {
      const prev = slots.slice(), prevSel = selIdx;
      for (let i = 0; i < 9; i++) slots[i] = null;
      const bx = Math.floor(player.pos.x) + 2, by = Math.floor(player.pos.y), bz = Math.floor(player.pos.z) + 2;
      craftTableOpen(bx, by, bz);
      const book0 = recipeBookState();
      craftTableUiPut(4, HONEY_BLOCK, 1); // 中心蜂蜜块 + 四角玻璃瓶（shapeless 任意布局均可）
      craftTableUiPut(1, IT_GLASS_BOTTLE, 1);
      craftTableUiPut(3, IT_GLASS_BOTTLE, 1);
      craftTableUiPut(5, IT_GLASS_BOTTLE, 1);
      craftTableUiPut(7, IT_GLASS_BOTTLE, 1);
      const st0 = craftTableState();
      craftTableUiTakeResult();
      const st1 = craftTableState();
      const honey = slots.filter(s => s?.type === IT_HONEY_BOTTLE).reduce((a, s) => a + (s?.count ?? 0), 0);
      const bottles = slots.filter(s => s?.type === IT_GLASS_BOTTLE).reduce((a, s) => a + (s?.count ?? 0), 0);
      craftTableUiClear();
      craftTableClose();
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      // 网格 4 瓶被消耗 → 返还 4 瓶进背包；产物 4 蜂蜜瓶（maxStack=1 → 4 个独立槽）
      const okContainers = book0.count === 488 && !!st0.result && st0.result.type === IT_HONEY_BOTTLE && st0.result.count === 4
        && !st1.result && honey === 4 && bottles === 4;
      log('craftcontainers', okContainers, `book=${book0.count} out=${st0.result?.type}x${st0.result?.count} honey=${honey} bottles=${bottles}`);
    }
    // 41. 附魔书（Day3）：书在附魔台附魔 → 变附魔书；铁砧应用附魔书把附魔转移给工具。
    {
      const prev = slots.slice(), prevSel = selIdx;
      for (let i = 0; i < 9; i++) slots[i] = null;
      setXpTotal(0); addXp(xpForLevelCheck(20));
      slots[8] = { type: IT_LAPIS, count: 8 };
      const bx = Math.floor(player.pos.x) + 4, by = Math.floor(player.pos.y) + 2, bz = Math.floor(player.pos.z) + 4;
      openEnchanting(bx, by + 1, bz);
      enchantPut(IT_BOOK, 1);
      enchantChoose(0);
      const st0 = enchantState();
      closeEnchanting();
      const book = slots.find(s => s?.type === IT_ENCH_BOOK);
      const bookEnch = book?.ench ?? [];
      // 铁砧应用：按书上的附魔选一件「该附魔能作用于」的装备。
      // 这里不能用硬编码的 id→物品表：书可承载全表附魔（applicableEnchants 对 kind 'book'
      // 返回整张 ENCHANTS 表），而铁砧按官方「不可用附魔丢失」只接受与目标 kind 相容的条目
      // （anvilMergeEnchants → applicableEnchants(target.type)）。旧表的兜底分支一律给木镐，
      // 于是抽到三叉戟/护甲/剑/靴子专属附魔时铁砧合法拒绝对 → 用例随机失败（实测约 1/3）。
      // 改为按注册表 EnchantDef.kinds 选同 kind 物品：与铁砧判定同源，永不错配；
      // 新增附魔 kind 时若漏了 KIND_ITEM 条目，下面的全表扫描会立刻报出来。
      const KIND_ITEM: Record<string, number> = {
        sword: IT_SWORD_W, axe: IT_AXE_I, pick: IT_PICK_W, shovel: IT_SHOVEL_I, hoe: IT_HOE_W,
        shears: IT_SHEARS, bow: IT_BOW, rod: IT_ROD, crossbow: IT_CROSSBOW, shield: IT_SHIELD, spear: IT_SPEAR_W, // 第5波矛可附 kind → 探针物品
        mace: IT_MACE, // 第16波重锤 kind → 探针物品
        trident: IT_TRIDENT, helmet: IT_HELMET, chestplate: IT_CHESTPLATE,
        leggings: IT_IRON_LEGGINGS, boots: IT_IRON_BOOTS,
      };
      const applicable = (id0: number): { type: number; dur: number } | null => {
        const def = enchantDef(id0);
        if (!def) return null;
        for (const kind of def.kinds) {
          const type = KIND_ITEM[kind];
          if (type === undefined) continue;
          const dur = durabilityFor(type);
          if (dur <= 0) continue;
          return { type, dur };
        }
        return null;
      };
      let applied = false, dbg = '';
      if (book && bookEnch.length >= 1) {
        const tool = applicable(bookEnch[0]);
        if (!tool) dbg = 'no-compatible-item';
        else {
          anvilUiOpen(Math.floor(player.pos.x) + 2, Math.floor(player.pos.y), Math.floor(player.pos.z));
          anvilUiPut(0, tool.type, 1, tool.dur);
          anvilUiPut(1, IT_ENCH_BOOK, 1, undefined, bookEnch.slice());
          const stA = anvilState();
          dbg = 'result=' + JSON.stringify(stA.result) + ' cost=' + stA.cost + ' too=' + stA.tooExpensive;
          if (stA.result) { anvilUiTakeResult(); applied = !!slots.find(s => s && s.type === tool.type && (s.ench?.length ?? 0) >= 1); }
          anvilUiClose();
        }
      }
      // 41b. 全表确定性扫描：注册表里每一条附魔都必须能落到一件同 kind 的装备上，
      //      且铁砧必须接受「该装备 + 该附魔书」这一组合（官方：可用附魔转移，不可用者丢弃）。
      //      守护「附魔表新增 kind 却没补目标装备」这类回归——旧实现正是在这里随机翻车。
      let sweepBad = '', sweepN = 0;
      for (const def of ENCHANTS) {
        sweepN++;
        const tool = applicable(def.id);
        if (!tool) { sweepBad = `${def.key}:no-target`; break; }
        for (let i = 0; i < 9; i++) slots[i] = null;
        anvilUiClose();
        anvilUiOpen(Math.floor(player.pos.x) + 2, Math.floor(player.pos.y), Math.floor(player.pos.z));
        anvilUiPut(0, tool.type, 1, tool.dur);
        anvilUiPut(1, IT_ENCH_BOOK, 1, undefined, [def.id, 1]);
        const stS = anvilState();
        const got = stS.result?.ench ?? [];
        if (!stS.result || !got.includes(def.id)) { sweepBad = `${def.key}:rejected(cost=${stS.cost})`; anvilUiClose(); break; }
        anvilUiClose();
      }
      // 41c. 全表可获得性：注册表里的每条附魔都必须能被附魔台抽到（非宝藏级）——
      //      COST_RANGES 漏登记会让 enchantLevelForCost 恒返回 0 → rollOffers 永不列它为候选，
      //      该附魔「注册了却拿不到」（忠诚曾如此，官方 /w/Enchanting/Levels 有行）。
      let unrollable = '';
      for (const def of ENCHANTS) {
        if (TREASURE_ENCHANTS.has(def.id)) continue; // 宝藏级官方不从附魔台出（经验修补/诅咒）
        let reachable = false;
        for (let c = 1; c <= 100 && !reachable; c++) reachable = enchantLevelForCost(def.id, c) > 0;
        if (!reachable) { unrollable = def.key; break; }
      }
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      setXpTotal(0);
      const okBook = st0.item?.type === IT_ENCH_BOOK && (st0.item?.ench?.length ?? 0) >= 1 && !!book && applied && !sweepBad && !unrollable;
      log('enchbook', okBook, `bookEnch=[${bookEnch.join(',')}] applied=${applied} ${dbg} sweep=${sweepBad ? sweepN - 1 : sweepN}/${sweepN}${sweepBad ? ' bad=' + sweepBad : ''}${unrollable ? ' unrollable=' + unrollable : ''}`);
    }
    // 42. 经验球（Day5）：官方拆分 100 → [73,17,7,3]、磁性收集入账、池有界。
    {
      clearOrbsForTest();
      setXpTotal(0);
      const p0 = player.pos;
      spawnOrbs(p0.x, p0.y + 0.5, p0.z, 100);
      const st0 = orbStats();
      let guard = 0;
      while (orbStats().count > 0 && guard++ < 400) updateOrbs(0.05); // 20s 模拟内必收完（7.25 格吸引）
      const st1 = orbStats();
      clearOrbsForTest();
      log('orbs', st0.count === 4 && st0.totalValue === 100 && st1.count === 0 && xpTotal === 100
        && st1.pool <= 192,
        `spawn=${st0.count}/${st0.totalValue} collected=${st1.count} xp=${xpTotal} pool=${st1.pool}`);
    }
    // 43. 新作物（Day8）：甜菜根 4 阶段封顶、瓜茎成熟结果一果、甘蔗生长上限 3。
    {
      resetCrops();
      const px = Math.floor(player.pos.x) + 26, pz = Math.floor(player.pos.z) + 10;
      const py = Math.min(H - 4, heightAt(px, pz) + 26);
      for (let i = -1; i <= 4; i++) for (let j = -1; j <= 1; j++) {
        setBlock(px + i, py, pz + j, STONE);
        setBlock(px + i, py + 1, pz + j, AIR);
        setBlock(px + i, py + 2, pz + j, AIR);
        setBlock(px + i, py + 3, pz + j, AIR);
        setBlock(px + i, py + 4, pz + j, AIR);
      }
      setBlock(px, py, pz, FARMLAND_M7);
      setBlock(px + 1, py, pz, FARMLAND_M7);
      for (let i = 0; i <= 2; i++) for (let j = -1; j <= 1; j++) if (!((i === 0 || i === 1) && j === 0)) setBlock(px + i, py, pz + j, DIRT); // 瓜格下方须泥土/草/耕地（官方 StemBlock）；甜菜根/茎自身脚下保留耕地
      setBlock(px, py + 1, pz, BEETROOT_S0);
      setBlock(px + 1, py + 1, pz, MELON_STEM0);
      setBlock(px + 2, py + 1, pz, SUGAR_CANE);
      setBlock(px + 2, py + 2, pz, SUGAR_CANE); // 2 高甘蔗
      // 官方 StemBlock 每次随机刻随机挑一个水平邻格尝试结瓜；本例四邻仅 2 格可放果实，
      // 单次命中率 1/2。瓜茎需 7 次生长到成熟，故给足 32 次推进使漏检概率 < 1e-7。
      for (let i = 0; i < 32; i++) forceCropGrowth();
      const beet = getBlock(px, py + 1, pz);
      const beetMax = beet === BEETROOT_S3; // 甜菜根封顶 stage 3（官方 4 age）
      let melonOk = false;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        if (getBlock(px + 1 + i, py + 1, pz + j) === MELON) melonOk = true; // 茎四邻结果
      }
      const cane3 = getBlock(px + 2, py + 3, pz) === SUGAR_CANE && getBlock(px + 2, py + 4, pz) !== SUGAR_CANE; // 上限 3
      const stalkIntact = getBlock(px + 2, py + 1, pz) === SUGAR_CANE && getBlock(px + 2, py + 2, pz) === SUGAR_CANE;
      resetCrops();
      log('crops2', beetMax && melonOk && cane3 && stalkIntact, `beet=${beet} melon=${melonOk} cane3=${cane3}`);
    }
    // 45b. 红石 II（D433）：红石块供能 + 中继器延迟/单向
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z) - 9;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRedstoneRuntime();
      const step = (n = 4) => { for (let i = 0; i < n; i++) updateRedstone(1 / 60); };
      // ① 红石块 → 线 → 灯：直接点亮
      setBlock(bx, y, bz, REDSTONE_BLOCK);
      setBlock(bx + 1, y, bz, RS_WIRE);
      setBlock(bx + 2, y, bz, RS_LAMP);
      step(6);
      const blockOk = getBlock(bx + 2, y, bz) === RS_LAMP_LIT && (getLightRaw(bx + 2, y, bz) & 15) >= 14;
      for (const dx of [0, 1, 2]) setBlock(bx + dx, y, bz, AIR);
      // ② 拉杆 → 中继器（4 档延迟 0.4s，输出 +x）→ 线 → 灯：延迟期间灯不亮，到期后点亮
      setBlock(bx, y, bz, LEVER);
      setBlock(bx + 1, y, bz, repeaterId(0, 4, false));
      setBlock(bx + 2, y, bz, RS_WIRE);
      setBlock(bx + 3, y, bz, RS_LAMP);
      step(4);
      const beforeOk = getBlock(bx + 3, y, bz) === RS_LAMP && !repeaterOn(getBlock(bx + 1, y, bz));
      toggleLever(bx, y, bz);
      step(6); // ≈0.1s：延迟未到
      const delayOk = getBlock(bx + 3, y, bz) === RS_LAMP && !repeaterOn(getBlock(bx + 1, y, bz));
      step(24); // 累计 ≈0.5s > 0.4s
      const onOk = repeaterOn(getBlock(bx + 1, y, bz)) && getBlock(bx + 3, y, bz) === RS_LAMP_LIT;
      // ③ 二极管：通电中继器只点亮正面，背面灯保持熄灭
      setBlock(bx + 1, y, bz, repeaterId(0, 1, true));
      setBlock(bx, y, bz, RS_LAMP);
      step(8);
      const diodeOk = getBlock(bx, y, bz) === RS_LAMP && getBlock(bx + 3, y, bz) === RS_LAMP_LIT;
      // ④ 延迟档循环 1→2→3→4→1
      const t1 = repeaterId(0, 1, false);
      const t2 = repeaterCycleDelay(t1), t3 = repeaterCycleDelay(t2), t4 = repeaterCycleDelay(t3), t5 = repeaterCycleDelay(t4);
      const cycleOk = t2 === repeaterId(0, 2, false) && t3 === repeaterId(0, 3, false) && t4 === repeaterId(0, 4, false) && t5 === t1;
      for (const dx of [0, 1, 2, 3]) setBlock(bx + dx, y, bz, AIR);
      resetRedstoneRuntime();
      log('redstone2', blockOk && beforeOk && delayOk && onOk && diodeOk && cycleOk,
        `block=${blockOk} before=${beforeOk} delay=${delayOk} on=${onOk} diode=${diodeOk} cycle=${cycleOk}`);
    }
    // 45c. 红石 III（D434）：比较器 —— 比较直通 / 减法归零 / 容器容量信号
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z) - 6;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRedstoneRuntime();
      const step = (n = 4) => { for (let i = 0; i < n; i++) updateRedstone(1 / 60); };
      // ① 拉杆 → 线 → 比较器（比较模式）→ 线 → 灯：rear 直通点亮（0.1s 延迟后）
      setBlock(bx, y, bz, LEVER);
      setBlock(bx + 1, y, bz, RS_WIRE);
      setBlock(bx + 2, y, bz, comparatorId(0, 0, false));
      setBlock(bx + 3, y, bz, RS_WIRE);
      setBlock(bx + 4, y, bz, RS_LAMP);
      toggleLever(bx, y, bz);
      step(30);
      const passOk = comparatorOn(getBlock(bx + 2, y, bz)) && getBlock(bx + 4, y, bz) === RS_LAMP_LIT;
      // ② 侧面红石块（15）：比较模式 side==rear 仍直通；切减法 → 15−15=0 → 灯灭
      setBlock(bx + 2, y, bz + 1, RS_WIRE);
      setBlock(bx + 2, y, bz + 2, REDSTONE_BLOCK);
      step(30);
      const cmpOk = comparatorOn(getBlock(bx + 2, y, bz)) && getBlock(bx + 4, y, bz) === RS_LAMP_LIT;
      setBlock(bx + 2, y, bz, comparatorToggleMode(getBlock(bx + 2, y, bz)));
      step(30);
      const subOk = !comparatorOn(getBlock(bx + 2, y, bz)) && getBlock(bx + 4, y, bz) === RS_LAMP;
      // ③ 容器容量：拆除拉杆与侧路，背面换箱子（1 组绿宝石 → 信号 1）→ 灯亮；清空 → 灯灭
      toggleLever(bx, y, bz);
      step(30);
      for (const [dx, dz] of [[0, 0], [1, 0], [2, 1], [2, 2]] as Array<[number, number]>) setBlock(bx + dx, y, bz + dz, AIR);
      setBlock(bx + 1, y, bz, CHEST);
      chestContents.set(`${bx + 1},${y},${bz}`, Object.assign(Array(27).fill(null), { 0: { type: IT_EMERALD, count: 64 } }));
      step(30); // 0.5s > 0.25s 容器轮询 + 0.1s 延迟
      const chestOk = comparatorOn(getBlock(bx + 2, y, bz)) && getBlock(bx + 4, y, bz) === RS_LAMP_LIT;
      chestContents.set(`${bx + 1},${y},${bz}`, Array(27).fill(null));
      step(45); // 0.75s：0.25s 容器轮询 + 0.1s 比较器延迟 + 0.2s 灯熄灭延迟 + 余量
      const chestOffOk = !comparatorOn(getBlock(bx + 2, y, bz)) && getBlock(bx + 4, y, bz) === RS_LAMP;
      for (const dx of [0, 1, 2, 3, 4]) setBlock(bx + dx, y, bz, AIR);
      chestContents.delete(`${bx + 1},${y},${bz}`);
      resetRedstoneRuntime();
      log('redstone3', passOk && cmpOk && subOk && chestOk && chestOffOk,
        `pass=${passOk} cmp=${cmpOk} sub=${subOk} chest=${chestOk} chestOff=${chestOffOk}`);
    }
    // 45d. 红石 III（D440）：绊线电路 —— 链接 / 实体触发 / 灯亮 / 离开熄灭 / 无剪刀脉冲 / 剪刀剪线
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z) - 3;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRedstoneRuntime();
      resetTripwireRuntime();
      const step = (n = 4) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateTripwire(1 / 60); } };
      const px0 = player.pos.x, py0 = player.pos.y, pz0 = player.pos.z; // 测后还原
      // 电路：墙(石) 钩(+x) 绊线×3 钩(-x) 墙(石)；钩侧面 → 线 → 灯
      setBlock(bx - 1, y, bz, STONE);
      setBlock(bx + 5, y, bz, STONE);
      setBlock(bx, y, bz, tripwireHookId(0, false));
      setBlock(bx + 4, y, bz, tripwireHookId(1, false));
      for (let i = 1; i <= 3; i++) setBlock(bx + i, y, bz, tripwireId(0, false));
      setBlock(bx, y, bz + 1, RS_WIRE);
      setBlock(bx, y, bz + 2, RS_LAMP);
      notifyTripwire(bx + 2, y, bz);
      step(8);
      const linkOk = tripwireAxisForTest(bx + 2, y, bz) === 0
        && !tripwireHookOn(getBlock(bx, y, bz)) && getBlock(bx, y, bz + 2) === RS_LAMP;
      // 玩家走进绊线格 → 钩激活（电源 15）→ 灯亮
      player.pos.set(bx + 2.5, y + 0.02, bz + 0.5); player.vel.set(0, 0, 0);
      step(10);
      const trigOk = tripwireHookOn(getBlock(bx, y, bz)) && tripwireHookOn(getBlock(bx + 4, y, bz))
        && getBlock(bx, y, bz + 2) === RS_LAMP_LIT && tripwireActive(getBlock(bx + 2, y, bz));
      // 玩家离开 → 熄灭
      player.pos.set(bx + 2.5, y + 3.02, bz + 6.5); player.vel.set(0, 0, 0);
      step(30); // 0.5s：钩切换瞬时 + 灯熄灭 0.2s 延迟
      const offOk = !tripwireHookOn(getBlock(bx, y, bz)) && getBlock(bx, y, bz + 2) === RS_LAMP;
      // 无剪刀破坏绊线 → 两端钩脉冲 0.5s（激活）→ 到期熄灭、钩保留
      setBlock(bx + 2, y, bz, AIR);
      tripwireBroken(bx + 2, y, bz, false);
      step(6);
      const pulseOk = tripwireHookOn(getBlock(bx, y, bz)) && tripwireHookOn(getBlock(bx + 4, y, bz))
        && getBlock(bx, y, bz + 2) === RS_LAMP_LIT;
      step(48); // 0.8s > 0.5s 脉冲 + 0.2s 灯熄灭延迟
      const pulseEndOk = !tripwireHookOn(getBlock(bx, y, bz)) && getBlock(bx, y, bz + 2) === RS_LAMP
        && isTripwireHook(getBlock(bx, y, bz)); // 钩保留（官方：只有绊线掉落）
      // 剪刀剪线：重建电路 → 剪刀破坏 → 无脉冲
      for (let i = 1; i <= 3; i++) setBlock(bx + i, y, bz, tripwireId(0, false));
      notifyTripwire(bx + 2, y, bz);
      step(8);
      setBlock(bx + 2, y, bz, AIR); // 剪刀路径由 breakBlock 处理；此处直调运行时语义
      tripwireBroken(bx + 2, y, bz, true);
      step(6);
      const shearOk = !tripwireHookOn(getBlock(bx, y, bz)) && getBlock(bx, y, bz + 2) === RS_LAMP;
      for (let dx = -1; dx <= 5; dx++) for (const dz of [0, 1, 2]) setBlock(bx + dx, y, bz + dz, AIR);
      player.pos.set(px0, py0, pz0); player.vel.set(0, 0, 0);
      resetRedstoneRuntime();
      resetTripwireRuntime();
      log('tripwire', linkOk && trigOk && offOk && pulseOk && pulseEndOk && shearOk,
        `link=${linkOk} trig=${trigOk} off=${offOk} pulse=${pulseOk} pulseEnd=${pulseEndOk} shear=${shearOk}`);
    }
    // 45e. 红石 III（D444）：发射器/投掷器 —— 插入 / 上升沿发射箭 / 边沿不重复 / 水桶放水 / 弹射
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z) - 9;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRedstoneRuntime();
      const step = (n = 4) => { for (let i = 0; i < n; i++) updateRedstone(1 / 60); };
      // ① 发射器（面 +x）← 线 ← 拉杆：装入 3 支箭，上升沿 → 射出 1 支（3→2）
      setBlock(bx, y, bz, LEVER);
      setBlock(bx + 1, y, bz, RS_WIRE);
      setBlock(bx + 2, y, bz, DISPENSER);
      registerDispenser(bx + 2, y, bz, DISPENSER, -1, 0); // 视线 -x → 面 +x（正面朝放置者）
      step(6);
      const faceOk = dispenserFaceForTest(bx + 2, y, bz) === 0;
      insertIntoDispenser(bx + 2, y, bz, IT_ARROW, 3);
      const insOk = dispenserSlotsForTest(bx + 2, y, bz)[0]?.type === IT_ARROW;
      toggleLever(bx, y, bz);
      step(10);
      const fireOk = (dispenserSlotsForTest(bx + 2, y, bz)[0]?.count ?? 0) === 2;
      // ② 下降沿不触发；再次上升沿再发射（2→1）
      toggleLever(bx, y, bz);
      step(10);
      const noFireOff = (dispenserSlotsForTest(bx + 2, y, bz)[0]?.count ?? 0) === 2;
      toggleLever(bx, y, bz);
      step(10);
      const refireOk = (dispenserSlotsForTest(bx + 2, y, bz)[0]?.count ?? 0) === 1;
      // ③ 水桶：前方空气 → 放水、桶变空桶
      toggleLever(bx, y, bz); // 关
      step(6);
      deleteDispenserRecord(bx + 2, y, bz);
      setBlock(bx + 2, y, bz, AIR);
      setBlock(bx + 2, y, bz, DISPENSER);
      registerDispenser(bx + 2, y, bz, DISPENSER, -1, 0);
      step(4);
      insertIntoDispenser(bx + 2, y, bz, IT_BUCKET_W, 1);
      toggleLever(bx, y, bz); // 开 → 上升沿
      step(10);
      const waterOk = getBlock(bx + 3, y, bz) === WATER && dispenserSlotsForTest(bx + 2, y, bz)[0]?.type === IT_BUCKET;
      // ④ 投掷器：装入 1 绿宝石 → 供能边沿 → 弹射（9 格清空）
      setBlock(bx + 5, y, bz, DROPPER);
      registerDispenser(bx + 5, y, bz, DROPPER, 1, 0); // 面 -x → 前方 bx+4
      insertIntoDispenser(bx + 5, y, bz, IT_EMERALD, 1);
      notifyDispenserPower(bx + 5, y, bz, DROPPER, true);
      step(6);
      const dropOk = !dispenserSlotsForTest(bx + 5, y, bz)[0];
      for (const dx of [0, 1, 2, 3, 4, 5]) setBlock(bx + dx, y, bz, AIR);
      deleteDispenserRecord(bx + 2, y, bz);
      deleteDispenserRecord(bx + 5, y, bz);
      resetRedstoneRuntime();
      log('dispenser', faceOk && insOk && fireOk && noFireOff && refireOk && waterOk && dropOk,
        `face=${faceOk} ins=${insOk} fire=${fireOk} noOff=${noFireOff} refire=${refireOk} water=${waterOk} drop=${dropOk}`);
    }
    // 45f. 红石 III（D448）：漏斗 —— 箱子→漏斗→箱子链 / 供能锁定 / 掉落物吸取
    //（真实游戏循环也跑 updateHoppers 节拍 → 断言只看终态，不看中间计数）
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z) - 9;
      const gy = heightAt(bx, bz), y = gy + 2;
      resetRedstoneRuntime();
      const step = (n = 4) => { for (let i = 0; i < n; i++) updateHoppers(1 / 60); };
      // 链：箱子(上) → 漏斗(朝下) → 箱子(下)
      setBlock(bx, y + 1, bz, CHEST);
      setBlock(bx, y, bz, HOPPER);
      registerHopper(bx, y, bz, 1, 0, 0); // 顶面放置 → 朝下
      setBlock(bx, y - 1, bz, CHEST);
      chestContents.set(`${bx},${y - 1},${bz}`, Array(27).fill(null)); // 玩家放置语义：预建空格（避免 getChest 战利品表）
      chestContents.set(`${bx},${y + 1},${bz}`, Object.assign(Array(27).fill(null), { 0: { type: IT_EMERALD, count: 2 } }));
      step(120); // ≥2s：2 件绿宝石经漏斗全部落入下箱
      const chainOk = (chestContents.get(`${bx},${y - 1},${bz}`)?.[0]?.count ?? 0) === 2
        && (chestContents.get(`${bx},${y + 1},${bz}`)?.[0]?.count ?? 0) === 0
        && !hopperSlotsForTest(bx, y, bz)[0];
      // 锁定：供能 → 不传输
      chestContents.set(`${bx},${y + 1},${bz}`, Object.assign(Array(27).fill(null), { 0: { type: IT_EMERALD, count: 1 } }));
      notifyHopperPower(bx, y, bz, true);
      step(120);
      const lockOk = (chestContents.get(`${bx},${y + 1},${bz}`)?.[0]?.count ?? 0) === 1;
      // 解锁 → 继续传输（下箱累计 3）
      notifyHopperPower(bx, y, bz, false);
      step(120);
      const unlockOk = (chestContents.get(`${bx},${y + 1},${bz}`)?.[0]?.count ?? 0) === 0
        && (chestContents.get(`${bx},${y - 1},${bz}`)?.[0]?.count ?? 0) === 3;
      // 掉落物吸取：煤掉在漏斗格 → 最终进下箱
      spawnDrop(bx + 0.5, y + 1.5, bz + 0.5, IT_COAL, 0, 0, 999); // hold 999 防玩家磁吸干扰
      step(120);
      const dropOk = (chestContents.get(`${bx},${y - 1},${bz}`) ?? []).some(s => s?.type === IT_COAL)
        || hopperSlotsForTest(bx, y, bz).some(s => s?.type === IT_COAL);
      setBlock(bx, y + 1, bz, AIR);
      setBlock(bx, y, bz, AIR);
      setBlock(bx, y - 1, bz, AIR);
      chestContents.delete(`${bx},${y + 1},${bz}`);
      chestContents.delete(`${bx},${y - 1},${bz}`);
      deleteHopperRecord(bx, y, bz);
      resetRedstoneRuntime();
      log('hopper', chainOk && lockOk && unlockOk && dropOk,
        `chain=${chainOk} lock=${lockOk} unlock=${unlockOk} drop=${dropOk}`);
    }
    // 45g. 红石 III（D453）：观察者 —— 背面方块更新 → 0.1s 脉冲 → 线 → 灯；脉冲到期自动熄灭
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z) - 6;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRedstoneRuntime();
      const step = (n = 4) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateObservers(1 / 60); } };
      // 观察者（输出 +x）← 被观察格(bx-1) ；输出 → 线 → 灯
      setBlock(bx - 1, y, bz, STONE);
      setBlock(bx, y, bz, OBSERVER);
      registerObserver(bx, y, bz, 1, 0); // 输出面 +x（观察面朝玩家 -x）
      setBlock(bx + 1, y, bz, RS_WIRE);
      setBlock(bx + 2, y, bz, RS_LAMP);
      step(10); // 首扫建基线：无脉冲
      const baselineOk = getBlock(bx, y, bz) === OBSERVER && getBlock(bx + 2, y, bz) === RS_LAMP;
      // 更新被观察方块 → 脉冲（开态电源 15）→ 灯亮；0.1s 后自动熄灭 → 灯 0.2s 延迟后灭
      setBlock(bx - 1, y, bz, DIRT);
      step(12); // 0.2s：下一次扫描检出变化 → 脉冲（电源 15）→ 灯亮
      const pulseOk = getBlock(bx, y, bz) === OBSERVER_ON && getBlock(bx + 2, y, bz) === RS_LAMP_LIT;
      step(30); // 0.5s：脉冲结束 + 灯熄灭延迟
      const endOk = getBlock(bx, y, bz) === OBSERVER && getBlock(bx + 2, y, bz) === RS_LAMP;
      // 破坏被观察方块 → 再次脉冲
      setBlock(bx - 1, y, bz, AIR);
      step(12);
      const pulse2Ok = getBlock(bx, y, bz) === OBSERVER_ON;
      step(30);
      const end2Ok = getBlock(bx, y, bz) === OBSERVER;
      // 状态变化也触发（同格 ID 变化：泥土→石头已在首次覆盖；此处验证 REDSTONE_BLOCK 摆放）
      setBlock(bx - 1, y, bz, REDSTONE_BLOCK);
      step(12);
      const pulse3Ok = getBlock(bx, y, bz) === OBSERVER_ON;
      step(30);
      for (const dx of [-1, 0, 1, 2]) setBlock(bx + dx, y, bz, AIR);
      resetRedstoneRuntime();
      log('observer', baselineOk && pulseOk && endOk && pulse2Ok && end2Ok && pulse3Ok,
        `base=${baselineOk} pulse=${pulseOk} end=${endOk} pulse2=${pulse2Ok} end2=${end2Ok} pulse3=${pulse3Ok}`);
    }
    // 45h. 红石 IV（D466）：铁轨 —— 扩展方块放置 / 形状重排 / 弯轨
    {
      const bx = Math.floor(player.pos.x) - 13, bz = Math.floor(player.pos.z);
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRailsRuntime();
      // 三连直线：先放两端 → 直线；放中间 → 三段全部 x 轴
      setBlock(bx, y, bz, RAIL_X);
      setBlock(bx + 2, y, bz, RAIL_X);
      const endShapeOk = getBlock(bx, y, bz) === RAIL_X && getBlock(bx + 2, y, bz) === RAIL_X;
      setBlock(bx + 1, y, bz, RAIL_X);
      updateRails(1); // 对账渲染（不校验 Mesh，只跑通路径）
      const straightOk = getBlock(bx, y, bz) === RAIL_X && getBlock(bx + 1, y, bz) === RAIL_X && getBlock(bx + 2, y, bz) === RAIL_X;
      // 弯轨：角格 = 北(+x 直轨残段)+东(新格) 两垂直连接 → 北东弯轨（RAIL_NX）
      setBlock(bx + 2, y, bz, AIR);
      setBlock(bx + 1, y, bz, AIR);
      setBlock(bx + 1, y, bz + 1, RAIL_X);   // 东格
      setBlock(bx, y, bz + 1, RAIL_X);       // 角格：北连 (bx,bz) 直轨 + 东连新格 → 北东弯轨
      const curveOk = getBlock(bx, y, bz + 1) === RAIL_NX;
      // 破坏东侧 → 角格只剩北连接 → 回退 z 直线
      setBlock(bx + 1, y, bz + 1, AIR);
      const reOk = getBlock(bx, y, bz + 1) === RAIL_Z;
      // 充能/探测铁轨轴向：东邻 → x 轴
      setBlock(bx + 3, y, bz, PRAIL_X_OFF);
      setBlock(bx + 4, y, bz, PRAIL_X_OFF);
      const prailOk = getBlock(bx + 3, y, bz) === PRAIL_X_OFF && getBlock(bx + 4, y, bz) === PRAIL_X_OFF;
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1], [3, 0], [4, 0]] as Array<[number, number]>) setBlock(bx + dx, y, bz + dz, AIR);
      resetRailsRuntime();
      log('rail', endShapeOk && straightOk && curveOk && reOk && prailOk,
        `end=${endShapeOk} straight=${straightOk} curve=${curveOk} re=${reOk} prail=${prailOk}`);
    }
    // 45i. 红石 IV（D472）：矿车 —— 直调轨道物理（绕开 updateMobs 生命周期；集成行为候选见日志）
    {
      const bx = Math.floor(player.pos.x) + 20, bz = Math.floor(player.pos.z) + 40;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRailsRuntime();
      for (let i = 0; i < 5; i++) setBlock(bx + i, y, bz, RAIL_X);
      setBlock(bx + 1, y, bz, PRAIL_X_ON);
      setBlock(bx + 3, y, bz, DRAIL_X_OFF);
      setBlock(bx + 3, y, bz + 1, RS_LAMP);
      const cart = spawnMobAt(bx, bz, 'minecart');
      cart.pos.set(bx + 0.5, y, bz + 0.5);
      cart.cartSpd = 2; cart.cartDir = [1, 0];
      const step = (n: number) => { for (let i = 0; i < n; i++) minecartStep(cart, 1 / 60); };
      step(30); // 0.5s：越过充能段加速东行
      const moveOk = cart.pos.x > bx + 1.5;
      const railYOk = Math.abs(cart.pos.y - y) < 0.01;
      const spdOk = (cart.cartSpd ?? 0) > 2.5; // 充能铁轨加速生效
      // 置于探测铁轨上 → tickDetectors（经 updateRails）→ 通电 → 灯亮
      cart.pos.set(bx + 3.5, y, bz + 0.5);
      cart.cartDir = [1, 0];
      for (let i = 0; i < 60; i++) updateRails(1 / 60); // 1s：探测器逐帧检查 + 对账节拍
      const drailWasOn = getBlock(bx + 3, y, bz) === DRAIL_X_ON;
      for (let i = 0; i < 20; i++) updateRedstone(1 / 60); // 红石网络重算：探测器电源 → 灯亮
      const lampWasLit = getBlock(bx + 3, y, bz + 1) === RS_LAMP_LIT;
      // 移开矿车 → 探测器复位
      cart.pos.set(bx + 4.5, y, bz + 0.5);
      for (let i = 0; i < 60; i++) updateRails(1 / 60);
      for (let i = 0; i < 60; i++) updateRedstone(1 / 60); // 复位 + 灯熄灭 0.2s 延迟
      const drailResetOk = getBlock(bx + 3, y, bz) === DRAIL_X_OFF && getBlock(bx + 3, y, bz + 1) === RS_LAMP;
      // 骑乘与下车
      const mountOk = mountMob(cart) && getRiding() === cart;
      dismountMob();
      const dismountOk = getRiding() === null;
      disposeMob(cart);
      const idx0 = mobs.indexOf(cart);
      if (idx0 >= 0) mobs.splice(idx0, 1);
      for (let i = 0; i < 5; i++) setBlock(bx + i, y, bz, AIR);
      setBlock(bx + 3, y, bz + 1, AIR);
      resetRailsRuntime();
      log('minecart', moveOk && railYOk && spdOk && drailWasOn && lampWasLit && drailResetOk && mountOk && dismountOk,
        `move=${moveOk} railY=${railYOk} spd=${spdOk} dOn=${drailWasOn} lamp=${lampWasLit} dReset=${drailResetOk} mount=${mountOk} dismount=${dismountOk}`);
    }
    } // end seg 2
    // 分片段 3：矿车之后的红石/战斗/下界等尾段用例（实测 ≈4.9s）。
    if (inSeg(3)) {
    // 同样是新开一页的片段 → 先落稳（与片段 2 同一口径）。
    if (needsSettle(3)) for (let i = 0; i < 300; i++) physicsStep(1 / 60);
    // 45h2. 红石 V（D613）：阳光探测器 / 目标方块 / 活塞
    {
      const bx = Math.floor(player.pos.x) - 28, bz = Math.floor(player.pos.z) + 52;
      const gy = heightAt(bx, bz), y = gy + 1;
      const day0 = dayTime;
      resetRedstoneExtRuntime();
      resetRedstoneRuntime();
      const stepExt = (n: number) => { for (let i = 0; i < n; i++) updateRedstoneExt(1 / 60); };
      const stepRs = (n: number) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateRedstoneExt(1 / 60); } };
      // —— 阳光探测器：正午 15 级输出 → 灯亮；午夜熄灭 ——
      setBlock(bx, y, bz, DAYLIGHT_SENSOR);
      setBlock(bx + 1, y, bz, RS_LAMP);
      _setDayTime(6000);
      stepExt(20); stepRs(25);
      const dayOn = getBlock(bx, y, bz) === DAYLIGHT_SENSOR_ON;
      const dayLevel = analogLevelAt(bx, y, bz, getBlock(bx, y, bz));
      const lampDay = getBlock(bx + 1, y, bz) === RS_LAMP_LIT;
      _setDayTime(18000);
      stepExt(20); stepRs(30);
      const nightOff = getBlock(bx, y, bz) === DAYLIGHT_SENSOR;
      const lampNight = getBlock(bx + 1, y, bz) === RS_LAMP;
      // —— 反相模式（右键切换）：夜间 11 级输出 → 灯亮 ——
      toggleDaylightSensor(bx, y, bz);
      stepExt(20); stepRs(25);
      const invOn = getBlock(bx, y, bz) === DAYLIGHT_SENSOR_INV_ON;
      const invLevel = analogLevelAt(bx, y, bz, getBlock(bx, y, bz));
      const lampInv = getBlock(bx + 1, y, bz) === RS_LAMP_LIT;
      // —— 目标方块：命中 → 15 级附近脉冲 1s → 复位 ——
      setBlock(bx + 2, y, bz, TARGET_BLOCK);
      const hitOk = hitTargetBlock(bx + 2, y, bz, 0.05, 0, 0);
      const tOn = getBlock(bx + 2, y, bz) === TARGET_BLOCK_ON;
      const tLevel = analogLevelAt(bx + 2, y, bz, getBlock(bx + 2, y, bz));
      stepExt(80);
      const tReset = getBlock(bx + 2, y, bz) === TARGET_BLOCK;
      // —— 活塞：供电伸出（推 1 格）→ 断电收回（不拉回）——
      const px = bx, py = y, pz = bz + 3;
      setBlock(px, py, pz, pistonId(0, false, false));
      setBlock(px + 1, py, pz, STONE);
      setBlock(px - 1, py, pz, REDSTONE_BLOCK);
      stepRs(25);
      const pushOk = getBlock(px + 2, py, pz) === STONE;
      const headOk = isPistonHead(getBlock(px + 1, py, pz));
      const extOk = pistonExtended(getBlock(px, py, pz));
      setBlock(px - 1, py, pz, AIR);
      stepRs(25);
      const retractOk = getBlock(px + 1, py, pz) === AIR && !pistonExtended(getBlock(px, py, pz)) && getBlock(px + 2, py, pz) === STONE;
      // —— 粘性活塞：收回时拉回 1 格 ——
      const sz = bz + 6;
      setBlock(px, py, sz, pistonId(0, false, true));
      setBlock(px + 1, py, sz, STONE);
      setBlock(px - 1, py, sz, REDSTONE_BLOCK);
      stepRs(25);
      const sPushOk = getBlock(px + 2, py, sz) === STONE;
      setBlock(px - 1, py, sz, AIR);
      stepRs(25);
      const sPullOk = getBlock(px + 1, py, sz) === STONE && getBlock(px + 2, py, sz) === AIR;
      // R75/R76 天空光缩放语义（r75_r76 契约 Bundle D 行为级锁定）：level = round(base × skyR)，
      // skyR = 探测器格天空光 / 15。期望值按实测 getLightRaw 动态推导（落点邻近遮挡不硬编码满天空光），
      // 两路径（0.25s 节拍 / 右键立即）同式——正午基 15、午夜反相基 11（= 15 − 4 夜间天空光，D613）。
      // skyR 必须在清理方块之前采样（灯/活塞占据会参与天空光传播，清理后读数漂移）。
      const skyR = (getLightRaw(bx, y, bz) >> 4) / 15;
      const dayLevelExp = Math.round(15 * skyR);
      const invLevelExp = Math.round(11 * skyR);
      // 清理
      for (const [dx, dz] of [[0, 0], [1, 0], [2, 0], [-1, 0], [0, 3], [1, 3], [2, 3], [-1, 3], [0, 6], [1, 6], [2, 6], [-1, 6]] as Array<[number, number]>) setBlock(bx + dx, y, bz + dz, AIR);
      _setDayTime(day0);
      resetRedstoneExtRuntime();
      resetRedstoneRuntime();
      log('redstoneext', dayOn && dayLevel === dayLevelExp && lampDay && nightOff && lampNight && invOn && invLevel === invLevelExp && lampInv
        && hitOk && tOn && tLevel >= 14 && tReset && pushOk && headOk && extOk && retractOk && sPushOk && sPullOk,
        `day=${dayOn}/${dayLevel}/${lampDay} night=${nightOff}/${lampNight} inv=${invOn}/${invLevel}/${lampInv} target=${hitOk}/${tOn}/${tLevel}/${tReset} piston=${pushOk}/${headOk}/${extOk}/${retractOk} sticky=${sPushOk}/${sPullOk}`);
    }
    // 45h3. R40 粘液块/蜂蜜块：整组活塞推动、slime↔honey 不粘连、落地免伤/反弹、顶部减速。
    // 官方 /w/Slime_Block：2×2×2 立方体可由单活塞推动，前提是「周围没有其他可移动方块相邻」
    //   —— 放在地面上会连带尝试推动地形而触发 12 格上限，因此本用例把实验平台架空（清空邻域）。
    {
      const bx = Math.floor(player.pos.x) - 40, bz = Math.floor(player.pos.z) + 56;
      const y = Math.min(H - 6, heightAt(bx, bz) + 12);
      const stepRs = (n: number) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateRedstoneExt(1 / 60); } };
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      const clearArea = (zz: number) => {
        for (let dx = -2; dx <= 5; dx++) for (let dy = -1; dy <= 3; dy++) setBlock(bx + dx, y + dy, zz, AIR);
      };
      clearArea(bz); clearArea(bz + 4);
      // 2×2 粘液块组（+x 推动）：活塞在 bx，2×2 在 bx+1..bx+2 / y..y+1
      setBlock(bx, y, bz, pistonId(0, false, false));
      for (let dx = 1; dx <= 2; dx++) for (let dy = 0; dy <= 1; dy++) setBlock(bx + dx, y + dy, bz, SLIME_BLOCK);
      setBlock(bx - 1, y, bz, REDSTONE_BLOCK);
      stepRs(25);
      const groupOk = getBlock(bx + 2, y, bz) === SLIME_BLOCK && getBlock(bx + 3, y, bz) === SLIME_BLOCK
        && getBlock(bx + 2, y + 1, bz) === SLIME_BLOCK && getBlock(bx + 3, y + 1, bz) === SLIME_BLOCK
        && getBlock(bx + 4, y, bz) === AIR; // 整组只平移 1 格
      const headOk2 = isPistonHead(getBlock(bx + 1, y, bz));
      setBlock(bx - 1, y, bz, AIR); stepRs(25);
      // 不粘连：slime 在 bx+1，honey 在它 +y 邻；只推 slime
      const cz = bz + 4;
      setBlock(bx, y, cz, pistonId(0, false, false));
      setBlock(bx + 1, y, cz, SLIME_BLOCK);
      setBlock(bx + 1, y + 1, cz, HONEY_BLOCK);
      setBlock(bx - 1, y, cz, REDSTONE_BLOCK);
      stepRs(25);
      const noStick = getBlock(bx + 2, y, cz) === SLIME_BLOCK && getBlock(bx + 1, y + 1, cz) === HONEY_BLOCK;
      setBlock(bx - 1, y, cz, AIR); stepRs(25);
      // 落地交互：粘液块免伤 + 反弹；蜂蜜块 -80% 摔伤。
      const prevHealth = player.health, prevCreative = creative, px0 = player.pos.x, py0 = player.pos.y, pz0 = player.pos.z;
      _setCreative(false);
      const fz = bz + 8, fy = Math.min(H - 6, heightAt(bx, fz) + 8);
      for (let dy = -1; dy <= 5; dy++) setBlock(bx, fy + dy, fz, dy === 0 ? SLIME_BLOCK : AIR);
      player.pos.set(bx + 0.5, fy + 1.05, fz + 0.5); player.vel.set(0, -20, 0); player.onGround = false;
      player.health = 20; _setFallDist(12); resetHurtInvul();
      for (let i = 0; i < 8 && player.vel.y <= 0; i++) physicsStep(1 / 60);
      const slimeVy = player.vel.y;
      const slimeSafe = player.health === 20 && player.vel.y > 0; // 免伤 + 反弹起跳
      _setFallDist(0);
      // 蜂蜜块：同样坠落 → 只掉 floor(12-3)*0.2 = 1 点（半颗心粒度）
      setBlock(bx, fy, fz, HONEY_BLOCK);
      player.pos.set(bx + 0.5, fy + 1.05, fz + 0.5); player.vel.set(0, -20, 0); player.onGround = false;
      player.health = 20; _setFallDist(12); resetHurtInvul();
      for (let i = 0; i < 8 && !player.onGround; i++) physicsStep(1 / 60);
      const honeyHp = player.health;
      // 官方 -80%：base = floor(12-3) = 9 → 9 × 0.2 = 1.8 伤害（本项目 damage 不做半心取整）
      const honeyMitigated = player.health >= 18 && player.health < 20 && player.vel.y <= 0;
      _setFallDist(0);
      // 顶部减速 & 跳跃抑制（纯规则钩子）
      const hook = (globalThis as Record<string, unknown>).__mcStickyRules as {
        stickyWalkFactor: (t: number) => number; stickyJumpFactor: (t: number) => number;
      } | undefined;
      const walkOk = !!hook && hook.stickyWalkFactor(SLIME_BLOCK) === 0.315 && hook.stickyWalkFactor(HONEY_BLOCK) === 0.4;
      const jumpOk = !!hook && hook.stickyJumpFactor(HONEY_BLOCK) === 0.387 && hook.stickyJumpFactor(SLIME_BLOCK) === 1;
      // 清理
      _setCreative(prevCreative); player.health = prevHealth; player.vel.set(0, 0, 0); player.onGround = false;
      player.pos.set(px0, py0, pz0);
      for (let dx = -2; dx <= 5; dx++) for (let dy = -1; dy <= 3; dy++) {
        for (const zz of [bz, cz]) setBlock(bx + dx, y + dy, zz, AIR);
      }
      for (let dy = -1; dy <= 5; dy++) setBlock(bx, fy + dy, fz, AIR);
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      log('sticky', groupOk && headOk2 && noStick && slimeSafe && honeyMitigated && walkOk && jumpOk,
        `group=${groupOk}/${headOk2} noStick=${noStick} slime=${slimeSafe}(vy=${slimeVy.toFixed(1)}) honey=${honeyMitigated}(-${(20 - honeyHp).toFixed(1)}hp) walk=${walkOk} jump=${jumpOk}`);
    }
    // 45h4. R41 活塞移动动画 + 实体推挤：动画登记/完结、slime 推入弹射 20 格/秒、honey 顶部随块。
    {
      const bx = Math.floor(player.pos.x) - 40, bz = Math.floor(player.pos.z) + 62;
      const y = Math.min(H - 6, heightAt(bx, bz) + 12);
      const stepRs = (n: number) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateRedstoneExt(1 / 60); } };
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      const clearArea = () => {
        for (let dx = -2; dx <= 5; dx++) for (let dy = -1; dy <= 3; dy++) setBlock(bx + dx, y + dy, bz, AIR);
      };
      const px0 = player.pos.x, py0 = player.pos.y, pz0 = player.pos.z;
      // —— 动画生命周期：伸出后 anims=1，0.1s 动画时长后归零（数据路径与 R40 一致）——
      clearArea();
      setBlock(bx, y, bz, pistonId(0, false, false));
      setBlock(bx + 1, y, bz, SLIME_BLOCK);
      setBlock(bx - 1, y, bz, REDSTONE_BLOCK);
      stepRs(8); // 0.133s：0.1s 队列延迟已过、动画进行中（0.1s 动画未到）
      const animStarted = redstoneExtState().anims > 0;
      const dataOk = getBlock(bx + 2, y, bz) === SLIME_BLOCK; // 数据瞬时写入（动画不改变逻辑）
      stepRs(20); // 总 0.46s > 0.1s 队列 + 0.1s 动画
      const animSettled = redstoneExtState().anims === 0;
      setBlock(bx - 1, y, bz, AIR); stepRs(30);
      // —— 弹射：slime 被推入玩家身体格 → vel.x ≈ +20（官方 20 格/秒）——
      clearArea();
      setBlock(bx, y, bz, pistonId(0, false, false));
      setBlock(bx + 1, y, bz, SLIME_BLOCK);
      setBlock(bx - 1, y, bz, REDSTONE_BLOCK);
      player.pos.set(bx + 2.5, y + 0.5, bz + 0.5); player.vel.set(0, 0, 0); player.onGround = false;
      stepRs(25);
      const launchVx = player.vel.x;
      const launchOk = player.vel.x > 15 && player.vel.x < 25 && player.vel.y === 0 && player.vel.z === 0;
      setBlock(bx - 1, y, bz, AIR); stepRs(30);
      // —— 随块：玩家站在 honey 顶部 → 位置随块 +1 格（不获得速度）——
      clearArea();
      setBlock(bx, y, bz, pistonId(0, false, false));
      setBlock(bx + 1, y, bz, HONEY_BLOCK);
      setBlock(bx - 1, y, bz, REDSTONE_BLOCK);
      player.pos.set(bx + 1.5, y + 1.02, bz + 0.5); player.vel.set(0, 0, 0);
      const preX = player.pos.x;
      stepRs(25);
      const carryOk = Math.abs(player.pos.x - preX - 1) < 1e-6 && Math.abs(player.vel.x) < 1e-6;
      // 清理
      player.pos.set(px0, py0, pz0); player.vel.set(0, 0, 0); player.onGround = false;
      clearArea();
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      log('pistonanim', animStarted && dataOk && animSettled && launchOk && carryOk,
        `anim=${animStarted}/${animSettled} data=${dataOk} launch=${launchOk}(vx=${launchVx.toFixed(1)}) carry=${carryOk}`);
    }
    // 45h5. R41 活塞推动语义：未伸出活塞可被推（官方 Piston：已伸出活塞与活塞头不可推），
    // 被推活塞保持朝向/粘性/未伸出态，新位置供能重评估 —— 飞行器的核心前提（observer 时钟闭环为边界）。
    {
      const bx = Math.floor(player.pos.x) - 40, bz = Math.floor(player.pos.z) + 68;
      const y = Math.min(H - 6, heightAt(bx, bz) + 12);
      const stepRs = (n: number) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateRedstoneExt(1 / 60); } };
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      const clearArea = () => {
        for (let dx = -2; dx <= 6; dx++) for (let dy = -1; dy <= 3; dy++) setBlock(bx + dx, y + dy, bz, AIR);
      };
      clearArea();
      // 粘性活塞 A（bx）→ slime（bx+1）→ 未伸出非粘性活塞 B（bx+2）：A 供电伸出推整链
      setBlock(bx, y, bz, pistonId(0, false, true));
      setBlock(bx + 1, y, bz, SLIME_BLOCK);
      setBlock(bx + 2, y, bz, pistonId(0, false, false));
      setBlock(bx - 1, y, bz, REDSTONE_BLOCK);
      stepRs(25);
      const aExt = pistonExtended(getBlock(bx, y, bz));
      const slimeOk = getBlock(bx + 2, y, bz) === SLIME_BLOCK;
      const headOk5 = isPistonHead(getBlock(bx + 1, y, bz));
      const bAt = getBlock(bx + 3, y, bz);
      const bOk = isPiston(bAt) && !pistonExtended(bAt) && pistonDir(bAt) === 0 && !isStickyPiston(bAt)
        && getBlock(bx + 2, y, bz) === SLIME_BLOCK; // B 位移 1 格、状态完整保持
      setBlock(bx - 1, y, bz, AIR);
      stepRs(25);
      // A 收回：粘性拉回 slime（bx+2 → bx+1 头格）；B 留在 bx+3（拉回只拉头前一格）
      const retractOk5 = getBlock(bx + 1, y, bz) === SLIME_BLOCK && getBlock(bx + 3, y, bz) === bAt
        && !pistonExtended(getBlock(bx, y, bz));
      clearArea();
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      log('pistonpush', aExt && slimeOk && headOk5 && bOk && retractOk5,
        `aExt=${aExt} slime=${slimeOk} head=${headOk5} bMove=${bOk} retract=${retractOk5}`);
    }
    // 45h6. R41 压力板供电修复（踩踏切换此前是死代码）+ 强充能隔块传电 + 探测器 3/8 部分碰撞。
    {
      const bx = Math.floor(player.pos.x) - 40, bz = Math.floor(player.pos.z) + 74;
      const y = Math.min(H - 6, heightAt(bx, bz) + 4);
      const stepRs = (n: number) => { for (let i = 0; i < n; i++) { updateRedstone(1 / 60); updateRedstoneExt(1 / 60); } };
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      const clearArea = () => {
        for (let dx = -1; dx <= 1; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) setBlock(bx + dx, y + dy, bz + dz, AIR);
      };
      clearArea();
      // 布局：石头(y) 上放压力板(y+1)；石头底面贴一条线(y-1)——板强充能下方块，隔块传电亮线
      setBlock(bx, y, bz, STONE);
      setBlock(bx, y + 1, bz, PLATE_STONE);
      setBlock(bx, y - 1, bz, RS_WIRE);
      const px0 = player.pos.x, py0 = player.pos.y, pz0 = player.pos.z;
      // —— 玩家踩上板 → 板 ON → 线亮 15（官方 strong power 隔块不衰减）——
      player.pos.set(bx + 0.5, y + 1.5, bz + 0.5); player.vel.set(0, 0, 0); player.onGround = false;
      for (let i = 0; i < 30 && player.pos.y > y + 1.01; i++) physicsStep(1 / 60); // 落到板面
      stepRs(15);
      const plateOn = getBlock(bx, y + 1, bz) !== PLATE_STONE && rsSourcePower(getBlock(bx, y + 1, bz)) > 0;
      const wireLit = getBlock(bx, y - 1, bz) === RS_WIRE_END;
      // —— 玩家离开 → 板 OFF → 线灭 ——
      player.pos.set(px0, py0, pz0); player.vel.set(0, 0, 0); player.onGround = false;
      stepRs(20);
      const plateOff = getBlock(bx, y + 1, bz) === PLATE_STONE;
      const wireDark = getBlock(bx, y - 1, bz) === RS_WIRE;
      clearArea();
      // —— 探测器 3/8 部分碰撞：玩家落到 ext 顶面高度（渲染盒同高）——
      setBlock(bx, y, bz, DAYLIGHT_SENSOR);
      player.pos.set(bx + 0.5, y + 2.5, bz + 0.5); player.vel.set(0, 0, 0); player.onGround = false;
      for (let i = 0; i < 40; i++) physicsStep(1 / 60);
      const topOk = player.onGround && Math.abs(player.pos.y - (y + 0.375)) < 1e-6;
      clearArea();
      player.pos.set(px0, py0, pz0); player.vel.set(0, 0, 0); player.onGround = false;
      resetRedstoneExtRuntime(); resetRedstoneRuntime();
      log('platepower', plateOn && wireLit && plateOff && wireDark && topOk,
        `on=${plateOn} lit=${wireLit} off=${plateOff} dark=${wireDark} top3of8=${topOk} `);
    }
    // 45j. 红石 IV（D493/497）：唤魔者与恼鬼 —— 尖牙伤害 / 召唤恼鬼 / 恼鬼追击与寿命 / 图腾掉落
    {
      const bx = Math.floor(player.pos.x) + 8, bz = Math.floor(player.pos.z);
      const wasCreative = creative;
      _setCreative(false); // 尖牙伤害需要生存口径
      resetHurtInvul();
      const hp0 = player.health;
      const ev = spawnMobAt(bx, bz, 'evoker');
      ev.pos.set(bx + 0.5, heightAt(bx, bz) + 1.02, bz + 0.5);
      // 直调 updateMobs（真实循环受暂停门影响）：大步长 dt=0.1，等第一次施法（3.5s 节拍 + 0.7s 前摇）
      for (let i = 0; i < 45; i++) { updateMobs(0.1); await waitFrames(1); }
      const fangOk = player.health < hp0;
      for (let i = 0; i < 45; i++) { updateMobs(0.1); await waitFrames(1); }
      const vexes = mobs.filter(o => o.type === 'vex' && o.dying === undefined);
      const summonOk = vexes.length >= 1;
      const chaseOk = vexes.some(v => Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z) < 6); // 恼鬼已逼近
      // 寿命：缩短到 0.2s → 自毁
      for (const v of vexes) v.despawnT = 0.2;
      for (let i = 0; i < 5; i++) { updateMobs(0.1); await waitFrames(1); }
      const lifeOk = !mobs.some(o => o.type === 'vex' && o.dying === undefined);
      // 图腾掉落：击杀唤魔者 → 掉落物含不死图腾
      killMob(ev);
      // 掉落物断言走 mobrules 契约；此处验证实体已移除（死亡动画 0.9s + 余量）
      for (let i = 0; i < 12; i++) { updateMobs(0.1); await waitFrames(1); }
      const evGone = !mobs.includes(ev); // 袭击系统可能另生成唤魔者——只断言本实体被移除
      for (let i = mobs.length - 1; i >= 0; i--) if (mobs[i].type === 'vex' || mobs[i].type === 'evoker') { scene.remove(mobs[i].group); mobs.splice(i, 1); } // 清理本测试与袭击系统的唤魔者/恼鬼
      _setCreative(wasCreative);
      log('evoker', fangOk && summonOk && chaseOk && lifeOk && evGone,
        `fang=${fangOk} summon=${summonOk} chase=${chaseOk} life=${lifeOk} evGone=${evGone}`);
    }
    // 45k. 红石 IV（D509）：鱼类 —— 生成/注册/血量（水域集成受区块释放竞态干扰，候选见日志）
    {
      const bx = Math.floor(player.pos.x) + 20, bz = Math.floor(player.pos.z) + 30;
      const cod = spawnMobAt(bx, bz, 'cod');
      const puff = spawnMobAt(bx + 2, bz + 2, 'pufferfish');
      const salmon = spawnMobAt(bx + 4, bz + 4, 'salmon');
      const tropical = spawnMobAt(bx + 6, bz + 6, 'tropicalfish');
      const spawnOk = mobs.includes(cod) && mobs.includes(puff) && mobs.includes(salmon) && mobs.includes(tropical);
      const hpOk = cod.health === 3 && puff.health === 3 && salmon.health === 3 && tropical.health === 3;
      disposeMob(cod); disposeMob(puff); disposeMob(salmon); disposeMob(tropical);
      for (const m of [cod, puff, salmon, tropical]) { const i = mobs.indexOf(m); if (i >= 0) mobs.splice(i, 1); }
      log('aqua', spawnOk && hpOk,
        `spawn=${spawnOk} hp=${hpOk}`);
    }
    // 45l. R18（D532）：紫水晶晶洞 —— stampWorldgenExt 确定性重放 + 开采掉 4 碎片
    {
      const bx = Math.floor(player.pos.x) + 24, bz = Math.floor(player.pos.z) + 44;
      const gy = heightAt(bx, bz), y = gy + 1;
      // 第0波：紫水晶块为 EXT_GRID 整格方块——setBlock 落 u16 数据区主通道（网格/光照/AO
      // 原生生效），不再人工写旁表。验证：放置 → 数据区 ID、开采掉落、移除归零。
      const c = getChunk(bx >> 4, bz >> 4);
      const gi = (bx & 15) + (bz & 15) * 16 + y * 256;
      setBlock(bx, y, bz, AMETHYST_BLOCK);
      const placedOk = c.data?.[gi] === AMETHYST_BLOCK;
      // 挖掉它（interaction 路径外的简化：直接走 setBlock AIR → 数据区归零 + 掉落由 blockLoot）
      const dropOk = B_DROP_CHECK();
      function B_DROP_CHECK(): boolean {
        const loot = blockLoot(AMETHYST_BLOCK, null, () => 0.5);
        return loot.length === 1 && loot[0].type === IT_AMETHYST_SHARD && loot[0].count === 4;
      }
      setBlock(bx, y, bz, AIR);
      const extGone = c.data?.[gi] === 0;
      // R92：生态/试炼后处理可能在本区块写 ext 旁表（可可果等），旧断言「ext 恒为空」已过期。
      // 改为确定性幂等守卫：连续两次 stampWorldgenExt 的旁表快照逐项一致。
      stampWorldgenExt(c);
      const extSnapshot = JSON.stringify([...(c.ext ?? new Map())]);
      stampWorldgenExt(c);
      const stampSafe = JSON.stringify([...(c.ext ?? new Map())]) === extSnapshot;
      log('amethyst', placedOk && dropOk && extGone && stampSafe,
        `placed=${placedOk} drop=${dropOk} extGone=${extGone} stampSafe=${stampSafe}`);
    }
    // 45c. 不死图腾（R19 D558）：致命伤害消耗图腾 → 1 点生命 + 再生/吸收/抗火
    {
      const prev = slots.slice(), prevSel = selIdx, prevHealth = player.health;
      for (let i = 0; i < 9; i++) slots[i] = null;
      clearEffects();
      slots[0] = { type: IT_TOTEM, count: 1 };
      player.health = 1;
      resetHurtInvul();
      damage(20, 'causeFall');
      const savedOk = player.health === 1 && slots[0] === null;
      const effOk = effectRemaining('regeneration') > 40 && effectRemaining('fireres') > 30
        && effectAmp('regeneration') === 1 && effectRemaining('absorption') > 0;
      // 第二枚图腾：数量 2 → 只消耗 1 枚
      slots[0] = { type: IT_TOTEM, count: 2 };
      player.health = 1;
      resetHurtInvul();
      damage(20, 'causeFall');
      const stackOk = slots[0] !== null && slots[0]!.count === 1 && player.health === 1;
      // 无图腾时不拦截（这里只验「图腾不在快捷栏 → 不走图腾分支」，用一格空格代替真实死亡）
      clearEffects();
      for (let i = 0; i < 9; i++) slots[i] = null;
      player.health = prevHealth;
      for (let i = 0; i < 9; i++) slots[i] = prev[i];
      selectSlot(prevSel); updateHotbar(); updateHeld();
      log('totem', savedOk && effOk && stackOk, `saved=${savedOk} effects=${effOk} stack=${stackOk}`);
    }
    // 44. 难度分级（Day10）：切换生效、和平禁止敌对生成、困难僵尸伤害 4.5。
    {
      setDifficulty(DIFF_EASY);
      const easyOk = mobMeleeDamage('zombie') === 2.5 && hostileSpawnAllowed();
      setDifficulty(DIFF_PEACEFUL);
      const peaceOk = !hostileSpawnAllowed() && mobMeleeDamage('zombie') === 2.5;
      setDifficulty(DIFF_HARD);
      const hardOk = mobMeleeDamage('zombie') === 4.5;
      setDifficulty(DIFF_NORMAL);
      log('difficulty', easyOk && peaceOk && hardOk && !hostileSpawnAllowed(DIFF_PEACEFUL), `easy=${easyOk} peaceful=${peaceOk} hard=${hardOk}`);
    }
    // 45. 红石 I（Day11）：拉杆 → 线 → 灯点亮（15 级方块光）；反相器（火把依附方块被充能 → 熄灭）；
    //     石质按钮按下 1s 后自动弹起；破坏支撑方块 → 上方元件连带消失。
    {
      const bx = Math.floor(player.pos.x) + 13, bz = Math.floor(player.pos.z) + 9;
      const gy = heightAt(bx, bz), y = gy + 1;
      resetRedstoneRuntime();
      setBlock(bx, y, bz, LEVER);
      for (let i = 1; i <= 3; i++) setBlock(bx + i, y, bz, RS_WIRE);
      setBlock(bx + 4, y, bz, RS_LAMP);
      // 反相器：石头支撑在线的侧面、火把站在石头上（火把与线不相邻 → 不直接给线供电）
      setBlock(bx + 2, y, bz + 1, STONE);
      setBlock(bx + 2, y + 1, bz + 1, RS_TORCH);
      const step = (n = 4) => { for (let i = 0; i < n; i++) updateRedstone(1 / 60); };
      step();
      const idleOk = getBlock(bx + 4, y, bz) === RS_LAMP && getBlock(bx + 2, y + 1, bz + 1) === RS_TORCH;
      const toggled = toggleLever(bx, y, bz);
      step(8);
      const litOk = getBlock(bx + 4, y, bz) === RS_LAMP_LIT;
      const lampLight = getLightRaw(bx + 4, y, bz) & 15;
      const inverterOk = getBlock(bx + 2, y + 1, bz + 1) === RS_TORCH_OFF;
      toggleLever(bx, y, bz);
      step(8); // 官方灯熄灭有 0.2s 延迟（D97）——多转几帧让延迟到期
      step(12);
      const darkOk = getBlock(bx + 4, y, bz) === RS_LAMP && getBlock(bx + 2, y + 1, bz + 1) === RS_TORCH;
      // 石质按钮：按下 → 相邻灯亮；1.17s 后自动弹起 → 灯灭（官方 1s）
      setBlock(bx + 4, y, bz, AIR);
      setBlock(bx + 5, y, bz, BUTTON_STONE);
      setBlock(bx + 5, y, bz + 1, RS_LAMP);
      step();
      pressButton(bx + 5, y, bz);
      step(4);
      const pressOk = getBlock(bx + 5, y, bz) === BUTTON_STONE_ON && getBlock(bx + 5, y, bz + 1) === RS_LAMP_LIT;
      for (let i = 0; i < 70; i++) updateRedstone(1 / 60);
      const releaseOk = getBlock(bx + 5, y, bz) === BUTTON_STONE && getBlock(bx + 5, y, bz + 1) === RS_LAMP;
      // 破坏支撑：石头被挖 → 上方火把连带消失（world.setBlock 依附规则）
      setBlock(bx + 2, y, bz + 1, AIR);
      const cascadeOk = getBlock(bx + 2, y + 1, bz + 1) === AIR;
      for (const [cx, cy, cz] of [[bx, y, bz], [bx + 1, y, bz], [bx + 2, y, bz], [bx + 3, y, bz],
        [bx + 4, y, bz], [bx + 5, y, bz], [bx + 5, y, bz + 1]] as const) setBlock(cx, cy, cz, AIR);
      resetRedstoneRuntime();
      log('redstone', idleOk && toggled && litOk && lampLight >= 14 && inverterOk && darkOk && pressOk && releaseOk && cascadeOk,
        `idle=${idleOk} toggle=${toggled} lit=${litOk} light=${lampLight} inv=${inverterOk} dark=${darkOk} press=${pressOk} release=${releaseOk} cascade=${cascadeOk} net=${redstoneStats.updates}`);
    }
    // 46. 村民交易（Day13）：职业/交易表确定性、卖出换绿宝石、次数递减、关闭面板。
    {
      resetTrading();
      const seed = 0; // professionOf(0) = farmer（0 % 3）
      tradingOpenForTest(seed);
      const st = tradingState();
      const idx = st.trades.findIndex(t => t.kind === 'sell');
      const ok0 = st.open && st.profession === 'farmer' && idx >= 0;
      const t = st.trades[idx];
      addItems(t.give.type, t.give.count);
      const emBefore = countItem(slots, IT_EMERALD);
      tradingExecute(idx);
      const st2 = tradingState();
      const emAfter = countItem(slots, IT_EMERALD);
      const paidOk = emAfter === emBefore + t.want.count && st2.trades[idx].usesLeft === t.usesLeft - 1;
      // 同种子再开一次 → 交易表完全一致（确定性）
      closeTrading();
      tradingOpenForTest(seed);
      // 只比对交易定义（kind/give/want/book）；usesLeft 与 can 是会话状态，交易后本就不同
      const defOf = (ts: ReturnType<typeof tradingState>) => JSON.stringify(ts.trades.map(x => ({ kind: x.kind, base: x.baseGive, give2: x.give2, want: x.want, book: x.book })));
      const same = defOf(tradingState()) === defOf(st);
      closeTrading();
      resetTrading();
      log('trading', ok0 && paidOk && same && !tradingState().open,
        `open=${ok0} paid=${paidOk} (${emBefore}->${emAfter}) same=${same} prof=${st.profession}`);
    }
    // 46b. 村民交易 II（D61）：学徒级锁定 → 交易攒经验 → 升级解锁 → 经验随存档往返 → 每日补货
    {
      resetTrading(); resetVillagerXp();
      const seed = 0; // farmer
      for (let i = 0; i < 9; i++) slots[i] = null; // 隔离：前面用例可能占满快捷栏
      tradingOpenForTest(seed);
      let st = tradingState();
      const apprIdx = st.trades.findIndex(t => t.level === 1);
      const lockedOk = apprIdx >= 0 && st.trades[apprIdx].locked === true && st.level === 0 && st.xp === 0;
      tradingExecute(apprIdx); // 锁定条目不能成交
      const stillLocked = tradingState().level === 0 && tradingState().trades[apprIdx].usesLeft === st.trades[apprIdx].usesLeft;
      // 新手级卖出交易 5 次（每次 2 XP）→ 10 XP → 学徒
      const sellIdx = st.trades.findIndex(t => t.level === 0 && t.kind === 'sell');
      const cost = st.trades[sellIdx].give;
      addItems(cost.type, cost.count * 8); // 需求抬价：5 次成本 20+21+22+23+25
      for (let i = 0; i < 5; i++) tradingExecute(sellIdx);
      st = tradingState();
      const leveled = st.level === 1 && st.xp === 10 && st.trades[apprIdx].locked === false && st.xpToNext === 60;
      // 存档往返（tradeXp 钩子）
      const ser = globalThis.__tradeXpSerializer?.();
      const serOk = Array.isArray(ser) && ser.length === 1 && ser[0][0] === seed && ser[0][1] === 10;
      resetVillagerXp();
      const cleared = globalThis.__tradeXpSerializer?.() === undefined;
      globalThis.__tradeXpRestorer?.(ser);
      tradingOpenForTest(seed);
      const restored = tradingState().level === 1 && tradingState().xp === 10;
      closeTrading();
      // 每日补货：用尽一条交易的次数 → 推进世界日 → 次数补满
      const d0 = dayCount;
      _setDayCount(d0 + 1);
      tradingRestockCheck();
      tradingOpenForTest(seed);
      const restocked = tradingState().trades[sellIdx].usesLeft === st.trades[sellIdx].usesLeft + 5;
      closeTrading();
      _setDayCount(d0);
      resetTrading(); resetVillagerXp();
      log('trading-level', lockedOk && stillLocked && leveled && serOk && cleared && restored && restocked,
        `locked=${lockedOk} still=${stillLocked} lv=${st.level} xp=${st.xp} ser=${serOk} cleared=${cleared} restored=${restored} restock=${restocked}`);
    }
    // 46c. 酿造台（D62）：燃料在开始消耗、20s 出瓶、无效配方不消耗、存档往返、破坏散落。
    {
      resetBrews();
      const bx = Math.floor(player.pos.x) + 9, bz = Math.floor(player.pos.z) - 7;
      const y = heightAt(bx, bz) + 1;
      setBlock(bx, y, bz, BREWING_STAND);
      const st = getBrew(bx, y, bz);
      st.b[0] = { type: IT_WATER_BOTTLE, count: 1 };
      st.b[1] = { type: IT_WATER_BOTTLE, count: 1 };
      st.i = { type: IT_NETHER_WART, count: 3 };
      st.f = { type: IT_BLAZE_POWDER, count: 1 };
      updateBrews(19.5);
      const midOk = st.prog > 19 && st.b[0].type === IT_WATER_BOTTLE && st.uses === 20 && st.f === null;
      updateBrews(0.6);
      const brewedOk = st.b[0].type === IT_POTION_AWKWARD && st.b[1].type === IT_POTION_AWKWARD
        && st.i.count === 2 && st.uses === 19;
      // 第二轮：加糖 → 速度药水；第三轮换成无效材料（粗制 + 下界疣）→ 不消耗、进度归零
      st.i = { type: IT_SUGAR, count: 1 };
      updateBrews(20.1);
      const speedOk = st.b[0].type === IT_POTION_SPEED && st.b[1].type === IT_POTION_SPEED && st.i === null;
      st.i = { type: IT_NETHER_WART, count: 2 };
      updateBrews(5);
      const inertOk = st.prog === 0 && st.i.count === 2 && st.uses === 18;
      // 第四轮：红石粉延长（速度 → 长效 8:00）；第五轮长效 + 荧石粉 → 互斥，无反应、材料不消耗
      st.i = { type: IT_REDSTONE, count: 2 };
      updateBrews(20.1);
      const extOk = st.b[0].type === IT_POTION_SPEED_EXT && st.b[1].type === IT_POTION_SPEED_EXT && st.i.count === 1;
      st.i = { type: IT_GLOWSTONE_DUST, count: 1 };
      updateBrews(5);
      const mutexOk = st.prog === 0 && st.i.count === 1 && st.b[0].type === IT_POTION_SPEED_EXT && st.uses === 17;
      // 面板：打开后状态可读（3 瓶位 / 材料 / 燃料）
      brewOpenForTest(bx, y, bz);
      const snap = brewStateSnapshot(bx, y, bz);
      const uiOk = snap.bottles.length === 3 && snap.bottles[0]?.type === IT_POTION_SPEED_EXT && snap.ing?.count === 1;
      closeBrewing();
      // 存档往返（brews 钩子）
      const ser = globalThis.__brewSerializer?.();
      const serOk = !!ser && Array.isArray(ser[bx + ',' + y + ',' + bz]) && (ser[bx + ',' + y + ',' + bz] as unknown[]).length === 7;
      resetBrews();
      globalThis.__brewRestorer?.(ser);
      const restored = brewStateSnapshot(bx, y, bz);
      const restoreOk = restored.bottles[0]?.type === IT_POTION_SPEED_EXT && restored.uses === 17 && restored.ing?.count === 1;
      // 破坏：内容物散落（掉落物数量 = 瓶 2 + 材料 2）
      const dropsBefore = projectileCount();
      setBlock(bx, y, bz, AIR);
      log('brew', midOk && brewedOk && speedOk && inertOk && extOk && mutexOk && uiOk && serOk && restoreOk,
        `mid=${midOk} brewed=${brewedOk} speed=${speedOk} inert=${inertOk} ext=${extOk} mutex=${mutexOk} ui=${uiOk} ser=${serOk} restore=${restoreOk} drops=${dropsBefore}`);
      resetBrews();
    }
    // 46d. 游泳寻岸（D62）：水中生物朝最近岸边游（8 方向环扫）+ 岸上不触发。
    {
      const bx = Math.floor(player.pos.x) - 11, bz = Math.floor(player.pos.z) - 9;
      const gy = heightAt(bx, bz);
      const y = gy + 1;
      for (let dx = -2; dx <= 4; dx++) for (let dz = -1; dz <= 1; dz++) {
        setBlock(bx + dx, y - 1, bz + dz, STONE);
        setBlock(bx + dx, y, bz + dz, AIR);
        setBlock(bx + dx, y + 1, bz + dz, AIR);
      }
      // 3×3 水坑，四周留石岸：从最左列中心看，-x 岸 1 格、+x 岸 3 格、南北岸 2 格
      for (let dx = 0; dx <= 2; dx++) for (let dz = 0; dz <= 2; dz++) setBlock(bx + dx, y, bz + dz, WATER);
      const yaw = findShoreYaw(bx + 0.5, y, bz + 1.5);
      const dirX = yaw === undefined ? 0 : -Math.sin(yaw);
      const dirZ = yaw === undefined ? 1 : -Math.cos(yaw);
      const shoreOk = yaw !== undefined && dirX < -0.9 && Math.abs(dirZ) < 0.1;
      const dryOk = findShoreYaw(bx - 2 + 0.5, y, bz + 1.5) === undefined; // 岸上（脚下不是水）不寻岸
      log('swim', shoreOk && dryOk, `yaw=${yaw === undefined ? 'none' : yaw.toFixed(3)} dx=${dirX.toFixed(2)} dry=${dryOk}`);
      for (let dx = -2; dx <= 4; dx++) for (let dz = -1; dz <= 1; dz++) {
        setBlock(bx + dx, y, bz + dz, AIR);
        setBlock(bx + dx, y + 1, bz + dz, AIR);
      }
    }
    // 46e. 交易 III（D62）：五级全开、需求抬价、成交给玩家经验。
    {
      resetTrading(); resetVillagerXp();
      const seed = 0; // farmer
      setVillagerXp(seed, 250); // 大师
      tradingOpenForTest(seed);
      const st = tradingState();
      const levels = new Set(st.trades.map(t => t.level));
      const allOpen = st.level === 4 && [0, 1, 2, 3, 4].every(lv => levels.has(lv)) && st.trades.every(t => !t.locked);
      const sellIdx = st.trades.findIndex(t => t.level === 0 && t.kind === 'sell');
      const base = st.trades[sellIdx].baseGive.count;
      for (let i = 0; i < 9; i++) slots[i] = null; // 隔离：前面用例可能占满快捷栏
      addItems(st.trades[sellIdx].give.type, base * 6);
      const xpBefore = xpTotal;
      tradingExecute(sellIdx);
      const st2 = tradingState();
      const priceUp = st2.trades[sellIdx].demand === 1 && st2.trades[sellIdx].give.count >= base;
      const xpOk = xpTotal > xpBefore;
      tradingExecute(sellIdx);
      const st3 = tradingState();
      const priceUp2 = st3.trades[sellIdx].demand === 2
        && st3.trades[sellIdx].give.count >= st2.trades[sellIdx].give.count;
      closeTrading();
      resetTrading(); resetVillagerXp();
      log('trade-tiers', allOpen && priceUp && priceUp2 && xpOk,
        `lv=${st.level} levels=${[...levels].join('/')} demand=${st3.trades[sellIdx].demand} price=${st3.trades[sellIdx].give.count}/${base} xp=${xpBefore}->${xpTotal}`);
    }
    // 46f. 盾牌（D63）：格挡全额减免近战/箭并磨盾耐久（伤害值），放下后照常受伤，耐久归零断盾。
    {
      const prevSel = selIdx;
      slots[0] = { type: IT_SHIELD, count: 1, dur: 336 };
      selectSlot(0);
      player.health = 20;
      resetHurtInvul();
      _setShieldBlockT(0.3); // 越过 0.25s 起手延迟
      _setShieldBlocking(true);
      damage(5, 'causeZombie');
      const blocked = player.health === 20 && !!slots[0] && slots[0].dur === 331;
      _setShieldBlocking(false);
      resetHurtInvul();
      damage(2, 'causeZombie');
      const unblocked = player.health === 18;
      slots[0] = { type: IT_SHIELD, count: 1, dur: 2 };
      resetHurtInvul();
      _setShieldBlockT(0.3);
      _setShieldBlocking(true);
      damage(5, 'causeArrow');
      const broke = slots[0] === null;
      _setShieldBlocking(false);
      player.health = 20;
      slots[0] = null;
      selectSlot(prevSel);
      log('shield', blocked && unblocked && broke, `blocked=${blocked} unblocked=${unblocked} broke=${broke}`);
    }
    // 46g. 效果 HUD（D86）：添加效果 → effectRow 图标显示；clear → 隐藏。
    {
      clearEffects();
      addEffect('poison', 30, 0);
      updateEffects(0.001);
      updateStatusUI();
      const row = document.getElementById('effectRow');
      const visAdd = !!row && row.children.length >= 1 && (row.children[0] as HTMLElement).style.display !== 'none';
      clearEffects();
      updateStatusUI();
      const visClear = !!row && row.children.length >= 1 && (row.children[0] as HTMLElement).style.display === 'none';
      log('effecthud', visAdd && visClear, `add=${visAdd} clear=${visClear} n=${row?.children.length ?? 0}`);
    }
    // 46h. 命令 II（D87）：/seed /effect（含 clear 与非法 id）/sethome /home /summon。
    {
      const seedOk = executeCommand('/seed').ok;
      clearEffects();
      const effOk = executeCommand('/effect poison 30').ok && effectRemaining('poison') > 0;
      const effBad = !executeCommand('/effect fly 30').ok;
      const clearOk = executeCommand('/effect clear').ok && effectRemaining('poison') === 0;
      const x0 = player.pos.x, z0 = player.pos.z;
      const setOk = executeCommand('/sethome').ok;
      player.pos.x = x0 + 50; player.pos.z = z0 + 50;
      const homeOk = executeCommand('/home').ok && Math.abs(player.pos.x - x0) < 0.1;
      const mobsBefore = mobs.length;
      const sumOk = executeCommand('/summon cow').ok && mobs.length === mobsBefore + 1;
      const sumBad = !executeCommand('/summon dragon').ok;
      if (mobs.length > mobsBefore) mobs.pop();
      // D103：家点随存档（序列化 → 清空 → 恢复）、/gamerule 落档、Tab 补全
      const homeSer = globalThis.__homeSerializer?.();
      const homeSerOk = Array.isArray(homeSer) && Math.abs(homeSer[0] - x0) < 0.1 && Math.abs(homeSer[2] - z0) < 0.1;
      globalThis.__homeRestorer?.(null);
      const homeCleared = !executeCommand('/home').ok;
      globalThis.__homeRestorer?.(homeSer);
      const homeRestored = executeCommand('/home').ok;
      const grOk = executeCommand('/gamerule keepInventory false').ok && gameRules.keepInventory === false;
      executeCommand('/gamerule keepInventory true');
      const tabOk = completeCommand('/gamemode c') === '/gamemode creative';
      log('command2', seedOk && effOk && effBad && clearOk && setOk && homeOk && sumOk && sumBad
        && homeSerOk && homeCleared && homeRestored && grOk && tabOk,
        `seed=${seedOk} eff=${effOk} bad=${effBad} clr=${clearOk} home=${homeOk} sum=${sumOk} bad=${sumBad}`
        + ` ser=${homeSerOk} clr=${homeCleared} restore=${homeRestored} rule=${grOk} tab=${tabOk}`);
    }
    // 46i. 奶桶（D73）：饮用 1.6s 清除全部效果并返还空桶。
    {
      const prevSel = selIdx;
      clearEffects();
      addEffect('poison', 30, 0);
      slots[0] = { type: IT_MILK_BUCKET, count: 1 };
      selectSlot(0);
      _setMouseR(true);
      for (let i = 0; i < 20; i++) updateInteraction(0.1); // 累计 2.0s ≥ 1.6s
      _setMouseR(false); updateInteraction(0.1);
      const cleared = effectRemaining('poison') === 0;
      const bucket = slots.some(s => s?.type === IT_BUCKET);
      slots[0] = null; updateHotbar(); selectSlot(prevSel);
      log('milk', cleared && bucket, `cleared=${cleared} bucket=${bucket}`);
    }
    // 46j. 六种新生物（D68–73）：驯服/坐下/拴绳/铁傀儡构造/猫阻止开箱。
    {
      const bx = Math.floor(player.pos.x) + 8, bz = Math.floor(player.pos.z) + 8;
      const gy = heightAt(bx, bz);
      for (let dx = -2; dx <= 5; dx++) for (let dz = -2; dz <= 2; dz++) {
        setBlock(bx + dx, gy, bz + dz, STONE);
        for (let dy = 1; dy <= 4; dy++) setBlock(bx + dx, gy + dy, bz + dz, AIR);
      }
      const before = mobs.length;
      const wolf = spawnMobAt(bx, bz, 'wolf');
      const wildOk = wolf.hostile === true && wolf.health === 8;
      const tamed = applyTameWolf(wolf, () => 0);
      const tameOk = tamed === 'tamed' && wolf.tame === true && wolf.hostile === false
        && wolf.health === 40 && wolf.collar?.visible === true;
      const sitOk = togglePetSit(wolf) && wolf.sitting === true;
      const standOk = togglePetSit(wolf) && wolf.sitting === false;
      const leashOk = leashMob(wolf) && wolf.leashed === true;
      unleashMob(wolf);
      const unleashOk = !wolf.leashed;
      const cat = spawnMobAt(bx + 1, bz, 'cat');
      const catOk = applyTameCat(cat, () => 0) === 'tamed' && cat.tame === true && cat.health === 10;
      const spider = spawnMobAt(bx - 1, bz, 'spider');
      const spiderOk = spider.health === 16;
      // 铁傀儡：4 铁块 T 形（下躯干 + 上躯干 + 左右臂）+ 南瓜最后放
      const gx = bx + 4, gz = bz;
      setBlock(gx, gy + 1, gz, IRON_BLOCK);
      setBlock(gx, gy + 2, gz, IRON_BLOCK);
      setBlock(gx - 1, gy + 2, gz, IRON_BLOCK);
      setBlock(gx + 1, gy + 2, gz, IRON_BLOCK);
      setBlock(gx, gy + 3, gz, PUMPKIN);
      const built = trySpawnGolem(gx, gy + 3, gz);
      const golem = mobs.find(m => m.type === 'irongolem');
      const golemOk = built && !!golem && golem.health === 100
        && getBlock(gx, gy + 3, gz) === AIR && getBlock(gx, gy + 1, gz) === AIR; // 材料被消耗
      // 猫阻止开箱：坐下猫坐在箱子上方
      const cx = bx + 2, cz = bz + 1;
      setBlock(cx, gy + 1, cz, CHEST);
      cat.pos.set(cx + 0.5, gy + 2.02, cz + 0.5); // 站在箱子顶面
      togglePetSit(cat); // 坐下
      const catBlock = chestBlockedAbove(cx, gy + 1, cz);
      togglePetSit(cat); // 起身
      const catFree = !chestBlockedAbove(cx, gy + 1, cz);
      // R41 狼项圈染色：染料 → 项圈变色（base+mat 同步）→ 序列化行尾部携带 → restoreMobs 恢复
      const dyeHex = collarHexOf(IT_DYE_BLUE);
      applyCollarColor(wolf, dyeHex);
      const collarMat = wolf.collar!.material as unknown as { color: { getHexString(): string } };
      const dyeOk = wolf.collarColor === dyeHex && collarMat.color.getHexString() === dyeHex.toString(16);
      const snapC = serializeMobs();
      const rowC = snapC.find(r => Array.isArray(r) && r[0] === 'wolf') as unknown[] | undefined;
      const rowOk = !!rowC && (rowC[rowC.length - 1] as number) === dyeHex;
      restoreMobs(snapC);
      const wolf2 = mobs.find(m => m.type === 'wolf' && m.collarColor === dyeHex);
      const wolf2Mat = wolf2?.collar?.material as unknown as { color: { getHexString(): string } } | undefined;
      const restoreOk = !!wolf2 && !!wolf2Mat && wolf2Mat.color.getHexString() === dyeHex.toString(16);
      log('wolfcollar', dyeOk && rowOk && restoreOk, `dye=${dyeOk}(${collarMat.color.getHexString()}) row=${rowOk} restore=${restoreOk}`);
      while (mobs.length > before) mobs.pop();
      log('mobs3', wildOk && tameOk && sitOk && standOk && leashOk && unleashOk && catOk && spiderOk && golemOk && catBlock && catFree,
        `wild=${wildOk} tame=${tameOk} sit=${sitOk}/${standOk} leash=${leashOk}/${unleashOk} cat=${catOk} spider=${spiderOk} golem=${golemOk} chest=${catBlock}/${catFree}`);
    }
    // 34. 画（Painting）：贴墙放置（官方最大画布 4×4）、射线选中、破坏掉落、失去支撑 1 秒宽限后自动掉落
    {
      const bx = Math.floor(player.pos.x) + 9, bz = Math.floor(player.pos.z) + 12;
      // 墙要建在 5×5 邻域最高方块之上：分片页面从出生点开始时，原高度可能被树冠占住，
      // 画布只能降到 4×2，导致 “最大画布 4×4” 断言假失败。断言本身不变。
      let localTop = heightAt(bx, bz);
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const t = columnTopAt(bx + dx, bz + dz);
        if (t !== null && t > localTop) localTop = t;
      }
      const y = Math.min(H - 6, localTop + 3);
      // 5×5 实心墙（x=bx 平面），点击格取中心 (y+1, bz+1)：左右各 2 格、上下 1/2 格 → 可放 4×4
      for (let dy = -1; dy <= 3; dy++) for (let dz = -1; dz <= 3; dz++) setBlock(bx, y + dy, bz + dz, STONE);
      const before = paintingStats();
      const placed = tryPlacePainting({ x: bx, y: y + 1, z: bz + 1, fx: 1, fy: 0, fz: 0 });
      const p = paintings[0];
      // 官方：取可用空间内最大的画布 → 4×4（+X 朝向，占 x=bx+1 平面、z=bz..bz+3、y-1..y+2）
      const sizeOk = placed && !!p && p.w === 4 && p.h === 4 && p.f === 0 && p.x === bx + 1;
      const meshOk = paintingStats().count === before.count + 1 && paintingStats().meshes === paintingStats().count;
      const hit = pickPainting(bx + 2.5, y + 1, bz + 1.5, -1, 0, 0, 5);
      const pickOk = !!p && hit === p;
      const dropsBefore = fxPoolStats().drops;
      if (p) breakPainting(p);
      const gone = paintings.length === before.count;
      const dropped = fxPoolStats().drops === dropsBefore + 1;
      // 失去支撑：重放一张后挖掉背墙 → 官方 20 game ticks（1 秒）宽限内补回则保留，超过则掉落
      const placed2 = tryPlacePainting({ x: bx, y: y + 1, z: bz + 1, fx: 1, fy: 0, fz: 0 });
      setBlock(bx, y, bz + 1, AIR);              // 挖掉背墙
      updatePaintings(0.5);                      // 第一次校验：进入 1 秒宽限
      const survived = placed2 && paintings.length === before.count + 1;
      setBlock(bx, y, bz + 1, STONE);            // 宽限期内补回支撑
      updatePaintings(0.5);
      const kept = survived && paintings.length === before.count + 1;
      setBlock(bx, y, bz + 1, AIR);              // 再次挖掉 → 宽限重新计时
      updatePaintings(0.5);
      updatePaintings(0.5);                      // 累计满 1 秒 → 掉落
      const popped = kept && paintings.length === before.count;
      while (paintings.length) breakPainting(paintings[0]!, false);
      for (let dy = -1; dy <= 3; dy++) for (let dz = -1; dz <= 3; dz++) setBlock(bx, y + dy, bz + dz, AIR);
      log('painting', sizeOk && meshOk && pickOk && gone && dropped && survived && kept && popped,
        `placed=${placed} size=${p?.w}x${p?.h} f=${p?.f} mesh=${meshOk} pick=${pickOk} gone=${gone} drop=${dropped} grace=${survived} kept=${kept} popped=${popped}`);
    }
    // 34b. 展示框旋转（R9-D）：8 档回绕、序列化、空框不旋转、取出清零
    {
      const bx = Math.floor(player.pos.x) + 12, bz = Math.floor(player.pos.z) + 12;
      const y = heightAt(bx, bz) + 1;
      setBlock(bx, y, bz, STONE);
      setBlock(bx, y + 1, bz, ITEM_FRAME);
      const k = bx + ',' + (y + 1) + ',' + bz;
      const emptyRot = rotateFrame(bx, y + 1, bz) === false; // 空框不旋转
      setFrameItem(bx, y + 1, bz, IT_APPLE);
      const inserted = frameItem(bx, y + 1, bz) === IT_APPLE;
      rotateFrame(bx, y + 1, bz); rotateFrame(bx, y + 1, bz); rotateFrame(bx, y + 1, bz);
      const rot3 = frameRotation(bx, y + 1, bz) === 3;
      const ser = (globalThis as unknown as { __frameRotSerializer?: () => Record<string, number> }).__frameRotSerializer?.() ?? {};
      const serOk = ser[k] === 3;
      for (let i = 0; i < 5; i++) rotateFrame(bx, y + 1, bz); // 3 + 5 = 8 → 回绕 0
      const wrapped = frameRotation(bx, y + 1, bz) === 0;
      setFrameItem(bx, y + 1, bz, 0);
      const cleared = frameRotation(bx, y + 1, bz) === 0 && frameItem(bx, y + 1, bz) === 0;
      setBlock(bx, y + 1, bz, AIR); setBlock(bx, y, bz, AIR);
      log('frame-rotate', emptyRot && inserted && rot3 && serOk && wrapped && cleared,
        `rot3=${rot3} ser=${serOk} wrap=${wrapped} clear=${cleared}`);
    }
    // 34c. 变体生物（R9-F）：husk/stray/drowned 生成、敌对、血量、模型染色、立即清理
    {
      const bx = Math.floor(player.pos.x) + 14, bz = Math.floor(player.pos.z) + 14;
      const hk = spawnMobAt(bx, bz, 'husk');
      const st = spawnMobAt(bx + 2, bz, 'stray');
      const dw = spawnMobAt(bx + 4, bz, 'drowned');
      const okSpawn = hk.hostile && st.hostile && dw.hostile
        && hk.health === 12 && st.health === 8 && dw.health === 12;
      const tinted = hk.mats.length > 0 && st.mats.length > 0 && dw.mats.length > 0;
      const gd = spawnMobAt(bx + 6, bz, 'guardian'); // R10-B D287 官方 Guardian
      const gdOk = gd.hostile && gd.health === 18;
      killMob(gd);
      const fx2 = spawnMobAt(bx + 8, bz, 'fox'); // R10-F D297 狐狸（被动、10 HP）
      const bm2 = spawnMobAt(bx + 10, bz, 'bee'); // R10-G D299 蜜蜂（被动、10 HP）
      const fbOk = !fx2.hostile && fx2.health === 10 && !bm2.hostile && bm2.health === 10;
      killMob(fx2); killMob(bm2);
      // 34d. 史莱姆（R12-A）：大体 16 HP → 死亡分裂 2 中体（8 HP）→ 清场
      {
        const sl = spawnMobAt(bx + 12, bz, 'slime');
        sl.slimeSize = 4;
        sl.health = 16;
        const slOk = sl.hostile && sl.health === 16;
        killMob(sl);
        updateMobs(1.1); // 走完死亡动画 → 掉落/分裂段
        const mid = mobs.filter(m => m.type === 'slime' && (m.slimeSize ?? 4) === 2);
        const splitOk = mid.length === 2 && mid.every(m => m.health === 8);
        for (const mm2 of mid) killMob(mm2);
        updateMobs(1.1);
        for (const tiny of mobs.filter(m => m.type === 'slime')) killMob(tiny);
        log('mobs-slime', slOk && splitOk, `hostile16=${slOk} split=${mid.length}x8`);
      }
      // 34e. 马（R86 属性口径）：生命/速度/跳跃区间、驯服后才能装鞍骑乘；羊驼/骆驼/鹦鹉/豹猫生成
      {
        const h = spawnMobAt(bx + 14, bz, 'horse');
        const st = h.horseStats;
        const statOk = !!st && st.hp >= 15 && st.hp <= 30 && st.speed >= 4.86 && st.speed <= 14.57
          && st.jump >= 1.153 && st.jump <= 5.9197;
        const okSpawn = !h.hostile && h.health >= 15 && h.health <= 30 && !h.saddled && !h.tame && statOk;
        const llama = spawnMobAt(bx + 24, bz, 'llama');
        const camel = spawnMobAt(bx + 26, bz, 'camel');
        const parrot = spawnMobAt(bx + 28, bz, 'parrot');
        const ocelot = spawnMobAt(bx + 30, bz, 'ocelot');
        const r86Ok = camel.tame === true && camel.health === 32 && parrot.health === 6 && ocelot.health === 10
          && (llama.strength ?? 0) >= 1 && (llama.strength ?? 0) <= 5 && llama.health >= 15 && llama.health <= 30;
        h.tame = true; h.saddled = true;
        const mounted = mountMob(h);
        const ridingOk = mounted && (globalThis as { __mcRiding?: () => unknown }).__mcRiding?.() === h;
        dismountMob();
        const disOk = !h.ridden;
        killMob(h); killMob(llama); killMob(camel); killMob(parrot); killMob(ocelot);
        const as2 = spawnMobAt(bx + 20, bz, 'armorstand'); // R14-A 盔甲架（静态、10 HP）
        const wn = spawnMobAt(bx + 22, bz, 'wanderer', { x: bx + 22, z: bz }); // R14-B 流浪商人（12 HP、交易种子固定）
        wn.tradeSeed = 12345;
        const aswnOk = !as2.hostile && as2.health === 10 && !wn.hostile && wn.health === 12 && wn.tradeSeed === 12345;
        killMob(as2); killMob(wn);
        const vd = spawnMobAt(bx + 16, bz, 'vindicator'); // R13-B 卫道士（24 HP 敌对）
        const pb = spawnMobAt(bx + 18, bz, 'polar_bear'); // R13-C 北极熊（R80 口径统一：polar_bear 30 HP 被动）
        const vpbOk = vd.hostile && vd.health === 24 && !pb.hostile && pb.health === 30;
        killMob(vd); killMob(pb);
        log('mobs-horse', okSpawn && r86Ok && ridingOk && disOk && vpbOk && aswnOk, `spawn=${okSpawn} r86=${r86Ok} mount=${mounted} dismount=${disOk} vd/pb=${vpbOk} as/wn=${aswnOk}`);
      }
      killMob(hk); killMob(st); killMob(dw);
      log('mobs-variants', okSpawn && tinted && gdOk && fbOk, `husk=${hk.health} stray=${st.health} drowned=${dw.health} guardian=${gd.health} fox/bee=${fbOk} hostile=${okSpawn && gdOk}`);
    }
    // 35. 铁傀儡：铁锭修复 +25 HP（官方 Iron Golem），满血不消耗；受损档位压暗
    {
      const gx = Math.floor(player.pos.x) + 6, gz = Math.floor(player.pos.z) - 6;
      const g = spawnMobAt(gx, gz, 'irongolem');
      g.health = 40;
      updateMobs(0.016); // 进入 AI 分支 → 计算裂纹档位
      const cracked = (g.crackStage ?? 0) > 0;
      const healed = repairGolem(g) && g.health === 65;
      const healed2 = repairGolem(g) && g.health === 90;
      const healed3 = repairGolem(g) && g.health === 100;
      const fullRefused = repairGolem(g) === false && g.health === 100;
      const i = mobs.indexOf(g);
      if (i >= 0) { scene.remove(g.group); mobs.splice(i, 1); }
      log('golem-repair', cracked && healed && healed2 && healed3 && fullRefused,
        `crack=${cracked} 40->65=${healed} ->90=${healed2} ->100=${healed3} fullRefused=${fullRefused}`);
    }
    // 36. 幻翼失眠计时：连续 3 游戏日未睡才允许生成；睡眠清零；蜘蛛按有效光照中立
    {
      const prevRnd = Math.random;
      const prevTime = dayTime;
      _setDayTime(18000); // 夜晚
      _setRestT(0);
      const early = phantomSpawnAllowed(restT, 18000, true) === false;
      _setRestT(7200);
      const late = phantomSpawnAllowed(restT, 18000, true) === true;
      const dayBlocked = phantomSpawnAllowed(7200, 6000, true) === false;
      const peaceBlocked = phantomSpawnAllowed(7200, 18000, false) === false;
      const t0 = restT;
      updateMobs(0.5);
      const accrues = restT > t0;
      Math.random = () => 0.05; // 钉死随机数：满足生成概率且不引入额外分支
      for (let i = 0; i < 6 && !mobs.some(m => m.type === 'phantom'); i++) updateMobs(2.5);
      const spawned = mobs.some(m => m.type === 'phantom');
      Math.random = prevRnd;
      for (const m of mobs.filter(m => m.type === 'phantom')) {
        const i = mobs.indexOf(m);
        if (i >= 0) { scene.remove(m.group); mobs.splice(i, 1); }
      }
      _setRestT(0);
      _setDayTime(prevTime);
      log('insomnia', early && late && dayBlocked && peaceBlocked && accrues && spawned,
        `early=${early} late=${late} day=${dayBlocked} peace=${peaceBlocked} accrues=${accrues} spawned=${spawned}`);
    }
    // 37. 弩（D89/D103）：装填 1.25s（快速装填 III → 0.5s）、装填完成即保持上弦、下一次按下扣发、
    //     已装填状态跨换手/存档保持（官方）、多重射击一次 3 支
    {
      _setCreative(true);
      slots[selIdx] = { type: IT_CROSSBOW, count: 1, dur: 465 };
      slots[1] = { type: IT_ARROW, count: 16 };
      updateHeld();
      // 装填 1.0s 松手：未满 1.25s → 不发射，且进度丢弃（官方未完成装填不保留）
      const base = projectileCount();
      _setMouseR(true); updateInteraction(1.0);
      const midCharge = crossbowChargeForTest() > 0.9;
      _setMouseR(false); updateInteraction(0.05);
      const early = projectileCount() === base && crossbowChargeForTest() < 0 && !crossbowLoadedForTest() && midCharge;
      // 按住 1.4s 完成装填：不发射，但进入已装填状态
      _setMouseR(true); updateInteraction(1.4);
      const loaded = projectileCount() === base && !!crossbowLoadedForTest() && crossbowLoadedForTest()?.ammo === 1;
      _setMouseR(false); updateInteraction(0.05);
      const stillLoaded = projectileCount() === base && !!crossbowLoadedForTest();
      // 已装填状态存档往返（save.ts 经 __crossbowSerializer/__crossbowRestorer 钩子）
      const ser = (globalThis as { __crossbowSerializer?: () => unknown }).__crossbowSerializer?.();
      const serOk = Array.isArray(ser) && ser[0] === selIdx && ser[1] === 1;
      (globalThis as { __crossbowRestorer?: (v: unknown) => void }).__crossbowRestorer?.(null);
      const cleared = !crossbowLoadedForTest();
      (globalThis as { __crossbowRestorer?: (v: unknown) => void }).__crossbowRestorer?.(ser);
      const restored = !!crossbowLoadedForTest();
      // 换手再换回来：仍保持上弦（官方）
      selectSlot(1); updateInteraction(0.05);
      selectSlot(0); updateInteraction(0.05);
      const keptAcrossSwap = !!crossbowLoadedForTest();
      // 下一次按下 → 立即扣发 1 支
      _setMouseR(true); updateInteraction(0.05);
      const fired = projectileCount() === base + 1;
      _setMouseR(false); updateInteraction(0.05);
      // 快速装填 III：0.55s 完成装填
      slots[selIdx] = { type: IT_CROSSBOW, count: 1, dur: 465, ench: [ENCH_QUICK_CHARGE, 3] };
      updateHeld();
      const b2 = projectileCount();
      _setMouseR(true); updateInteraction(0.55);
      _setMouseR(false); updateInteraction(0.05);
      const fastLoaded = !!crossbowLoadedForTest();
      _setMouseR(true); updateInteraction(0.05);
      const fast = projectileCount() === b2 + 1;
      _setMouseR(false); updateInteraction(0.05);
      // 多重射击：一次射出 3 支
      slots[selIdx] = { type: IT_CROSSBOW, count: 1, dur: 465, ench: [ENCH_MULTISHOT, 1] };
      updateHeld();
      const b3 = projectileCount();
      _setMouseR(true); updateInteraction(1.4);
      _setMouseR(false); updateInteraction(0.05);
      _setMouseR(true); updateInteraction(0.05);
      const multi = projectileCount() === b3 + 3;
      _setMouseR(false);
      slots[selIdx] = null; slots[1] = null; updateHeld();
      _setCreative(false);
      log('crossbow', early && loaded && stillLoaded && serOk && cleared && restored && keptAcrossSwap && fired && fastLoaded && fast && multi,
        `early=${early} loaded=${loaded} still=${stillLoaded} ser=${serOk} clear=${cleared} restore=${restored} swap=${keptAcrossSwap} fired=${fired} fast=${fastLoaded && fast} multi=${multi}`);
    }
    // 38. 批次 A（D104-108）：药水箭命中按效果结算（剧毒落 poisonT）+ 三叉戟无忠诚落点掉落 / 忠诚回手
    {
      _setCreative(true);
      const bx = Math.floor(player.pos.x) + 5, bz = Math.floor(player.pos.z) + 5;
      const gy = heightAt(bx, bz); // 地板取自然地表格（与 mobs3 一致；spawnMobAt 以 heightAt 落脚）
      for (let dx = -2; dx <= 4; dx++) for (let dz = -2; dz <= 2; dz++) {
        setBlock(bx + dx, gy, bz + dz, STONE);
        for (let dy = 1; dy <= 4; dy++) setBlock(bx + dx, gy + dy, bz + dz, AIR);
      }
      // —— 药水箭：payload = 喷溅剧毒 → 命中生物 poisonT 生效（与喷溅同 12s 上限）——
      const pig = spawnMobAt(bx, bz, 'pig');
      // 小步长推进命中：大 dt 单步重力会把箭砸进地板（快箭/大步都会隧穿命中球）
      spawnArrow(pig.pos.x, pig.pos.y + 0.8, pig.pos.z - 0.4, 0, 0.5, 2, 2, false, { payload: IT_SPLASH_POISON });
      for (let k = 0; k < 24 && projectileCount() > 0; k++) updateArrows(0.05);
      const poisonOk = (pig.poisonT ?? 0) > 0 && projectileCount() === 0;
      const pi = mobs.indexOf(pig);
      if (pi >= 0) { scene.remove(pig.group); mobs.splice(pi, 1); }
      // —— 三叉戟（无忠诚）：命中方块 → 落点掉落自身 ——
      const drops0 = fxPoolStats().drops;
      spawnTridentForTest(bx + 0.5, gy + 3.2, bz + 0.5, 0, -4, 0, 0);
      updateArrows(0.3);
      const droppedOk = fxPoolStats().drops === drops0 + 1 && projectileCount() === 0;
      // —— 三叉戟（忠诚 I）：命中方块 → 回飞 → 自动回到物品栏 ——
      const base = totalItems();
      spawnTridentForTest(bx + 0.5, gy + 3.2, bz + 0.5, 0, -4, 0, 1);
      let returned = false;
      for (let k = 0; k < 600 && !returned; k++) { updateArrows(0.05); returned = totalItems() === base + 1; }
      slots[selIdx] = null; updateHeld();
      _setCreative(false);
      log('combat4', poisonOk && droppedOk && returned,
        `poison=${poisonOk} drop=${droppedOk} loyalty=${returned} pt=${pig.poisonT} py=${pig.pos.y.toFixed(2)} pc=${projectileCount()}`);
    }
    // 39. 批次 B（D109-113）：充能苦力怕 + 女巫低血自疗 + 猫睡醒送礼 + 经验瓶落地经验球
    {
      _setCreative(true);
      const bx = Math.floor(player.pos.x) + 7, bz = Math.floor(player.pos.z) + 7;
      const gy = heightAt(bx, bz);
      for (let dx = -3; dx <= 5; dx++) for (let dz = -3; dz <= 3; dz++) {
        setBlock(bx + dx, gy, bz + dz, STONE);
        for (let dy = 1; dy <= 4; dy++) setBlock(bx + dx, gy + dy, bz + dz, AIR);
      }
      // —— D109 充能苦力怕：落雷充电标记 ——
      const cr = spawnMobAt(bx, bz, 'creeper');
      creeperLightningCharge(bx + 0.5, bz + 0.5);
      const chargedOk = cr.charged === true;
      const ci = mobs.indexOf(cr);
      if (ci >= 0) { scene.remove(cr.group); mobs.splice(ci, 1); }
      // —— D111 女巫低血自疗（HP<15 → +8，8s 冷却）：玩家传送进场地保证 LOS → 进 AI 分支 ——
      player.pos.set(bx + 1.5, gy + 1.02, bz + 1.5); player.vel.set(0, 0, 0);
      const w = spawnMobAt(bx + 3, bz + 1, 'witch');
      w.health = 10;
      updateMobs(0.2);
      const witchOk = w.health === 18;
      const wi = mobs.indexOf(w);
      if (wi >= 0) { scene.remove(w.group); mobs.splice(wi, 1); }
      // —— D112 猫睡醒送礼（驯服猫在床 5 格内，60% 概率 → 钉死随机数）——
      const cat = spawnMobAt(bx - 2, bz, 'cat');
      applyTameCat(cat, () => 0);
      togglePetSit(cat);
      const drops0 = fxPoolStats().drops;
      const prevRnd = Math.random;
      Math.random = () => 0.1; // 0.1 < 0.6 → 必送礼；礼物 index 0（羽毛）
      _setDayTime(13000); // 夜晚可入睡
      sleepForTest(bx, gy, bz);
      Math.random = prevRnd;
      const giftOk = fxPoolStats().drops === drops0 + 1;
      const cti = mobs.indexOf(cat);
      if (cti >= 0) { scene.remove(cat.group); mobs.splice(cti, 1); }
      // —— D113 经验瓶：落地 3-11 经验球 ——
      clearOrbsForTest();
      spawnProj('expBottle', bx + 0.5, gy + 2.5, bz + 0.5, 0, -2, 0);
      for (let k = 0; k < 30 && projectileCount() > 0; k++) updateArrows(0.05);
      const orbsOk = orbStats().count > 0 && projectileCount() === 0;
      // D126 烟花飞行时长层级（官方 1.6/2.4/3.2s）
      const fwOk = fireworkFlight(IT_FIREWORK_ROCKET) === 1.6 && fireworkFlight(IT_FIREWORK_2) === 2.4 && fireworkFlight(IT_FIREWORK_3) === 3.2;
      _setDayTime(6000); // 恢复白天（入睡钩子期间短暂置夜）
      _setCreative(false);
      log('mobs4', chargedOk && witchOk && giftOk && orbsOk && fwOk,
        `charged=${chargedOk} witch=${witchOk}(${w.health} ai=${w.aiState} los=${w.losCache} seen=${w.seenX !== undefined}) gift=${giftOk} orbs=${orbStats().count} fw=${fwOk}`);
    }
    // 40. R48 nether 生成表冒烟（函数级，不依赖 NETHER_WORLD 开关——autotest 环境恒为 natural 世界）：
    // 权重表和为 1 + pick 输出不越界且五种全覆盖 + spawnMobAt 实际产出五种下界生物
    //（R39-F 注册：模型/血量/敌对位；R77 恶魂入表 0.18，四种→五种）。
    {
      const five = ['blaze', 'hoglin', 'zombified_piglin', 'strider', 'ghast']; // R77 恶魂入表
      const wSum = Math.abs(NETHER_SPAWN_TABLE.reduce((s, e) => s + e[1], 0) - 1) < 1e-9;
      const seen = new Set<string>();
      let inBounds = true;
      for (let i = 0; i < 512; i++) {
        const p = netherSpawnPick((i * 0.61803398875) % 1); // 黄金比例低差异确定性采样（无 Math.random）
        if (!five.includes(p)) inBounds = false;
        seen.add(p);
      }
      const made = five.map(t => spawnMobAt(Math.floor(player.pos.x) + 6, Math.floor(player.pos.z) + 6, t));
      const hpOf: Record<string, number> = { blaze: 20, hoglin: 40, zombified_piglin: 20, strider: 20, ghast: 10 }; // R39-F 官方血量 // R77 恶魂 10
      const hpOk = made.every((m, i) => m.type === five[i] && m.health === hpOf[five[i]!]);
      const hostileOk = made.every(m => m.hostile === (m.type === 'blaze' || m.type === 'hoglin' || m.type === 'ghast')); // R77 恶魂敌对
      for (const m of made) { const mi = mobs.indexOf(m); if (mi >= 0) { scene.remove(m.group); mobs.splice(mi, 1); } }
      log('nether', wSum && inBounds && seen.size === 5 && hpOk && hostileOk,
        `wSum=${wSum} cov=${seen.size}/5 bounds=${inBounds} hp=${hpOk} hostile=${hostileOk}`);
    }
    // 41. R78 下界群系冒烟（函数级，不依赖 NETHER_WORLD 开关——autotest 环境恒为 natural 世界）：
    // netherBiomeAt 确定性 + 5 群系名覆盖 + 生成表群系分流（权重归一/每群系唯一生物集）
    // + 灵魂沙减速端点 + 恶魂音色常量表。地表落格（stampNetherSurface）为 NETHER_WORLD 会话
    // 路径，由 test/contracts/nether2.ts 契约覆盖（autotest 不切世界）。
    {
      const names = new Set<string>();
      let detOk = true;
      for (let i = 0; i < 512; i++) {
        const x = Math.floor((i * 0.61803398875) % 1 * 8192 - 4096);
        const z = Math.floor((i * 0.75487766624) % 1 * 8192 - 4096);
        const b = netherBiomeAt(x, z);
        if (netherBiomeAt(x, z) !== b) detOk = false;
        names.add(netherBiomeNameAt(x, z));
      }
      const bioOk = names.size === 5;
      const tables = Object.values(NETHER_BIOME_SPAWN_TABLES) as ReadonlyArray<ReadonlyArray<readonly [string, number]>>;
      const wSum = tables.every(t => Math.abs(t.reduce((s, e) => s + e[1], 0) - 1) < 1e-9);
      const setKeys = new Set(tables.map(t => JSON.stringify(t.map(e => e[0]).sort())));
      const gateOk = setKeys.size === tables.length && NETHER_STRIDER_WEIGHT === 0.12;
      let pickOk = true;
      for (const [bio, t] of Object.entries(NETHER_BIOME_SPAWN_TABLES)) {
        const set = new Set(t.map(e => e[0]));
        for (let i = 0; i < 64; i++) {
          const r = (i * 0.61803398875) % 1; // 黄金比例低差异确定性采样（无 Math.random）
          if (!set.has(netherBiomeSpawnPick(bio as Parameters<typeof netherBiomeSpawnPick>[0], r))) pickOk = false;
        }
      }
      const gv = ghastVoice();
      const ghastOk = gv.freqB - gv.freqA > 0 && gv.freqB - gv.freqA < 12 && gv.dur > 0 && gv.volMul > 0; // 失谐拍频颤音参数表
      const soulOk = soulSandSpeedFactor(SOUL_SAND) === 0.4 && soulSandSpeedFactor(3) === 1; // R78 减速端点
      log('nether2', detOk && bioOk && wSum && gateOk && pickOk && ghastOk && soulOk,
        `det=${detOk} names=${names.size}/5 wSum=${wSum} gate=${gateOk} pick=${pickOk} ghast=${ghastOk} soul=${soulOk}`);
    }
    } // end seg 3
    // 耗时汇总（非 TEST: 前缀，runner 不计为用例）：最慢 12 条 + 总计
    {
      const sorted = timings.slice().sort((a, b) => b.ms - a.ms);
      const total = timings.reduce((s, t) => s + t.ms, 0);
      const top = sorted.slice(0, 12).map(t => `${t.name}:${t.ms.toFixed(0)}ms`).join(' ');
      const sum = `TIMING: total=${total.toFixed(0)}ms cases=${timings.length} top: ${top}`;
      console.log(sum);
      tl.textContent += sum + '\n';
      if (DIAG) diag(`done real=${Date.now() - tReal0}ms virtual=${(performance.now() - tCreate).toFixed(0)}ms`);
    }
    console.log('TEST:DONE');
    tl.textContent += 'TEST:DONE\n';
    // 套件跑完 → 停掉主循环（断言已全部完成）。
    // 无头运行器要等浏览器把剩余虚拟时间预算跑完才 dump DOM；页面继续跑主循环就会
    // 继续流送/建网格/渲染，白白吃掉尾部 ~17s 真实时间。停掉帧调度后页面立即空闲，
    // 虚拟时钟快速推进到预算上限，dump 随之而来。
    rendererState.ready = false;              // 渲染/模拟停摆
    window.requestAnimationFrame = () => 0;    // 彻底停掉主循环的帧调度
    if (DIAG) diag(`frozen ready=${rendererState.ready} real=${Date.now() - tReal0}ms`);
  };
  return autoTestFn;
}
