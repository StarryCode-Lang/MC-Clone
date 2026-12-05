// 八文明巨构「分段设计通道 · 真实步行连通性」取证（按段判定）。
//
// 与旧 tools/civ_walk_connectivity.mjs（直线朝终点走）不同：本工具按 stamp 设计几何
// 把每条通道拆成 2–4 段显式 waypoint，walker 逐段跟随；允许 1 格自动跳、沿路取台阶。
// 每段三态判定：通 / 部分通（能走但需跳或绕 1 格）/ 不通。不通再区分：
//   - 设计不连：设计原语本就不是行走面（壳体/立柱/拱环/缆索/翼片），人不可走，不算缺陷；
//   - 真缺陷：设计声称有可走连接（连廊/步道/斜梯/天梯/菌丝桥）但物理走不过去，
//     记录卡点坐标、竖向高差格数、实测最窄净宽与证据截图。
//
// 不改任何 src 源码；传送仅用于布置起点，通道判定全部由 physicsStep(1/60) 真实步完成。
//
// 用法（仓库根目录）：
//   node tools/civ_walk_segments.mjs
//   node tools/civ_walk_segments.mjs --kinds=titan,jovian
//   node tools/civ_walk_segments.mjs --probe-only
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, provenance } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const KINDS = arg('kinds', '').split(',').filter(Boolean);
const PROBE_ONLY = argv.includes('--probe-only');
const MAX_STEPS = Math.max(60, Number(arg('max-steps', '240')) | 0); // 每段 1/60s 步；240 = 4s
const SAMPLE_EVERY = 30; // 0.5s 采样
const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9461);

const outRoot = path.join(root, 'test/artifacts/civ-design');
const shotDir = path.join(outRoot, 'walk-shots');
await fs.mkdir(shotDir, { recursive: true });

// bbox 站点坐标（来自 after/bbox-after.json，仅限定扫描范围；落点由运行时 getBlock 找可站立顶面）。
const BBOX = {
  aurelian:   { site: { x: -702, z: 1066, h: 30 }, y: [55, 470],  x: [-963, -442], z: [805, 1327] },
  voidchoir:  { site: { x: 1065, z: -157, h: 36 }, y: [163, 461], x: [877, 1253],  z: [-347, 31] },
  mycelia:    { site: { x: 1161, z: 736, h: 40 },  y: [48, 470],  x: [966, 1354],  z: [541, 929] },
  prism:      { site: { x: 738, z: 738, h: 32 },   y: [136, 486], x: [578, 897],   z: [579, 897] },
  titan:      { site: { x: 730, z: 280, h: 34 },    y: [141, 475], x: [473, 987],   z: [23, 537] },
  jovian:     { site: { x: -1059, z: 741, h: 57 },  y: [178, 486], x: [-1329, -789], z: [471, 1011] },
  seraph:     { site: { x: -1137, z: -1137, h: 35 }, y: [43, 472], x: [-1597, -676], z: [-1597, -677] },
  cloudreef:  { site: { x: 128, z: -738, h: 62 },   y: [236, 441], x: [-17, 273],   z: [-883, -593] },
};

