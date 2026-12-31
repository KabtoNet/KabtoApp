//! JSON, read and written without a library. What comes from outside may be broken or made to hurt: the depth has a limit,
//! and a mistake is an error with its line, never a stop.
use std::fmt;

#[derive(Clone, Debug, PartialEq)]
pub enum Json {
    Null,
    Bool(bool),
    Number(f64),
    Text(String),
    List(Vec<Json>),
    /// In the order of the file.
    Object(Vec<(String, Json)>),
}
use Json::{Bool, List, Null, Number, Object, Text};

const DEEPEST: usize = 64;

impl Json {
    pub fn read(text: &str) -> Result<Json, String> {
        let text = text.strip_prefix('\u{feff}').unwrap_or(text); // Windows editors like to put it there
        let mut r = Reader { text, at: 0 };
        let done = r.value(0).and_then(|v| {
            r.space();
            if r.at < text.len() { Err("something follows the end") } else { Ok(v) }
        });
        done.map_err(|why| format!("line {}: {why}", 1 + text.as_bytes()[..r.at.min(text.len())].iter().filter(|b| **b == b'\n').count()))
    }
    pub fn get(&self, name: &str) -> Option<&Json> {
        // The last one counts when a name comes twice, as in a browser.
        self.object()?.iter().rev().find(|m| m.0 == name).map(|m| &m.1)
    }
    pub fn text(&self) -> Option<&str> {
        if let Text(t) = self { Some(t) } else { None }
    }
    pub fn list(&self) -> Option<&[Json]> {
        if let List(l) = self { Some(l) } else { None }
    }
    pub fn object(&self) -> Option<&[(String, Json)]> {
        if let Object(o) = self { Some(o) } else { None }
    }
}

struct Reader<'a> {
    text: &'a str,
    at: usize,
}
type Read<T> = Result<T, &'static str>;
impl Reader<'_> {
    fn now(&self) -> Option<u8> {
        self.text.as_bytes().get(self.at).copied()
    }
    fn space(&mut self) {
        while matches!(self.now(), Some(b' ' | b'\t' | b'\r' | b'\n')) {
            self.at += 1;
        }
    }
    fn value(&mut self, deep: usize) -> Read<Json> {
        if deep > DEEPEST {
            return Err("too many brackets inside each other");
        }
        self.space();
        match self.now() {
            Some(b'"') => Ok(Text(self.string()?)),
            Some(b'{') => {
                let mut all = Vec::new();
                self.list(b'}', |r| {
                    r.space();
                    if r.now() != Some(b'"') {
                        return Err("a name between quotes is expected");
                    }
                    let name = r.string()?;
                    r.space();
                    if r.now() != Some(b':') {
                        return Err("a : is expected after the name");
                    }
                    r.at += 1;
                    all.push((name, r.value(deep + 1)?));
                    Ok(())
                })?;
                Ok(Object(all))
            }
            Some(b'[') => {
                let mut all = Vec::new();
                self.list(b']', |r| {
                    all.push(r.value(deep + 1)?);
                    Ok(())
                })?;
                Ok(List(all))
            }
            Some(b'-' | b'0'..=b'9') => {
                let from = self.at;
                while matches!(self.now(), Some(b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')) {
                    self.at += 1;
                }
                self.text[from..self.at].parse().ok().filter(|n: &f64| n.is_finite()).map(Number).ok_or("this is not a number")
            }
            Some(b'/') => Err("comments are not part of JSON: remove them"),
            None => Err("the text ends too early"),
            _ => {
                for (word, v) in [("true", Bool(true)), ("false", Bool(false)), ("null", Null)] {
                    if self.text[self.at..].starts_with(word) {
                        self.at += word.len();
                        return Ok(v);
                    }
                }
                Err("a value is expected")
            }
        }
    }
    /// From an opening bracket to behind the closing one.
    fn list(&mut self, end: u8, mut one: impl FnMut(&mut Self) -> Read<()>) -> Read<()> {
        self.at += 1;
        self.space();
        if self.now() == Some(end) {
            self.at += 1;
            return Ok(());
        }
        loop {
            one(self)?;
            self.space();
            match self.now() {
                Some(b',') => self.at += 1,
                Some(b) if b == end => {
                    self.at += 1;
                    return Ok(());
                }
                None => return Err("the text ends too early"),
                _ => return Err("a comma or a closing bracket is expected"),
            }
        }
    }
    fn string(&mut self) -> Read<String> {
        self.at += 1;
        let mut out = String::new();
        loop {
            let from = self.at;
            // Every byte we stop at is a whole character, so the cuts are always between characters.
            while self.now().is_some_and(|b| b != b'"' && b != b'\\' && b >= 0x20) {
                self.at += 1;
            }
            out.push_str(&self.text[from..self.at]);
            match self.now() {
                Some(b'"') => {
                    self.at += 1;
                    return Ok(out);
                }
                Some(b'\\') => {
                    let c = self.text.as_bytes().get(self.at + 1).copied();
                    self.at += 2;
                    out.push(match c {
                        Some(b'n') => '\n',
                        Some(b't') => '\t',
                        Some(b'r') => '\r',
                        Some(b'b') => '\u{8}',
                        Some(b'f') => '\u{c}',
                        Some(c @ (b'"' | b'\\' | b'/')) => c as char,
                        Some(b'u') => self.unicode()?,
                        _ => {
                            self.at -= 1;
                            return Err("\\ is followed by something unknown. In a Windows path, write \\\\ or /");
                        }
                    });
                }
                None => return Err("a text has no closing quote"),
                _ => return Err("a text goes over the end of the line"),
            }
        }
    }
    fn four(&mut self) -> Read<u32> {
        let hex = self.text.get(self.at..self.at + 4).filter(|h| h.bytes().all(|b| b.is_ascii_hexdigit())).ok_or("\\u needs four digits")?;
        self.at += 4;
        u32::from_str_radix(hex, 16).map_err(|_| "\\u needs four digits")
    }
    fn unicode(&mut self) -> Read<char> {
        let a = self.four()?;
        if (0xd800..0xdc00).contains(&a) && self.text[self.at..].starts_with("\\u") {
            let back = self.at;
            self.at += 2;
            let b = self.four()?;
            if (0xdc00..0xe000).contains(&b) {
                return Ok(char::from_u32(0x10000 + ((a - 0xd800) << 10) + (b - 0xdc00)).unwrap_or('\u{fffd}'));
            }
            self.at = back;
        }
        Ok(char::from_u32(a).unwrap_or('\u{fffd}')) // half a pair
    }
}

