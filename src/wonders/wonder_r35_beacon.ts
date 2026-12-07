/* R35 信标：方块镜像 / 官方合成 / 金字塔基座解析 / 增益表 / 图标 / 成就 —— 主体为纯逻辑（数据 + 纯函数）。
 * 主线程挂接：BLOCKS[637] 条目（荧石面近似发光；EM 光照表仅 0-255 段，真实发光需扩表，见 DEF 注释）、crafting 配方追加、
 * interaction 放置/破坏登记信标列表、player tick 每 1s 节流查增益 addEffect、achievements beaconator。
 *
 * 补全（wave19）：官方「5 选 1」增益选择 + 等级 2/4 附赠再生 + 光束渲染。
 *  - 数据层：BEACON_POWER_LIST / beaconPowerSlots / beaconRegenAmp / setBeaconPower /
 *    getBeaconPower / beaconEffectsFor —— 不触碰 DOM，契约与主线程均可直接调用；
 *  - 选择表为**运行时会话内 Map**（不落档：save.ts 未扩字段，重载回落默认 speed，边界见下方注释）；
 *  - 渲染层：updateBeaconBeams 需要 three.Scene（本文件唯一副作用函数，纯逻辑其余部分不受影响）；
 *  - DOM 浮层在 beacon_ui.ts（无 document 环境安全降级）。
 * 官方依据（minecraft.wiki/w/Beacon）：
 *  - 合成：下界之星 + 5 玻璃 + 3 黑曜石（顶排玻璃、中排之星居中、底排黑曜石）。
 *  - 金字塔基座：铁/金/钻石/绿宝石块均可作基座（合金块亦可——本项目未注册 netherite 块，
 *    IT 段 620-624 为下界合金工具非存储块，故基座集取 IRON/GOLD/DIAMOND/EMERALD/COPPER 五种存储块）；
 *    1-4 层尺寸 3×3/5×5/7×7/9×9，累计方块数 9/34/83/164，层数决定等级与增益半径。
 *  - 玩家需在信标水平增益半径内、竖直邻近（官方约 -11..+14；项目简化 |dy| ≤ 12）才吃到增益。
 * 性能设计：不做全网格扫描（水平 ±33 × 竖直 ±6 步长 1 ≈ 5.8 万次 getBlock/秒，偏高）——改用
 * 主线程登记表：interaction 放置 BEACON_BLOCK 时 push、破坏时移除（通常 ≤4 个），本函数只遍历
 * 登记表逐个数基座（每信标 ≤4 层 × ≤81 次 scan ≈ 340 次/秒，可忽略）。scan 由调用方注入
 * （主线程传 getBlock、契约传假世界），本函数不访问任何游戏状态。 */
import * as THREE from 'three';
import {
  GLASS, OBSIDIAN, IT_NETHER_STAR,
  IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK, COPPER_BLOCK,
} from '../blocks';

/* —— 方块镜像常量：主线程将在 blocks.ts 定义 BEACON_BLOCK = 637（IT_SKULL_WITHER 636 之后的
 *  ext 空闲段；值必须与 blocks.ts 保持一致，契约断言（B as any).BEACON_BLOCK 挂接前后兼容）。 —— */
export const BEACON_BLOCK = 637;

/* —— 方块定义镜像（主线程 BLOCKS[637] 挂接参照：tiles 取荧石面 13 六面同贴近似发光外观；
 *  边界：BLOCKS 条目无 emission 字段，真实方块光照走 blocktables EMISSION_TABLE → EM
 *  Uint8Array(256)，仅覆盖 0-255 段，637 超界——信标真实发光需扩 EM 表，当前按贴面近似）。
 *  本 def 的 kind/maxStack 供创造背包与右键交互分支使用，noMine 防误吞——信标破坏走专门掉落分支。 —— */
export const BEACON_BLOCK_DEF = { name: '信标', en: 'Beacon', kind: 'beacon', col: 0x7ad8e8, noMine: true, maxStack: 1 };

