//! A byte-level BPE tokenizer, made from the text it will read. It splits words like GPT-2 does, so that
//! llama.cpp and Ollama cut a text into the same pieces when they open an exported model.
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BinaryHeap, HashMap},
};

#[derive(Default)]
pub struct Tokenizer {
    /// The bytes of each token. The first 256 are the single bytes.
    pub pieces: Vec<Vec<u8>>,
    /// Which two tokens each later token joins, in the order they were learned.
    pub merges: Vec<(u32, u32)>,
    rank: HashMap<(u32, u32), u32>,
}

/// GPT-2's rule: 's 't 're 've 'm 'll 'd | ?letters | ?numbers | ?other | spaces, the last one of which goes to the next word.
pub fn split(text: &str) -> Vec<&str> {
    let c: Vec<(usize, char)> = text.char_indices().collect();
    let at = |i: usize| c.get(i).map(|x| x.1);
    let byte = |i: usize| c.get(i).map_or(text.len(), |x| x.0);
    let kind = |ch: char| if ch.is_whitespace() { 0 } else if ch.is_alphabetic() { 1 } else if ch.is_numeric() { 2 } else { 3 };
    let mut out = Vec::new();
    let mut i = 0;
    while i < c.len() {
        let from = i;
        let ch = c[i].1;
        if ch == '\'' {
            let two = [at(i + 1), at(i + 2)];
            let n = match two {
                [Some('r'), Some('e')] | [Some('v'), Some('e')] | [Some('l'), Some('l')] => 3,
                [Some('s' | 't' | 'm' | 'd'), _] => 2,
                _ => 0,
            };
            if n > 0 {
                i += n;
                out.push(&text[byte(from)..byte(i)]);
                continue;
            }
        }
        let start = if ch == ' ' && at(i + 1).is_some_and(|n| !n.is_whitespace()) { i + 1 } else { i };
        let k = kind(c[start].1);
        if k != 0 {
            i = start + 1;
            while at(i).is_some_and(|n| kind(n) == k) {
                i += 1;
            }
        } else {
            while at(i).is_some_and(char::is_whitespace) {
                i += 1;
            }
            // The last space belongs to the word that follows.
            if i < c.len() && i - from > 1 {
                i -= 1;
            }
        }
        out.push(&text[byte(from)..byte(i)]);
    }
    out
}

impl Tokenizer {
    pub fn new(merges: Vec<(u32, u32)>) -> Self {
        let mut t = Tokenizer { pieces: (0..=255u8).map(|b| vec![b]).collect(), ..Default::default() };
        for m in merges {
            t.join(m);
        }
        t
    }

    fn join(&mut self, (a, b): (u32, u32)) {
        let id = self.pieces.len() as u32;
        let piece = [self.pieces[a as usize].as_slice(), &self.pieces[b as usize]].concat();
        self.pieces.push(piece);
        self.rank.insert((a, b), id);
        self.merges.push((a, b));
    }

    /// Learns the pairs that come most often, until there are `size` tokens or no pair comes twice.
    pub fn learn(text: &str, size: usize) -> Self {
        let mut t = Tokenizer::new(Vec::new());
        // BTreeMap: the same text always gives the same tokens, on every computer.
        let mut count: BTreeMap<&str, u32> = BTreeMap::new();
        for w in split(text) {
            *count.entry(w).or_default() += 1;
        }
        // All words in one row with a gap between them. Each place knows its neighbours, and each pair knows its places, so
        // that joining a pair costs as much as it is common, and not a walk through the whole text.
        let mut row = Row::default();
        let mut times: Vec<i64> = Vec::new();
        for (w, n) in count {
            row.ids.extend(w.bytes().map(u32::from).chain([GAP]));
            times.resize(row.ids.len(), i64::from(n));
        }
        row.link();
        let mut pairs: HashMap<(u32, u32), (i64, Vec<u32>)> = HashMap::new();
        let more = |pairs: &mut HashMap<(u32, u32), (i64, Vec<u32>)>, pair: (u32, u32), at: usize, n: i64| {
            if pair.0 != GAP && pair.1 != GAP {
                let p = pairs.entry(pair).or_default();
                p.0 += n;
                p.1.push(at as u32);
            }
        };
        let less = |pairs: &mut HashMap<(u32, u32), (i64, Vec<u32>)>, pair: (u32, u32), n: i64| {
            if let Some(p) = pairs.get_mut(&pair) {
                p.0 -= n;
                if p.0 <= 0 {
                    pairs.remove(&pair);
                }
            }
        };
        for i in 1..row.ids.len() {
            more(&mut pairs, (row.ids[i - 1], row.ids[i]), i - 1, times[i]);
        }
        while t.pieces.len() < size {
            let Some((&best, _)) = pairs.iter().filter(|x| x.1.0 > 1).max_by_key(|(p, n)| (n.0, Reverse(**p))) else { break };
            let id = t.pieces.len() as u32;
            t.join(best);
            let mut places = pairs.remove(&best).map_or_else(Vec::new, |p| p.1);
            places.sort_unstable(); // in "aaa" the first two are joined
            for at in places {
                let at = at as usize;
                if row.pair(at) != Some(best) {
                    continue; // it was joined with something else since
                }
                let (n, before, behind) = (times[at], row.before(at), row.id(row.next[row.next[at] as usize] as usize));
                less(&mut pairs, (before.1, best.0), n);
                less(&mut pairs, (best.1, behind), n);
                row.join(at, id);
                more(&mut pairs, (before.1, id), before.0, n);
                more(&mut pairs, (id, behind), at, n);
            }
        }
        t
    }

