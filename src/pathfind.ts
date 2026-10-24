/* 我的世界 — 网页版
 * 生物寻路（A*，整数网格 + 跳跃/下落）
 *
 * 设计口径：
 * - 节点 = 一个「可站立格」（脚下实心、脚部与头部两格为空）。
 * - 水平 8 方向；对角要求两个正交邻居中至少一个可站立（避免切墙角）。
 * - 垂直：同层优先，其次上跳 1 格（官方生物可跳 1 格台阶），最后允许下落最多 3 格。
 * - 代价：正交 1、对角 1.414、上跳 +0.5、下落 +0.2；启发式 = 水平欧氏 + 垂直 ×0.5。
 * - 节点预算（默认 400）用尽即返回 null，调用方回退到贪心侧移，避免卡住主线程。
 *
 * 边界：不区分门的开关、不做游泳寻路、不考虑方块破坏；只用于陆地生物追击/游走。
 */
export interface Vec3i { x: number; y: number; z: number }

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1], [1, 0, 0], [1, 0, -1], [0, 0, -1],
  [-1, 0, -1], [-1, 0, 0], [-1, 0, 1], [0, 0, 1],
];
const FALL_DEPTH = 3;

const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

/** 在 (x,z) 方向找可站立的 y 候选：同层与上跳 1 格都算（台阶不会因为「同层也能站」而被跳过），
 *  两者都不行时才向下最多落 3 格。 */
function landYs(canStand: (x: number, y: number, z: number) => boolean, x: number, y: number, z: number) {
  const out: Array<{ y: number; jump: number }> = [];
  if (canStand(x, y, z)) out.push({ y, jump: 0 });
  if (canStand(x, y + 1, z)) out.push({ y: y + 1, jump: 1 });
  if (out.length) return out;
  for (let d = 1; d <= FALL_DEPTH; d++) if (canStand(x, y - d, z)) { out.push({ y: y - d, jump: -d }); break; }
  return out;
}

/** 简单二叉堆（按 f 值）。节点数受 maxNodes 限制，数组实现足够。 */
class Heap {
  private a: Array<{ k: string; f: number; n: Vec3i }> = [];
  get size() { return this.a.length; }
  push(k: string, f: number, n: Vec3i) {
    this.a.push({ k, f, n });
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.a[p].f <= this.a[i].f) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
    }
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop()!;
    if (this.a.length) {
      this.a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.a.length && this.a[l].f < this.a[m].f) m = l;
        if (r < this.a.length && this.a[r].f < this.a[m].f) m = r;
        if (m === i) break;
        [this.a[m], this.a[i]] = [this.a[i], this.a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** A* 寻路。返回不含起点、含终点的路径点；无路或超出预算返回 null。 */
export function findPath(
  canStand: (x: number, y: number, z: number) => boolean,
  start: Vec3i,
  goal: Vec3i,
  maxNodes = 400,
): Vec3i[] | null {
  if (!canStand(start.x, start.y, start.z) || !canStand(goal.x, goal.y, goal.z)) return null;
  const sk = key(start.x, start.y, start.z), gk = key(goal.x, goal.y, goal.z);
  if (sk === gk) return [];
  const h = (x: number, y: number, z: number) =>
    Math.hypot(x - goal.x, z - goal.z) + Math.abs(y - goal.y) * 0.5;

  const open = new Heap();
  const gScore = new Map<string, number>([[sk, 0]]);
  const from = new Map<string, string>();
  const nodes = new Map<string, Vec3i>([[sk, start]]);
  const closed = new Set<string>();
  open.push(sk, h(start.x, start.y, start.z), start);

  let expanded = 0;
  while (open.size > 0) {
    const cur = open.pop();
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    if (cur.k === gk) {
      // 回溯
      const out: Vec3i[] = [];
      let k = gk;
      while (k !== sk) {
        const n = nodes.get(k);
        if (!n) return null;
        out.push(n);
        const p = from.get(k);
        if (!p) return null;
        k = p;
      }
      return out.reverse();
    }
    if (++expanded > maxNodes) return null;

    const c = cur.n;
    for (const [dx, , dz] of DIRS) {
      const nx = c.x + dx, nz = c.z + dz;
      // 对角：两个正交方向至少一个可站立，避免贴角穿过实心方块
      if (dx !== 0 && dz !== 0
        && !canStand(c.x + dx, c.y, c.z) && !canStand(c.x, c.y, c.z + dz)) continue;
      for (const land of landYs(canStand, nx, c.y, nz)) {
        const nk = key(nx, land.y, nz);
        if (closed.has(nk)) continue;
        const stepCost = (dx !== 0 && dz !== 0 ? 1.414 : 1) + (land.jump > 0 ? 0.5 : land.jump < 0 ? 0.2 : 0);
        const g = (gScore.get(cur.k) ?? 0) + stepCost;
        const prev = gScore.get(nk);
        if (prev !== undefined && prev <= g) continue;
        gScore.set(nk, g);
        from.set(nk, cur.k);
        const node: Vec3i = { x: nx, y: land.y, z: nz };
        nodes.set(nk, node);
        open.push(nk, g + h(nx, land.y, nz), node);
      }
    }
  }
  return null;
}
