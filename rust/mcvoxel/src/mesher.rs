// 网格构建：剔除面 + 烘焙顶点 AO + 平滑光照 + 贪心合并（与 mesher.js buildChunkMesh 逐步等价）
// 输入：DATA 区 3×3 区块数据、LIGHT 区 3×3 光照 + maxY/长度
// 输出：独立属性数组 + 索引（COUNTS: [oVerts, oQuads, wVerts, wQuads]）
//
// 贪心合并（greedy meshing）：同平面同朝向、方块类型/AO/平滑光照完全一致的相邻面
// 合并为一个大四边形。UV 以"图集单元格坐标"输出（整数部分=贴图格，小数部分=块内
// 局部坐标 × 合并跨度），材质端用 floor/fract 重映射回图集内部实现逐块纹理重复。
// 注意：每方块微明暗抖动（jit）会破坏合并键，立方体/水面已统一去掉（纹理噪声仍逐块
// 重复，整体观感一致）；植物/蜡烛/火把与床（9/16 高盒体）等非立方体与水面低 1/8 沉降照旧逐块处理。
use crate::*;

pub const MAX_VO: usize = 300_000; // 不透明顶点上限（超出 → JS 回退路径）
pub const MAX_VW: usize = 65_536;
pub const MAX_FO: usize = MAX_VO / 4;
pub const MAX_FW: usize = MAX_VW / 4;

const AO_CURVE: [f64; 4] = [0.45, 0.66, 0.84, 1.0];

