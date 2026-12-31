//! A small Llama: RMS norm, rotary positions, attention, a gated feed-forward part, one table for the tokens
//! at both ends. Forward, backward and AdamW are written out by hand. The gradients are checked in the tests.
use crate::math::{axpy, dot, exp, linear, linear_back, softmax, Rng};
use std::ops::Range;

const EPS: f32 = 1e-5;
pub const ROPE_BASE: f32 = 10_000.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Config {
    pub vocab: usize,
    pub dim: usize,
    pub layers: usize,
    pub heads: usize,
    pub hidden: usize,
    pub ctx: usize,
}

impl Config {
    pub fn ok(&self) -> bool {
        let head = self.dim.checked_div(self.heads).unwrap_or(0);
        (256..=65_536).contains(&self.vocab)
            && (1..=1024).contains(&self.dim)
            && (1..=32).contains(&self.layers)
            && (2..=2048).contains(&self.ctx)
            && (1..=8192).contains(&self.hidden)
            && head > 0
            && head.is_multiple_of(2)
            && head * self.heads == self.dim
    }
    pub fn head(&self) -> usize {
        self.dim / self.heads
    }
    pub fn size(&self) -> usize {
        self.vocab * self.dim + self.layers * self.layer_size() + self.dim
    }
    fn layer_size(&self) -> usize {
        2 * self.dim + 4 * self.dim * self.dim + 3 * self.dim * self.hidden
    }
}

/// Where the matrices of one layer lie in the flat list of weights.
#[derive(Clone)]
pub struct Spots {
    pub norm1: Range<usize>,
    pub q: Range<usize>,
    pub k: Range<usize>,
    pub v: Range<usize>,
    pub o: Range<usize>,
    pub norm2: Range<usize>,
    pub gate: Range<usize>,
    pub down: Range<usize>,
    pub up: Range<usize>,
}

pub struct Model {
    pub cfg: Config,
    pub weights: Vec<f32>,
    /// Empty until the model learns, like the two lists behind it: a model that only writes needs a quarter of the memory.
    pub grads: Vec<f32>,
    first: Vec<f32>,
    second: Vec<f32>,
    steps: i32,
}

/// What the way back needs to know about one layer.
struct Trace {
    x: Vec<f32>,
    n1: Vec<f32>,
    q: Vec<f32>,
    k: Vec<f32>,
    v: Vec<f32>,
    att: Vec<f32>,
    mix: Vec<f32>,
    mid: Vec<f32>,
    n2: Vec<f32>,
    gate: Vec<f32>,
    open: Vec<f32>,
    up: Vec<f32>,
    act: Vec<f32>,
}

fn norm(x: &[f32], w: &[f32], out: &mut [f32]) {
    let d = w.len();
    for (x, o) in x.chunks_exact(d).zip(out.chunks_exact_mut(d)) {
        let s = 1.0 / (dot(x, x) / d as f32 + EPS).sqrt();
        for i in 0..d {
            o[i] = x[i] * s * w[i];
        }
    }
}

fn norm_back(x: &[f32], w: &[f32], dy: &[f32], dx: &mut [f32], dw: &mut [f32]) {
    let d = w.len();
    for ((x, dy), dx) in x.chunks_exact(d).zip(dy.chunks_exact(d)).zip(dx.chunks_exact_mut(d)) {
        let s = 1.0 / (dot(x, x) / d as f32 + EPS).sqrt();
        let along: f32 = (0..d).map(|i| dy[i] * w[i] * x[i]).sum();
        let k = along * s * s * s / d as f32;
        for i in 0..d {
            dw[i] += dy[i] * x[i] * s;
            dx[i] += dy[i] * w[i] * s - k * x[i];
        }
    }
}

/// Turns each pair of numbers by an angle that depends on the position: this is how the model knows the order.
fn rope(x: &mut [f32], dim: usize, head: usize, from: usize, sign: f32) {
    let speeds: Vec<f32> = (0..head / 2).map(|i| ROPE_BASE.powf(-2.0 * i as f32 / head as f32)).collect();
    for (t, row) in x.chunks_exact_mut(dim).enumerate() {
        for (i, speed) in speeds.iter().enumerate() {
            let (sin, cos) = (sign * (from + t) as f32 * speed).sin_cos();
            for h in row.chunks_exact_mut(head) {
                let (a, b) = (h[2 * i], h[2 * i + 1]);
                h[2 * i] = a * cos - b * sin;
                h[2 * i + 1] = a * sin + b * cos;
            }
        }
    }
}

