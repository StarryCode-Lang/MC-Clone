/* 我的世界 — 网页版
 * 第16/17波：火焰登记表（落雷/打火石引燃 / 废弃营地篝火 / 玩家着火余燃）—— 登记制，零周期全量扫描。
 *
 * 官方依据（/w/Fire）：火焰亮度 15、可点燃可燃方块、约 8-15 秒自然熄灭（无燃料时）；
 * 本项目只做「落雷在露天实心方块顶面引燃 + 限时熄灭 + 站入受伤」，
 * 不做方块燃烧蔓延/雨水浇灭（边界见 alignment）。
 *
 * 性能守则：igniteAt 时登记（O(1)），updateFires 每个 0.5s 拍只遍历登记表且设 64 条预算；
 * 不遍历 chunks.values()；区块数据释放/卸载时 fireUnregisterChunk 批量注销，且计时前先查
 * chunks Map，未加载区块不调用 getBlock（避免同步重生成击穿流送预算）。
 */
import { AIR, EXT_SOLID, FIRE_BLOCK, SOLID, SOUL_FIRE, SOUL_SAND, SOUL_SOIL, isFireBlock, isLitCampfire } from './blocks';
import { chunks, ckey, getBlock, setBlock } from './world';
import { decodeEditCell, registerTimedBlockRehydrator } from './timed_blocks';
import { damage } from './survival';
import { player } from './player';

/** 火焰默认存续秒数（官方无燃料火焰 8-15s 的项目中值）。 */
export const FIRE_TTL = 12;
/** 登记表容量上限（防极端连锁；满后 igniteAt 拒绝引燃，避免「有火无计时」的永久火焰）。 */
export const FIRE_MAX = 128;
/** 每拍检查/到期预算。 */
export const FIRE_TICK_BUDGET = 64;
/** 玩家离开火焰后的余燃秒数（官方 Fire：着火后约 8s 熄灭）。 */
export const FIRE_BURN_SECONDS = 8;
/** 灵魂火伤害（官方 /w/Soul_Fire：普通火焰 2 倍）。 */
export const SOUL_FIRE_DAMAGE = 2;

interface FireEntry { x: number; y: number; z: number; ttl: number }
const fires = new Map<string, FireEntry>();
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
let acc = 0;
let burnAcc = 0;
let playerBurnT = 0;
let playerBurnDmg = 1;
/** 预算轮转游标：固定从表头扫 64 条会让 >64 条的后半段永远轮不到（火焰永不过期）。 */
let fireCursor = 0;

/** 在 (x,y,z) 引燃：目标格必须空气、下方为实心方块。返回是否成功。 */
export function igniteAt(x: number, y: number, z: number, ttl = FIRE_TTL): boolean {
  // 登记容量已满：不再放置无法计时的火焰（否则火焰永久残留）
  if (fires.size >= FIRE_MAX && !fires.has(keyOf(x, y, z))) return false;
  if (getBlock(x, y, z) !== AIR) return false;
  const below = getBlock(x, y - 1, z);
  if (SOLID[below] !== 1 && !EXT_SOLID.has(below)) return false;
  setBlock(x, y, z, below === SOUL_SAND || below === SOUL_SOIL ? SOUL_FIRE : FIRE_BLOCK);
  fires.set(keyOf(x, y, z), { x, y, z, ttl });
  return true;
}

/* 补登记（D2.6）：火焰方块随 chunkEdits 落档，但 TTL 侧表是纯内存 → 区块重建/读档后
 * 火焰块还在、计时没了 → 永不熄灭（永久火焰）。这里在区块编辑回放时按方块 ID 补登记，
 * 计时从默认时长重新开始（剩余 TTL 不跨档保留是已知近似）。 */
registerTimedBlockRehydrator((cx, cz, edits) => {
  for (const [i, t] of edits) {
    if (t !== FIRE_BLOCK && t !== SOUL_FIRE) continue;
    const [x, y, z] = decodeEditCell(cx, cz, i);
    const k = keyOf(x, y, z);
    if (!fires.has(k)) fires.set(k, { x, y, z, ttl: FIRE_TTL });
  }
});

