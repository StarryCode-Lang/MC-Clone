/* 契约测试：成就扩展 II + 音符盒红石触发（D46-47）—— node 直跑：node test/contracts/batchi.ts
 * 覆盖：5 项新成就注册 + 触发函数存在 + 音符盒音高映射（Y 位置 → 档位）。
 */
import { bundleContract, makeChecker, BANNER_RAF_CTX_BODY_DOC_2 } from '../contracts_harness.ts';

const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0 } };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndClick() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}',
};
const leafStubs = {
  name: 'batchi-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('batchi_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null; },
};

const M = await bundleContract('batchi', {
  entrySource: `
import { ACHIEVEMENTS, achvTnt, achvDrinkPotion, achvRide, achvIronDoor, unlocked, resetAchievements } from '../../src/achievements';
import { stepFromHit, notePitch } from '../../src/notes';
export const achv = { ACHIEVEMENTS, achvTnt, achvDrinkPotion, achvRide, achvIronDoor, unlocked, resetAchievements };
export const notes = { stepFromHit, notePitch };
`,
  banner: BANNER_RAF_CTX_BODY_DOC_2,
  transform: { typescript: { onlyRemoveTypeImports: true } },
  plugins: [leafStubs as never],
});

const { check, checks } = makeChecker();
check(M.achv.ACHIEVEMENTS.length === 76, '76 achievements (R9-H … R39 追加后口径)');
const ids = M.achv.ACHIEVEMENTS.map((a: { id: string }) => a.id);
for (const id of ['tntIgnited', 'potionDrinker', 'pigRider', 'boatRider', 'ironDoorOpened']) check(ids.includes(id), `registry has ${id}`);
M.achv.resetAchievements();
M.achv.achvTnt(); M.achv.achvDrinkPotion(); M.achv.achvRide('pig'); M.achv.achvRide('boat'); M.achv.achvIronDoor();
check(M.achv.unlocked.size === 5, 'all five unlock via their trigger functions');
check(M.notes.stepFromHit(0.5) === 12 && Math.abs(M.notes.notePitch(12) - 1) < 1e-9, 'note block pitch mapping intact for redstone trigger');
console.log(JSON.stringify({ checks, status: 'PASS' }));
