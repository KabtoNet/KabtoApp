//! What a GGUF file says about itself: any model from the internet, whatever its size. Only the beginning of the file is read.
//! The file may be damaged or made to hurt: every number in it is checked before it is used.
use std::io::{self, BufReader, Read, Seek, SeekFrom};

const TOO_LONG: u64 = 1 << 20;

#[derive(Debug, Default, PartialEq)]
pub struct About {
    pub kind: String,
    pub name: String,
    pub license: String,
    /// How many pieces of words it can read at a time.
    pub reads: u64,
    pub pieces: u64,
    pub weights: u64,
    /// Bits for each weight, from the size of the file.
    pub bits: f64,
    pub chats: bool,
}

enum Value {
    Number(u64),
    Text(String),
    /// The number of things in a list.
    List(u64),
    Other,
}

struct Reader<R> {
    from: BufReader<R>,
    size: u64,
}
type Res<T> = Result<T, &'static str>;
const SHORT: &str = "the file ends too early: it is damaged, or was not downloaded to its end";
const ODD: &str = "the file is damaged: a number in it cannot be right";

impl<R: Read + Seek> Reader<R> {
    fn bytes<const N: usize>(&mut self) -> Res<[u8; N]> {
        let mut b = [0; N];
        self.from.read_exact(&mut b).map_err(|_| SHORT)?;
        Ok(b)
    }
    fn u32(&mut self) -> Res<u32> {
        self.bytes().map(u32::from_le_bytes)
    }
    fn u64(&mut self) -> Res<u64> {
        self.bytes().map(u64::from_le_bytes)
    }
    fn skip(&mut self, n: u64) -> Res<()> {
        if n > self.size {
            return Err(ODD);
        }
        self.from.seek_relative(n as i64).map_err(|_| SHORT)
    }
    /// A text; of a very long one only that it is there.
    fn text(&mut self) -> Res<String> {
        let n = self.u64()?;
        if n > TOO_LONG {
            self.skip(n)?;
            return Ok(String::new());
        }
        let mut b = Vec::new();
        self.from.by_ref().take(n).read_to_end(&mut b).map_err(|_| SHORT)?;
        if b.len() as u64 != n {
            return Err(SHORT);
        }
        Ok(String::from_utf8_lossy(&b).into_owned())
    }
    fn value(&mut self, kind: u32) -> Res<Value> {
        Ok(match kind {
            0 | 1 | 7 => Value::Number(u64::from(self.bytes::<1>()?[0])),
            2 | 3 => Value::Number(u64::from(u16::from_le_bytes(self.bytes()?))),
            4 | 5 => Value::Number(u64::from(self.u32()?)),
            10 | 11 => Value::Number(self.u64()?),
            6 => self.skip(4).map(|()| Value::Other)?,
            12 => self.skip(8).map(|()| Value::Other)?,
            8 => Value::Text(self.text()?),
            9 => {
                let (of, n) = (self.u32()?, self.u64()?);
                match of {
                    0 | 1 | 7 => self.skip(n)?,
                    2 | 3 => self.skip(n.checked_mul(2).ok_or(ODD)?)?,
                    4..=6 => self.skip(n.checked_mul(4).ok_or(ODD)?)?,
                    10..=12 => self.skip(n.checked_mul(8).ok_or(ODD)?)?,
                    // Each text takes eight bytes at least, so a wrong number ends with the file.
                    8 => {
                        for _ in 0..n {
                            let long = self.u64()?;
                            self.skip(long)?;
                        }
                    }
                    _ => return Err("a list in it is of a kind that is not known here"),
                }
                Value::List(n)
            }
            _ => return Err("a value in it is of a kind that is not known here"),
        })
    }
}

