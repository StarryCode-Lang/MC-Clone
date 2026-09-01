// 噪声：与 JS (noise.js) 逐位等价
// Math.imul = i32 wrapping_mul；h >>> n = 32 位逻辑右移
#[inline]
pub fn hash2(x: i32, z: i32, s: i32) -> f64 {
    let mut h = x.wrapping_mul(0x27d4eb2du32 as i32) ^ z.wrapping_mul(0x165667b1u32 as i32) ^ s;
    h = (h ^ ((h as u32) >> 15) as i32).wrapping_mul(0x85ebca6bu32 as i32);
    h ^= ((h as u32) >> 13) as i32;
    h = h.wrapping_mul(0xc2b2ae35u32 as i32);
    h ^= ((h as u32) >> 16) as i32;
    ((h as u32) as f64) / 4294967296.0
}

#[inline]
pub fn mulberry32_next(a: &mut i32) -> f64 {
    // JS: a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    // t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    *a = a.wrapping_add(0x6D2B79F5u32 as i32);
    let t0 = (*a ^ ((*a as u32) >> 15) as i32).wrapping_mul(1 | *a);
    let t1 = (t0 ^ ((t0 as u32) >> 7) as i32).wrapping_mul(61 | t0) ^ t0;
    ((t1 ^ ((t1 as u32) >> 14) as i32) as u32) as f64 / 4294967296.0
}

#[inline]
fn fade(t: f64) -> f64 { t * t * t * (t * (t * 6.0 - 15.0) + 10.0) }

pub fn vnoise(x: f64, z: f64, s: i32) -> f64 {
    let xi = x.floor();
    let zi = z.floor();
    let xf = x - xi;
    let zf = z - zi;
    let u = fade(xf);
    let v = fade(zf);
    let a = hash2(xi as i32, zi as i32, s);
    let b = hash2(xi as i32 + 1, zi as i32, s);
    let c = hash2(xi as i32, zi as i32 + 1, s);
    let d = hash2(xi as i32 + 1, zi as i32 + 1, s);
    (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2.0 - 1.0
}

pub fn fbm(mut x: f64, mut z: f64, oct: i32, s: i32) -> f64 {
    let mut sum = 0.0f64;
    let mut amp = 1.0f64;
    let mut tot = 0.0f64;
    for i in 0..oct {
        sum += vnoise(x, z, s.wrapping_add(i.wrapping_mul(1013))) * amp;
        tot += amp;
        amp *= 0.5;
        x *= 2.0;
        z *= 2.0;
    }
    sum / tot
}
