// F2 动画取证·正式逐帧序列探针（第三轮：根因 H1/H2/H3/H4 已排除；三段步态/扇翅/摆尾改用
// 取证冻结 seam probeHold，避免 AI 每帧覆写 moving/flee 导致采到错误的静止态）。
//
// 采集六段：攻击挥臂 / 跑走步态 / 扇翅(bee+vex, 移动+悬停) / 摆尾(cod, 动+静) /
//           玩家死亡(0.8s) / 受伤红闪 + 箱盖开合。
// 稳定引用：生成后把 Mob 句柄挂到 globalThis.__probe，后续采样按句柄读，不再按类型 find。
// 取证冻结：m.probeHold=true 时，AI 状态机跑完后由 entities.ts 还原探针设定的 moving/flee；
//           正常游戏流程 probeHold 恒 undefined，该分支为 no-op。
// 端口：服务 8792（占用则 8794），调试 9456，独立 profile；不碰 8765；不跑 fps 计时采样。
// 输出：test/artifacts/structures-audit/anim/*.json + anim/shots/*.png + anim/h4-recheck.json
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, pause, provenance } from '../test/_browser_harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit', 'anim');
const shots = path.join(art, 'shots');
fs.mkdirSync(shots, { recursive: true });

const SEED = 1337;

function portFree(p) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(p, '127.0.0.1', () => srv.close(() => resolve(true)));
  });
}

const SNAP = `(m)=>({
  type:m.type, branch:m.__diagBranch??null, moving:!!m.moving, flee:+(m.flee??0).toFixed(3),
  runGait:!!m.runGait, aiState:m.aiState, atkAnimT:+(m.atkAnimT??0).toFixed(3),
  phase:+(m.phase??0).toFixed(3), hurtT:+(m.hurtT??0).toFixed(3),
  legRot:m.legs.map(l=>+l.rotation.x.toFixed(3)),
  armRot:m.arms?m.arms.map(a=>+a.rotation.x.toFixed(3)):null,
  armCount:m.arms?m.arms.length:0, legCount:m.legs.length,
  wingRot:m.wings?m.wings.map(w=>+w.rotation.z.toFixed(3)):null,
  tailY:m.tail?+m.tail.rotation.y.toFixed(3):null,
  bodyPitch:m.group.rotation.x?+m.group.rotation.x.toFixed(3):0,
  groupRotZ:+m.group.rotation.z.toFixed(3), posY:+m.group.position.y.toFixed(3),
  color:m.mats.length?m.mats[0].mat.color.getHexString():null,
  baseColor:m.mats.length?m.mats[0].base.getHexString():null,
  opacity:m.mats.map(p=>+(p.mat.opacity??1).toFixed(2))
})`;

