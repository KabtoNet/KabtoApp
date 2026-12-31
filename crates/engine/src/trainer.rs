//! One run: a text, a model that learns to go on writing it, and lessons that correct it.
use crate::math::{softmax, Rng};
use crate::model::{Config, Model};
use crate::tokenizer::Tokenizer;

pub struct Trainer {
    pub model: Model,
    pub tokens: Tokenizer,
    learn: Vec<u32>,
    held: Vec<u32>,
    lesson: Vec<(Vec<u32>, usize)>,
}

/// The size that learns most from a text of this many characters: how many pieces of words at most, and the model. The sizes
/// are those of app/js/engine.js, but the smallest one is only for less than 5,000 characters. crates/engine/README.md has the numbers.
pub fn fit(chars: usize) -> (usize, Config) {
    let (size, dim, layers, hidden) = if chars < 5_000 { (320, 96, 2, 256) } else if chars < 60_000 { (512, 96, 3, 256) } else { (1024, 128, 3, 336) };
    (size, Config { vocab: 0, dim, layers, heads: 4, hidden, ctx: 64 })
}

/// The exam is on the last tenth of what a trainer reads, and the end of a text is often unlike the rest: a list of names, a
/// footer. This puts every tenth part of the text to the end instead. The same is in app/js/engine.js.
pub fn spread(text: &str) -> String {
    let size = text.len().div_ceil(100).max(100);
    let (mut learn, mut test) = (String::with_capacity(text.len()), String::new());
    let (mut at, mut i) = (0, 0);
    while at < text.len() {
        let mut to = (at + size).min(text.len());
        while !text.is_char_boundary(to) {
            to += 1;
        }
        // A part ends with a line, or at least with a word, when there is an end nearby.
        let mut near = (to + size / 2).min(text.len());
        while !text.is_char_boundary(near) {
            near -= 1;
        }
        if to < text.len() {
            let rest = &text[to..near.max(to)];
            to += rest.find('\n').map(|n| n + 1).or_else(|| rest.find(' ')).unwrap_or(0);
        }
        if i % 10 == 5 { &mut test } else { &mut learn }.push_str(&text[at..to]);
        at = to;
        i += 1;
    }
    learn + &test
}

impl Trainer {
    /// `size` is the largest number of tokens; a short text gives fewer.
    pub fn new(text: &str, size: usize, mut cfg: Config, seed: u64) -> Option<Self> {
        let tokens = Tokenizer::learn(text, size);
        cfg.vocab = tokens.pieces.len();
        if !cfg.ok() {
            return None;
        }
        let mut t = Trainer { model: Model::new(cfg, seed), tokens, learn: Vec::new(), held: Vec::new(), lesson: Vec::new() };
        t.read(text).then_some(t)
    }

    pub fn open(model: Model, tokens: Tokenizer) -> Self {
        Trainer { model, tokens, learn: Vec::new(), held: Vec::new(), lesson: Vec::new() }
    }

    /// Keeps one part in ten aside: the model never learns from it, so it shows if it learned or only copied.
    pub fn read(&mut self, text: &str) -> bool {
        let ids = self.tokens.encode(text);
        let cut = ids.len() - ids.len() / 10;
        self.held = ids[cut..].to_vec();
        self.learn = ids[..cut].to_vec();
        self.learn.len() > 16
    }

    /// Another worker on the same model and the same text.
    pub fn twin(&self) -> Self {
        let model = Model::with(self.model.cfg, self.model.weights.clone());
        Trainer { model, tokens: Tokenizer::new(self.tokens.merges.clone()), learn: self.learn.clone(), held: Vec::new(), lesson: Vec::new() }
    }

    pub fn counts(&self) -> (usize, usize) {
        (self.learn.len(), self.held.len())
    }

    /// Adds up the gradients of `lines` pieces of the text, taken by chance.
    pub fn study(&mut self, lines: usize, seed: u64) -> f32 {
        if self.learn.len() < 2 || lines == 0 {
            return f32::NAN;
        }
        let ctx = self.model.cfg.ctx.min(self.learn.len() - 1);
        let mut rng = Rng::new(seed);
        let care = vec![1.0; ctx];
        let mut sum = 0.0;
        for _ in 0..lines {
            let at = rng.below(self.learn.len() - ctx);
            sum += self.model.loss(&self.learn[at..at + ctx], &self.learn[at + 1..at + ctx + 1], &care, true);
        }
        self.share(1.0 / lines as f32);
        sum / lines as f32
    }

    fn share(&mut self, k: f32) {
        self.model.grads.iter_mut().for_each(|g| *g *= k);
    }

