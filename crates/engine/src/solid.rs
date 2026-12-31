//! A 3D scene is a list of simple shapes that melt into each other. The page draws it with the graphics card
//! (`app/js/draw3d.js`, the same formulas); here it becomes one closed mesh, for a 3D program or a 3D printer.
//!
//! The numbers of a scene: how many groups, how many parts, 2 empty places; per group 8 (first part, how many, 2 empty,
//! centre x y z and radius of the ball around it); per part 20 (shape, cut or not, melt, round; x y z, fuzz; the turn as
//! x y z w; the four sizes of the shape; red green blue, matter).
use std::collections::HashMap;

type V3 = [f32; 3];
const MAX_PARTS: usize = 4000;

struct Part {
    shape: u32,
    cut: bool,
    melt: f32,
    round: f32,
    at: V3,
    turn: [f32; 4],
    size: [f32; 4],
    color: V3,
    matter: u32,
}
struct Group {
    parts: std::ops::Range<usize>,
    center: V3,
    radius: f32,
}
pub struct Scene {
    parts: Vec<Part>,
    groups: Vec<Group>,
}
#[derive(Clone, Copy)]
struct Hit {
    far: f32,
    color: V3,
    matter: u32,
}
#[derive(Default)]
pub struct Mesh {
    pub points: Vec<V3>,
    pub ways: Vec<V3>,
    pub colors: Vec<V3>,
    pub matters: Vec<u32>,
    pub faces: Vec<[u32; 3]>,
}

