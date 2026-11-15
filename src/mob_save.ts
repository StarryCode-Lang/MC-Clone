/* 我的世界 — 网页版
 * 生物存档域（自 entities.ts 解耦）：实体快照序列化/恢复与拴绳桩钩子。
 * 经 globalThis 钩子被 save.ts 调用（避免 save→entities 循环导入）；
 * 对 entities 的取值导入是设计内的循环（函数调用期才解引用，加载期无副作用）。
 */
import { deserializeEntities, serializeEntities } from './savedata';
import { player } from './player';
import { BABY_GROW_SECONDS, BABY_SCALE, sheepColorIndex } from './mobrules';
import { mobs, spawnMobAt, disposeMob, leashKnots, knotKeyOf, type Mob } from './entities';
import { applyCollarColor, applyShearedLook, applyHelmet, applyWolfVariant } from './mob_models';

/* —— 实体存档快照（save.ts 经全局钩子调用，避免循环导入）：类型/位置/朝向/血量，上限 64 只取最近 ——
 * Day9：羊颜色持久化。形状规则「长度 10 = 基础(6) + home(2) + flags(1) + color(1)」：
 *   [type, x, y, z, yaw, health, homeX, homeZ, flags, color]
 * 仅 color ≠ 0（非白）的羊升级为长度 10；白羊与所有非羊实体保持既有 6/7/8/9 形状不变
 * （缺省色 = 白，旧档语义完全不变）。savedata.serializeEntities 不感知 color，这里按同一套
 * 排序口径（过滤濒死 → 按距玩家距离升序 → 截前 64）把 color 对齐回快照行；restore 侧的
 * 长度 10 解析见 restoreMobs（types.ts 的长度 10 类型与 savedata/roundtrip 校验由集成方补充）。
 * D68–73 追加：flags 扩位 bit2=tame（狼/猫驯服）、bit3=sitting（坐下）、bit4=leashed（拴绳）。
 * 携带新位的实体升级为长度 10；带拴绳桩的再升级为长度 13：
 *   [type, x, y, z, yaw, health, homeX, homeZ, flags, color, knotX, knotY, knotZ]
 * （color 槽非羊恒为 0；无 home 时 homeX/homeZ 补 0，与羊的既有约定一致）。
 * 旧形状（6/7/8/9、无新位羊的 10）输出字节不变，旧档照常读取。 */
