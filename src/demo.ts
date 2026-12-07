/* 视觉验证 demo / 场景定位入口（?demo=1）。
 * 只负责根据 URL 参数布置玩家和演示场景；主循环与存档启动保持在 main.ts。
 */
import { H, NETHER_WORLD, params, _setCamMode, _setCreative, _setFlying } from './config';
import { AIR, CANDLE, GLOWSTONE, GRASS, DIRT, LEAVES, LOG, SAND, STONE, TORCH, TORCH_PX } from './blocks';
import {
  biomeAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter,
  dungeonCenter, heightAt, pyramidCenter, ringCenter, ruinCenter, skyCenter,
  villageCenter, wizardCenter, wonderCenter, zigguratCenter,
} from './worldgen';
import { aurelianCenter, voidchoirCenter, myceliaCenter, prismCenter, titanCenter, jovianCenter, seraphCenter, cloudreefCenter } from './wonders/wonder_civ';
import { setBlock } from './world';
import { player, SPAWN } from './player';
import { addItem, selectSlot } from './inventory';
import { openInventory } from './creative';
import { _setMapOpen, ensureMapBase, mapOverlay, markExplored } from './map';
import { _setWeather, _setWeatherT, wCur, weatherTarget } from './weather';
import { overlayEl } from './input';

type StructureLocation = Record<string, number>;
type StructureCenter = (rx: number, rz: number) => StructureLocation | null;

