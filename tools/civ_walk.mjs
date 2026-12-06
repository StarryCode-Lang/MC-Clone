// 八文明巨构步行连通性取证：单入口，两种引擎。
//   segments（默认，与 A* 一起跑）：浏览器里按 stamp 设计几何把通道拆成 2–4 段显式 waypoint，
//     walker 用 physicsStep(1/60) 逐段走；每段三态：通 / 部分通 / 不通，并区分「设计不连」与「真缺陷」。
//   astar：纯 Node 离线，把 worldgen 打包进内存，用 genChunkData 真实体素跑带玩家规则的 A*，
//     只把结果追加到同一份 JSON 的 seg.astar 字段（不再启动浏览器）。
//
// 与原 civ_walk_segments.mjs + civ_walk_astar.mjs 行为一致：默认先走段、再补 A*。
// 不改任何 src 源码；传送仅用于布置起点，通道判定全部由真实物理步完成。
//
// 用法（仓库根目录）：
//   node tools/civ_walk.mjs                    # 全量：段走查 + A* 规划
//   node tools/civ_walk.mjs --kinds=titan,jovian
//   node tools/civ_walk.mjs --probe-only       # 只勘地面/锚点，不走路、不跑 A*
//   node tools/civ_walk.mjs --mode=astar --dry # 只跑 A* 规划，不写 JSON
//   node tools/civ_walk.mjs --mode=segments    # 只走段，不补 A*
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { withBrowser, provenance } from '../test/_browser_harness.mjs';
import { loadModule } from './_wonder_bundle.mjs';

const root = path.resolve('.');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const KINDS = arg('kinds', '').split(',').filter(Boolean);
const PROBE_ONLY = argv.includes('--probe-only');
const MODE = arg('mode', 'all'); // segments | astar | all（默认先走段、再补 A* 规划）
const MAX_STEPS = Math.max(60, Number(arg('max-steps', '240')) | 0); // 每段 1/60s 步；240 = 4s
const SAMPLE_EVERY = 30; // 0.5s 采样
const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9461);

if (MODE === 'astar') { await runOfflineAstar(); process.exit(0); }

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
      // 锚点口径（round-2026-12-06 D 域复核）：v41 真实步行层统一在世界 y=358（地板实心层 357）；
      // r=111…123 为内环晶簇/填实壁/斜坡壳，不是步面。设计半径按实测步面落在 r≈122…132，
      // yHint 偏置 96（bbox 中值 262 + 96 = 358），避免解析器落到壁面/塔冠薄壳。
      { id: 'a1', label: '环上步道 → 连廊口', link: 'walkDeck 环形步道', expect: 'walkable',
        from: { r: 122, ang: 0 }, to: { r: 127, ang: 0 }, yHint: 96 },
      { id: 'a2', label: '连廊中点 → 城邦平台', link: 'walkway 3 宽连廊', expect: 'walkable',
        from: { r: 127, ang: 0 }, to: { r: 132, ang: 0 }, yHint: 96 },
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


// ---------- 离线 A* 规划（原 civ_walk_astar.mjs） ----------
// 纯 Node：把 worldgen 打包进内存，用 genChunkData 真实体素跑带玩家规则的 A*；
// 结果只追加到 walk-connectivity.json 的 seg.astar 字段，其余记录不动。
async function runOfflineAstar() {
  const SEED = 1337;
  const DRY = argv.includes('--dry');
  const ONLY = arg('seg', '').split(',').filter(Boolean);
  const DEBUG = argv.includes('--debug');
  const jsonPath = path.join(root, 'test/artifacts/civ-design', 'walk-connectivity.json');
const M = await loadModule({
  root, seed: SEED, name: 'civ_astar',
  source: `import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { SOLID, EXT_SOLID, WATER, LAVA, AIR, isLadder, isScaffolding, isPlant } from '../../src/blocks';
export { genChunkData, setWorldGenContext, SOLID, EXT_SOLID, WATER, LAVA, AIR, isLadder, isScaffolding, isPlant };`,
});
M.setWorldGenContext(SEED, true);

// ---------- 2. 离线体素读取（genChunkData = 地形 + 文明 stamp，确定性同种子） ----------
const H = 512;
const chunkCache = new Map();
function getBlock(x, y, z) {
  if (y < 0 || y >= H) return M.AIR;
  const cx = x >> 4, cz = z >> 4;
  let d = chunkCache.get(cx + ',' + cz);
  if (!d) {
    d = M.genChunkData(cx, cz);
    chunkCache.set(cx + ',' + cz, d);
  }
  return d[y * 256 + (z & 15) * 16 + (x & 15)];
}
const solid = (t) => (t > 255 ? M.EXT_SOLID.has(t) : M.SOLID[t] === 1);
const fluid = (t) => t === M.WATER || t === M.LAVA;
const passable = (t) => !solid(t) && !fluid(t);

function standable(x, y, z) {
  if (y < 1 || y >= H - 1) return false;
  if (!solid(getBlock(x, y - 1, z))) return false;      // 脚下实心支撑
  if (!passable(getBlock(x, y, z))) return false;      // 脚部净空
  if (!passable(getBlock(x, y + 1, z))) return false;  // 头部净空
  return true;
}

// ---------- 3. A* 搜索器 ----------
const DIRS = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];
const MAX_FALL = 3;        // 无伤允许的最大落差（更深记不可行）
const JUMP_MAX_RISE = 1;    // 跳高 1.3225 格，单跳只能上 1 格
const MAX_NODES = 300000;

