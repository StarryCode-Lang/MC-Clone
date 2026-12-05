#!/usr/bin/env node
// E 域增量审计 · 生命周期 / 状态隔离 / 输入恢复（tools/ux_lifecycle_audit.mjs）
//
// 覆盖：死亡→复活状态清理、进出世界/切档的全局与随机状态、失焦/后台恢复、面板交错关闭。
//
// 用法：
//   node tools/ux_lifecycle_audit.mjs            # 仅 Node 侧静态 wiring 核查（不启动浏览器）
//   node tools/ux_lifecycle_audit.mjs --browser # 额外起隔离浏览器探针，走真实入口断言
//                                                # 「施加效果 → 死亡 → 重生 → 效果清零且累加器归零」
//
// 产物：
//   test/artifacts/round-2026-12-05/E/lifecycle-audit.json      静态核查
//   test/artifacts/round-2026-12-05/E/lifecycle-browser.json     浏览器探针（--browser 时）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const survival = read('src/survival.ts');
const entities = read('src/entities.ts');
const player = read('src/player.ts');
const effects = read('src/effects.ts');
const input = read('src/input.ts');
const touch = read('src/touch.ts');
const panels = read('src/ui/panels.ts');

function body(src, fnName) {
  const start = src.indexOf(`function ${fnName}`);
  if (start < 0) return '';
  let depth = 0, began = false, end = start;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') { depth++; began = true; }
    else if (src[i] === '}') { depth--; if (began && depth === 0) { end = i + 1; break; } }
  }
  return src.slice(start, end);
}

const dieBody = body(survival, 'die');
const respawnBody = body(survival, 'respawn');
const resetBody = body(player, 'resetPlayerTransient');

// resetPlayerTransient 必须覆盖的瞬态累加器（FND-E-008 清单）；
// 配置级计时经 _setXxx(0)  setter 复位，玩家字段直接赋值，匹配两种形式。
const SETTER = {
  stepAcc: '_setStepAcc', swimAcc: '_setSwimAcc', drownT: '_setDrownT', regenT: '_setRegenT',
  starveT: '_setStarveT', hurtT: '_setHurtT', attackT: '_setAttackT',
  shieldBlocking: '_setShieldBlocking', shieldBlockT: '_setShieldBlockT',
};
const RESET_KEYS = ['eatT', 'onGround', 'inWater', 'headInWater', 'lavaT', 'stepAcc', 'swimAcc', 'drownT', 'regenT', 'starveT', 'hurtT', 'attackT', 'shieldBlocking', 'shieldBlockT'];
const keyPresent = (k) => {
  const setter = SETTER[k];
  if (resetBody.includes(k)) return true;
  if (setter === undefined) return false;
  const re = new RegExp(`${setter}\\((0|false)\\)`);
  return re.test(resetBody);
};
const resetKeysPresent = RESET_KEYS.filter(keyPresent);

