// 世界生成：heightAt / biomeAt / treeAt / gen_terrain（与 worldgen.js 等价）
use crate::*;
use crate::noise::*;

pub const PLAINS: i32 = 0;
pub const SNOW_B: i32 = 1;
pub const SWAMP: i32 = 2;
pub const JUNGLE: i32 = 3;

// JS Math.round：半值向 +∞ 取整（与 Rust f64::round 的半值远离零不同）
#[inline]
fn js_round(x: f64) -> f64 { (x + 0.5).floor() }

#[no_mangle]
pub extern "C" fn biome_at(x: i32, z: i32) -> i32 {
    let xf = x as f64;
    let zf = z as f64;
    let t = fbm(xf * 0.0011 + 3000.0, zf * 0.0011, 2, seed() ^ 0x1eaf);
    let m = fbm(xf * 0.0014 - 3000.0, zf * 0.0014, 2, seed() ^ 0x30a5);
    if t < -0.26 { return SNOW_B; }
    if t > 0.2 && m > 0.02 { return JUNGLE; }
    if m > 0.24 && t >= -0.26 && t <= 0.2 { return SWAMP; }
    PLAINS
}

#[no_mangle]
pub extern "C" fn height_at(x: i32, z: i32) -> i32 {
    let xf = x as f64;
    let zf = z as f64;
    let sea = sea();
    let e = fbm(xf * 0.004, zf * 0.004, 4, seed());
    let d = fbm(xf * 0.022 + 999.0, zf * 0.022, 2, seed() ^ 0x9e37);
    let mut h = 36.0 + e.signum() * e.abs().powf(1.2) * 13.0 + d * 2.5;
    // 局部大山丘
    let m = fbm(xf * 0.0028 + 500.0, zf * 0.0028, 2, seed() ^ 0x5151);
    if m > 0.16 { h += (m - 0.16) * 62.0; }
    // 壮观山脉链
    let m_mask = fbm(xf * 0.0009 + 9100.0, zf * 0.0009, 2, seed() ^ 0x4d63);
    if m_mask > 0.15 {
        let ridge = 1.0 - fbm(xf * 0.006 + 555.0, zf * 0.006, 3, seed() ^ 0x7331).abs();
        h += ridge.powf(1.7) * (m_mask - 0.15) * 520.0;
    }
    // 河流
    let riv = fbm(xf * 0.0013 + 7777.0, zf * 0.0013 - 7777.0, 2, seed() ^ 0x5177);
    let rf = ((0.045 - riv.abs()) / 0.045).clamp(0.0, 1.0);
    if rf > 0.0 && h > (sea - 3) as f64 {
        h = h * (1.0 - rf) + h.min((sea - 2) as f64) * rf;
    }
    // 群系调整
    let bio = biome_at(x, z);
    if bio == SWAMP {
        h = js_round((h - (sea + 1) as f64) * 0.22) + (sea + 1) as f64;
        if vnoise(xf * 0.07, zf * 0.07, seed() ^ 0xb105) < -0.52 { h = (sea - 1) as f64; }
    } else if bio == JUNGLE {
        h += 2.0;
    }
    h = h.min(470.0).max(2.0);
    h.floor() as i32
}

#[no_mangle]
pub extern "C" fn tree_at(x: i32, z: i32) -> i32 {
    let r = hash2(x, z, seed() ^ 0x51ab);
    let bio = biome_at(x, z);
    let density = if bio == JUNGLE { 0.02 } else if bio == SWAMP { 0.013 } else if bio == SNOW_B { 0.004 } else { 0.009 };
    if r >= density { return 0; }
    let th0 = height_at(x, z);
    if th0 <= sea() + 2 || th0 > 90 { return 0; }
    if bio == JUNGLE { 8 + ((r * 10000.0) as i32) % 4 } else { 5 + ((r * 10000.0) as i32) % 3 }
}