    /// The loss on the part that was kept aside, on at most `lines` pieces.
    pub fn exam(&mut self, lines: usize) -> f32 {
        let ctx = self.model.cfg.ctx.min(self.held.len().saturating_sub(1));
        if ctx < 4 {
            return f32::NAN;
        }
        let all = (self.held.len() - 1) / ctx;
        let take = all.min(lines.max(1));
        let care = vec![1.0; ctx];
        let mut sum = 0.0;
        for i in 0..take {
            let at = i * all / take * ctx;
            sum += self.model.loss(&self.held[at..at + ctx], &self.held[at + 1..at + ctx + 1], &care, false);
        }
        sum / take as f32
    }

    /// Adds a correction: after `ask`, it should say `answer`.
    pub fn teach(&mut self, ask: &str, answer: &str) -> bool {
        let mut ids = self.tokens.encode(ask);
        let keep = self.model.cfg.ctx / 2;
        if ids.len() > keep {
            ids.drain(..ids.len() - keep);
        }
        let from = ids.len();
        ids.extend(self.tokens.encode(answer));
        ids.truncate(self.model.cfg.ctx + 1);
        if from == 0 || ids.len() <= from {
            return false;
        }
        self.lesson.push((ids, from));
        true
    }

    /// One step on every lesson, with a little of the text so that the rest is not forgotten.
    pub fn repeat(&mut self, rate: f32, seed: u64) -> f32 {
        let mut sum = 0.0;
        for (ids, from) in &self.lesson {
            let care: Vec<f32> = (1..ids.len()).map(|i| if i >= *from { 1.0 } else { 0.0 }).collect();
            sum += self.model.loss(&ids[..ids.len() - 1], &ids[1..], &care, true);
        }
        let n = self.lesson.len().max(1) as f32;
        if self.learn.len() > 16 {
            self.share(1.0 / n);
            let lesson = std::mem::take(&mut self.model.grads);
            self.study(4, seed);
            for (g, l) in self.model.grads.iter_mut().zip(&lesson) {
                *g = 0.5 * *g + 0.5 * l;
            }
        }
        self.model.step(rate);
        sum / n
    }

    /// Does it say every correction now, word for word, when it always takes the likeliest piece?
    pub fn knows(&self) -> bool {
        self.lesson.iter().all(|(ids, from)| {
            let mut reader = self.model.reader();
            let mut scores = Vec::new();
            ids[..ids.len() - 1].iter().enumerate().all(|(i, id)| {
                scores = reader.read(*id);
                i + 1 < *from || (0..scores.len()).max_by(|a, b| scores[*a].total_cmp(&scores[*b])) == Some(ids[i + 1] as usize)
            })
        })
    }

    /// Goes on writing after `start`. The least likely words are left out; `heat` 0 always takes the likeliest.
    pub fn write(&self, start: &str, count: usize, heat: f32, seed: u64) -> Vec<u8> {
        let mut out = Vec::new();
        self.write_each(start, count, heat, seed, |piece| {
            out.extend_from_slice(piece);
            true
        });
        out
    }

    /// The same, piece by piece as they come. A piece can end in the middle of a letter. `each` says whether to go on.
    /// Gives how many pieces were read and written.
    pub fn write_each(&self, start: &str, count: usize, heat: f32, seed: u64, mut each: impl FnMut(&[u8]) -> bool) -> (usize, usize) {
        let mut ids = self.tokens.encode(if start.is_empty() { "\n" } else { start });
        let ctx = self.model.cfg.ctx;
        if ids.len() > ctx / 2 {
            ids.drain(..ids.len() - ctx / 2);
        }
        let from = ids.len();
        let mut rng = Rng::new(seed);
        let mut reader = self.model.reader();
        let mut scores = Vec::new();
        for id in &ids {
            scores = reader.read(*id);
        }
        while ids.len() - from < count {
            let id = choose(&mut scores, heat, &mut rng);
            ids.push(id);
            if !each(&self.tokens.pieces[id as usize]) || ids.len() - from == count {
                break;
            }
            if reader.full() {
                reader = self.model.reader();
                for id in &ids[ids.len() - ctx / 2..ids.len() - 1] {
                    reader.read(*id);
                }
            }
            scores = reader.read(id);
        }
        (from, ids.len() - from)
    }
}