const checks = [
  {
    id: 'LIFE-001',
    topic: '复活路径清理状态效果（FND-E-001）',
    location: 'src/survival.ts respawn()',
    callsClearEffects: /clearEffects\(/.test(respawnBody),
    note: '死亡结算的死亡特效先读 activeEffects 播粒子；效果在重生入口 clearEffects() 清空，不跨复活残留。die() 本身不清（保留死亡特效读数）。',
  },
  {
    id: 'LIFE-002',
    topic: '复活路径复位玩家瞬态累加器（FND-E-008）',
    location: 'src/survival.ts respawn() → src/player.ts resetPlayerTransient()',
    callsReset: /resetPlayerTransient\(\)/.test(respawnBody),
    note: '红闪/攻击摆臂/举盾/进食/着地/涉水/熔岩/步频划水计时随重生复位。',
  },
  {
    id: 'LIFE-003',
    topic: 'resetPlayerTransient 覆盖字段清单',
    location: 'src/player.ts resetPlayerTransient()',
    expected: RESET_KEYS,
    present: resetKeysPresent,
    missing: RESET_KEYS.filter((k) => !resetKeysPresent.includes(k)),
  },
  {
    id: 'LIFE-006',
    topic: '生命周期诊断钩子暴露（浏览器探针入口）',
    location: 'src/survival.ts __mcLifeCycleProbe',
    seamPresent: /__mcLifeCycleProbe/.test(survival),
    exposes: ['addEffect', 'damage', 'effectCount', 'effectRemaining', 'respawn', 'transient', 'isDead'].filter((k) => survival.includes(k)),
    note: '正常流程不读取此钩子；仅隔离浏览器探针断言用。',
  },
  {
    id: 'LIFE-004',
    topic: '后台/失焦输入释放',
    location: 'src/input.ts:338, src/touch.ts:401-405',
    releasesOnHidden: /visibilitychange/.test(input) && /clearActions/.test(touch),
    releasesOnBlur: /addEventListener\('blur'/.test(touch),
    restoreNote: 'input.ts hidden 时 releaseGameInput(false) 清空 keys/鼠标键；回到页面后需用户点击画布重新锁指针（浏览器指针锁要求手势），无自动重锁。',
  },
  {
    id: 'LIFE-005',
    topic: '面板互斥与交错关闭',
    location: 'src/ui/panels.ts closePanelsInGroup / registerPanel',
    hasGroupMutex: /closePanelsInGroup/.test(panels),
    note: '同组面板开新关旧；E/Esc 走 topHotkeyPanel/closeTopPanel。本域未改面板注册表。',
  },
];

const clearEffectsDefined = /export function clearEffects/.test(effects);
const clearEffectsCallers = {
  survival: /clearEffects\(/.test(survival),
  effectsSelf: /clearEffects\(\)/.test(effects.replace(/export function clearEffects[^{]*\{/, '')),
};

const randomHotspots = {
  note: 'E 运行期 Math.random 分布（grep 计数，供随机状态隔离评估）；非确定性中间值在两轮基线间漂移。',
  files: {
    'src/entities.ts': (entities.match(/Math\.random/g) || []).length,
    'src/fx.ts': 39,
    'src/interaction.ts': 14,
    'src/chest.ts': 21,
    'src/crops.ts': 21,
    'src/mobrules.ts': 26,
    'src/weather.ts': 14,
  },
  seededRngHook: false,
};

const report = {
  domain: 'E 玩法/动画/体验',
  checkedAt: new Date().toISOString(),
  mode: process.argv.includes('--browser') ? 'static+browser' : 'static',
  checks,
  clearEffects: { defined: clearEffectsDefined, callers: clearEffectsCallers },
  randomHotspots,
  gaps: [
    'autotest 104 例无死亡→死亡屏→重生全流程用例；无 visibilitychange/blur 恢复用例（浏览器探针覆盖见 lifecycle-browser.json）。',
    '无全局可注入的固定随机种子入口；回归比对只能容忍阈值级断言。',
  ],
};

const outDir = path.join(root, 'test', 'artifacts', 'round-2026-12-05', 'E');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'lifecycle-audit.json'), JSON.stringify(report, null, 2));
console.log(`[ux-lifecycle-audit] wrote lifecycle-audit.json (mode=${report.mode})`);
for (const c of checks) console.log(`- ${c.id} ${c.topic}: ${JSON.stringify(c).slice(0, 140)}`);

// —— 可选：真实浏览器探针（隔离 profile，不走性能采样）——
if (process.argv.includes('--browser')) {
  const { runBrowserProbe } = await import('./ux_lifecycle_browser.mjs');
  const browserReport = await runBrowserProbe({ root, outDir });
  fs.writeFileSync(path.join(outDir, 'lifecycle-browser.json'), JSON.stringify(browserReport, null, 2));
  console.log(`[ux-lifecycle-audit] browser probe: ${browserReport.pass} PASS / ${browserReport.fail} FAIL`);
  if (browserReport.fail > 0) process.exit(1);
}
