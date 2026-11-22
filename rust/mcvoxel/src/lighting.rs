// 体素光照：天空光 + 方块光洪水填充（与 lighting.js 逐步等价）
// rdata 由 JS 装配进 wasm 内存；本模块负责 天空光种子 / 方块光种子+光源列表 / BFS
use crate::*;

pub const MAX_EMIT: usize = 4096;
const RC: usize = RW * RW;

// —— 队列峰值插桩（内存布局调参用；queue_peak 返回历史最大值，queue_peak_reset 清零）——
pub static mut Q_PEAK: u32 = 0;

#[no_mangle]
pub extern "C" fn queue_peak() -> i32 { unsafe { Q_PEAK as i32 } }
#[no_mangle]
pub extern "C" fn queue_peak_reset() { unsafe { Q_PEAK = 0; } }

#[inline]
fn q_note(v: usize) { unsafe { if (v as u32) > Q_PEAK { Q_PEAK = v as u32; } } }

// 第0波：rdata 为 u16 方块数据（u16 ID 全域索引内核表）
#[inline]
fn light_blocks(t: u16) -> bool { unsafe { LBLOCKS[t as usize] != 0 } }
#[inline]
fn light_extra(t: u16) -> i32 { unsafe { LEXTRA[t as usize] as i32 } }
#[inline]
fn emission(t: u16) -> u8 { unsafe { EMISSION[t as usize] } }

