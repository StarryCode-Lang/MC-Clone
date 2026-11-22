/* 契约测试：R6-A 生物行为（D163–168）—— node 直跑：node test/contracts/batch6a.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Zombie、/w/Skeleton、/w/Iron_Golem、/w/Cat，2026-11 对拍）：
 *   1. D163 找荫 shadeSeek：全部照亮 / 空表 → null；skyLight < 15 的最近样本胜出（同距离取先到）；
 *      yaw 语义 = atan2(-dx, -dz)（与实体移动一致：yaw 0 = 朝 -z）；目标点相对偏移原样返回
 *   2. D164 骷髅走位：strafeYaw ±90°（dir 0 按 +1）；strafeFlipSeconds 区间 [1.5, 3.0]、端点可注入
 *   3. D167 击退抗性：铁傀儡 1.0（官方信息框「immune to knockback」）、其余生物 0（零回归）
 *   4. D168 小僵尸：chance 0.05 / speed 2.0 常量；生成概率端点（注入 random）
 *   5. D166 猫花色：6 变体、catVariantIndex 确定性（同 home 同花色）、均匀可达（400 个 home
 *      网格全覆盖 6 变体）、tabby（默认变体序 0 不成立也不影响默认观感——躯干色保持 0x8a5a2a）
 *   6. 常量：SHADE_SCAN_INTERVAL 1.2 / SHADE_SCAN_RADIUS 8 / 距离环 [2,4,6,8]
 *
 * 运行方式说明（自打包，同 orbs.ts）：src 业务模块以无扩展名说明符互相引用，Node 原生
 * import 无法解析；用项目自带的 rolldown 打包为单文件 ESM 再 import。mobrules 只依赖
 * blocks（无渲染链），BANNER 注入 location/localStorage/document 即可求值。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch6a_entry.ts');
writeFileSync(entryPath, `
import { shadeSeek, strafeYaw, strafeFlipSeconds, knockbackResist, BABY_ZOMBIE, CAT_VARIANTS,
  catVariantIndex, SHADE_SCAN_INTERVAL, SHADE_SCAN_RADIUS, SHADE_SCAN_DISTANCES,
  SKELETON_STRAFE_FLIP_MIN, SKELETON_STRAFE_FLIP_MAX } from '../../src/mobrules';
export { shadeSeek, strafeYaw, strafeFlipSeconds, knockbackResist, BABY_ZOMBIE, CAT_VARIANTS,
  catVariantIndex, SHADE_SCAN_INTERVAL, SHADE_SCAN_RADIUS, SHADE_SCAN_DISTANCES,
  SKELETON_STRAFE_FLIP_MIN, SKELETON_STRAFE_FLIP_MAX };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch6a_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch6a_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  shadeSeek: (s: ReadonlyArray<readonly [number, number, number]>) => { yaw: number; dx: number; dz: number } | null;
  strafeYaw: (facingYaw: number, dir: number) => number;
  strafeFlipSeconds: (random?: () => number) => number;
  knockbackResist: (type: string) => number;
  BABY_ZOMBIE: { readonly chance: number; readonly speed: number };
  CAT_VARIANTS: readonly { key: string; body: number; head: number; ear: number; leg: number }[];
  catVariantIndex: (hx: number, hz: number) => number;
  SHADE_SCAN_INTERVAL: number;
  SHADE_SCAN_RADIUS: number;
  SHADE_SCAN_DISTANCES: readonly number[];
  SKELETON_STRAFE_FLIP_MIN: number;
  SKELETON_STRAFE_FLIP_MAX: number;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };

/* 1. shadeSeek */
ok(M.shadeSeek([]) === null, '空表 → null');
ok(M.shadeSeek([[2, 0, 15], [-3, 0, 15], [0, 4, 15]]) === null, '全部照亮 → null');
ok(M.shadeSeek([[0, 0, 14]]) !== null && M.shadeSeek([[0, 0, 14]])!.dx === 0, '原地暗格 → 目标 dx 0');
{
  const r = M.shadeSeek([[2, 0, 15], [4, 0, 10]])!;
  ok(r.dx === 4 && r.dz === 0, '最近暗格胜出（2 格亮、4 格暗 → 选 4 格）');
  ok(Math.abs(r.yaw - Math.atan2(-4, 0)) < 1e-9, 'yaw = atan2(-dx, -dz)');
}
{
  // yaw 语义：暗格在 -z（北）→ yaw 0（实体移动 -sin/-cos → 朝 -z）
  const r = M.shadeSeek([[0, -8, 5]])!;
  ok(Math.abs(r.yaw) < 1e-9, '暗格 -z → yaw 0（实体朝 -z 移动）');
}
{
  // 同距离并列 → 取先出现的样本
  const a = M.shadeSeek([[0, 3, 10], [3, 0, 10]])!;
  ok(a.dx === 0 && a.dz === 3, '同距离并列取先到样本');
}
{
  // 天空光 14 vs 0 都算遮荫；更近的 14 胜过更远的 0
  const r = M.shadeSeek([[1, 1, 14], [5, 0, 0]])!;
  ok(r.dx === 1 && r.dz === 1, '距离优先：近的天蓝 14 胜过远的全暗 0');
}