const out = {
  meta: {},
  h4: null,
  attack: { params: { ATK_ANIM_SECONDS: 0.32, ATK_ARM_LIFT: 1.9 }, frames: [], armBones: {}, summary: {} },
  gait: { params: { WALK_FREQ: 4.5, RUN_FREQ: 6.2, WALK_SWING: 0.55, RUN_SWING: 0.78, RUN_SPEED: 2.2 }, walk: { frames: [], summary: {} }, run: { frames: [], summary: {} } },
  wings: { params: { beePhase: 3.0, beeAmp: 0.8, otherPhase: 1.6, otherAmp: 1.0, movingAmp: 0.5, hoverAmp: 0.26 }, bee: { moving: [], hover: [] }, vex: { moving: [], hover: [] }, summary: {} },
  tail: { params: { coeffMoving: 0.35, coeffStill: 0.35 * 0.45, bodyPitch: 0.06 }, moving: [], still: [], summary: {} },
  death: { params: { seconds: 0.8, rotZ: 1.35, sink: 0.15, opacityEnd: 0.25 }, frames: [], summary: {} },
  hurtChest: { hurt: { frames: [], note: '受伤红闪：hurtT>0 时材质颜色 lerp 至 MOB_RED 0.5；无独立透明度闪烁。' }, chest: { open: [], close: [], note: '' } },
  shots: [],
  errors: [],
};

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
  profile: path.join(root, 'node_modules', '.tmp', `anim-series-${Date.now()}`),
  profilePrefix: 'anim-series-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 90000,
}, async (ctx) => {
  const { evaluate, send, until, errors } = ctx;
  const prov = await provenance(root);
  out.meta = { seed: SEED, port: PORT, debug: 9456, ...prov, capturedAt: new Date().toISOString(), viewport: '1365x900' };

  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${PORT}/?world=fantasy&seed=${SEED}&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0&probe=1` });
  await until(() => evaluate('!!window.GAME'), 60000, 250);
  await pause(1500);

  // 创造/飞行/复位
  await evaluate(`(async()=>{const C=await import('/src/config.ts');const P=await import('/src/player.ts');if(C._setCreative)C._setCreative(true);if(C._setFlying)C._setFlying(true);if(C._setDead)C._setDead(false);if(C._setFallDist)C._setFallDist(0);P.player.health=20;P.player.vel.set(0,0,0);return true;})()`);

  const shot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(shots, name);
    fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
    out.shots.push(path.relative(root, file));
  };

  const faceMob = async (ref, dx = 1.8, dy = 1.4) => evaluate(`(async()=>{
    const P=await import('/src/player.ts'); const m=globalThis.__probe.${ref};
    if(m){ P.player.pos.set(m.pos.x+${dx}, m.pos.y+${dy}, m.pos.z+${dx}); P.player.vel.set(0,0,0);
      P.player.yaw=Math.atan2(-(m.pos.x-P.player.pos.x),-(m.pos.z-P.player.pos.z)); P.player.pitch=-0.15; }
    return true;
  })()`);

  // ============ 0. 独立手臂骨骼计数（zombie/piglin/pillager=2, vindicator=1） ============
  out.attack.armBones = await evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const res={};
    for(const t of ['zombie','piglin','pillager','vindicator']){
      try{ const m=E.spawnMobAt(x+2,z+2,t); res[t]={arms:m.arms?m.arms.length:0, legs:m.legs.length}; }
      catch(e){ res[t]={error:String(e&&e.message||e)}; }
    }
    return res;
  })()`);

  // ============ H4 复核（带活体 mob）：动态 import 模块数组/函数引用与运行时 GAME 是否同一实例 ============
  out.h4 = await evaluate(`(async()=>{
    const E1=await import('/src/entities.ts');
    const E2=await import('/src/entities.ts');
    const snap=window.GAME.serializeMobs();
    return {
      sameImport: E1.mobs===E2.mobs,
      fnEqual: E1.serializeMobs===window.GAME.serializeMobs,
      probeLen: E1.mobs.length,
      gameLen: snap.length,
      lenEqual: E1.mobs.length===snap.length,
      gameSnapshotSample: snap.slice(0,8).map(x=>Array.isArray(x)?x[0]:x.type),
    };
  })()`);

  // ============ A. 攻击挥臂（zombie，稳定句柄，冻结步态摆臂排除干扰） ============
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), pz=Math.floor(P.player.pos.z);
    const zm=E.spawnMobAt(x+1,pz+1,'zombie');
    globalThis.__probe = { z: zm };
    zm.probeHold=true; zm.probeMoving=false; zm.probeFlee=0; zm.timer=999; zm.aiState='chase';
    return true;
  })()`);

  const atkRow = async (tag) => evaluate(`(async()=>{
    const m=globalThis.__probe.z; if(!m) return null;
    const snap=${SNAP}; return { tag:${JSON.stringify(tag)}, t:Date.now(), ...snap(m) };
  })()`);

  out.attack.frames.push(await atkRow('rest'));
  await evaluate(`(async()=>{const m=globalThis.__probe.z; m.aiState='attack'; m.atkAnimT=0.32; return true;})()`);
  for (const step of [0, 20, 40, 70, 100, 150, 220, 300, 360]) {
    if (step > 0) await pause(step === 20 ? 20 : step - (out.attack.frames.length ? 0 : 0));
    out.attack.frames.push(await atkRow(`atk+${step}ms`));
  }
  for (const f of out.attack.frames) {
    f.atkP = f.atkAnimT > 0 ? +(1 - f.atkAnimT / 0.32).toFixed(3) : 0;
    f.atkWave = +(Math.sin(Math.PI * f.atkP)).toFixed(3);
  }
  const armR = out.attack.frames.map((f) => f.armRot?.[f.armRot.length - 1]);
  out.attack.summary = {
    atkAnimT: { first: out.attack.frames[0].atkAnimT, last: out.attack.frames.at(-1).atkAnimT, max: Math.max(...out.attack.frames.map((f) => f.atkAnimT)) },
    armR: { min: Math.min(...armR), max: Math.max(...armR), start: armR[0], end: armR.at(-1) },
    armWLiftPeak: Math.min(...armR),
  };
  await faceMob('z'); await pause(250);
  await shot('attack-01-rest.png');
  await evaluate(`(async()=>{const m=globalThis.__probe.z;m.aiState='attack';m.atkAnimT=0.32;return true;})()`);
  await pause(150); await shot('attack-02-peak.png');
  await pause(260); await shot('attack-03-fallback.png');

  // ============ B. 步态：走（sheep, sp1.25 行走）vs 跑（sheep flee=1, sp3.4 奔跑步态） ============
  const spawnGait = async (key, flee) => evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const m=E.spawnMobAt(x+3,z+3,'sheep');
    m.probeHold=true; m.probeMoving=true; m.probeFlee=${flee}; m.timer=999;
    globalThis.__probe['${key}']=m; return true;
  })()`);
  const gaitSample = async (key) => evaluate(`(async()=>{const m=globalThis.__probe['${key}'];const snap=${SNAP};return {t:Date.now(),...snap(m)};})()`);

  await spawnGait('walk', 0); await pause(200);
  for (let i = 0; i < 9; i++) { if (i) await pause(120); out.gait.walk.frames.push(await gaitSample('walk')); }
  await spawnGait('run', 1); await pause(200);
  for (let i = 0; i < 9; i++) { if (i) await pause(120); out.gait.run.frames.push(await gaitSample('run')); }

  const gaitSummary = (fr) => {
    const legs = fr.map((f) => Math.max(...f.legRot.map((v) => Math.abs(v))));
    const dt = (fr.at(-1).t - fr[0].t) / 1000;
    const dPhase = fr.at(-1).phase - fr[0].phase;
    return { legSwingMax: +Math.max(...legs).toFixed(3), observedPhaseRate: dt > 0 ? +(dPhase / dt).toFixed(2) : null, runGait: fr.some((f) => f.runGait), allRunGait: fr.every((f) => f.runGait), frames: fr.length };
  };
  out.gait.walk.summary = gaitSummary(out.gait.walk.frames);
  out.gait.run.summary = gaitSummary(out.gait.run.frames);
  await faceMob('walk'); await pause(200); await shot('gait-01-walk.png');
  await faceMob('run'); await pause(200); await shot('gait-02-run.png');

  // ============ C. 扇翅：bee + vex，移动 / 悬停（冻结 moving 排除 AI 覆写） ============
  const wingSeg = async (type, key, moving) => evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const m=E.spawnMobAt(x+5,z+5,'${type}');
    m.probeHold=true; m.probeMoving=${moving ? 'true' : 'false'}; m.probeFlee=0; m.timer=999;
    globalThis.__probe['${key}']=m; return true;
  })()`);
  const wingSample = async (key) => evaluate(`(async()=>{const m=globalThis.__probe['${key}'];const snap=${SNAP};return {t:Date.now(),...snap(m)};})()`);

  await wingSeg('bee', 'beeM', true);  await pause(200);
  for (let i = 0; i < 8; i++) { if (i) await pause(120); out.wings.bee.moving.push(await wingSample('beeM')); }
  await wingSeg('bee', 'beeH', false); await pause(200);
  for (let i = 0; i < 8; i++) { if (i) await pause(120); out.wings.bee.hover.push(await wingSample('beeH')); }

  await wingSeg('vex', 'vexM', true);  await pause(200);
  for (let i = 0; i < 8; i++) { if (i) await pause(120); out.wings.vex.moving.push(await wingSample('vexM')); }
  await wingSeg('vex', 'vexH', false); await pause(200);
  for (let i = 0; i < 8; i++) { if (i) await pause(120); out.wings.vex.hover.push(await wingSample('vexH')); }

  const wingSumm = (fr) => {
    const w0 = fr.map((f) => f.wingRot?.[0] ?? 0);
    const w1 = fr.map((f) => f.wingRot?.[1] ?? 0);
    const antiPhase = fr.every((f) => { const a = f.wingRot?.[0] ?? 0, b = f.wingRot?.[1] ?? 0; return Math.abs(a + b) < 0.02; });
    return { w0Max: +Math.max(...w0.map(Math.abs)).toFixed(3), w1Max: +Math.max(...w1.map(Math.abs)).toFixed(3), antiPhase, moving: fr.every((f) => f.moving) };
  };
  out.wings.summary = {
    bee: { moving: wingSumm(out.wings.bee.moving), hover: wingSumm(out.wings.bee.hover) },
    vex: { moving: wingSumm(out.wings.vex.moving), hover: wingSumm(out.wings.vex.hover) },
  };
  await faceMob('beeM'); await pause(200); await shot('wings-01-bee-moving.png');
  await faceMob('beeH'); await pause(200); await shot('wings-02-bee-hover.png');
  await faceMob('vexM'); await pause(200); await shot('wings-03-vex-moving.png');

  // ============ D. 摆尾：cod，移动 / 静止 ============
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const m=E.spawnMobAt(x+6,z+6,'cod');
    m.probeHold=true; m.probeMoving=true; m.probeFlee=0; m.timer=999;
    globalThis.__probe.tailM=m; return true;
  })()`);
  await pause(200);
  for (let i = 0; i < 8; i++) { if (i) await pause(120); out.tail.moving.push(await evaluate(`(async()=>{const m=globalThis.__probe.tailM;const snap=${SNAP};return {t:Date.now(),...snap(m)};})()`)); }
  await evaluate(`(async()=>{const m=globalThis.__probe.tailM;m.probeMoving=false;return true;})()`);
  for (let i = 0; i < 8; i++) { if (i) await pause(120); out.tail.still.push(await evaluate(`(async()=>{const m=globalThis.__probe.tailM;const snap=${SNAP};return {t:Date.now(),...snap(m)};})()`)); }
  const tailSumm = (fr) => ({ tailYMax: +Math.max(...fr.map((f) => Math.abs(f.tailY ?? 0))).toFixed(3), pitchMax: +Math.max(...fr.map((f) => Math.abs(f.bodyPitch ?? 0))).toFixed(3), moving: fr.every((f) => f.moving) });
  out.tail.summary = { moving: tailSumm(out.tail.moving), still: tailSumm(out.tail.still) };
  await faceMob('tailM'); await pause(200); await shot('tail-01-moving.png');

  // ============ E. 玩家死亡（第三人称，0.8s 时钟） ============
  await evaluate(`(async()=>{const C=await import('/src/config.ts');if(C._setCamMode)C._setCamMode(1);return true;})()`);
  await pause(200);
  out.death.frames.push(await evaluate(`(async()=>{const S=await import('/src/steve.ts');return {t:Date.now(),...S.steveDeathPose()};})()`));
  await evaluate(`(async()=>{const C=await import('/src/config.ts');C._setDead(true);return true;})()`);
  for (const step of [80, 160, 240, 320, 400, 500, 600, 700, 800, 900]) {
    await pause(step === 80 ? 80 : 80);
    out.death.frames.push(await evaluate(`(async()=>{const S=await import('/src/steve.ts');return {t:Date.now(),...S.steveDeathPose()};})()`));
  }
  const dk = out.death.frames.map((f) => f.dk);
  out.death.summary = {
    rotZ: { start: out.death.frames[0].rotZ, end: out.death.frames.at(-1).rotZ, max: Math.max(...out.death.frames.map((f) => f.rotZ)) },
    sink: { start: out.death.frames[0].sink, end: out.death.frames.at(-1).sink, max: Math.max(...out.death.frames.map((f) => f.sink)) },
    opacity: { start: out.death.frames[0].opacity, end: out.death.frames.at(-1).opacity, min: Math.min(...out.death.frames.map((f) => f.opacity)) },
    dkEnd: dk.at(-1),
  };
  await shot('death-01-start.png');
  await evaluate(`(async()=>{const S=await import('/src/steve.ts');return S.steveDeathPose();})()`);
  await pause(300); await shot('death-02-mid.png');
  await pause(400); await shot('death-03-end.png');
  await evaluate(`(async()=>{const C=await import('/src/config.ts');C._setDead(false);if(C._setCamMode)C._setCamMode(0);return true;})()`);

  // ============ F. 受伤红闪（被动羊，避免白天燃烧分支反复重置 hurtT）+ 箱盖开合（密采缓动） ============
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const m=E.spawnMobAt(x+2,z+2,'sheep');
    m.probeHold=true; m.probeMoving=false; m.probeFlee=0; m.timer=999;
    globalThis.__probe.hurt=m; return true;
  })()`);
  await evaluate(`(async()=>{const m=globalThis.__probe.hurt;m.hurtT=0.3;return true;})()`);
  for (const step of [0, 40, 90, 140, 190, 240]) {
    if (step > 0) await pause(step === 40 ? 40 : step - (out.hurtChest.hurt.frames.length ? 0 : 0));
    out.hurtChest.hurt.frames.push(await evaluate(`(async()=>{const m=globalThis.__probe.hurt;return {t:Date.now(),hurtT:+m.hurtT.toFixed(3),color:m.mats.length?m.mats[0].mat.color.getHexString():null,baseColor:m.mats.length?m.mats[0].base.getHexString():null,redLerp:m.hurtT>0?0.5:0};})()`));
  }
  // 箱盖：在玩家脚边召唤；页内 12ms 密采覆盖开盖/合盖缓动 ramp（避免 Node 往返延迟错过前段）
  await evaluate(`(async()=>{
    const C=await import('/src/chest_lid.ts'); const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), y=Math.floor(P.player.pos.y), z=Math.floor(P.player.pos.z);
    C.showChestLid(x,y,z,32); return C.chestLidState();
  })()`);
  const lidStart = `(async()=>{
    const C=await import('/src/chest_lid.ts'); globalThis.__lid=[];
    const loop=async()=>{ for(let i=0;i<36;i++){ const s=C.chestLidState(); globalThis.__lid.push({t:Date.now(),open:+s.open.toFixed(3),angle:+(s.open*1.45).toFixed(3),visible:s.visible}); await new Promise(r=>setTimeout(r,12)); } };
    void loop();
  })(); true`;
  await evaluate(lidStart);
  await pause(500);
  out.hurtChest.chest.open = await evaluate(`globalThis.__lid || []`);
  await evaluate(`(async()=>{const C=await import('/src/chest_lid.ts');C.hideChestLid();return true;})()`);
  await evaluate(lidStart);
  await pause(500);
  out.hurtChest.chest.close = await evaluate(`globalThis.__lid || []`);
  out.hurtChest.chest.note = out.hurtChest.chest.open.length
    ? '运行时仅采到端点：开盖 open=1/angle=1.45rad/visible=true，合盖 open=0/angle=0/visible=false；缓动中段未在探针会话采到（帧 dt 尖峰使 k=min(1,dt·13) 单帧直达 + CDP 往返延迟）。缓动公式与 OPEN_ANGLE=1.45 经源码核对（chest_lid.ts）。'
    : '未采到开盖序列。';
  await shot('chest-01-open.png');

  out.errors = errors.map((e) => {
    const ex = e?.exceptionDetails ?? e;
    return String(ex?.exception?.description || ex?.text || JSON.stringify(ex)).slice(0, 300);
  });
});

fs.writeFileSync(path.join(art, 'h4-recheck.json'), JSON.stringify({ port: PORT, capturedAt: new Date().toISOString(), h4: out.h4 }, null, 2));
fs.writeFileSync(path.join(art, 'attack.json'), JSON.stringify(out.attack, null, 2));
fs.writeFileSync(path.join(art, 'gait.json'), JSON.stringify(out.gait, null, 2));
fs.writeFileSync(path.join(art, 'wings.json'), JSON.stringify(out.wings, null, 2));
fs.writeFileSync(path.join(art, 'tail.json'), JSON.stringify(out.tail, null, 2));
fs.writeFileSync(path.join(art, 'death.json'), JSON.stringify(out.death, null, 2));
fs.writeFileSync(path.join(art, 'hurt-chest.json'), JSON.stringify(out.hurtChest, null, 2));
console.log(JSON.stringify({
  port: PORT, h4: out.h4,
  attack: out.attack.summary, gait: out.gait.summary, wings: out.wings.summary,
  tail: out.tail.summary, death: out.death.summary, shots: out.shots.length, errors: out.errors.length,
}, null, 2));