export function runDemo(): void {
  if (params.get('demo') !== '1') return;
  overlayEl.style.display = 'none';
  for (let i = 0; i < 3; i++) { addItem(GRASS); addItem(DIRT); addItem(STONE); addItem(LOG); addItem(LEAVES); addItem(SAND); }
  selectSlot(3);
  player.pitch = -0.08;
  if (params.get('yaw') !== null && params.get('yaw') !== '') player.yaw = parseFloat(params.get('yaw')!);
  if (params.get('pitch') !== null && params.get('pitch') !== '') player.pitch = parseFloat(params.get('pitch')!);
  if (params.get('view') === '3') _setCamMode(1);
  if (params.get('inv') === '1') openInventory();
  if (params.get('map') === '1') { _setMapOpen(true); if (mapOverlay) mapOverlay.style.display = 'flex'; ensureMapBase(true); markExplored(); }
  if (params.get('cave') === '1') {
    const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
    for (let dy = 10; dy <= 12; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 3; dz++) setBlock(bx + dx, dy, bz + dz, AIR);
    setBlock(bx - 1, 10, bz - 1, CANDLE);
    setBlock(bx, 10, bz + 1, CANDLE);
    setBlock(bx, 12, bz, GLOWSTONE);
    setBlock(bx - 1, 11, bz + 2, TORCH_PX);
    setBlock(bx + 1, 10, bz + 3, TORCH);
    player.pos.set(bx + 0.5, 10, bz + 3.5);
    player.vel.set(0, 0, 0);
    player.pitch = -0.06; player.yaw = 0;
  }
  const bioW = params.get('biome');
  if (bioW) {
    let found: [number, number] | null = null;
    for (let i = 0; i < 4000 && !found; i++) {
      const a = i * 2.39996, r = 8 + i * 9;
      const x = Math.floor(player.pos.x + Math.cos(a) * r), z = Math.floor(player.pos.z + Math.sin(a) * r);
      if (biomeAt(x, z) === bioW) found = [x, z];
    }
    if (found) { const h2 = heightAt(found[0], found[1]); player.pos.set(found[0] + 0.5, h2 + 2, found[1] + 0.5); }
  }
  if (params.get('village') === '1') {
    const r0x = Math.floor(player.pos.x / 160), r0z = Math.floor(player.pos.z / 160);
    let v: { x: number; z: number } | null = null;
    for (let rad = 0; rad < 8 && !v; rad++) {
      for (let dz = -rad; dz <= rad && !v; dz++) for (let dx = -rad; dx <= rad && !v; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
        v = villageCenter(r0x + dx, r0z + dz) || null;
      }
    }
    if (v) { const h2 = heightAt(v.x + 8, v.z + 8); player.pos.set(v.x + 8.5, h2 + 2, v.z + 8.5); player.yaw = Math.PI * 0.8; }
  }
  const w0 = params.get('weather');
  if (w0) { const tg = weatherTarget(w0); if (tg) { _setWeather(w0); _setWeatherT(9999); Object.assign(wCur, tg); } }
  // R48-D1274 nether 探查视角：?world=nether&demo=1 → 定点落在下界地表 (50, heightAt(50,50)+3, 50)。
  // 下界无 struct 地标可寻（worldgen 不导出 netherSpawnCenter），demo 内用 heightAt 自算落点；
  // 创造 + 飞行便于环视熔岩海与地狱岩尖塔群（nether 探查视角）。
  if (NETHER_WORLD) {
    _setCreative(true); _setFlying(true);
    player.pos.set(50.5, heightAt(50, 50) + 3, 50.5);
    player.vel.set(0, 0, 0);
    player.pitch = -0.08; player.yaw = Math.PI * 0.25;
  }
  const st = params.get('struct');
  if (st === 'mountain') {
    let best: [number, number] | null = null, bestH = 0, bestNat: [number, number] | null = null, bestNatH = 0;
    for (let i = 0; i < 12000; i++) {
      const a = i * 2.39996, r = 8 + i * 0.05;
      const x = Math.floor(player.pos.x + Math.cos(a) * r), z = Math.floor(player.pos.z + Math.sin(a) * r);
      const h = heightAt(x, z);
      if (h > bestH) { bestH = h; best = [x, z]; }
      if (h > bestNatH && h >= 96) { bestNatH = h; bestNat = [x, z]; }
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
    const cfgMap: Record<string, [number, StructureCenter]> = { sky: [224, skyCenter], ruin: [104, ruinCenter], dungeon: [88, dungeonCenter], pyramid: [152, pyramidCenter], wizard: [136, wizardCenter], circle: [104, circleCenter], ring: [408, ringCenter], wonder: [240, wonderCenter], citadel: [368, citadelCenter], colossus: [368, colossusCenter], crystal: [560, crystalCenter], ziggurat: [450, zigguratCenter], continent: [600, continentCenter],
      aurelian: [512, aurelianCenter], voidchoir: [512, voidchoirCenter], mycelia: [512, myceliaCenter], prism: [512, prismCenter], titan: [512, titanCenter], jovian: [512, jovianCenter], seraph: [512, seraphCenter], cloudreef: [256, cloudreefCenter] };
    const cfg = cfgMap[st];
    if (cfg) {
      let f: StructureLocation | null = null;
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
        else if (st === 'crystal') {
          _setCreative(true); _setFlying(true);
          const cd = Math.min(3000, Math.max(120, parseFloat(params.get('cdist') || '') || 260));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          player.pos.set(px, Math.min(H - 20, f.h + Math.max(70, cd * 0.22)), pz); player.vel.set(0, 0, 0);
          player.pitch = -0.24; player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else if (st === 'ziggurat') {
          _setCreative(true); _setFlying(true);
          const cd = Math.min(3000, Math.max(150, parseFloat(params.get('cdist') || '') || 450));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          player.pos.set(px, Math.min(H - 20, f.h + Math.max(80, cd * 0.22)), pz); player.vel.set(0, 0, 0);
          player.pitch = -0.22; player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else if (st === 'continent') {
          _setCreative(true); _setFlying(true);
          const cd = Math.min(4000, Math.max(200, parseFloat(params.get('cdist') || '') || 600));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          player.pos.set(px, Math.min(H - 20, f.topY + cd * 0.18), pz); player.vel.set(0, 0, 0);
          player.pitch = -0.18; player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else if (['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef'].includes(st)) {
          _setCreative(true); _setFlying(true);
          const cd = Math.min(1200, Math.max(160, parseFloat(params.get('cdist') || '') || 260));
          const px = f.x + cd * 0.7071, pz = f.z + cd * 0.7071;
          const camY = st === 'cloudreef' ? 300 : st === 'voidchoir' ? 420 : st === 'seraph' ? 430 : 400;
          player.pos.set(px, camY, pz); player.vel.set(0, 0, 0);
          player.pitch = -0.16; player.yaw = Math.atan2(-(f.x - px), -(f.z - pz));
        }
        else { player.pos.set(f.x + 0.5, f.y + 1.05, f.z + 0.5); player.vel.set(0, 0, 0); player.pitch = -0.05; }
      }
    }
  }
}
