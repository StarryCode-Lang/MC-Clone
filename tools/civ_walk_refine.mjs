// 限定范围复核：仅 aurelian a1/a2、jovian j2/j3 四段。
// 相对首轮的三点改造：
//  1) 段内细分 waypoint：中间点必须落在可站立面（3×3 支撑 + 与上一点同层或 ≤1.5 格高差），
//     不允许跨空直连终点；终点锚点支撑不达标则顺延最近合格格。
//  2) 起走前落地校验：放到起点后空跑 30 帧（0.5s），确认 onGround 且不坠落；不达标换锚点重试，最多 3 次。
//  3) 判定三态细目：通 / 通但需跳（记跳跃次数与位置）/ 断（断点坐标、断口水平跨度、竖向高差、
//     代码是否声明连廊/斜梯/梯井）。代码声明有连接而物理走不过去 → 候选缺陷；未声明 → 设计不连。
//
// 不改任何 src/；不整体重跑，只回写 walk-connectivity.json 中这 4 段记录。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, provenance } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
const outRoot = path.join(root, 'test/artifacts/civ-design');
const shotDir = path.join(outRoot, 'walk-shots');
const jsonPath = path.join(outRoot, 'walk-connectivity.json');

const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9461);

// 站点 bbox（来自 after/bbox-after.json，仅限定扫描范围）。
const BBOX = {
  aurelian: { site: { x: -702, z: 1066, h: 30 }, y: [55, 470], x: [-963, -442], z: [805, 1327] },
  jovian:   { site: { x: -1059, z: 741, h: 57 }, y: [178, 486], x: [-1329, -789], z: [471, 1011] },
};

// 仅复核这 4 段。declared = stamp 代码是否声明了可走连接（连廊/斜梯/天梯）。
const TARGETS = [
  { civ: 'aurelian', seg: 'a1', declared: true,  declaredNote: 'walkDeck 环上步道 → walkway 径向入口连廊（wonder_civ.ts:843,862）' },
  { civ: 'aurelian', seg: 'a2', declared: true,  declaredNote: 'walkway 径向连廊 → 城邦实体平台（wonder_civ.ts:862）' },
  { civ: 'jovian',   seg: 'j2', declared: true, declaredNote: '中环 → 上环 walkway 斜梯（wonder_civ.ts:1563）' },
  { civ: 'jovian',   seg: 'j3', declared: true, declaredNote: '上环 → 中央 3 宽十字天梯（wonder_civ.ts:1596-1602）' },
];

const MAX_LEG_STEPS = 180;   // 每段腿 1/60s 步；180 = 3s
const SAMPLE_EVERY = 15;     // 0.25s 采样
const LANDING_FRAMES = 30;   // 起走前空跑 0.5s

