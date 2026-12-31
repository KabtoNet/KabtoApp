//! Two files for a trained model: Kabto's own, to open it again here, and GGUF, for Ollama, Jan, LM Studio and llama.cpp.
use crate::model::{Config, Model, ROPE_BASE};
use crate::tokenizer::{visible, Tokenizer};

const MAGIC: &[u8; 4] = b"KBT1";
/// The most bytes in one piece, in a file that is opened here.
const LONGEST: usize = 4096;

pub fn pack(m: &Model, t: &Tokenizer) -> Vec<u8> {
    let c = m.cfg;
    let mut out = MAGIC.to_vec();
    for n in [c.vocab, c.dim, c.layers, c.heads, c.hidden, c.ctx, t.merges.len()] {
        out.extend((n as u32).to_le_bytes());
    }
    for (a, b) in &t.merges {
        out.extend(a.to_le_bytes());
        out.extend(b.to_le_bytes());
    }
    out.extend(m.weights.iter().flat_map(|w| w.to_le_bytes()));
    out
}

/// Opens a file that may come from anyone: every number is checked before it is used.
pub fn unpack(data: &[u8]) -> Option<(Model, Tokenizer)> {
    let rest = data.strip_prefix(MAGIC)?;
    let mut nums = rest.chunks_exact(4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    let mut next = || nums.next();
    let mut head = [0usize; 7];
    for h in &mut head {
        *h = next()? as usize;
    }
    let [vocab, dim, layers, heads, hidden, ctx, count] = head;
    let cfg = Config { vocab, dim, layers, heads, hidden, ctx };
    if !cfg.ok() || count != vocab - 256 || rest.len() != 4 * (7 + 2 * count + cfg.size()) {
        return None;
    }
    let mut merges = Vec::with_capacity(count);
    // How long each piece will be, known before any is made: forty pairs of a piece with itself would be a thousand gigabytes.
    let mut long = vec![1usize; 256];
    for _ in 0..count {
        let pair = (next()?, next()?);
        let n = long.get(pair.0 as usize)? + long.get(pair.1 as usize)?;
        if n > LONGEST {
            return None;
        }
        long.push(n);
        merges.push(pair);
    }
    let weights: Vec<f32> = nums.map(f32::from_bits).collect();
    if weights.iter().any(|w| !w.is_finite()) {
        return None;
    }
    Some((Model::with(cfg, weights), Tokenizer::new(merges)))
}

enum Value<'a> {
    U32(u32),
    F32(f32),
    Text(&'a str),
    Texts(Vec<String>),
    Ints(Vec<i32>),
}

pub fn gguf(m: &Model, t: &Tokenizer, name: &str) -> Vec<u8> {
    let c = m.cfg;
    let words = |s: String, out: &mut Vec<u8>| {
        out.extend((s.len() as u64).to_le_bytes());
        out.extend(s.as_bytes());
    };
    let mut pieces: Vec<String> = t.pieces.iter().map(|p| visible(p)).collect();
    let end = pieces.len() as u32;
    pieces.push("<|endoftext|>".into()); // llama.cpp wants a token that ends a text
    let mut kinds = vec![1i32; pieces.len()];
    kinds[end as usize] = 3;
    let merges = t.merges.iter().map(|(a, b)| format!("{} {}", pieces[*a as usize], pieces[*b as usize])).collect();
    use Value::{Ints, Text, Texts, F32, U32};
    let facts: Vec<(&str, Value)> = vec![
        ("general.architecture", Text("llama")),
        ("general.name", Text(name)),
        ("general.file_type", U32(0)),
        ("llama.context_length", U32(c.ctx as u32)),
        ("llama.embedding_length", U32(c.dim as u32)),
        ("llama.block_count", U32(c.layers as u32)),
        ("llama.feed_forward_length", U32(c.hidden as u32)),
        ("llama.attention.head_count", U32(c.heads as u32)),
        ("llama.attention.head_count_kv", U32(c.heads as u32)),
        ("llama.attention.layer_norm_rms_epsilon", F32(1e-5)),
        ("llama.rope.dimension_count", U32(c.head() as u32)),
        ("llama.rope.freq_base", F32(ROPE_BASE)),
        ("llama.vocab_size", U32(end + 1)),
        ("tokenizer.ggml.model", Text("gpt2")),
        ("tokenizer.ggml.pre", Text("gpt-2")),
        ("tokenizer.ggml.tokens", Texts(pieces)),
        ("tokenizer.ggml.token_type", Ints(kinds)),
        ("tokenizer.ggml.merges", Texts(merges)),
        ("tokenizer.ggml.bos_token_id", U32(end)),
        ("tokenizer.ggml.eos_token_id", U32(end)),
    ];
    let mut table = m.weights[m.table()].to_vec();
    table.extend(vec![0.0; c.dim]); // the row of the added token
    let mut tensors: Vec<(String, Vec<u64>, &[f32])> = vec![("token_embd.weight".into(), vec![c.dim as u64, u64::from(end) + 1], &table)];
    let (d, h) = (c.dim as u64, c.hidden as u64);
    for l in 0..c.layers {
        let s = m.spots(l);
        for (n, shape, r) in [
            ("attn_norm", vec![d], s.norm1), ("attn_q", vec![d, d], s.q), ("attn_k", vec![d, d], s.k), ("attn_v", vec![d, d], s.v),
            ("attn_output", vec![d, d], s.o), ("ffn_norm", vec![d], s.norm2), ("ffn_gate", vec![d, h], s.gate), ("ffn_down", vec![h, d], s.down), ("ffn_up", vec![d, h], s.up),
        ] {
            tensors.push((format!("blk.{l}.{n}.weight"), shape, &m.weights[r]));
        }
    }
    tensors.push(("output_norm.weight".into(), vec![d], &m.weights[m.last_norm()]));

    let mut out = b"GGUF".to_vec();
    out.extend(3u32.to_le_bytes());
    out.extend((tensors.len() as u64).to_le_bytes());
    out.extend((facts.len() as u64).to_le_bytes());
    for (key, value) in facts {
        words(key.into(), &mut out);
        match value {
            U32(v) => {
                out.extend(4u32.to_le_bytes());
                out.extend(v.to_le_bytes());
            }
            F32(v) => {
                out.extend(6u32.to_le_bytes());
                out.extend(v.to_le_bytes());
            }
            Text(v) => {
                out.extend(8u32.to_le_bytes());
                words(v.into(), &mut out);
            }
            Texts(v) => {
                out.extend([9u32.to_le_bytes(), 8u32.to_le_bytes()].concat());
                out.extend((v.len() as u64).to_le_bytes());
                v.into_iter().for_each(|s| words(s, &mut out));
            }
            Ints(v) => {
                out.extend([9u32.to_le_bytes(), 5u32.to_le_bytes()].concat());
                out.extend((v.len() as u64).to_le_bytes());
                out.extend(v.iter().flat_map(|i| i.to_le_bytes()));
            }
        }
    }
    let mut at = 0u64;
    for (name, shape, data) in &tensors {
        words(name.clone(), &mut out);
        out.extend((shape.len() as u32).to_le_bytes());
        shape.iter().for_each(|n| out.extend(n.to_le_bytes()));
        out.extend(0u32.to_le_bytes()); // plain 32-bit numbers
        out.extend(at.to_le_bytes());
        at += (data.len() as u64 * 4).next_multiple_of(32);
    }
    let fill = |out: &mut Vec<u8>| out.resize(out.len().next_multiple_of(32), 0);
    fill(&mut out);
    for (_, _, data) in &tensors {
        out.extend(data.iter().flat_map(|w| w.to_le_bytes()));
        fill(&mut out);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_what_it_wrote_and_nothing_else() {
        let t = Tokenizer::learn("the cat and the hat and the cat", 262);
        let m = Model::new(Config { vocab: t.pieces.len(), dim: 8, layers: 1, heads: 2, hidden: 12, ctx: 8 }, 3);
        let data = pack(&m, &t);
        let (m2, t2) = unpack(&data).unwrap();
        assert_eq!((m2.cfg, &m2.weights, &t2.merges), (m.cfg, &m.weights, &t.merges));
        assert!(unpack(&data[..data.len() - 1]).is_none());
        assert!(unpack(b"KBT1").is_none());
        for i in (4..24).chain(28..32) {
            // 24 to 27 is the length it reads: another one is not an error
            let mut bad = data.clone();
            bad[i] ^= 0xff;
            assert!(unpack(&bad).is_none(), "byte {i}");
        }
    }

    #[test]
    fn a_small_file_cannot_ask_for_all_memory() {
        // 60 tokens, each twice as long as the one before: 2^60 bytes from a file of 3 KB.
        let (count, cfg) = (60u32, Config { vocab: 316, dim: 2, layers: 1, heads: 1, hidden: 1, ctx: 2 });
        let mut data = MAGIC.to_vec();
        for n in [316, 2, 1, 1, 1, 2, count] {
            data.extend(n.to_le_bytes());
        }
        for i in 0..count {
            let before = if i == 0 { 97 } else { 255 + i };
            data.extend([before.to_le_bytes(), before.to_le_bytes()].concat());
        }
        data.extend(vec![0u8; 4 * cfg.size()]);
        assert!(data.len() < 4000 && unpack(&data).is_none());
    }

    /// Damage in any place: the file is refused, or the model still writes something. It never stops the program.
    #[test]
    fn survives_damage() {
        let t = Tokenizer::learn(&"the cat and the hat and the cat ".repeat(5), 270);
        let m = Model::new(Config { vocab: t.pieces.len(), dim: 4, layers: 1, heads: 1, hidden: 6, ctx: 6 }, 3);
        let good = pack(&m, &t);
        let mut chance = crate::math::Rng::new(11);
        let mut opened = 0;
        for i in 0..4000 {
            let mut bad = good.clone();
            for _ in 0..1 + chance.below(4) {
                // Half of them near the start, where the numbers are that say how large everything is.
                let at = if i % 2 == 0 { chance.below(32 + 8 * t.merges.len()) } else { chance.below(bad.len()) };
                bad[at] = chance.next() as u8;
            }
            if i % 5 == 0 {
                bad.truncate(chance.below(bad.len()));
            }
            if let Some((m, t)) = unpack(&bad) {
                opened += 1;
                let mut t = crate::trainer::Trainer::open(m, t);
                assert!(!t.write("the cat", 9, [0.0, 0.7, f32::NAN, 1e-30, f32::INFINITY][i % 5], 1).is_empty());
                gguf(&t.model, &t.tokens, "x");
                t.read("the cat and the hat");
                if t.teach("the", " hat") {
                    t.repeat(1e-3, 1);
                }
            }
        }
        assert!(opened > 500, "{opened}");
    }

    /// The largest numbers a weight can have: what it says makes no sense, but it says it.
    #[test]
    fn huge_weights_do_not_stop_it() {
        let t = Tokenizer::learn("the cat and the hat and the cat", 262);
        let mut m = Model::new(Config { vocab: t.pieces.len(), dim: 8, layers: 2, heads: 2, hidden: 12, ctx: 8 }, 3);
        m.weights.iter_mut().for_each(|w| *w = f32::MAX.copysign(*w));
        let (m, t) = unpack(&pack(&m, &t)).unwrap();
        let t = crate::trainer::Trainer::open(m, t);
        assert!(!t.write("the", 20, 0.7, 1).is_empty() && !t.write("", 20, 0.0, 1).is_empty());
    }
}