/* —— 合成配方（crafting.ts shaped 数据镜像；官方：下界之星 + 5 玻璃 + 3 黑曜石）。
 *  key 直接引用 blocks.ts 真实常量（GLASS=11 / IT_NETHER_STAR=635 / OBSIDIAN=35，
 *  blocktables.ts 权威表镜像，非循环——blocks.ts 不 import 本文件）。 —— */
export const BEACON_RECIPE = { kind: 'shaped', pattern: ['GGG', 'GSG', 'OOO'], key: { G: GLASS, S: IT_NETHER_STAR, O: OBSIDIAN }, out: BEACON_BLOCK, n: 1 };

/* —— 12×12 像素图标（'.' = 透明；palette 字符 → 颜色）。
 *  菱形顶面青色塔形：上部菱形顶面（青 7ad8e8 + 白芯）+ 收窄塔颈 + 黑曜石底座展开。
 *  主线程挂接：ITEM_MAPS.beacon = pixels、ITEM_TONES.beacon = palette（creative_icon_data.ts，
 *  r34 先例：WITHER_TALISMAN_ICON 同型贴入）。 —— */
export const BEACON_ICON = {
  pixels: [
    '............',
    '....XXXX....',
    '...XddddX...',
    '..XddWWddX..',
    '..XddWWddX..',
    '...XddddX...',
    '....XccX....',
    '....XccX....',
    '...XOOOOX...',
    '..XOOOOOOX..',
    '..XXXXXXXX..',
    '............',
  ],
  palette: { X: '#141c24', d: '#7ad8e8', W: '#eafcff', c: '#3f9ab4', O: '#17171d' },
};

/* —— 增益半径表：tier 1-4 → 半径格数（任务口径 9/16/25/33，随金字塔层数递增；
 *  官方 Java 为 20/30/40/50，项目取小半径近似——半径即玩家可享受增益的水平距离）。 —— */
export const BEACON_TIERS = [9, 16, 25, 33] as const;

/* —— 基座累计方块数 → 等级（0-4）：官方 1-4 层累计 9/34/83/164。
 *  <9（不成层）→ 0 无增益；9-33 → 1；34-82 → 2；83-163 → 3；164+ → 4。 —— */
export function beaconTier(baseCount: number): number {
  if (baseCount >= 164) return 4;
  if (baseCount >= 83) return 3;
  if (baseCount >= 34) return 2;
  if (baseCount >= 9) return 1;
  return 0;
}

/* —— 等级 → 增益半径：tier 0 或越界 → 0（无增益）；1-4 → BEACON_TIERS[tier-1]。 —— */
export function beaconRange(tier: number): number {
  return tier >= 1 && tier <= 4 ? BEACON_TIERS[tier - 1] : 0;
}

/* —— 基座方块集（blocktables.ts 权威常量镜像；官方另有 netherite 块，本项目未注册，见文件头）。 —— */
const BASE_SET = new Set<number>([IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK, COPPER_BLOCK]);

/* 竖直邻近容差：官方信标对玩家竖直生效约 -11..+14 格，项目统一简化为 |dy| ≤ 12。 */
const BEACON_V_REACH = 12;

/* 单层 s×s（以 bx/bz 为中心）是否全为基座方块（scan 注入世界查询）。 */
function layerAllBase(bx: number, y: number, bz: number, s: number, scan: (x: number, y: number, z: number) => number): boolean {
  const half = (s - 1) / 2;
  for (let dx = -half; dx <= half; dx++)
    for (let dz = -half; dz <= half; dz++)
      if (!BASE_SET.has(scan(bx + dx, y, bz + dz))) return false;
  return true;
}