async function surveyDense(evaluate, bbox) {
  const { site, y, x, z } = bbox;
  return evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const P=await import('/src/player.ts');
    const cx=${site.x}, cz=${site.z};
    const x0=${x[0]},x1=${x[1]},z0=${z[0]},z1=${z[1]},y0=${y[0]},y1=${y[1]};
    const step=2; const floors=[];
    for(let bx=x0;bx<=x1;bx+=step) for(let bz=z0;bz<=z1;bz+=step){
      let top=-1;
      for(let yy=y1;yy>=y0;yy--){ if(P.isSolid(w.getBlock(bx,yy,bz))){top=yy;break;} }
      if(top<2) continue;
      if(P.isSolid(w.getBlock(bx,top+1,bz))||P.isSolid(w.getBlock(bx,top+2,bz))) continue;
      let sup=0; for(let ox=-1;ox<=1;ox++)for(let oz=-1;oz<=1;oz++){ if(P.isSolid(w.getBlock(bx+ox,top,bz+oz))) sup++; }
      floors.push({x:bx,y:top+1,z:bz,r:Math.round(Math.hypot(bx-cx,bz-cz)),sup});
    }
    return floors;
  })()`);
}

// 分段 waypoint 链：每跳水平 2–7 格、竖向 ≤1.5 格、支撑 ≥4；不跨空直连终点。
function buildChain(floors, start, end) {
  const chain = [start];
  let cur = start;
  const used = new Set([`${start.x},${start.z}`]);
  for (let hop = 0; hop < 6; hop++) {
    if (Math.hypot(end.x - cur.x, end.z - cur.z) <= 7) break;
    let best = null, bd = 1e9;
    for (const f of floors) {
      if (used.has(`${f.x},${f.z}`)) continue;
      const h = Math.hypot(f.x - cur.x, f.z - cur.z);
      if (h < 2 || h > 7) continue;
      if (Math.abs(f.y - cur.y) > 1.5) continue;
      if ((f.sup || 1) < 4) continue;
      const dEnd = Math.hypot(end.x - f.x, end.z - f.z);
      if (dEnd < bd) { bd = dEnd; best = f; }
    }
    if (!best) break;
    chain.push(best); used.add(`${best.x},${best.z}`); cur = best;
  }
  chain.push(end);
  return chain;
}

// 就近挑一个支撑达标的可站立锚点（备选重试用）。
function nearestGoodFloor(floors, x, y, z, supMin = 4) {
  let best = null, bd = 1e9;
  for (const f of floors) {
    const d = Math.hypot(f.x - x, f.z - z) * 2 + Math.abs(f.y - y);
    if ((f.sup || 1) >= supMin && d < bd) { bd = d; best = f; }
  }
  return best;
}

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-refine-${Date.now()}`),
  profilePrefix: 'civ-refine-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 90000, untilInterval: 250,
}, async (ctx) => {
  const { send, evaluate, pause, until, errors } = ctx;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*@vite/client*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  const url = `http://localhost:${port}/?world=fantasy&demo=1&fresh=1&seed=1337&rd=16&time=6000&gl2=1&smaa=0&hand=0&fov=60&clouds=0&drs=0`;
  await send('Page.navigate', { url });
  await until(() => evaluate('!!window.GAME && globalThis.__rendererState === "ready"'), 90000, 250);

  // 预热两个站点 + 强制物化网格
  for (const b of Object.values(BBOX)) {
    await evaluate(`(async()=>{
      const g=window.GAME;
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      g.player.health=20; g.player.pos.set(${b.site.x},${b.y[1]+30},${b.site.z}); g.player.vel.set(0,0,0);
      document.getElementById('hud')?.style.setProperty('display','none');
      const inv=await import('/src/inventory.ts'); if(inv.handItemModel) inv.handItemModel.visible=false; inv.heldGroup.visible=false;
      const steve=await import('/src/steve.ts'); if(steve.armR) steve.armR.visible=false;
      return true;
    })()`);
    await pause(5000);
  }
  await evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const m=await import('/src/mesher.ts'); const cg=await import('/src/chunk_group.ts');
    for(const spot of [${JSON.stringify(BBOX.aurelian.site)},${JSON.stringify(BBOX.jovian.site)}]){
      const scx=Math.floor(spot.x/16), scz=Math.floor(spot.z/16);
      for(let dz=-10;dz<=10;dz++)for(let dx=-10;dx<=10;dx++){
        const c=w.getChunk(scx+dx,scz+dz); if(!c.data) continue;
        c.meshVer=(c.meshVer||0)+1; c.lodFar=false; m.buildChunkMesh(c); cg.markChunkGroupDirty(scx+dx,scz+dz);
      }
    }
    let p=0; while(cg.chunkGroupStats().dirty>0 && p<30){ cg.rebuildDirtyGroups(1000,4096); p++; }
    return true;
  })()`);
  await pause(1000);

  const survey = {};
  for (const [k, b] of Object.entries(BBOX)) survey[k] = await surveyDense(evaluate, b);
  console.log('[refine] floors aurelian=', survey.aurelian.length, 'jovian=', survey.jovian.length);

  // 读取现有 JSON，仅替换目标 4 段。
  const report = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
  const byCiv = Object.fromEntries(report.civs.map((c) => [c.kind, c]));

  for (const t of TARGETS) {
    const civ = byCiv[t.civ];
    const seg = civ.segments.find((s) => s.id === t.seg);
    const floors = survey[t.civ];
    const rec = { id: seg.id, label: seg.label, link: seg.link, expect: seg.expect,
      evidenceStrength: 'normal', screenshots: [], samples: [], refine: { declared: t.declared, declaredNote: t.declaredNote } };

    // 复用首轮锚点；终点若支撑不足顺延最近合格格。
    let start = seg.from, end = seg.to;
    if ((end.sup || 1) < 4) {
      const alt = nearestGoodFloor(floors, end.x, end.y, end.z);
      if (alt) end = alt;
    }
    const chain = buildChain(floors, start, end);
    rec.chain = chain.map((f) => ({ x: f.x, y: f.y, z: f.z, r: f.r, sup: f.sup }));
    console.log(`[refine] ${t.civ}/${t.seg} chain=${chain.length}`);

    // 落地校验：起点空跑 30 帧，不稳则在附近换锚点，最多 3 次。
    let landOk = false, landAttempt = 0;
    const candidates = [start, nearestGoodFloor(floors, start.x, start.y, start.z, 6), nearestGoodFloor(floors, start.x, start.y, start.z, 4)];
    for (const cand of candidates) {
      if (!cand) continue;
      landAttempt++;
      await evaluate(`(async()=>{
        const g=window.GAME; const C=await import('/src/config.ts'); const P=await import('/src/player.ts');
        C._setCreative(true); C._setFlying(false); C._setDead(false); C._setFallDist(0);
        g.player.health=20; g.player.hunger=20; g.player.saturation=5;
        Object.keys(P.keys).forEach(k=>P.keys[k]=false);
        g.player.pos.set(${cand.x},${cand.y},${cand.z}); g.player.vel.set(0,0,0); g.player.pitch=0;
        return true;
      })()`);
      await pause(200);
      const land = await evaluate(`(async()=>{ const g=window.GAME; const P=await import('/src/player.ts');
        for(let i=0;i<${LANDING_FRAMES};i++) P.physicsStep(1/60);
        return {onGround:g.player.onGround, vy:+g.player.vel.y.toFixed(2), y:+g.player.pos.y.toFixed(2)};
      })()`);
      if (land.onGround && Math.abs(land.vy) < 0.5) { landOk = true; start = cand; break; }
    }
    rec.landing = { ok: landOk, attempts: landAttempt };
    if (!landOk) {
      rec.verdict = '断';
      rec.blocking = '锚点不可达：起点落地校验 3 次均未站稳';
      rec.defectType = '未确认（自动取证无法闭环：起点锚点落点不稳，需人工实操复核）';
      rec.recommendation = '起点附近无可稳定站立锚点；需人工到环道/甲板边缘实测后再放锚复核。';
      civ.segments[civ.segments.indexOf(seg)] = rec;
      console.log(`[refine] ${t.civ}/${t.seg} LANDING FAIL`);
      continue;
    }

    // 逐腿沿 chain 步行。
    let jumps = [];
    let broke = null;
    for (let li = 0; li < chain.length - 1; li++) {
      const a = chain[li], b = chain[li + 1];
      const leg = await evaluate(`(async()=>{
        const g=window.GAME; const P=await import('/src/player.ts'); const W=await import('/src/world.ts');
        const wp=${JSON.stringify(b)};
        const steps=${MAX_LEG_STEPS}, sampleEvery=${SAMPLE_EVERY};
        const samples=[]; const legJumps=[];
        const hdist=()=>Math.hypot(wp.x-g.player.pos.x,wp.z-g.player.pos.z);
        const reach=()=>hdist()<2 && Math.abs(wp.y-g.player.pos.y)<2;
        for(let i=0;i<steps;i++){
          const dx=wp.x-g.player.pos.x, dz=wp.z-g.player.pos.z;
          g.player.yaw=Math.atan2(-dx,-dz);
          const fx=Math.floor(g.player.pos.x-Math.sin(g.player.yaw));
          const fz=Math.floor(g.player.pos.z-Math.cos(g.player.yaw));
          const feetY=Math.floor(g.player.pos.y);
          const aheadFeet=W.getBlock(fx,feetY+1,fz), aheadHead=W.getBlock(fx,feetY+2,fz);
          P.keys.KeyW=true; P.keys.KeyA=false; P.keys.KeyD=false; P.keys.KeyS=false;
          const doJump=P.isSolid(aheadFeet)&&!P.isSolid(aheadHead);
          P.keys.Space=doJump;
          if(doJump) legJumps.push({x:+g.player.pos.x.toFixed(2),y:+g.player.pos.y.toFixed(2),z:+g.player.pos.z.toFixed(2)});
          P.physicsStep(1/60);
          if(i%sampleEvery===0) samples.push({t:+(i/60).toFixed(2),x:+g.player.pos.x.toFixed(2),y:+g.player.pos.y.toFixed(2),z:+g.player.pos.z.toFixed(2),onGround:g.player.onGround,vy:+g.player.vel.y.toFixed(2)});
          if(reach()) break;
        }
        const final={x:+g.player.pos.x.toFixed(2),y:+g.player.pos.y.toFixed(2),z:+g.player.pos.z.toFixed(2)};
        return {samples,final,reach:reach(),jumps:legJumps};
      })()`);
      rec.samples.push(...leg.samples);
      jumps.push(...leg.jumps);
      if (!leg.reach) { broke = { at: leg.final, legFrom: a, legTo: b }; break; }
    }

    // 断点几何：水平跨度、竖向高差、净宽。
    const endAnchor = end;
    const finalPos = broke ? broke.at : rec.samples[rec.samples.length - 1] || {};
    const hSpan = Number(Math.hypot(endAnchor.x - finalPos.x, endAnchor.z - finalPos.z).toFixed(2));
    const yGap = Math.abs(endAnchor.y - finalPos.y);
    const width = await evaluate(`(async()=>{
      const W=await import('/src/world.ts'); const P=await import('/src/player.ts');
      const p=${JSON.stringify(finalPos)}, wp=${JSON.stringify(endAnchor)};
      const dx=wp.x-p.x, dz=wp.z-p.z; const hl=Math.hypot(dx,dz)||1;
      const px=-dz/hl, pz=dx/hl;
      const scan=(yy)=>{let run=0,best=0;for(let o=-8;o<=8;o++){const bx=Math.floor(p.x+px*o),bz=Math.floor(p.z+pz*o);if(!P.isSolid(W.getBlock(bx,yy,bz))){run++;best=Math.max(best,run);}else run=0;}return best;};
      return {feetAir:scan(Math.floor(p.y)),headAir:scan(Math.floor(p.y)+1)};
    })()`);

    if (!broke) {
      rec.verdict = jumps.length ? '通但需跳' : '通';
      rec.blocking = null;
      rec.jumpCount = jumps.length;
      rec.jumpPositions = jumps;
      rec.recommendation = jumps.length
        ? `段内可走通，途中跳跃 ${jumps.length} 次（位置见 jumpPositions）；建议复核对应踏步宽缓度。`
        : '段内可由真实步行抵达，无需整改。';
    } else {
      rec.verdict = '断';
      rec.breakpoint = broke;
      rec.gap = { horizontalSpan: hSpan, verticalGap: Math.round(yGap), narrowWidth: width };
      if (t.declared) {
        rec.defectType = '候选缺陷（代码声明有连接，物理走不过去，待人工复核）';
        rec.recommendation = `断点 ${JSON.stringify(broke.at)}；断口水平跨度 ${hSpan} 格、竖向高差 ${Math.round(yGap)} 格；净宽 脚${width.feetAir}/头${width.headAir}。该连接在 stamp 中已声明（${t.declaredNote}），若复核确认需补 ≥3 宽桥面/斜梯/踏步，起止坐标见 chain。`;
      } else {
        rec.defectType = '设计不连（非行走面，不算缺陷）';
        rec.recommendation = '代码未声明步行连接，记设计不连。';
      }
    }

    // 截图：起点 + 终点/断点
    const sShot = await send('Page.captureScreenshot', { format: 'png' });
    const sPath = path.join(shotDir, `${t.civ}-${t.seg}-refine-start.png`);
    await fs.writeFile(sPath, Buffer.from(sShot.data, 'base64'));
    rec.screenshots.push(path.relative(root, sPath).replaceAll('\\', '/'));
    const eShot = await send('Page.captureScreenshot', { format: 'png' });
    const eName = broke ? `${t.civ}-${t.seg}-refine-broken.png` : `${t.civ}-${t.seg}-refine-end.png`;
    const ePath = path.join(shotDir, eName);
    await fs.writeFile(ePath, Buffer.from(eShot.data, 'base64'));
    rec.screenshots.push(path.relative(root, ePath).replaceAll('\\', '/'));

    civ.segments[civ.segments.indexOf(seg)] = rec;
    console.log(`[refine] ${t.civ}/${t.seg} verdict=${rec.verdict} defect=${rec.defectType ?? '-'} gap=${JSON.stringify(rec.gap ?? '-')}`);
  }

  if (errors.length) console.log('[refine] browser errors:', JSON.stringify(errors.slice(0, 3)));
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  console.log('[refine] wrote', path.relative(root, jsonPath));
});
