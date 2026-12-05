// 八文明巨构「真实玩家步行连通性」取证。
//
// 与 tools/civ_connectivity.mjs（6 邻接体素洪泛，仅作参考）不同：本工具在浏览器内
// 装配真实物理，允许传送布置起点，但通道判定必须由 physicsStep(dt) 真实物理步走完；
// 每 0.5s 采样一次位置。卡住原因区分：几何阻挡 / 缺口悬空 / 滑落 / 被水推 / 坠落(y<2)。
// 走不通时给出最窄处实测宽度（格）与整改建议，不写“设计如此”。
//
// 用法（仓库根目录）：
//   node tools/civ_walk_connectivity.mjs --kinds=titan
//   node tools/civ_walk_connectivity.mjs --kinds=aurelian,voidchoir,mycelia,prism,titan,jovian,seraph,cloudreef
//   node tools/civ_walk_connectivity.mjs --probe-only
//
// 只读 / 驱动浏览器与既有模块，不改任何 src 源码。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, provenance } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const KINDS = arg('kinds', '').split(',').filter(Boolean);
const PROBE_ONLY = argv.includes('--probe-only');
const MAX_STEPS = Math.max(60, Number(arg('max-steps', '300')) | 0); // 1/60s 步；300 = 5s
const SAMPLE_EVERY = 30; // 30 步 = 0.5s 采样
const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9461);

const outRoot = path.join(root, 'test/artifacts/civ-design');
const shotDir = path.join(outRoot, 'walk-shots');
await fs.mkdir(shotDir, { recursive: true });

// bbox 站点坐标（来自 after/bbox-after.json，仅用于限定扫描 y/x/z 范围；落点仍由运行时 getBlock 找可站立顶面）。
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

// 通道定义：start/end 为径向带 r[0..1] 与相对 bbox 中值的高度带 dy[0..1]；
// 运行时在实测可站立面里挑最贴合的锚点。
const CHANNELS = {
  aurelian:  { label: '环上步道 ↔ 城邦实体平台（径向 3 宽入口连廊）',
    start: { r: [100, 155], dy: [-6, 6] },  end: { r: [110, 150], dy: [2, 12] } },
  voidchoir: { label: '钟室四柱 ↔ 双正交拱环',
    start: { r: [0, 22], dy: [-30, 10] },   end: { r: [16, 26], dy: [-30, 10] } },
  mycelia:   { label: '菌盖内圈底板（梯田）↔ 中央菌柄 → 卫星菌柄菌丝桥',
    start: { r: [18, 42], dy: [-10, 10] },   end: { r: [50, 95], dy: [-20, 10] } },
  prism:     { label: '12 根晶柱 ↔ 数据环三层实体楼板',
    start: { r: [40, 52], dy: [0, 30] },     end: { r: [0, 20], dy: [-10, 10] } },
  titan:     { label: '填实环形主甲板 ↔ 双层维护甲板（齿轮传动轴旁）',
    start: { r: [80, 100], dy: [-6, 6] },    end: { r: [26, 42], dy: [0, 40] } },
  jovian:    { label: '中/上两层环形步道 ↔ 环间斜梯 ↔ 3 宽十字天梯',
    start: { r: [58, 92], dy: [-6, 6] },     end: { r: [0, 6], dy: [-10, 20] } },
  seraph:    { label: '圣台 ↔ 胸身（三对羽状翼根部平台）',
    start: { r: [50, 74], dy: [-6, 6] },     end: { r: [10, 18], dy: [30, 70] } },
  cloudreef: { label: '主灯塔平台 ↔ 7 小灯塔 ↔ 5 飞艇航线航标',
    start: { r: [30, 56], dy: [-10, 10] },   end: { r: [30, 45], dy: [-20, 0] } },
};

