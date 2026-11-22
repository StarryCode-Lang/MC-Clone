/* 契约：R92 试炼密室（波次 / 宝库 / 第 7 型刷怪笼）—— node test/contracts/wave19_trial.ts
 * 一个自打包 bundle：真实 blocks/noise/spawner_registry/trial_chamber/trial_site + config/world/player/entities/worldgen 桩。 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;
const CONFIG_STUB = `
export const SEED = 1337, H = 512, lang = 'zh', NETHER_WORLD = false, END_WORLD = false;
export let dead = false;
export const gameRules = { doMobSpawning: true };
export function setDead(v) { dead = v; }
`;
const WORLD_STUB = `
const store = new Map();
for (let x = -20; x <= 60; x++) for (let z = -20; z <= 60; z++) store.set(x + ',' + 63 + ',' + z, 3); // 试炼密室地面
const k = (x, y, z) => x + ',' + y + ',' + z;
export function getBlock(x, y, z) { return store.get(k(x, y, z)) ?? 0; }
export function setBlock(x, y, z, t) { store.set(k(x, y, z), t); }
export function worldReset() { store.clear(); for (let x = -20; x <= 60; x++) for (let z = -20; z <= 60; z++) store.set(x + ',' + 63 + ',' + z, 3); }
export function allBlocks() { return [...store.entries()]; }
`;
const PLAYER_STUB = `
export const player = { pos: { x: 10.5, y: 64, z: 10.5 } };
export function isSolid(t) { return t !== 0 && t !== 6; }
`;
const ENTITIES_STUB = `
export const mobs = [];
export function spawnMobAt(x, z, type) {
  const m = { type, pos: { x: x + 0.5, y: 64, z: z + 0.5, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
    group: { position: { copy() {} } }, dying: undefined };
  mobs.push(m); return m;
}
export function clearMobs() { mobs.length = 0; }
`;
const REGISTRY_STUB = `
let sites = [];
export function setSites(arr) { sites = arr; }
export function registerTrialSpawner(x, y, z) {
  if (!sites.some(s => s.x === x && s.y === y && s.z === z)) sites.push({ x, y, z });
}
export function unregisterTrialSpawner(x, y, z) { sites = sites.filter(s => !(s.x === x && s.y === y && s.z === z)); }
export function trialSpawnerArray() { return sites; }
export function registerSpawner() {}
`;
const WORLDGEN_STUB = `
export function heightAt() { return 64; }
export function trialChamberCenter(rx, rz) { return (rx === 0 && rz === 0) ? { x: 8, y: 40, z: 8 } : null; }
export function trialChamberVaultAt(x, z) { return x === 20 && z === 9; }
`;

const entryPath = path.join(tmpDir, 'wave19_trial_entry.ts');
writeFileSync(entryPath, `
import {
  updateTrialSpawners, tryOpenVault, trialSpawnerState, resetTrialChamberRuntime,
  registerTrialDropSink, trialStats, TRIAL_WAVES, TRIAL_WAVE_MOBS, TRIAL_COOLDOWN, TRIAL_RANGE,
  stampTrialSite,
} from '../../src/trial_chamber';
import { SPAWNER_IDS, SPAWNER_WITHER, spawnerMobOf, spawnerIdOfMob } from '../../src/blocktables';
import { TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT, VAULT_OPEN, IT_TRIAL_KEY, IT_EMERALD, AIR } from '../../src/blocks';
import { getBlock, setBlock, worldReset, allBlocks } from './world';
import { player } from './player';
import { mobs, clearMobs } from './entities';
import { setSites, trialSpawnerArray } from './spawner_registry';
export const T = { updateTrialSpawners, tryOpenVault, trialSpawnerState, resetTrialChamberRuntime,
  registerTrialDropSink, trialStats, TRIAL_WAVES, TRIAL_WAVE_MOBS, TRIAL_COOLDOWN, TRIAL_RANGE, stampTrialSite };
export const B = { SPAWNER_IDS, SPAWNER_WITHER, spawnerMobOf, spawnerIdOfMob,
  TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT, VAULT_OPEN, IT_TRIAL_KEY, IT_EMERALD, AIR };
export { getBlock, setBlock, worldReset, allBlocks, player, mobs, clearMobs, setSites, trialSpawnerArray };
`);
const { rolldown } = await import('rolldown');
const stubs: Record<string, string> = { config: CONFIG_STUB, world: WORLD_STUB, player: PLAYER_STUB, entities: ENTITIES_STUB, 'spawner_registry': REGISTRY_STUB, worldgen: WORLDGEN_STUB };
const built = await rolldown({
  input: { wave19_trial: entryPath }, platform: 'node',
  plugins: [{
    name: 'trial-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes('wave19_trial_entry')) return null;
      const m = /^(?:\.\.\/\.\.\/)?\.?\/?(config|world|player|entities|spawner_registry|worldgen)$/.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[1] : null;
    },
    load(id: string) { return id.startsWith('stub:') ? stubs[id.slice(5)] : null; },
  } as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const file = path.join(tmpDir, 'wave19_trial.mjs');
writeFileSync(file, gen.output[0].code);
const M = await import(pathToFileURL(file).href) as Record<string, any>;
try { rmSync(file, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const T = M.T, B = M.B, W = M;

/* ===== 1. 第 7 型刷怪笼 ===== */
check(B.SPAWNER_IDS.includes(B.SPAWNER_WITHER) && B.SPAWNER_IDS.length === 7, 'SPAWNER_IDS 共 7 型且含第 7 型');
check(B.spawnerMobOf(B.SPAWNER_WITHER) === 'wither_skeleton', '第 7 型 → wither_skeleton');
check(B.spawnerIdOfMob('wither_skeleton') === B.SPAWNER_WITHER, 'wither_skeleton → 第 7 型 ID（往返）');
check(B.spawnerIdOfMob('creeper') === 0, '未注册生物拒绝配置');