/// How far open a gate is, from 0 to 1.
fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + exp(-x))
}

impl Model {
    /// A model with these weights: `cfg.size()` of them.
    pub fn with(cfg: Config, weights: Vec<f32>) -> Self {
        assert_eq!(weights.len(), cfg.size());
        Model { cfg, weights, grads: Vec::new(), first: Vec::new(), second: Vec::new(), steps: 0 }
    }
    pub fn new(cfg: Config, seed: u64) -> Self {
        let n = cfg.size();
        let mut m = Model::with(cfg, vec![0.0; n]);
        let mut rng = Rng::new(seed);
        for w in &mut m.weights {
            *w = rng.normal() * 0.02;
        }
        let small = 1.0 / (2.0 * cfg.layers as f32).sqrt();
        for l in 0..cfg.layers {
            let s = m.spots(l);
            for r in [s.norm1, s.norm2] {
                m.weights[r].fill(1.0);
            }
            for r in [s.o, s.down] {
                m.weights[r].iter_mut().for_each(|w| *w *= small);
            }
        }
        let last = m.last_norm();
        m.weights[last].fill(1.0);
        m
    }

    pub fn table(&self) -> Range<usize> {
        0..self.cfg.vocab * self.cfg.dim
    }
    pub fn last_norm(&self) -> Range<usize> {
        self.cfg.size() - self.cfg.dim..self.cfg.size()
    }
    pub fn spots(&self, layer: usize) -> Spots {
        let Config { dim: d, hidden: h, .. } = self.cfg;
        let mut at = self.table().end + layer * self.cfg.layer_size();
        let mut next = |n: usize| {
            at += n;
            at - n..at
        };
        Spots { norm1: next(d), q: next(d * d), k: next(d * d), v: next(d * d), o: next(d * d), norm2: next(d), gate: next(d * h), down: next(d * h), up: next(d * h) }
    }

