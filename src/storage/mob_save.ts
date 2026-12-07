/* 我的世界 — 网页版
 * 生物存档域（自 entities.ts 解耦）：实体快照序列化/恢复与拴绳桩钩子。
 * 经 globalThis 钩子被 save.ts 调用（避免 save→entities 循环导入）；
 * 对 entities 的取值导入是设计内的循环（函数调用期才解引用，加载期无副作用）。
 */
import { deserializeEntities, serializeEntities, serializeSlots, deserializeSlots } from '../savedata';
import type { ItemStack } from '../types';
import { player } from '../player';
import { BABY_GROW_SECONDS, BABY_SCALE, sheepColorIndex } from '../mobrules';
import { mobs, spawnMobAt, disposeMob, leashKnots, knotKeyOf, resetStationClaims, type Mob } from '../entities';
import { applyCollarColor, applyShearedLook, applyHelmet, applyWolfVariant, applyHorseArmor, applyLlamaCarpet, applyW9Variant, applyWolfArmor } from '../mob_models';
import { woolColorIndexOfBlock, woolBlockOfColorIndex, IT_WOLF_ARMOR } from '../blocks';
import { llamaChestSlots } from '../mobrules';
import { PROFESSIONS } from '../rules/village_rules'; // 第18波：职业序号落档（工作站认领后恢复；权威表在 village_rules）
/** 第9波：变体色写入快照 color 槽的生物（0..15；row 长度 10）。 */
const W9_COLOR_TYPES: ReadonlySet<string> = new Set(['panda', 'axolotl', 'frog', 'goat']);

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
 * 旧形状（6/7/8/9、无新位羊的 10）输出字节不变，旧档照常读取。
 * R90 命名牌持久化：flags bit13 = 有名字；名字作为行尾字符串追加（前置 color 槽保羊/狼毛色）。
 *   长度 17 = 15 列扩展行 + color + name；长度 20 = 15 列 + 拴绳桩 3 + color + name。
 *   非 R86 生物命名时也升级为 15 列扩展行（属性槽写 0），因此 17/20 可统一按扩展行解析。 */