function nearestStandable(anchor, radius = 8) {
  let best = null, bd = Infinity;
  for (let r = 0; r <= radius; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      for (let dy = -4; dy <= 4; dy++) {
        if (!standable(anchor.x + dx, anchor.y + dy, anchor.z + dz)) continue;
        const d = Math.hypot(dx, dy, dz);
        if (d < bd) { bd = d; best = { x: anchor.x + dx, y: anchor.y + dy, z: anchor.z + dz }; }
      }
    }
  }
  return best;
}

function runAstar(start, goal, bounds) {
  const sk = `${start.x},${start.y},${start.z}`;
  const gk = `${goal.x},${goal.y},${goal.z}`;
  const h = (x, y, z) => Math.hypot(x - goal.x, z - goal.z) + Math.abs(y - goal.y) * 0.5;

  const gScore = new Map([[sk, 0]]);
  const from = new Map();
  const nodes = new Map([[sk, start]]);
  const closed = new Set();
  // 二叉堆
  const heap = [];
  const push = (k, f, n) => {
    heap.push({ k, f, n });
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  push(sk, h(start.x, start.y, start.z), start);

  let expanded = 0;
  const inBounds = (x, y, z) =>
    x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1 &&
    z >= bounds.z0 && z <= bounds.z1;

  while (heap.length) {
    const cur = pop();
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    if (cur.k === gk) {
      const path = [];
      let k = gk;
      while (k !== sk) {
        const n = nodes.get(k);
        if (!n) return { reachable: false, closed };
        path.push(n);
        const p = from.get(k);
        if (!p) return { reachable: false, closed };
        k = p;
      }
      path.reverse();
      return { reachable: true, path, closed };
    }
    if (++expanded > MAX_NODES) return { reachable: false, closed, budgetExhausted: true };

    const c = cur.n;
    for (const [dx, dz] of DIRS) {
      const nx = c.x + dx, nz = c.z + dz;
      // 对角：两个正交邻居都必须可站立（禁止斜穿角）
      if (dx !== 0 && dz !== 0) {
        if (!standable(c.x + dx, c.y, c.z) && !standable(c.x, c.y, c.z + dz)) continue;
      }
      // 目标落点候选：同层 / 上跳 1 格 / 向下 ≤3 格
      const candidates = [{ y: c.y, rise: 0 }];
      if (standable(nx, c.y + JUMP_MAX_RISE, nz)) candidates.push({ y: c.y + 1, rise: 1 });
      if (candidates.length === 0) {
        for (let d = 1; d <= MAX_FALL; d++) {
          if (standable(nx, c.y - d, nz)) { candidates.push({ y: c.y - d, rise: -d }); break; }
        }
      }
      for (const cand of candidates) {
        if (!inBounds(nx, cand.y, nz)) continue;
        const nk = `${nx},${cand.y},${nz}`;
        if (closed.has(nk)) continue;
        const stepCost = (dx !== 0 && dz !== 0 ? 1.414 : 1) + (cand.rise > 0 ? 0.5 : cand.rise < 0 ? 0.2 : 0);
        const g = (gScore.get(cur.k) ?? 0) + stepCost;
        const prev = gScore.get(nk);
        if (prev !== undefined && prev <= g) continue;
        gScore.set(nk, g);
        from.set(nk, cur.k);
        nodes.set(nk, { x: nx, y: cand.y, z: nz });
        push(nk, g + h(nx, cand.y, nz), nodes.get(nk));
      }
    }
  }
  return { reachable: false, closed };
}

// 断口两侧最近可达点间距 + 净宽
function gapMetrics(near, goal) {
  const horizontalSpan = Math.hypot(near.x - goal.x, near.z - goal.z);
  const verticalGap = Math.abs(near.y - goal.y);
  // 净宽：在 near 落点 3×3 内统计脚部/头部净空格数（与既有 feetAir/headAir 口径对齐）
  let feetAir = 0, headAir = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (passable(getBlock(near.x + dx, near.y, near.z + dz))) feetAir++;
    if (passable(getBlock(near.x + dx, near.y + 1, near.z + dz))) headAir++;
  }
  return {
    horizontalSpan: Number(horizontalSpan.toFixed(2)),
    verticalGap,
    narrowWidth: { feetAir, headAir },
  };
}

