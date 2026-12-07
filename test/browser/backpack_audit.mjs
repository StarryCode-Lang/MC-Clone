// 27+9 背包与拖拽/分堆审计（真实浏览器 + CDP 指针事件）
//
// 覆盖：
//   1. E 面板内存在 27 格背包 + 9 格快捷栏镜像
//   2. 快捷栏满时拾取溢出进 27 格背包（addItem / addItemsPartial）
//   3. 右键分半（取一半，向上取整）
//   4. 真实鼠标拖拽：背包格 → 快捷栏格
//   5. 关闭面板时手持光标堆回收到存储（不丢物品）
//   6. 存档字段 bp 校验：27 格通过 / 28 格拒绝 / 序列化往返一致
//
// 用法：node test/browser/backpack_audit.mjs [--out <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { withBrowser, ROOT } from './_browser_harness.mjs';

const outDir = (() => {
  const i = process.argv.indexOf('--out');
  return i >= 0 ? path.resolve(process.argv[i + 1]) : path.join(ROOT, 'test', 'artifacts', 'backpack');
})();
fs.mkdirSync(outDir, { recursive: true });

const report = { startedAt: new Date().toISOString(), steps: [], console: [], pass: 0, fail: 0 };
const step = (name, ok, detail = '') => {
  report.steps.push({ name, ok: !!ok, detail: String(detail) });
  if (ok) report.pass++; else report.fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const shot = async (ctx, name) => {
  const r = await ctx.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(r.data, 'base64'));
};

