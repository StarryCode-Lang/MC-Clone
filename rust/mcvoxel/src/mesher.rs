// 网格构建：剔除面 + 烘焙顶点 AO + 平滑光照（与 mesher.js buildChunkMesh 逐步等价）
// 输入：DATA 区 3×3 区块数据、LIGHT 区 3×3 光照 + maxY/长度
// 输出：独立属性数组 + 索引（COUNTS: [oVerts, oQuads, wVerts, wQuads]）
use crate::*;
use crate::noise::hash2;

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
unsafe fn vert_light(ctx: &Ctx, bx: i32, by: i32, bz: i32, o: &[[i32; 3]; 3]) -> (f32, f32) {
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
    (lc(s / n), lc(b / n))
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
        *(m.uv as *mut f32).add(m.v * 2 + 1) = ($v) as f32;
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

#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn mesh_chunk(cx: i32, cz: i32, ytop: i32,
                             my0: i32, my1: i32, my2: i32, my3: i32, my4: i32, my5: i32, my6: i32, my7: i32, my8: i32,
                             ll0: i32, ll1: i32, ll2: i32, ll3: i32, ll4: i32, ll5: i32, ll6: i32, ll7: i32, ll8: i32) -> i32 {
    unsafe {
        let ctx = Ctx { cx, cz, my: [my0, my1, my2, my3, my4, my5, my6, my7, my8], ll: [ll0, ll1, ll2, ll3, ll4, ll5, ll6, ll7, ll8] };
        let mut o = MeshOut { pos: mem_u8(OFF_OPOS), shade: mem_u8(OFF_OSHADE), skyl: mem_u8(OFF_OSKYL), blockl: mem_u8(OFF_OBLOCKL), uv: mem_u8(OFF_OUV), ind: mem_u8(OFF_OIND), v: 0, f: 0, vcap: MAX_VO, fcap: MAX_FO };
        let mut w = MeshOut { pos: mem_u8(OFF_WPOS), shade: mem_u8(OFF_WSHADE), skyl: mem_u8(OFF_WSKYL), blockl: mem_u8(OFF_WBLOCKL), uv: mem_u8(OFF_WUV), ind: mem_u8(OFF_WIND), v: 0, f: 0, vcap: MAX_VW, fcap: MAX_FW };
        let (water_id, glow_id, glass_id, candle_id, torch_id) = (id(6) as u8, id(13) as u8, id(11) as u8, id(23) as u8, id(37) as u8);
        let sd = seed();
        let wx0 = cx * 16;
        let wz0 = cz * 16;

        let y_top = ytop.min(H as i32);
        let mut y = 0i32;
        while y < y_top {
            for z in 0..16i32 {
                for x in 0..16i32 {
                    let t = data_at(4, (x + z * 16 + y * 256) as usize); // 槽位 4 = 中心
                    if t == 0 { continue; }
                    let is_water = t == water_id;
                    let wx = wx0 + x;
                    let wz = wz0 + z;
                    let jit = 0.94 + hash2(wx * 3 + y * 17, wz * 7 + y * 29, sd) * 0.06;
                    let lv0 = get_l(&ctx, wx, y, wz) as i32;
                    let sl0 = lc(lv0 >> 4);
                    let bl0 = lc(lv0 & 15);

                    if is_plant(t) {
                        let (u0, v0, u1, v1) = uv_rect(t, 0);
                        for q in 0..2 {
                            let (a, b2) = if q == 0 { (0.15f64, 0.85f64) } else { (0.85f64, 0.15f64) };
                            if o.v + 4 > o.vcap || o.f + 2 > o.fcap { return -1; }
                            let vi = o.v;
                            vert!(&mut o, x as f64 + a, y as f64, z as f64 + 0.15, 1.0, sl0, bl0, u0, v0);
                            vert!(&mut o, x as f64 + b2, y as f64, z as f64 + 0.85, 1.0, sl0, bl0, u1, v0);
                            vert!(&mut o, x as f64 + b2, y as f64 + 0.85, z as f64 + 0.85, 1.0, sl0, bl0, u1, v1);
                            vert!(&mut o, x as f64 + a, y as f64 + 0.85, z as f64 + 0.15, 1.0, sl0, bl0, u0, v1);
                            // 双面 12 索引（与 JS 一致）
                            let ind = o.ind as *mut u32;
                            let base = o.f * 6;
                            *ind.add(base) = vi as u32; *ind.add(base + 1) = (vi + 1) as u32; *ind.add(base + 2) = (vi + 2) as u32;
                            *ind.add(base + 3) = vi as u32; *ind.add(base + 4) = (vi + 2) as u32; *ind.add(base + 5) = (vi + 3) as u32;
                            *ind.add(base + 6) = (vi + 1) as u32; *ind.add(base + 7) = vi as u32; *ind.add(base + 8) = (vi + 2) as u32;
                            *ind.add(base + 9) = vi as u32; *ind.add(base + 10) = (vi + 3) as u32; *ind.add(base + 11) = (vi + 2) as u32;
                            o.f += 2;
                        }
                        continue;
                    }

                    if t == candle_id {
                        if o.v + 20 > o.vcap || o.f + 5 > o.fcap { return -1; }
                        let t0 = uv_rect(t, 0);
                        let t2 = uv_rect(t, 2);
                        candle_box(&mut o, x, y, z, 0.32, 0.68, 0.0, 0.42, 0.32, 0.68, t0, 0.75, sl0, bl0);
                        candle_box(&mut o, x, y, z, 0.38, 0.62, 0.42, 0.62, 0.38, 0.62, t0, 0.85, sl0, bl0);
                        candle_box(&mut o, x, y, z, 0.38, 0.62, 0.62, 0.62, 0.38, 0.62, t2, 1.0, sl0, bl0);
                        continue;
                    }

                    if t >= torch_id && is_torch(t) {
                        if o.v + 20 > o.vcap || o.f + 10 > o.fcap { return -1; }
                        torch_mesh(&mut o, &ctx, x, y, z, wx, wz, t);
                        continue;
                    }

                    let water_top = is_water && get_b(&ctx, wx, y + 1, wz) != water_id;
                    for f in 0..6usize {
                        let n = FACE_N[f];
                        let nbid = get_b(&ctx, wx + n[0], y + n[1], wz + n[2]);
                        if is_water { if nbid != 0 { continue; } }
                        else if is_opaque(nbid) { continue; }
                        else if t == glass_id && nbid == glass_id { continue; }

                        let cap_ok = if is_water { w.v + 4 <= w.vcap && w.f + 1 <= w.fcap } else { o.v + 4 <= o.vcap && o.f + 1 <= o.fcap };
                        if !cap_ok { return -1; }
                        let (u0, v0, u1, v1) = uv_rect(t, f);
                        let vi = if is_water { w.v } else { o.v };
                        let axis = FACE_AXIS[f];
                        let t1 = (axis + 1) % 3;
                        let t2 = (axis + 2) % 3;
                        let bnx = wx + n[0]; let bny = y + n[1]; let bnz = wz + n[2];
                        let mut aol = [3i32; 4];
                        for k in 0..4usize {
                            let cc = FACES[f][k];
                            let mut vy = y as f64 + cc[1] as f64;
                            if is_water && cc[1] == 1 && water_top { vy = y as f64 + 0.875; }
                            let px = x as f64 + cc[0] as f64;
                            let pz = z as f64 + cc[2] as f64;
                            let tu = if FACE_U[f][k][0] != 0 { u1 } else { u0 };
                            let tv = if FACE_U[f][k][1] != 0 { v1 } else { v0 };
                            if is_water {
                                let lv = get_l(&ctx, bnx, bny, bnz) as i32;
                                let slv = lc(lv >> 4);
                                let blv = lc(lv & 15);
                                let sh = if t == glow_id { 1.0 } else { FACE_S[f] * jit };
                                if is_water { vert!(&mut w, px, vy, pz, sh, slv, blv, tu, tv); } else { vert!(&mut o, px, vy, pz, sh, slv, blv, tu, tv); }
                            } else {
                                let mut o1 = [bnx, bny, bnz];
                                let mut o2 = [bnx, bny, bnz];
                                let mut o3 = [bnx, bny, bnz];
                                let cc_t1 = cc[t1];
                                let cc_t2 = cc[t2];
                                let d1 = if cc_t1 != 0 { 1 } else { -1 };
                                let d2 = if cc_t2 != 0 { 1 } else { -1 };
                                o1[t1] += d1; o2[t2] += d2; o3[t1] += d1; o3[t2] += d2;
                                let s1 = is_opaque(get_b(&ctx, o1[0], o1[1], o1[2])) as i32;
                                let s2 = is_opaque(get_b(&ctx, o2[0], o2[1], o2[2])) as i32;
                                let s3 = is_opaque(get_b(&ctx, o3[0], o3[1], o3[2])) as i32;
                                let l = if s1 != 0 && s2 != 0 { 0 } else { 3 - (s1 + s2 + s3) };
                                aol[k] = l;
                                let ao = AO_CURVE[l as usize];
                                let (a, b) = vert_light(&ctx, bnx, bny, bnz, &[o1, o2, o3]);
                                let sh = if t == glow_id { 1.0 } else { FACE_S[f] * ao * jit };
                                if is_water { vert!(&mut w, px, vy, pz, sh, a, b, tu, tv); } else { vert!(&mut o, px, vy, pz, sh, a, b, tu, tv); }
                            }
                        }
                        let m: &mut MeshOut = if is_water { &mut w } else { &mut o };
                        if aol[0] + aol[2] > aol[1] + aol[3] {
                            quad6!(m, vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
                        } else {
                            quad6!(m, vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
                        }
                    }
                }
            }
            y += 1;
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
