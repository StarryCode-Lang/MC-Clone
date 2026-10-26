// mcvoxel — 我的世界网页版体素内核（Rust→WASM）
// 移植范围：noise / heightAt·biomeAt·treeAt / gen_terrain / relight BFS / mesher
// 与 JS 实现保持逐步等价（parity 由 autotest + parity 检查守护）
pub mod noise;
pub mod worldgen;
pub mod lighting;
pub mod mesher;

pub const H: usize = 512;          // 世界高度
pub const CHUNK: usize = 16;
pub const RW: usize = 48;          // 3x3 区块光照区域宽
pub const RC: usize = RW * RW;     // 一层数据量 2304
pub const DATA_SZ: usize = CHUNK * CHUNK * H; // 131072

// —— 线性内存布局（JS 通过 offsets() 读取）——
pub const OFF_DATA: usize = 0;                       // 9 × 区块数据（3×3 邻域）
pub const OFF_LIGHT: usize = OFF_DATA + 9 * DATA_SZ; // 9 × 区块光照
pub const OFF_RDATA: usize = OFF_LIGHT + 9 * DATA_SZ;
pub const OFF_RSKY: usize = OFF_RDATA + RW * RW * H;
pub const OFF_RBLK: usize = OFF_RSKY + RW * RW * H;
pub const OFF_RQUEUE: usize = OFF_RBLK + RW * RW * H; // 2 × (1<<21) × i32（prop/removal 双半区；relight 用整段作单队列）
pub const OFF_GEN: usize = OFF_RQUEUE + 2 * (1 << 21) * 4;
pub const OFF_OPOS: usize = OFF_GEN + DATA_SZ;
pub const OFF_OSHADE: usize = OFF_OPOS + mesher::MAX_VO * 12;
pub const OFF_OSKYL: usize = OFF_OSHADE + mesher::MAX_VO * 4;
pub const OFF_OBLOCKL: usize = OFF_OSKYL + mesher::MAX_VO * 4;
pub const OFF_OUV: usize = OFF_OBLOCKL + mesher::MAX_VO * 4;
pub const OFF_OIND: usize = OFF_OUV + mesher::MAX_VO * 8;
pub const OFF_WPOS: usize = OFF_OIND + mesher::MAX_FO * 24;
pub const OFF_WSHADE: usize = OFF_WPOS + mesher::MAX_VW * 12;
pub const OFF_WSKYL: usize = OFF_WSHADE + mesher::MAX_VW * 4;
pub const OFF_WBLOCKL: usize = OFF_WSKYL + mesher::MAX_VW * 4;
pub const OFF_WUV: usize = OFF_WBLOCKL + mesher::MAX_VW * 4;
pub const OFF_WIND: usize = OFF_WUV + mesher::MAX_VW * 8;
pub const OFF_COUNTS: usize = OFF_WIND + mesher::MAX_FW * 24;
pub const OFF_EMIT: usize = OFF_COUNTS + 16;
pub const EMITTER_STRIDE: usize = 20;
pub const ABI_VERSION: i32 = 2;
pub const OFF_OFFTAB: usize = OFF_EMIT + lighting::MAX_EMIT * EMITTER_STRIDE;

pub const TOTAL: usize = OFF_OFFTAB + 32 * 4;

pub static mut MEM: [u8; TOTAL] = [0u8; TOTAL];

#[no_mangle]
pub extern "C" fn abi_version() -> i32 { ABI_VERSION }

#[inline(never)]
pub unsafe fn mem_u8(off: usize) -> *mut u8 {
    (MEM.as_mut_ptr() as usize + off) as *mut u8
}

// —— 初始化表（JS 传入）——
pub static mut FLAGS: [u32; 256] = [0; 256]; // bit0 OPAQUE bit1 PLANT bit2 TORCH bit3 GLOW bit4 WATER bit5 GLASS bit6 CANDLE bit7 LEAVES
pub static mut UVT: [f32; 256 * 6 * 4] = [0.0; 256 * 6 * 4]; // 每方块每面 [u0,v0,u1,v1]
pub static mut LBLOCKS: [u8; 256] = [0; 256];
pub static mut LEXTRA: [u8; 256] = [0; 256];
pub static mut EMISSION: [u8; 256] = [0; 256];
pub static mut LC_T: [f32; 16] = [0.0; 16];
pub static mut IDS: [i32; 64] = [0; 64];
pub static mut SEED: i32 = 1337;
pub static mut SEA: i32 = 34;

const F_OPAQUE: u32 = 1;
const F_PLANT: u32 = 2;
const F_TORCH: u32 = 4;
const F_GLOW: u32 = 8;
const F_WATER: u32 = 16;
const F_GLASS: u32 = 32;
const F_CANDLE: u32 = 64;

