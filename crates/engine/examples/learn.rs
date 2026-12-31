//! How well `kabto train` learns, and in what time: a size and a plan that fit the text, beside the one size for all of version 0.3.
//! One part in ten is taken out of each text first. No training and no choice sees it, and the number is how wrong the model is
//! on it, in nats for each byte: lower is better.
//! cargo run --release -p kabto-engine --example learn [text files]
use kabto_engine::{
    model::Config,
    team::{train, Plan},
    tokenizer::Tokenizer,
    trainer::{fit, spread, Trainer},
};
use std::time::Instant;

/// Every tenth part of the text, beginning with `first`, and what is left.
fn apart(text: &str, first: usize) -> (String, String) {
    let (mut test, mut rest) = (String::new(), String::new());
    let c: Vec<char> = text.chars().collect();
    for (i, part) in c.chunks(c.len().div_ceil(100).max(100)).enumerate() {
        if i % 10 == first { &mut test } else { &mut rest }.extend(part);
    }
    (rest, test)
}
/// Each piece is guessed once, after at least half a line of the text before it.
fn wrong(t: &mut Trainer, test: &str) -> f32 {
    let ids = Tokenizer::new(t.tokens.merges.clone()).encode(test);
    let ctx = t.model.cfg.ctx.min(ids.len() - 1);
    let half = ctx / 2;
    let care: Vec<f32> = (0..ctx).map(|i| if i < half { 0.0 } else { 1.0 }).collect();
    let (mut sum, mut bytes) = (0.0, 0);
    for at in (0..ids.len() - ctx).step_by(ctx - half) {
        sum += t.model.loss(&ids[at..at + ctx], &ids[at + 1..at + ctx + 1], &care, false) * (ctx - half) as f32;
        bytes += t.tokens.decode(&ids[at + half + 1..at + ctx + 1]).len();
    }
    sum / bytes as f32
}

fn main() {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../../");
    let read = |f: &str| std::fs::read_to_string(f).unwrap_or_default();
    let folder = |f: &str| {
        let mut all: Vec<_> = std::fs::read_dir(format!("{root}{f}")).into_iter().flatten().flatten().map(|f| f.path()).filter(|f| !f.ends_with("questions.txt")).collect();
        all.sort();
        all.iter().map(|f| std::fs::read_to_string(f).unwrap_or_default()).collect::<String>()
    };
    let mut texts: Vec<(String, String)> = std::env::args().skip(1).map(|f| (f.clone(), read(&f))).collect();
    if texts.is_empty() {
        texts.push(("a handbook".into(), read(&format!("{root}tests/library/handbook.md"))));
        texts.push(("notes, eight languages".into(), folder("tests/library")));
        texts.push(("code".into(), read(&format!("{root}crates/engine/src/solid.rs"))));
        texts.push(("the docs of the app".into(), folder("docs/site")));
    }
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    println!("{:<26}{:>10}{:>18}{:>18}", "", "bytes", "one size", "fitted");
    for (name, text) in &texts {
        let mut line = format!("{name:<26}{:>10}", text.len());
        for new in [false, true] {
            let (mut sum, began) = (0.0, Instant::now());
            for (first, seed) in [(8, 7), (2, 7), (4, 8)] {
                let (rest, test) = apart(text, first);
                let chars = rest.chars().count();
                let small = Config { vocab: 0, dim: 128, layers: 3, heads: 4, hidden: 336, ctx: 96 };
                let (rest, (size, cfg), plan) = if new { (spread(&rest), fit(chars), Plan::fit(chars, threads)) } else { (rest, (512, small), Plan { steps: 200, lines: 12, threads, rate: 3e-3, early: false }) };
                let mut t = Trainer::new(&rest, size, cfg, seed).expect("enough text");
                train(&mut t, &plan, |_| {});
                sum += wrong(&mut t, &test);
            }
            line += &format!("{:>10.3} {:>5.1} s", sum / 3.0, began.elapsed().as_secs_f32() / 3.0);
        }
        println!("{line}");
    }
}
