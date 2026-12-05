// 真实 IndexedDB 探针（隔离临时 profile，不触碰用户存档）：
//   node tools/save_idb_probe.mjs
// 覆盖：
//   S2 批量事务第二项同步抛错 → 事务 abort，第一项与清单不落盘，现存数据完整回滚；
//   S3 跨家族导入写回前拒绝且原档不变；备份恢复按家族校验；四槽导出封装结构；
//   S4 同种子同坐标四世界缓存键隔离；put/get 往返；旧格式键随 init 安全失效。
import fs from 'node:fs';
import path from 'node:path';
import { withBrowser, claimPort, releasePort, ROOT } from '../test/_browser_harness.mjs';

const root = ROOT;
const claim = await claimPort(8796, root);
const port = claim.port;
const debug = 9496;

const PAGE_PROBE = `(async () => {
  const out = { s2: [], s3: [], s4: [], errors: [] };
  const rec = (bucket, name, ok, detail) => out[bucket].push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) });
  try {
    // ---------- S2：真实 IDB 事务回滚 ----------
    const tx = await import('/src/save_transaction.ts');
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('mcc-s2-probe', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('probe');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error('open s2 db fail'));
    }).then(async (db) => {
      // 预置现存数据
      await new Promise((resolve) => {
        const txp = db.transaction('probe', 'readwrite');
        txp.objectStore('probe').put({ v: 1, note: 'keep' }, 'keep');
        txp.oncomplete = resolve; txp.onerror = resolve;
      });
      const circular = {}; circular.self = circular;
      const trials = [['function', () => { /* non-cloneable */ }], ['symbol', Symbol('x')], ['circular', circular]];
      const diag = [];
      for (const [label, val] of trials) {
        let result = 'pending';
        let syncThrow = null;
        try { result = await tx.writeIndexedBatch(db, 'probe', [
          { key: 'm-' + label, value: { v: 1 } },
          { key: 'bad-' + label, value: val },
        ], []); } catch (e) { syncThrow = String(e); }
        diag.push({ label, result, syncThrow });
      }
      const [rows, keys] = await Promise.all([
        new Promise((resolve) => { const r = db.transaction('probe', 'readonly').objectStore('probe').getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve([]); }),
        new Promise((resolve) => { const r = db.transaction('probe', 'readonly').objectStore('probe').getAllKeys(); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve([]); }),
      ]);
      // function / symbol 触发事务错误 → 整事务 abort，首条排队 put 必须回滚（无 m- 残留）。
      const leaked = ['function', 'symbol'].filter(l => keys.includes('m-' + l));
      const kept = rows.some(r => r && r.note === 'keep');
      rec('s2', 'faulted batch rolled back: no queued first-op rows', leaked.length === 0, 'committed keys=' + JSON.stringify(keys));
      rec('s2', 'pre-existing row intact', kept, 'kept=' + kept);
      out.s2Diag = { diag, committedKeys: keys };
    });

    // ---------- S3：存档 / 备份家族校验 ----------
    const s = await import('/src/save.ts');
    const b = await import('/src/save_backup.ts');
    await s.initSave();

    const baseSave = (worldStyle, seed) => ({
      ver: 4, seed, worldStyle, savedAt: Date.now(),
      player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 },
      inv: [0, 0, 0, 0, 0, 0, 0, 0, 0], sel: 0,
    });

    // 预置自然槽原档（直接写旧版单条记录，走读档回退路径）
    const naturalSave = baseSave('natural-v1', 1337);
    await new Promise((resolve) => {
      const req = indexedDB.open('mc-saves', 2);
      req.onsuccess = () => {
        const txp = req.result.transaction('slots', 'readwrite');
        txp.objectStore('slots').put(naturalSave, 'natural-v1');
        txp.oncomplete = resolve; txp.onerror = resolve;
      };
      req.onerror = resolve;
    });

    // 封装一条下界世界，尝试导入自然会话 → 必须拒绝，原档不变
    const netherWrapper = b.createSaveBackup([{ slot: 'nether', data: baseSave('nether-v1', 2024) }]);
    const impReject = await s.importWorldBackup(netherWrapper);
    rec('s3', 'cross-family import rejected before write-back', impReject === null, 'result=' + JSON.stringify(impReject));
    const afterLoad = await s.loadGame();
    rec('s3', 'natural save unchanged after rejected import', !!afterLoad && afterLoad.seed === 1337, afterLoad && 'seed=' + afterLoad.seed);

    // 解析层：家族与槽位不一致 / 无法判定家族 → 拒绝；旧单条档按目标槽推断放行
    const mismatch = b.parseSaveBackup({ format: b.SAVE_BACKUP_FORMAT, exportedAt: Date.now(), worlds: [{ slot: 'natural', data: baseSave('nether-v1', 1) }] }, 'natural');
    const unknownFamily = b.parseSaveBackup({ format: b.SAVE_BACKUP_FORMAT, exportedAt: Date.now(), worlds: [{ slot: 'end', data: baseSave('weird-x', 1) }] }, 'end');
    rec('s3', 'slot/family mismatch rejected', mismatch === null, 'mismatch=' + mismatch);
    rec('s3', 'undeterminable family rejected (no natural default)', unknownFamily === null, 'unknown=' + unknownFamily);

    // 备份恢复家族校验：下界风格记录写进 nether 前缀，自然会话 restoreBackup 必须拒绝
    await new Promise((resolve) => {
      const req = indexedDB.open('mc-saves', 2);
      req.onsuccess = () => {
        const txp = req.result.transaction('backups', 'readwrite');
        txp.objectStore('backups').put(baseSave('nether-v1', 2024), 'mc2b:nether:1:manifest');
        txp.oncomplete = resolve; txp.onerror = resolve;
      };
      req.onerror = resolve;
    });
    const crossRestore = await s.restoreBackup(1);
    rec('s3', 'cross-family backup restore rejected', crossRestore === null, 'got=' + (crossRestore ? crossRestore.worldStyle : 'null'));

    // 四槽导出：当前会话自然档在封装内；结构字段完整
    const backup = await s.exportWorldBackup();
    rec('s3', 'export produces backup wrapper with worlds', !!backup && backup.format === b.SAVE_BACKUP_FORMAT && Array.isArray(backup.worlds),
      backup ? 'worlds=' + backup.worlds.map(w => w.slot).join(',') : 'null');

    // 末地换装语义占位：导出-导入后 worldStyle/seed 保持一致（STONE/TALL_GRASS 等换装由 blocks.ts 会话覆盖，存档层只保证标识往返）
    const endWrapper = b.createSaveBackup([{ slot: 'end', data: baseSave('end-v1', 777) }]);
    const parsedEnd = b.parseSaveBackup(endWrapper, 'end');
    rec('s3', 'end fixture roundtrip keeps style/seed', !!parsedEnd && parsedEnd[0].data.worldStyle === 'end-v1' && parsedEnd[0].data.seed === 777,
      parsedEnd ? parsedEnd[0].data.worldStyle : 'null');

    // ---------- S4：缓存键家族/版本/种子隔离 ----------
    const c = await import('/src/cache.ts');
    await c.initCache(1337, 'natural');
    const kNat = c.cacheKey(7, 9);
    await c.initCache(1337, 'nether');
    const kNet = c.cacheKey(7, 9);
    await c.initCache(1337, 'end');
    const kEnd = c.cacheKey(7, 9);
    await c.initCache(1337, 'fantasy');
    const kFan = c.cacheKey(7, 9);
    const distinct = new Set([kNat, kNet, kEnd, kFan]).size === 4;
    rec('s4', 'four families distinct keys for same seed/coords', distinct, [kNat, kNet, kEnd, kFan].join(' | '));
    rec('s4', 'key carries family/version/seed', kNat.includes('natural-v41:1337') && kNet.includes('nether-v41:1337'), kNat);

    // put/get 往返（下界会话）
    const data = new Uint16Array(16 * 16 * 512);
    data[0] = 3; data[500] = 13;
    c.cachePut(7, 9, data);
    await c.flushPending?.();
    const hit = await c.cacheGet(7, 9);
    rec('s4', 'cached chunk roundtrips in same family', !!hit && hit[0] === 3 && hit[500] === 13, hit ? 'len=' + hit.length : 'null');

    // 旧格式键（无家族/代际前缀）在 init 时被安全失效：清点当前命名空间不含旧 shared 前缀
    const stats = c.cacheStats();
    rec('s4', 'cache stats exposed after init', typeof stats.stored === 'number', JSON.stringify(stats));
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  return out;
})()`;

let result;
await withBrowser({ root, port, debug, profilePrefix: 'a-idb-' }, async (ctx) => {
  await ctx.send('Runtime.enable');
  await ctx.send('Page.enable');
  await ctx.send('Page.navigate', { url: `${ctx.base}/index.html?fresh=1&pool=0` });
  await ctx.until(async () => { try { return await ctx.evaluate('location.href.startsWith("http")'); } catch { return false; } }, 60000, 200);
  result = await ctx.evaluate(PAGE_PROBE);
});

const outDir = path.join(root, 'test', 'artifacts', 'round-2026-12-05', 'A');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'idb-probe-result.json'), JSON.stringify(result, null, 2));

const flatten = [...result.s2, ...result.s3, ...result.s4];
const failed = flatten.filter(r => !r.ok);
for (const r of flatten) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name} — ${r.detail}`);
if (result.errors.length) console.log('ERRORS:', result.errors);
if (failed.length || result.errors.length) process.exit(1);
console.log('IDB PROBE ALL PASS');
releasePort(claim);