export function serializeMobs() {
  const snap = serializeEntities(mobs, player.pos, 64);
  const needsExt = mobs.some(m => m.dying === undefined
    && (m.tame || m.sitting || m.leashed || m.leashKnot || m.helmetTier || m.collarColor !== undefined
      || ((m.type === 'sheep' || m.type === 'wolf') && (m.color ?? 0) !== 0)));
  if (snap.length === 0 || !needsExt) return snap;
  const ref = player.pos;
  const ordered = mobs.filter(m => m.dying === undefined)
    .map(m => ({ m, d2: (m.pos.x - ref.x) ** 2 + (m.pos.y - ref.y) ** 2 + (m.pos.z - ref.z) ** 2 }))
    .sort((a, b) => a.d2 - b.d2) // 与 savedata.serializeEntities 相同的「近者优先」排序
    .slice(0, snap.length);      // 同一个 64 上限
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const rows: Array<Array<string | number>> = snap.map((e, i) => {
    const m = ordered[i]?.m;
    if (!m || m.dying !== undefined) return [...e];
    const color = m.type === 'sheep' ? sheepColorIndex(m.color ?? 0) : m.type === 'wolf' ? (m.color ?? 0) : 0; // 狼：变体序号直接存（D517）
    // flags bit5-6 = 头盔档位 0..3（D173/D174；extBits 含头盔位 → 自动升级为长度 10 快照）
    // flags bit7 = 项圈已染色（R41；尾部追加 collarColor hex——长度 11/14）
    const flags = (m.sheared ? 1 : 0) | (m.baby ? 2 : 0) | (m.tame ? 4 : 0) | (m.sitting ? 8 : 0) | (m.leashed ? 16 : 0)
      | ((m.helmetTier ?? 0) << 5) | (m.collarColor !== undefined ? 128 : 0);
    const extBits = flags & ~3; // bit2+（tame/sitting/leashed）才升级形状——sheared/baby 保持旧档形状
    const head = [
      m.type,
      r2(m.pos.x), r2(m.pos.y), r2(m.pos.z),
      Math.round(m.yaw * 1000) / 1000, Math.max(1, Math.round(m.health)),
      m.home ? r2(m.home.x) : 0,
      m.home ? r2(m.home.z) : 0,
      flags, color,
    ];
    if (m.leashKnot) head.push(Math.round(m.leashKnot.x), Math.round(m.leashKnot.y), Math.round(m.leashKnot.z)); // 拴绳桩（长度 13）
    if (m.collarColor !== undefined) head.push(m.collarColor); // 项圈染色（R41：长度 11/14）
    if (head.length > 10) return head;
    if (extBits || (m.type === 'sheep' && color !== 0)) return head; // 长度 10
    return [...e]; // 无新状态：旧形状 6/7/8/9 原样透传（savedata 的舍入口径）
  });
  return rows as unknown as ReturnType<typeof serializeEntities>; // 长度 10/13 形状待集成方扩入 SerializedEntity
}
export function restoreMobs(arr: unknown) {
  // Applying a save twice must replace the prior snapshot, not append a second
  // copy of every mob.  Mob geometry/materials are private to each instance.
  for (const m of mobs) disposeMob(m);
  mobs.length = 0;
  // Day9：长度 10（+color）由 entities 自行解析，其余形状原样交回 savedata（旧档 6/7/8/9 语义不动）。
  // flags 位与 savedata.deserializeEntities 一致：bit0 = sheared、bit1 = baby；
  // D68–73 扩位：bit2 = tame、bit3 = sitting、bit4 = leashed。长度 13 追加拴绳桩坐标（3 个整数）。
  // R41：bit7 = 项圈已染色，尾部追加 collarColor（长度 11/14——拴绳桩与项圈色可共存为 14）。
  const raw = Array.isArray(arr) ? arr as unknown[] : [];
  const legacy: unknown[] = [];
  const colored: Array<{ type: string; x: number; y: number; z: number; yaw: number; health: number;
    home?: { x: number; z: number }; sheared: boolean; baby: boolean; tame: boolean; sitting: boolean;
    leashed: boolean; knot?: { x: number; y: number; z: number }; color: number; helmet?: number; collar?: number }> = [];
  for (const e of raw) {
    if (!Array.isArray(e) || e.length < 10 || e.length > 14) { legacy.push(e); continue; }
    const [type, x, y, z, yaw, health, hx, hz, flags, color] = e as unknown[];
    const nums = [x, y, z, yaw, health, hx, hz, flags, color].map(Number);
    if (typeof type !== 'string' || type.length === 0 || !nums.every(Number.isFinite)) continue; // 与 savedata 容错一致
    const f = Math.trunc(nums[7]);
    colored.push({
      type, x: nums[0], y: nums[1], z: nums[2], yaw: nums[3], health: Math.max(1, nums[4]),
      home: nums[5] !== 0 || nums[6] !== 0 ? { x: nums[5], z: nums[6] } : undefined,
      sheared: (f & 1) !== 0, baby: (f & 2) !== 0,
      tame: (f & 4) !== 0, sitting: (f & 8) !== 0, leashed: (f & 16) !== 0,
      helmet: (f >> 5) & 3,
      knot: e.length >= 13 ? { x: Math.round(Number(e[10])), y: Math.round(Number(e[11])), z: Math.round(Number(e[12])) } : undefined,
      collar: (f & 128) !== 0 && e.length >= 11 ? Number(e[e.length - 1]) : undefined,
      color: sheepColorIndex(nums[8]),
    });
  }
  const list = deserializeEntities(legacy);
  // 合并保持原数组相对顺序：长度 10/13 行用本地解析，其余依序取 savedata 解析结果
  const merged: Array<ReturnType<typeof deserializeEntities>[number] & { color?: number; tame?: boolean; sitting?: boolean; leashed?: boolean; knot?: { x: number; y: number; z: number } }> = [];
  let li = 0, ci = 0;
  for (const e of raw) {
    if (Array.isArray(e) && (e.length === 10 || e.length === 13)) { if (ci < colored.length) merged.push(colored[ci++]); }
    else if (li < list.length) merged.push(list[li++]);
  }
  for (const e of merged) {
    // 先按类型重建模型，再回填存档坐标/朝向/血量（跳过生成时的地表吸附）；村民随档恢复 home（恋家 AI 依赖）
    const m = spawnMobAt(Math.floor(e.x), Math.floor(e.z), e.type, e.home);
    m.pos.set(e.x, e.y, e.z);
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
    m.yaw = e.yaw;
    m.health = e.health;
    if (e.sheared) m.sheared = true;
    if (m.type === 'sheep') {
      // 缺省色 = 白：旧档 6/7/8/9 无 color 字段（也覆盖 spawnMobAt 的随机生成色），长度 10 才带色
      m.color = e.color !== undefined ? e.color : 0;
      applyShearedLook(m);
    }
    if (m.type === 'wolf') {
      m.color = e.color !== undefined ? e.color : 0;
      applyWolfVariant(m); // D517 狼毛色恢复
      if ((e as { collar?: number }).collar !== undefined) applyCollarColor(m, (e as unknown as { collar: number }).collar); // R41 项圈染色恢复
    }
    // D68–73 新状态恢复：驯服（敌对清除 + 项圈）/ 坐下 / 拴绳（桩登记回 leashKnots Map）
    if ((e as { tame?: boolean }).tame) {
      m.tame = true;
      m.hostile = false;
      if (m.type === 'wolf' && m.collar) m.collar.visible = true;
    }
    if ((e as { sitting?: boolean }).sitting) m.sitting = true;
    if ((e as { leashed?: boolean }).leashed) {
      m.leashed = true;
      const k = (e as { knot?: { x: number; y: number; z: number } }).knot;
      if (k) { m.leashKnot = k; leashKnots.set(knotKeyOf(k.x, k.y, k.z), k); }
    }
    if (e.baby) { m.baby = true; if (m.type !== 'zombie') m.growT = BABY_GROW_SECONDS; m.group.scale.setScalar(BABY_SCALE); } // D168 幼年僵尸不长大
    if ((e as unknown as { helmet?: number }).helmet) applyHelmet(m, (e as unknown as { helmet?: number }).helmet!); // D173/D174 头盔恢复
  }
  return merged.length;
}
/* —— 拴绳桩 Map 序列化（savedata 钩子模式，参照 __mapMarkerSerializer/__tradeXpSerializer）——
 * mob 快照行（长度 13）已自带桩坐标，restoreMobs 会重建本 Map；此钩子供 save.ts 可选地
 * 持久化「空桩」（拴绳桩尚无生物拴着的边缘态），未接线时数据完整性不受影响。 */
function serializeLeashKnots(): Array<[number, number, number]> | undefined {
  if (leashKnots.size === 0) return undefined;
  return Array.from(leashKnots.values(), k => [k.x, k.y, k.z]);
}
function restoreLeashKnots(obj: unknown): void {
  leashKnots.clear();
  if (!Array.isArray(obj)) return;
  for (const e of obj) {
    if (!Array.isArray(e) || e.length !== 3) continue;
    const [x, y, z] = e.map(Number);
    if (![x, y, z].every(Number.isFinite)) continue;
    leashKnots.set(knotKeyOf(Math.round(x), Math.round(y), Math.round(z)), { x: Math.round(x), y: Math.round(y), z: Math.round(z) });
  }
}
(globalThis as Record<string, unknown>).__leashSerializer = serializeLeashKnots;
(globalThis as Record<string, unknown>).__leashRestorer = restoreLeashKnots;
globalThis.__mobSerializer = serializeMobs;
globalThis.__mobRestorer = restoreMobs;

