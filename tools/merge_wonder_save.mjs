/* R45 融合存档构建器（完整重写版）：
 * 奇观世界单独存档 + 本地全部存档融合（natural 玩家建造无冲突迁移）
 * 1. 直读 IndexedDB 两槽  2. 无冲突区搜索（地标+平坦度）  3. y 平移迁移防穿模
 * 4. 道路铺装 + 庄园核心小筑落格  5. 写回 fantasy 槽  6. validate/loadGame 诊断
 * 7. 导出 mcc-world-backup-v1 备份文件（用户浏览器可导入）  8. 同会话庄园视觉截图 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(root, 'test/artifacts'), { recursive: true }); // 审计产物目录不入库，首次运行/清理后需自建
const port = 8796, debug = 9237;
const profile = path.join(root, 'node_modules/.tmp', 'merge-' + Date.now());
let vite = null, chrome = null, ws;
try {
// 先解析浏览器，再启动任何子进程：解析抛错时不应有 vite 占用 8796。
const chromePath = await resolveSpawnableBrowser();
vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 2500));
chrome = spawn(chromePath, [
  ...browserArgs(chromePath),
  '--headless=new', '--disable-gpu-sandbox', '--no-first-run', '--window-size=1280,800',
  '--user-data-dir=' + profile,
  `--remote-debugging-port=${debug}`, 'about:blank',
], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1500));
const targets = await new Promise((resolve, reject) => {
  import('node:http').then(http => http.get({ host: '127.0.0.1', port: debug, path: '/json/list' }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d))); }).on('error', reject));
});
const page = targets.find(t => t.type === 'page');
ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
let rid = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise(resolve => { const id = ++rid; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
ws.addEventListener('message', d => { const m = JSON.parse(d.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
await new Promise(r => ws.addEventListener('open', r, { once: true }));
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await send('Page.enable');

await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&fresh=1&rd=18` });
await new Promise(r => setTimeout(r, 9000));

// ===== 融合主体（页面内执行）=====
const mergeExpr = `(async()=>{
  const idbGet = (key) => new Promise((resolve) => {
    const req = indexedDB.open('mc-saves', 2);
    req.onsuccess = () => { try { const tx = req.result.transaction('slots').objectStore('slots').get(key); tx.onsuccess = () => resolve(tx.result ?? null); tx.onerror = () => resolve(null); } catch (e) { resolve(null); } };
    req.onerror = () => resolve(null);
  });
  const natural = await idbGet('natural-v1');
  const fantasyOld = await idbGet('default');
  const hasNatural = !!natural && natural.edits && typeof natural.edits === 'object' && Object.keys(natural.edits).length > 0;

  const m = await import('/src/worldgen.ts');
  const centers = [m.citadelCenter, m.colossusCenter, m.ringCenter, m.wonderCenter, m.zigguratCenter,
    m.continentCenter, m.crystalCenter, m.gizaCenter, m.babelCenter, m.gardensCenter, m.obeliskCenter,
    m.parthenonCenter, m.pantheonCenter, m.colosseumCenter, m.aqueductCenter, m.heliosCenter, m.cathedralCenter,
    m.circleCenter, m.wizardCenter, m.ruinCenter, m.skyCenter, m.dungeonCenter, m.strongholdCenter, m.monumentCenter,
    m.mineshaftCenter, m.witchHutCenter, m.outpostCenter, m.wreckCenter, m.pyramidCenter, m.desertTempleCenter,
    m.jungleTempleCenter, m.iglooCenter, m.ruinedPortalCenter].filter(Boolean);
  const SAFE = 130;
  const heightAt = m.heightAt, SEA = m.SEA;
  const flatEnough = (x, z, r) => { let mn = 1e9, mx = -1e9;
    for (let dx = -r; dx <= r; dx += 4) for (let dz = -r; dz <= r; dz += 4) {
      const h = heightAt(x + dx, z + dz); if (h <= SEA + 1) return false;
      if (h < mn) mn = h; if (h > mx) mx = h; }
    return mx - mn <= 4; };
  const clearOfLandmarks = (x, z, r) => {
    for (const f of centers) for (let rx = -3; rx <= 3; rx++) for (let rz = -3; rz <= 3; rz++) {
      const c = f(rx + Math.round(x / 448), rz + Math.round(z / 448));
      if (c) { const d = Math.hypot(c.x - x, c.z - z); if (d < r + SAFE) return false; } }
    return true; };
  let anchor = null;
  for (let ring = 0; ring < 14 && !anchor; ring++) {
    const dist = 260 + ring * 60;
    for (let a = 0; a < Math.PI * 2 && !anchor; a += Math.PI / 6) {
      const cx = Math.round(50 + Math.cos(a) * dist), cz = Math.round(50 + Math.sin(a) * dist);
      if (flatEnough(cx, cz, 60) && clearOfLandmarks(cx, cz, 80)) anchor = { x: cx, z: cz, h: heightAt(cx, cz) };
    }
  }
  if (!anchor) return { ok: false, reason: 'no-clear-zone' };

  const mergedEdits = {};
  const putB = (wx, wy, wz, t) => {
    if (wy <= 1 || wy >= 511) return;
    const ncx = Math.floor(wx / 16), ncz = Math.floor(wz / 16);
    const nidx = (wx - ncx * 16) + (wz - ncz * 16) * 16 + wy * 256;
    const nk = ncx + ',' + ncz;
    if (!mergedEdits[nk]) mergedEdits[nk] = [];
    mergedEdits[nk].push(nidx, t);
  };
  let migratedBlocks = 0, migratedChests = 0;
  const remapped = { chests: {}, furnaces: {}, brews: {}, dispensers: {}, hoppers: {} };
  if (hasNatural) {
    const srcAnchor = { x: 0, z: 0 };
    const dx = anchor.x - srcAnchor.x, dz = anchor.z - srcAnchor.z;
    const dy = anchor.h - (heightAt(srcAnchor.x, srcAnchor.z) || 40);
    const srcEdits = natural.edits;
    for (const ck of Object.keys(srcEdits)) {
      const arr = srcEdits[ck];
      if (!Array.isArray(arr)) continue;
      const [scx, scz] = ck.split(',').map(Number);
      for (let j = 0; j < arr.length; j += 2) {
        const idx = arr[j], t = arr[j + 1];
        const wy = Math.floor(idx / 256), rem = idx - wy * 256, lz = Math.floor(rem / 16), lx = rem - lz * 16;
        const nwx = scx * 16 + lx + dx, nwy = wy + dy, nwz = scz * 16 + lz + dz;
        putB(nwx, nwy, nwz, t);
        migratedBlocks++;
      }
    }
    const remapKey = (k) => { const p = k.split(',').map(Number); return (p[0] + dx) + ',' + (p[1] + dy) + ',' + (p[2] + dz); };
    for (const field of ['chests', 'furnaces', 'brews', 'dispensers', 'hoppers']) {
      const src = natural[field];
      if (!src || typeof src !== 'object') continue;
      for (const key of Object.keys(src)) {
        if (!key.includes(',')) continue;
        remapped[field][remapKey(key)] = src[key];
        migratedChests++;
      }
    }
  }

  // ===== 道路铺装 + 庄园核心小筑（圣辉+铜绿融合示范）=====
  const bl = await import('/src/blocks.ts');
  const SB = bl.STONE_BRICKS, QZ = bl.QUARTZ, LAMP = bl.LANTERN, GS = bl.GLOWSTONE;
  const road = [];
  const steps = Math.ceil(Math.hypot(anchor.x - 50, anchor.z - 50) / 3);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = Math.round(50 + (anchor.x - 50) * t), pz = Math.round(50 + (anchor.z - 50) * t);
    const gy = heightAt(px, pz);
    for (let w = -1; w <= 1; w++) { road.push([px, gy, pz + w], [px + w, gy, pz]); }
  }
  for (const [px, gy, pz] of road) putB(px, gy + 1, pz, SB);
  const hx = anchor.x, hz = anchor.z, hy = anchor.h;
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    putB(hx + dx, hy + 1, hz + dz, SB);
    for (let dy = 2; dy <= 4; dy++) {
      const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
      if (edge && !(dz === 3 && dx === 0 && dy <= 3)) putB(hx + dx, hy + dy, hz + dz, QZ);
    }
    putB(hx + dx, hy + 5, hz + dz, SB);
  }
  putB(hx - 2, hy + 2, hz - 2, LAMP); putB(hx + 2, hy + 2, hz + 2, LAMP);
  putB(hx, hy + 6, hz, GS);
  putB(hx - 5, hy + 1, hz + 5, SB); putB(hx - 5, hy + 2, hz + 5, QZ); putB(hx - 5, hy + 3, hz + 5, GS);
  putB(hx + 5, hy + 1, hz + 5, SB); putB(hx + 5, hy + 2, hz + 5, QZ); putB(hx + 5, hy + 3, hz + 5, GS);
  // 空域：庄园上空悬浮碎块双环（晶簇点缀，与奇观语言一致）
  const shCtxRng = () => { let x = 12345; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; };
  const rng = shCtxRng();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const fx = Math.round(hx + Math.cos(a) * 60), fz = Math.round(hz + Math.sin(a) * 60);
    const fy = Math.round(hy + 60 + (rng() - 0.5) * 20);
    const sz = 1 + (rng() * 2 | 0);
    for (let ddx = 0; ddx < sz; ddx++) for (let ddz = 0; ddz < sz; ddz++) putB(fx + ddx, fy, fz + ddz, rng() < 0.3 ? GS : bl.DIAMOND_BLOCK);
  }

  // ===== 写回 fantasy 槽 =====
  const base = (fantasyOld && fantasyOld.worldStyle === 'fantasy-v29') ? fantasyOld : null;
  const seed = (base?.seed) ?? 1337;
  const newSave = {
    ver: 4, seed, worldStyle: 'fantasy-v29', savedAt: Date.now(),
    player: { x: anchor.x + 0.5, y: anchor.h + 3, z: anchor.z + 0.5, yaw: Math.PI * 0.75, pitch: -0.2, health: 20, hunger: 20, saturation: 5, air: 10, xp: (base?.player?.xp ?? 0) },
    inv: (base?.inv) ?? natural?.inv ?? [], armor: (base?.armor) ?? [], sel: 0, creative: false,
    difficulty: (base?.difficulty ?? 2), dayTime: 6000, weather: 'clear',
    respawn: { x: anchor.x + 0.5, y: anchor.h + 2, z: anchor.z + 0.5 },
    edits: mergedEdits,
    chests: { ...(base?.chests ?? {}), ...remapped.chests },
    furnaces: { ...(base?.furnaces ?? {}), ...remapped.furnaces },
    ...(base?.brews ? { brews: base.brews } : {}),
    ...(base?.dispensers ? { dispensers: base.dispensers } : {}),
    ...(base?.hoppers ? { hoppers: base.hoppers } : {}),
    frames: base?.frames ?? [], markers: base?.markers ?? [],
    home: { x: anchor.x + 0.5, y: anchor.h + 2, z: anchor.z + 0.5 },
    rules: { keepInventory: true, doDaylightCycle: true },
    ...(base?.crafted ? { crafted: base.crafted } : {}),
    ...(base?.stats ? { stats: base.stats } : {}),
    ...(base?.tradeXp ? { tradeXp: base.tradeXp } : {}),
    ...(base?.tradeState ? { tradeState: base.tradeState } : {}),
    ...(base?.achv ? { achv: base.achv } : {}),
  };
  const written = await new Promise((resolve) => {
    const req = indexedDB.open('mc-saves', 2);
    req.onsuccess = () => { try { const tx = req.result.transaction('slots', 'readwrite').objectStore('slots').put(newSave, 'default'); tx.onsuccess = () => resolve(true); tx.onerror = () => resolve(false); } catch (e) { resolve(false); } };
    req.onerror = () => resolve(false);
  });
  try { localStorage.setItem('mc_seed', String(seed)); } catch (e) {}
  return { ok: written, anchor, hasNatural, migratedBlocks, migratedChests, roadLen: road.length, seed, fantasyHadOld: !!fantasyOld, editsKeys: Object.keys(mergedEdits).length, newSave };
})()`;
const mergeResult = await evaluate(mergeExpr);
if (!mergeResult?.newSave) { console.error('MERGE FAILED:', JSON.stringify(mergeResult)); throw new Error('merge-failed'); }
fs.writeFileSync(root + '/test/artifacts/r45-newsave.json', JSON.stringify(mergeResult.newSave));
console.log('MERGE:', JSON.stringify({ ok: mergeResult.ok, anchor: mergeResult.anchor, hasNatural: mergeResult.hasNatural, blocks: mergeResult.migratedBlocks, editsKeys: mergeResult.editsKeys, road: mergeResult.roadLen }));

// ===== validate/loadGame 诊断 + 挂载 =====
const diag = await evaluate(`(async()=>{
  const sd = await import('/src/savedata.ts');
  const sv = await import('/src/save.ts');
  const dbGet = (key) => new Promise((res) => { const req = indexedDB.open('mc-saves', 2); req.onsuccess = () => { try { const tx = req.result.transaction('slots').objectStore('slots').get(key); tx.onsuccess = () => res(tx.result ?? null); tx.onerror = () => res(null); } catch (e) { res(null); } }; req.onerror = () => res(null); });
  const d = await dbGet('default');
  const valid = d ? sd.validateSaveData(d) : null;
  window.__mergedSave = d;
  let load = null; try { load = await sv.loadGame(); } catch (e) {}
  const { player } = await import('/src/player.ts');
  return { valid, loadOk: !!load, loadPos: load?.player ? [Math.round(load.player.x), Math.round(load.player.z)] : null, pos: [Math.round(player.pos.x), Math.round(player.pos.z)] };
})()`);
console.log('DIAG:', JSON.stringify(diag));

// ===== 导出备份（用户浏览器可导入）=====
const backup = await evaluate(`(async()=>{const {createSaveBackup}=await import('/src/save_backup.ts');return createSaveBackup([{slot:'fantasy',data:window.__mergedSave}]);})()`);
fs.writeFileSync(root + '/wonder-merged-backup.json', JSON.stringify(backup, null, 2));
console.log('BACKUP EXPORTED: wonder-merged-backup.json');

// ===== 视觉验收：applySaveData → 点击继续 → 地面/俯拍截图 =====
await evaluate(`(async()=>{const sv=await import('/src/save.ts');sv.applySaveData(window.__mergedSave);})()`);
const r1 = await evaluate(`(()=>{const b=document.getElementById('btnPlay');const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r1.x, y: r1.y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r1.x, y: r1.y, button: 'left', clickCount: 1 });
await new Promise(r => setTimeout(r, 6000));
const wpos = await evaluate(`(async()=>{const {player}=await import('/src/player.ts');const {chunks}=await import('/src/world.ts');return {pos:[Math.round(player.pos.x),Math.round(player.pos.y),Math.round(player.pos.z)],chunks:chunks.size};})()`);
console.log('WALK POS:', JSON.stringify(wpos));
const s1 = await send('Page.captureScreenshot', { format: 'png' });
if (s1?.data) fs.writeFileSync(root + '/test/artifacts/r45-merged-ground.png', Buffer.from(s1.data, 'base64'));
await evaluate(`(async()=>{const {player}=await import('/src/player.ts');player.pos.y+=45;player.pitch=-1.15;})()`);
await new Promise(r => setTimeout(r, 2500));
const s2 = await send('Page.captureScreenshot', { format: 'png' });
if (s2?.data) fs.writeFileSync(root + '/test/artifacts/r45-merged-overhead.png', Buffer.from(s2.data, 'base64'));
console.log('saved r45-merged-ground/overhead.png');
} finally {
  try { ws?.close(); } catch {}
  try { vite?.kill(); } catch {}
  try { chrome?.kill(); } catch {}
  fs.rmSync(profile, { recursive: true, force: true });
}
process.exit(0);
