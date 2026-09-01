// 体素光照：天空光 + 方块光洪水填充（与 lighting.js 逐步等价）
// rdata 由 JS 装配进 wasm 内存；本模块负责 天空光种子 / 方块光种子+光源列表 / BFS
use crate::*;

pub const MAX_EMIT: usize = 4096;
const RC: usize = RW * RW;

#[inline]
fn light_blocks(t: u8) -> bool { unsafe { LBLOCKS[t as usize] != 0 } }
#[inline]
fn light_extra(t: u8) -> i32 { unsafe { LEXTRA[t as usize] as i32 } }
#[inline]
fn emission(t: u8) -> u8 { unsafe { EMISSION[t as usize] } }

/// 返回光源数量；光源条目 20 字节：chunkIdx(u32) t(u32) x(f32) y(f32) z(f32)
#[no_mangle]
pub extern "C" fn relight(cx: i32, cz: i32, hmax: i32) -> i32 {
    unsafe {
        let total = (hmax as usize) * RC;
        let rdata = core::slice::from_raw_parts_mut(mem_u8(OFF_RDATA), RW * RW * H);
        let rsky = core::slice::from_raw_parts_mut(mem_u8(OFF_RSKY), RW * RW * H);
        let rblk = core::slice::from_raw_parts_mut(mem_u8(OFF_RBLK), RW * RW * H);
        let rqueue = core::slice::from_raw_parts_mut(mem_u8(OFF_RQUEUE) as *mut i32, 1 << 22);

        rsky[..total].fill(0);
        rblk[..total].fill(0);

        // 天空光种子：每列自上而下（与 JS 相同的写序与 break 条件）
        for z in 0..RW { for x in 0..RW {
            let mut l = 15i32;
            let mut y = hmax - 1;
            while y >= 0 {
                let t = rdata[x + z * RW + y as usize * RC];
                if light_blocks(t) { break; }
                l -= light_extra(t);
                if l <= 0 { break; }
                rsky[x + z * RW + y as usize * RC] = l as u8;
                y -= 1;
            }
        } }

        // 方块光种子 + 光源世界坐标（供火苗动画与动态点光）
        let ox = (cx * 16 - 16) as f64;
        let oz = (cz * 16 - 16) as f64;
        let mut emit_n = 0usize;
        let emit = mem_u8(OFF_EMIT);
        for i in 0..total {
            let e = emission(rdata[i]);
            if e == 0 { continue; }
            rblk[i] = e;
            let y = i / RC;
            let rem = i - y * RC;
            let x = rem % RW;
            let z = rem / RW;
            if emit_n < MAX_EMIT {
                let b = emit.add(emit_n * 20);
                *(b as *mut u32) = ((x / 16) + (z / 16) * 3) as u32;
                *(b.add(4) as *mut u32) = rdata[i] as u32;
                *(b.add(8) as *mut f32) = (ox + x as f64 + 0.5) as f32;
                *(b.add(12) as *mut f32) = (y as f64 + 0.5) as f32;
                *(b.add(16) as *mut f32) = (oz + z as f64 + 0.5) as f32;
                emit_n += 1;
            }
        }

        // BFS 传播（先天空光后台块光，逐通道重建队列）
        for channel in 0..2 {
            let buf: &mut [u8] = if channel == 0 { rsky } else { rblk };
            let mut q2h = 0usize;
            let mut q2t = 0usize;
            for i in 0..total {
                if buf[i] > 0 { rqueue[q2t] = i as i32; q2t += 1; }
            }
            while q2h < q2t {
                let i = rqueue[q2h] as usize;
                q2h += 1;
                let l = buf[i] as i32;
                if l <= 1 { continue; }
                let y = (i / RC) as i32;
                let rem = i - y as usize * RC;
                let x = (rem % RW) as i32;
                let z = (rem / RW) as i32;
                for d in 0..6 {
                    let (nx, ny, nz) = match d {
                        0 => (x + 1, y, z), 1 => (x - 1, y, z),
                        2 => (x, y + 1, z), 3 => (x, y - 1, z),
                        4 => (x, y, z + 1), _ => (x, y, z - 1),
                    };
                    if nx < 0 || nx >= RW as i32 || nz < 0 || nz >= RW as i32 || ny < 0 || ny >= hmax { continue; }
                    let ni = nx as usize + nz as usize * RW + ny as usize * RC;
                    let t = rdata[ni];
                    if light_blocks(t) { continue; }
                    let nl = l - 1 - light_extra(t);
                    if nl > buf[ni] as i32 {
                        buf[ni] = nl as u8;
                        if q2t < rqueue.len() { rqueue[q2t] = ni as i32; q2t += 1; }
                    }
                }
            }
        }
        emit_n as i32
    }
}