#[inline] pub fn flags(t: u8) -> u32 { unsafe { FLAGS[t as usize] } }
#[inline] pub fn is_opaque(t: u8) -> bool { flags(t) & F_OPAQUE != 0 }
#[inline] pub fn is_plant(t: u8) -> bool { flags(t) & F_PLANT != 0 }
#[inline] pub fn is_torch(t: u8) -> bool { flags(t) & F_TORCH != 0 }
#[inline] pub fn is_glow(t: u8) -> bool { flags(t) & F_GLOW != 0 }
#[inline] pub fn is_water(t: u8) -> bool { flags(t) & F_WATER != 0 }
#[inline] pub fn is_glass(t: u8) -> bool { flags(t) & F_GLASS != 0 }
#[inline] pub fn is_candle(t: u8) -> bool { flags(t) & F_CANDLE != 0 }
#[inline] pub fn id(n: usize) -> i32 { unsafe { IDS[n] } }
#[inline] pub fn sea() -> i32 { unsafe { SEA } }
#[inline] pub fn seed() -> i32 { unsafe { SEED } }

#[no_mangle]
pub extern "C" fn offsets() -> *const i32 {
    unsafe {
        // 返回绝对线性内存地址（MEM 未必从地址 0 开始；JS 视图必须用绝对地址）
        let base = MEM.as_mut_ptr() as usize;
        let tab = [OFF_DATA as i32, OFF_LIGHT as i32, OFF_RDATA as i32, OFF_RSKY as i32,
            OFF_RBLK as i32, OFF_RQUEUE as i32, OFF_GEN as i32,
            OFF_OPOS as i32, OFF_OSHADE as i32, OFF_OSKYL as i32, OFF_OBLOCKL as i32, OFF_OUV as i32, OFF_OIND as i32,
            OFF_WPOS as i32, OFF_WSHADE as i32, OFF_WSKYL as i32, OFF_WBLOCKL as i32, OFF_WUV as i32, OFF_WIND as i32,
            OFF_COUNTS as i32, OFF_EMIT as i32, lighting::MAX_EMIT as i32];
        let dst = mem_u8(OFF_OFFTAB) as *mut i32;
        for (k, v) in tab.iter().enumerate() {
            // 最后一项是 MAX_EMIT（容量，非地址）：不加基址
            *dst.add(k) = if k + 1 == tab.len() { *v } else { (*v as usize + base) as i32 };
        }
        dst as *const i32
    }
}

/// JS 初始化：种子/海平面 + 方块表
/// ids 顺序: [AIR,GRASS,DIRT,STONE,LOG,LEAVES,WATER,SAND,BEDROCK,PLANKS,COBBLE,GLASS,GLOWSTONE,
///           STONE_BRICKS,SANDSTONE,COAL_ORE,IRON_ORE,DIAMOND_ORE,TALL_GRASS,DANDELION,POPPY,
///           CANDLE,SNOW,GRASS_SWAMP,GRASS_JUNGLE,ICE,WHEAT,CHEST,MOSS_COBBLE,IRON_BLOCK,
///           GOLD_BLOCK,DIAMOND_BLOCK,QUARTZ,OBSIDIAN,BOOKSHELF,TORCH,
///           37..40 = GOLD_ORE(49)/COPPER_ORE(50)/EMERALD_ORE(51)（worldgen.rs 矿石分支）,
///           41 = LAPIS_ORE(105)（worldgen.rs 青金石矿脉分支；worldgen.ts 模块作用域追加进 GEN_IDS）]
#[no_mangle]
pub extern "C" fn init(seed: i32, sea_lvl: i32, ids_ptr: *const i32, ids_len: i32,
                       flags_ptr: *const u32, uv_ptr: *const f32,
                       lb_ptr: *const u8, le_ptr: *const u8, em_ptr: *const u8, lc_ptr: *const f32) {
    unsafe {
        SEED = seed; SEA = sea_lvl;
        for k in 0..ids_len as usize { IDS[k] = *ids_ptr.add(k); }
        FLAGS = core::array::from_fn(|_| 0);
        for k in 0..256 { FLAGS[k] = *flags_ptr.add(k); }
        for k in 0..256 * 6 * 4 { UVT[k] = *uv_ptr.add(k); }
        for k in 0..256 { LBLOCKS[k] = *lb_ptr.add(k); LEXTRA[k] = *le_ptr.add(k); EMISSION[k] = *em_ptr.add(k); }
        for k in 0..16 { LC_T[k] = *lc_ptr.add(k); }
    }
}