/* ===== 2. 试炼刷怪笼波次 ===== */
W.worldReset(); W.clearMobs(); T.resetTrialChamberRuntime();
W.setSites([{ x: 10, y: 64, z: 10 }]);
W.setBlock(10, 64, 10, B.TRIAL_SPAWNER);
const drops: any[] = [];
T.registerTrialDropSink((x: number, y: number, z: number, type: number, count: number) => drops.push({ x, y, z, type, count }));
T.updateTrialSpawners(0.5);
check(W.getBlock(10, 64, 10) === B.TRIAL_SPAWNER_ACTIVE, '玩家 16 格内 → 方块切激活态');
let st = T.trialSpawnerState(10, 64, 10);
check(st && st.wave === 1 && st.active && st.alive === T.TRIAL_WAVE_MOBS, `第 1 波生成 ${T.TRIAL_WAVE_MOBS} 只（got ${JSON.stringify(st)}）`);
check(T.trialStats.waves === 1, '波次诊断计数 1');
for (let wave = 1; wave <= T.TRIAL_WAVES; wave++) {
  W.clearMobs(); // 模拟本波全灭
  T.updateTrialSpawners(0.5); T.updateTrialSpawners(0.5); // 累计 1s 落地缓冲
  const s = T.trialSpawnerState(10, 64, 10);
  if (wave < T.TRIAL_WAVES) check(s && s.wave === wave + 1, `第 ${wave} 波全灭 → 第 ${wave + 1} 波（got ${JSON.stringify(s)}）`);
  else check(!s?.active && W.getBlock(10, 64, 10) === B.TRIAL_SPAWNER, '3 波结束 → 回关态');
}
check(drops.some(d => d.type === B.IT_TRIAL_KEY && d.count === 1), '通关必掉试炼钥匙 ×1');
check(drops.some(d => d.type === B.IT_EMERALD && d.count >= 1 && d.count <= 3), '通关掉绿宝石 1-3');
check((T.trialSpawnerState(10, 64, 10)?.cd ?? 0) > 0, '通关进入冷却');
T.updateTrialSpawners(0.5);
check(W.getBlock(10, 64, 10) === B.TRIAL_SPAWNER, '冷却期内不再激活');
check(W.allBlocks().filter(([k]: [string]) => k === '10,64,10').length === 1, '方块状态幂等（无重复写）');