/** 区块数据释放/卸载时批量注销（mesher.updateChunks 调用；重载后由再次引燃重新登记）。 */
export function fireUnregisterChunk(cx: number, cz: number): void {
  for (const [k, f] of fires) {
    if ((f.x >> 4) === cx && (f.z >> 4) === cz) fires.delete(k);
  }
}

/** 0.5s 拍：到期火焰移除、玩家站入火焰受伤。dt 由调用方注入（main 每帧）。 */
export function updateFires(dt: number): void {
  acc += dt;
  if (acc < 0.5) return;
  const step = acc;
  acc = 0;
  // 快照 + 游标轮转：每拍最多 FIRE_TICK_BUDGET 条，且不会让表尾的火焰永远得不到计时。
  const list = Array.from(fires.entries());
  const n = list.length;
  const scanned = Math.min(n, FIRE_TICK_BUDGET);
  for (let i = 0; i < scanned; i++) {
    const [k, f] = list[(fireCursor + i) % n]!;
    if (fires.get(k) !== f) continue; // 本拍已被删除
    // 区块未加载/数据已释放：暂停计时（官方火焰只在加载区块推进）；直接 getBlock 会
    // 触发 getChunk 同步重生成（genChunkData + 作物扫描），一个拍次可击穿 4ms 流送预算。
    const c = chunks.get(ckey(f.x >> 4, f.z >> 4));
    if (!c || !c.data) continue;
    // 已被玩家/爆炸移除 → 注销（幂等）
    const cur = getBlock(f.x, f.y, f.z);
    if (!isFireBlock(cur) && cur !== SOUL_FIRE) { fires.delete(k); continue; }
    f.ttl -= step;
    if (f.ttl <= 0) {
      setBlock(f.x, f.y, f.z, AIR);
      fires.delete(k);
    }
  }
  fireCursor = n ? (fireCursor + scanned) % n : 0;
  /* 玩家着火 / 余燃（官方 /w/Fire）：站入火焰方块、灵魂火或点燃营火 → fireT 重置为 8s；
   * 离开后继续按 1s 节拍掉血，入水立刻熄灭。灵魂火 2 点/次，普通火/营火 1 点/次。
   * 无敌帧 0.5s < 1s 节拍，不会出现伤害被窗口吞掉的情况。 */
  const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
  const feetT = getBlock(px, Math.floor(player.pos.y + 0.2), pz);
  const bodyT = getBlock(px, Math.floor(player.pos.y + 1.2), pz);
  const underT = getBlock(px, Math.floor(player.pos.y - 0.1), pz);
  const inFire = isFireBlock(feetT) || isFireBlock(bodyT) || feetT === SOUL_FIRE || bodyT === SOUL_FIRE
    || isLitCampfire(underT);
  if (player.inWater) {
    playerBurnT = 0; burnAcc = 0;
  } else {
    if (inFire) {
      playerBurnT = FIRE_BURN_SECONDS;
      playerBurnDmg = feetT === SOUL_FIRE || bodyT === SOUL_FIRE ? SOUL_FIRE_DAMAGE : 1;
    }
    if (playerBurnT > 0) {
      playerBurnT = Math.max(0, playerBurnT - step);
      burnAcc += step;
      if (burnAcc >= 1) { burnAcc = 0; damage(playerBurnDmg, 'causeFire'); }
    } else burnAcc = 0;
  }
}

/** 测试钩子：当前登记数 / 清空。 */
export function fireCount(): number { return fires.size; }
/** 测试钩子：玩家余燃状态（剩余秒数 / 单次伤害）。 */
export function playerBurnState(): { seconds: number; damage: number } { return { seconds: playerBurnT, damage: playerBurnDmg }; }
export function resetFires(): void { fires.clear(); acc = 0; burnAcc = 0; playerBurnT = 0; playerBurnDmg = 1; fireCursor = 0; }