impl fmt::Display for Json {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Null => f.write_str("null"),
            Bool(b) => write!(f, "{b}"),
            Number(n) => write!(f, "{n}"),
            Text(t) => f.write_str(&quote(t)),
            List(l) => {
                f.write_str("[")?;
                for (i, v) in l.iter().enumerate() {
                    write!(f, "{}{v}", if i > 0 { "," } else { "" })?;
                }
                f.write_str("]")
            }
            Object(o) => {
                f.write_str("{")?;
                for (i, (k, v)) in o.iter().enumerate() {
                    write!(f, "{}{}:{v}", if i > 0 { "," } else { "" }, quote(k))?;
                }
                f.write_str("}")
            }
        }
    }
}

/// A text as JSON writes it, with its quotes.
pub fn quote(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_and_writes() {
        let j = Json::read("\u{feff} {\"a\": [1, -2.5e1, true, null, \"x\\n\\u00e9\\ud83d\\ude42/\\/\"], \"b\": {}, \"é\": \"日\"} ").unwrap();
        assert_eq!(j.to_string(), r#"{"a":[1,-25,true,null,"x\né🙂//"],"b":{},"é":"日"}"#);
        assert_eq!(Json::read(&j.to_string()).unwrap(), j);
        assert_eq!(Json::read(r#"{"a":1,"a":2}"#).unwrap().get("a"), Some(&Number(2.0)));
        assert_eq!(Json::read(r#""\ud83d x""#).unwrap().text(), Some("\u{fffd} x"));
        assert_eq!(quote("\u{0}\""), r#""\u0000\"""#);
    }
    #[test]
    fn says_where_it_is_wrong() {
        assert_eq!(Json::read("{\n\"a\": 1,\n\"b\" 2}").unwrap_err(), "line 3: a : is expected after the name");
        assert!(Json::read(r#"{"p": "C:\Users"}"#).unwrap_err().contains("Windows path"));
        assert!(Json::read("{ // no\n}").unwrap_err().contains("quotes"));
        for bad in ["", " ", "{", "[1", "[1 2]", "{\"a\"", "{\"a\":}", "[1,]", "\"", "\"\\", "\"\\u12", "\"\\u12é4\"", "\"a\nb\"", "tru", "1e999", "--1", "1 2", "{1:2}", "é", "\"\\é\""] {
            assert!(Json::read(bad).is_err(), "{bad}");
        }
        assert!(Json::read(&"[".repeat(100_000)).unwrap_err().contains("brackets"));
    }
    /// Whatever the bytes are: an answer, never a stop.
    #[test]
    fn survives_damage() {
        let good = r#"{"mcpServers":{"a":{"command":"npx","args":["-y","é\n\u00e9"],"env":{"K":"v"},"n":-1.5e3}}}"#;
        let mut chance = kabto_engine::math::Rng::new(5);
        for _ in 0..20_000 {
            let mut b = good.as_bytes().to_vec();
            for _ in 0..1 + chance.below(4) {
                let i = chance.below(b.len());
                match chance.below(3) {
                    0 => b[i] = chance.next() as u8,
                    1 => b.truncate(i.max(1)),
                    _ => b.insert(i, b"\"\\{}[],:u"[chance.below(9)]),
                }
            }
            let _ = Json::read(&String::from_utf8_lossy(&b));
        }
    }
}