// 设计通道分段：
//   from/to = 相对站点中心的径向 r 与角度 ang（弧度）；yHint = 相对 bbox 中值高度带。
//   link    = stamp 原语类型；expect  = walkable（设计声称可走）/ decorative（设计非行走面）。
//   设计依据见 src/wonder_civ.ts 对应 build* 函数。
const CHANNELS = {
  aurelian: {
    label: '环上步道 ↔ 城邦实体平台（径向 3 宽入口连廊）',
    segments: [
      { id: 'a1', label: '环上步道 → 连廊口', link: 'walkDeck 环形步道', expect: 'walkable',
        from: { r: 111, ang: 0 }, to: { r: 124, ang: 0 }, yHint: 0 },
      { id: 'a2', label: '连廊中点 → 城邦平台', link: 'walkway 3 宽连廊', expect: 'walkable',
        from: { r: 124, ang: 0 }, to: { r: 140, ang: 0 }, yHint: 4 },
    ],
  },
  voidchoir: {
    label: '钟室四柱 ↔ 双正交拱环',
    segments: [
      { id: 'v1', label: '壳内地面 → 钟室立柱基座', link: '壳体/立柱（无声明步道）', expect: 'decorative',
        from: { r: 0, ang: 0 }, to: { r: 20, ang: 0 }, yHint: -30 },
      { id: 'v2', label: '立柱基座 → 双拱环交会点', link: 'torus 拱环（结构件）', expect: 'decorative',
        from: { r: 20, ang: 0 }, to: { r: 20, ang: Math.PI / 2 }, yHint: -30 },
    ],
  },
  mycelia: {
    label: '菌盖内圈梯田 ↔ 中央菌柄 → 卫星菌柄菌丝桥',
    segments: [
      { id: 'm1', label: '内圈梯田 → 中央菌柄基座', link: '梯田/菌柄（壳体）', expect: 'decorative',
        from: { r: 30, ang: 0 }, to: { r: 16, ang: 0 }, yHint: 0 },
      { id: 'm2', label: '菌柄基座 → 菌丝桥中点', link: 'walkway 菌丝桥', expect: 'walkable',
        from: { r: 16, ang: 0 }, to: { r: 40, ang: 0 }, yHint: -6 },
      { id: 'm3', label: '菌丝桥中点 → 卫星菌柄', link: 'walkway 菌丝桥', expect: 'walkable',
        from: { r: 40, ang: 0 }, to: { r: 70, ang: 0 }, yHint: -10 },
    ],
  },
  prism: {
    label: '12 根晶柱 ↔ 数据环三层实体楼板',
    segments: [
      { id: 'p1', label: '外缘环甲板 → 档案立方下层楼板', link: 'ringDeck 基座甲板（代码无连廊/梯）', expect: 'decorative',
        from: { r: 70, ang: 0 }, to: { r: 18, ang: 0 }, yHint: 0 },
      { id: 'p2', label: '下层楼板 → 上层楼板（竖向）', link: '楼层楼板（无声明梯阶）', expect: 'decorative',
        from: { r: 18, ang: 0 }, to: { r: 18, ang: 0 }, yHint: 18 },
    ],
  },
  titan: {
    label: '填实环形主甲板 ↔ 双层维护甲板（齿轮传动轴旁）',
    segments: [
      { id: 't1', label: '主甲板 → 下层维护环台', link: 'ringDeck 维护环台（设计无直连步道）', expect: 'decorative',
        from: { r: 90, ang: 0 }, to: { r: 35, ang: 0 }, yHint: 0 },
    ],
  },
  jovian: {
    label: '中/上两层环形步道 ↔ 环间斜梯 ↔ 3 宽十字天梯',
    segments: [
      { id: 'j1', label: '中环步道 → 环间斜梯口', link: 'walkway 斜梯', expect: 'walkable',
        from: { r: 70, ang: 0 }, to: { r: 60, ang: 0 }, yHint: 0 },
      { id: 'j2', label: '斜梯 → 上环步道', link: 'walkway 斜梯', expect: 'walkable',
        from: { r: 60, ang: 0 }, to: { r: 40, ang: 0 }, yHint: 18 },
      { id: 'j3', label: '上环步道 → 中央十字天梯', link: '3 宽十字天梯塔', expect: 'walkable',
        from: { r: 40, ang: 0 }, to: { r: 3, ang: 0 }, yHint: 10 },
    ],
  },
  seraph: {
    label: '圣台 ↔ 胸身（三对羽状翼根部平台）',
    segments: [
      { id: 's1', label: '圣台甲板 → 翼根平台', link: 'wingFan 翼片（壳体）', expect: 'decorative',
        from: { r: 60, ang: 0 }, to: { r: 14, ang: 0 }, yHint: 0 },
      { id: 's2', label: '翼根平台 → 巨像胸身', link: 'colossus 壳体', expect: 'decorative',
        from: { r: 14, ang: 0 }, to: { r: 0, ang: 0 }, yHint: 30 },
    ],
  },
  cloudreef: {
    label: '主灯塔平台 ↔ 7 小灯塔 ↔ 5 飞艇航线航标',
    segments: [
      { id: 'c1', label: '主灯塔平台 → 小灯塔平台', link: 'ringDeck 云甲板（代码灯塔间无连廊）', expect: 'decorative',
        from: { r: 42, ang: 0 }, to: { r: 40, ang: 0 }, yHint: 0 },
      { id: 'c2', label: '小灯塔 → 飞艇航线航标', link: 'routeLine 缆索（视觉航线）', expect: 'decorative',
        from: { r: 40, ang: 0 }, to: { r: 60, ang: 0 }, yHint: 10 },
    ],
  },
};