export function serializeMobs() {
  const snap = serializeEntities(mobs, player.pos, 64);
  const needsExt = mobs.some(m => m.dying === undefined
    && (m.tame || m.sitting || m.leashed || m.leashKnot || m.helmetTier || m.collarColor !== undefined
      || m.horseStats || m.strength !== undefined || m.saddled || m.carpet || m.horseArmor || m.wolfArmor
      || m.prof !== undefined || m.raider || m.name || m.llamaInv
      || ((m.type === 'sheep' || m.type === 'wolf' || W9_COLOR_TYPES.has(m.type)) && (m.color ?? 0) !== 0)));
  if (snap.length === 0 || !needsExt) return snap;
  const ref = player.pos;
  const ordered = mobs.filter(m => m.dying === undefined)
    .map(m => ({ m, d2: (m.pos.x - ref.x) ** 2 + (m.pos.y - ref.y) ** 2 + (m.pos.z - ref.z) ** 2 }))
    .sort((a, b) => a.d2 - b.d2) // 与 savedata.serializeEntities 相同的「近者优先」排序
    .slice(0, snap.length);      // 同一个 64 上限
  const r2 = (v: number) => Math.round(v * 100) / 100;
  /* 第19波 羊驼储物：行尾追加 JSON 字符串（序列化槽位数组，≤27 格）。
   * 仅 llamaInv 存在（已装箱）时追加 → 长度 16 / 19（带拴绳桩）/ 18（命名）/ 21（命名 + 桩）。
   * 行尾类型可判别：数字尾 = 拴绳桩、字符串尾（且非命名行）= 储物。 */
  const withLlamaInv = (row: Array<string | number>, m: Mob): Array<string | number> => {
    if (m.type !== 'llama' || !m.llamaInv) return row;
    row.push(JSON.stringify(serializeSlots(m.llamaInv.slice(0, 27))));
    return row;
  };
  const rows: Array<Array<string | number>> = snap.map((e, i) => {
    const m = ordered[i]?.m;
    if (!m || m.dying !== undefined) return [...e];
    const color = m.type === 'sheep' ? sheepColorIndex(m.color ?? 0) : (m.type === 'wolf' || W9_COLOR_TYPES.has(m.type)) ? (m.color ?? 0) : 0; // 狼/第9波变体序号直接存
    // flags bit5-6 = 头盔档位 0..3（D173/D174；extBits 含头盔位 → 自动升级为长度 10 快照）
    // flags bit7 = 项圈已染色（R41；尾部追加 collarColor hex——长度 11/14）
    const profIdx = m.prof ? Math.max(0, PROFESSIONS.indexOf(m.prof as never)) + 1 : 0;
    const hasName = !!m.name;
    const flags = (m.sheared ? 1 : 0) | (m.baby ? 2 : 0) | (m.tame ? 4 : 0) | (m.sitting ? 8 : 0) | (m.leashed ? 16 : 0)
      | ((m.helmetTier ?? 0) << 5) | (m.collarColor !== undefined ? 128 : 0)
      | (profIdx << 8) | (m.raider ? 1 << 12 : 0) | (hasName ? 1 << 13 : 0); // 职业（8-11）/ 袭击者（12）/ 命名（13）
    const extBits = flags & ~3; // bit2+（tame/sitting/leashed）才升级形状——sheared/baby 保持旧档形状
    /* R86：马/驴/骡属性 + 羊驼强度 + 鞍/地毯/马铠 → 长度 15（带拴绳桩 18；命名时 17/20）扩展行。
     * 形状：[type,x,y,z,yaw,health,homeX,homeZ,flags, hp, speed×100, jump×1000, horseArmor, flags2, collarColor]
     * flags2：bit0 鞍 / bit1-3 羊驼强度-1 / bit4-7 地毯色序 / bit8 有地毯 / bit9-15 temper / bit16-22 驯化阈值。
     * 与既有的 10–14 行互不冲突（savedata.validate 白名单已含 15/18）。 */
    const needsR86 = !!(m.horseStats || m.strength !== undefined || m.saddled || m.carpet || m.horseArmor || m.wolfArmor);
    if (needsR86 || hasName) {
      const st = m.horseStats;
      const strength = Math.max(1, Math.min(5, Math.trunc(m.strength ?? 1)));
      const carpetIdx = m.carpet ? Math.max(0, Math.min(15, woolColorIndexOfBlock(m.carpet))) : 0;
      const flags2 = (m.saddled ? 1 : 0)
        | ((strength - 1) << 1)
        | (carpetIdx << 4)
        | (m.carpet ? 1 << 8 : 0)
        | (Math.max(0, Math.min(100, Math.trunc(m.temper ?? 0))) << 9)
        | (Math.max(0, Math.min(99, Math.trunc(m.tameThreshold ?? 0))) << 16)
        | (m.wolfArmor ? 1 << 30 : 0) // 第9波：狼铠存在位
        | (Math.max(0, Math.min(127, Math.trunc(m.wolfArmorDur ?? 0))) << 23); // 狼铠耐久 0..64（7 位）
      const row: Array<string | number> = [
        m.type,
        r2(m.pos.x), r2(m.pos.y), r2(m.pos.z),
        Math.round(m.yaw * 1000) / 1000, Math.max(1, Math.round(m.health)),
        m.home ? r2(m.home.x) : 0,
        m.home ? r2(m.home.z) : 0,
        flags,
        st ? Math.round(st.hp * 10) / 10 : 0,
        st ? Math.round(st.speed * 100) : 0,
        st ? Math.round(st.jump * 1000) : 0,
        m.horseArmor ?? 0,
        flags2,
        m.collarColor ?? 0,
      ];
      if (m.leashKnot) row.push(Math.round(m.leashKnot.x), Math.round(m.leashKnot.y), Math.round(m.leashKnot.z)); // 长度 18 / 命名时 20
      if (hasName) { row.push(color); row.push(m.name!); } // R90 命名牌：color + 行尾 name（长度 17 / 20）
      return withLlamaInv(row, m); // 第19波：羊驼储物尾项（长度 16/18/19/21）
    }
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
    if (head.length > 10) return withLlamaInv(head, m);
    if (extBits || ((m.type === 'sheep' || m.type === 'wolf' || W9_COLOR_TYPES.has(m.type)) && color !== 0)) return withLlamaInv(head, m); // 长度 10（羊/狼/第9波变体色）
    return [...e]; // 无新状态：旧形状 6/7/8/9 原样透传（savedata 的舍入口径）
  });
  return rows as unknown as ReturnType<typeof serializeEntities>; // 长度 10–18 形状待集成方扩入 SerializedEntity
}
export function restoreMobs(arr: unknown) {
  // Applying a save twice must replace the prior snapshot, not append a second
  // copy of every mob.  Mob geometry/materials are private to each instance.
  for (const m of mobs) disposeMob(m);
  mobs.length = 0;
  resetStationClaims(); // 旧会话的工作站登记随实体一并废弃，避免悬挂引用与过期坐标占用
  // Day9：长度 10（+color）由 entities 自行解析，其余形状原样交回 savedata（旧档 6/7/8/9 语义不动）。
  // flags 位与 savedata.deserializeEntities 一致：bit0 = sheared、bit1 = baby；
  // D68–73 扩位：bit2 = tame、bit3 = sitting、bit4 = leashed。长度 13 追加拴绳桩坐标（3 个整数）。
  // R41：bit7 = 项圈已染色，尾部追加 collarColor（长度 11/14——拴绳桩与项圈色可共存为 14）。
  // R90：bit13 = 有名字；长度 17 = 15 列扩展行 + color + 行尾 name，长度 20 = 15 列 + 拴绳桩 3 + color + name。
  // 第19波：羊驼储物为「行尾 JSON 字符串」尾项（16/19/21；命名行 18 的字符串尾同样可判），
  // 剥离后按旧形状（15/17/18/20）解析，旧档完全不受影响。
  const raw = Array.isArray(arr) ? arr as unknown[] : [];
  interface RestoredRow {
    type: string; x: number; y: number; z: number; yaw: number; health: number;
    home?: { x: number; z: number }; sheared: boolean; baby: boolean; tame: boolean; sitting: boolean;
    leashed: boolean; knot?: { x: number; y: number; z: number }; color: number; helmet?: number; collar?: number;
    prof?: number; raider?: boolean; name?: string;
    horseStats?: { hp: number; speed: number; jump: number }; temper?: number; tameThreshold?: number;
    horseArmor?: number; strength?: number; saddled?: boolean; carpet?: number;
    wolfArmor?: boolean; wolfArmorDur?: number;
    llamaInv?: Array<ItemStack | null>;
  }
  /** 剥掉行尾羊驼储物（JSON 字符串）：数字尾 = 拴绳桩扩展行、字符串尾才是储物。 */
  const LLAMA_INV_MAX = 27;
  const stripLlamaInv = (row: unknown[]): { row: unknown[]; inv?: Array<ItemStack | null> } => {
    const tail = row[row.length - 1];
    if (typeof tail !== 'string') return { row };
    if (!(row.length === 16 || row.length === 18 || row.length === 19 || row.length === 21)) return { row };
    let parsed: unknown;
    try { parsed = JSON.parse(tail); } catch { return { row }; }
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > LLAMA_INV_MAX) return { row };
    return { row: row.slice(0, -1), inv: deserializeSlots(parsed, parsed.length) };
  };
  const rows: unknown[] = [];
  const invs: Array<Array<ItemStack | null> | undefined> = [];
  for (const e of raw) {
    if (Array.isArray(e)) { const s = stripLlamaInv(e as unknown[]); rows.push(s.row); invs.push(s.inv); }
    else { rows.push(e); invs.push(undefined); }
  }
  const legacy: unknown[] = [];
  const colored: RestoredRow[] = [];
  const r86: RestoredRow[] = [];
  for (const e of rows) {
    if (Array.isArray(e) && (e.length === 15 || e.length === 17 || e.length === 18 || e.length === 20)) {
      const type = e[0];
      const nums = e.slice(1, 15).map(Number); // 9 元素基础 + 6 数字尾部（不含 type）
      if (typeof type !== 'string' || !type || !nums.every(Number.isFinite)) continue;
      const named = e.length === 17 || e.length === 20;
      const name = named && typeof e[e.length - 1] === 'string' && e[e.length - 1] ? String(e[e.length - 1]) : undefined;
      const color = named ? Math.max(0, Math.min(15, Math.trunc(Number(e[e.length - 2])))) || 0 : 0;
      const f = Math.trunc(nums[7]);
      const flags2 = Math.trunc(nums[12]);
      const hp = nums[8], speed = nums[9], jump = nums[10], armor = nums[11];
      r86.push({
        type, x: nums[0], y: nums[1], z: nums[2], yaw: nums[3], health: Math.max(1, nums[4]),
        home: nums[5] !== 0 || nums[6] !== 0 ? { x: nums[5], z: nums[6] } : undefined,
        sheared: (f & 1) !== 0, baby: (f & 2) !== 0,
        tame: (f & 4) !== 0, sitting: (f & 8) !== 0, leashed: (f & 16) !== 0,
        helmet: (f >> 5) & 3,
        prof: (f >> 8) & 15, raider: (f & (1 << 12)) !== 0, collar: (f & 128) !== 0 ? nums[13] : undefined,
        name,
        color,
        horseStats: hp > 0 ? { hp, speed: speed / 100, jump: jump / 1000 } : undefined,
        temper: (flags2 >>> 9) & 0x7f,
        tameThreshold: (flags2 >>> 16) & 0x7f,
        horseArmor: armor > 0 ? armor : undefined,
        wolfArmor: (flags2 & (1 << 30)) !== 0,
        wolfArmorDur: (flags2 >>> 23) & 0x7f,
        strength: 1 + ((flags2 >>> 1) & 7),
        saddled: (flags2 & 1) !== 0,
        carpet: (flags2 & (1 << 8)) !== 0 ? woolBlockOfColorIndex((flags2 >>> 4) & 15) : undefined,
        knot: (e.length === 18 || e.length === 20) ? { x: Math.round(Number(e[15])), y: Math.round(Number(e[16])), z: Math.round(Number(e[17])) } : undefined,
      });
      continue;
    }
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
      helmet: (f >> 5) & 3, prof: (f >> 8) & 15, raider: (f & (1 << 12)) !== 0,
      knot: e.length >= 13 ? { x: Math.round(Number(e[10])), y: Math.round(Number(e[11])), z: Math.round(Number(e[12])) } : undefined,
      collar: (f & 128) !== 0 && e.length >= 11 ? Number(e[e.length - 1]) : undefined,
      color: sheepColorIndex(nums[8]),
    });
  }
  const list = deserializeEntities(legacy);
  // 合并保持原数组相对顺序：15/17/18/20 扩展行、10–14 本地解析行、6–9 旧形状依次取各自队列。
  const merged: Array<{ row: RestoredRow; inv?: Array<ItemStack | null> }> = [];
  let li = 0, ci = 0, ri = 0;
  for (let i = 0; i < rows.length; i++) {
    const e = rows[i];
    if (!Array.isArray(e)) { if (li < list.length) merged.push({ row: list[li++] as RestoredRow, inv: invs[i] }); continue; }
    if (e.length === 15 || e.length === 17 || e.length === 18 || e.length === 20) { if (ri < r86.length) merged.push({ row: r86[ri++], inv: invs[i] }); }
    else if (e.length >= 10 && e.length <= 14) { if (ci < colored.length) merged.push({ row: colored[ci++], inv: invs[i] }); }
    else if (li < list.length) merged.push({ row: list[li++] as RestoredRow, inv: invs[i] });
  }
  for (const { row: e, inv } of merged) {
    // 先按类型重建模型，再回填存档坐标/朝向/血量（跳过生成时的地表吸附）；村民随档恢复 home（恋家 AI 依赖）
    // R80 北极熊口径迁移：旧档 'polarbear'（18 HP 键）→ 'polar_bear'（官方 30 HP 统一键）
    const spawnType = e.type === 'polarbear' ? 'polar_bear' : e.type;
    const m = spawnMobAt(Math.floor(e.x), Math.floor(e.z), spawnType, e.home);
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
    if (W9_COLOR_TYPES.has(m.type)) { m.color = e.color !== undefined ? e.color : 0; applyW9Variant(m); } // 第9波：熊猫/美西螈/青蛙/山羊变体恢复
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
    if ((e as unknown as { helmet?: number }).helmet) applyHelmet(m, (e as unknown as { helmet?: number }).helmet!);
    const profIdx = (e as unknown as { prof?: number }).prof;
    if (profIdx && profIdx >= 1 && profIdx <= PROFESSIONS.length) m.prof = PROFESSIONS[profIdx - 1]; // 第18波：职业恢复
    if ((e as unknown as { raider?: boolean }).raider) m.raider = true; // 第18波：袭击者标记恢复
    if (e.name) m.name = e.name; // R90：命名牌名字恢复（免 despawn + 准星名牌）
    // R86 坐骑属性 / 驯化进度 / 马铠 / 羊驼强度与地毯（旧档无这些行 → 保留 spawnMobAt 的随机初值）
    if (e.horseStats) m.horseStats = e.horseStats;
    if (e.temper !== undefined) m.temper = e.temper;
    if (e.tameThreshold !== undefined) m.tameThreshold = e.tameThreshold;
    if (e.horseArmor) { m.horseArmor = e.horseArmor; applyHorseArmor(m, e.horseArmor); }
    if (e.wolfArmor) { m.wolfArmor = IT_WOLF_ARMOR; m.wolfArmorDur = Math.max(1, e.wolfArmorDur ?? 64); applyWolfArmor(m, true); } // 第9波：狼铠恢复
    if (m.type === 'llama' && e.strength !== undefined) { m.strength = e.strength; m.chestSlots = llamaChestSlots(e.strength); }
    if (m.type === 'llama' && inv) m.llamaInv = inv.slice(0, LLAMA_INV_MAX); // 第19波：羊驼储物恢复（空箱也恢复「已装箱」状态）
    if (e.saddled) m.saddled = true;
    if (m.type === 'llama' && e.carpet) { m.carpet = e.carpet; applyLlamaCarpet(m, e.carpet); }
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