fn choose(scores: &mut [f32], heat: f32, rng: &mut Rng) -> u32 {
    const KEEP: usize = 24;
    let mut order: Vec<usize> = (0..scores.len()).collect();
    order.sort_unstable_by(|a, b| scores[*b].total_cmp(&scores[*a]));
    if heat <= 0.0 {
        return order[0] as u32;
    }
    order.truncate(KEEP);
    let mut chance: Vec<f32> = order.iter().map(|i| scores[*i] / heat).collect();
    softmax(&mut chance);
    let mut left = rng.unit();
    for (i, c) in order.iter().zip(&chance) {
        left -= c;
        if left <= 0.0 {
            return *i as u32;
        }
    }
    order[0] as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn odd_texts() {
        let cfg = Config { vocab: 0, dim: 16, layers: 1, heads: 2, hidden: 24, ctx: 16 };
        for no in ["", " ", "\n", "a", "ab ab"] {
            assert!(Trainer::new(no, 300, cfg, 1).is_none(), "{no:?}");
        }
        let mut learned = 0;
        for text in ["a".repeat(3000), " ".repeat(3000), "\u{0}".repeat(500), "日本🙂".repeat(300), "'".repeat(700), "é\r\n\t".repeat(200)] {
            // One letter again and again becomes a handful of pieces: refused, like a short text.
            let Some(mut t) = Trainer::new(&text, 300, cfg, 1) else { continue };
            learned += 1;
            assert_eq!(t.tokens.decode(&t.tokens.encode(&text)), text.as_bytes());
            assert!(t.study(1, 1).is_finite());
            t.exam(3);
            t.model.step(1e-3);
            for start in ["", "\u{0}", "🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂", "never seen: 42"] {
                t.write(start, 40, 1.0, u64::MAX);
                assert_eq!(t.write(start, 0, 1.0, 1), b"");
            }
            assert!(!t.teach("", "x") && !t.teach("x", ""));
        }
        assert!(learned >= 2, "{learned}");
        // Without a text there is nothing to study, and nobody has to know that before calling.
        let t = Trainer::new(&"one two ".repeat(50), 300, cfg, 1).unwrap();
        let mut open = Trainer::open(Model::with(t.model.cfg, t.model.weights), t.tokens);
        assert!(open.study(3, 1).is_nan() && open.exam(3).is_nan() && open.repeat(1e-3, 1).is_finite() && open.knows());
    }

    #[test]
    fn the_part_for_the_exam_comes_from_the_whole_text() {
        let sorted = |t: &str| { let mut c: Vec<char> = t.chars().collect(); c.sort_unstable(); c };
        let lines: String = (0..5000).map(|i| format!("line {i}\n")).collect();
        for t in ["", "a", "é", "🙂🙂🙂🙂 ab ", "日本語", " ", "\n", &lines] {
            for n in [1, 40, 3000 / t.len().max(1)] {
                let t = t.repeat(n);
                assert_eq!(sorted(&spread(&t)), sorted(&t));
            }
        }
        let s = spread(&lines);
        let held: Vec<u32> = s[s.len() * 9 / 10..].split_whitespace().filter_map(|w| w.parse().ok()).collect();
        assert!(held.iter().any(|n| *n < 500) && held.iter().any(|n| *n > 4500));
        for n in [0, 4_999, 5_000, 60_000, 3_000_000] {
            let (size, cfg) = fit(n);
            assert!(Config { vocab: size, ..cfg }.ok());
        }
    }

    #[test]
    fn piece_by_piece_is_the_same_text() {
        let t = Trainer::new(&"one two three ".repeat(50), 300, Config { vocab: 0, dim: 16, layers: 1, heads: 2, hidden: 24, ctx: 16 }, 1).unwrap();
        let mut n = 0;
        t.write_each("one", 50, 0.7, 1, |_| {
            n += 1;
            n < 7
        });
        assert_eq!(n, 7);
    }

    #[test]
    fn learns_a_text_then_a_correction() {
        let text = "The smith folds the iron. The smith cools the iron. The rider ties the helmet. The rider lifts the helmet.\n".repeat(12);
        let cfg = Config { vocab: 0, dim: 48, layers: 2, heads: 4, hidden: 96, ctx: 32 };
        let mut t = Trainer::new(&text, 320, cfg, 1).unwrap();
        let before = t.exam(8);
        for i in 0..120 {
            t.study(4, i);
            t.model.step(4e-3);
        }
        assert!(t.exam(8) < before / 6.0, "{before} {}", t.exam(8));
        assert!(String::from_utf8_lossy(&t.write("The smith", 12, 0.0, 1)).starts_with(" folds the iron.") || String::from_utf8_lossy(&t.write("The smith", 12, 0.0, 1)).starts_with(" cools the iron."));
        assert!(t.teach("The helmet is made of", " black iron."));
        assert!(!t.knows());
        let mut n = 0;
        while !t.knows() && n < 80 {
            t.repeat(2e-3, n);
            n += 1;
        }
        let said = t.write("The helmet is made of", 8, 0.0, 1);
        assert!(String::from_utf8_lossy(&said).starts_with(" black iron."), "{}", String::from_utf8_lossy(&said));
        assert!(t.exam(8) < 0.6, "it forgot the text: {}", t.exam(8));
    }
}
