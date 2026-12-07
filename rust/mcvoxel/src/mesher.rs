// 网格构建：剔除面 + 烘焙顶点 AO + 平滑光照 + 贪心合并（与 mesher.js buildChunkMesh 逐步等价）
// 输入：DATA 区 3×3 区块数据、LIGHT 区 3×3 光照 + maxY/长度
// 输出：独立属性数组 + 索引（COUNTS: [oVerts, oQuads, wVerts, wQuads]）
//
// 贪心合并（greedy meshing）：同平面同朝向、方块类型/AO/平滑光照完全一致的相邻面
// 合并为一个大四边形。UV 以"图集单元格坐标"输出（整数部分=贴图格，小数部分=块内
// 局部坐标 × 合并跨度），材质端用 floor/fract 重映射回图集内部实现逐块纹理重复。
// 注意：每方块微明暗抖动（jit）会破坏合并键，立方体已统一去掉（纹理噪声仍逐块
// 重复，整体观感一致）；植物/蜡烛/火把/床（9/16 高盒体）/箱子（双箱半侧贴图）与
// 水面（Day7 逐格角高：源 0.875、流动 (8−层)/9、满柱 1.0，见 water_levels_fill）
// 不参与贪心合并，随 a=1 扫描逐格输出。
use crate::*;
use core::sync::atomic::{AtomicI32, Ordering};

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

// 第0波：data 区为 u16 方块数据（字节偏移 = idx×2；DATA_SZ 已是字节数 262144）；
// light 区每区块仍为 DATA_CELLS 字节（u8 4+4 位打包）。
#[inline]
unsafe fn data_at(k: usize, idx: usize) -> u16 { *(mem_u8(OFF_DATA + k * DATA_SZ + idx * 2) as *const u16) }
#[inline]
unsafe fn light_at(k: usize, idx: usize) -> u8 { *(mem_u8(OFF_LIGHT + k * DATA_CELLS + idx)) }

