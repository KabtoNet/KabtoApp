//! What the servers of this command share: just enough HTTP, and who may call.
//!
//! They listen on 127.0.0.1 only. The name in the address is checked too, or another site could point its own name at this
//! computer. A question that comes from a web page is answered only when the page is Kabto, or runs on this computer.
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    sync::atomic::{AtomicUsize, Ordering},
    time::{Duration, Instant},
};

pub const SITE: &str = "https://www.kabto.cloud";
const PAGES: [&str; 5] = [SITE, "https://kabto.cloud", "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"];
pub const MAX_HEAD: usize = 16 * 1024;
const MAX_BODY: usize = 4 * 1024 * 1024;
/// A browser opens about six at a time. More than this at once is not a person.
const MAX_CALLS: usize = 128;
/// For a whole question, head and body. A caller that sends one letter now and then would hold its place for ever.
const MAX_ASK: Duration = Duration::from_secs(20);
/// For a caller that does not take what it asked for.
const MAX_DEAF: Duration = Duration::from_secs(60);

/// Reads until a moment, however slowly the bytes come.
struct Until<'a> {
    stream: &'a mut TcpStream,
    end: Instant,
}
impl Read for Until<'_> {
    fn read(&mut self, to: &mut [u8]) -> std::io::Result<usize> {
        let left = self.end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        self.stream.set_read_timeout(Some(left))?;
        self.stream.read(to)
    }
}

/// Kabto's own pages, and those the person added.
pub fn pages(more: Vec<String>) -> Vec<String> {
    PAGES.iter().map(|p| p.to_string()).chain(more).collect()
}
pub fn page_ok(pages: &[String], origin: &str) -> bool {
    let local = ["http://localhost", "http://127.0.0.1"].iter().any(|p| origin.strip_prefix(p).is_some_and(|rest| rest.is_empty() || rest.strip_prefix(':').is_some_and(|n| n.parse::<u16>().is_ok())));
    local || pages.iter().any(|p| p == origin)
}

pub struct Asked {
    pub method: String,
    pub path: String,
    pub heads: HashMap<String, String>,
    pub body: String,
}
impl Asked {
    pub fn head(&self, name: &str) -> &str {
        self.heads.get(name).map_or("", String::as_str)
    }
}
pub fn read(stream: &mut TcpStream) -> Result<Asked, u16> {
    read_within(stream, MAX_ASK)
}
fn read_within(stream: &mut TcpStream, wait: Duration) -> Result<Asked, u16> {
    let mut r = BufReader::new(Until { stream, end: Instant::now() + wait });
    let mut head = Vec::new();
    while !head.ends_with(b"\r\n\r\n") {
        let n = (&mut r).take((MAX_HEAD - head.len()) as u64).read_until(b'\n', &mut head).map_err(|_| 400u16)?;
        if n == 0 || head.len() >= MAX_HEAD {
            return Err(431);
        }
    }
    let head = String::from_utf8(head).map_err(|_| 400u16)?;
    // A line that ends in another way than the rest could be read as two by the server this is handed to.
    if head.split("\r\n").any(|l| l.bytes().any(|b| b != b'\t' && b.is_ascii_control())) {
        return Err(400);
    }
    let mut lines = head.split("\r\n");
    let mut first = lines.next().unwrap_or("").split(' ');
    let (method, path) = (first.next().unwrap_or("").to_string(), first.next().unwrap_or("").to_string());
    let heads: HashMap<String, String> = lines.filter_map(|l| l.split_once(':')).map(|(a, b)| (a.trim().to_ascii_lowercase(), b.trim().to_string())).collect();
    if heads.contains_key("transfer-encoding") {
        return Err(411);
    }
    let size: usize = heads.get("content-length").map_or(Ok(0), |v| v.parse()).map_err(|_| 400u16)?;
    if size > MAX_BODY {
        return Err(413);
    }
    let mut body = vec![0; size];
    r.read_exact(&mut body).map_err(|_| 400u16)?;
    Ok(Asked { method, path, heads, body: String::from_utf8(body).map_err(|_| 400u16)? })
}