const FACES: [[[i32; 3]; 4]; 6] = [
    [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
    [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
    [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
    [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];
const FACE_N: [[i32; 3]; 6] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_AXIS: [usize; 6] = [0, 0, 1, 1, 2, 2];
const FACE_S: [f64; 6] = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8];
const FACE_U: [[[u8; 2]; 4]; 6] = [
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [0, 1], [1, 1], [1, 0]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
];
// 贪心掩码的切向轴（按面轴 a）：mu 恒为 16 宽的轴，mv 为高轴（y 或 z）。
// UV-u 沿 mu 伸展、UV-v 沿 mv 伸展（FACE_U 的 0/1 与 FACES 角点的 mu/mv 分量一致）。
const FACE_MU: [usize; 3] = [2, 0, 0]; // a=0(X):mu=z  a=1(Y):mu=x  a=2(Z):mu=x
const FACE_MV: [usize; 3] = [1, 2, 1]; // a=0:mv=y     a=1:mv=z     a=2:mv=y

// init ids 顺序（JS 侧按此数组传入，双方一致）
// 0 AIR, 1 GRASS, 2 DIRT, 3 STONE, 4 LOG, 5 LEAVES, 6 WATER, 7 SAND, 8 BEDROCK,
// 9 PLANKS, 10 COBBLE, 11 GLASS, 12 BRICKS, 13 GLOWSTONE, 14 GRAVEL,
// 15 STONE_BRICKS, 16 SANDSTONE, 17 COAL_ORE, 18 IRON_ORE, 19 DIAMOND_ORE,
// 20 TALL_GRASS, 21 DANDELION, 22 POPPY, 23 CANDLE, 24 SNOW, 25 GRASS_SWAMP,
// 26 GRASS_JUNGLE, 27 ICE, 28 WHEAT, 29 CHEST, 30 MOSS_COBBLE, 31 IRON_BLOCK,
// 32 GOLD_BLOCK, 33 DIAMOND_BLOCK, 34 QUARTZ, 35 OBSIDIAN, 36 BOOKSHELF, 37 TORCH

struct MeshOut {
    pos: *mut u8, shade: *mut u8, skyl: *mut u8, blockl: *mut u8, uv: *mut u8, ind: *mut u8,
    v: usize, f: usize, vcap: usize, fcap: usize,
}

struct Ctx {
    cx: i32, cz: i32,
    my: [i32; 9],
    ll: [i32; 9],
}

#[inline]
unsafe fn data_at(k: usize, idx: usize) -> u8 { *(mem_u8(OFF_DATA + k * DATA_SZ + idx)) }
#[inline]
unsafe fn light_at(k: usize, idx: usize) -> u8 { *(mem_u8(OFF_LIGHT + k * DATA_SZ + idx)) }

// 与 JS getB 一致（FACES/光照采样最远 ±1，永不越出 3×3；越界按 AIR 兜底）
unsafe fn get_b(ctx: &Ctx, wx: i32, wy: i32, wz: i32) -> u8 {
    if wy < 0 { return id(8) as u8; } // BEDROCK
    if wy >= H as i32 { return 0; }   // AIR
    let ccx = (wx >> 4) - ctx.cx + 1;
    let ccz = (wz >> 4) - ctx.cz + 1;
    if ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2 { return 0; }
    data_at((ccx + ccz * 3) as usize, ((wx & 15) + (wz & 15) * 16 + wy * 256) as usize)
}

// 与 JS getL 一致
unsafe fn get_l(ctx: &Ctx, wx: i32, wy: i32, wz: i32) -> u8 {
    if wy >= H as i32 { return 0xF0; }
    if wy < 0 { return 0; }
    let ccx = (wx >> 4) - ctx.cx + 1;
    let ccz = (wz >> 4) - ctx.cz + 1;
    if ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2 { return 0xF0; }
    let k = (ccx + ccz * 3) as usize;
    if wy > ctx.my[k] + 1 { return 0xF0; }
    let idx = ((wx & 15) + (wz & 15) * 16 + wy * 256) as usize;
    if idx as i32 >= ctx.ll[k] { return 0xF0; }
    light_at(k, idx)
}

#[inline]
fn lc(v: i32) -> f32 { unsafe { LC_T[v.min(15) as usize] } }

// 顶点平滑光照（与 JS vertLight 一致）；o = [o1, o2, o3]
// 返回整数均值 (天空光, 方块光)——贪心合并键用整数，发射时再经 LC_T 曲线
unsafe fn vert_light(ctx: &Ctx, bx: i32, by: i32, bz: i32, o: &[[i32; 3]; 3]) -> (i32, i32) {
    let mut s = 0i32; let mut b = 0i32; let mut n = 0i32;
    for k in 0..4 {
        let (ox, oy, oz) = if k == 0 { (0, 0, 0) } else { (o[k - 1][0], o[k - 1][1], o[k - 1][2]) };
        let (tx, ty, tz) = (bx + ox, by + oy, bz + oz);
        if light_blocks_table(get_b(ctx, tx, ty, tz)) { continue; }
        let lv = get_l(ctx, tx, ty, tz) as i32;
        s += lv >> 4; b += lv & 15; n += 1;
    }
    if n == 0 {
        let lv = get_l(ctx, bx, by, bz) as i32;
        s = lv >> 4; b = lv & 15; n = 1;
    }
    (s / n, b / n)
}

#[inline]
fn light_blocks_table(t: u8) -> bool { unsafe { LBLOCKS[t as usize] != 0 } }

#[inline]
fn uv_rect(t: u8, f: usize) -> (f32, f32, f32, f32) {
    unsafe {
        let base = (t as usize * 6 + f) * 4;
        (UVT[base], UVT[base + 1], UVT[base + 2], UVT[base + 3])
    }
}

// 写一个顶点（f64 计算、f32 存储，与 Float32BufferAttribute 转换一致）
macro_rules! vert {
    ($m:expr, $x:expr, $y:expr, $z:expr, $sh:expr, $sl:expr, $bl:expr, $u:expr, $v:expr) => {{
        let m: &mut MeshOut = $m;
        *(m.pos as *mut f32).add(m.v * 3) = ($x) as f32;
        *(m.pos as *mut f32).add(m.v * 3 + 1) = ($y) as f32;
        *(m.pos as *mut f32).add(m.v * 3 + 2) = ($z) as f32;
        *(m.shade as *mut f32).add(m.v) = ($sh) as f32;
        *(m.skyl as *mut f32).add(m.v) = $sl;
        *(m.blockl as *mut f32).add(m.v) = $bl;
        *(m.uv as *mut f32).add(m.v * 2) = ($u) as f32;
        *(m.uv as *mut f32).add(m.v * 2 + 1) = $v;
        m.v += 1;
    }};
}

// 写一个标准双三角 quad（topo: JS 常规 6 索引）
macro_rules! quad6 {
    ($m:expr, $a:expr, $b:expr, $c:expr, $d:expr, $e:expr, $f:expr) => {{
        let m: &mut MeshOut = $m;
        let ind = m.ind as *mut u32;
        let base = m.f * 6;
        *ind.add(base) = $a as u32; *ind.add(base + 1) = $b as u32; *ind.add(base + 2) = $c as u32;
        *ind.add(base + 3) = $d as u32; *ind.add(base + 4) = $e as u32; *ind.add(base + 5) = $f as u32;
        m.f += 1;
    }};
}

/* ============================================================
   贪心合并（greedy meshing）
   合并键（u64，0=空）：方块类型(8) + 4 角 AO(8) + 4 角天空光(16) +
   4 角方块光(16) + 水面沉降标记(1)。键相同 ⇒ 每角属性值相同，
   合并后逐顶点属性与逐面输出完全一致（含 AO 翻转对角线）。
============================================================ */
const SPECIAL_MASK: u32 = 2 | 4 | 64; // PLANT | TORCH | CANDLE：非立方体，不参与合并
static mut MASK_P: [u64; 16 * 512] = [0; 16 * 512]; // 平面 + 侧（每平面整体重写，无需清零）
static mut MASK_N: [u64; 16 * 512] = [0; 16 * 512]; // 平面 - 侧

#[inline]
fn pack_key(t: u8, aol: &[i32; 4], sky: &[i32; 4], blk: &[i32; 4], wt: bool) -> u64 {
    let mut k = t as u64;
    k |= (((aol[0] & 3) | ((aol[1] & 3) << 2) | ((aol[2] & 3) << 4) | ((aol[3] & 3) << 6)) as u64) << 8;
    k |= (((sky[0] & 15) as u64) | (((sky[1] & 15) as u64) << 4) | (((sky[2] & 15) as u64) << 8) | (((sky[3] & 15) as u64) << 12)) << 16;
    k |= (((blk[0] & 15) as u64) | (((blk[1] & 15) as u64) << 4) | (((blk[2] & 15) as u64) << 8) | (((blk[3] & 15) as u64) << 12)) << 32;
    if wt { k |= 1u64 << 48; }
    k
}

// 计算一个已判定存在的面的合并键。bn = 面外侧空气格世界坐标；wt = 水面沉降标记。
unsafe fn face_key(ctx: &Ctx, t: u8, f: usize, bnx: i32, bny: i32, bnz: i32, wt: bool) -> u64 {
    let axis = FACE_AXIS[f];
    let t1 = (axis + 1) % 3;
    let t2 = (axis + 2) % 3;
    if is_water(t) {
        let lv = get_l(ctx, bnx, bny, bnz) as i32;
        let s = lv >> 4; let b = lv & 15;
        pack_key(t, &[3, 3, 3, 3], &[s, s, s, s], &[b, b, b, b], wt)
    } else {
        let mut aol = [3i32; 4];
        let mut sky = [0i32; 4];
        let mut blk = [0i32; 4];
        for k in 0..4usize {
            let cc = FACES[f][k];
            let mut o1 = [bnx, bny, bnz];
            let mut o2 = [bnx, bny, bnz];
            let mut o3 = [bnx, bny, bnz];
            let cc_t1 = cc[t1];
            let cc_t2 = cc[t2];
            let d1 = if cc_t1 != 0 { 1 } else { -1 };
            let d2 = if cc_t2 != 0 { 1 } else { -1 };
            o1[t1] += d1; o2[t2] += d2; o3[t1] += d1; o3[t2] += d2;
            let s1 = is_opaque(get_b(ctx, o1[0], o1[1], o1[2])) as i32;
            let s2 = is_opaque(get_b(ctx, o2[0], o2[1], o2[2])) as i32;
            let s3 = is_opaque(get_b(ctx, o3[0], o3[1], o3[2])) as i32;
            let l = if s1 != 0 && s2 != 0 { 0 } else { 3 - (s1 + s2 + s3) };
            aol[k] = l;
            let (sv, bv) = vert_light(ctx, bnx, bny, bnz, &[o1, o2, o3]);
            sky[k] = sv; blk[k] = bv;
        }
        pack_key(t, &aol, &sky, &blk, wt)
    }
}

// 发射一个合并矩形（切片 s 上，mu0..+mu_w × mv0..+mv_h，面索引 f）
#[allow(clippy::too_many_arguments)]
unsafe fn emit_rect(o: &mut MeshOut, w: &mut MeshOut, f: usize, s: i32,
                    mu0: i32, mv0: i32, mu_w: i32, mv_h: i32, key: u64,
                    water_id: u8, glow_id: u8) -> i32 {
    let t = (key & 0xFF) as u8;
    let is_water = t == water_id;
    let cap_ok = if is_water { w.v + 4 <= w.vcap && w.f + 1 <= w.fcap } else { o.v + 4 <= o.vcap && o.f + 1 <= o.fcap };
    if !cap_ok { return -1; }
    let m: &mut MeshOut = if is_water { &mut *w } else { &mut *o };
    let axis = FACE_AXIS[f];
    let mu_ax = FACE_MU[axis];
    let mv_ax = FACE_MV[axis];
    let aol = [((key >> 8) & 3) as i32, ((key >> 10) & 3) as i32, ((key >> 12) & 3) as i32, ((key >> 14) & 3) as i32];
    let sky = [((key >> 16) & 15) as i32, ((key >> 20) & 15) as i32, ((key >> 24) & 15) as i32, ((key >> 28) & 15) as i32];
    let blk = [((key >> 32) & 15) as i32, ((key >> 36) & 15) as i32, ((key >> 40) & 15) as i32, ((key >> 44) & 15) as i32];
    let water_top = (key >> 48) & 1 != 0;
    let (u0, v0, _, _) = uv_rect(t, f);
    let vi = m.v;
    for k in 0..4usize {
        let cc = FACES[f][k];
        // 角点坐标：轴向 = 切片平面，mu/mv = 矩形原点 + 角分量 × 跨度
        let (wx, wy, wz) = match axis {
            0 => ((s + cc[0]) as f64, (mv0 + cc[1] as i32 * mv_h) as f64, (mu0 + cc[2] as i32 * mu_w) as f64),
            1 => ((mu0 + cc[0] as i32 * mu_w) as f64, (s + cc[1]) as f64, (mv0 + cc[2] as i32 * mv_h) as f64),
            _ => ((mu0 + cc[0] as i32 * mu_w) as f64, (mv0 + cc[1] as i32 * mv_h) as f64, (s + cc[2]) as f64),
        };
        let mut py = wy;
        if is_water && water_top && f != 3 && cc[1] == 1 { py -= 0.125; } // 水面低 1/8
        let sh = if t == glow_id { 1.0 } else { FACE_S[f] * AO_CURVE[aol[k] as usize] };
        let tu = u0 + FACE_U[f][k][0] as f32 * mu_w as f32;
        let tv = v0 + FACE_U[f][k][1] as f32 * mv_h as f32;
        vert!(m, wx, py, wz, sh, lc(sky[k]), lc(blk[k]), tu, tv);
    }
    if aol[0] + aol[2] > aol[1] + aol[3] {
        quad6!(m, vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    } else {
        quad6!(m, vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    }
    0
}

// 在一张掩码上做贪心矩形合并并发射（掩码行主序：mu + mv*16）
unsafe fn merge_emit(mask: *const u64, o: &mut MeshOut, w: &mut MeshOut, f: usize, s: i32,
                     dim_mv: usize, water_id: u8, glow_id: u8) -> i32 {
    let mut mv = 0usize;
    while mv < dim_mv {
        let mut mu = 0usize;
        while mu < 16 {
            let k = *mask.add(mu + mv * 16);
            if k == 0 { mu += 1; continue; }
            let mut mu_w = 1usize;
            while mu + mu_w < 16 && *mask.add(mu + mu_w + mv * 16) == k { mu_w += 1; }
            let mut mv_h = 1usize;
            'v: while mv + mv_h < dim_mv {
                let row = (mv + mv_h) * 16;
                for uu in mu..mu + mu_w {
                    if *mask.add(uu + row) != k { break 'v; }
                }
                mv_h += 1;
            }
            if emit_rect(o, w, f, s, mu as i32, mv as i32, mu_w as i32, mv_h as i32, k, water_id, glow_id) != 0 { return -1; }
            let mp = mask as *mut u64;
            for hh in 0..mv_h {
                let row = (mv + hh) * 16;
                for uu in mu..mu + mu_w { *mp.add(uu + row) = 0; }
            }
            mu += mu_w;
        }
        mv += 1;
    }
    0
}

// 非立方体形状逐块输出（植物 / 蜡烛 / 火把；不参与贪心合并）
#[allow(clippy::too_many_arguments)]
unsafe fn emit_special(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u8,
                       candle_id: u8, torch_id: u8) -> i32 {
    let lv0 = get_l(ctx, wx, y, wz) as i32;
    let sl0 = lc(lv0 >> 4);
    let bl0 = lc(lv0 & 15);
    if is_plant(t) {
        let (u0, v0, u1, v1) = uv_rect(t, 0);
        for q in 0..2 {
            let (a, b2) = if q == 0 { (0.15f64, 0.85f64) } else { (0.85f64, 0.15f64) };
            if m.v + 4 > m.vcap || m.f + 2 > m.fcap { return -1; }
            let vi = m.v;
            vert!(m, x as f64 + a, y as f64, z as f64 + 0.15, 1.0, sl0, bl0, u0, v0);
            vert!(m, x as f64 + b2, y as f64, z as f64 + 0.85, 1.0, sl0, bl0, u1, v0);
            vert!(m, x as f64 + b2, y as f64 + 0.85, z as f64 + 0.85, 1.0, sl0, bl0, u1, v1);
            vert!(m, x as f64 + a, y as f64 + 0.85, z as f64 + 0.15, 1.0, sl0, bl0, u0, v1);
            // 双面 12 索引（与 JS 一致）
            let ind = m.ind as *mut u32;
            let base = m.f * 6;
            *ind.add(base) = vi as u32; *ind.add(base + 1) = (vi + 1) as u32; *ind.add(base + 2) = (vi + 2) as u32;
            *ind.add(base + 3) = vi as u32; *ind.add(base + 4) = (vi + 2) as u32; *ind.add(base + 5) = (vi + 3) as u32;
            *ind.add(base + 6) = (vi + 1) as u32; *ind.add(base + 7) = vi as u32; *ind.add(base + 8) = (vi + 2) as u32;
            *ind.add(base + 9) = vi as u32; *ind.add(base + 10) = (vi + 3) as u32; *ind.add(base + 11) = (vi + 2) as u32;
            m.f += 2;
        }
        return 0;
    }
    if t == candle_id {
        // Three five-face boxes below: reserve the complete shape before writing.
        if m.v + 60 > m.vcap || m.f + 15 > m.fcap { return -1; }
        let t0 = uv_rect(t, 0);
        let t2 = uv_rect(t, 2);
        candle_box(m, x, y, z, 0.4375, 0.5625, 0.0, 0.375, 0.4375, 0.5625, t0, 0.75, sl0, bl0);
        candle_box(m, x, y, z, 0.46875, 0.53125, 0.375, 0.4375, 0.46875, 0.53125, t0, 0.85, sl0, bl0);
        candle_box(m, x, y, z, 0.4375, 0.5625, 0.375, 0.375, 0.4375, 0.5625, t2, 1.0, sl0, bl0);
        return 0;
    }
    if t >= torch_id && is_torch(t) {
        if m.v + 20 > m.vcap || m.f + 10 > m.fcap { return -1; }
        torch_mesh(m, ctx, x, y, z, wx, wz, t);
    }
    if is_bed_id(t) {
        // 床：整格宽 × 9/16 高盒体（六面；先预留容量再写，与蜡烛同型）
        if m.v + 24 > m.vcap || m.f + 6 > m.fcap { return -1; }
        bed_mesh(m, ctx, x, y, z, wx, wz, t);
    }
    0
}

// 床盒体：六面 + 标准剔除（邻居不透明且非床才剔，床头/床脚相接面照画），
// 逐顶点 AO/平滑光与立方体面同型（无每块 jit，与 JS 床分支逐值一致）。
#[allow(clippy::too_many_arguments)]
unsafe fn bed_mesh(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u8) {
    const BED_H: f64 = 0.5625;
    for f in 0..6usize {
        let n = FACE_N[f];
        let nb = get_b(ctx, wx + n[0], y + n[1], wz + n[2]);
        if culls_neighbor(nb) { continue; }
        let axis = FACE_AXIS[f];
        let t1 = (axis + 1) % 3;
        let t2 = (axis + 2) % 3;
        let bn = [wx + n[0], y + n[1], wz + n[2]];
        let (u0, v0, u1, v1) = uv_rect(t, f);
        let vi = m.v;
        let mut aol = [3i32; 4];
        for k in 0..4usize {
            let cc = FACES[f][k];
            let mut o1 = bn; let mut o2 = bn; let mut o3 = bn;
            let d1 = if cc[t1] != 0 { 1 } else { -1 };
            let d2 = if cc[t2] != 0 { 1 } else { -1 };
            o1[t1] += d1; o2[t2] += d2; o3[t1] += d1; o3[t2] += d2;
            let s1 = is_opaque(get_b(ctx, o1[0], o1[1], o1[2])) as i32;
            let s2 = is_opaque(get_b(ctx, o2[0], o2[1], o2[2])) as i32;
            let s3 = is_opaque(get_b(ctx, o3[0], o3[1], o3[2])) as i32;
            let l = if s1 != 0 && s2 != 0 { 0 } else { 3 - (s1 + s2 + s3) };
            aol[k] = l;
            let (sv, bv) = vert_light(ctx, bn[0], bn[1], bn[2], &[o1, o2, o3]);
            let px = x as f64 + cc[0] as f64;
            let py = y as f64 + cc[1] as f64 * BED_H;
            let pz = z as f64 + cc[2] as f64;
            let tu = if FACE_U[f][k][0] != 0 { u1 } else { u0 };
            let tv = if FACE_U[f][k][1] != 0 { v1 } else { v0 };
            vert!(m, px, py, pz, FACE_S[f] * AO_CURVE[l as usize], lc(sv), lc(bv), tu, tv);
        }
        if aol[0] + aol[2] > aol[1] + aol[3] {
            quad6!(m, vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        } else {
            quad6!(m, vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
        }
    }
}

#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn mesh_chunk(cx: i32, cz: i32, ytop: i32,
                             my0: i32, my1: i32, my2: i32, my3: i32, my4: i32, my5: i32, my6: i32, my7: i32, my8: i32,
                             ll0: i32, ll1: i32, ll2: i32, ll3: i32, ll4: i32, ll5: i32, ll6: i32, ll7: i32, ll8: i32) -> i32 {
    unsafe {
        let ctx = Ctx { cx, cz, my: [my0, my1, my2, my3, my4, my5, my6, my7, my8], ll: [ll0, ll1, ll2, ll3, ll4, ll5, ll6, ll7, ll8] };
        let mut o = MeshOut { pos: mem_u8(OFF_OPOS), shade: mem_u8(OFF_OSHADE), skyl: mem_u8(OFF_OSKYL), blockl: mem_u8(OFF_OBLOCKL), uv: mem_u8(OFF_OUV), ind: mem_u8(OFF_OIND), v: 0, f: 0, vcap: MAX_VO, fcap: MAX_FO };
        let mut w = MeshOut { pos: mem_u8(OFF_WPOS), shade: mem_u8(OFF_WSHADE), skyl: mem_u8(OFF_WSKYL), blockl: mem_u8(OFF_WBLOCKL), uv: mem_u8(OFF_WUV), ind: mem_u8(OFF_WIND), v: 0, f: 0, vcap: MAX_VW, fcap: MAX_FW };
        let (water_id, glow_id, glass_id, candle_id, torch_id, bedrock_id) = (id(6) as u8, id(13) as u8, id(11) as u8, id(23) as u8, id(37) as u8, id(8) as u8);
        let wx0 = cx * 16;
        let wz0 = cz * 16;

        let y_top = ytop.min(H as i32);
        let bedrock = bedrock_id;

        // —— 立方体/水面贪心合并 + 非立方体形状（植物/蜡烛/火把）随 a=1 扫描逐块输出 ——
        // 逐轴逐切片平面构建 ± 侧掩码，再矩形合并发射。
        // 平面 p：+侧来自 p-1 层方块（面在平面 p），-侧来自 p 层方块（面在平面 p）。
        // 同一面两侧至多一个面存在（互斥剔除规则），两掩码可同平面构建。
        // 优化：列层方块缓存（cur/prv 交替，块只读一次）、按列顶截断掩码行（列顶之上全为空气）。
        let mut tops = [0i32; 256]; // 每列最高非空方块 y（空列 = -1）
        {
            for z in 0..16i32 {
                for x in 0..16i32 {
                    let mut ty = y_top - 1;
                    while ty >= 0 {
                        if data_at(4, (x + z * 16 + ty * 256) as usize) != 0 { break; }
                        ty -= 1;
                    }
                    tops[(x + z * 16) as usize] = ty;
                }
            }
        }
        for a in 0..3usize {
            let dim_a = if a == 1 { y_top } else { 16 };           // 切片沿轴数量
            let dim_mv = if a == 1 { 16usize } else { y_top as usize }; // 掩码高轴维度
            let f_p = a * 2;     // +侧面索引
            let f_n = f_p + 1;   // -侧面索引
            // 列顶查表：axis 上的列 = (a=0: x=p, z=mu) / (a=2: x=mu, z=p)。越界侧返回 MAX（不设限）。
            let col_top = |col: i32, mu: usize| -> i32 {
                if col < 0 || col >= dim_a { return i32::MAX; }
                match a {
                    0 => tops[(col as usize) + mu * 16],
                    1 => tops[mu + (col as usize) * 16],
                    _ => tops[mu + (col as usize) * 16],
                }
            };
            // 预算每平面掩码行数与每列行限：面只存在于两列较高者之下（之上双方块皆空气）。
            // a=1 的掩码是 (x,z) 平面，行限不适用（用 per-cell 列顶跳过），恒为 16 行。
            let mut row_max = [0usize; 513];
            let mut col_lim = [0i32; 16];
            for p in 0..=dim_a {
                let mut r = dim_mv;
                if a != 1 && dim_mv > 0 {
                    r = 0;
                    for mu in 0..16usize {
                        let l = col_top(p - 1, mu).max(col_top(p, mu)).min(dim_mv as i32 - 1).max(-1);
                        col_lim[mu] = l;
                        if l + 1 > r as i32 { r = (l + 1) as usize; }
                    }
                }
                row_max[p as usize] = r;
            }
            for p in 0..=dim_a {
                let p_i = p as i32;
                let rows = row_max[p as usize];
                if a != 1 {
                    for mu in 0..16usize {
                        col_lim[mu] = col_top(p_i - 1, mu).max(col_top(p_i, mu));
                    }
                }
                // 构建两掩码（跳过的格保持 0：merge 会清掉所有已消费格，平面起始时掩码恒为全 0）
                for mv in 0..rows {
                    let row_p = mv * 16;
                    let mvi = mv as i32;
                    for mu in 0..16usize {
                        // 列顶之上双方块皆空气（a=1 的两格同列，列顶即本列）：整格无面
                        if (a != 1 && mvi > col_lim[mu]) || (a == 1 && p_i - 1 > tops[mu + mv * 16]) {
                            continue;
                        }
                        // 两层格坐标（局部 idx 与世界坐标）
                        let (lix, liy, liz, hix, hiy, hiz) = match a {
                            0 => (p_i - 1, mv as i32, mu as i32, p_i, mv as i32, mu as i32),
                            1 => (mu as i32, p_i - 1, mv as i32, mu as i32, p_i, mv as i32),
                            _ => (mu as i32, mv as i32, p_i - 1, mu as i32, mv as i32, p_i),
                        };
                        let b_lo = if p > 0 {
                            data_at(4, (lix + liz * 16 + liy * 256) as usize)
                        } else if a == 1 {
                            bedrock // y=-1 恒为基岩（get_b 语义）
                        } else if a == 0 {
                            get_b(&ctx, wx0 - 1, liy, wz0 + liz)
                        } else {
                            get_b(&ctx, wx0 + lix, liy, wz0 - 1)
                        };
                        let b_hi = if p < dim_a {
                            data_at(4, (hix + hiz * 16 + hiy * 256) as usize)
                        } else if a == 0 {
                            get_b(&ctx, wx0 + 16, hiy, wz0 + hiz)
                        } else if a == 1 {
                            0 // y=y_top 之上视为空气
                        } else {
                            get_b(&ctx, wx0 + hix, hiy, wz0 + 16)
                        };
                        // 两层格的世界坐标（面键/AO 采样用）
                        let (bxl, byl, bzl, bxh, byh, bzh) = match a {
                            0 => (wx0 + p_i - 1, mv as i32, wz0 + mu as i32, wx0 + p_i, mv as i32, wz0 + mu as i32),
                            1 => (wx0 + mu as i32, p_i - 1, wz0 + mv as i32, wx0 + mu as i32, p_i, wz0 + mv as i32),
                            _ => (wx0 + mu as i32, mv as i32, wz0 + p_i - 1, wx0 + mu as i32, mv as i32, wz0 + p_i),
                        };
                        // 非立方体形状：仅在 a=1 的 b_hi 扫描里恰好访问每格一次，就地输出
                        // （床不占整格：同在此处逐块输出，不参与贪心合并）
                        if a == 1 && b_hi != 0 && ((flags(b_hi) & SPECIAL_MASK) != 0 || is_bed_id(b_hi)) {
                            if emit_special(&mut o, &ctx, hix, hiy, hiz, wx0 + hix, wz0 + hiz, b_hi, candle_id, torch_id) != 0 { return -1; }
                        }
                        let mut kp = 0u64;
                        let mut kn = 0u64;
                        if b_lo != 0 && (flags(b_lo) & SPECIAL_MASK) == 0 && !is_bed_id(b_lo) && p > 0 {
                            // 邻居是床（9/16 高，其上 7/16 为空气）→ 本面照画（culls_neighbor 为假）
                            let exists = if b_lo == water_id { b_hi == 0 }
                                else { !culls_neighbor(b_hi) && !(b_lo == glass_id && b_hi == glass_id) };
                            if exists {
                                // 水面沉降标记：底面（f=3）几何不受影响，不进键；owner = b_lo
                                let wt = b_lo == water_id && f_p != 3 && get_b(&ctx, bxl, byl + 1, bzl) != water_id;
                                kp = face_key(&ctx, b_lo, f_p, bxh, byh, bzh, wt); // 面外侧 = b_hi 格
                            }
                        }
                        if b_hi != 0 && (flags(b_hi) & SPECIAL_MASK) == 0 && !is_bed_id(b_hi) && p < dim_a {
                            let exists = if b_hi == water_id { b_lo == 0 }
                                else { !culls_neighbor(b_lo) && !(b_hi == glass_id && b_lo == glass_id) };
                            if exists {
                                let wt = b_hi == water_id && f_n != 3 && get_b(&ctx, bxh, byh + 1, bzh) != water_id;
                                kn = face_key(&ctx, b_hi, f_n, bxl, byl, bzl, wt); // 面外侧 = b_lo 格
                            }
                        }
                        MASK_P[mu + row_p] = kp;
                        MASK_N[mu + row_p] = kn;
                    }
                }
                if merge_emit(&raw const MASK_P as *const u64, &mut o, &mut w, f_p, p_i - 1, rows, water_id, glow_id) != 0 { return -1; }
                if merge_emit(&raw const MASK_N as *const u64, &mut o, &mut w, f_n, p_i, rows, water_id, glow_id) != 0 { return -1; }
            }
        }

        let counts = mem_u8(OFF_COUNTS) as *mut i32;
        *counts.add(0) = o.v as i32;
        *counts.add(1) = o.f as i32;
        *counts.add(2) = w.v as i32;
        *counts.add(3) = w.f as i32;
        0
    }
}

#[inline]
fn is_plant(t: u8) -> bool { flags(t) & 2 != 0 }

// 床（官方 9/16 格高盒体）。ID 为固定常量（src/blocktables.ts：BED=46、
// BED_HEAD..BED_HEAD_NZ=95..98、BED_PX..BED_NZ=99..101）。FLAGS 表由 kernel.ts 构建
// 传入且只含 bit0..bit6（本次批次不改 kernel.ts/blocktables.ts），故内核按 ID 直接判定，
// 不新增 flags 位；区块数据 u8 即方块 ID，判值与 JS isBed 完全一致。
#[inline]
fn is_bed_id(t: u8) -> bool { t == 46 || (95..=101).contains(&t) }

// 与 JS player.ts opaqueCullNeighbor 同语义：邻居不透明且不是床才剔除本面。
// 床只占下方 9/16、其上 7/16 是空气——邻居是床时必须照画本面，否则床侧上方露洞。
#[inline]
fn culls_neighbor(nb: u8) -> bool { is_opaque(nb) && !is_bed_id(nb) }

// 蜡烛盒体：四个侧面 + 顶面（与 JS boxF 顺序 [0,1,4,5] + 2 一致）
#[allow(clippy::too_many_arguments)]
unsafe fn candle_box(m: &mut MeshOut, x: i32, y: i32, z: i32,
                     bx0: f64, bx1: f64, by0: f64, by1: f64, bz0: f64, bz1: f64,
                     uv: (f32, f32, f32, f32), sh: f64, sl: f32, bl: f32) {
    let (u0, v0, u1, v1) = uv;
    for fi in [0usize, 1, 4, 5, 2] {
        let f = FACES[fi];
        let uu = FACE_U[fi];
        let vi = m.v;
        for k in 0..4usize {
            let cc = f[k];
            let px = x as f64 + if cc[0] != 0 { bx1 } else { bx0 };
            let py = y as f64 + by0 + cc[1] as f64 * (by1 - by0);
            let pz = z as f64 + if cc[2] != 0 { bz1 } else { bz0 };
            let tu = if uu[k][0] != 0 { u1 } else { u0 };
            let tv = if uu[k][1] != 0 { v1 } else { v0 };
            vert!(m, px, py, pz, sh, sl, bl, tu, tv);
        }
        quad6!(m, vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    }
}

// 火把（5 种朝向；TORCH_PX/NX/PZ/NZ = TORCH+1..+4，与 JS 常量顺序一致）
#[allow(clippy::too_many_arguments)]
unsafe fn torch_mesh(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u8) {
    let lv = get_l(ctx, wx, y, wz) as i32;
    let sl2 = lc(lv >> 4);
    let bl2 = lc(lv & 15);
    let (tu0, tv0, tu1, tv1) = uv_rect(t, 0);
    let u = |p: f64| tu0 as f64 + (tu1 - tu0) as f64 * p / 16.0;
    let v = |p: f64| tv1 as f64 - (tv1 - tv0) as f64 * p / 16.0;
    let su0 = u(7.0); let su1 = u(9.0);
    let sv_lo = v(16.0); let sv_hi = v(6.0);
    let cu0 = u(7.0); let cu1 = u(9.0);
    let cv0 = v(8.0); let cv1 = v(6.0);
    let th = 0.7f64;
    let (sn, cs) = (th.sin(), th.cos());
    let len = 0.625f64; let w2 = 0.0625f64;
    let base = id(37) as u8;
    let (p, d, av, bv): ([f64; 3], [f64; 3], [f64; 3], [f64; 3]) =
        if t == base { ([0.4375, 0.0, 0.4375], [0.0, 1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]) }
        else {
            match t - base {
                1 => ([0.125, 0.0625, 0.5], [sn, cs, 0.0], [0.0, 0.0, 1.0], [cs, -sn, 0.0]),
                2 => ([0.875, 0.0625, 0.5], [-sn, cs, 0.0], [0.0, 0.0, 1.0], [cs, sn, 0.0]),
                3 => ([0.5, 0.0625, 0.125], [0.0, cs, sn], [1.0, 0.0, 0.0], [0.0, -sn, cs]),
                _ => ([0.5, 0.0625, 0.875], [0.0, cs, -sn], [1.0, 0.0, 0.0], [0.0, sn, cs]),
            }
        };
    let corner = |bp: f64, sa: f64, sb: f64| -> [f64; 3] {
        [x as f64 + p[0] + d[0] * bp * len + av[0] * sa * w2 + bv[0] * sb * w2,
         y as f64 + p[1] + d[1] * bp * len + av[1] * sa * w2 + bv[1] * sb * w2,
         z as f64 + p[2] + d[2] * bp * len + av[2] * sa * w2 + bv[2] * sb * w2]
    };
    let b1 = corner(0.0, -1.0, -1.0); let b2 = corner(0.0, 1.0, -1.0);
    let b3 = corner(0.0, 1.0, 1.0); let b4 = corner(0.0, -1.0, 1.0);
    let q1 = corner(1.0, -1.0, -1.0); let q2 = corner(1.0, 1.0, -1.0);
    let q3 = corner(1.0, 1.0, 1.0); let q4 = corner(1.0, -1.0, 1.0);
    let quad_t = |m: &mut MeshOut, c0: [f64; 3], c1: [f64; 3], c2: [f64; 3], c3: [f64; 3],
                  qu0: f64, qv0: f64, qu1: f64, qv1: f64, sh: f64| {
        let vi = m.v;
        for c in [c0, c1, c2, c3] {
            vert!(m, c[0], c[1], c[2], sh, sl2, bl2, 0.0, 0.0);
        }
        // uv: (u0,v0) (u1,v0) (u1,v1) (u0,v1)
        *(m.uv as *mut f32).add((m.v - 4) * 2) = qu0 as f32; *(m.uv as *mut f32).add((m.v - 4) * 2 + 1) = qv0 as f32;
        *(m.uv as *mut f32).add((m.v - 3) * 2) = qu1 as f32; *(m.uv as *mut f32).add((m.v - 3) * 2 + 1) = qv0 as f32;
        *(m.uv as *mut f32).add((m.v - 2) * 2) = qu1 as f32; *(m.uv as *mut f32).add((m.v - 2) * 2 + 1) = qv1 as f32;
        *(m.uv as *mut f32).add((m.v - 1) * 2) = qu0 as f32; *(m.uv as *mut f32).add((m.v - 1) * 2 + 1) = qv1 as f32;
        // 双面 12 索引（与 JS quadT 一致）
        let ind = m.ind as *mut u32;
        let base2 = m.f * 6;
        *ind.add(base2) = vi as u32; *ind.add(base2 + 1) = (vi + 1) as u32; *ind.add(base2 + 2) = (vi + 2) as u32;
        *ind.add(base2 + 3) = vi as u32; *ind.add(base2 + 4) = (vi + 2) as u32; *ind.add(base2 + 5) = (vi + 3) as u32;
        *ind.add(base2 + 6) = (vi + 2) as u32; *ind.add(base2 + 7) = (vi + 1) as u32; *ind.add(base2 + 8) = vi as u32;
        *ind.add(base2 + 9) = (vi + 3) as u32; *ind.add(base2 + 10) = (vi + 2) as u32; *ind.add(base2 + 11) = vi as u32;
        m.f += 2;
    };
    quad_t(m, b1, b2, q2, q1, su0, sv_lo, su1, sv_hi, 0.8);
    quad_t(m, b2, b3, q3, q2, su0, sv_lo, su1, sv_hi, 0.8);
    quad_t(m, b3, b4, q4, q3, su0, sv_lo, su1, sv_hi, 0.8);
    quad_t(m, b4, b1, q1, q4, su0, sv_lo, su1, sv_hi, 0.8);
    quad_t(m, q1, q2, q3, q4, cu0, cv0, cu1, cv1, 1.0);
}