    pub fn encode(&self, text: &str) -> Vec<u32> {
        let mut out = Vec::new();
        let mut seen: HashMap<&str, Vec<u32>> = HashMap::new();
        for w in split(text) {
            let ids = seen.entry(w).or_insert_with(|| {
                if w.len() > LONG {
                    return self.encode_long(w);
                }
                let mut ids: Vec<u32> = w.bytes().map(u32::from).collect();
                while let Some((pair, id)) = ids.windows(2).filter_map(|p| self.rank.get(&(p[0], p[1])).map(|r| ((p[0], p[1]), *r))).min_by_key(|x| x.1) {
                    merge(&mut ids, pair, id);
                }
                ids
            });
            out.extend_from_slice(ids);
        }
        out
    }

    /// The same for a word that is a whole paragraph, as in Japanese or Chinese, or a long row of data: the next pair comes from
    /// a list in order, not from reading the word again. A new piece has a higher number than its parts, so the order is the same.
    fn encode_long(&self, w: &str) -> Vec<u32> {
        let mut row = Row { ids: w.bytes().map(u32::from).collect(), ..Row::default() };
        row.link();
        let rank = |row: &Row, at: usize| row.pair(at).and_then(|p| self.rank.get(&p)).map(|r| Reverse((*r, at as u32)));
        let mut todo: BinaryHeap<_> = (0..row.ids.len()).filter_map(|i| rank(&row, i)).collect();
        while let Some(Reverse((id, at))) = todo.pop() {
            let at = at as usize;
            if rank(&row, at) == Some(Reverse((id, at as u32))) {
                row.join(at, id);
                todo.extend(rank(&row, at));
                todo.extend(rank(&row, row.before(at).0));
            }
        }
        row.ids.into_iter().filter(|i| *i != GONE).collect()
    }

    pub fn decode(&self, ids: &[u32]) -> Vec<u8> {
        ids.iter().filter_map(|i| self.pieces.get(*i as usize)).flatten().copied().collect()
    }
}

/// Words above this many bytes are cut in the way for long ones.
const LONG: usize = 256;
/// Between two words, and where a token was joined to the one before.
const GAP: u32 = u32::MAX;
const GONE: u32 = u32::MAX - 1;

/// Tokens in a row that can be joined without moving the others.
#[derive(Default)]
struct Row {
    ids: Vec<u32>,
    next: Vec<u32>,
    last: Vec<u32>,
}
impl Row {
    fn link(&mut self) {
        let n = self.ids.len() as u32;
        self.next = (1..=n).chain([n]).collect();
        self.last = (0..=n).map(|i| i.wrapping_sub(1)).collect();
    }
    fn id(&self, at: usize) -> u32 {
        self.ids.get(at).copied().unwrap_or(GAP)
    }
    /// The place before, and its token.
    fn before(&self, at: usize) -> (usize, u32) {
        let b = self.last[at] as usize;
        (b, self.id(b))
    }
    fn pair(&self, at: usize) -> Option<(u32, u32)> {
        let a = self.id(at);
        let b = if a == GAP || a == GONE { GAP } else { self.id(self.next[at] as usize) };
        (b != GAP).then_some((a, b))
    }
    /// The token at this place and the next one become `id`.
    fn join(&mut self, at: usize, id: u32) {
        let gone = self.next[at] as usize;
        let next = self.next[gone];
        self.ids[at] = id;
        self.ids[gone] = GONE;
        self.next[at] = next;
        self.last[next as usize] = at as u32;
    }
}