// 与 JS getB 一致（FACES/光照采样最远 ±1，永不越出 3×3；越界按 AIR 兜底）
unsafe fn get_b(ctx: &Ctx, wx: i32, wy: i32, wz: i32) -> u16 {
    if wy < 0 { return id(8) as u16; } // BEDROCK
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
fn light_blocks_table(t: u16) -> bool { unsafe { LBLOCKS[t as usize] != 0 } }

#[inline]
fn uv_rect(t: u16, f: usize) -> (f32, f32, f32, f32) {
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
   4 角方块光(16)。键相同 ⇒ 每角属性值相同，合并后逐顶点属性与逐面输出
   完全一致（含 AO 翻转对角线）。水（Day7 起逐格角高）与箱子（双箱半侧贴图）
   不再进贪心掩码，随 a=1 扫描逐格输出。
============================================================ */
const SPECIAL_MASK: u32 = 2 | 4 | 64 | 128; // PLANT | TORCH | CANDLE | REDSTONE_DETAIL：非立方体，不参与合并
static mut MASK_P: [u64; 16 * 512] = [0; 16 * 512]; // 平面 + 侧（每平面整体重写，无需清零）
static mut MASK_N: [u64; 16 * 512] = [0; 16 * 512]; // 平面 - 侧

// 类型位 8 → 12 位（KERNEL_ID_COUNT = 2048 需 11 位；取 12 对齐），AO 自 bit12 起。
#[inline]
fn pack_key(t: u16, aol: &[i32; 4], sky: &[i32; 4], blk: &[i32; 4]) -> u64 {
    let mut k = t as u64;
    k |= (((aol[0] & 3) | ((aol[1] & 3) << 2) | ((aol[2] & 3) << 4) | ((aol[3] & 3) << 6)) as u64) << 12;
    k |= (((sky[0] & 15) as u64) | (((sky[1] & 15) as u64) << 4) | (((sky[2] & 15) as u64) << 8) | (((sky[3] & 15) as u64) << 12)) << 20;
    k |= (((blk[0] & 15) as u64) | (((blk[1] & 15) as u64) << 4) | (((blk[2] & 15) as u64) << 8) | (((blk[3] & 15) as u64) << 12)) << 36;
    k
}

// 计算一个已判定存在的面的合并键。bn = 面外侧空气格世界坐标。
unsafe fn face_key(ctx: &Ctx, t: u16, f: usize, bnx: i32, bny: i32, bnz: i32) -> u64 {
    let axis = FACE_AXIS[f];
    let t1 = (axis + 1) % 3;
    let t2 = (axis + 2) % 3;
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
    pack_key(t, &aol, &sky, &blk)
}

// 发射一个合并矩形（切片 s 上，mu0..+mu_w × mv0..+mv_h，面索引 f）
#[allow(clippy::too_many_arguments)]
unsafe fn emit_rect(o: &mut MeshOut, f: usize, s: i32,
                    mu0: i32, mv0: i32, mu_w: i32, mv_h: i32, key: u64, glow_id: u16) -> i32 {
    let t = (key & 0xFFF) as u16;
    if o.v + 4 > o.vcap || o.f + 1 > o.fcap { return -1; }
    let m: &mut MeshOut = &mut *o;
    let axis = FACE_AXIS[f];
    let aol = [((key >> 12) & 3) as i32, ((key >> 14) & 3) as i32, ((key >> 16) & 3) as i32, ((key >> 18) & 3) as i32];
    let sky = [((key >> 20) & 15) as i32, ((key >> 24) & 15) as i32, ((key >> 28) & 15) as i32, ((key >> 32) & 15) as i32];
    let blk = [((key >> 36) & 15) as i32, ((key >> 40) & 15) as i32, ((key >> 44) & 15) as i32, ((key >> 48) & 15) as i32];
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
        let sh = if t == glow_id { 1.0 } else { FACE_S[f] * AO_CURVE[aol[k] as usize] };
        let tu = u0 + FACE_U[f][k][0] as f32 * mu_w as f32;
        let tv = v0 + FACE_U[f][k][1] as f32 * mv_h as f32;
        vert!(m, wx, wy, wz, sh, lc(sky[k]), lc(blk[k]), tu, tv);
    }
    if aol[0] + aol[2] > aol[1] + aol[3] {
        quad6!(m, vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    } else {
        quad6!(m, vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    }
    0
}

// 在一张掩码上做贪心矩形合并并发射（掩码行主序：mu + mv*16）
unsafe fn merge_emit(mask: *const u64, o: &mut MeshOut, f: usize, s: i32,
                     dim_mv: usize, glow_id: u16) -> i32 {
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
            if emit_rect(o, f, s, mu as i32, mv as i32, mu_w as i32, mv_h as i32, k, glow_id) != 0 { return -1; }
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

// 非立方体形状逐块输出（植物 / 蜡烛 / 火把 / 床 / 箱子；不参与贪心合并）
#[allow(clippy::too_many_arguments)]
unsafe fn emit_special(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u16,
                       candle_id: u16, torch_id: u16) -> i32 {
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
    if is_rs_detail(t) {
        // 红石元件（Day11）：线 = 顶面薄板、拉杆 = 底座+摇杆、按钮 = 底座小件（最多 2 个盒 = 10 面）
        if m.v + 40 > m.vcap || m.f + 10 > m.fcap { return -1; }
        rs_detail_mesh(m, ctx, x, y, z, wx, wz, t, sl0, bl0);
    }
    if is_bed_id(t) {
        // 床：整格宽 × 9/16 高盒体（六面；先预留容量再写，与蜡烛同型）
        if m.v + 24 > m.vcap || m.f + 6 > m.fcap { return -1; }
        bed_mesh(m, ctx, x, y, z, wx, wz, t);
    }
    if is_chest_id(t) {
        // 箱子：六面盒体（正面左半用无锁扣图块 103；Day7 双箱贴图）
        if m.v + 24 > m.vcap || m.f + 6 > m.fcap { return -1; }
        chest_mesh(m, ctx, x, y, z, wx, wz, t);
    }
    0
}

// 床盒体：六面 + 标准剔除（邻居不透明且非床才剔，床头/床脚相接面照画），
// 逐顶点 AO/平滑光与立方体面同型（无每块 jit，与 JS 床分支逐值一致）。
#[allow(clippy::too_many_arguments)]
unsafe fn bed_mesh(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u16) {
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

/* ============================================================
   水位渲染（Day7）：层重建 + 逐格水面（与 mesher.ts JS 回退路径逐式一致）
   层编码（RDATA scratch 字节）：0 = 源/未触及、2..8 = 流动层、9 = 水上满柱。
   重建（fluid.ts reconstructFlowLevels 同式）：root = 水上有水 → 9（模拟里落水/满柱格
   恒为层 1），水平 4 邻 BFS 逐环 2..8；未触及的水格保持 0（按源渲染）。
   为什么从方块数据重建而不是读模拟层：内核只拿得到 3×3 方块数据，模拟层不在其中；
   两侧同一套重建 ⇒ JS↔WASM 面集合逐格一致（含竖直流动的场景重建层 == 模拟层）。
   存放：RDATA（relight 专属 scratch——mesh 期间空闲，JS 每次光照调用前重新装配 rdata，
   故覆写无副作用）；BFS 队列用 RQUEUE（同 scratch 性质，容量 4M 项 > 全区域水格 1.18M）。
============================================================ */

#[inline]
unsafe fn wlvl_at(rx: i32, rz: i32, y: i32) -> u8 {
    *(mem_u8(OFF_RDATA + (rx + rz * 48 + y * (RW * RW) as i32) as usize))
}
#[inline]
unsafe fn wlvl_set(rx: i32, rz: i32, y: i32, v: u8) {
    *(mem_u8(OFF_RDATA + (rx + rz * 48 + y * (RW * RW) as i32) as usize)) = v;
}

// 区域局部坐标 (0..48) 的方块查询（与 get_b 同语义：区域外/越界 = AIR）
unsafe fn water_region_b(ctx: &Ctx, wx0: i32, wz0: i32, rx: i32, rz: i32, y: i32) -> u16 {
    if rx < 0 || rx >= 48 || rz < 0 || rz >= 48 || y < 0 || y >= H as i32 { return 0; }
    get_b(ctx, wx0 - 16 + rx, y, wz0 - 16 + rz)
}

// 重建层图（mesh_chunk 每次调用开头执行一次；只覆盖 y < y_top 的使用范围）
unsafe fn water_levels_fill(ctx: &Ctx, wx0: i32, wz0: i32, y_top: i32, water_id: u16) {
    if y_top <= 0 { return; }
    let rc = (RW * RW) as i32;
    core::ptr::write_bytes(mem_u8(OFF_RDATA), 0, (rc * y_top) as usize);
    let q = core::slice::from_raw_parts_mut(mem_u8(OFF_RQUEUE) as *mut u32, 2 << 21);
    // 根：水上有水 → 9（扫描序 = JS 版 reconstructFlowLevels：y → z → x，即数据扁平序）
    // 根扫描按 3×3 区块数据扁平直读（热路径免逐格函数调用；idx = x + z*16 + y*256）
    let mut tail = 0usize;
    for k in 0..9usize {
        let p = mem_u8(OFF_DATA + k * DATA_SZ) as *const u16;
        let rx0 = ((k % 3) as i32) * 16; // 该区块在 48×48 区域内的局部原点（中心区块 = 16）
        let rz0 = ((k / 3) as i32) * 16;
        let n = (y_top * 256) as usize;
        for idx in 0..n {
            if *p.add(idx) != water_id { continue; }
            // y+1 越界（≥512）视为空气（get_b 语义）；idx+256 仍在区块数据内
            if idx + 256 >= DATA_CELLS || *p.add(idx + 256) != water_id { continue; }
            let rx = rx0 + (idx & 15) as i32;
            let rz = rz0 + ((idx >> 4) & 15) as i32;
            let y = (idx >> 8) as i32;
            wlvl_set(rx, rz, y, 9);
            if tail < q.len() { q[tail] = (rx + rz * 48 + y * rc) as u32; tail += 1; }
        }
    }
    // BFS 2..8：L(n) = 1 + min(L(4 水平水邻))；方向序 (+x,−x,+z,−z) 与扫描序两侧一致
    let dirs = [[1i32, 0i32], [-1, 0], [0, 1], [0, -1]];
    let mut head = 0usize;
    for lvl in 2..=8i32 {
        let mut new_tail = tail;
        for qi in head..tail {
            let idx = q[qi] as usize;
            let y = (idx / rc as usize) as i32;
            let rem = idx % rc as usize;
            let (rx, rz) = ((rem % 48) as i32, (rem / 48) as i32);
            for d in 0..4 {
                let (nx, nz) = (rx + dirs[d][0], rz + dirs[d][1]);
                if nx < 0 || nx >= 48 || nz < 0 || nz >= 48 { continue; }
                if water_region_b(ctx, wx0, wz0, nx, nz, y) == water_id && wlvl_at(nx, nz, y) == 0 {
                    wlvl_set(nx, nz, y, lvl as u8);
                    if new_tail < q.len() { q[new_tail] = (nx + nz * 48 + y * rc) as u32; new_tail += 1; }
                }
            }
        }
        if new_tail == tail { break; }
        head = tail; tail = new_tail;
    }
}

// —— 层 → 高度（fluid.ts waterHeightAt 同式；浮点运算顺序两侧一致）——
#[inline]
fn water_level_height(l: i32) -> f64 {
    if l == 9 { return 1.0; } // 满柱（wiki Water Height：上有水 → 1.0）
    if l <= 0 { return if l == 0 { 0.875 } else { 0.0 }; } // 源 14/16（项目沿用；非水 0）
    let h = (8.0 - l as f64) / 9.0; // wiki (8−level)/9；L=8 钳到 wiki 最远层 1/9
    if h < 1.0 / 9.0 { 1.0 / 9.0 } else { h }
}

// 本格水面高（调用方保证该格为水）
#[inline]
unsafe fn water_cell_h(rx: i32, rz: i32, y: i32) -> f64 { water_level_height(wlvl_at(rx, rz, y) as i32) }

// 角点单格贡献：水格取其水面高，非水格取本格高度 self_h
unsafe fn water_touch_h(ctx: &Ctx, wx0: i32, wz0: i32, rx: i32, rz: i32, y: i32, self_h: f64, water_id: u16) -> f64 {
    if water_region_b(ctx, wx0, wz0, rx, rz, y) != water_id { return self_h; }
    water_cell_h(rx, rz, y)
}

// 角点高（fluid.ts waterCornerHeight 同式）：触角 4 格水面高平均；求和顺序两侧一致
unsafe fn water_corner_h(ctx: &Ctx, wx0: i32, wz0: i32, rx: i32, rz: i32, y: i32,
                         dx: i32, dz: i32, self_h: f64, water_id: u16) -> f64 {
    let x0 = rx - 1 + dx; let x1 = rx + dx;
    let z0 = rz - 1 + dz; let z1 = rz + dz;
    (water_touch_h(ctx, wx0, wz0, x0, z0, y, self_h, water_id)
        + water_touch_h(ctx, wx0, wz0, x1, z0, y, self_h, water_id)
        + water_touch_h(ctx, wx0, wz0, x0, z1, y, self_h, water_id)
        + water_touch_h(ctx, wx0, wz0, x1, z1, y, self_h, water_id)) / 4.0
}

// 逐格水面（不参与贪心合并，与床同路）：六面（只与空气相邻才画，顶边随角高倾斜）
// + 相邻水格高度差的竖直条面（只由较高一侧发射）。
#[allow(clippy::too_many_arguments)]
unsafe fn water_mesh(w: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32,
                     water_id: u16, wx0: i32, wz0: i32) -> i32 {
    let rx = wx - wx0 + 16;
    let rz = wz - wz0 + 16;
    let own = water_cell_h(rx, rz, y);
    let mut ch = [0.0f64; 4]; // 四角高，索引 = dz*2+dx
    for dz in 0..2i32 { for dx in 0..2i32 {
        ch[(dz * 2 + dx) as usize] = water_corner_h(ctx, wx0, wz0, rx, rz, y, dx, dz, own, water_id);
    } }
    if w.v + 40 > w.vcap || w.f + 10 > w.fcap { return -1; } // 上限：6 面 + 4 条面
    for f in 0..6usize {
        let n = FACE_N[f];
        if get_b(ctx, wx + n[0], y + n[1], wz + n[2]) != 0 { continue; } // 现有水剔除规则：邻非空气不画
        let lv = get_l(ctx, wx + n[0], y + n[1], wz + n[2]) as i32;
        let (u0, v0, u1, v1) = uv_rect(water_id, f);
        let vi = w.v;
        for k in 0..4usize {
            let cc = FACES[f][k];
            let py = if cc[1] != 0 { y as f64 + ch[(cc[2] * 2 + cc[0]) as usize] } else { y as f64 };
            let tu = if FACE_U[f][k][0] != 0 { u1 } else { u0 };
            let tv = if FACE_U[f][k][1] != 0 { v1 } else { v0 };
            vert!(w, x as f64 + cc[0] as f64, py, z as f64 + cc[2] as f64, FACE_S[f], lc(lv >> 4), lc(lv & 15), tu, tv);
        }
        // 水面无 AO（与 JS 一致，aol 恒 3 → 翻转对角分支）
        quad6!(w, vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    }
    // 水位差条面：共享边两角（规范序：±x 边按 z 升序、±z 边按 x 升序）各自角高不同时，
    // 由求和较高的一侧（平局看首角）发射 [min..max] 条面；光照取对侧（较低格）。
    // 层/角高查询用世界坐标，输出顶点用区块局部坐标（x/z 为局部格坐标）。
    for f in [0usize, 1, 4, 5] {
        let n = FACE_N[f];
        if get_b(ctx, wx + n[0], y + n[1], wz + n[2]) != water_id { continue; }
        let (nrx, nrz) = (rx + n[0], rz + n[2]);
        let is_x = n[0] != 0;
        let pl_x = x + if is_x && n[0] > 0 { 1 } else { 0 };
        let pl_z = z + if !is_x && n[2] > 0 { 1 } else { 0 };
        let (c1x, c1z, c2x, c2z) = if is_x { (pl_x, z, pl_x, z + 1) } else { (x, pl_z, x + 1, pl_z) };
        let own_n = water_cell_h(nrx, nrz, y);
        let e_a0 = ch[((c1z - z) * 2 + (c1x - x)) as usize];
        let e_a1 = ch[((c2z - z) * 2 + (c2x - x)) as usize];
        let e_b0 = water_corner_h(ctx, wx0, wz0, nrx, nrz, y, c1x - x - n[0], c1z - z - n[2], own_n, water_id);
        let e_b1 = water_corner_h(ctx, wx0, wz0, nrx, nrz, y, c2x - x - n[0], c2z - z - n[2], own_n, water_id);
        let (sa, sb) = (e_a0 + e_a1, e_b0 + e_b1);
        if (e_a0 == e_b0 && e_a1 == e_b1) || !(sa > sb || (sa == sb && e_a0 > e_b0)) { continue; }
        let b0 = e_a0.min(e_b0); let t0 = e_a0.max(e_b0);
        let b1 = e_a1.min(e_b1); let t1 = e_a1.max(e_b1);
        let lv = get_l(ctx, wx + n[0], y + n[1], wz + n[2]) as i32;
        let (u0, v0, u1, v1) = uv_rect(water_id, f);
        let vi = w.v;
        vert!(w, c1x as f64, y as f64 + b0, c1z as f64, FACE_S[f], lc(lv >> 4), lc(lv & 15), u0, v0);
        vert!(w, c2x as f64, y as f64 + b1, c2z as f64, FACE_S[f], lc(lv >> 4), lc(lv & 15), u1, v0);
        vert!(w, c2x as f64, y as f64 + t1, c2z as f64, FACE_S[f], lc(lv >> 4), lc(lv & 15), u1, v1);
        vert!(w, c1x as f64, y as f64 + t0, c1z as f64, FACE_S[f], lc(lv >> 4), lc(lv & 15), u0, v1);
        quad6!(w, vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    }
    0
}

/* ============================================================
   双箱正面（官方 Chest：正面只有一半带锁扣，锁扣在面朝观察者的右半）
   判定与 mesher.ts chestFrontLeftHalf / chest.ts chestFrontTile 同型：
   沿观察者右手方向 (fz,−fx) 的邻格是同朝向箱、反侧不是 → 本格为左半，
   正面改用无锁扣图块 103。箱子与床同路逐格输出（不参与贪心合并）。
============================================================ */
// 方块 ID（src/blocktables.ts：CHEST=29、CHEST_PX/NX/NZ=88..90；与 is_bed_id 同风格按值判定）
#[inline]
fn is_chest_id(t: u16) -> bool { t == 29 || (88..=90).contains(&t) }

// 正面朝向（CHEST(29) = +z）
fn chest_front_dir(t: u16) -> (i32, i32) {
    if t == 88 { (1, 0) } else if t == 89 { (-1, 0) } else if t == 90 { (0, -1) } else { (0, 1) }
}

// 图块 103 的图集单元格 UV（kernel.ts uv 表同式：cx=t%8、cy=t/8，行 = ROWS−1−cy）。
// D433 图集由 16 行扩到 20 行后必须按 ATLAS_ROWS 计算（此前写死 [7,3,8,4] 会指到别的图块）。
// 图集布局（列/行）——权威在 JS 侧 src/tileuv.ts（ATLAS_COLS / ATLAS_ROWS）。
// Rust 侧不再自带第二份常量：内核装载时 JS 调用 set_atlas_layout() 传入并回读校验
// （见 src/wasm/kernel.ts），因此「改布局漏改一侧」不再可能静默错块——
// 改 tileuv.ts 即两侧同步生效。下面的初值只服务于未调用 set_atlas_layout 的
// 直接调用方（契约测试等），生产路径一律由 JS 覆盖。
pub static ATLAS_COLS: AtomicI32 = AtomicI32::new(16);
pub static ATLAS_ROWS: AtomicI32 = AtomicI32::new(45);

/// 生效中的图集列数（运行时值，非编译期常量）。
#[inline]
pub fn atlas_cols() -> i32 { ATLAS_COLS.load(Ordering::Relaxed) }
/// 生效中的图集行数（运行时值，非编译期常量）。
#[inline]
pub fn atlas_rows() -> i32 { ATLAS_ROWS.load(Ordering::Relaxed) }

/// 设置图集布局（列/行）：由 JS 在内核装载时调用（权威 = src/tileuv.ts）。
/// 返回 0 = 成功；负值 = 参数非法（拒绝写入，避免半截布局导致静默错块）。
#[no_mangle]
pub extern "C" fn set_atlas_layout(cols: i32, rows: i32) -> i32 {
    if cols <= 0 || rows <= 0 || cols > 1024 || rows > 1024 { return -1; }
    ATLAS_COLS.store(cols, Ordering::Relaxed);
    ATLAS_ROWS.store(rows, Ordering::Relaxed);
    0
}

/// 回报当前生效的图集布局（打包：cols << 16 | rows），供 JS 侧启动自检。
#[no_mangle]
pub extern "C" fn atlas_layout() -> i32 {
    (atlas_cols() << 16) | atlas_rows()
}
const CHEST_FRONT_LEFT_TILE: i32 = 103;
#[inline]
fn chest_front_left_uv() -> (f32, f32, f32, f32) {
    let (ac, ar) = (atlas_cols(), atlas_rows());
    let cx = CHEST_FRONT_LEFT_TILE % ac;
    let cy = CHEST_FRONT_LEFT_TILE / ac;
    let row = ar - 1 - cy;
    (cx as f32, row as f32, (cx + 1) as f32, (row + 1) as f32)
}

// 箱子盒体：六面 + 标准剔除（culls_neighbor），逐顶点 AO/平滑光与立方体面同型
unsafe fn chest_mesh(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u16) {
    let (fx, fz) = chest_front_dir(t);
    let (rx, rz) = (fz, -fx); // 面朝箱子时观察者的右手方向
    let same = |bx: i32, bz: i32| -> bool {
        let nb = get_b(ctx, bx, y, bz);
        if !is_chest_id(nb) { return false; }
        let (nfx, nfz) = chest_front_dir(nb);
        nfx == fx && nfz == fz
    };
    let left_half = same(wx + rx, wz + rz) && !same(wx - rx, wz - rz);
    for f in 0..6usize {
        let n = FACE_N[f];
        let nb = get_b(ctx, wx + n[0], y + n[1], wz + n[2]);
        if culls_neighbor(nb) { continue; }
        let axis = FACE_AXIS[f];
        let t1 = (axis + 1) % 3;
        let t2 = (axis + 2) % 3;
        let bn = [wx + n[0], y + n[1], wz + n[2]];
        // 正面且左半 → 无锁扣图块 103 的单元格 UV；其余用 UVT 自带（正面=31）
        let is_front = n[0] == fx && n[2] == fz;
        let (u0, v0, u1, v1) = if is_front && left_half { chest_front_left_uv() } else { uv_rect(t, f) };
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
            let tu = if FACE_U[f][k][0] != 0 { u1 } else { u0 };
            let tv = if FACE_U[f][k][1] != 0 { v1 } else { v0 };
            vert!(m, x as f64 + cc[0] as f64, y as f64 + cc[1] as f64, z as f64 + cc[2] as f64,
                  FACE_S[f] * AO_CURVE[l as usize], lc(sv), lc(bv), tu, tv);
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
        let (water_id, glow_id, glass_id, candle_id, torch_id, bedrock_id) = (id(6) as u16, id(13) as u16, id(11) as u16, id(23) as u16, id(37) as u16, id(8) as u16);
        let wx0 = cx * 16;
        let wz0 = cz * 16;

        let y_top = ytop.min(H as i32);
        let bedrock = bedrock_id;

        // 水位层图（Day7）：RDATA scratch 上重建（水上有水 → 9，BFS 2..8；见 water_levels_fill）
        water_levels_fill(&ctx, wx0, wz0, y_top, water_id);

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
                        // （床/箱子不占整格语义、水面逐格角高：均在此逐块输出，不参与贪心合并）
                        if a == 1 && b_hi != 0 {
                            if b_hi == water_id {
                                if water_mesh(&mut w, &ctx, hix, hiy, hiz, wx0 + hix, wz0 + hiz, water_id, wx0, wz0) != 0 { return -1; }
                            } else if (flags(b_hi) & SPECIAL_MASK) != 0 || is_bed_id(b_hi) || is_chest_id(b_hi) {
                                if emit_special(&mut o, &ctx, hix, hiy, hiz, wx0 + hix, wz0 + hiz, b_hi, candle_id, torch_id) != 0 { return -1; }
                            }
                        }
                        let mut kp = 0u64;
                        let mut kn = 0u64;
                        // 水（逐格角高）与箱子（双箱半侧贴图）不进贪心掩码
                        if b_lo != 0 && (flags(b_lo) & SPECIAL_MASK) == 0 && !is_bed_id(b_lo)
                            && !is_chest_id(b_lo) && b_lo != water_id && p > 0 {
                            // 邻居是床（9/16 高，其上 7/16 为空气）→ 本面照画（culls_neighbor 为假）
                            let exists = !culls_neighbor(b_hi) && !(b_lo == glass_id && b_hi == glass_id);
                            if exists {
                                kp = face_key(&ctx, b_lo, f_p, bxh, byh, bzh); // 面外侧 = b_hi 格
                            }
                        }
                        if b_hi != 0 && (flags(b_hi) & SPECIAL_MASK) == 0 && !is_bed_id(b_hi)
                            && !is_chest_id(b_hi) && b_hi != water_id && p < dim_a {
                            let exists = !culls_neighbor(b_lo) && !(b_hi == glass_id && b_lo == glass_id);
                            if exists {
                                kn = face_key(&ctx, b_hi, f_n, bxl, byl, bzl); // 面外侧 = b_lo 格
                            }
                        }
                        MASK_P[mu + row_p] = kp;
                        MASK_N[mu + row_p] = kn;
                    }
                }
                if merge_emit(&raw const MASK_P as *const u64, &mut o, f_p, p_i - 1, rows, glow_id) != 0 { return -1; }
                if merge_emit(&raw const MASK_N as *const u64, &mut o, f_n, p_i, rows, glow_id) != 0 { return -1; }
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
fn is_plant(t: u16) -> bool { flags(t) & 2 != 0 }

// 床（官方 9/16 格高盒体）。ID 为固定常量（src/blocktables.ts：BED=46、
// BED_HEAD..BED_HEAD_NZ=95..98、BED_PX..BED_NZ=99..101）。FLAGS 表由 kernel.ts 构建
// 传入且只含 bit0..bit6（本次批次不改 kernel.ts/blocktables.ts），故内核按 ID 直接判定，
// 不新增 flags 位；区块数据 u8 即方块 ID，判值与 JS isBed 完全一致。
#[inline]
fn is_bed_id(t: u16) -> bool { t == 46 || (95..=101).contains(&t) }

// 与 JS player.ts opaqueCullNeighbor 同语义：邻居不透明且不是床才剔除本面。
// 床只占下方 9/16、其上 7/16 是空气——邻居是床时必须照画本面，否则床侧上方露洞。
#[inline]
fn culls_neighbor(nb: u16) -> bool { is_opaque(nb) && !is_bed_id(nb) }

/* ---- 红石 I（Day11）：非整格元件几何 ----
 * ID 与 src/blocktables.ts 一致：RS_WIRE=221、RS_TORCH=222、RS_TORCH_OFF=223、
 * LEVER=226、BUTTON_WOOD=227、BUTTON_STONE=228、LEVER_ON=229、BUTTON_WOOD_ON=230、
 * BUTTON_STONE_ON=231（与 is_bed_id 同风格按值硬判，避免改动 flags ABI）。
 * 与 mesher.ts 的 isRedstoneDetail 分支逐面一致：5 面盒（±x / ±z / 顶），不含底面。 */
#[inline]
fn is_rs_detail(t: u16) -> bool { t == 221 || t == 246 || t == 206 || (247..=250).contains(&t) || (226..=231).contains(&t) || (103..=134).contains(&t) || (135..=150).contains(&t) || (151..=166).contains(&t) }

#[inline]
fn is_rs_torch(t: u16) -> bool { t == 222 || t == 223 }

/* 第14波：红石线连接形状贴图（基址来自 JS 共享注册表，消除 JS/Rust 双实现漂移）。
 * JS 侧唯一实现是 src/blocktables.ts wireShapeBaseTile(t)（亮度档 0-4 × 16 + 基址）；
 * src/blocks.ts 把基址写进 BLOCKS[t].tiles[1]，src/wasm/kernel.ts 按六面 tile 建 UVT 表
 * 传入 wasm。此处从 UVT 的 face 1（-x；红石线 Detail 几何不消费该面）反解基 tile，
 * 只加邻接掩码低 4 位——不再复制 ID→亮度档映射/旧 221 特判。
 * 掩码 bit0=+x 1=-x 2=+z 3=-z；tile = 基址 + 掩码。 */
const WIRE_SHAPE_TILE_BASE: u16 = 609;
const WIRE_SHAPE_TILE_END: u16 = WIRE_SHAPE_TILE_BASE + 5 * 16 - 1;

#[inline]
unsafe fn wire_shape_base(t: u16) -> Option<u16> {
    let b = (t as usize) * 6 * 4 + 4; // face 1（-x）：[cx, ATLAS_ROWS-1-cy, cx+1, ATLAS_ROWS-cy]
    let cx = UVT[b] as i32;
    let cy = atlas_rows() - 1 - UVT[b + 1] as i32;
    if cx < 0 || cy < 0 { return None; }
    let tile = (cy * atlas_cols() + cx) as u16;
    if (WIRE_SHAPE_TILE_BASE..=WIRE_SHAPE_TILE_END).contains(&tile) { Some(tile) } else { None }
}

#[inline]
fn is_wire_id(t: u16) -> bool { unsafe { wire_shape_base(t).is_some() } }

unsafe fn wire_shape_mask(ctx: &Ctx, wx: i32, y: i32, wz: i32) -> u8 {
    let mut m = 0u8;
    if is_wire_id(get_b(ctx, wx + 1, y, wz)) { m |= 1; }
    if is_wire_id(get_b(ctx, wx - 1, y, wz)) { m |= 2; }
    if is_wire_id(get_b(ctx, wx, y, wz + 1)) { m |= 4; }
    if is_wire_id(get_b(ctx, wx, y, wz - 1)) { m |= 8; }
    m
}

#[inline]
fn wire_shape_tile(t: u16, mask: u8) -> u16 {
    unsafe { wire_shape_base(t).unwrap_or(WIRE_SHAPE_TILE_BASE) + (mask & 15) as u16 }
}

#[inline]
fn tile_uv(tile: u16) -> (f32, f32, f32, f32) {
    let (ac, ar) = (atlas_cols(), atlas_rows());
    let cx = (tile as i32) % ac;
    let cy = (tile as i32) / ac;
    let x0 = (cx * 128 + 32) as f32;
    let y0 = (cy * 128 + 32) as f32;
    let aw = (ac * 128) as f32;
    let ah = (ar * 128) as f32;
    (x0 / aw + 0.0006, 1.0 - (y0 + 64.0) / ah + 0.0006, (x0 + 64.0) / aw - 0.0006, 1.0 - y0 / ah - 0.0006)
}

unsafe fn rs_detail_mesh(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u16, sl: f32, bl: f32) {
    let uv = if is_wire_id(t) {
        tile_uv(wire_shape_tile(t, wire_shape_mask(ctx, wx, y, wz)))
    } else {
        uv_rect(t, 0)
    };
    if t == 246 {
        // 雪片（Day26）：1/8 格薄板（官方 Snow layer 2px）
        candle_box(m, x, y, z, 0.0, 1.0, 0.0, 0.125, 0.0, 1.0, uv, 1.0, sl, bl);
        return;
    }
    if t == 247 || t == 249 {
        // 门关（批 F）：北缘竖板（官方 3px ≈ 0.1875）
        candle_box(m, x, y, z, 0.0, 1.0, 0.0, 1.0, 0.0, 0.1875, uv, 1.0, sl, bl);
        return;
    }
    if t == 248 || t == 250 {
        // 门开（批 F）：西缘竖板
        candle_box(m, x, y, z, 0.0, 0.1875, 0.0, 1.0, 0.0, 1.0, uv, 1.0, sl, bl);
        return;
    }
    if t == 206 {
        // 酿造台（批 F）：底座 + 中心立杆
        candle_box(m, x, y, z, 0.3125, 0.6875, 0.0, 0.125, 0.3125, 0.6875, uv, 0.9, sl, bl);
        candle_box(m, x, y, z, 0.4375, 0.5625, 0.125, 0.625, 0.4375, 0.5625, uv, 1.0, sl, bl);
        return;
    }
    if (103..=134).contains(&t) {
        // 红石中继器（D433）：1/8 高整格薄台（官方 0.125）
        candle_box(m, x, y, z, 0.0, 1.0, 0.0, 0.125, 0.0, 1.0, uv, 1.0, sl, bl);
        return;
    }
    if (135..=150).contains(&t) {
        // 红石比较器（D434）：与中继器同型的 1/8 高整格薄台（官方 0.125）
        candle_box(m, x, y, z, 0.0, 1.0, 0.0, 0.125, 0.0, 1.0, uv, 1.0, sl, bl);
        return;
    }
    if is_wire_id(t) {
        // 红石线（强度编码 151-166；221 旧档经 UVT 基址同样识别）：整格 footprint × 1/16 薄板
        candle_box(m, x, y, z, 0.0, 1.0, 0.0, 0.0625, 0.0, 1.0, uv, 1.0, sl, bl);
    } else if t == 226 || t == 229 {
        // 拉杆：底座 + 摇杆（关 = 左倾、开 = 右倾）
        candle_box(m, x, y, z, 0.3125, 0.6875, 0.0, 0.125, 0.3125, 0.6875, uv, 0.9, sl, bl);
        if t == 229 {
            candle_box(m, x, y, z, 0.53125, 0.71875, 0.125, 0.5625, 0.4375, 0.5625, uv, 1.0, sl, bl);
        } else {
            candle_box(m, x, y, z, 0.28125, 0.46875, 0.125, 0.5625, 0.4375, 0.5625, uv, 1.0, sl, bl);
        }
    } else {
        // 按钮：底座小件（按下变薄）
        let top = if t == 230 || t == 231 { 0.0625 } else { 0.125 };
        candle_box(m, x, y, z, 0.375, 0.625, 0.0, top, 0.375, 0.625, uv, 0.9, sl, bl);
    }
}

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
unsafe fn torch_mesh(m: &mut MeshOut, ctx: &Ctx, x: i32, y: i32, z: i32, wx: i32, wz: i32, t: u16) {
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
    let base = id(37) as u16;
    let (p, d, av, bv): ([f64; 3], [f64; 3], [f64; 3], [f64; 3]) =
        if t == base || is_rs_torch(t) { ([0.4375, 0.0, 0.4375], [0.0, 1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]) }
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