    /// The loss on one line of tokens. `care[t]` is how much the guess after token t counts.
    /// With `learn`, the gradients are added to `grads`.
    pub fn loss(&mut self, ids: &[u32], next: &[u32], care: &[f32], learn: bool) -> f32 {
        if learn {
            self.grads.resize(self.weights.len(), 0.0);
        }
        let Config { vocab, dim: d, layers, heads, hidden: h, .. } = self.cfg;
        let head = self.cfg.head();
        let n = ids.len();
        let total: f32 = care.iter().sum::<f32>().max(1e-6);
        let w = &self.weights;
        let zeros = |k: usize| vec![0.0f32; n * k];

        let mut x = zeros(d);
        for (row, id) in x.chunks_exact_mut(d).zip(ids) {
            row.copy_from_slice(&w[*id as usize * d..(*id as usize + 1) * d]);
        }
        let scale = 1.0 / (head as f32).sqrt();
        let mut traces = Vec::with_capacity(layers);
        for l in 0..layers {
            let s = self.spots(l);
            let mut t = Trace {
                x: x.clone(), n1: zeros(d), q: zeros(d), k: zeros(d), v: zeros(d), att: vec![0.0; heads * n * n], mix: zeros(d),
                mid: Vec::new(), n2: zeros(d), gate: zeros(h), open: zeros(h), up: zeros(h), act: zeros(h),
            };
            norm(&t.x, &w[s.norm1], &mut t.n1);
            linear(&t.n1, &w[s.q], d, d, &mut t.q);
            linear(&t.n1, &w[s.k], d, d, &mut t.k);
            linear(&t.n1, &w[s.v], d, d, &mut t.v);
            rope(&mut t.q, d, head, 0, 1.0);
            rope(&mut t.k, d, head, 0, 1.0);
            for hh in 0..heads {
                let part = |m: usize| m * d + hh * head..m * d + (hh + 1) * head;
                for i in 0..n {
                    let row = &mut t.att[(hh * n + i) * n..(hh * n + i) * n + i + 1];
                    for (j, a) in row.iter_mut().enumerate() {
                        *a = dot(&t.q[part(i)], &t.k[part(j)]) * scale;
                    }
                    softmax(row);
                    for (j, a) in row.iter().enumerate() {
                        axpy(*a, &t.v[part(j)], &mut t.mix[part(i)]);
                    }
                }
            }
            let mut o = zeros(d);
            linear(&t.mix, &w[s.o], d, d, &mut o);
            axpy(1.0, &o, &mut x);
            t.mid = x.clone();
            norm(&t.mid, &w[s.norm2], &mut t.n2);
            linear(&t.n2, &w[s.gate], d, h, &mut t.gate);
            linear(&t.n2, &w[s.up], d, h, &mut t.up);
            for (((act, open), gate), up) in t.act.iter_mut().zip(&mut t.open).zip(&t.gate).zip(&t.up) {
                *open = sigmoid(*gate);
                *act = gate * *open * up;
            }
            linear(&t.act, &w[s.down], h, d, &mut o);
            axpy(1.0, &o, &mut x);
            traces.push(t);
        }
        let mut y = zeros(d);
        norm(&x, &w[self.last_norm()], &mut y);

        // The last step and its way back go together: only the rows that count are worked out.
        let mut loss = 0.0;
        let mut dy = zeros(d);
        let (table, last) = (self.table(), self.last_norm());
        let counts: Vec<usize> = (0..n).filter(|t| care[*t] != 0.0).collect();
        // Sixteen rows at a time: the scores of a whole line would not stay close to the processor.
        for some in counts.chunks(16) {
            let rows: Vec<f32> = some.iter().flat_map(|t| &y[t * d..(t + 1) * d]).copied().collect();
            let mut scores = vec![0.0f32; some.len() * vocab];
            linear(&rows, &w[table.clone()], d, vocab, &mut scores);
            for (t, scores) in some.iter().zip(scores.chunks_exact_mut(vocab)) {
                softmax(scores);
                let want = next[*t] as usize;
                let k = care[*t] / total;
                loss -= k * scores[want].max(1e-12).ln();
                scores[want] -= 1.0;
                scores.iter_mut().for_each(|s| *s *= k);
            }
            if learn {
                let mut back = vec![0.0f32; rows.len()];
                linear_back(&rows, &w[table.clone()], &scores, d, vocab, &mut back, &mut self.grads[table.clone()]);
                for (t, row) in some.iter().zip(back.chunks_exact(d)) {
                    dy[t * d..(t + 1) * d].copy_from_slice(row);
                }
            }
        }
        if !learn {
            return loss;
        }

        let g = &mut self.grads;
        let mut dx = zeros(d);
        norm_back(&x, &w[last.clone()], &dy, &mut dx, &mut g[last]);
        let all: Vec<Spots> = (0..layers).map(|l| spots_of(&self.cfg, l)).collect();
        for (t, s) in traces.iter().zip(all).rev() {
            let mut dact = zeros(h);
            linear_back(&t.act, &w[s.down.clone()], &dx, h, d, &mut dact, &mut g[s.down]);
            let (mut dgate, mut dup) = (zeros(h), zeros(h));
            let known = t.gate.iter().zip(&t.open).zip(&t.up);
            for (((dgate, dup), dact), ((gate, open), up)) in dgate.iter_mut().zip(&mut dup).zip(&dact).zip(known) {
                *dgate = dact * up * (open + gate * open * (1.0 - open));
                *dup = dact * gate * open;
            }
            let mut dn = zeros(d);
            linear_back(&t.n2, &w[s.gate.clone()], &dgate, d, h, &mut dn, &mut g[s.gate]);
            linear_back(&t.n2, &w[s.up.clone()], &dup, d, h, &mut dn, &mut g[s.up]);
            norm_back(&t.mid, &w[s.norm2.clone()], &dn, &mut dx, &mut g[s.norm2]);

            let mut dmix = zeros(d);
            linear_back(&t.mix, &w[s.o.clone()], &dx, d, d, &mut dmix, &mut g[s.o]);
            let (mut dq, mut dk, mut dv) = (zeros(d), zeros(d), zeros(d));
            let mut da = vec![0.0f32; n];
            for hh in 0..heads {
                let part = |m: usize| m * d + hh * head..m * d + (hh + 1) * head;
                for i in 0..n {
                    let att = &t.att[(hh * n + i) * n..(hh * n + i) * n + i + 1];
                    let mut mean = 0.0;
                    for (j, a) in att.iter().enumerate() {
                        da[j] = dot(&dmix[part(i)], &t.v[part(j)]);
                        mean += a * da[j];
                        axpy(*a, &dmix[part(i)], &mut dv[part(j)]);
                    }
                    for (j, a) in att.iter().enumerate() {
                        let k = a * (da[j] - mean) * scale;
                        axpy(k, &t.k[part(j)], &mut dq[part(i)]);
                        axpy(k, &t.q[part(i)], &mut dk[part(j)]);
                    }
                }
            }
            rope(&mut dq, d, head, 0, -1.0);
            rope(&mut dk, d, head, 0, -1.0);
            let mut dn = zeros(d);
            linear_back(&t.n1, &w[s.q.clone()], &dq, d, d, &mut dn, &mut g[s.q]);
            linear_back(&t.n1, &w[s.k.clone()], &dk, d, d, &mut dn, &mut g[s.k]);
            linear_back(&t.n1, &w[s.v.clone()], &dv, d, d, &mut dn, &mut g[s.v]);
            norm_back(&t.x, &w[s.norm1.clone()], &dn, &mut dx, &mut g[s.norm1]);
        }
        for (row, id) in dx.chunks_exact(d).zip(ids) {
            axpy(1.0, row, &mut g[*id as usize * d..(*id as usize + 1) * d]);
        }
        loss
    }