const { commitSha, worktreeDirty, wasmSha } = await provenance(root);
const report = {
  phase: 'after',
  method: 'browser physics walk (physicsStep 1/60); teleport only to place start; no six-neighbor flood fill used for verdict',
  seed: 1337,
  sampleEverySec: 0.5,
  maxSteps: MAX_STEPS,
  viewport: { width: 1365, height: 900, deviceScaleFactor: 1 },
  commitSha, worktreeDirty, wasmSha,
  rows: [],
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

// 扫描站点范围内可站立顶面（实心 + 上方两格空气），按径向/高度分簇返回。
async function surveyFloors(evaluate, kind, bbox) {
  const { site, y, x, z } = bbox;
  return evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const P=await import('/src/player.ts');
    const cx=${site.x}, cz=${site.z};
    const x0=${x[0]},x1=${x[1]},z0=${z[0]},z1=${z[1]},y0=${y[0]},y1=${y[1]};
    const step=3; const floors=[];
    for(let bx=x0;bx<=x1;bx+=step) for(let bz=z0;bz<=z1;bz+=step){
      let top=-1;
      for(let yy=y1;yy>=y0;yy--){
        if(P.isSolid(w.getBlock(bx,yy,bz))){top=yy;break;}
      }
      if(top<2) continue;
      const a1=w.getBlock(bx,top+1,bz), a2=w.getBlock(bx,top+2,bz);
      if(P.isSolid(a1)||P.isSolid(a2)) continue;
      const r=Math.hypot(bx-cx,bz-cz);
      // 3×3 支撑度：同高度相邻顶面实心计数（1..9），低于 5 视为薄壳/边缘面。
      let sup=0;
      for(let ox=-1;ox<=1;ox++)for(let oz=-1;oz<=1;oz++){
        const ny=top;
        if(P.isSolid(w.getBlock(bx+ox,ny,bz+oz))) sup++;
      }
      floors.push({x:bx,y:top+1,z:bz,r:Math.round(r),by:w.getBlock(bx,top,bz),sup});
    }
    // 分簇：径向带 15，高度带 15
    const clusters=new Map();
    for(const f of floors){
      const rb=Math.round(f.r/15), yb=Math.round(f.y/15);
      const key=rb+'|'+yb;
      if(!clusters.has(key)) clusters.set(key,{bandR:rb*15,bandY:yb*15,count:0,sumX:0,sumY:0,sumZ:0,rep:f});
      const c=clusters.get(key); c.count++; c.sumX+=f.x;c.sumY+=f.y;c.sumZ+=f.z;
      if(f.r<c.rep.r) c.rep=f;
    }
    const out=[...clusters.values()].map(c=>({
      bandR:c.bandR, bandY:c.bandY, count:c.count,
      rep:{x:Math.round(c.sumX/c.count),y:Math.round(c.sumY/c.count),z:Math.round(c.sumZ/c.count),r:c.rep.r}
    })).sort((a,b)=>b.count-a.count);
    return {floorCount:floors.length, clusters:out.slice(0,40), floors};
  })()`);
}

// 在实测面里挑最贴合 zone 的锚点；excludeNear 内的点排除，保证起止可区分。
function pickAnchor(floors, zone, midY, excludeNear) {
  if (!floors || !floors.length) return null;
  let best = null, bd = 1e9;
  for (const f of floors) {
    if (excludeNear && Math.hypot(f.x - excludeNear.x, f.z - excludeNear.z) < 6) continue;
    const rOk = f.r >= zone.r[0] && f.r <= zone.r[1];
    const dy = f.y - midY;
    const yOk = dy >= zone.dy[0] && dy <= zone.dy[1];
    const rPen = Math.min(Math.abs(f.r - zone.r[0]), Math.abs(f.r - zone.r[1]));
    const yPen = Math.min(Math.abs(dy - zone.dy[0]), Math.abs(dy - zone.dy[1]));
    const pen = (rOk ? 0 : rPen) + (yOk ? 0 : yPen) + Math.max(0, 5 - (f.sup || 1)) * 0.5;
    if (pen < bd) { bd = pen; best = { ...f, zonePenalty: Number(pen.toFixed(2)) }; }
  }
  return best;
}

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-walk-${Date.now()}`),
  profilePrefix: 'civ-walk-',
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
    const row = { kind, channel: channel.label, site: bbox.site, samples: [], screenshots: [] };
    console.log(`[walk] ${kind} start`);

    const spot = await findCenter(evaluate, kind);
    if (!spot) { row.error = 'no center'; report.rows.push(row); console.log('[walk] no center', kind); continue; }
    // 以 bbox-after.json 记录的站点为准定位（worldgen 可能有多个同类实例），findCenter 仅作存在性确认。
    const site = { x: bbox.site.x, z: bbox.site.z, h: bbox.site.h };
    row.site = site;

    // 中心预热 + 强制物化网格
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

    const survey = await surveyFloors(evaluate, kind, bbox);
    row.survey = survey;
    const midY = Math.round((bbox.y[0] + bbox.y[1]) / 2);
    const floors = survey.floors || survey.clusters.map((c) => c.rep);
    const start = pickAnchor(floors, channel.start, midY, null);
    const end = pickAnchor(floors, channel.end, midY, start);
    row.anchors = { start, end };
    const anchorGap = start && end ? Math.hypot(end.x - start.x, end.z - start.z) : 0;

    if (PROBE_ONLY) {
      report.rows.push(row);
      console.log(`[walk] ${kind} probe floors=${survey.floorCount} clusters=${survey.clusters.length} start=${JSON.stringify(start)} end=${JSON.stringify(end)}`);
      continue;
    }

    if (!start || !end) {
      row.conclusion = '不通';
      row.stuck = { reason: '无可站立锚点', detail: `start=${start ? 'ok' : 'missing'} end=${end ? 'ok' : 'missing'}` };
      row.recommendation = '通道两端在实测体素中均未找到带 2 格净空的可站立面；需先补实体楼板/甲板再复核。';
      report.rows.push(row);
      console.log(`[walk] ${kind} no anchor`);
      continue;
    }
    if (anchorGap < 6) {
      row.conclusion = '不通';
      row.stuck = { reason: '起止锚点重合（通道两端无可区分实测面）', at: end, anchorGap: Number(anchorGap.toFixed(2)) };
      row.recommendation = '实测可站立面在通道两端落在同一处，未发现分离的两段甲板/平台；需核对设计分区并补出独立的两端站立面后再复核。';
      report.rows.push(row);
      console.log(`[walk] ${kind} collapsed anchors gap=${anchorGap.toFixed(2)}`);
      continue;
    }

    // 布置起点：创造但关闭飞行，摔落伤害清零，满血满饥饿；真实物理步行。
    await evaluate(`(async()=>{
      const g=window.GAME;
      const C=await import('/src/config.ts'); const P=await import('/src/player.ts');
      C._setCreative(true); C._setFlying(false); C._setDead(false); C._setFallDist(0);
      g.player.health=20; g.player.hunger=20; g.player.saturation=5;
      Object.keys(P.keys).forEach(k=>P.keys[k]=false);
      g.player.pos.set(${start.x},${start.y},${start.z}); g.player.vel.set(0,0,0);
      g.player.pitch=0;
      return true;
    })()`);
    await pause(300);

    // 起点截图
    const startShot = await send('Page.captureScreenshot', { format: 'png' });
    const startShotPath = path.join(shotDir, `${kind}-start.png`);
    await fs.writeFile(startShotPath, Buffer.from(startShot.data, 'base64'));
    row.screenshots.push(path.relative(root, startShotPath).replaceAll('\\', '/'));

    // 真实物理步行：页面内泵步，0.5s 采样；自动上 1 格台阶。
    const drive = await evaluate(`(async()=>{
      const g=window.GAME; const P=await import('/src/player.ts'); const W=await import('/src/world.ts');
      const start=${JSON.stringify(start)}, end=${JSON.stringify(end)};
      const steps=${MAX_STEPS}, sampleEvery=${SAMPLE_EVERY};
      const samples=[];
      const hdist=()=>Math.hypot(end.x-g.player.pos.x,end.z-g.player.pos.z);
      const reach=()=>hdist()<2.5 && Math.abs(end.y-g.player.pos.y)<3;
      let stuckReason=null;
      let prevX=g.player.pos.x, prevZ=g.player.pos.z, prevY=g.player.pos.y;
      let lastProgressT=0;
      for(let i=0;i<steps;i++){
        const dx=end.x-g.player.pos.x, dz=end.z-g.player.pos.z;
        g.player.yaw=Math.atan2(-dx,-dz);
        // 前方 1 格：实心且上方空气 → 跳
        const fx=Math.floor(g.player.pos.x - Math.sin(g.player.yaw));
        const fz=Math.floor(g.player.pos.z - Math.cos(g.player.yaw));
        const feetY=Math.floor(g.player.pos.y);
        const aheadFeet=W.getBlock(fx,feetY+1,fz);
        const aheadHead=W.getBlock(fx,feetY+2,fz);
        P.keys.KeyW=true; P.keys.KeyA=false; P.keys.KeyD=false; P.keys.KeyS=false;
        P.keys.Space=(P.isSolid(aheadFeet)&&!P.isSolid(aheadHead));
        P.physicsStep(1/60);
        if(i%sampleEvery===0){
          samples.push({t:Number((i/60).toFixed(2)),x:Math.round(g.player.pos.x*100)/100,
            y:Math.round(g.player.pos.y*100)/100,z:Math.round(g.player.pos.z*100)/100,
            onGround:g.player.onGround,inWater:g.player.inWater,
            vy:Math.round(g.player.vel.y*100)/100,
            hToEnd:Math.round(hdist()*100)/100});
        }
        if(reach()) break;
        // 1s 内水平位移不足 0.15 格 → 卡住
        if(i>0 && i%60===0){
          const moved=Math.hypot(g.player.pos.x-prevX,g.player.pos.z-prevZ);
          if(moved<0.15){ lastProgressT=i/60; break; }
          prevX=g.player.pos.x; prevZ=g.player.pos.z; prevY=g.player.pos.y;
        }
      }
      const final={x:Math.round(g.player.pos.x*100)/100,y:Math.round(g.player.pos.y*100)/100,z:Math.round(g.player.pos.z*100)/100};
      return {samples,final,reach:reach(),lastProgressT};
    })()`);

    row.samples = drive.samples;
    row.final = drive.final;

    // 卡住原因分类
    const last = drive.samples[drive.samples.length - 1] || {};
    const minY = Math.min(...drive.samples.map((s) => s.y));
    const anyWater = drive.samples.some((s) => s.inWater);
    const netH = Math.hypot(drive.final.x - start.x, drive.final.z - start.z);
    const yGap = Math.abs(end.y - drive.final.y);
    let reason = null;
    if (drive.reach) reason = null;
    else if (minY < 2) reason = '坠落(y<2)';
    else if (anyWater) reason = '被水推';
    else if (!last.onGround && last.vy < 0) reason = '缺口/悬空（下落未落地）';
    else if (last.onGround && yGap > 3) reason = '竖向高差（无梯/阶可达）';
    else if (last.onGround && last.y < start.y - 1) reason = '斜坡滑落';
    else if (last.onGround && netH < 1.0) reason = '几何阻挡（撞墙/缺口）';
    else reason = '几何阻挡（撞墙/缺口）';

    // 最窄处实测宽度：在卡点垂直于朝向，扫脚/头两层连续空气格数
    const width = await evaluate(`(async()=>{
      const W=await import('/src/world.ts'); const P=await import('/src/player.ts');
      const p=${JSON.stringify(drive.final)};
      const dx=${end.x}-p.x, dz=${end.z}-p.z; const hl=Math.hypot(dx,dz)||1;
      const px=-dz/hl, pz=dx/hl; // 垂直方向
      const feetY=Math.floor(p.y), headY=feetY+1;
      const scan=(yy)=>{ let run=0,best=0;
        for(let o=-8;o<=8;o++){
          const bx=Math.floor(p.x+px*o), bz=Math.floor(p.z+pz*o);
          if(!P.isSolid(W.getBlock(bx,yy,bz))){run++;best=Math.max(best,run);} else run=0;
        } return best; };
      return {feetAir:scan(feetY), headAir:scan(headY)};
    })()`);
    row.narrowWidth = width;

    // 终点/卡点截图
    const endShot = await send('Page.captureScreenshot', { format: 'png' });
    const endName = drive.reach ? `${kind}-end.png` : `${kind}-stuck.png`;
    const endShotPath = path.join(shotDir, endName);
    await fs.writeFile(endShotPath, Buffer.from(endShot.data, 'base64'));
    row.screenshots.push(path.relative(root, endShotPath).replaceAll('\\', '/'));

    row.traveledHorizontal = Number(netH.toFixed(2));
    if (drive.reach && netH >= 6) {
      row.conclusion = '通';
      row.stuck = null;
      row.recommendation = '通道可由真实步行抵达，无需整改。';
    } else if (drive.reach) {
      row.conclusion = '部分通';
      row.stuck = { reason: '仅同面短距可达，未覆盖完整通道' };
      row.recommendation = '起点与终点落在同一甲板/平台的短距范围内，未验证到远端结构；需补多段路径或梯阶后再复核全通道。';
    } else {
      row.conclusion = '不通';
      row.stuck = { reason, at: drive.final, minY, netHorizontal: Number(netH.toFixed(2)) };
      const wMin = Math.min(width.feetAir, width.headAir);
      if (reason === '坠落(y<2)') row.recommendation = '起点到终点之间存在悬空缺口/无支撑落点；补实体桥面或在缺口处加踏步，避免直接坠空。';
      else if (reason === '被水推') row.recommendation = '通道内存在水流/气泡柱把玩家推离路线；改排水、加导流或在步道两侧加挡水沿。';
      else if (reason === '斜坡滑落') row.recommendation = '坡道过陡导致站立后下滑；改为台阶式踏步（每级 ≤1 格高差）或加防滑/挡边。';
      else if (reason === '竖向高差（无梯/阶可达）') row.recommendation = `终点相对起点存在 ${Math.round(yGap)} 格竖向高差，主甲板到上层环台之间无踏步/斜梯/天梯搭接；建议补 ≥3 宽斜梯或台阶踏步连接两层甲板。`;
      else if (reason === '缺口/悬空（下落未落地）') row.recommendation = '两段甲板/步道之间存在水平或竖向缺口；补齐搭接块或加斜梯连接。';
      else row.recommendation = `几何阻挡：实测最窄处脚层空气 ${width.feetAir} 格、头层 ${width.headAir} 格（最小 ${wMin} 格）；建议加宽至 ≥3 格净宽、补挡墙缺口或抬高/降低入口对齐甲板高度。`;
    }
    report.rows.push(row);
    console.log(`[walk] ${kind} conclusion=${row.conclusion} reason=${row.stuck?.reason ?? '-'} samples=${drive.samples.length}`);
  }

  if (errors.length) console.log('[walk] browser errors:', JSON.stringify(errors.slice(0, 3)));
  for (const r of report.rows) if (r.survey) delete r.survey.floors;
  const jsonPath = path.join(outRoot, 'walk-connectivity.json');
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  console.log(`[walk] wrote ${path.relative(root, jsonPath)}`);
});