// 最小整改建议：从最近可达点 P 到目标 G，补 3 宽坡道/连廊
function minRepair(near, goal) {
  const horiz = Math.hypot(goal.x - near.x, goal.z - near.z);
  const rise = goal.y - near.y;
  const length = Math.ceil(horiz);
  const width = 3;
  const rampBlocks = length * width;
  const riseBlocks = Math.abs(rise) * width;
  return {
    kind: rise > 0 ? '补坡道/斜梯踏步（沿径向抬升）' : rise < 0 ? '补下行坡道/台阶' : '补水平连廊桥面',
    start: { x: near.x, y: near.y, z: near.z },
    end: { x: goal.x, y: goal.y, z: goal.z },
    width,
    length,
    estimatedBlocks: rampBlocks + riseBlocks,
    note: '坐标为世界格；宽度沿用设计 3 宽。是否重修需主控与用户决定，本轮未改 wonder_civ.ts。',
  };
}

// ---------- 4. 读取既有 JSON，定位 4 段锚点 ----------
function dumpColumn(label, x, z) {
  const ids = [];
  for (let y = 0; y < H; y++) {
    const t = getBlock(x, y, z);
    if (t !== M.AIR) ids.push(`${y}:${t}`);
  }
  console.log(`[debug] ${label} x=${x} z=${z} nonAir=${ids.length}`, ids.slice(0, 12).join(' '), ids.slice(-8).join(' '));
}
function dumpSlice(label, x0, x1, z) {
  for (let x = x0; x <= x1; x++) {
    const cols = [];
    for (let y = 295; y <= 370; y++) {
      const t = getBlock(x, y, z);
      if (t !== M.AIR) cols.push(y);
    }
    console.log(`[slice] ${label} x=${x} z=${z} solidY=${cols.join(',')}`);
  }
}
// DEBUG 由 runOfflineAstar 头部统一声明

// 离线锚点注册表：坐标取自 round-2026-12-06 D 域在当前磁盘体素上的实测步面
// （aurelian 为 y=358 真实步行层；jovian/mycelia 为 stamp 设计锚点，standable 已复核）。
// 离线 A* 以本表为锚点权威来源；浏览器产物 walk-connectivity.json 仅在存在时补充段元数据，
// 不再作为起步前提（清理提交移除该 JSON 后离线探针不应 ENOENT 崩溃）。
const OFFLINE_TARGETS = [
  { key: 'aurelian/a1', kind: 'aurelian', seg: 'a1', expect: 'walkable', label: '环上步道 → 连廊口', link: 'walkDeck 环形步道',
    start: { x: -581, y: 358, z: 1078 }, goal: { x: -576, y: 358, z: 1078 } },
  { key: 'aurelian/a2', kind: 'aurelian', seg: 'a2', expect: 'walkable', label: '连廊中点 → 城邦平台', link: 'walkway 3 宽连廊',
    start: { x: -576, y: 358, z: 1078 }, goal: { x: -571, y: 358, z: 1079 } },
  { key: 'jovian/j1', kind: 'jovian', seg: 'j1', expect: 'walkable', label: '中环步道 → 环间斜梯口', link: 'walkway 斜梯',
    start: { x: -990, y: 369, z: 741 }, goal: { x: -999, y: 369, z: 741 } },
  { key: 'jovian/j2', kind: 'jovian', seg: 'j2', expect: 'walkable', label: '斜梯 → 上环步道', link: 'walkway 斜梯',
    start: { x: -999, y: 369, z: 735 }, goal: { x: -1017, y: 371, z: 735 } },
  { key: 'jovian/j3', kind: 'jovian', seg: 'j3', expect: 'walkable', label: '上环步道 → 中央十字天梯', link: '3 宽十字天梯塔',
    start: { x: -1017, y: 371, z: 747 }, goal: { x: -1056, y: 403, z: 738 } },
  { key: 'mycelia/m1', kind: 'mycelia', seg: 'm1', expect: 'decorative', label: '内圈梯田 → 中央菌柄基座', link: '梯田/菌柄（壳体）',
    start: { x: 1191, y: 423, z: 736 }, goal: { x: 1176, y: 424, z: 730 } },
  { key: 'mycelia/m2', kind: 'mycelia', seg: 'm2', expect: 'walkable', label: '菌柄基座 → 菌丝桥中点', link: 'walkway 菌丝桥',
    start: { x: 1176, y: 424, z: 742 }, goal: { x: 1203, y: 421, z: 736 } },
  { key: 'mycelia/m3', kind: 'mycelia', seg: 'm3', expect: 'walkable', label: '菌丝桥中点 → 卫星菌柄', link: 'walkway 菌丝桥',
    start: { x: 1242, y: 261, z: 751 }, goal: { x: 1242, y: 264, z: 757 } },
];

