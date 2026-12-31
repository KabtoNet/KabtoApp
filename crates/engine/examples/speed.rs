//! How fast the engine is here, and a sum of the weights: the same sum means the same result.
//! cargo run --release -p kabto-engine --example speed [text file]
use kabto_engine::{file, model::Config, tokenizer::Tokenizer, trainer::Trainer};
use std::{hint::black_box, time::Instant};

fn main() {
    let text = std::env::args().nth(1).map_or_else(
        || ["01-text-becomes-numbers", "02-guess-the-next-piece", "03-learn-from-the-mistake", "04-know-when-to-stop"].map(|n| std::fs::read_to_string(format!("{}/../../docs/learn/{n}.md", env!("CARGO_MANIFEST_DIR"))).unwrap_or_default()).join("\n").repeat(4),
        |f| std::fs::read_to_string(f).expect("a text file"),
    );
    let time = |what: &str, times: u32, f: &mut dyn FnMut()| {
        f();
        let best = (0..3).map(|_| { let t = Instant::now(); (0..times).for_each(|_| f()); t.elapsed().as_secs_f64() / f64::from(times) }).fold(f64::MAX, f64::min);
        println!("{what:<34} {:>9.3} ms", best * 1e3);
    };
    println!("{} characters", text.len());
    time("learn 512 pieces", 1, &mut || { black_box(Tokenizer::learn(&text, 512)); });
    for (name, size, cfg) in [("small", 512, Config { vocab: 0, dim: 128, layers: 3, heads: 4, hidden: 336, ctx: 96 }), ("medium", 1024, Config { vocab: 0, dim: 192, layers: 4, heads: 6, hidden: 512, ctx: 128 })] {
        let mut t = Trainer::new(&text, size, cfg, 7).expect("enough text");
        println!("\n{name}: {} weights", t.model.weights.len());
        for i in 0..20 {
            t.study(4, i);
            t.model.step(2e-3);
        }
        let sum = t.model.weights.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, w| (h ^ u64::from(w.to_bits())).wrapping_mul(0x100_0000_01b3));
        println!("after 20 steps: sum {sum:016x}, exam {:.4}", t.exam(6));
        let mut seed = 0;
        time("one line, there and back", 6, &mut || { seed += 1; t.study(1, seed); });
        time("one line, only there", 6, &mut || { t.exam(1); });
        time("one step of the optimizer", 6, &mut || t.model.step(1e-9));
        time("write 200 pieces", 1, &mut || { black_box(t.write("The", 200, 0.7, 3)); });
        let packed = file::pack(&t.model, &t.tokens);
        time("open the file", 3, &mut || { black_box(file::unpack(&packed)); });
    }
}