fn merge(w: &mut Vec<u32>, pair: (u32, u32), id: u32) {
    let (mut from, mut to) = (0, 0);
    while from < w.len() {
        if from + 1 < w.len() && (w[from], w[from + 1]) == pair {
            w[to] = id;
            from += 2;
        } else {
            w[to] = w[from];
            from += 1;
        }
        to += 1;
    }
    w.truncate(to);
}

/// How GPT-2 writes a byte as a visible letter: the form in which model files keep their tokens.
pub fn visible(piece: &[u8]) -> String {
    let plain = |b: u32| matches!(b, 33..=126 | 161..=172 | 174..=255);
    piece
        .iter()
        .map(|&b| {
            let b = u32::from(b);
            let c = if plain(b) { b } else { 256 + (0..b).filter(|x| !plain(*x)).count() as u32 };
            char::from_u32(c).unwrap_or('?')
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_like_gpt2() {
        assert_eq!(split("I'll go,  it's 42!\n\nOk"), ["I", "'ll", " go", ",", " ", " it", "'s", " 42", "!", "\n", "\n", "Ok"]);
        assert_eq!(split("a   "), ["a", "   "]);
        assert_eq!(split("été 'x"), ["été", " '", "x"]);
    }

    #[test]
    fn gives_the_text_back() {
        let text = "The helmet, the kabuto; the café: naïve 日本 🙂 and the helmet again.\n";
        let t = Tokenizer::learn(text, 300);
        assert!(t.pieces.len() > 256);
        assert_eq!(t.decode(&t.encode(text)), text.as_bytes());
        assert!(t.encode(text).len() < text.len());
        let again = Tokenizer::new(t.merges.clone());
        assert_eq!(again.encode(text), t.encode(text));
    }

    /// The plain way to do it, as the book says: count all pairs, join the most common one, count again.
    #[test]
    fn learns_and_reads_like_the_plain_way() {
        let mut r = crate::math::Rng::new(5);
        for round in 0..60 {
            let letters: Vec<char> = if round % 2 == 0 { "ab ".chars().collect() } else { "日本語a。 é\n".chars().collect() };
            let text: String = (0..600).map(|_| letters[r.below(letters.len())]).collect();
            let text = if round % 5 == 0 { text.replace(' ', "") } else { text };
            let mut words: Vec<Vec<u32>> = split(&text).iter().map(|w| w.bytes().map(u32::from).collect()).collect();
            let mut merges = Vec::new();
            while merges.len() < 60 {
                let mut pairs: BTreeMap<(u32, u32), u32> = BTreeMap::new();
                words.iter().flat_map(|w| w.windows(2)).for_each(|p| *pairs.entry((p[0], p[1])).or_default() += 1);
                let Some((&best, _)) = pairs.iter().filter(|p| *p.1 > 1).max_by_key(|(p, n)| (**n, Reverse(**p))) else { break };
                words.iter_mut().for_each(|w| merge(w, best, 256 + merges.len() as u32));
                merges.push(best);
            }
            let t = Tokenizer::learn(&text, 316);
            assert_eq!(t.merges, merges, "round {round}");
            assert_eq!(t.encode(&text), words.concat());
            assert_eq!(split(&text).iter().flat_map(|w| t.encode_long(w)).collect::<Vec<_>>(), words.concat());
        }
    }

    /// The rule of crates/engine/proofs/src/Lib.antt, as it stands there. `merge` does the same in one list, without a copy.
    #[test]
    fn merges_like_the_proof() {
        fn rule(w: &[u32], pair: (u32, u32), id: u32) -> Vec<u32> {
            match w {
                [] => vec![],
                [x] => vec![*x],
                [x, y, rest @ ..] if (*x, *y) == pair => [vec![id], rule(rest, pair, id)].concat(),
                [x, rest @ ..] => [vec![*x], rule(rest, pair, id)].concat(),
            }
        }
        let mut r = crate::math::Rng::new(7);
        for _ in 0..20_000 {
            let mut w: Vec<u32> = (0..r.below(12)).map(|_| r.below(3) as u32).collect();
            let pair = (r.below(3) as u32, r.below(3) as u32);
            let want = rule(&w, pair, 9);
            merge(&mut w, pair, 9);
            assert_eq!(w, want);
        }
    }
}