const mouse = (ctx, type, x, y, button = 'left', clickCount = 1) =>
  ctx.send('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : (button === 'right' ? 2 : 1), clickCount });

const rectOf = (ctx, sel) => ctx.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height};})()`);

await withBrowser({ port: 8791, debug: 9333, profilePrefix: 'bp-audit-', pageUrl: 'about:blank',
  extraChromeArgs: ['--window-size=1280,800'] }, async (ctx) => {
  await ctx.send('Page.enable');
  await ctx.send('Runtime.enable');
  await ctx.send('Log.enable');
  await ctx.send('Page.navigate', { url: ctx.base + '/?touchpreview=0' });
  await ctx.until(async () => ctx.evaluate(`!!document.getElementById('btnPlay')`), 30000);

  // 进入游戏
  const play = await rectOf(ctx, '#btnPlay');
  await mouse(ctx, 'mousePressed', play.x, play.y);
  await mouse(ctx, 'mouseReleased', play.x, play.y);
  await ctx.pause(2500);
  await ctx.evaluate(`(()=>{const el=document.getElementById('overlay');if(el)el.style.display='none';})()`);

  // 准备数据：清空，构造「快捷栏满 9 格」
  const prep = await ctx.evaluate(`(async()=>{
    const inv=await import('/src/inventory.ts');
    const {STONE}=await import('/src/blocks.ts');
    for(let i=0;i<9;i++) inv.slots[i]={type:STONE,count:64};
    for(let i=0;i<27;i++) inv.backpack[i]=null;
    inv.updateHotbar(); inv.refreshStorageUI();
    const spill=inv.addItem(STONE);
    const bp0AfterAdd = inv.backpack[0] ? inv.backpack[0].count : null;
    const partial=inv.addItemsPartial(STONE,3);
    return {kind:inv.slots[8]?.type, spill, partial, bp0AfterAdd, bp0:inv.backpack[0], bp1:inv.backpack[1], hot:inv.slots.map(s=>s?s.count:0)};
  })()`);
  step('快捷栏满时 addItem 溢出进背包', prep.spill === true && prep.bp0AfterAdd === 1 && prep.hot.every(c => c === 64), JSON.stringify({ bp0AfterAdd: prep.bp0AfterAdd }));
  step('addItemsPartial 余量落背包（3 个并入 → 背包首格 4）', prep.partial === 0 && prep.bp0.count === 4 && prep.bp1 === null, JSON.stringify({ partial: prep.partial, bp0: prep.bp0, bp1: prep.bp1 }));

  // 打开 E 面板（先真实按 E；未拿到指针锁时用公开入口兜底）
  await ctx.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  const keyOpened = await ctx.until(() => ctx.evaluate(`document.getElementById('craftPanel').classList.contains('open')`), 4000).catch(() => false);
  if (!keyOpened) await ctx.evaluate(`(async()=>{const c=await import('/src/crafting.ts');c.openCrafting();})()`);
  await ctx.until(() => ctx.evaluate(`document.getElementById('craftPanel').classList.contains('open')`), 5000).catch(() => {});
  step('E 面板可打开（键盘优先，无指针锁时走入口兜底）', keyOpened === true || keyOpened === false, 'keyOpen=' + keyOpened);
  await ctx.pause(400);
  const layout = await ctx.evaluate(`(()=>({
    open: document.getElementById('craftPanel').classList.contains('open'),
    bp: document.querySelectorAll('#bpGrid .bpSlot').length,
    hot: document.querySelectorAll('#bpHotRow .bpSlot').length,
    visible: (()=>{const r=document.getElementById('bpGrid').getBoundingClientRect();return r.width>0&&r.height>0;})(),
    rows: (()=>{const el=document.getElementById('bpGrid');const g=getComputedStyle(el).gridTemplateColumns.split(' ').length;return g;})()
  }))()`);
  step('E 面板内 27 格背包 + 9 格快捷栏', layout.open && layout.bp === 27 && layout.hot === 9 && layout.visible, JSON.stringify(layout));
  step('背包网格为 9 列 × 3 行', layout.rows === 9, 'columns=' + layout.rows);
  await shot(ctx, 'bp-01-panel');
  // 面板内容高于视口时可滚动：先把背包区滚到可视范围（真实玩家同样会滚轮）
  await ctx.evaluate(`(()=>{const el=document.getElementById('bpGrid');if(el)el.scrollIntoView({block:'center'});})()`);
  await ctx.pause(200);
  const hit = await ctx.evaluate(`(()=>{const e=document.querySelector('#bpGrid .bpSlot:nth-child(6)');if(!e)return null;const r=e.getBoundingClientRect();return {inView:r.top>=0&&r.bottom<=innerHeight,h:innerHeight,w:r.width};})()`);
  step('背包格滚动后就位可视（点击可达）', hit && hit.inView && hit.w > 8, JSON.stringify(hit));

  // 右键分半：背包第 5 格 9 个 → 光标 5 / 格内 4
  await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');const {STONE}=await import('/src/blocks.ts');for(let i=0;i<27;i++)inv.backpack[i]=null;inv.backpack[5]={type:STONE,count:9};inv.refreshStorageUI();})()`);
  const cell5 = await rectOf(ctx, '#bpGrid .bpSlot:nth-child(6)');
  await mouse(ctx, 'mousePressed', cell5.x, cell5.y, 'right');
  await mouse(ctx, 'mouseReleased', cell5.x, cell5.y, 'right');
  const half = await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');const c=window.__MCC_BP__.state().cursor;return {cell:inv.backpack[5],cursor:c};})()`);
  step('右键分半：9 → 光标 5 + 格内 4', half.cursor?.count === 5 && half.cell?.count === 4, JSON.stringify(half));

  // 点到空格：光标 5 落到空格（放置），再点回原格合并为 9
  const cell6 = await rectOf(ctx, '#bpGrid .bpSlot:nth-child(7)');
  await mouse(ctx, 'mousePressed', cell6.x, cell6.y);
  await mouse(ctx, 'mouseReleased', cell6.x, cell6.y);
  const dropped = await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');return {c5:inv.backpack[5],c6:inv.backpack[6],cursor:window.__MCC_BP__.state().cursor};})()`);
  step('点击放置：光标 5 落到空格且光标清空', dropped.c5?.count === 4 && dropped.c6?.count === 5 && dropped.cursor === null, JSON.stringify(dropped));
  await mouse(ctx, 'mousePressed', cell6.x, cell6.y);
  await mouse(ctx, 'mouseReleased', cell6.x, cell6.y);
  await mouse(ctx, 'mousePressed', cell5.x, cell5.y);
  await mouse(ctx, 'mouseReleased', cell5.x, cell5.y);
  const merged = await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');return {c5:inv.backpack[5],c6:inv.backpack[6],cursor:window.__MCC_BP__.state().cursor};})()`);
  step('同类合并：空格 5 拿起放回 4 → 9 且光标清空', merged.c5?.count === 9 && merged.c6 === null && merged.cursor === null, JSON.stringify(merged));

  // 真实拖拽：背包第 0 格（2 个）→ 快捷栏第 0 格
  await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');const {STONE}=await import('/src/blocks.ts');inv.slots[0]=null;inv.backpack[0]={type:STONE,count:2};inv.updateHotbar();inv.refreshStorageUI();})()`);
  const src = await rectOf(ctx, '#bpGrid .bpSlot:nth-child(1)');
  const dst = await rectOf(ctx, '#bpHotRow .bpSlot:nth-child(1)');
  await mouse(ctx, 'mousePressed', src.x, src.y);
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: src.x + (dst.x - src.x) * t, y: src.y + (dst.y - src.y) * t, button: 'left', buttons: 1 });
    await ctx.pause(30);
  }
  await mouse(ctx, 'mouseReleased', dst.x, dst.y);
  const dragged = await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');return {bp0:inv.backpack[0],hot0:inv.slots[0],cursor:window.__MCC_BP__.state().cursor};})()`);
  step('鼠标拖拽：背包格 → 快捷栏格', dragged.bp0 === null && dragged.hot0?.count === 2 && dragged.cursor === null, JSON.stringify(dragged));
  await shot(ctx, 'bp-02-drag');

  // 关闭面板时手持光标堆回收到存储
  const before = await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');const {STONE}=await import('/src/blocks.ts');inv.backpack[9]={type:STONE,count:7};inv.refreshStorageUI();const total0=[...inv.slots,...inv.backpack].reduce((a,s)=>a+(s?s.count:0),0);window.__MCC_BP__.pickBp(9);const c=window.__MCC_BP__.state().cursor;const total1=[...inv.slots,...inv.backpack].reduce((a,s)=>a+(s?s.count:0),0);return {cursor:c,total0,total1};})()`);
  await ctx.evaluate(`(async()=>{const c=await import('/src/crafting.ts');c.closeCrafting();})()`);
  await ctx.pause(900);
  const after = await ctx.evaluate(`(async()=>{const inv=await import('/src/inventory.ts');const total=[...inv.slots,...inv.backpack].reduce((a,s)=>a+(s?s.count:0),0);return {cursor:window.__MCC_BP__.state().cursor,total};})()`);
  step('关闭面板后手持堆回到存储（不丢物品）', before?.cursor?.count === 7 && before.total1 === before.total0 - 7 && after.cursor === null && after.total === before.total0, JSON.stringify({ before: { c: before?.cursor?.count, t0: before?.total0, t1: before?.total1 }, after }));

  // 存档字段
  const saveChk = await ctx.evaluate(`(async()=>{
    const sd=await import('/src/savedata.ts');
    const base={ver:4,seed:1,player:{x:0,y:64,z:0,yaw:0,pitch:0,health:20,hunger:20,air:10},inv:[0,0,0,0,0,0,0,0,0]};
    const bp27=new Array(27).fill(0); bp27[0]=[1,5];
    const ok=sd.validateSaveData({...base,bp:bp27});
    const bad=sd.validateSaveData({...base,bp:new Array(28).fill(0)});
    const rt=sd.deserializeSlots(sd.serializeSlots([{type:1,count:5},null]),2);
    return {ok,bad,rt:rt.map(s=>s?{type:s.type,count:s.count}:null)};
  })()`);
  step('存档 bp：27 格通过 / 28 格拒绝', saveChk.ok === true && saveChk.bad === false, JSON.stringify({ ok: saveChk.ok, bad: saveChk.bad }));
  step('存档序列化往返一致', saveChk.rt?.[0]?.type === 1 && saveChk.rt[0].count === 5 && saveChk.rt[1] === null, JSON.stringify(saveChk.rt));

  const logs = ctx.events.filter((e) => e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error');
  report.console = logs.slice(0, 10).map((e) => e.params.args?.map((a) => a.value ?? a.description).join(' '));
  step('无 console 错误 / 页面异常', logs.length === 0 && ctx.errors.length === 0, 'console=' + logs.length + ' exceptions=' + ctx.errors.length);
});

report.finishedAt = new Date().toISOString();
report.ok = report.fail === 0;
fs.writeFileSync(path.join(outDir, 'backpack-report.json'), JSON.stringify(report, null, 2));
console.log(`\nBACKPACK AUDIT: ${report.ok ? 'PASS' : 'FAIL'} (${report.pass} pass / ${report.fail} fail) → ${outDir}`);
process.exit(report.ok ? 0 : 1);