/// 生成地形 + 植被 + 树木 → GEN 缓冲（结构盖章仍由 JS 完成）
#[no_mangle]
pub extern "C" fn gen_terrain(cx: i32, cz: i32) {
    let h_total = H as i32;
    unsafe {
        let data = core::slice::from_raw_parts_mut(mem_u8(OFF_GEN) as *mut u16, DATA_CELLS);
        data.fill(0); // GEN 复用：必须清零——地形只写非空格，不清零会把上一区块的方块泄漏进本区块空气格
        // 方块 ID（init 传入顺序，见 mesher.rs 顶部注释）
        let (air, grass, dirt, stone, log, leaves, water, sand, bedrock) =
            (id(0), id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8));
        let (stone_bricks, sandstone, coal_ore, iron_ore, diamond_ore) =
            (id(15), id(16), id(17), id(18), id(19));
        let (gold_ore, copper_ore, emerald_ore) = (id(38), id(39), id(40)); // 块 ID 49/50/51（kernel IDS_REAL 追加段）
        let (tall_grass, dandelion, poppy, snow, grass_swamp, grass_jungle, ice) =
            (id(20), id(21), id(22), id(24), id(25), id(26), id(27));
        // Day8 世界生成新块（GEN_IDS 内核索引 42-47，见 blocktables.ts GEN_IDS.push）
        let sugar_cane = id(42); // SUGAR_CANE(184)
        let pumpkin = id(43);    // PUMPKIN(40)
        let (allium, cornflower, azure_bluet, oxeye_daisy) = (id(44), id(45), id(46), id(47)); // 240-243
        // R9-A：MELON 补登记为索引 56（旧代码 id(48) 实际是 SNOW_LAYER(246)，WASM 丛林西瓜会变雪片）
        let melon = id(56);      // MELON(189)
        let redstone_ore = id(57); // REDSTONE_ORE(102)
        let sd = seed();
        let sea = sea() as i32;

        // 高度缓存 18×18（含 ±1 边缘）
        let mut hg = [0i16; 18 * 18];
        for dz in -1i32..=16 { for dx in -1i32..=16 {
            hg[(dx + 1) as usize + (dz + 1) as usize * 18] = height_at(cx * 16 + dx, cz * 16 + dz) as i16;
        } }
        let h2 = |x: i32, z: i32| -> i32 { hg[(x + 1) as usize + (z + 1) as usize * 18] as i32 };
        let bidx = |x: i32, y: i32, z: i32| -> usize { (x + z * 16 + y * 256) as usize };

        for lz in 0..16 { for lx in 0..16 {
            let x = cx * 16 + lx;
            let z = cz * 16 + lz;
            let h = h2(lx, lz);
            let bio = biome_at(x, z);
            let beach = h >= sea - 1 && h <= sea + 1 && bio != SWAMP;
            let slope = (h2(lx + 1, lz) - h).abs().max((h2(lx - 1, lz) - h).abs())
                .max((h2(lx, lz + 1) - h).abs()).max((h2(lx, lz - 1) - h).abs());
            for y in 0..h_total {
                let mut t = 0i32;
                if y == 0 { t = bedrock; }
                else if y < h - 2 {
                    t = stone;
                    if y > 3 && y < h - 4 {
                        if hash2(x + y * 57, z + y * 131, sd ^ 0xa11) < 0.012 { t = coal_ore; }
                        else if y < 30 && hash2(x + y * 91, z + y * 47, sd ^ 0xfe7) < 0.009 { t = iron_ore; }
                        else if y < 14 && hash2(x + y * 23, z + y * 69, sd ^ 0xd1a) < 0.004 { t = diamond_ore; }
                        // 新增矿石（与 worldgen.ts else-if 链顺序一致：前三分支不动，历史输出逐位一致）
                        else if y < 20 && hash2(x + y * 37, z + y * 89, sd ^ 0x60d7) < 0.0035 { t = gold_ore; }
                        else if y < 52 && hash2(x + y * 73, z + y * 29, sd ^ 0xc0de) < 0.011 { t = copper_ore; }
                        else if h >= 96 && y > h - 40 && hash2(x + y * 19, z + y * 53, sd ^ 0x3e3d) < 0.002 { t = emerald_ore; }
                        // R9-A 红石矿石：与 worldgen.ts 链尾分支同盐同阈值（y<16）
                        else if y < 16 && hash2(x + y * 43, z + y * 71, sd ^ 0x7ed5) < 0.012 { t = redstone_ore; }
                    }
                }
                else if y < h { t = if beach { sand } else { dirt }; }
                else if y == h {
                    if h >= 140 { t = snow; }
                    else if h >= 96 { t = stone; }
                    else if h < sea || beach { t = sand; }
                    else if bio == SNOW_B { t = snow; }
                    else if bio == SWAMP { t = if slope >= 3 { dirt } else { grass_swamp }; }
                    else if bio == JUNGLE {
                        t = if slope >= 5 { stone } else if slope >= 3 { dirt } else { grass_jungle };
                    }
                    else { t = if slope >= 5 { stone } else if slope >= 3 { dirt } else { grass }; }
                }
                else if y <= sea { t = if bio == SNOW_B && y == sea { ice } else { water }; }
                if t != 0 { data[bidx(lx, y, lz)] = t as u16; }
            }
            // 植被（矮草/蒲公英/玫瑰 + Day8 染料花；与 worldgen.ts 植被段逐式一致）
            let surface = data[bidx(lx, h, lz)] as i32;
            if bio != SNOW_B && (surface == grass || surface == grass_swamp || surface == grass_jungle) && tree_at(x, z) == 0 {
                let dense = if bio == JUNGLE { 0.2 } else if bio == SWAMP { 0.15 } else { 0.09 };
                let r = hash2(x, z, sd ^ 0x77aa);
                if r < dense {
                    data[bidx(lx, h + 1, lz)] = tall_grass as u16;
                } else if r < dense + 0.009 {
                    // 花带（0.9%）：非丛林 6 种花切分（盐 0xf70a；蒲公英 32% 最多，
                    // 虞美人 24%，绛紫/矢车菊/淡灰两白花各 12%/10%/10%）——官方 w/Flower 口径。
                    data[bidx(lx, h + 1, lz)] = (if bio == JUNGLE { dandelion } else {
                        let fr = hash2(x, z, sd ^ 0xf70a);
                        if fr < 0.32 { dandelion } else if fr < 0.56 { poppy } else if fr < 0.68 { allium }
                        else if fr < 0.80 { cornflower } else if fr < 0.90 { azure_bluet } else { oxeye_daisy }
                    }) as u16;
                }
            }
            // 甘蔗（官方 Sugar Cane：沙/草支撑 + 支撑层水平 4 邻有水；高度 2(11/18)/3(5/18)/4(2/18)；
            // eligible 列概率 0.12）——与 worldgen.ts 甘蔗段逐式一致（盐 0xca1e/0xca1f）。
            if (surface == sand || surface == grass || surface == grass_swamp || surface == grass_jungle)
                && data[bidx(lx, h + 1, lz)] == 0 && h <= sea && h + 5 < h_total && hash2(x, z, sd ^ 0xca1e) < 0.12 {
                let adj_water = h2(lx + 1, lz) < h || h2(lx - 1, lz) < h || h2(lx, lz + 1) < h || h2(lx, lz - 1) < h;
                if adj_water {
                    let hh = hash2(x, z, sd ^ 0xca1f);
                    let hgt: i32 = if hh < 11.0 / 18.0 { 2 } else if hh < 16.0 / 18.0 { 3 } else { 4 };
                    for i in 1..=hgt { data[bidx(lx, h + i, lz)] = sugar_cane as u16; }
                }
            }
            // 野生南瓜（官方 Pumpkin：草方块随机 patch，每区块 1/300 → 列概率 0.00015；仅空草面）。
            if hash2(x, z, sd ^ 0xc0f1) < 0.00015
                && (surface == grass || surface == grass_swamp || surface == grass_jungle)
                && data[bidx(lx, h + 1, lz)] == 0 && h + 1 < h_total {
                data[bidx(lx, h + 1, lz)] = pumpkin as u16;
            }
            // 野生西瓜（官方 Melon 仅 jungle 生成；其余群系不生成 = 官方边界）。
            if bio == JUNGLE && surface == grass_jungle
                && data[bidx(lx, h + 1, lz)] == 0 && h + 1 < h_total && hash2(x, z, sd ^ 0xc0f2) < 0.0005 {
                data[bidx(lx, h + 1, lz)] = melon as u16;
            }
        } }
        // 树木（±3 边缘扫描，树冠跨区块确定性生成）
        let mut set = |data: &mut [u16], wx: i32, wy: i32, wz: i32, t: i32, only_air: bool| {
            if (wx >> 4) != cx || (wz >> 4) != cz || wy < 0 || wy >= h_total { return; }
            let i = bidx(wx & 15, wy, wz & 15);
            if only_air && data[i] != 0 { return; }
            data[i] = t as u16;
        };
        for tz in (cz * 16 - 3)..(cz * 16 + 19) { for tx in (cx * 16 - 3)..(cx * 16 + 19) {
            let th = tree_at(tx, tz);
            if th == 0 { continue; }
            let hh = height_at(tx, tz);
            set(data, tx, hh, tz, dirt, false);
            for i in 1..=th { set(data, tx, hh + i, tz, log, false); }
            for dy in (th - 3)..=(th + 1) {
                let r: i32 = if dy <= th - 1 { 2 } else { 1 };
                for dx in -r..=r { for dz in -r..=r {
                    if dx == 0 && dz == 0 && dy <= th { continue; }
                    if dy == th + 1 && dx.abs() + dz.abs() > 1 { continue; }
                    if dx.abs() == r && dz.abs() == r && r == 2 && hash2(tx + dx, tz + dz + dy * 31, sd) < 0.5 { continue; }
                    set(data, tx + dx, hh + dy, tz + dz, leaves, true);
                } }
            }
        } }
        // 青金石矿脉（官方 Lapis Lazuli Ore；与 worldgen.ts stampLapisVeins 逐式一致）
        // 官方：每区块 2 次三角批次（Y −32..32 峰值 0）+ 4 次均匀批次（Y −64..64），大小 0-10。
        // 映射：官方 Y=0 → 本项目 y=28，128 格高度带压缩到 y 4..52（三角 16..39 / 均匀 4..52）。
        // 起点：哈希锚定在尝试所属区块内；随机游走 size 步（先落子再走 ±1），只替换石头；
        // 落子仅写本区块格子。跨区块一致性：扫描 3×3 邻域区块的尝试（游走 ≤10 步）。
        // 盐 0x1a51..0x1a57 与 JS 完全相同，哈希走同一个 hash2。
        let lapis_ore = id(41); // GEN_IDS 索引 41 = LAPIS_ORE(105)（worldgen.ts 模块作用域追加）
        for acz in (cz - 1)..=(cz + 1) { for acx in (cx - 1)..=(cx + 1) {
            for k in 0..6i32 {
                let size = (hash2(acx * 6 + k, acz * 6 - k, sd ^ 0x1a51) * 11.0).floor() as i32;
                if size == 0 { continue; }
                let lx = (hash2(acx + k * 131, acz + k * 37, sd ^ 0x1a52) * 16.0).floor() as i32;
                let lz = (hash2(acx + k * 53, acz + k * 71, sd ^ 0x1a53) * 16.0).floor() as i32;
                let yh = hash2(acx * 3 + k, acz * 3 - k, sd ^ 0x1a54);
                let ly = if k < 2 {
                    16 + (yh * 12.0).floor() as i32 + (hash2(acx * 5 + k, acz * 5 - k, sd ^ 0x1a55) * 12.0).floor() as i32
                } else {
                    4 + (yh * 49.0).floor() as i32
                };
                let mut wx = acx * 16 + lx;
                let mut wz = acz * 16 + lz;
                let mut wy = ly;
                for s in 0..size {
                    if (wx >> 4) == cx && (wz >> 4) == cz && wy >= 1 && wy < h_total {
                        let i = bidx(wx & 15, wy, wz & 15);
                        if data[i] == stone as u16 { data[i] = lapis_ore as u16; }
                    }
                    let axis = (hash2(s * 7 + acx, s * 13 + acz + k, sd ^ 0x1a56) * 3.0).floor() as i32;
                    let dir = if hash2(s * 17 + acz, s * 19 + acx - k, sd ^ 0x1a57) < 0.5 { -1 } else { 1 };
                    if axis == 0 { wx += dir; } else if axis == 1 { wy += dir; } else { wz += dir; }
                }
            }
        } }
        let _ = (stone_bricks, sandstone); // 预留：后续结构若下沉到 Rust
    }
}
