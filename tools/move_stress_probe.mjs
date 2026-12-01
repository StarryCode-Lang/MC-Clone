// 临时诊断：高速飞行 + 持续转镜时，近景网格缺口、派发速率与掉帧归因。
import path from 'node:path';
import { withBrowser, cleanupStaleProfiles } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
await cleanupStaleProfiles(root, 'mov2-');
const mode = process.argv[2] || 'fly105';
const CLIMB = mode === 'climb';
const LINE = mode === 'line';
const STILL = mode === 'still';
const YAWONLY = mode === 'yaw';   // 只转镜不移动：分离「方向变化」与「位移」

await withBrowser({
  root, port: 8803, debug: 9483,
  profile: path.join(root, 'node_modules/.tmp', `mov2-${Date.now()}`),
  profilePrefix: 'mov2-',
  extraChromeArgs: ['--window-size=1300,800', '--enable-unsafe-swiftshader', ...(process.env.JSFLAGS ? ['--js-flags=' + process.env.JSFLAGS] : []), ...(process.env.CARGS ? process.env.CARGS.split(' ') : [])],
  untilTimeout: 90000,
}, async ({ send, evaluate, until, pause }) => {
  await send('Emulation.setDeviceMetricsOverride', { width: +(process.env.W||2560), height: +(process.env.H||1440), deviceScaleFactor: 1, mobile: false });
  const mn = process.env.MN ? '&mn=' + process.env.MN : '';
  const drsq = process.env.DRS === '0' ? '&drs=0' : '';
  const cbq = process.env.CBU ? '&cbu=' + process.env.CBU : '';
  const extra = process.env.EXTRA ? process.env.EXTRA : '';
  await send('Page.navigate', { url: `http://localhost:8803/?playing=1&rd=${process.env.RD || '16'}&fresh=1&time=6000${mn}${drsq}${cbq}${extra}` });
  await until(() => evaluate('!!window.GAME'));
  await pause(6000);
  await evaluate("(()=>{const o=document.getElementById('overlay');if(o)o.style.display='none';return true})()");
  await evaluate(`(async()=>{const p=await import('/src/player.ts');const cfg=await import('/src/config.ts');cfg._setCreative(true);cfg._setFlying(true);cfg._setDead(false);cfg._setFallDist(0);p.player.health=20;p.player.vel.set(0,0,0);return true})()`);
  await pause(4000);
  // 对照开关：PR=内部渲染倍率（配合 DRS=0 固定），CLOUDS=0 隐藏两层云（测 overdraw）
  if (process.env.PR) {
    const pr = Number(process.env.PR);
    await evaluate(`(async()=>{const c=await import('/src/config.ts');c._setRenderScale(${pr});return true})()`);
  }
  if (process.env.CLOUDS === '0') await evaluate("(async()=>{const r=await import('/src/render.ts');r.clouds.visible=false;r.clouds2.visible=false;return true})()");

  const res = await evaluate(`(async()=>{
    const {chunks, ckey} = await import('/src/world.ts');
    const {player} = await import('/src/player.ts');
    const {streamPerfSnapshot, NEAR_R} = await import('/src/mesher.ts');
    const {streamDiagnostics} = await import('/src/stream.ts');
    const {groupPerfStats, resetGroupPerfStats} = await import('/src/chunk_group.ts');
    const {farPerfStats, resetFarPerfStats} = await import('/src/far_lod.ts');
    const {stats: hzPerfStats, reset: resetHzPerfStats} = window.__mcHzPerf;
    const near = NEAR_R;
    const CLIMB = ${CLIMB};
    const LINE = ${LINE};
    const STILL = ${STILL};
    const YAWONLY = ${YAWONLY};
    const t0 = performance.now();
    const {drsScale} = await import('/src/drs.ts');
    const S = { dt: [], un: [], d: [], m: [], nw: [], q: [], sc: [], js: [], ph: [], farReb: [], hzB: [], app: [] };
    const state = new Map(); const flips = { gain: 0, lose: 0, toFar: 0, toNear: 0 }; const worst = new Map();
    const spikes = [];
    const attrib = {};
    let last = t0, phase = 0;
    let lastD = null, lastM = null;
    await new Promise(res => {
      const tick = now => {
        const dt = now - last; last = now; phase += dt;
        const s = dt / 1000, ang = phase / 1000 * 1.6;
        if (STILL) {
          // 静止对照：不移动不转镜，只留页面自身渲染 —— 用来分离「环境固定抖动」与「移动引发的抖动」。
          if (player.pos.y < 78) player.pos.y = 78;
        } else if (CLIMB) {
          player.pos.x += Math.sin(ang) * 40 * s;
          player.pos.z += Math.cos(ang) * 40 * s;
          player.pos.y += 55 * s;
          if (player.pos.y > 230) player.pos.y = 70;
        } else if (YAWONLY) {
          // 原地转镜：位置不动，只有朝向在 ±28° 之间摆 —— 判断抖动是否由「新方向上的可见集合变化」引起。
          if (player.pos.y < 78) player.pos.y = 78;
        } else if (LINE) {
          // 直线 105m/s 前进 + 左右扫视（±28°，周期 2s）：贴近「一直往前飞还回头看」的真实操作，
          // 不会像小半径绕圈那样让同一圈边界区块反复进出视距（那会污染频闪计数）。
          player.pos.z += 105 * s;
          if (player.pos.y < 78) player.pos.y = 78;
        } else {
          player.pos.x += Math.sin(ang) * 105 * s;
          player.pos.z += Math.cos(ang) * 105 * s;
          if (player.pos.y < 78) player.pos.y = 78;
        }
        player.vel.set(0, 0, 0);
        player.yaw = STILL ? 0.4 : (LINE || YAWONLY ? Math.sin(phase / 1000 * Math.PI) * 0.5 : ang);
        const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
        let un = 0;
        for (let dz = -near; dz <= near; dz++) for (let dx = -near; dx <= near; dx++) {
          if (dx * dx + dz * dz > near * near) continue;
          const c = chunks.get(ckey(pcx + dx, pcz + dz));
          if (c && !(c.mesh || c.wmesh)) un++;
        }
        const gp = groupPerfStats(); resetGroupPerfStats(); const fp = farPerfStats(); resetFarPerfStats(); const hzp = hzPerfStats(); resetHzPerfStats();
        // 频闪探针：统计每个区块「有网格 ↔ 无网格」「近景 ↔ 远景」的来回切换次数。
        // 玩家在边界来回几格就会触发一次 —— 观感就是方块忽隐忽现/忽粗忽细。
        for (let dz = -near - 1; dz <= near + 1; dz++) for (let dx = -near - 1; dx <= near + 1; dx++) {
          const key = (pcx + dx) + ',' + (pcz + dz);
          const cc = chunks.get(ckey(pcx + dx, pcz + dz));
          const s = cc ? (cc.lodFar ? 2 : 0) + ((cc.mesh || cc.wmesh) ? 1 : 0) : -1;
          const pv = state.get(key);
          if (pv !== undefined && pv !== -1 && s !== -1) {
            const pm = (pv & 1) === 1, nm = (s & 1) === 1;
            const pf = (pv & 2) === 2, nf = (s & 2) === 2;
            if (pm && !nm) { flips.lose++; }
            else if (!pm && nm) { flips.gain++; }
            if (!pf && nf) flips.toFar++;
            if (pf && !nf) flips.toNear++;
            if (pv !== s) worst.set(key, (worst.get(key) || 0) + 1);
          }
          state.set(key, s);
        }
        const st = streamDiagnostics();
        const sp = streamPerfSnapshot();
        S.ph.push(sp); S.farReb.push(fp.rebuilds); S.hzB.push(hzp.builds); S.app.push(sp.applyN || 0); S.dt.push(dt); S.js.push(Object.entries(sp).reduce((a,[k,v]) => k === 'nearWork' || k === 'applyN' || k === 'meshBuildN' || k === 'relightN' ? a : a + v, 0)); S.un.push(un); S.sc.push(drsScale()); S.nw.push(sp.nearWork || 0); S.q.push(st.queues.mesh);
        S.d.push(st.stats.dispatches.mesh - (lastD === null ? st.stats.dispatches.mesh : lastD));
        S.m.push(st.stats.mesh - (lastM === null ? st.stats.mesh : lastM));
        lastD = st.stats.dispatches.mesh; lastM = st.stats.mesh;
        // 归因分桶：把超帧帧按「本帧发生了什么」分账，判断 22ms 帧集中在哪类活动上
        {
          const tags = [];
          if ((sp.applyN || 0) > 0) tags.push('apply');
          if (gp.reallocs > 0) tags.push('realloc');
          if (gp.writes > 0) tags.push('gwrite');
          if (fp.rebuilds > 0) tags.push('farReb');
          if (hzp.builds > 0) tags.push('hzBuild');
          if (sp.nearWork > 0) tags.push('nearWork');
          if ((sp.pumpGen || 0) > 0) tags.push('gen');
          if ((sp.scan || 0) > 0) tags.push('scan');
          if ((sp.pumpMesh || 0) > 0) tags.push('pumpMesh');
          if (!tags.length) tags.push('idleFrame');
          for (const t of tags) {
            const b = attrib[t] || (attrib[t] = { n: 0, over: 0, ms: 0 });
            b.n++; b.ms += dt; if (dt > 16) b.over++;
          }
        }
        if (dt > 15) {
          const pick = {};
          for (const k of ['pumpApply', 'pumpMesh', 'pumpGen', 'scanNear', 'scanFar', 'far', 'horizon', 'group', 'flushDirty', 'refreshPending', 'memGc', 'applyN']) pick[k] = +(sp[k] || 0).toFixed(2);
          pick.reAlloc = gp.reallocs; pick.reMB = +(gp.reallocBytes / 1048576).toFixed(2); pick.w = gp.writes; pick.farReb = fp.rebuilds; pick.farV = fp.verts; pick.hzB = hzp.builds; pick.hzV = hzp.verts;
          spikes.push({ dt: +dt.toFixed(1), un, ...pick });
        }
        if (now - t0 >= 14000) return res();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const ql = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; };
    const sum = a => a.reduce((x, y) => x + y, 0);
    return {
      mode: CLIMB ? 'climb' : 'fly105', frames: S.dt.length,
      dt: { p50: +ql(S.dt, .5).toFixed(1), p95: +ql(S.dt, .95).toFixed(1), p99: +ql(S.dt, .99).toFixed(1), max: +ql(S.dt, 1).toFixed(1), over16: S.dt.filter(d => d > 15).length },
      unmeshed: { p50: ql(S.un, .5), p90: ql(S.un, .9), max: ql(S.un, 1) },
      dispatchPerSec: +(sum(S.d) / 14).toFixed(1),
      meshedPerSec: +(sum(S.m) / 14).toFixed(1),
      nearWorkPerFrame: +(sum(S.nw) / S.nw.length).toFixed(2),
      framesWithWork: +(S.nw.filter(v => v > 0).length / S.nw.length).toFixed(2),
      meshQueueAvg: +(sum(S.q) / S.q.length).toFixed(1),
      avgPhase: (() => { const o = {}; for (const k of Object.keys(S.ph[0])) { let v = 0; for (const p of S.ph) v += p[k]; o[k] = +(v / S.ph.length).toFixed(2); } return o; })(),
      totals: { farRebuildsPerSec: +(sum(S.farReb) / 14).toFixed(1), hzBuildsPerSec: +(sum(S.hzB) / 14).toFixed(1), appliesPerSec: +(sum(S.app) / 14).toFixed(1) },
      jsMs: { p50: +ql(S.js, .5).toFixed(2), p90: +ql(S.js, .9).toFixed(2), p99: +ql(S.js, .99).toFixed(2), avg: +(sum(S.js) / S.js.length).toFixed(2) },
      drs: { min: Math.min(...S.sc), max: Math.max(...S.sc), end: S.sc[S.sc.length-1] },
      flips, worstChunk: [...worst.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
      fps: +(S.dt.length * 1000 / Math.max(1, S.dt.reduce((a, b) => a + b, 0))).toFixed(2),
      spikes: spikes.slice(0, 14),
      attrib: Object.fromEntries(Object.entries(attrib).map(([k, v]) => [k, { n: v.n, over: v.over, overPct: +(100 * v.over / Math.max(1, v.n)).toFixed(1), avgMs: +(v.ms / Math.max(1, v.n)).toFixed(2) }])),
    };
  })()`);
  console.log(JSON.stringify(res, null, 1));
});




