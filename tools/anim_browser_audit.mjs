// 范围二/三浏览器取证（fantasy 会话）：独立端口 dev server（8792）+ 独立 Chrome profile（调试 9455）。
//
// 取证内容：
//  A. 代表结构 + 复核非文明站点同镜头截图（种子 1337；坐标/yaw-pitch/画质/后端/commit 入溯源）。
//  B. 生物按帧位姿采样：腿摆/手臂/翅膀/尾部枢轴角、受伤红闪、死亡侧倒/下沉/渐隐、步态跑走对比。
//  C. 攻击挥臂时间序列；箱盖开合角度序列；运行时异常收集。
//
// 输出：test/artifacts/structures-audit/browser-evidence.json + screenshots/*.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, pause, provenance } from '../test/_browser_harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit');
const shots = path.join(art, 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const SEED = 1337;
const PORT = 8792;

// 站点（fantasy 1337 真实站点，取自 instance-fantasy-1337.json）；相机站对角线 34 格、抬高 h+22 俯瞰
const SITES = [
  { id: 'pyramid', x: -23, z: -2097, h: 59 },
  { id: 'factory', x: 166, z: 609, h: 39 },
  { id: 'wizard', x: -1941, z: -2029, h: 44 },
  { id: 'circle', x: -1954, z: -2051, h: 42 },
  { id: 'citadel', x: -584, z: -519, h: 41 },
  { id: 'colossus', x: 1857, z: -2031, h: 44 },
  { id: 'giza', x: 1543, z: -924, h: 40 },
  { id: 'obelisk', x: -1068, z: -1896, h: 47 },
  { id: 'parthenon', x: 1661, z: -1684, h: 45 },
  { id: 'cathedral', x: -1376, z: -994, h: 36 },
  { id: 'windmills', x: 2125, z: -1046, h: 119 },
];
const VIEWPOINTS = SITES.map((s) => {
  const cx = s.x + 34, cz = s.z + 34, cy = s.h + 22;
  const yaw = Math.atan2(-(s.x - cx), -(s.z - cz));
  return { id: s.id, world: 'fantasy', x: cx, y: cy, z: cz, yaw, pitch: -0.28, site: { x: s.x, z: s.z, h: s.h } };
});

const evidence = { meta: {}, viewpoints: [], mobFrames: [], attackArm: [], gait: [], wingTail: [], chestLid: [], errors: [] };

const SAMPLE_MOB = `(async()=>{
  const E=await import('/src/entities.ts');
  return E.mobs.slice(0,32).map(m=>({
    type:m.type, moving:!!m.moving, runGait:!!m.runGait,
    hurtT:+(m.hurtT||0).toFixed(3),
    dying:m.dying===undefined?null:+(m.dying).toFixed(3),
    legRot:m.legs.map(l=>+l.rotation.x.toFixed(3)),
    armRot:m.arms?m.arms.map(a=>+a.rotation.x.toFixed(3)):null,
    wingRot:m.wings?m.wings.map(w=>+w.rotation.z.toFixed(3)):null,
    tailRot:m.tail?+m.tail.rotation.y.toFixed(3):null,
    headRot:m.head?+m.head.rotation.x.toFixed(3):null,
    groupRotZ:+m.group.rotation.z.toFixed(3),
    groupRotX:+m.group.rotation.x.toFixed(3),
    posY:+m.group.position.y.toFixed(3),
    opacity:m.mats.map(p=>+(p.mat.opacity??1).toFixed(2)),
  }));
})()`;

// 创造无敌 + 飞行 + 回血复位（采样阶段不清怪：创造模式 damage() 直接 early-return，不致死；站位截图前再清）
const GOD_MODE = `(async()=>{
  const C=await import('/src/config.ts');
  const P=await import('/src/player.ts');
  if(C._setCreative)C._setCreative(true);
  if(C._setFlying)C._setFlying(true);
  if(C._setDead)C._setDead(false);
  if(C._setFallDist)C._setFallDist(0);
  P.player.health=20; P.player.vel.set(0,0,0);
  return true;
})()`;

await withBrowser({
  root, port: PORT,
  chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  debug: 9455,
  profile: path.join(root, 'node_modules', '.tmp', `anim-audit-${Date.now()}`),
  profilePrefix: 'anim-audit-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 90000,
}, async (ctx) => {
  const { evaluate, send, until, errors } = ctx;
  const prov = await provenance(root);
  evidence.meta = { seed: SEED, port: PORT, ...prov, capturedAt: new Date().toISOString(), viewport: '1365x900' };

  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${PORT}/?world=fantasy&seed=${SEED}&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0&probe=1` });
  await until(() => evaluate('!!window.GAME'), 60000, 250);
  await pause(1500);
  await evaluate(GOD_MODE);

  const renderer = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const e=gl.getExtension('WEBGL_debug_renderer_info');return e?String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');
  evidence.meta.renderer = renderer;

  // —— 生成覆盖各类骨骼槽位的测试生物 ——
  const spawnResult = await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), z=Math.floor(P.player.pos.z);
    const types=['sheep','zombie','piglin','pillager','vex','phantom','bee','parrot','cod','axolotl','tadpole','guardian'];
    const made=[];
    for(const t of types){ try{ const m=E.spawnMobAt(x+1+made.length, z+1, t);
      made.push({type:t, legs:m.legs.length, arms:m.arms?m.arms.length:0, wings:m.wings?m.wings.length:0, tail:!!m.tail, hasHead:!!m.head});
    }catch(e){ made.push({type:t, error:String(e&&e.message||e)}); } }
    return made;
  })()`);
  evidence.spawned = spawnResult;
  await pause(600);
  await evaluate(GOD_MODE);

  evidence.mobFrames.push({ tag: 'baseline', t: Date.now(), mobs: await evaluate(SAMPLE_MOB) });

  // 受伤红闪
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const m=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
    if(m){ m.hurtT=0.3; } return true;
  })()`);
  await pause(120);
  evidence.mobFrames.push({ tag: 'hurt', t: Date.now(), mobs: await evaluate(SAMPLE_MOB) });

  // —— 攻击挥臂序列：直接起播 0.32s 挥臂（atkAnimT），逐帧读双臂角与剩余计时 ——
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const m=E.mobs.find(x=>x.arms&&x.arms.length)||E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
    if(m){ m.aiState='attack'; m.atkAnimT=0.32; } return !!m;
  })()`);
  const atkRow = async () => evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const m=E.mobs.find(x=>x.arms&&x.arms.length)||E.mobs[0];
    if(!m) return null;
    return { type:m.type, armRot:m.arms?m.arms.map(a=>+a.rotation.x.toFixed(3)):null, atkAnimT:+(m.atkAnimT??0).toFixed(3), aiState:m.aiState };
  })()`);
  evidence.attackArm.push({ tag: 'attack+0ms', t: Date.now(), ...(await atkRow()) });
  for (const step of [40, 100, 200, 320]) {
    await pause(step === 40 ? 40 : step - 100);
    evidence.attackArm.push({ tag: `attack+${step}ms`, t: Date.now(), ...(await atkRow()) });
  }

  // —— 步态对比：被动生物步行 vs flee 逃跑（奔跑）——
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const runner=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
    if(runner){ runner.flee=1; runner.moving=true; }
    return true;
  })()`);
  await pause(300);
  evidence.gait.push({
    t: Date.now(),
    after: await evaluate(`(async()=>{
      const E=await import('/src/entities.ts');
      const snap=(m)=>m?{type:m.type, moving:m.moving, runGait:!!m.runGait, legRot:m.legs.map(l=>+l.rotation.x.toFixed(3))}:null;
      return { walk:snap(E.mobs.find(x=>x.type==='sheep')), run:snap(E.mobs.find(x=>x.type==='zombie')) };
    })()`),
  });

  // 翅膀/尾部基线 + 强制移动后的摆幅
  evidence.wingTail = await evaluate(SAMPLE_MOB);
  await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    for(const m of E.mobs){ if(m.wings||m.tail) m.moving=true; }
    return true;
  })()`);
  await pause(250);
  evidence.wingTailMoving = await evaluate(SAMPLE_MOB);

  // 死亡序列：dying=1.2，逐帧读侧倒/下沉/渐隐
  const deathRef = await evaluate(`(async()=>{
    const E=await import('/src/entities.ts');
    const m=E.mobs.find(x=>x.type==='zombie')||E.mobs[0];
    if(!m) return null;
    m.dying=1.2; m.deathDir=1;
    return {type:m.type, pos:[+m.pos.x.toFixed(2),+m.pos.y.toFixed(2),+m.pos.z.toFixed(2)]};
  })()`);
  evidence.deathRef = deathRef;
  for (const step of [0, 150, 350, 600, 900]) {
    await pause(step === 0 ? 0 : step - (evidence.mobFrames.length ? 0 : 0));
    const frame = await evaluate(SAMPLE_MOB);
    evidence.mobFrames.push({ tag: `death+${step}ms`, t: Date.now(), mobs: frame.filter((m) => m.type === (deathRef?.type || 'zombie')) });
  }

  // —— 箱盖开合角度序列（open 0..1 → 角度 = open × OPEN_ANGLE 1.45 rad）——
  evidence.chestLid.push(await evaluate(`(async()=>{
    const C=await import('/src/chest_lid.ts');
    const P=await import('/src/player.ts');
    const x=Math.floor(P.player.pos.x), y=Math.floor(P.player.pos.y), z=Math.floor(P.player.pos.z);
    C.showChestLid(x,y,z,32);
    const s=C.chestLidState(); return { after:'open-call', state:s, angle:+(s.open*1.45).toFixed(3) };
  })()`));
  for (const step of [20, 40, 80, 160]) {
    await pause(step === 20 ? 20 : 30);
    evidence.chestLid.push(await evaluate(`(async()=>{
      const C=await import('/src/chest_lid.ts');
      const s=C.chestLidState(); return { after:'+${step}ms open', state:s, angle:+(s.open*1.45).toFixed(3) };
    })()`));
  }
  await evaluate(`(async()=>{const C=await import('/src/chest_lid.ts');C.hideChestLid();return true;})()`);
  for (const step of [20, 60, 120]) {
    await pause(step === 20 ? 20 : 60);
    evidence.chestLid.push(await evaluate(`(async()=>{
      const C=await import('/src/chest_lid.ts');
      const s=C.chestLidState(); return { after:'+${step}ms close', state:s, angle:+(s.open*1.45).toFixed(3) };
    })()`));
  }

  // —— 结构截图 ——
  for (const vp of VIEWPOINTS) {
    await evaluate(`(async()=>{
      const P=await import('/src/player.ts');
      const C=await import('/src/config.ts');
      const E=await import('/src/entities.ts');
      if(C._setCreative){C._setCreative(true);C._setFlying(true);C._setDead(false);C._setFallDist(0);}
      P.player.health=20;
      P.player.pos.set(${vp.x},${vp.y},${vp.z});P.player.vel.set(0,0,0);
      P.player.yaw=${vp.yaw};P.player.pitch=${vp.pitch};
      for(let i=E.mobs.length-1;i>=0;i--){ if(E.mobs[i].hostile) E.mobs.splice(i,1); }
      return true;
    })()`);
    await pause(700);
    const settle = Date.now() + 20000;
    while (Date.now() < settle) {
      const left = await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
      if (left === 0) break;
      await pause(250);
    }
    await pause(500);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(shots, `${vp.id}-${vp.world}-seed${SEED}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    evidence.viewpoints.push({ ...vp, seed: SEED, file: path.relative(root, file), renderer, provenance: prov });
  }

  evidence.errors = errors.map((e) => {
    const ex = e?.exceptionDetails ?? e;
    const msg = ex?.exception?.description || ex?.text || JSON.stringify(ex);
    return String(msg).slice(0, 300);
  });
});

fs.writeFileSync(path.join(art, 'browser-evidence.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({
  viewpoints: evidence.viewpoints.length,
  mobFrames: evidence.mobFrames.length,
  attackArm: evidence.attackArm.length,
  gait: evidence.gait.length,
  chestLid: evidence.chestLid.length,
  errors: evidence.errors.length,
  shotsDir: path.relative(root, shots),
}, null, 2));