/// None: it is no GGUF file at all.
pub fn read<R: Read + Seek>(mut from: R) -> io::Result<Option<Res<About>>> {
    let size = from.seek(SeekFrom::End(0))?;
    from.seek(SeekFrom::Start(0))?;
    let mut r = Reader { from: BufReader::with_capacity(64 * 1024, from), size };
    if r.bytes::<4>().ok() != Some(*b"GGUF") {
        return Ok(None);
    }
    Ok(Some(all(&mut r)))
}
fn all<R: Read + Seek>(r: &mut Reader<R>) -> Res<About> {
    if !(2..=3).contains(&r.u32()?) {
        return Err("it is a version of GGUF that is not known here");
    }
    let (tensors, facts) = (r.u64()?, r.u64()?);
    let mut a = About::default();
    for _ in 0..facts {
        let key = r.text()?;
        let kind = r.u32()?;
        match (key.as_str(), r.value(kind)?) {
            ("general.architecture", Value::Text(t)) => a.kind = t,
            ("general.name", Value::Text(t)) => a.name = t,
            ("general.license", Value::Text(t)) => a.license = t,
            ("tokenizer.chat_template", _) => a.chats = true,
            ("tokenizer.ggml.tokens", Value::List(n)) => a.pieces = n,
            (k, Value::Number(n)) if k.ends_with(".context_length") => a.reads = n,
            _ => {}
        }
    }
    let mut last = 0;
    for _ in 0..tensors {
        r.text()?;
        let sides = r.u32()?;
        if sides > 8 {
            return Err(ODD);
        }
        let mut n = 1u64;
        for _ in 0..sides {
            n = n.checked_mul(r.u64()?).ok_or(ODD)?;
        }
        a.weights = a.weights.checked_add(n).ok_or(ODD)?;
        r.u32()?;
        last = last.max(r.u64()?);
    }
    let from = r.from.stream_position().map_err(|_| SHORT)?;
    let left = r.size.checked_sub(from).ok_or(SHORT)?;
    if a.weights > 0 {
        a.bits = left as f64 * 8.0 / a.weights as f64;
        // Something must be left where the last matrix begins, and no format keeps a weight in less than one bit.
        if left <= last || a.bits < 1.0 {
            return Err(SHORT);
        }
    }
    Ok(a)
}

#[cfg(test)]
mod tests {
    use super::*;
    use kabto_engine::{file, model::{Config, Model}, tokenizer::Tokenizer};
    use std::io::Cursor;

    fn ours() -> Vec<u8> {
        let t = Tokenizer::learn("the cat and the hat and the cat", 262);
        let m = Model::new(Config { vocab: t.pieces.len(), dim: 8, layers: 1, heads: 2, hidden: 12, ctx: 8 }, 3);
        file::gguf(&m, &t, "a name")
    }
    #[test]
    fn reads_what_the_engine_writes() {
        let a = read(Cursor::new(ours())).unwrap().unwrap().unwrap();
        assert_eq!((a.kind.as_str(), a.name.as_str(), a.reads, a.chats), ("llama", "a name", 8, false));
        assert!(a.bits >= 32.0 && a.bits < 40.0 && a.weights > 2000 && a.pieces > 256);
        assert!(read(Cursor::new(b"KBT1....".to_vec())).unwrap().is_none());
        assert!(read(Cursor::new(vec![])).unwrap().is_none());
    }
    #[test]
    fn survives_damage() {
        let good = ours();
        for n in 4..good.len() - 64 {
            assert!(read(Cursor::new(&good[..n])).unwrap().unwrap().is_err(), "cut at {n}");
        }
        let head = 6000.min(good.len());
        let mut chance = kabto_engine::math::Rng::new(9);
        for _ in 0..20_000 {
            let mut b = good.clone();
            for _ in 0..1 + chance.below(3) {
                let i = 4 + chance.below(head - 4);
                if chance.below(2) == 0 { b[i] = chance.next() as u8 } else { b[i..i + 4].fill(0xff) }
            }
            let _ = read(Cursor::new(b)).unwrap();
        }
    }
}