/// 增量光照：单个方块编辑后的局部 delta BFS（与全量 relight 结果等价，由差分测试守护）。
/// 前置：rdata 已按编辑后方块数据装配；rsky/rblk 已装入 3×3 区块当前光照。
/// 零堆分配（队列复用静态 rqueue：低半 prop，高半 removal 打包 idx|level<<21），
/// 避免任何内存增长导致 JS 侧 TypedArray 视图 detach。
/// 结构：编辑列重算 → [移除 BFS → 被触及列修复]×N → 传播 BFS。
#[no_mangle]
pub extern "C" fn delta_light(cx: i32, cz: i32, hmax: i32, wx: i32, wy: i32, wz: i32) -> i32 {
    unsafe {
        // 队列半区 1<<21（实测峰值 1.1M 见于全量 relight 的天空种子；delta 级联远小于此）。
        // 溢出防御：任何入队失败即放弃增量结果，内部退化为全量 relight（结果与全量重算逐位等价）。
        const QH: usize = 1 << 21;
        let mut ovf = false;
        let rdata = core::slice::from_raw_parts_mut(mem_u8(OFF_RDATA) as *mut u16, RW * RW * H);
        let rsky = core::slice::from_raw_parts_mut(mem_u8(OFF_RSKY), RW * RW * H);
        let rblk = core::slice::from_raw_parts_mut(mem_u8(OFF_RBLK), RW * RW * H);
        let rq = core::slice::from_raw_parts_mut(mem_u8(OFF_RQUEUE) as *mut u32, 2 << 21);
        let mut touch = [0u32; 72]; // 48×48 列位图
        let rx = (wx - cx * 16) as usize + 16;
        let rz = (wz - cz * 16) as usize + 16;
        let ci = rx + rz * RW + wy as usize * RC;
        let neighbor = |i: usize, d: usize| -> Option<usize> {
            let y = i / RC;
            let rem = i - y * RC;
            let x = rem % RW;
            let z = rem / RW;
            let (nx, ny, nz) = match d {
                0 => (x + 1, y, z), 1 => (x.wrapping_sub(1), y, z),
                2 => (x, y + 1, z), 3 => (x, y.wrapping_sub(1), z),
                4 => (x, y, z + 1), _ => (x, y, z.wrapping_sub(1)),
            };
            if nx >= RW || nz >= RW || ny >= hmax as usize { return None; } // 下溢变巨大值也被拦
            Some(nx + nz * RW + ny * RC)
        };
        for channel in 0..2 {
            let buf: &mut [u8] = if channel == 0 { rsky } else { rblk };
            // 队列布局：rq[0..QH) = prop(idx)，rq[QH..2QH) = removal(idx | level<<21)
            let (mut p_h, mut p_t) = (0usize, 0usize);
            let (mut r_h, mut r_t) = (0usize, 0usize);
            if channel == 1 {
                // 方块光：光源变化（荧石/蜡烛/火把的放置与破坏）。
                // 有发射体就必须入传播队（旧>新 时同时入移除队，否则邻格欠恢复）
                let new_emit = emission(rdata[ci]); // rdata 是编辑后数据
                let old = buf[ci];
                if old > new_emit { if r_t < QH { buf[ci] = new_emit; rq[QH + r_t] = (ci as u32) | ((old as u32) << 21); r_t += 1; } else { ovf = true; } }
                if new_emit > 0 { if p_t < QH { buf[ci] = new_emit; rq[p_t] = ci as u32; p_t += 1; } else { ovf = true; } }
            } else {
                // 天空光：重算编辑列的直接天光。遮挡/衰减归零段以下的旧直射光必须入移除队；
                // 编辑列标记 touched（清零段需修复通道整列重播，否则水面等残留旧值）
                let mut l = 15i32;
                let mut blocked = false;
                let mut y = hmax - 1;
                while y >= 0 {
                    let idx = rx + rz * RW + y as usize * RC;
                    let t = rdata[idx];
                    if light_blocks(t) { blocked = true; }
                    if blocked {
                        if buf[idx] > 0 { if r_t < QH { rq[QH + r_t] = (idx as u32) | ((buf[idx] as u32) << 21); r_t += 1; } else { ovf = true; } }
                        buf[idx] = 0;
                        touch[rx + rz * RW >> 5] |= 1 << ((rx + rz * RW) & 31);
                    } else {
                        l -= light_extra(t);
                        if l <= 0 {
                            blocked = true;
                            if buf[idx] > 0 { if r_t < QH { rq[QH + r_t] = (idx as u32) | ((buf[idx] as u32) << 21); r_t += 1; } else { ovf = true; } }
                            buf[idx] = 0;
                            touch[rx + rz * RW >> 5] |= 1 << ((rx + rz * RW) & 31);
                            y -= 1;
                            continue;
                        }
                        let nd = l as u8;
                        let old = buf[idx];
                        if old != nd {
                            if old > nd { if r_t < QH { rq[QH + r_t] = (idx as u32) | ((old as u32) << 21); r_t += 1; } else { ovf = true; } buf[idx] = 0; }
                            else { if p_t < QH { buf[idx] = nd; rq[p_t] = idx as u32; p_t += 1; } else { ovf = true; } }
                        }
                    }
                    y -= 1;
                }
            }
            // 编辑格的 6 邻居作为再传播种子（光照流入新开的洞）
            for d in 0..6 {
                if let Some(ni) = neighbor(ci, d) {
                    if buf[ni] > 0 { if p_t < QH { rq[p_t] = ni as u32; p_t += 1; } else { ovf = true; } }
                }
            }
            // 收敛循环：移除 BFS → 天空光被触及列修复（可能再产生移除）→ … → 传播
            // 移除总量单调递减，必然收敛；32 轮上限仅为防御（级联每轮外扩一列，远超实际需要）
            for _pass in 0..32 {
                // 移除 BFS（发射体格以自身发射值为下限，永不清零）
                while r_h < r_t {
                    let v = rq[QH + r_h]; r_h += 1;
                    let i = (v & 0x1FFFFF) as usize;
                    let l = (v >> 21) as u8;
                    for d in 0..6 {
                        let Some(ni) = neighbor(i, d) else { continue };
                        let nl = buf[ni];
                        if nl == 0 { continue; }
                        if (nl as i32) < l as i32 {
                            // 发射体下限仅用于方块光通道（天空通道发射体不发光，照常清零）
                            let em = if channel == 1 { emission(rdata[ni]) } else { 0 };
                            if em > 0 {
                                // 发射体：保留发射值，超出部分继续级联移除
                                buf[ni] = em;
                                if r_t < QH { rq[QH + r_t] = (ni as u32) | ((nl as u32) << 21); r_t += 1; } else { ovf = true; }
                            } else {
                                buf[ni] = 0;
                                let col = ni % RC;
                                touch[col >> 5] |= 1 << (col & 31);
                                if r_t < QH { rq[QH + r_t] = (ni as u32) | ((nl as u32) << 21); r_t += 1; } else { ovf = true; }
                            }
                        } else if p_t < QH {
                            rq[p_t] = ni as u32; p_t += 1;
                        } else { ovf = true; }
                    }
                }
                if channel != 0 { break; }
                // 被触及列修复（强收敛）：整列清零（旧直射+残留一并清除）→ 直射补种。
                // 只清遮挡段的弱化版本会留下开放段的陈旧直射值（差分实测过亮 1）
                let mut any_removal = false;
                for cw in 0..72 {
                    let mut bits = touch[cw];
                    while bits != 0 {
                        let bit = bits.trailing_zeros();
                        bits &= bits - 1;
                        let col = cw * 32 + bit as usize;
                        let x = col % RW;
                        let z = col / RW;
                        // 1) 整列清零并入移除队（依赖它的外部光照经边界规则入传播队）
                        for y in 0..hmax as usize {
                            let idx = x + z * RW + y * RC;
                            let v = buf[idx];
                            if v > 0 {
                                buf[idx] = 0;
                                if r_t < QH { rq[QH + r_t] = (idx as u32) | ((v as u32) << 21); r_t += 1; any_removal = true; } else { ovf = true; }
                            }
                        }
                        // 2) 直射补种（自顶向下，遇遮挡即止）
                        let mut l = 15i32;
                        let mut y = hmax as usize;
                        while y > 0 {
                            y -= 1;
                            let idx = x + z * RW + y * RC;
                            let t = rdata[idx];
                            if light_blocks(t) { break; }
                            l -= light_extra(t);
                            if l <= 0 { break; }
                            buf[idx] = l as u8;
                            if p_t < QH { rq[p_t] = idx as u32; p_t += 1; } else { ovf = true; }
                        }
                    }
                }
                for w in 0..72 { touch[w] = 0; }
                if !any_removal { break; }
            }
            // 传播 BFS：标准入队扩散（值更高才写入）
            let mut ph = 0usize;
            while ph < p_t {
                let i = rq[ph] as usize; ph += 1;
                let l = buf[i] as i32;
                if l <= 1 { continue; }
                for d in 0..6 {
                    let Some(ni) = neighbor(i, d) else { continue };
                    let t = rdata[ni];
                    if light_blocks(t) { continue; }
                    let nl = l - 1 - light_extra(t);
                    if nl > buf[ni] as i32 {
                        buf[ni] = nl as u8;
                        if p_t < QH { rq[p_t] = ni as u32; p_t += 1; } else { ovf = true; }
                    }
                }
            }
            q_note(p_t);
            q_note(r_t);
        }
        if ovf {
            // 队列溢出（极端级联，实测远未触及）：放弃增量结果，全量重算——输出与 relight 逐位等价
            return relight(cx, cz, hmax);
        }
        0
    }
}

/// 返回光源数量；光源条目 20 字节：chunkIdx(u32) t(u32) x(f32) y(f32) z(f32)
#[no_mangle]
pub extern "C" fn relight(cx: i32, cz: i32, hmax: i32) -> i32 {
    unsafe {
        let total = (hmax as usize) * RC;
        let rdata = core::slice::from_raw_parts_mut(mem_u8(OFF_RDATA) as *mut u16, RW * RW * H);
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
                let b = emit.add(emit_n * EMITTER_STRIDE);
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
            q_note(q2t);
        }
        emit_n as i32
    }
}
