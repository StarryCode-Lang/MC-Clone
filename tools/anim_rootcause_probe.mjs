// F2 动画取证·根因探针（第一轮：只判根因，不采正式序列）。
//
// 判据顺序：
//  H4 模块身份：动态 import('/src/entities.ts') 拿到的数组/函数引用，与运行时 GAME 暴露的是否同一实例。
//  H1 dt=0：updateMobs 被调用（frames 增长）但传入 dt 序列全为 0。
//  H2 提前 continue：frames 增长、dt 非零，但探针生成的 mob 始终没走到 pose 分支。
//  H3 已知解释力不足：速度全由 AI 位移、脚本只置 moving 标志——解释不了 atkAnimT 不衰减，仅作排除记录。
//
// 端口：服务 8792（占用则 8794），Chrome 调试 9456，独立 profile；不碰 8765。
// 输出：test/artifacts/structures-audit/anim/rootcause.json
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, pause, provenance } from '../test/_browser_harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit', 'anim');
fs.mkdirSync(art, { recursive: true });

const SEED = 1337;

function portFree(p) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(p, '127.0.0.1', () => srv.close(() => resolve(true)));
  });
}

const evidence = {
  meta: {},
  h4: null,
  diag: { baseline: null, series: [], attack: [], dying: [] },
  perMob: [],
  verdicts: { H1: null, H2: null, H3: null, H4: null },
  errors: [],
};

const SNAP = `(m)=>({
  type:m.type, branch:m.__diagBranch ?? null, moving:!!m.moving, runGait:!!m.runGait,
  aiState:m.aiState, atkAnimT:+(m.atkAnimT??0).toFixed(3), phase:+(m.phase??0).toFixed(3),
  hurtT:+(m.hurtT??0).toFixed(3), dying:m.dying===undefined?null:+(m.dying).toFixed(3),
  legRot:m.legs.map(l=>+l.rotation.x.toFixed(3)),
  armRot:m.arms?m.arms.map(a=>+a.rotation.x.toFixed(3)):null,
  wingRot:m.wings?m.wings.map(w=>+w.rotation.z.toFixed(3)):null,
  tailRot:m.tail?+m.tail.rotation.y.toFixed(3):null,
  groupRotZ:+m.group.rotation.z.toFixed(3), groupRotX:+m.group.rotation.x.toFixed(3),
  posY:+m.group.position.y.toFixed(3),
  opacity:m.mats.map(p=>+(p.mat.opacity??1).toFixed(2)),
})`;

const DIAG_READ = `(()=>{
  const D=globalThis.__mcAnimDiag; if(!D) return null;
  const seq=D.dtSeq||[];
  return { frames:D.frames, lastDt:+D.lastDt.toFixed(5), dtZero:D.dtZero, mobCount:D.mobCount,
    mobClock:+D.mobClock.toFixed(3), branchHits:D.branchHits,
    dtTail:seq.slice(-20), dtN:seq.length,
    dtMin:seq.length?Math.min(...seq):null, dtMax:seq.length?Math.max(...seq):null };
})()`;

async function pickPort() {
  if (await portFree(8792)) return 8792;
  if (await portFree(8794)) return 8794;
  throw new Error('8792/8794 均被占用');
}

const PORT = await pickPort();