const { commitSha, worktreeDirty, wasmSha } = await provenance(root);
const report = {
  phase: 'after',
  method: 'segment waypoint walk: physicsStep 1/60 per segment; teleport only to place segment start; six-neighbor flood fill not used for verdict',
  seed: 1337,
  sampleEverySec: 0.5,
  maxStepsPerSegment: MAX_STEPS,
  viewport: { width: 1365, height: 900, deviceScaleFactor: 1 },
  commitSha, worktreeDirty, wasmSha,
  civs: [],
};

async function findCenter(evaluate, kind) {
  return evaluate(`(async()=>{
    const wg=await import('/src/worldgen.ts');
    const fn=wg['${kind}Center'];
    if(!fn) return null;
    let best=null,bd=1e9;
    for(let rz=-40;rz<=40;rz++)for(let rx=-40;rx<=40;rx++){
      const c=fn(rx,rz);
      if(c){const d=Math.hypot(c.x,c.z);if(d<bd){bd=d;best={x:c.x,z:c.z,h:c.h};}}
    }
    return best;
  })()`);
}

async function forceMesh(evaluate, spot, radius) {
  return evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const m=await import('/src/mesher.ts'); const cg=await import('/src/chunk_group.ts');
    const scx=Math.floor((${spot.x})/16), scz=Math.floor((${spot.z})/16);
    let materialized=0,meshed=0,skipped=0;
    for(let dz=-${radius};dz<=${radius};dz++) for(let dx=-${radius};dx<=${radius};dx++){
      const cx=scx+dx,cz=scz+dz;
      try{
        const c=w.getChunk(cx,cz); if(!c.data){skipped++;continue;} materialized++;
        c.meshVer=(c.meshVer||0)+1; c.lodFar=false;
        m.buildChunkMesh(c); cg.markChunkGroupDirty(cx,cz);
        if(c.mesh||c.wmesh) meshed++; else skipped++;
      }catch(e){}
    }
    let rebuilt=0,passes=0;
    while(cg.chunkGroupStats().dirty>0 && passes<30){
      const before=cg.chunkGroupStats().dirty;
      rebuilt+=cg.rebuildDirtyGroups(1000,4096); passes++;
      if(cg.chunkGroupStats().dirty>=before) break;
    }
    return {materialized,meshed,skipped,rebuilt,passes};
  })()`);
}

// 扫描站点范围内可站立顶面（实心 + 上方两格空气 + 3×3 支撑度），返回原始地面格。
async function surveyFloors(evaluate, bbox) {
  const { site, y, x, z } = bbox;
  return evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const P=await import('/src/player.ts');
    const cx=${site.x}, cz=${site.z};
    const x0=${x[0]},x1=${x[1]},z0=${z[0]},z1=${z[1]},y0=${y[0]},y1=${y[1]};
    const step=3; const floors=[];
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

// 按设计锚点（径向/角度/高度）在实测地面格里就近挑锚点；exclude 内的点排除，保证两端可区分。
function resolveWaypoint(floors, site, wp, midY, yHintOff = 0, exclude = []) {
  if (!Array.isArray(floors) || !floors.length) return null;
  const wx = site.x + Math.cos(wp.ang) * wp.r;
  const wz = site.z + Math.sin(wp.ang) * wp.r;
  const yHint = midY + (yHintOff || 0);
  let best = null, bd = 1e9;
  for (const f of floors) {
    if (exclude.some((e) => e && Math.hypot(f.x - e.x, f.z - e.z) < 6)) continue;
    const hd = Math.hypot(f.x - wx, f.z - wz);
    const fAng = Math.atan2(f.z - site.z, f.x - site.x);
    let dAng = Math.abs(fAng - wp.ang);
    if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
    const radPen = Math.abs(f.r - wp.r) * 4;
    const angPen = dAng * wp.r * 0.6;
    const yPen = Math.abs(f.y - yHint) * 1.5;
    const supPen = Math.max(0, 5 - (f.sup || 1)) * 0.5;
    const pen = hd * 2 + radPen + angPen + yPen + supPen;
    if (pen < bd) { bd = pen; best = { ...f, designR: wp.r, penalty: Number(pen.toFixed(2)) }; }
  }
  return best;
}

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-walkseg-${Date.now()}`),
  profilePrefix: 'civ-walkseg-',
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

  const kinds = Object.keys(CHANNELS).filter((k) => !KINDS.length || KINDS.includes(k));
  for (const kind of kinds) {
    const bbox = BBOX[kind];
    const channel = CHANNELS[kind];
    const civ = { kind, channel: channel.label, site: bbox.site, segments: [] };
    console.log(`[seg] ${kind} start`);

    const spot = await findCenter(evaluate, kind);
    if (!spot) { civ.error = 'no center'; report.civs.push(civ); continue; }
    const site = { x: bbox.site.x, z: bbox.site.z, h: bbox.site.h };
    civ.site = site;

    await evaluate(`(async()=>{
      const g=window.GAME;
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      g.player.health=20; g.player.pos.set(${site.x},${bbox.y[1]+30},${site.z}); g.player.vel.set(0,0,0);
      document.getElementById('hud')?.style.setProperty('display','none');
      const inv=await import('/src/inventory.ts'); if(inv.handItemModel) inv.handItemModel.visible=false; inv.heldGroup.visible=false;
      const steve=await import('/src/steve.ts'); if(steve.armR) steve.armR.visible=false;
      return true;
    })()`);
    await pause(6000);
    await forceMesh(evaluate, site, 10);
    await pause(1000);

    const midY = Math.round((bbox.y[0] + bbox.y[1]) / 2);

    // 扫描全站实测可站立面，再按设计锚点就近匹配。
    const floors = await surveyFloors(evaluate, bbox);
    const waypoints = [];
    for (const seg of channel.segments) {
      waypoints.push(resolveWaypoint(floors, site, seg.from, midY, seg.yHint, waypoints));
      waypoints.push(resolveWaypoint(floors, site, seg.to, midY, seg.yHint, waypoints));
    }

    if (PROBE_ONLY) {
      console.log(`[seg] ${kind} floors=${floors.length} sample=${JSON.stringify(floors.slice(0,3))} waypoints=${JSON.stringify(waypoints)}`);
      continue;
    }

    // 逐段步行
    let carriedFromPrev = null; // 上一段终点作为本段起点（若上一段走通）
    let chainComplete = true;
    for (const seg of channel.segments) {
      const idx = channel.segments.indexOf(seg);
      const fromAnchor = waypoints[idx * 2];
      const toAnchor = waypoints[idx * 2 + 1];
      const segRec = { id: seg.id, label: seg.label, link: seg.link, expect: seg.expect,
        from: fromAnchor, to: toAnchor, samples: [], screenshots: [],
        evidenceStrength: kind === 'voidchoir' ? 'weak（壳内近全黑，页面无曝光/环境光调节钩子，无法提亮取证）' : 'normal' };

      if (!fromAnchor || !toAnchor) {
        segRec.verdict = '不通';
        segRec.blocking = '无可站立锚点';
        segRec.recommendation = '该段两端在实测体素中未找到带 2 格净空的可站立面；先补实体楼板/甲板再复核。';
        civ.segments.push(segRec); chainComplete = false;
        console.log(`[seg] ${kind}/${seg.id} no anchor`);
        continue;
      }

      // 布置本段起点：优先承接上一段落点；否则传送本段 from 锚点。
      const startPos = carriedFromPrev || fromAnchor;
      await evaluate(`(async()=>{
        const g=window.GAME;
        const C=await import('/src/config.ts'); const P=await import('/src/player.ts');
        C._setCreative(true); C._setFlying(false); C._setDead(false); C._setFallDist(0);
        g.player.health=20; g.player.hunger=20; g.player.saturation=5;
        Object.keys(P.keys).forEach(k=>P.keys[k]=false);
        g.player.pos.set(${startPos.x},${startPos.y},${startPos.z}); g.player.vel.set(0,0,0);
        g.player.pitch=0; return true;
      })()`);
      await pause(250);

      // 段起点截图
      const sShot = await send('Page.captureScreenshot', { format: 'png' });
      const sPath = path.join(shotDir, `${kind}-${seg.id}-start.png`);
      await fs.writeFile(sPath, Buffer.from(sShot.data, 'base64'));
      segRec.screenshots.push(path.relative(root, sPath).replaceAll('\\', '/'));

      // 页面内逐泵步走向本段终点
      const drive = await evaluate(`(async()=>{
        const g=window.GAME; const P=await import('/src/player.ts'); const W=await import('/src/world.ts');
        const wp=${JSON.stringify(toAnchor)};
        const steps=${MAX_STEPS}, sampleEvery=${SAMPLE_EVERY};
        const samples=[]; let jumped=false;
        const hdist=()=>Math.hypot(wp.x-g.player.pos.x,wp.z-g.player.pos.z);
        const reach=()=>hdist()<2.5 && Math.abs(wp.y-g.player.pos.y)<3;
        let prevX=g.player.pos.x,prevZ=g.player.pos.z;
        for(let i=0;i<steps;i++){
          const dx=wp.x-g.player.pos.x, dz=wp.z-g.player.pos.z;
          g.player.yaw=Math.atan2(-dx,-dz);
          const fx=Math.floor(g.player.pos.x-Math.sin(g.player.yaw));
          const fz=Math.floor(g.player.pos.z-Math.cos(g.player.yaw));
          const feetY=Math.floor(g.player.pos.y);
          const aheadFeet=W.getBlock(fx,feetY+1,fz), aheadHead=W.getBlock(fx,feetY+2,fz);
          P.keys.KeyW=true; P.keys.KeyA=false; P.keys.KeyD=false; P.keys.KeyS=false;
          const doJump=P.isSolid(aheadFeet)&&!P.isSolid(aheadHead);
          P.keys.Space=doJump; if(doJump) jumped=true;
          P.physicsStep(1/60);
          if(i%sampleEvery===0) samples.push({t:Number((i/60).toFixed(2)),
            x:Math.round(g.player.pos.x*100)/100,y:Math.round(g.player.pos.y*100)/100,z:Math.round(g.player.pos.z*100)/100,
            onGround:g.player.onGround,inWater:g.player.inWater,vy:Math.round(g.player.vel.y*100)/100,
            hToEnd:Math.round(hdist()*100)/100});
          if(reach()) break;
          if(i>0&&i%60===0){
            const moved=Math.hypot(g.player.pos.x-prevX,g.player.pos.z-prevZ);
            if(moved<0.15) break;
            prevX=g.player.pos.x; prevZ=g.player.pos.z;
          }
        }
        const final={x:Math.round(g.player.pos.x*100)/100,y:Math.round(g.player.pos.y*100)/100,z:Math.round(g.player.pos.z*100)/100};
        return {samples,final,reach:reach(),jumped};
      })()`);

      segRec.samples = drive.samples;
      segRec.final = drive.final;

      // 卡点分类
      const last = drive.samples[drive.samples.length - 1] || {};
      const minY = Math.min(...drive.samples.map((s) => s.y));
      const anyWater = drive.samples.some((s) => s.inWater);
      const yGap = Math.abs(toAnchor.y - drive.final.y);
      let reason = null;
      if (minY < 2) reason = '坠落(y<2)';
      else if (anyWater) reason = '被水推';
      else if (!last.onGround && last.vy < 0) reason = '缺口/悬空（下落未落地）';
      else if (last.onGround && yGap > 3) reason = '竖向高差（无梯/阶可达）';
      else reason = '几何阻挡（撞墙/缺口）';

      // 最窄净宽（卡点垂直朝向扫脚/头两层）
      const width = await evaluate(`(async()=>{
        const W=await import('/src/world.ts'); const P=await import('/src/player.ts');
        const p=${JSON.stringify(drive.final)}, wp=${JSON.stringify(toAnchor)};
        const dx=wp.x-p.x, dz=wp.z-p.z; const hl=Math.hypot(dx,dz)||1;
        const px=-dz/hl, pz=dx/hl;
        const scan=(yy)=>{ let run=0,best=0;
          for(let o=-8;o<=8;o++){ const bx=Math.floor(p.x+px*o),bz=Math.floor(p.z+pz*o);
            if(!P.isSolid(W.getBlock(bx,yy,bz))){run++;best=Math.max(best,run);}else run=0; } return best; };
        return {feetAir:scan(Math.floor(p.y)), headAir:scan(Math.floor(p.y)+1)};
      })()`);
      segRec.narrowWidth = width;

      // 段三态判定
      if (drive.reach) {
        segRec.verdict = drive.jumped ? '部分通' : '通';
        segRec.blocking = null;
        segRec.recommendation = drive.jumped
          ? '段内可通行，但途中需自动跳上 1 格障碍；建议复核该处踏步是否足够宽缓。'
          : '段内可由真实步行抵达，无需整改。';
        carriedFromPrev = toAnchor;
      } else {
        chainComplete = false;
        carriedFromPrev = null; // 本段未走通，下一段回到自身 from 锚点，不承接失败落点
        segRec.verdict = '不通';
        segRec.blocking = reason;
        // 设计非行走面 → 设计不连；设计声称可走但走不通 → 真缺陷
        segRec.defectType = seg.expect === 'decorative' ? '设计不连（非行走面，不算缺陷）' : '真缺陷（声称可走但物理不可达）';
        const wMin = Math.min(width.feetAir, width.headAir);
        segRec.stuck = { at: drive.final, minY, yGap: Math.round(yGap), netHorizontal: Number(Math.hypot(drive.final.x - fromAnchor.x, drive.final.z - fromAnchor.z).toFixed(2)) };
        if (seg.expect === 'decorative') {
          segRec.recommendation = '该连接在 stamp 中为结构件/壳体/缆索，设计上就不是玩家行走面；记为设计不连，不列为缺陷。';
        } else if (reason === '竖向高差（无梯/阶可达）') {
          segRec.recommendation = `声称可走但存在 ${Math.round(yGap)} 格竖向高差，无踏步/斜梯/天梯搭接；建议补 ≥3 宽斜梯或台阶，起止坐标见 from/to。`;
        } else if (reason === '缺口/悬空（下落未落地）') {
          segRec.recommendation = '两段之间存在水平/竖向缺口；补实体桥面或斜梯搭接，避免坠空。';
        } else {
          segRec.recommendation = `几何阻挡：脚层净宽 ${width.feetAir}、头层 ${width.headAir}（最小 ${wMin}）；建议加宽至 ≥3 格净宽或补齐挡墙缺口。`;
        }
      }

      // 段终点/卡点截图
      const eShot = await send('Page.captureScreenshot', { format: 'png' });
      const eName = drive.reach ? `${kind}-${seg.id}-end.png` : `${kind}-${seg.id}-stuck.png`;
      const ePath = path.join(shotDir, eName);
      await fs.writeFile(ePath, Buffer.from(eShot.data, 'base64'));
      segRec.screenshots.push(path.relative(root, ePath).replaceAll('\\', '/'));

      civ.segments.push(segRec);
      console.log(`[seg] ${kind}/${seg.id} ${segRec.verdict} ${segRec.defectType ?? ''} reason=${reason ?? '-'}`);
    }

    civ.completePath = chainComplete;
    report.civs.push(civ);
  }

  if (errors.length) console.log('[seg] browser errors:', JSON.stringify(errors.slice(0, 3)));
  const jsonPath = path.join(outRoot, 'walk-connectivity.json');
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  console.log(`[seg] wrote ${path.relative(root, jsonPath)}`);
});
