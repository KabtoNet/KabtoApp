//! `kabto serve`: a model made by Kabto, behind an address in the OpenAI format, so that other programs can use it.
//! Only this computer can call, and from a web page only Kabto (see `http`).
//! It is a very small model that goes on writing a text. It does not follow instructions, and it does not chat.
use crate::{
    http::{answer, cors, forever, listen, pages, welcome, Asked},
    json::{quote, Json},
};
use kabto_engine::trainer::Trainer;
use std::{
    io::Write,
    net::TcpStream,
    sync::{Condvar, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

const HEADERS: &str = "Content-Type, Accept, Authorization";
const MOST: usize = 4000;
const USUAL: usize = 120;

pub struct Server {
    model: Trainer,
    name: String,
    port: u16,
    pages: Vec<String>,
    key: Option<String>,
    /// How many may write at the same time. More would only make each of them slower.
    seats: Mutex<usize>,
    free: Condvar,
}

/// What was asked for, once every number is one that can be used.
#[derive(Debug, PartialEq)]
struct Wish {
    start: String,
    count: usize,
    heat: f32,
    seed: u64,
    stops: Vec<String>,
    stream: bool,
    usage: bool,
}

/// The text of a message: plain, or a list of parts.
fn words(content: &Json) -> String {
    match content {
        Json::Text(t) => t.clone(),
        Json::List(l) => l.iter().filter_map(|p| p.get("text").and_then(Json::text)).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}
fn wish(body: &Json, chat: bool, now: u64) -> Result<Wish, String> {
    let start = if chat {
        let all = body.get("messages").and_then(Json::list).ok_or("messages must be a list")?;
        // It reads a few dozen words at a time and knows no roles: the last thing the person wrote is where it starts.
        all.iter().rev().find(|m| m.get("role").and_then(Json::text) == Some("user")).and_then(|m| m.get("content")).map(words).ok_or("there is no message from the user")?
    } else {
        match body.get("prompt") {
            Some(Json::Text(t)) => t.clone(),
            Some(Json::List(l)) if l.len() == 1 && l[0].text().is_some() => l[0].text().unwrap_or("").to_string(),
            None | Some(Json::Null) => String::new(),
            _ => return Err("prompt must be one text".into()),
        }
    };
    let number = |name: &str, low: f64, high: f64| match body.get(name) {
        None | Some(Json::Null) => Ok(None),
        Some(Json::Number(n)) if (low..=high).contains(n) => Ok(Some(*n)),
        _ => Err(format!("{name} must be a number from {low} to {high}")),
    };
    if number("n", 1.0, 128.0)?.is_some_and(|n| n != 1.0) {
        return Err("n must be 1: this server gives one answer at a time".into());
    }
    let most = number("max_completion_tokens", 1.0, 1e9)?.or(number("max_tokens", 1.0, 1e9)?);
    let stops = match body.get("stop") {
        None | Some(Json::Null) => vec![],
        Some(Json::Text(t)) => vec![t.clone()],
        Some(Json::List(l)) if l.len() <= 16 && l.iter().all(|s| s.text().is_some()) => l.iter().filter_map(Json::text).map(String::from).collect(),
        _ => return Err("stop must be a text, or a list of at most 16".into()),
    };
    Ok(Wish {
        start,
        count: most.map_or(USUAL, |n| n as usize).min(MOST),
        heat: number("temperature", 0.0, 5.0)?.unwrap_or(0.7) as f32,
        seed: number("seed", -9e15, 9e15)?.map_or(now, |n| n as i64 as u64),
        stops: stops.into_iter().filter(|s| !s.is_empty()).collect(),
        stream: body.get("stream") == Some(&Json::Bool(true)),
        usage: body.get("stream_options").and_then(|o| o.get("include_usage")) == Some(&Json::Bool(true)),
    })
}

/// Turns pieces, which can end inside a letter, into text that can be sent, and holds back what may be the start of a stop.
struct Voice<'a> {
    bytes: Vec<u8>,
    text: String,
    stops: &'a [String],
}
impl Voice<'_> {
    /// What can be said now, and whether a stop was found.
    fn hear(&mut self, piece: &[u8]) -> (String, bool) {
        self.bytes.extend_from_slice(piece);
        loop {
            let (good, wrong) = match std::str::from_utf8(&self.bytes) {
                Ok(t) => (t.len(), 0),
                // A letter that is not complete yet waits. Bytes that can never be one become the usual sign for it.
                Err(e) => (e.valid_up_to(), e.error_len().unwrap_or(0)),
            };
            self.text.push_str(&String::from_utf8_lossy(&self.bytes[..good + wrong]));
            self.bytes.drain(..good + wrong);
            if wrong == 0 {
                break;
            }
        }
        if let Some(at) = self.stops.iter().filter_map(|s| self.text.find(s.as_str())).min() {
            self.text.truncate(at);
            return (std::mem::take(&mut self.text), true);
        }
        let held = self.stops.iter().flat_map(|s| s.char_indices().map(|(i, _)| i).skip(1).filter(|i| self.text.ends_with(&s[..*i])).max()).max().unwrap_or(0);
        let rest = self.text.split_off(self.text.len() - held);
        (std::mem::replace(&mut self.text, rest), false)
    }
    fn end(self) -> String {
        self.text + &String::from_utf8_lossy(&self.bytes)
    }
}

fn error(stream: &mut TcpStream, code: u16, origin: &str, why: &str) {
    let kind = if code == 401 { "authentication_error" } else { "invalid_request_error" };
    answer(stream, code, origin, &[("Content-Type", "application/json")], &format!(r#"{{"error":{{"message":{},"type":"{kind}","param":null,"code":null}}}}"#, quote(why)));
}

impl Server {
    fn serve(&self, mut stream: TcpStream) {
        let Some((asked, origin)) = welcome(&mut stream, self.port, &self.pages, HEADERS) else { return };
        if let Some(key) = &self.key {
            let given = asked.head("authorization").strip_prefix("Bearer ").unwrap_or("");
            if !crate::bridge::same(given, key) {
                return error(&mut stream, 401, &origin, "This server wants the key that was given with --key");
            }
        }
        let json = [("Content-Type", "application/json")];
        match (asked.method.as_str(), asked.path.split('?').next().unwrap_or("").trim_end_matches('/')) {
            ("GET", "/v1/models") => answer(&mut stream, 200, &origin, &json, &format!(r#"{{"object":"list","data":[{}]}}"#, self.about())),
            ("GET", p) if p.strip_prefix("/v1/models/") == Some(self.name.as_str()) => answer(&mut stream, 200, &origin, &json, &self.about()),
            ("POST", "/v1/chat/completions") => self.write(&mut stream, &origin, &asked, true),
            ("POST", "/v1/completions") => self.write(&mut stream, &origin, &asked, false),
            ("GET", "/v1/chat/completions" | "/v1/completions") => error(&mut stream, 405, &origin, "Send this with POST"),
            _ => error(&mut stream, 404, &origin, "There is /v1/models, /v1/chat/completions and /v1/completions"),
        }
    }
    fn about(&self) -> String {
        format!(r#"{{"id":{},"object":"model","created":0,"owned_by":"you"}}"#, quote(&self.name))
    }
    fn write(&self, stream: &mut TcpStream, origin: &str, asked: &Asked, chat: bool) {
        let time = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        let body = match Json::read(&asked.body) {
            Ok(b) if b.object().is_some() => b,
            Ok(_) => return error(stream, 400, origin, "One JSON object is expected"),
            Err(e) => return error(stream, 400, origin, &format!("This is not JSON: {e}")),
        };
        if let Some(other) = body.get("model").and_then(Json::text).filter(|m| *m != self.name) {
            return error(stream, 404, origin, &format!("There is no model {other} here, only {}", self.name));
        }
        let w = match wish(&body, chat, time.as_nanos() as u64) {
            Ok(w) => w,
            Err(e) => return error(stream, 400, origin, &e),
        };

        let mut seats = self.seats.lock().unwrap();
        while *seats == 0 {
            seats = self.free.wait(seats).unwrap();
        }
        *seats -= 1;
        drop(seats);
        self.say(stream, origin, chat, &w, time.as_secs(), &format!("{:x}", time.as_nanos()));
        *self.seats.lock().unwrap() += 1;
        self.free.notify_one();
    }

    fn say(&self, stream: &mut TcpStream, origin: &str, chat: bool, w: &Wish, now: u64, id: &str) {
        let (kind, id) = if chat { ("chat.completion", format!("chatcmpl-{id}")) } else { ("text_completion", format!("cmpl-{id}")) };
        let top = |kind: &str| format!(r#""id":"{id}","object":"{kind}","created":{now},"model":{}"#, quote(&self.name));
        let piece = if chat { "chat.completion.chunk" } else { kind };
        // One piece of a stream. `end` is why it stopped, or null.
        let chunk = |text: Option<&str>, first: bool, end: &str| {
            let inside = match (chat, text) {
                (true, Some(t)) => format!(r#""delta":{{{}"content":{}}}"#, if first { r#""role":"assistant","# } else { "" }, quote(t)),
                (true, None) => r#""delta":{}"#.into(),
                (false, t) => format!(r#""text":{}"#, quote(t.unwrap_or(""))),
            };
            format!("data: {{{},\"choices\":[{{\"index\":0,{inside},\"logprobs\":null,\"finish_reason\":{end}}}]}}\n\n", top(piece))
        };
        if w.stream && write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: close\r\n{}\r\n", cors(origin)).is_err() {
            return;
        }

        let mut voice = Voice { bytes: Vec::new(), text: String::new(), stops: &w.stops };
        let (mut all, mut found, mut first, mut gone) = (String::new(), false, true, false);
        if w.stream && chat {
            gone = stream.write_all(chunk(Some(""), true, "null").as_bytes()).is_err();
            first = false;
        }
        let (read, written) = self.model.write_each(&w.start, if gone { 0 } else { w.count }, w.heat, w.seed, |p| {
            let (text, stop) = voice.hear(p);
            found = stop;
            if w.stream && !text.is_empty() {
                gone = stream.write_all(chunk(Some(&text), first, "null").as_bytes()).is_err();
                first = false;
            } else {
                all.push_str(&text);
            }
            !stop && !gone // nobody listens any more
        });
        let rest = if found { String::new() } else { voice.end() };
        let end = if found { r#""stop""# } else { r#""length""# };
        let usage = format!(r#""usage":{{"prompt_tokens":{read},"completion_tokens":{written},"total_tokens":{}}}"#, read + written);
        if w.stream {
            let mut last = if rest.is_empty() { String::new() } else { chunk(Some(&rest), first, "null") };
            last += &chunk(None, false, end);
            if w.usage {
                last += &format!("data: {{{},\"choices\":[],{usage}}}\n\n", top(piece));
            }
            let _ = stream.write_all((last + "data: [DONE]\n\n").as_bytes());
            return;
        }
        let text = quote(&(all + &rest));
        let inside = if chat { format!(r#""message":{{"role":"assistant","content":{text},"refusal":null}}"#) } else { format!(r#""text":{text}"#) };
        answer(stream, 200, origin, &[("Content-Type", "application/json")], &format!(r#"{{{},"choices":[{{"index":0,{inside},"logprobs":null,"finish_reason":{end}}}],{usage}}}"#, top(kind)));
    }
}

pub fn run(model: Trainer, name: String, port: u16, more: Vec<String>, key: Option<String>) -> Result<(), String> {
    let (listener, port) = listen(port)?;
    let seats = std::thread::available_parallelism().map_or(1, |n| n.get());
    let size = model.model.weights.len() as f32 / 1e6;
    let s = Server { model, name, port, pages: pages(more), key, seats: Mutex::new(seats), free: Condvar::new() };
    println!("{} is ready, in the OpenAI format.\n\n  Address  http://localhost:{port}/v1\n  Model    {}\n  Key      {}\n", s.name, s.name, if s.key.is_some() { "the one you gave with --key" } else { "none. If a program insists on one, write anything" });
    println!("This is a very small model ({size:.1} million weights). It goes on writing in the way of the text it learned.\nIt does not answer questions, and it does not follow instructions. In a chat it goes on from your last message.\n\nOnly this computer can call it. In the app: Models, Other service. Stop with Ctrl+C.");
    let _ = std::io::stdout().flush();
    forever(&listener, |stream| s.serve(stream));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn letters_and_stops_are_never_cut() {
        let say = |text: &str, stops: &[&str], step: usize| {
            let stops: Vec<String> = stops.iter().map(|s| s.to_string()).collect();
            let mut v = Voice { bytes: Vec::new(), text: String::new(), stops: &stops };
            let mut out = String::new();
            for p in text.as_bytes().chunks(step) {
                let (t, end) = v.hear(p);
                out += &t;
                if end {
                    return (out, true);
                }
            }
            (out + &v.end(), false)
        };
        for step in 1..9 {
            assert_eq!(say("été 日本 🙂 end", &[], step), ("été 日本 🙂 end".into(), false));
            assert_eq!(say("one two\n\nthree", &["\n\n"], step), ("one two".into(), true));
            assert_eq!(say("one tw\n o", &["two", "\n\n"], step), ("one tw\n o".into(), false));
            assert_eq!(say("aab aaab", &["aaab", "é"], step), ("aab ".into(), true));
        }
        let mut v = Voice { bytes: Vec::new(), text: String::new(), stops: &[] };
        assert_eq!(v.hear(b"a\xff\xffb\xe6").0, "a\u{fffd}\u{fffd}b");
        assert_eq!(v.end(), "\u{fffd}");
    }
    #[test]
    fn reads_what_programs_send() {
        let w = |s: &str, chat| wish(&Json::read(s).unwrap(), chat, 5);
        let a = w(r#"{"messages":[{"role":"system","content":"x"},{"role":"user","content":[{"type":"text","text":"One"},{"type":"image_url"}]},{"role":"assistant","content":null}],"stream":true,"stop":"","max_tokens":1e9,"tools":[]}"#, true).unwrap();
        assert_eq!((a.start.as_str(), a.count, a.stream, a.stops.len(), a.seed), ("One", MOST, true, 0, 5));
        assert_eq!(w(r#"{"prompt":["a"],"seed":-1,"temperature":0}"#, false).unwrap().seed, u64::MAX);
        assert_eq!(w("{}", false).unwrap().count, USUAL);
        for (bad, chat) in [("{}", true), (r#"{"messages":[]}"#, true), (r#"{"messages":7}"#, true), (r#"{"prompt":["a","b"]}"#, false), (r#"{"prompt":[1,2]}"#, false), (r#"{"n":2}"#, false), (r#"{"max_tokens":0}"#, false), (r#"{"max_tokens":"9"}"#, false), (r#"{"temperature":-1}"#, false), (r#"{"seed":1e300}"#, false), (r#"{"stop":[1]}"#, false)] {
            assert!(w(bad, chat).is_err(), "{bad}");
        }
    }
}