fn len(v: V3) -> f32 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}
fn len2(x: f32, y: f32) -> f32 {
    (x * x + y * y).sqrt()
}
fn minus(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn cross(a: V3, b: V3) -> V3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
/// Turns a point back by a quaternion.
fn unturn(q: [f32; 4], v: V3) -> V3 {
    let u = [-q[0], -q[1], -q[2]];
    let a = cross(u, v);
    let a = [2.0 * a[0], 2.0 * a[1], 2.0 * a[2]];
    let b = cross(u, a);
    [v[0] + q[3] * a[0] + b[0], v[1] + q[3] * a[1] + b[1], v[2] + q[3] * a[2] + b[2]]
}

fn shape(kind: u32, p: V3, s: [f32; 4], round: f32) -> f32 {
    let [a, b, c, e] = s;
    let [x, y, z] = p;
    let slab = |d: f32, half: f32, t: f32| {
        let (w, h) = (d + round, t.abs() - half + round);
        w.max(h).min(0.0) + len2(w.max(0.0), h.max(0.0)) - round
    };
    match kind {
        0 => {
            let k0 = len([x / a, y / b, z / c]);
            let k1 = len([x / (a * a), y / (b * b), z / (c * c)]);
            if k1 < 1e-9 { -a.min(b).min(c) } else { k0 * (k0 - 1.0) / k1 }
        }
        1 => {
            let q = [x.abs() - a + round, y.abs() - b + round, z.abs() - c + round];
            len([q[0].max(0.0), q[1].max(0.0), q[2].max(0.0)]) + q[0].max(q[1]).max(q[2]).min(0.0) - round
        }
        2 => slab(len2(x, z) - a, b, y),
        3 => {
            let (r1, r2, h) = ((a - round).max(1e-4), (b - round).max(1e-4), (c - round).max(1e-4));
            let q = [len2(x, z), y];
            let k2 = [r2 - r1, 2.0 * h];
            let ca = [q[0] - q[0].min(if q[1] < 0.0 { r1 } else { r2 }), q[1].abs() - h];
            let t = (((r2 - q[0]) * k2[0] + (h - q[1]) * k2[1]) / (k2[0] * k2[0] + k2[1] * k2[1])).clamp(0.0, 1.0);
            let cb = [q[0] - r2 + k2[0] * t, q[1] - h + k2[1] * t];
            let sign = if cb[0] < 0.0 && ca[1] < 0.0 { -1.0 } else { 1.0 };
            sign * (ca[0] * ca[0] + ca[1] * ca[1]).min(cb[0] * cb[0] + cb[1] * cb[1]).sqrt() - round
        }
        4 => {
            let h = (2.0 * c).max(1e-4);
            let q = [len2(x, z), y + c];
            let k = ((a - b) / h).clamp(-0.999, 0.999);
            let m = (1.0 - k * k).sqrt();
            let along = q[1] * m - q[0] * k;
            if along < 0.0 { len2(q[0], q[1]) - a } else if along > m * h { len2(q[0], q[1] - h) - b } else { q[0] * m + q[1] * k - a }
        }
        5 => {
            let (px, py) = (x.abs(), z);
            let (sn, cs) = e.sin_cos();
            #[allow(clippy::approx_constant)] // a little less than half a turn: from there on it is a whole ring
            let d = if e < 3.14 && cs * px > sn * py { px * px + py * py + y * y - 2.0 * a * (px * sn + py * cs) + a * a } else { px * px + py * py + y * y - 2.0 * a * len2(px, py) + a * a };
            d.max(0.0).sqrt() - b
        }
        6 => {
            const K1: [f32; 2] = [0.809_017, -0.587_785_25];
            let mut q = [x.abs(), y];
            let d1 = 2.0 * (K1[0] * q[0] + K1[1] * q[1]).max(0.0);
            q = [q[0] - d1 * K1[0], q[1] - d1 * K1[1]];
            let d2 = 2.0 * (-K1[0] * q[0] + K1[1] * q[1]).max(0.0);
            q = [(q[0] + d2 * K1[0]).abs(), q[1] - d2 * K1[1] - a];
            let ba = [b * -K1[1], b * K1[0] - 1.0];
            let h = ((q[0] * ba[0] + q[1] * ba[1]) / (ba[0] * ba[0] + ba[1] * ba[1])).clamp(0.0, a);
            let d = len2(q[0] - ba[0] * h, q[1] - ba[1] * h) * if q[1] * ba[0] - q[0] * ba[1] < 0.0 { -1.0 } else { 1.0 };
            slab(d, c, z)
        }
        7 => {
            let (px, py) = (x.abs() / a, y / a + 0.55);
            let d = if py + px > 1.0 {
                len2(px - 0.25, py - 0.75) - 0.353_553_4
            } else {
                let m = 0.5 * (px + py).max(0.0);
                (px * px + (py - 1.0) * (py - 1.0)).min((px - m) * (px - m) + (py - m) * (py - m)).sqrt() * if px < py { -1.0 } else { 1.0 }
            };
            slab(d * a, c, z)
        }
        8 => {
            let n = len2(2.0 * b, a);
            slab(((x.abs() * 2.0 * b + (y - b) * a) / n).max(-b - y), c, z)
        }
        9 => {
            let r = a - b;
            let w = (r * r - c * c).max(0.0).sqrt();
            let q = [len2(x, z), y];
            (if c * q[0] < w * q[1] { len2(q[0] - w, q[1] - c) } else { (len2(q[0], q[1]) - r).abs() }) - b
        }
        10 => (x.abs() / a + y.abs() / b + z.abs() / c - 1.0) / len([1.0 / a, 1.0 / b, 1.0 / c]) - round,
        _ => {
            let n = len2(2.0 * b, a);
            ((x.abs().max(z.abs()) * 2.0 * b + (y - b) * a) / n).max(-b - y)
        }
    }
}

impl Scene {
    pub fn read(n: &[f32]) -> Option<Scene> {
        if n.len() < 4 || n.iter().any(|x| !x.is_finite()) {
            return None;
        }
        let (gs, ps) = (n[0] as usize, n[1] as usize);
        if gs > 256 || ps > MAX_PARTS || n.len() < 4 + gs * 8 + ps * 20 {
            return None;
        }
        let three = |s: &[f32]| [s[0], s[1], s[2]];
        let groups: Vec<Group> = n[4..].chunks_exact(8).take(gs).map(|g| Group { parts: g[0] as usize..g[0] as usize + g[1] as usize, center: three(&g[4..]), radius: g[7] }).collect();
        if groups.iter().any(|g| g.parts.end > ps) {
            return None;
        }
        let parts = n[4 + gs * 8..]
            .chunks_exact(20)
            .take(ps)
            .map(|p| Part {
                shape: p[0] as u32, cut: p[1] > 0.5, melt: p[2], round: p[3], at: three(&p[4..]), turn: [p[8], p[9], p[10], p[11]],
                size: [p[12], p[13], p[14], p[15]], color: three(&p[16..]), matter: p[19] as u32,
            })
            .collect();
        Some(Scene { parts, groups })
    }

    fn look(&self, p: V3) -> Hit {
        let mut best = Hit { far: 1e9, color: [0.5; 3], matter: 0 };
        for g in &self.groups {
            let ball = len(minus(p, g.center)) - g.radius;
            if ball > best.far.max(0.05) {
                continue;
            }
            let mut h = Hit { far: 1e9, color: [0.5; 3], matter: 0 };
            for s in &self.parts[g.parts.clone()] {
                let d = shape(s.shape, unturn(s.turn, minus(p, s.at)), s.size, s.round);
                let k = s.melt.max(1e-4);
                if s.cut {
                    let t = (0.5 - 0.5 * (h.far + d) / k).clamp(0.0, 1.0);
                    h.far = h.far * (1.0 - t) - d * t + k * t * (1.0 - t);
                    if t > 0.5 {
                        h.color = s.color;
                        h.matter = s.matter;
                    }
                } else {
                    let t = (0.5 + 0.5 * (h.far - d) / k).clamp(0.0, 1.0);
                    h.far = h.far * (1.0 - t) + d * t - k * t * (1.0 - t);
                    for i in 0..3 {
                        h.color[i] = h.color[i] * (1.0 - t) + s.color[i] * t;
                    }
                    if t > 0.5 {
                        h.matter = s.matter;
                    }
                }
            }
            if h.far < best.far {
                best = h;
            }
        }
        best
    }

    /// Surface nets: one point in every cell the surface goes through, joined to its neighbours. `cells` is along the longest side.
    pub fn mesh(&self, cells: usize) -> Mesh {
        let mut lo = [f32::MAX; 3];
        let mut hi = [f32::MIN; 3];
        for g in &self.groups {
            for i in 0..3 {
                lo[i] = lo[i].min(g.center[i] - g.radius);
                hi[i] = hi[i].max(g.center[i] + g.radius);
            }
        }
        let mut m = Mesh::default();
        if self.groups.is_empty() {
            return m;
        }
        let side = (0..3).map(|i| hi[i] - lo[i]).fold(0.0, f32::max).max(1e-3);
        let step = side / cells as f32;
        // Blocks of 8 cells whose middle is far from everything are skipped.
        const B: i32 = 8;
        let blocks: Vec<i32> = (0..3).map(|i| ((hi[i] - lo[i] + 2.0 * step) / step / B as f32).ceil() as i32).collect();
        let place = |c: [i32; 3]| [lo[0] + (c[0] as f32 - 1.0) * step, lo[1] + (c[1] as f32 - 1.0) * step, lo[2] + (c[2] as f32 - 1.0) * step];
        let mut ids: HashMap<[i32; 3], u32> = HashMap::new();
        let reach = step * B as f32 * 0.5 * 1.7321 * 1.6 + step;
        const N: usize = B as usize + 1;
        let mut quads: Vec<([i32; 3], usize, bool)> = Vec::new();
        for bz in 0..blocks[2] {
            for by in 0..blocks[1] {
                for bx in 0..blocks[0] {
                    let base = [bx * B, by * B, bz * B];
                    let mid = place(base).map(|v| v + step * B as f32 * 0.5);
                    if self.look(mid).far.abs() > reach {
                        continue;
                    }
                    let mut f = [0.0f32; N * N * N];
                    for (i, v) in f.iter_mut().enumerate() {
                        let c = [(i % N) as i32, (i / N % N) as i32, (i / N / N) as i32];
                        *v = self.look(place([base[0] + c[0], base[1] + c[1], base[2] + c[2]])).far;
                    }
                    let at = |c: [i32; 3]| f[c[0] as usize + N * (c[1] as usize + N * c[2] as usize)];
                    for i in 0..B * B * B {
                        let c = [i % B, i / B % B, i / B / B];
                        let cell = [base[0] + c[0], base[1] + c[1], base[2] + c[2]];
                        let mut sum = [0.0f32; 3];
                        let mut n = 0.0;
                        for axis in 0..3 {
                            for k in 0..4 {
                                let mut a = c;
                                a[(axis + 1) % 3] += k & 1;
                                a[(axis + 2) % 3] += k >> 1;
                                let mut b = a;
                                b[axis] += 1;
                                let (fa, fb) = (at(a), at(b));
                                if (fa < 0.0) == (fb < 0.0) {
                                    continue;
                                }
                                for j in 0..3 {
                                    sum[j] += (a[j] - c[j]) as f32;
                                }
                                sum[axis] += fa / (fa - fb);
                                n += 1.0;
                                if k == 0 {
                                    quads.push((cell, axis, fa < 0.0));
                                }
                            }
                        }
                        if n > 0.0 {
                            ids.insert(cell, m.points.len() as u32);
                            let o = place(cell);
                            m.points.push([o[0] + step * sum[0] / n, o[1] + step * sum[1] / n, o[2] + step * sum[2] / n]);
                        }
                    }
                }
            }
        }
        for (cell, axis, inside) in quads {
            let back = |x: i32, y: i32| {
                let mut c = cell;
                c[(axis + 1) % 3] -= x;
                c[(axis + 2) % 3] -= y;
                ids.get(&c).copied()
            };
            let (Some(a), Some(b), Some(c), Some(d)) = (back(0, 0), back(1, 0), back(1, 1), back(0, 1)) else { continue };
            m.faces.extend(if inside { [[a, b, c], [a, c, d]] } else { [[a, c, b], [a, d, c]] });
        }
        let e = step * 0.5;
        for p in &m.points {
            let mut n = [0.0; 3];
            for i in 0..3 {
                let (mut a, mut b) = (*p, *p);
                a[i] += e;
                b[i] -= e;
                n[i] = self.look(a).far - self.look(b).far;
            }
            let l = len(n).max(1e-12);
            m.ways.push([n[0] / l, n[1] / l, n[2] / l]);
            let h = self.look(*p);
            m.colors.push(h.color.map(|c| c.clamp(0.0, 1.0)));
            m.matters.push(h.matter);
        }
        m
    }
}

impl Mesh {
    /// Binary STL, upright and in millimetres: 1 in the scene is 50 mm. No colour: the format has none.
    pub fn stl(&self) -> Vec<u8> {
        let mut out = b"Made with Kabto".to_vec();
        out.resize(80, 0);
        out.extend((self.faces.len() as u32).to_le_bytes());
        for f in &self.faces {
            let p = f.map(|i| {
                let [x, y, z] = self.points[i as usize];
                [x * 50.0, -z * 50.0, y * 50.0]
            });
            let n = cross(minus(p[1], p[0]), minus(p[2], p[0]));
            let l = len(n).max(1e-12);
            for v in [n.map(|x| x / l), p[0], p[1], p[2]] {
                out.extend(v.iter().flat_map(|x| x.to_le_bytes()));
            }
            out.extend([0, 0]);
        }
        out
    }

    /// For the games: 16 bytes a point (place as i16, direction as i8, the root of the colour and the matter as u8),
    /// after a head of four numbers: points, corners, the size that 32767 stands for, the height.
    pub fn small(&self) -> Vec<u8> {
        let size = self.points.iter().flatten().fold(1e-3f32, |a, v| a.max(v.abs()));
        let high = self.points.iter().fold(0.0f32, |a, p| a.max(p[1]));
        let mut out = Vec::with_capacity(16 + self.points.len() * 16 + self.faces.len() * 12);
        out.extend((self.points.len() as u32).to_le_bytes());
        out.extend((self.faces.len() as u32 * 3).to_le_bytes());
        out.extend(size.to_le_bytes());
        out.extend(high.to_le_bytes());
        for i in 0..self.points.len() {
            for v in self.points[i] {
                out.extend(((v / size * 32767.0).round() as i16).to_le_bytes());
            }
            out.extend([0, 0]);
            out.extend(self.ways[i].map(|v| (v * 127.0).round() as i8 as u8));
            out.push(0);
            out.extend(self.colors[i].map(|v| (v.sqrt() * 255.0).round() as u8));
            out.push(self.matters[i] as u8);
        }
        out.extend(self.faces.iter().flatten().flat_map(|i| i.to_le_bytes()));
        out
    }

    /// GLB with a colour on every point, and one material for each matter.
    pub fn glb(&self) -> Vec<u8> {
        let mut bin: Vec<u8> = Vec::new();
        let mut views = Vec::new();
        let mut add = |data: Vec<u8>, target: u32, bin: &mut Vec<u8>| {
            views.push(format!(r#"{{"buffer":0,"byteOffset":{},"byteLength":{},"target":{target}}}"#, bin.len(), data.len()));
            bin.extend(data);
            views.len() - 1
        };
        let flat = |v: &[V3]| v.iter().flatten().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>();
        let vs = [add(flat(&self.points), 34962, &mut bin), add(flat(&self.ways), 34962, &mut bin), add(flat(&self.colors), 34962, &mut bin)];
        let mut lo = [f32::MAX; 3];
        let mut hi = [f32::MIN; 3];
        for p in &self.points {
            for i in 0..3 {
                lo[i] = lo[i].min(p[i]);
                hi[i] = hi[i].max(p[i]);
            }
        }
        let n = self.points.len();
        let mut lists = vec![
            format!(r#"{{"bufferView":{},"componentType":5126,"count":{n},"type":"VEC3","min":{lo:?},"max":{hi:?}}}"#, vs[0]),
            format!(r#"{{"bufferView":{},"componentType":5126,"count":{n},"type":"VEC3"}}"#, vs[1]),
            format!(r#"{{"bufferView":{},"componentType":5126,"count":{n},"type":"VEC3"}}"#, vs[2]),
        ];
        let mut kinds: Vec<u32> = self.matters.clone();
        kinds.sort_unstable();
        kinds.dedup();
        let (mut parts, mut looks) = (Vec::new(), Vec::new());
        for k in kinds {
            let list: Vec<u32> = self.faces.iter().filter(|f| self.matters[f[0] as usize] == k).flatten().copied().collect();
            if list.is_empty() {
                continue;
            }
            let v = add(list.iter().flat_map(|i| i.to_le_bytes()).collect(), 34963, &mut bin);
            lists.push(format!(r#"{{"bufferView":{v},"componentType":5125,"count":{},"type":"SCALAR"}}"#, list.len()));
            parts.push(format!(r#"{{"attributes":{{"POSITION":0,"NORMAL":1,"COLOR_0":2}},"indices":{},"material":{}}}"#, lists.len() - 1, looks.len()));
            let (metal, rough) = match k {
                1 => (0.0, 0.15),
                2 => (1.0, 0.25),
                3 => (0.0, 0.05),
                _ => (0.0, 0.9),
            };
            let glow = if k == 8 { r#","emissiveFactor":[0.8,0.7,0.5]"# } else { "" };
            looks.push(format!(r#"{{"pbrMetallicRoughness":{{"metallicFactor":{metal},"roughnessFactor":{rough}}}{glow}}}"#));
        }
        let mut json = format!(
            r#"{{"asset":{{"version":"2.0","generator":"Kabto"}},"scene":0,"scenes":[{{"nodes":[0]}}],"nodes":[{{"mesh":0}}],"meshes":[{{"primitives":[{}]}}],"materials":[{}],"accessors":[{}],"bufferViews":[{}],"buffers":[{{"byteLength":{}}}]}}"#,
            parts.join(","), looks.join(","), lists.join(","), views.join(","), bin.len()
        )
        .into_bytes();
        json.resize(json.len().next_multiple_of(4), b' ');
        let mut out = b"glTF".to_vec();
        out.extend(2u32.to_le_bytes());
        out.extend((28 + json.len() as u32 + bin.len() as u32).to_le_bytes());
        out.extend((json.len() as u32).to_le_bytes());
        out.extend(b"JSON");
        out.extend(json);
        out.extend((bin.len() as u32).to_le_bytes());
        out.extend(b"BIN\0");
        out.extend(bin);
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ball(r: f32) -> Vec<f32> {
        let mut n = vec![1.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, r + 0.02];
        n.extend([0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, r, r, r, 0.0, 0.8, 0.2, 0.1, 0.0]);
        n
    }

    #[test]
    fn a_ball_is_closed_and_has_the_right_size() {
        let m = Scene::read(&ball(0.7)).unwrap().mesh(48);
        let mut edges: HashMap<(u32, u32), i32> = HashMap::new();
        let mut volume = 0.0;
        for f in &m.faces {
            for (a, b) in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])] {
                *edges.entry((a, b)).or_default() += 1;
            }
            let p = f.map(|i| m.points[i as usize]);
            let c = cross(p[1], p[2]);
            volume += (p[0][0] * c[0] + p[0][1] * c[1] + p[0][2] * c[2]) / 6.0;
        }
        // Closed: every edge is used once in each direction.
        assert!(edges.iter().all(|((a, b), n)| *n == 1 && edges.get(&(*b, *a)) == Some(&1)));
        let want = 4.0 / 3.0 * std::f32::consts::PI * 0.7f32.powi(3);
        assert!((volume - want).abs() < 0.03 * want, "{volume} {want}");
        assert_eq!(m.stl().len(), 84 + 50 * m.faces.len());
        assert_eq!(&m.glb()[..4], b"glTF");
        let small = m.small();
        assert_eq!(small.len(), 16 + m.points.len() * 16 + m.faces.len() * 12);
        let x = i16::from_le_bytes([small[16], small[17]]) as f32 / 32767.0 * f32::from_le_bytes([small[8], small[9], small[10], small[11]]);
        assert!((x - m.points[0][0]).abs() < 1e-4);
    }

    #[test]
    fn refuses_a_broken_scene() {
        assert!(Scene::read(&[]).is_none());
        assert!(Scene::read(&[2.0, 1.0, 0.0, 0.0]).is_none());
        let mut n = ball(1.0);
        n[5] = 9.0;
        assert!(Scene::read(&n).is_none());
        n[5] = f32::NAN;
        assert!(Scene::read(&n).is_none());
    }
}