    /// One step of AdamW with the gradients that were gathered, which are then cleared.
    pub fn step(&mut self, rate: f32) {
        for l in [&mut self.grads, &mut self.first, &mut self.second] {
            l.resize(self.weights.len(), 0.0);
        }
        const B1: f32 = 0.9;
        const B2: f32 = 0.98;
        self.steps += 1;
        let size = dot(&self.grads, &self.grads).sqrt();
        let clip = if size > 1.0 { 1.0 / size } else { 1.0 };
        if !size.is_finite() {
            self.grads.fill(0.0);
            return;
        }
        let k1 = 1.0 / (1.0 - B1.powi(self.steps));
        let k2 = 1.0 / (1.0 - B2.powi(self.steps));
        let shrink = 1.0 - rate * 0.01;
        for (((w, g), m), v) in self.weights.iter_mut().zip(&mut self.grads).zip(&mut self.first).zip(&mut self.second) {
            let x = *g * clip;
            *g = 0.0;
            *m = B1 * *m + (1.0 - B1) * x;
            *v = B2 * *v + (1.0 - B2) * x * x;
            *w = *w * shrink - rate * *m * k1 / ((*v * k2).sqrt() + 1e-8);
        }
    }

    pub fn reader(&self) -> Reader<'_> {
        let n = self.cfg.layers * self.cfg.ctx * self.cfg.dim;
        Reader { model: self, k: vec![0.0; n], v: vec![0.0; n], at: 0 }
    }
}

fn spots_of(cfg: &Config, layer: usize) -> Spots {
    Model { cfg: *cfg, weights: Vec::new(), grads: Vec::new(), first: Vec::new(), second: Vec::new(), steps: 0 }.spots(layer)
}

/// Reads one token after the other and remembers what came before.
pub struct Reader<'a> {
    model: &'a Model,
    k: Vec<f32>,
    v: Vec<f32>,
    pub at: usize,
}

