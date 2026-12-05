// 生命周期修复的隔离浏览器探针（被 ux_lifecycle_audit.mjs --browser 调用）。
// 走真实入口：开始游戏 → 施加效果/弄脏累加器 → 致命伤害进死亡屏 → 重生 → 断言效果清零、累加器归零。
// 不做帧率/性能采样；独立临时 profile，不触碰 test/ 共享脚本。
import path from 'node:path';
import { withBrowser, claimPort, releasePort } from '../test/_browser_harness.mjs';

export async function runBrowserProbe({ root, outDir }) {
  const results = [];
  const step = (name, ok, note = '') => { results.push({ name, ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${note}`); };

  const portClaim = await claimPort(8797, root);
  let debugClaim;
  try {
    debugClaim = await claimPort(9237, root);
    const browser = await withBrowser({
      root,
      port: portClaim.port,
      debug: debugClaim.port,
      profilePrefix: 'ux-lifecycle-',
      pageUrl: `http://localhost:${portClaim.port}/?fresh=1`,
    }, async (ctx) => {
        const { evaluate, until, pause } = ctx;
        // harness page 模式不会自动导航到目标 URL，需显式 Page.navigate
        await ctx.send('Page.enable');
        await ctx.send('Page.navigate', { url: `http://localhost:${ctx.port}/?fresh=1` });
        // 等待主菜单就绪
        await until(async () => evaluate(`!!(window.__mcUiReady === true && document.getElementById('btnPlay') && document.getElementById('menuMain')?.style.display !== 'none')`), 30000, 150);
        // 真实点击「开始游戏」进入锁定态
        const rect = await evaluate(`(()=>{const r=document.getElementById('btnPlay').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
        await ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
        await ctx.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
        await pause(1500);

        const probeReady = await evaluate(`!!globalThis.__mcLifeCycleProbe`);
        step('生命周期诊断钩子已挂载', probeReady, probeReady ? '__mcLifeCycleProbe' : 'missing');

        // A1：施加两个持续效果，计数应为 2
        const afterAdd = await evaluate(`(async()=>{
          const p = globalThis.__mcLifeCycleProbe;
          p.addEffect('poison', 30, 0);
          p.addEffect('regeneration', 10, 0);
          return { count: p.effectCount(), poison: p.effectRemaining('poison') };
        })()`);
        step('施加效果后计数=2', afterAdd?.count === 2 && afterAdd.poison > 0, JSON.stringify(afterAdd));

        // A2：弄脏玩家侧瞬态累加器（重生前应为非零）
        const dirty = await evaluate(`(async()=>{
          const p = globalThis.__mcLifeCycleProbe;
          const c = await import('/src/config.ts');
          const pl = await import('/src/player.ts');
          c._setHurtT(0.4); c._setAttackT(0.3); c._setStepAcc(2); c._setSwimAcc(1.5);
          c._setDrownT(2); c._setRegenT(1); c._setStarveT(1);
          c._setShieldBlocking(true); c._setShieldBlockT(0.3);
          pl.player.eatT = 0.5; pl.player.inWater = true; pl.player.onGround = true;
          return p.transient();
        })()`);
        const dirtyNonZero = dirty && (dirty.hurtT > 0 || dirty.stepAcc > 0 || dirty.shieldBlocking === true || dirty.eatT > 0);
        step('重生前累加器可被弄脏', !!dirtyNonZero, JSON.stringify(dirty));

        // A3：致命伤害进入死亡态
        const died = await evaluate(`(async()=>{
          const p = globalThis.__mcLifeCycleProbe;
          p.damage(999, 'causeMagic');
          return { dead: p.isDead(), count: p.effectCount() };
        })()`);
        step('致命伤害进入死亡屏', died?.dead === true, JSON.stringify(died));

        // A4：走真实重生入口 → 效果清零 + 累加器归零 + 复活
        const after = await evaluate(`(async()=>{
          const p = globalThis.__mcLifeCycleProbe;
          p.respawn();
          return { dead: p.isDead(), count: p.effectCount(), transient: p.transient() };
        })()`);
        const t = after?.transient ?? {};
        const accZero = ['eatT', 'onGround', 'inWater', 'headInWater', 'lavaT', 'stepAcc', 'swimAcc', 'drownT', 'regenT', 'starveT', 'hurtT', 'attackT', 'shieldBlockT']
          .every((k) => (t[k] === 0 || t[k] === false));
        step('重生后效果计数=0', after?.count === 0, `count=${after?.count}`);
        step('重生后累加器归零/举盾态清除', accZero && t.shieldBlocking === false, JSON.stringify(t));
        step('重生后脱离死亡态', after?.dead === false, `dead=${after?.dead}`);
    });

    const pass = results.filter((r) => r.ok).length;
    const fail = results.length - pass;
    return { pass, fail, results, checkedAt: new Date().toISOString() };
  } finally {
    releasePort(portClaim);
    if (debugClaim) releasePort(debugClaim);
  }
}