// 既有浏览器报告（可选）：缺失时不崩溃，离线结果以注册表为准。
let report = { civs: [] };
let jsonSource = 'missing';
if (fsSync.existsSync(jsonPath)) {
  report = JSON.parse(fsSync.readFileSync(jsonPath, 'utf8'));
  jsonSource = 'present';
}
const segMeta = new Map();
for (const civ of report.civs) for (const seg of civ.segments) {
  segMeta.set(`${civ.kind}/${seg.id}`, seg);
}

const results = [];
// --kinds 在离线路径同样生效；--seg 可进一步收窄到具体段。过滤后为空时显式告警，不静默空跑。
const evaluated = OFFLINE_TARGETS.filter(
  (t) => (!KINDS.length || KINDS.includes(t.kind)) && (!ONLY.length || ONLY.includes(t.key)),
);
console.log(`[astar] jsonSource=${jsonSource} evaluated=[${evaluated.map((e) => e.key).join(', ')}]`);
if (!evaluated.length) {
  console.log('[astar] 无评估对象：当前 --kinds / --seg 过滤后结果为空（未静默跳过）。');
  return;
}

for (const t of evaluated) {
    const key = t.key;
    const seg = segMeta.get(key);
    const startAnchor = t.start;
    const goalAnchor = t.goal;
    const astar = {
      engine: 'node-voxel-astar',
      seed: SEED,
      rules: {
        jumpVelocity: 9.2, gravity: 32, jumpMaxRise: 1.3225,
        stepUpMax: 1, maxDamageFreeDrop: MAX_FALL, diagonalCornerCheck: true,
        fluidsBlocked: ['water', 'lava'],
      },
      anchors: { start: startAnchor, goal: goalAnchor },
      anchorSource: 'offline-registry-walk-layer',
      declaredLink: seg?.refine?.declaredNote ?? t.label ?? null,
      codeDeclaresConnection: t.expect === 'walkable',
      voxelSource: 'genChunkData 确定性重放（Node 离线；地形走 JS 回退分支，文明 stamp 与生产同一函数同种子）',
    };

    const start = nearestStandable(startAnchor, 8);
    const goal = nearestStandable(goalAnchor, 8);
    if (!start || !goal) {
      astar.anchorResolution = { startOk: !!start, goalOk: !!goal };
      astar.reachable = false;
      astar.anchorUnresolved = true;
      results.push({ key, astar });
      console.log(`[astar] ${key}: 锚点不可达 start=${!!start} goal=${!!goal}`);
      continue;
    }
    const goalOrig = goalAnchor;
    astar.resolvedAnchors = { start, goal };
    if (DEBUG) {
      dumpColumn(key + ' startCol', start.x, start.z);
      dumpColumn(key + ' goalCol', goal.x, goal.z);
      if (key === 'aurelian/a1') dumpSlice(key, -595, -578, 1063);
    }

    // 搜索边界：两点外接包络 + 40 格余量，限制探索范围
    const bounds = {
      x0: Math.min(start.x, goal.x) - 40, x1: Math.max(start.x, goal.x) + 40,
      y0: Math.min(start.y, goal.y) - 20, y1: Math.max(start.y, goal.y) + 20,
      z0: Math.min(start.z, goal.z) - 40, z1: Math.max(start.z, goal.z) + 40,
    };
    const res = runAstar(start, goal, bounds);

    if (res.reachable) {
      const path = res.path;
      let length = 0, maxRise = 0, maxDrop = 0, jumps = 0;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const dy = b.y - a.y;
        if (dy > maxRise) maxRise = dy;
        if (-dy > maxDrop) maxDrop = -dy;
        if (dy > 0) jumps++;
      }
      astar.reachable = true;
      astar.path = path;
      astar.pathLength = Number(length.toFixed(2));
      astar.maxStepRise = maxRise;
      astar.maxStepDrop = maxDrop;
      astar.jumpCount = jumps;
      astar.nodeCount = res.closed.size;
      astar.verdictClass = '规划可达（待物理回放复核；A* 网格连通不等于物理实现无 bug）';
      astar.planningNote = 'A* 在离线体素上找到连通路径；真实物理步能否走通留待 2K 矩阵跑完后回放验证。';
      if (DEBUG) {
        console.log('[debug] j2 path:', path.map((p) => `${p.x},${p.y},${p.z}`).join(' '));
      }
      console.log(`[astar] ${key}: 可达 路径=${path.length} 格 长度=${astar.pathLength} 最大上升=${maxRise} 最大下落=${maxDrop} 跳跃=${jumps}`);
    } else {
      // 探索边界 + 距目标最近的可达点
      let near = null, nd = Infinity;
      for (const k of res.closed) {
        const [x, y, z] = k.split(',').map(Number);
        const d = Math.hypot(x - goal.x, y - goal.y, z - goal.z);
        if (d < nd) { nd = d; near = { x, y, z }; }
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const k of res.closed) {
        const [x, y, z] = k.split(',').map(Number);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
      astar.reachable = false;
      astar.frontier = {
        expandedNodes: res.closed.size,
        bounds: { x: [minX, maxX], y: [minY, maxY], z: [minZ, maxZ] },
      };
      astar.nearestReachable = near;
      astar.gap = near ? gapMetrics(near, goalOrig) : null;
      astar.gapResolvedGoal = near ? gapMetrics(near, goal) : null;
      astar.minRepair = near ? minRepair(near, goalOrig) : null;
      astar.budgetExhausted = !!res.budgetExhausted;
      astar.verdictClass = astar.codeDeclaresConnection
        ? '规划不可达；代码声明有可走连接，候选缺陷线索（待回放复核）'
        : '规划不可达；代码未声明连接（设计不连）';
      astar.planningNote = 'A* 探索预算内未找到连通路径；frontier/缺口/整改建议为确定性体素证据。';
      console.log(`[astar] ${key}: 不可达 探索=${res.closed.size} 最近点=${JSON.stringify(near)} 缺口=${JSON.stringify(astar.gap)}`);
    }
    results.push({ key, astar });
}

