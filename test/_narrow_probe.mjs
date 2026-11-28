import path from 'node:path';
import { withBrowser } from './_browser_harness.mjs';
const root = path.resolve('.');
const at = (mod, call) => `(async()=>{const p=window.GAME.player.pos;` +
  `const x=Math.floor(p.x),y=Math.floor(p.y),z=Math.floor(p.z);` +
  `const m=await import('${mod}');${call};})()`;
await withBrowser({
  root, port: 8781, debug: 9461,
  profile: path.join(root, 'node_modules/.tmp', 'probe4-' + Date.now()),
  untilTimeout: 90000, untilInterval: 250,
}, async (ctx) => {
  const { send, evaluate, pause } = ctx;
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: ctx.base + '/?fresh=1' });
  await ctx.until(async () => await evaluate("typeof window.GAME === 'object'"), 90000);
  await pause(500);
  await evaluate("document.getElementById('btnSettings').click()");
  await pause(300);
  await evaluate("document.getElementById('btnSetBack').click()");
  await evaluate("document.getElementById('btnHelp').click()");
  await pause(300);
  await evaluate("document.getElementById('btnHelpBack').click()");
  await pause(200);
  await evaluate("document.getElementById('btnPlay').click()");
  await pause(900);
  console.log('GAME', JSON.stringify(await evaluate("({x:window.GAME.player.pos.x,y:window.GAME.player.pos.y,z:window.GAME.player.pos.z})")));

  const steps = [
    ['invPanel', "(async()=>{const m=await import('/src/creative.ts');m.openInventory();})()"],
    ['craftPanel', "(async()=>{const m=await import('/src/crafting.ts');m.openCrafting();})()"],
    ['craftPanel', at('/src/crafting.ts', 'm.openCraftTable(x,y,z)')],
    ['chestPanel', at('/src/chest.ts', "m.openChest(x,y,z,undefined,undefined,'测试箱')")],
    ['tradePanel', "(async()=>{const m=await import('/src/trading.ts');m.openTrading(12345);})()"],
    ['smithingPanel', "(async()=>{const m=await import('/src/smithing.ts');m.openSmithing();})()"],
    ['enchantPanel', at('/src/enchanting.ts', 'm.openEnchanting(x,y,z)')],
    ['anvilPanel', at('/src/anvil.ts', 'm.openAnvil(x,y,z)')],
    ['grindstonePanel', at('/src/grindstone.ts', 'm.openGrindstone(x,y,z)')],
    ['furnacePanel', at('/src/furnace.ts', 'm.openFurnace(x,y,z)')],
    ['brewPanel', at('/src/brew.ts', 'm.openBrewing(x,y,z)')],
    ['stonecutterPanel', at('/src/stonecutter.ts', 'm.openStonecutter(x,y,z)')],
    ['crafterPanel', at('/src/crafter_ui.ts', 'm.openCrafter(x,y,z,0)')],
    ['mapOverlay', "(async()=>{const m=await import('/src/map.ts');m.toggleMap();})()"],
    ['achvPanel', "(async()=>{const m=await import('/src/menus.ts');m.openAchvPanel();})()"],
  ];
  for (const [id, expr] of steps) {
    const n0 = ctx.errors.length;
    let err = null;
    try { await evaluate(expr); } catch (e) { err = String(e.message).slice(0, 300); }
    await pause(450);
    const st = await evaluate("(()=>{const e=document.getElementById(" + JSON.stringify(id) + ");return e?{cls:e.className,vis:getComputedStyle(e).visibility,disp:getComputedStyle(e).display}:null;})()");
    console.log(id, 'err=', err, 'exc=', ctx.errors.length - n0, JSON.stringify(st));
    if (ctx.errors.length > n0) console.log('   EXC:', JSON.stringify(ctx.errors.slice(n0).map(e => (e.exception && e.exception.description) || e.text).map(s=>String(s).slice(0,500))));
    await evaluate("(async()=>{const m=await import('/src/ui/panels.ts');return m.closeTopPanel();})()");
    await pause(200);
  }
});