/* —— 信标增益查询（纯函数）：以 pos 为玩家位置，遍历主线程登记的信标列表（beacons，
 *  放置/破坏时增删，通常 ≤4 个），逐个验证信标本体并数正下方金字塔基座：
 *  layer 1..4 尺寸 s = 3 + 2*(layer-1)，位于信标下方 y = by - layer；任一层不满足即 break
 *  （官方金字塔必须逐层完整，断层按已完整层数计）。baseCount → beaconTier → 增益半径；
 *  玩家水平距 ≤ range 且 |dy| ≤ 12 才生效；多信标取 level 最高者。
 *  scan(x, y, z) → 方块 ID（主线程传 getBlock；契约传假世界 Map）。登记表过期（信标已破坏
 *  未移除）时 scan 读到非 BEACON_BLOCK 直接跳过，不误发增益。
 *  返回 { level, range } 或 null（列表空/全是残桩/玩家不在任何信标范围内）。 —— */
export function beaconBuffAt(
  pos: { x: number; y: number; z: number },
  beacons: Array<{ x: number; y: number; z: number }>,
  scan: (x: number, y: number, z: number) => number,
): { level: number; range: number } | null {
  let best: { level: number; range: number } | null = null;
  for (const b of beacons) {
    const bx = Math.floor(b.x), by = Math.floor(b.y), bz = Math.floor(b.z);
    if (scan(bx, by, bz) !== BEACON_BLOCK) continue; // 登记过期（已破坏）：跳过
    let baseCount = 0;
    for (let layer = 1; layer <= 4; layer++) {
      const s = 3 + 2 * (layer - 1);
      if (!layerAllBase(bx, by - layer, bz, s, scan)) break; // 断层：按已完整层数计
      baseCount += s * s;
    }
    const tier = beaconTier(baseCount);
    if (tier === 0) continue; // 无完整基座层：无增益
    const range = beaconRange(tier);
    if (Math.hypot(pos.x - bx, pos.z - bz) > range || Math.abs(pos.y - by) > BEACON_V_REACH) continue;
    if (!best || tier > best.level) best = { level: tier, range };
  }
  return best;
}

/* ==================== 增益选择：官方 5 选 1（等级 3+ 可选第二项） ==================== */

/* 官方信标 5 种主增益（minecraft.wiki/w/Beacon）：id 为「选择项」标识（UI/选择表用），
 * effectId 为 effects.ts 的真实效果 id（项目内跳跃提升统一为 camelCase 'jumpBoost'），
 * amp 固定 I（0），color 供 UI 边框与光束取色。 */
export interface BeaconPower { id: string; name: string; color: string; effectId: string; amp: number }
export const BEACON_POWER_LIST: readonly BeaconPower[] = [
  { id: 'speed', name: '速度', color: '#7ad8e8', effectId: 'speed', amp: 0 },
  { id: 'haste', name: '急迫', color: '#ffd257', effectId: 'haste', amp: 0 },
  { id: 'resistance', name: '抗性提升', color: '#9be26b', effectId: 'resistance', amp: 0 },
  { id: 'jump_boost', name: '跳跃提升', color: '#c39bff', effectId: 'jumpBoost', amp: 0 },
  { id: 'strength', name: '力量', color: '#ff7b6b', effectId: 'strength', amp: 0 },
] as const;

/* 槽位上限 = 2（完整金字塔：主效果 + 副效果）；setBeaconPower 的越界判据。 */
export const BEACON_MAX_SLOTS = 2;
/* 增益持续秒数：主线程每 1s 刷新，8s 覆盖刷新抖动（官方 9s/11s 的近似）。 */
export const BEACON_POWER_SECONDS = 8;

/* —— 槽位数：0→0、1→1、2→1、3→2、4→2（越界等级按最近端点钳制）。 —— */
export function beaconPowerSlots(tier: number): number {
  if (tier >= 3) return 2;
  if (tier >= 1) return 1;
  return 0;
}

/* —— 附赠再生等级：官方二级金字塔（tier 2）= 再生 I，四级（tier 4）= 再生 II，
 *  其余等级无附赠（返回 0）。 —— */
export function beaconRegenAmp(tier: number): number {
  if (tier === 2) return 1;
  if (tier === 4) return 2;
  return 0;
}

/* 运行时选择表：坐标键 → 槽位数组。**不落档**——save.ts 尚无信标字段，重载后回落默认
 * speed；集成方若需持久化，在存档层另加 [x,y,z] → string[] 字段即可（数据形状即本数组）。 */