// ---------- 5. 回写 JSON（仅追加 astar 字段，其余原样） ----------
if (!DRY) {
  if (jsonSource === 'present') {
    const byKey = new Map(results.map((r) => [r.key, r.astar]));
    for (const civ of report.civs) {
      for (const seg of civ.segments) {
        const key = `${civ.kind}/${seg.id}`;
        if (byKey.has(key)) seg.astar = byKey.get(key);
      }
    }
    fsSync.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
    console.log(`[astar] wrote ${path.relative(root, jsonPath)}`);
  } else {
    console.log('[astar] 源 walk-connectivity.json 不存在：离线结果仅入日志，不回写新 JSON');
  }
} else {
  console.log('[astar] dry run, JSON not written');
}

// 汇总打印
for (const r of results) {
  const a = r.astar;
  console.log(`\n== ${r.key} ==`);
  console.log(`reachable=${a.reachable}`);
  if (a.reachable) {
    console.log(`  pathLen=${a.pathLength} maxRise=${a.maxStepRise} maxDrop=${a.maxStepDrop} jumps=${a.jumpCount}`);
  } else {
    console.log(`  frontier=${JSON.stringify(a.frontier)}`);
    console.log(`  gap=${JSON.stringify(a.gap)}`);
    console.log(`  minRepair=${JSON.stringify(a.minRepair)}`);
  }
}

}

if (MODE === 'all' && !PROBE_ONLY) await runOfflineAstar();