/* ===== 3. 距离门控 + 激活范围常量 ===== */
{
  W.worldReset(); W.clearMobs(); T.resetTrialChamberRuntime();
  W.setSites([{ x: 200, y: 64, z: 200 }]);
  W.setBlock(200, 64, 200, B.TRIAL_SPAWNER);
  T.updateTrialSpawners(0.5);
  check(W.getBlock(200, 64, 200) === B.TRIAL_SPAWNER && !T.trialSpawnerState(200, 64, 200)?.active,
    '远处试炼笼不激活（16 格门控，惰性状态 active=false）');
  check(T.TRIAL_RANGE === 16 && T.TRIAL_WAVES === 3 && T.TRIAL_COOLDOWN === 60, '官方口径常量：16 格 / 3 波 / 60s 冷却');
}

/* ===== 4. 宝库开锁 ===== */
{
  W.worldReset(); T.resetTrialChamberRuntime();
  W.setSites([]);
  W.setBlock(30, 64, 30, B.VAULT);
  check(T.tryOpenVault(30, 64, 30, 0) === false, '空手/非钥匙拒绝');
  check(T.tryOpenVault(30, 64, 30, B.IT_TRIAL_KEY) === true, '试炼钥匙开锁成功');
  check(W.getBlock(30, 64, 30) === B.VAULT_OPEN, '方块切 VAULT_OPEN');
  check(T.tryOpenVault(30, 64, 30, B.IT_TRIAL_KEY) === false, '重复开锁拒绝（一次性）');
  check(T.trialStats.opened === 1, '宝库开锁诊断计数 1');
  check(drops.filter(d => d.type === B.IT_EMERALD || d.type === 1).length >= 1, '喷出战利品（掉落钩子被调用）');
}

/* ===== 5. 世界生成盖章幂等 ===== */
{
  const data = new Uint16Array(256 * 512);
  data.fill(B.AIR);
  const c: any = { cx: 0, cz: 0, data, ext: null, maxY: 40 };
  T.stampTrialSite(c);
  const first = [...data];
  T.stampTrialSite(c);
  check(first.every((v, i) => v === data[i]), '同一区块两次盖章完全一致（幂等）');
  const placed = [...data].filter(v => v === B.TRIAL_SPAWNER || v === B.VAULT).length;
  check(placed >= 1, `试炼刷怪笼/宝库至少落 1 块（got ${placed}）`);
  check(W.trialSpawnerArray().some((s: any) => s.x === 8 && s.z === 8), '盖章补登记试炼笼坐标表');
}

/* ===== 6. 接线与源码守卫 ===== */
{
  const main = readFileSync(path.join(root, 'src', 'main.ts'), 'utf8');
  const inter = readFileSync(path.join(root, 'src', 'interaction.ts'), 'utf8');
  const ext = readFileSync(path.join(root, 'src', 'extworldgen.ts'), 'utf8');
  check(main.includes('updateTrialSpawners(dt)') && main.includes('registerTrialDropSink'), 'main 接线试炼节拍与掉落出口');
  check(inter.includes('tryOpenVault') && inter.includes('IT_TRIAL_KEY'), 'interaction 接线宝库钥匙');
  check(ext.includes('stampTrialSite(c)'), 'extworldgen 接线试炼密室盖章');
  check(!/Math\.random\s*\(/.test(readFileSync(path.join(root, 'src', 'trial_chamber.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')), '波次生物类型确定性哈希（禁 Math.random）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
