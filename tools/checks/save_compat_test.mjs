// 存档分段兼容测试（浏览器内跑真实 IndexedDB）：
//   node tools/checks/save_compat_test.mjs
// 覆盖：
//   1. 旧版「单条大记录」存档仍能被 loadGame() 读出（分段清单缺失 → 回退旧路径）
//   2. 读档后再存档 → 自动迁移为分段格式（清单出现 + 旧记录删除）
//   3. 分段格式读档结果与写前一致
//   4. 备份轮转：备份槽可读（restoreBackup）→ 恢复写回主槽（restoreFromBackupSlot）
//   5. 清档（clearSave）后 hasSave() 为 false，且分段记录全部删除
import path from 'node:path';
import { withBrowser, claimPort, releasePort, ROOT } from '../../test/browser/_browser_harness.mjs';

const root = ROOT;
const claim = await claimPort(8795, root);
const port = claim.port;
const debug = 9495;

const PAGE = `(async () => {
  const out = { steps: [] };
  const note = (name, ok, detail) => out.steps.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) });
  try {
    const s = await import('/src/save.ts');
    const seg = await import('/src/storage/save_segments.ts');

    const openDb = () => new Promise((resolve, reject) => {
      const req = indexedDB.open('mc-saves', 2);
      // 页面自己的 initSave() 也在开同一个库（版本 2、建 slots/backups）。
      // 两个 open 并发时谁先提交谁决定库结构：探针先到就会建出一个**没有 object store**
      // 的空库，随后页面按版本 2 打开不再触发 upgrade —— 探针拿到 NotFoundError，
      // 页面存档也一起坏掉。探针自己补齐 store（幂等）即可消除这个竞态，
      // 不影响页面路径（store 已存在时 contains() 为真，不重复创建）。
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('slots')) d.createObjectStore('slots');
        if (!d.objectStoreNames.contains('backups')) d.createObjectStore('backups');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error('open fail'));
    });
    const db = await openDb();
    const keys = () => new Promise((resolve) => {
      const r = db.transaction('slots', 'readonly').objectStore('slots').getAllKeys();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve([]);
    });
    const getRec = (key) => new Promise((resolve) => {
      const r = db.transaction('slots', 'readonly').objectStore('slots').get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    });
    const delAll = (prefix) => new Promise((resolve) => {
      const tx = db.transaction('slots', 'readwrite');
      const store = tx.objectStore('slots');
      const r = store.getAllKeys();
      r.onsuccess = () => {
        for (const k of r.result) if (String(k).startsWith(prefix)) store.delete(k);
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
    const putRec = (key, value) => new Promise((resolve) => {
      const tx = db.transaction('slots', 'readwrite');
      tx.objectStore('slots').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });

    // 槽名 = slots store 里非 mc2: 前缀的键（当前世界的旧版单条大记录）
    const ks = await keys();
    const legacyKeys = ks.filter(k => !String(k).startsWith('mc2:'));
    const slotName = legacyKeys[0] || (location.search.includes('world=fantasy') ? 'default' : 'natural-v1');
    out.slotName = slotName;

    /* —— 1. 造一份旧版单条大记录（worldStyle 用当前页真实风格，否则会被家族校验正确拒绝）—— */
    const curStyle = String(s.buildSave().worldStyle || '');
    out.style = curStyle;
    await delAll('mc2:');
    const legacy = {
      ver: 4, seed: 4242, worldStyle: curStyle, savedAt: 1700000000000,
      player: { x: 1, y: 2, z: 3, yaw: 0.25, pitch: -0.5, health: 17, hunger: 12, saturation: 4, exhaustion: 1, air: 9, xp: 5 },
      inv: [[12, 3], 0, 0, 0, 0, 0, 0, 0, [134, 1]], armor: [[168, 1, 55], 0, 0, 0],
      sel: 3, creative: false, difficulty: 2, dayTime: 4321, weather: 'rain',
      edits: { '7,9': [10, 5, 11, 6] }, chests: { '1,2,3': [[3, 12], 0] },
    };
    await putRec(slotName, legacy);
    await delAll('mc2:');

    /* —— 2. 旧版存档仍可读（回退旧路径）—— */
    const legacyLoaded = await s.loadGame();
    note('旧版单条大记录可读', legacyLoaded && legacyLoaded.seed === 4242 && !!legacyLoaded.edits['7,9'],
      legacyLoaded ? ('seed=' + legacyLoaded.seed + ' edits=' + Object.keys(legacyLoaded.edits).join('|')) : 'null');
    note('旧版存档校验通过', !!legacyLoaded && legacyLoaded.player.health === 17 && legacyLoaded.inv[0][0] === 12);

    /* —— 2b. 版本漂移：同家族旧版本必须接纳，跨家族/未来版本必须拒绝 ——
     * WORLDGEN_VERSION 升到 41 后，旧档里写着 fantasy-v40。若仍按精确匹配判断，
     * 旧档会在"继续游戏"里直接消失（等于旧档不可用）。这里锁死该契约。 */
    const builtStyle = curStyle;
    const mStyle = /^(.*)-v(\\d+)$/.exec(builtStyle);
    if (!mStyle) {
      note('版本漂移用例前置：当前风格可解析', false, builtStyle);
    } else {
      const family = mStyle[1], verNow = Number(mStyle[2]);
      if (verNow <= 1) {
        note('同家族旧版本用例不适用（该世界风格版本固定）', true, builtStyle);
      } else {
        const olderStyle = family + '-v' + (verNow - 1);
        await putRec(slotName, { ...legacy, worldStyle: olderStyle });
        await delAll('mc2:');
        note('同家族旧版本被 hasSave 接纳', (await s.hasSave()) === true, olderStyle);
        const skewLoaded = await s.loadGame();
        note('同家族旧版本可正常读档', !!skewLoaded && skewLoaded.seed === 4242, skewLoaded ? ('seed=' + skewLoaded.seed) : 'null');
      }

      const otherFamily = family === 'nether' ? 'end' : 'nether';
      await putRec(slotName, { ...legacy, worldStyle: otherFamily + '-v' + verNow });
      await delAll('mc2:');
      note('跨家族存档被拒绝', (await s.hasSave()) === false, otherFamily + '-v' + verNow);

      await putRec(slotName, { ...legacy, worldStyle: family + '-v' + (verNow + 1) });
      await delAll('mc2:');
      note('未来版本存档被拒绝', (await s.hasSave()) === false, family + '-v' + (verNow + 1));

      await putRec(slotName, legacy);
      await delAll('mc2:');
    }

    /* —— 3. 存档 → 自动迁移为分段格式 —— */
    s.markGameStarted();
    await s.saveGame();
    await new Promise(r => setTimeout(r, 400)); // 等备份轮转
    const afterKeys = await keys();
    const hasManifest = afterKeys.some(k => String(k).startsWith('mc2:' + slotName + ':manifest'));
    const legacyGone = !(await keys()).includes(slotName);
    note('迁移后出现分段清单', hasManifest, afterKeys.filter(k => String(k).startsWith('mc2:')).length + ' 条分段记录');
    note('迁移后旧版单条大记录已删除', legacyGone);

    /* —— 4. 分段读档结果与写前一致 —— */
    const segLoaded = await s.loadGame();
    note('分段读档非空', !!segLoaded);
    if (segLoaded) {
      const built = s.buildSave();
      note('分段读档：ver/seed 一致', segLoaded.ver === built.ver && segLoaded.seed === built.seed,
        'ver=' + segLoaded.ver + ' seed=' + segLoaded.seed);
      note('分段读档：编辑表区块数一致',
        Object.keys(segLoaded.edits || {}).length === Object.keys(built.edits || {}).length,
        Object.keys(segLoaded.edits || {}).length + ' vs ' + Object.keys(built.edits || {}).length);
      let same = true;
      for (const k of Object.keys(built.edits || {})) {
        if (JSON.stringify(built.edits[k]) !== JSON.stringify((segLoaded.edits || {})[k])) { same = false; break; }
      }
      note('分段读档：每个区块的编辑内容一致', same);
      note('分段读档：玩家状态一致', segLoaded.player.x === built.player.x && segLoaded.player.health === built.player.health);
      note('分段读档：物品栏一致', JSON.stringify(segLoaded.inv) === JSON.stringify(built.inv));
      note('分段读档：箱子内容一致', JSON.stringify(segLoaded.chests) === JSON.stringify(built.chests));
      note('分段读档：字段数一致', Object.keys(segLoaded).length === Object.keys(built).length,
        Object.keys(segLoaded).length + ' vs ' + Object.keys(built).length);
    }

    /* —— 5. 备份轮转 + 恢复 —— */
    const bk = await s.restoreBackup(1);
    note('备份槽 1 可读', !!bk && bk.ver >= 1 && bk.ver <= 4, bk ? ('ver=' + bk.ver + ' seed=' + bk.seed) : 'null');
    const restored = await s.restoreFromBackupSlot(1);
    note('备份恢复写回主槽', restored === true);
    const afterRestore = await s.loadGame();
    note('恢复后仍可读档', !!afterRestore, afterRestore ? ('seed=' + afterRestore.seed) : 'null');
    const hasSaveAfter = await s.hasSave();
    note('恢复后 hasSave 为真', hasSaveAfter === true);

    /* —— 6. 清档 —— */
    const cleared = await s.clearSave();
    note('清档成功', cleared === true);
    const hasSaveAfterClear = await s.hasSave();
    note('清档后 hasSave 为假', hasSaveAfterClear === false);
    const clearKeys = await keys();
    note('清档后分段记录全部删除', !clearKeys.some(k => String(k).startsWith('mc2:' + slotName)),
      clearKeys.filter(k => String(k).startsWith('mc2:')).length + ' 条残留');
  } catch (e) {
    out.error = String((e && e.stack) || e);
  }
  return out;
})()`;

