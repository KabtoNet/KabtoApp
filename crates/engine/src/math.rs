//! The few matrix operations a transformer needs, written for four numbers at a time.
//! Every matrix is a flat slice, row after row.

/// Four floats: one SIMD register on WebAssembly and x86-64, written out because the compiler does not always see it. Elsewhere the compiler makes its own choice.
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod four {
    use core::arch::wasm32::*;
    #[derive(Clone, Copy)]
    pub struct F4(v128);
    impl F4 {
        #[inline(always)]
        pub fn splat(x: f32) -> Self {
            F4(f32x4_splat(x))
        }
        #[inline(always)]
        pub fn load(s: &[f32]) -> Self {
            assert!(s.len() >= 4);
            // SAFETY: the length was checked on the line above, and v128_load accepts any alignment.
            F4(unsafe { v128_load(s.as_ptr() as *const v128) })
        }
        #[inline(always)]
        pub fn store(self, s: &mut [f32]) {
            assert!(s.len() >= 4);
            // SAFETY: as in load.
            unsafe { v128_store(s.as_mut_ptr() as *mut v128, self.0) }
        }
        #[inline(always)]
        pub fn mul_add(self, a: Self, b: Self) -> Self {
            F4(f32x4_add(self.0, f32x4_mul(a.0, b.0)))
        }
        #[inline(always)]
        pub fn sum(self) -> f32 {
            f32x4_extract_lane::<0>(self.0)
                + f32x4_extract_lane::<1>(self.0)
                + f32x4_extract_lane::<2>(self.0)
                + f32x4_extract_lane::<3>(self.0)
        }
    }
}

#[cfg(target_arch = "x86_64")]
mod four {
    use core::arch::x86_64::*;
    #[derive(Clone, Copy)]
    pub struct F4(__m128);
    // SAFETY of all of it: every x86-64 processor has these instructions (SSE2), they accept any alignment, and the length
    // is checked before memory is read or written.
    impl F4 {
        #[inline(always)]
        pub fn splat(x: f32) -> Self {
            F4(unsafe { _mm_set1_ps(x) })
        }
        #[inline(always)]
        pub fn load(s: &[f32]) -> Self {
            assert!(s.len() >= 4);
            F4(unsafe { _mm_loadu_ps(s.as_ptr()) })
        }
        #[inline(always)]
        pub fn store(self, s: &mut [f32]) {
            assert!(s.len() >= 4);
            unsafe { _mm_storeu_ps(s.as_mut_ptr(), self.0) }
        }
        #[inline(always)]
        #[allow(unused_unsafe)]
        pub fn mul_add(self, a: Self, b: Self) -> Self {
            F4(unsafe { _mm_add_ps(self.0, _mm_mul_ps(a.0, b.0)) })
        }
        #[inline(always)]
        pub fn sum(self) -> f32 {
            let mut s = [0.0; 4];
            self.store(&mut s);
            s[0] + s[1] + s[2] + s[3]
        }
    }
}

#[cfg(not(any(target_arch = "x86_64", all(target_arch = "wasm32", target_feature = "simd128"))))]
mod four {
    #[derive(Clone, Copy)]
    pub struct F4([f32; 4]);
    impl F4 {
        #[inline(always)]
        pub fn splat(x: f32) -> Self {
            F4([x; 4])
        }
        #[inline(always)]
        pub fn load(s: &[f32]) -> Self {
            F4([s[0], s[1], s[2], s[3]])
        }
        #[inline(always)]
        pub fn store(self, s: &mut [f32]) {
            s[..4].copy_from_slice(&self.0);
        }
        #[inline(always)]
        pub fn mul_add(self, a: Self, b: Self) -> Self {
            let mut o = self.0;
            for i in 0..4 {
                o[i] += a.0[i] * b.0[i];
            }
            F4(o)
        }
        #[inline(always)]
        pub fn sum(self) -> f32 {
            self.0.iter().sum()
        }
    }
}
use four::F4;

pub fn dot(a: &[f32], b: &[f32]) -> f32 {
    let n = a.len().min(b.len());
    let (mut s0, mut s1) = (F4::splat(0.0), F4::splat(0.0));
    let mut i = 0;
    while i + 8 <= n {
        s0 = s0.mul_add(F4::load(&a[i..]), F4::load(&b[i..]));
        s1 = s1.mul_add(F4::load(&a[i + 4..]), F4::load(&b[i + 4..]));
        i += 8;
    }
    let mut s = s0.sum() + s1.sum();
    while i < n {
        s += a[i] * b[i];
        i += 1;
    }
    s
}