const beaconPowerSel = new Map<string, string[]>();
const bpKey = (x: number, y: number, z: number): string => `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;

/* —— 写入槽位选择：slot 越界（<0 / ≥2 / 非整数）或未知 powerId → false 且不改表；
 *  同坐标同槽位重复设置覆盖旧值；slot 1 先设时 slot 0 补默认 speed。 —— */
export function setBeaconPower(x: number, y: number, z: number, slot: number, powerId: string): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= BEACON_MAX_SLOTS) return false;
  if (!BEACON_POWER_LIST.some(p => p.id === powerId)) return false;
  const key = bpKey(x, y, z);
  const arr = beaconPowerSel.get(key) ?? [];
  while (arr.length < slot) arr.push('speed'); // 中间缺省槽位补默认
  arr[slot] = powerId;
  beaconPowerSel.set(key, arr);
  return true;
}

/* —— 读取选择：未设置 → ['speed']（默认速度）；长度 = 已写入的最深槽位 + 1，最多 2。
 *  UI 展示与 beaconEffectsFor 共用（返回副本，调用方修改不影响表）。 —— */
export function getBeaconPower(x: number, y: number, z: number): string[] {
  const arr = beaconPowerSel.get(bpKey(x, y, z));
  if (!arr || arr.length === 0) return ['speed'];
  return arr.slice();
}

/* —— 单个信标当前生效效果：按 tier 截取已选槽位（默认 speed），tier 2/4 追加再生 I/II。
 *  tier 0 → []（无完整基座，不发光不发增益）。返回 { id, seconds, amp } 供 addEffect 直用。 —— */
export function beaconEffectsFor(x: number, y: number, z: number, tier: number): Array<{ id: string; seconds: number; amp: number }> {
  const slots = beaconPowerSlots(tier);
  const out: Array<{ id: string; seconds: number; amp: number }> = [];
  if (slots === 0) return out;
  const sel = getBeaconPower(x, y, z);
  // 只发「实际已选」的槽位（getBeaconPower 至少含默认 speed）；tier 3+ 未选第二项时不硬塞默认。
  const count = Math.min(slots, sel.length);
  for (let i = 0; i < count; i++) {
    const p = BEACON_POWER_LIST.find(q => q.id === (sel[i] ?? 'speed')) ?? BEACON_POWER_LIST[0];
    out.push({ id: p.effectId, seconds: BEACON_POWER_SECONDS, amp: p.amp });
  }
  const regen = beaconRegenAmp(tier);
  if (regen > 0) out.push({ id: 'regeneration', seconds: BEACON_POWER_SECONDS, amp: regen });
  return out;
}

/* —— 增益表（旧口径：主线程 main.ts 仍在消费，保持导出与数值不变，r27-r37 契约锁定）。
 *  tier → 效果（主线程每 1s 节流 addEffect(id, seconds, amp)）。
 *  官方信标主增益 speed/haste/resistance/jump boost/strength 按金字塔等级解锁；
 *  项目简化口径：tier 1-2 速度（8/10s）、tier 3-4 急迫（10s I / 12s II）。
 *  集成方切换到选择式后改用 beaconEffectsFor(..., buff.level)，本表仅作旧路径兼容。 —— */
export const BEACON_EFFECTS: Record<number, { id: string; seconds: number; amp: number }> = {
  1: { id: 'speed', seconds: 8, amp: 0 },
  2: { id: 'speed', seconds: 10, amp: 0 },
  3: { id: 'haste', seconds: 10, amp: 0 },
  4: { id: 'haste', seconds: 12, amp: 1 },
};

/* —— 成就：官方进度「The Beaconator」（构建满级信标）。主线程在登记/增益查询发现 tier 4
 *  时 unlock('beaconator')（仿 achievements.ts achvWitherKilled 增 achvBeaconator 包装）。 —— */
export const BEACON_ACHIEVEMENT = { id: 'beaconator', zh: '信标师', en: 'The Beaconator' };

/* ==================== 光束（additive 半透明圆柱，每帧呼吸） ==================== */

export const BEACON_BEAM_RADIUS = 0.35;
export const BEACON_BEAM_HEIGHT = 320;
/* 未选择效果时的青白色（官方信标束的默认观感）。 */
export const BEACON_BEAM_DEFAULT_COLOR = 0xbfefff;
/* 呼吸包络：opacity = BASE + SWING × (0.5 + 0.5·sin(t·2.1))，落在 [0.22, 0.32]。 */
export const BEACON_BEAM_OPACITY_BASE = 0.22;
export const BEACON_BEAM_OPACITY_SWING = 0.1;

/* 已建光束：信标坐标键 → Mesh。信标列表每帧变化时增删（列表通常 ≤4，Map 查找可忽略）。 */
const beaconBeams = new Map<string, THREE.Mesh>();
let beamTime = 0;

/* 光束颜色 = 首个已选效果的颜色；未选择（表内无此信标）→ 默认青白。
 * 颜色按效果 id 缓存：parseInt+find 不随信标数×帧数重复跑。 */
const _beamColorCache = new Map<string, number>();
function beamColorAt(x: number, y: number, z: number): number {
  const arr = beaconPowerSel.get(bpKey(x, y, z));
  if (!arr || arr.length === 0) return BEACON_BEAM_DEFAULT_COLOR;
  let c = _beamColorCache.get(arr[0]);
  if (c === undefined) {
    const p = BEACON_POWER_LIST.find(q => q.id === arr[0]);
    c = p ? parseInt(p.color.slice(1), 16) : BEACON_BEAM_DEFAULT_COLOR;
    _beamColorCache.set(arr[0], c);
  }
  return c;
}

/* —— 每帧更新信标光束：每个信标一根 additive 半透明圆柱（半径 0.35 / 高 320），
 *  颜色取首个已选效果，透明度按 sin 呼吸；depthWrite 关闭避免遮挡场景，frustumCulled
 *  关闭避免长圆柱被错误剔除。beacons 列表变化时自动增删 Mesh 并释放几何/材质。
 *  边界：scene 缺失或非对象 → 安全返回（不抛）；dt 非有限值按 0 处理（只重算颜色/透明度）。 —— */
const _beamSeen = new Set<string>();
export function updateBeaconBeams(scene: THREE.Scene, dt: number, beacons: Array<{ x: number; y: number; z: number }>): void {
  if (!scene || typeof scene.add !== 'function' || !Array.isArray(beacons)) return;
  beamTime += Number.isFinite(dt) && dt > 0 ? dt : 0;
  const pulse = 0.5 + 0.5 * Math.sin(beamTime * 2.1);
  const opacity = BEACON_BEAM_OPACITY_BASE + BEACON_BEAM_OPACITY_SWING * pulse;

  // 每帧复用同一张去重表（原先每帧 new Set → 无谓分配）
  const seen = _beamSeen; seen.clear();
  for (const b of beacons) {
    const x = Math.floor(b.x), y = Math.floor(b.y), z = Math.floor(b.z);
    const key = `${x},${y},${z}`;
    if (seen.has(key)) continue;
    seen.add(key);

    let mesh = beaconBeams.get(key);
    if (!mesh) {
      const geo = new THREE.CylinderGeometry(BEACON_BEAM_RADIUS, BEACON_BEAM_RADIUS, BEACON_BEAM_HEIGHT, 16, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        color: beamColorAt(x, y, z),
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'beaconBeam';
      mesh.frustumCulled = false;
      mesh.renderOrder = 900;
      scene.add(mesh);
      beaconBeams.set(key, mesh);
    }
    mesh.position.set(x + 0.5, y + BEACON_BEAM_HEIGHT / 2, z + 0.5);
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(beamColorAt(x, y, z));
    mat.opacity = opacity;
  }

  for (const [key, mesh] of beaconBeams) {
    if (seen.has(key)) continue;
    scene.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    beaconBeams.delete(key);
  }
}

