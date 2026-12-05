#!/usr/bin/env node
// E 域增量审计 · 生命周期 / 状态隔离 / 输入恢复静态核查（tools/ux_lifecycle_audit.mjs）
//
// 覆盖：死亡→复活状态清理、进出世界/切档的全局与随机状态、失焦/后台恢复、
// 面板交错关闭。本脚本只读源码做 wiring 核查，不启动浏览器、不跑性能测量。
//
// 用法：node tools/ux_lifecycle_audit.mjs
// 产物：test/artifacts/round-2026-12-05/E/lifecycle-audit.json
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

const checks = [
  {
    id: 'LIFE-001',
    topic: '死亡路径是否清理状态效果',
    location: 'src/survival.ts die()',
    callsClearEffects: /clearEffects\(/.test(dieBody),
    note: '官方口径死亡清除持续效果（特定增益除外）；die() 内未调用 clearEffects()。',
  },
  {
    id: 'LIFE-002',
    topic: '复活路径是否清理状态效果',
    location: 'src/survival.ts respawn()',
    callsClearEffects: /clearEffects\(/.test(respawnBody),
    note: 'respawn() 重置生命/饥饿/饱和/疲劳/空气/速度/跌落距离，但未清 activeEffects。',
  },
  {
    id: 'LIFE-003',
    topic: '复活复位的玩家字段',
    location: 'src/survival.ts respawn() + src/player.ts:36',
    resets: ['health', 'hunger', 'saturation', 'exhaustion', 'air', 'vel', 'fallDist'],
    notResetInRespawn: ['eatT', 'onGround', 'inWater', 'headInWater', 'lavaT', 'stepAcc', 'swimAcc'],
    note: '瞬时移动/环境累加器在复活后未显式复位；需运行时确认是否残留红闪/划水态。',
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

// clearEffects 调用方统计（排除定义行与 autotest）
const allSrc = [survival, effects, input, touch, panels].join('\n');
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
  checks,
  clearEffects: { defined: clearEffectsDefined, callers: clearEffectsCallers },
  randomHotspots,
  gaps: [
    'autotest 104 例无死亡→死亡屏→重生全流程用例；无 visibilitychange/blur 恢复用例。',
    '无全局可注入的固定随机种子入口；回归比对只能容忍阈值级断言。',
  ],
};

const outDir = path.join(root, 'test', 'artifacts', 'round-2026-12-05', 'E');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'lifecycle-audit.json');
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(`[ux-lifecycle-audit] wrote ${path.relative(root, outFile)}`);
for (const c of checks) console.log(`- ${c.id} ${c.topic}: ${JSON.stringify(c).slice(0, 120)}`);