/// Reads the question and refuses who may not call. None: it was answered here.
/// `headers` is what a page may send, for the question that a browser asks first.
pub fn welcome(stream: &mut TcpStream, port: u16, pages: &[String], headers: &str) -> Option<(Asked, String)> {
    let asked = match read(stream) {
        Ok(a) => a,
        Err(code) => {
            unread(stream, code);
            return None;
        }
    };
    if !host_ok(asked.head("host"), port) {
        answer(stream, 403, "", &[], "");
        return None;
    }
    let origin = asked.head("origin").to_string();
    if !origin.is_empty() && !page_ok(pages, &origin) {
        eprintln!("Refused a page that is not Kabto: {}", origin.chars().filter(|c| !c.is_control()).take(100).collect::<String>());
        answer(stream, 403, "", &[], "");
        return None;
    }
    if asked.method == "OPTIONS" {
        let more = [("Access-Control-Allow-Methods", "POST, GET, DELETE"), ("Access-Control-Allow-Headers", headers), ("Access-Control-Allow-Private-Network", "true"), ("Access-Control-Max-Age", "600")];
        answer(stream, 204, &origin, &more, "");
        return None;
    }
    Some((asked, origin))
}
/// Answers a question that was not read to its end. What is still on its way is thrown away first, or the answer would be lost.
pub fn unread(stream: &mut TcpStream, code: u16) {
    answer(stream, code, "", &[], "");
    let _ = stream.shutdown(std::net::Shutdown::Write);
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = std::io::copy(&mut stream.take(MAX_BODY as u64), &mut std::io::sink());
}
pub fn host_ok(host: &str, port: u16) -> bool {
    [format!("localhost:{port}"), format!("127.0.0.1:{port}")].iter().any(|h| h == host)
}

pub fn cors(origin: &str) -> String {
    if origin.is_empty() { String::new() } else { format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\nAccess-Control-Expose-Headers: Mcp-Session-Id\r\n") }
}
pub fn answer(stream: &mut TcpStream, code: u16, origin: &str, more: &[(&str, &str)], body: &str) {
    let more: String = more.iter().map(|(a, b)| format!("{a}: {b}\r\n")).collect();
    let _ = write!(stream, "HTTP/1.1 {code} Kabto\r\n{}{more}Content-Length: {}\r\nConnection: close\r\n\r\n{body}", cors(origin), body.len());
}

/// The port that was asked for, on this computer only. 0 takes any free one.
pub fn listen(port: u16) -> Result<(TcpListener, u16), String> {
    let l = TcpListener::bind(("127.0.0.1", port)).map_err(|e| if e.kind() == std::io::ErrorKind::AddrInUse { format!("port {port} is in use by another program. Choose another one with --port") } else { format!("port {port}: {e}. Choose another one with --port") })?;
    let port = l.local_addr().map_err(|e| e.to_string())?.port();
    Ok((l, port))
}
/// One thread for each call, until the command is stopped.
pub fn forever(listener: &TcpListener, serve: impl Fn(TcpStream) + Send + Sync) {
    let calls = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for mut stream in listener.incoming().flatten() {
            let _ = stream.set_write_timeout(Some(MAX_DEAF));
            let _ = stream.set_nodelay(true);
            if calls.fetch_add(1, Ordering::SeqCst) >= MAX_CALLS {
                calls.fetch_sub(1, Ordering::SeqCst);
                answer(&mut stream, 503, "", &[("Retry-After", "1")], "");
                continue;
            }
            let (serve, calls) = (&serve, &calls);
            let started = std::thread::Builder::new().spawn_scoped(s, move || {
                serve(stream);
                calls.fetch_sub(1, Ordering::SeqCst);
            });
            if started.is_err() {
                calls.fetch_sub(1, Ordering::SeqCst);
            }
        }
    });
}