/// y += k * x
pub fn axpy(k: f32, x: &[f32], y: &mut [f32]) {
    let n = x.len().min(y.len());
    let f = F4::splat(k);
    let mut i = 0;
    while i + 4 <= n {
        F4::load(&y[i..]).mul_add(f, F4::load(&x[i..])).store(&mut y[i..]);
        i += 4;
    }
    while i < n {
        y[i] += k * x[i];
        i += 1;
    }
}

/// out += c * m for two rows of `out` and four rows of `m` at a time. `c(i, j)` is the number that row j of `m` counts in row i.
/// Two rows share every trip to memory, which is what a processor waits for.
#[inline(always)]
fn gather(rows: usize, c: impl Fn(usize, usize) -> f32, m: &[f32], a: usize, b: usize, out: &mut [f32]) {
    assert!(m.len() >= a * b && out.len() >= rows * b);
    let row = |j: usize| &m[j * b..(j + 1) * b];
    let mut i = 0;
    while i + 2 <= rows {
        let (o0, o1) = out[i * b..(i + 2) * b].split_at_mut(b);
        let mut j = 0;
        while j + 4 <= a {
            let k = |r: usize| [F4::splat(c(i + r, j)), F4::splat(c(i + r, j + 1)), F4::splat(c(i + r, j + 2)), F4::splat(c(i + r, j + 3))];
            let (k0, k1) = (k(0), k(1));
            let (m0, m1, m2, m3) = (row(j), row(j + 1), row(j + 2), row(j + 3));
            // The slices walk together, so their lengths are checked once and not at every number.
            let four = m0.chunks_exact(4).zip(m1.chunks_exact(4)).zip(m2.chunks_exact(4).zip(m3.chunks_exact(4)));
            for (((m0, m1), (m2, m3)), (p, q)) in four.zip(o0.chunks_exact_mut(4).zip(o1.chunks_exact_mut(4))) {
                let (m0, m1, m2, m3) = (F4::load(m0), F4::load(m1), F4::load(m2), F4::load(m3));
                F4::load(p).mul_add(k0[0], m0).mul_add(k0[1], m1).mul_add(k0[2], m2).mul_add(k0[3], m3).store(p);
                F4::load(q).mul_add(k1[0], m0).mul_add(k1[1], m1).mul_add(k1[2], m2).mul_add(k1[3], m3).store(q);
            }
            for x in b / 4 * 4..b {
                for y in 0..4 {
                    o0[x] += c(i, j + y) * m[(j + y) * b + x];
                    o1[x] += c(i + 1, j + y) * m[(j + y) * b + x];
                }
            }
            j += 4;
        }
        while j < a {
            axpy(c(i, j), row(j), o0);
            axpy(c(i + 1, j), row(j), o1);
            j += 1;
        }
        i += 2;
    }
    if i < rows {
        for j in 0..a {
            axpy(c(i, j), row(j), &mut out[i * b..(i + 1) * b]);
        }
    }
}

/// Four products with the same row: the row is read once.
#[inline(always)]
fn dot4(x: &[f32], w: [&[f32]; 4]) -> [f32; 4] {
    let n = x.len();
    let w = w.map(|r| &r[..n]);
    let mut s = [F4::splat(0.0); 4];
    let four = w[0].chunks_exact(4).zip(w[1].chunks_exact(4)).zip(w[2].chunks_exact(4).zip(w[3].chunks_exact(4)));
    for (x, ((a, b), (c, d))) in x.chunks_exact(4).zip(four) {
        let x = F4::load(x);
        s = [s[0].mul_add(x, F4::load(a)), s[1].mul_add(x, F4::load(b)), s[2].mul_add(x, F4::load(c)), s[3].mul_add(x, F4::load(d))];
    }
    let mut o = s.map(F4::sum);
    for i in n / 4 * 4..n {
        for (o, w) in o.iter_mut().zip(w) {
            *o += x[i] * w[i];
        }
    }
    o
}

/// out = x * wT. The weight `w` is `outs` rows of `ins` numbers, as in every model file.
pub fn linear(x: &[f32], w: &[f32], ins: usize, outs: usize, out: &mut [f32]) {
    let row = |k: usize| &w[k * ins..(k + 1) * ins];
    for k in (0..outs / 4 * 4).step_by(4) {
        // Four rows of the weight stay close to the processor while every row of x passes by.
        let four = [row(k), row(k + 1), row(k + 2), row(k + 3)];
        for (r, o) in x.chunks_exact(ins).zip(out.chunks_exact_mut(outs)) {
            o[k..k + 4].copy_from_slice(&dot4(r, four));
        }
    }
    for k in outs / 4 * 4..outs {
        for (r, o) in x.chunks_exact(ins).zip(out.chunks_exact_mut(outs)) {
            o[k] = dot(r, row(k));
        }
    }
}