await withBrowser({
  root, port: PORT,
  chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  debug: 9456,
  profile: path.join(root, 'node_modules', '.tmp', `anim-rc-${Date.now()}`),
  profilePrefix: 'anim-rc-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 90000,
}, async (ctx) => {
  const { evaluate, send, until, errors } = ctx;
  const prov = await provenance(root);
  evidence.meta = { seed: SEED, port: PORT, debug: 9456, ...prov, capturedAt: new Date().toISOString(), viewport: '1365x900' };

  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${PORT}/?world=fantasy&seed=${SEED}&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0&probe=1` });
  await until(() => evaluate('!!window.GAME'), 60000, 250);
  await pause(1500);

  evidence.meta.mcPlaying = await evaluate('globalThis.__mcPlaying ?? null');
  evidence.meta.rendererReady = await evaluate('!!globalThis.__rendererState ? globalThis.__rendererState.ready : null');

  // —— H4：模块实例身份核对 ——
  evidence.h4 = await evaluate(`(async()=>{
    const E1=await import('/src/entities.ts');
    const E2=await import('/src/entities.ts');
    const snap=window.GAME.serializeMobs();
    return {
      sameImport: E1.mobs===E2.mobs,
      fnEqual: E1.serializeMobs===window.GAME.serializeMobs,
      probeLen: E1.mobs.length,
      gameLen: snap.length,
      lenEqual: E1.mobs.length===snap.length,
      gameSnapshotSample: snap.slice(0,3),
    };
  })()`);

  // 开启诊断并采基线
  await evaluate('(globalThis.__mcAnimDiag = globalThis.__mcAnimDiag || {enabled:false,frames:0,dtSeq:[],dtZero:0,branchHits:{},lastDt:0,mobClock:0,mobCount:0}).enabled=true; true');
  await pause(300);
  evidence.diag.baseline = await evaluate(DIAG_READ);

  // 生成一只僵尸（探针路径），随后逐拍读诊断 + 目标个体
  const spawn = await evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const m=E.spawnMobAt(x+1, z+1, 'zombie');
    return { index:E.mobs.indexOf(m), type:m.type, legs:m.legs.length, arms:m.arms?m.arms.length:0 };
  })()`);
  evidence.spawn = spawn;

  const sampleTarget = async (tag) => {
    const row = { tag, t: Date.now(), diag: await evaluate(DIAG_READ) };
    row.mobs = await evaluate(`(async()=>{
      const E=await import('/src/entities.ts');
      return E.mobs.slice(0,16).map(${SNAP});
    })()`);
    evidence.diag.series.push(row);
    return row;
  };

  for (const step of [0, 250, 600, 1200]) {
    if (step > 0) await pause(step);
    await sampleTarget(`t+${step}ms`);
  }

  // 攻击挥臂起播：看 atkAnimT 是否随 dt 衰减、右臂是否抬落
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const m=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
    if(m){ m.aiState='attack'; m.atkAnimT=0.32; } return !!m;
  })()`);
  for (const step of [0, 50, 110, 180, 260, 340]) {
    if (step > 0) await pause(step === 50 ? 50 : 60);
    const row = await evaluate(`(async()=>{
      const E=await import('/src/entities.ts');
      const m=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
      if(!m) return null;
      return { t:Date.now(), atkAnimT:+(m.atkAnimT??0).toFixed(3), aiState:m.aiState,
        armRot:m.arms?m.arms.map(a=>+a.rotation.x.toFixed(3)):null, phase:+(m.phase??0).toFixed(3) };
    })()`);
    evidence.diag.attack.push(row);
  }

  // 死亡序列：dying 是否衰减、侧倒/下沉/渐隐是否推进
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const m=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
    if(m){ m.dying=1.2; m.deathDir=1; } return !!m;
  })()`);
  for (const step of [0, 150, 350, 600, 900]) {
    if (step > 0) await pause(step === 150 ? 150 : 220);
    const row = await evaluate(`(async()=>{
      const E=await import('/src/entities.ts');
      const m=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
      if(!m) return null;
      const snap=${SNAP}; return { t:Date.now(), ...snap(m) };
    })()`);
    evidence.diag.dying.push(row);
  }

  evidence.errors = errors.map((e) => {
    const ex = e?.exceptionDetails ?? e;
    const msg = ex?.exception?.description || ex?.text || JSON.stringify(ex);
    return String(msg).slice(0, 300);
  });
});

// —— 判定（确定性，基于上面采集到的原始数据）——
const h4 = evidence.h4 || {};
evidence.verdicts.H4 = {
  holds: h4.fnEqual === false || h4.lenEqual === false || h4.sameImport === false,
  evidence: h4,
  note: 'fnEqual/lenEqual/sameImport 任一为 false 即模块实例不一致（探针拿到副本数组）。',
};

const diagAll = [evidence.diag.baseline, ...evidence.diag.series.map((r) => r.diag)].filter(Boolean);
const frames = Math.max(0, ...diagAll.map((d) => d.frames || 0));
const dtSeq = diagAll.flatMap((d) => d.dtTail || []);
const dtZero = diagAll.reduce((a, d) => a + (d.dtZero || 0), 0);
const nonZeroDt = dtSeq.filter((x) => x > 0).length;

evidence.verdicts.H1 = {
  holds: frames > 0 && nonZeroDt === 0,
  evidence: { frames, dtZero, dtN: dtSeq.length, nonZeroDt, dtMin: dtSeq.length ? Math.min(...dtSeq) : null, dtMax: dtSeq.length ? Math.max(...dtSeq) : null },
  note: 'frames 增长说明 updateMobs 被调用；若非零 dt 帧数为 0 则 dt=0 假设成立。frames=0 属另一情况（循环未驱动模拟）。',
};

// H2：探针僵尸在任一帧走到的分支集合
const zombieBranches = new Set();
for (const row of evidence.diag.series) {
  for (const m of row.mobs || []) if (m.type === 'zombie') zombieBranches.add(m.branch);
}
const zombieAlive = (evidence.diag.series.at(-1)?.mobs || []).some((m) => m.type === 'zombie');
evidence.verdicts.H2 = {
  holds: frames > 0 && nonZeroDt > 0 && zombieAlive && !zombieBranches.has('pose'),
  evidence: { zombieBranches: [...zombieBranches], zombieAlive, branchHits: diagAll.at(-1)?.branchHits || {} },
  note: 'dt 非零但探针 mob 从未进 pose 分支 → 被提前 continue 截走。',
};

evidence.verdicts.H3 = {
  holds: false,
  evidence: '已知解释力不足：AI 位移通道解释不了 atkAnimT/ dying 计时不衰减（二者只依赖 dt，与位移无关），仅作排除项记录。',
};

if (frames === 0) {
  evidence.verdicts.loopNotDriven = {
    holds: true,
    evidence: { note: 'updateMobs frames 未增长：主循环未驱动模拟（simulationActive 门未开 / renderer 未就绪 / 探针帧未走真实循环）。', mcPlaying: evidence.meta.mcPlaying, rendererReady: evidence.meta.rendererReady },
  };
}

fs.writeFileSync(path.join(art, 'rootcause.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({
  port: PORT, frames, nonZeroDt, h4: evidence.verdicts.H4.holds,
  H1: evidence.verdicts.H1.holds, H2: evidence.verdicts.H2.holds,
  branches: [...zombieBranches], errors: evidence.errors.length,
}, null, 2));