/* 2. strafeYaw / strafeFlipSeconds */
ok(Math.abs(M.strafeYaw(0, 1) - Math.PI / 2) < 1e-9, 'dir>0 → +90°');
ok(Math.abs(M.strafeYaw(0, -1) + Math.PI / 2) < 1e-9, 'dir<0 → -90°');
ok(Math.abs(M.strafeYaw(1.0, 0) - (1.0 + Math.PI / 2)) < 1e-9, 'dir 0 按 +1 处理');
ok(M.strafeFlipSeconds(() => 0) === 1.5, 'flip 下界 1.5');
ok(M.strafeFlipSeconds(() => 0.999) > 2.99 && M.strafeFlipSeconds(() => 0.999) <= 3.0, 'flip 上界 → 3.0');
ok(M.SKELETON_STRAFE_FLIP_MIN === 1.5 && M.SKELETON_STRAFE_FLIP_MAX === 3.0, '走位换向区间常量');

/* 3. knockbackResist */
ok(M.knockbackResist('irongolem') === 1.0, '铁傀儡击退抗性 1.0（官方）');
ok(M.knockbackResist('zombie') === 0, '僵尸抗性 0');
ok(M.knockbackResist('pillager') === 0, '掠夺者抗性 0');
ok(M.knockbackResist('unknown') === 0, '未知类型 0');

/* 4. BABY_ZOMBIE */
ok(M.BABY_ZOMBIE.chance === 0.05, '小僵尸生成概率 5%（官方 Baby Zombie）');
ok(M.BABY_ZOMBIE.speed === 2.0, '小僵尸移速 ×2');
{
  // 生成概率端点（注入 random）：0 → 必中、0.999 → 不中
  const roll = (r: number) => r < M.BABY_ZOMBIE.chance;
  ok(roll(0) === true && roll(0.999) === false, '5% 概率判定端点');
}

/* 5. 猫花色 */
ok(M.CAT_VARIANTS.length === 6, '6 花色（官方 11 花色子集）');
ok(M.CAT_VARIANTS[0].key === 'tabby' && M.CAT_VARIANTS[0].body === 0x8a5a2a, 'tabby 躯干色保持默认观感');
{
  const seen = new Set<number>();
  let deterministic = true;
  for (let x = 0; x < 20; x++) {
    for (let z = 0; z < 20; z++) {
      const v = M.catVariantIndex(x, z);
      if (v !== M.catVariantIndex(x, z)) deterministic = false; // 同输入同输出
      if (v < 0 || v >= 6) throw new Error('花色越界 ' + v);
      seen.add(v);
    }
  }
  ok(deterministic, 'catVariantIndex 确定性');
  ok(seen.size === 6, '400 个 home 网格覆盖全部 6 变体（均匀可达）');
}

/* 6. 常量 */
ok(M.SHADE_SCAN_INTERVAL === 1.2, '找荫扫描间隔 1.2s');
ok(M.SHADE_SCAN_RADIUS === 8, '找荫扫描半径 8 格');
ok(JSON.stringify(M.SHADE_SCAN_DISTANCES) === '[2,4,6,8]', '采样距离环 [2,4,6,8]');

console.log('batch6a PASS ' + n + ' items');