/// The way back through `linear`: dx += dy * w and dw += dyT * x.
pub fn linear_back(x: &[f32], w: &[f32], dy: &[f32], ins: usize, outs: usize, dx: &mut [f32], dw: &mut [f32]) {
    let n = x.len() / ins;
    assert!(dy.len() >= n * outs);
    gather(n, |i, j| dy[i * outs + j], w, outs, ins, dx);
    gather(outs, |i, j| dy[j * outs + i], x, n, ins, dw);
}

/// e to the power of x, right to six digits. Without a call or a branch, so that the compiler does four at a time.
#[inline(always)]
pub fn exp(x: f32) -> f32 {
    let x = x.clamp(-87.0, 88.0);
    // x = whole * ln 2 + rest: the whole part goes straight into the exponent of the number.
    let whole = (x * std::f32::consts::LOG2_E + 12_582_912.0) - 12_582_912.0;
    let rest = x - whole * 0.693_359_4 + whole * 2.121_944_4e-4;
    let p = 1.0 + rest * (1.0 + rest * (0.5 + rest * (0.166_665_8 + rest * (0.041_668_4 + rest * (0.008_375_5 + rest * 0.001_381_2)))));
    // SAFETY of the cast: whole is between -126 and 127.
    p * f32::from_bits(((whole as i32 + 127) as u32) << 23)
}

/// Turns scores into chances that add up to one.
pub fn softmax(v: &mut [f32]) {
    let top = v.iter().fold(f32::MIN, |a, b| a.max(*b));
    for x in v.iter_mut() {
        *x = exp(*x - top);
    }
    let all: f32 = v.iter().sum();
    let k = 1.0 / all;
    for x in v {
        *x *= k;
    }
}

/// A small generator of repeatable chance (xorshift64*): the same seed gives the same run.
#[derive(Clone)]
pub struct Rng(u64);
impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    /// From 0 up to, and without, 1.
    pub fn unit(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }
    pub fn below(&mut self, n: usize) -> usize {
        (self.next() % n.max(1) as u64) as usize
    }
    pub fn normal(&mut self) -> f32 {
        let (u, v) = (self.unit().max(1e-9), self.unit());
        (-2.0 * u.ln()).sqrt() * (core::f32::consts::TAU * v).cos()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exp_is_right() {
        for i in -860..=870 {
            let x = i as f32 / 10.0;
            let want = x.exp();
            assert!((exp(x) - want).abs() <= want * 3e-6, "{x}: {} {want}", exp(x));
        }
    }

    /// The fast loops give what the plain ones give, for every leftover size.
    #[test]
    fn the_fast_loops_are_right() {
        let mut rng = Rng::new(3);
        for (n, ins, outs) in [(1, 5, 3), (2, 8, 4), (3, 13, 9), (6, 16, 10), (7, 7, 7)] {
            let mut some = |k: usize| (0..k).map(|_| rng.normal()).collect::<Vec<f32>>();
            let (x, w, dy) = (some(n * ins), some(outs * ins), some(n * outs));
            let (mut out, mut dx, mut dw) = (vec![0.0; n * outs], vec![0.0; n * ins], vec![0.0; outs * ins]);
            linear(&x, &w, ins, outs, &mut out);
            linear_back(&x, &w, &dy, ins, outs, &mut dx, &mut dw);
            for i in 0..n {
                for k in 0..outs {
                    let want: f32 = (0..ins).map(|j| x[i * ins + j] * w[k * ins + j]).sum();
                    assert!((out[i * outs + k] - want).abs() < 1e-4);
                }
                for j in 0..ins {
                    let want: f32 = (0..outs).map(|k| dy[i * outs + k] * w[k * ins + j]).sum();
                    assert!((dx[i * ins + j] - want).abs() < 1e-4);
                }
            }
            for k in 0..outs {
                for j in 0..ins {
                    let want: f32 = (0..n).map(|i| dy[i * outs + k] * x[i * ins + j]).sum();
                    assert!((dw[k * ins + j] - want).abs() < 1e-4);
                }
            }
        }
    }
}