impl Reader<'_> {
    pub fn full(&self) -> bool {
        self.at >= self.model.cfg.ctx
    }
    /// The scores of the next token.
    pub fn read(&mut self, id: u32) -> Vec<f32> {
        let m = self.model;
        let w = &m.weights;
        let Config { vocab, dim: d, layers, heads, hidden: h, ctx, .. } = m.cfg;
        let head = m.cfg.head();
        let mut x = w[id as usize * d..(id as usize + 1) * d].to_vec();
        let (mut n, mut q, mut o) = (vec![0.0; d], vec![0.0; d], vec![0.0; d]);
        let (mut gate, mut up) = (vec![0.0; h], vec![0.0; h]);
        for l in 0..layers {
            let s = m.spots(l);
            let row = |t: usize| (l * ctx + t) * d..(l * ctx + t + 1) * d;
            norm(&x, &w[s.norm1], &mut n);
            linear(&n, &w[s.q], d, d, &mut q);
            linear(&n, &w[s.k], d, d, &mut self.k[row(self.at)]);
            linear(&n, &w[s.v], d, d, &mut self.v[row(self.at)]);
            rope(&mut q, d, head, self.at, 1.0);
            rope(&mut self.k[row(self.at)], d, head, self.at, 1.0);
            let mut mix = vec![0.0; d];
            for hh in 0..heads {
                let part = hh * head..(hh + 1) * head;
                let mut att: Vec<f32> = (0..=self.at).map(|t| dot(&q[part.clone()], &self.k[row(t)][part.clone()]) / (head as f32).sqrt()).collect();
                softmax(&mut att);
                for (t, a) in att.iter().enumerate() {
                    axpy(*a, &self.v[row(t)][part.clone()], &mut mix[part.clone()]);
                }
            }
            linear(&mix, &w[s.o], d, d, &mut o);
            axpy(1.0, &o, &mut x);
            norm(&x, &w[s.norm2], &mut n);
            linear(&n, &w[s.gate], d, h, &mut gate);
            linear(&n, &w[s.up], d, h, &mut up);
            for i in 0..h {
                gate[i] *= sigmoid(gate[i]) * up[i];
            }
            linear(&gate, &w[s.down], h, d, &mut o);
            axpy(1.0, &o, &mut x);
        }
        self.at += 1;
        norm(&x, &w[m.last_norm()], &mut n);
        let mut scores = vec![0.0; vocab];
        linear(&n, &w[m.table()], d, vocab, &mut scores);
        scores
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn small() -> Model {
        Model::new(Config { vocab: 256, dim: 16, layers: 2, heads: 2, hidden: 24, ctx: 12 }, 7)
    }

    /// The slope found by moving each weight a little must be the one the way back gives.
    #[test]
    fn gradients_are_right() {
        let mut m = small();
        for w in &mut m.weights {
            *w *= 6.0; // away from the flat start, so that every part matters
        }
        let ids: Vec<u32> = (0..9).map(|i| i * 29 % 256).collect();
        let next: Vec<u32> = (1..10).map(|i| i * 29 % 256).collect();
        let care: Vec<f32> = (0..9).map(|i| if i < 3 { 0.0 } else { 1.0 }).collect();
        m.loss(&ids, &next, &care, true);
        let found = m.grads.clone();
        let mut places = Vec::new();
        for l in 0..2 {
            let s = m.spots(l);
            for r in [s.norm1, s.q, s.k, s.v, s.o, s.norm2, s.gate, s.down, s.up] {
                let best = r.clone().max_by(|a, b| found[*a].abs().total_cmp(&found[*b].abs())).unwrap();
                places.push(best);
            }
        }
        places.push(m.table().max_by(|a, b| found[*a].abs().total_cmp(&found[*b].abs())).unwrap());
        places.push(m.last_norm().max_by(|a, b| found[*a].abs().total_cmp(&found[*b].abs())).unwrap());
        for i in places {
            let was = m.weights[i];
            let step = 4e-3 * was.abs().max(0.25);
            m.weights[i] = was + step;
            let a = m.loss(&ids, &next, &care, false);
            m.weights[i] = was - step;
            let b = m.loss(&ids, &next, &care, false);
            m.weights[i] = was;
            let slope = (a - b) / (2.0 * step);
            assert!((slope - found[i]).abs() < 0.02 * found[i].abs() + 2e-3, "weight {i}: moved {slope}, worked out {}", found[i]);
        }
    }

    #[test]
    fn one_by_one_is_the_same_as_all_at_once() {
        let mut m = small();
        let ids = [5u32, 80, 13, 200, 7];
        let next = [80u32, 13, 200, 7, 99];
        let whole = m.loss(&ids, &next, &[1.0; 5], false);
        let mut r = m.reader();
        let mut sum = 0.0;
        for (id, want) in ids.iter().zip(next) {
            let mut s = r.read(*id);
            softmax(&mut s);
            sum -= s[want as usize].ln() / 5.0;
        }
        assert!((whole - sum).abs() < 1e-4, "{whole} {sum}");
    }

    #[test]
    fn learns_a_line_by_heart() {
        let mut m = small();
        let ids = [10u32, 20, 30, 40, 50];
        let next = [20u32, 30, 40, 50, 60];
        let before = m.loss(&ids, &next, &[1.0; 5], false);
        for _ in 0..150 {
            m.loss(&ids, &next, &[1.0; 5], true);
            m.step(5e-3);
        }
        let after = m.loss(&ids, &next, &[1.0; 5], false);
        assert!(before > 5.0 && after < 0.1, "{before} {after}");
    }
}