let failures = 0;
/* 两趟：自然页（natural-v1，版本固定）与奇观页（fantasy-vNN，会随 WORLDGEN_VERSION 变）。
 * 版本漂移契约必须在奇观页验证，因为只有它的风格串带生成版本号。
 *
 * 两趟**并行**：每趟各自的端口 = 各自的 origin = IndexedDB 天然隔离；探针只碰本页
 * 自己的库存档，不共享状态。串行时两趟的墙钟是相加（boot 11s + 6s + 两次 Chrome 冷启），
 * 实测 55s；并行后整步墙钟 = 较慢那一趟，是浏览器分段的关键路径。 */
const PASSES = [
  { label: 'natural', query: '&fresh=1&pool=0' },
  { label: 'fantasy', query: '&world=fantasy&fresh=1&pool=0' },
];
const passResults = await Promise.all(PASSES.map(async (pass, idx) => {
  const dbg = debug + idx;
  const claim2 = idx === 0 ? claim : await claimPort(8795, root);
  let localFailures = 0;
  try {
    await withBrowser({
      root,
      port: claim2.port,
      debug: dbg,
      profile: path.join(root, 'node_modules', '.tmp', 'save-compat-' + pass.label + '-' + Date.now()),
      profilePrefix: 'save-compat-' + pass.label + '-',
      extraChromeArgs: ['--window-size=1024,768'],
      untilTimeout: 150000,
      untilInterval: 250,
    }, async (ctx) => {
      const { send, evaluate } = ctx;
      const t0 = Date.now();
      await send('Runtime.enable');
      await send('Page.enable');
      await send('Page.navigate', { url: `${ctx.base}/index.html?${pass.query}` });
      // 就绪信号用 __mcSaveReady（initSave 完成），不是 __mcSaveStats（模块加载即存在）。
      // 两者之差就是「与 4 个 autotest 分片并发时整组假失败」的根因。
      await ctx.until(async () => {
        try { return await evaluate('globalThis.__mcSaveReady === true'); } catch { return false; }
      }, 60000, 200);
      const readyState = await evaluate('globalThis.__mcSaveReady');
      if (readyState !== true) throw new Error('存档层未就绪（__mcSaveReady=' + readyState + '）');
      const tBoot = Date.now();
      const res = await evaluate(PAGE);
      const tProbe = Date.now();
      console.log(`[compat] ${pass.label} boot=${tBoot - t0}ms probe=${tProbe - tBoot}ms`);
      console.log('--- ' + pass.label + ' ---');
      if (!res || res.error) {
        console.error('COMPAT PROBE ERROR:', res && res.error);
        localFailures++;
      } else {
        console.log('slot = ' + res.slotName + ' style = ' + (res.style || '(未测)'));
        for (const st of res.steps) {
          if (!st.ok) localFailures++;
          console.log((st.ok ? 'PASS ' : 'FAIL ') + st.name + (st.detail ? ' — ' + st.detail : ''));
        }
      }
    });
  } catch (e) {
    console.error(`COMPAT PASS ERROR (${pass.label}): ${e && e.message || e}`);
    localFailures += 1;
  } finally {
    if (idx !== 0) releasePort(claim2);
  }
  return localFailures;
}));
failures = passResults.reduce((a, b) => a + b, 0);

releasePort(claim);
console.log(failures ? ('SAVE COMPAT FAILED: ' + failures + ' 项') : 'SAVE COMPAT ALL PASS');
process.exit(failures ? 1 : 0);