/// What another server on this computer answers: its code, its heads (small letters) and at most 1 MB of its text.
pub struct Heard {
    pub code: u16,
    pub heads: HashMap<String, String>,
    pub body: String,
}
/// Asks a server on this computer, as a page would when `origin` is given. None: nobody answers.
pub fn ask(port: u16, method: &str, path: &str, origin: &str, wait: Duration) -> Option<Heard> {
    // 127.0.0.1 first: that is where all of them listen.
    let mut s = ["127.0.0.1", "::1"].iter().find_map(|ip| TcpStream::connect_timeout(&std::net::SocketAddr::new(ip.parse().ok()?, port), wait).ok())?;
    s.set_read_timeout(Some(wait)).ok()?;
    s.set_write_timeout(Some(wait)).ok()?;
    let more = if origin.is_empty() { String::new() } else { format!("Origin: {origin}\r\n") };
    // HTTP/1.0: the answer comes in one piece, and the end is the end.
    write!(s, "{method} {path} HTTP/1.0\r\nHost: localhost:{port}\r\nAccept: application/json\r\n{more}\r\n").ok()?;
    let mut all = Vec::new();
    let _ = BufReader::new(s).take(1024 * 1024).read_to_end(&mut all); // a server that keeps the line open has still answered
    let text = String::from_utf8_lossy(&all);
    let (head, body) = text.split_once("\r\n\r\n")?;
    let mut lines = head.split("\r\n");
    let code = lines.next().filter(|l| l.starts_with("HTTP/")).and_then(|l| l.split(' ').nth(1)?.parse().ok())?;
    let heads = lines.filter_map(|l| l.split_once(':')).map(|(a, b)| (a.trim().to_ascii_lowercase(), b.trim().to_string())).collect();
    Some(Heard { code, heads, body: body.to_string() })
}

#[cfg(test)]
mod tests {
    use super::*;
    /// What `read_within` makes of a caller that does this.
    fn heard(call: impl FnOnce(TcpStream) + Send + 'static) -> Result<Asked, u16> {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = l.local_addr().unwrap();
        std::thread::spawn(move || call(TcpStream::connect(at).unwrap()));
        read_within(&mut l.accept().unwrap().0, Duration::from_millis(600))
    }
    #[test]
    fn a_slow_caller_does_not_hold_its_place() {
        let began = Instant::now();
        let got = heard(|mut s| {
            // Never silent for long, and never done.
            for b in b"GET / HTTP/1.1\r\nX: ".iter().chain(std::iter::repeat_n(&b'a', 200)) {
                if s.write_all(&[*b]).is_err() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        });
        assert!(got.is_err() && began.elapsed() < Duration::from_secs(3), "{:?}", began.elapsed());
        let whole = heard(|mut s| s.write_all(b"POST /a HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\nhi").unwrap()).ok().unwrap();
        assert_eq!((whole.method.as_str(), whole.path.as_str(), whole.head("host"), whole.body.as_str()), ("POST", "/a", "x", "hi"));
    }
    #[test]
    fn a_line_hidden_in_another_is_refused() {
        for bad in ["GET /a\nX:1 HTTP/1.1\r\nHost: x\r\n\r\n", "GET /a HTTP/1.1\r\nAuthorization: a\nX: 1\r\n\r\n", "GET /a HTTP/1.1\r\nAccept: a\rb\r\n\r\n", "GET /\0 HTTP/1.1\r\n\r\n"] {
            assert_eq!(heard(move |mut s| s.write_all(bad.as_bytes()).unwrap()).err(), Some(400), "{bad:?}");
        }
        assert!(heard(|mut s| s.write_all(b"GET /a HTTP/1.1\r\nHost:\tx\r\n\r\n").unwrap()).is_ok());
    }
    #[test]
    fn only_kabto_and_this_computer() {
        let all = pages(vec!["https://my.site".into()]);
        for ok in [SITE, "http://localhost:8080", "http://127.0.0.1", "tauri://localhost", "https://my.site"] {
            assert!(page_ok(&all, ok), "{ok}");
        }
        for no in ["https://evil.example", "http://localhost.evil.example", "http://localhost:80.evil.example", "https://www.kabto.cloud.evil.example", "null", "http://127.0.0.1:x"] {
            assert!(!page_ok(&all, no), "{no}");
        }
        assert!(host_ok("localhost:1", 1) && host_ok("127.0.0.1:1", 1));
        assert!(!host_ok("localhost:2", 1) && !host_ok("evil.example:1", 1) && !host_ok("", 1));
    }
}
