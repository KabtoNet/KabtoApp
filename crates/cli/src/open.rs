//! `kabto open`: the app from a folder of this computer, for this computer only, with the same headers as the public site.
use crate::{
    http::{answer, ask, forever, host_ok, listen, read, unread},
    json::Json,
};
use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom, Write},
    net::TcpStream,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, UNIX_EPOCH},
};

/// What a browser keeps for a page, such as the chats, belongs to its address. So the port is always the same when it can be.
pub const PORT: u16 = 4680;
/// The rules of the public site are written once, there.
const RULES: &str = include_str!("../../../vercel.json");

struct Rule {
    source: String,
    heads: Vec<(String, String)>,
}
/// Does this address fall under a rule? None: the rule is written in a way that is not known here.
fn fits(source: &str, path: &str) -> Option<bool> {
    if let Some(not) = source.strip_prefix("/((?!").and_then(|s| s.strip_suffix(").*)")) {
        return plain(not).then(|| !path[1..].starts_with(not));
    }
    if let Some(start) = source.strip_suffix("(.*)") {
        return plain(start).then(|| path.starts_with(start));
    }
    plain(source).then_some(path == source)
}
fn plain(s: &str) -> bool {
    !s.contains(['(', ')', '*', '?', ':', '\\', '|', '['])
}
fn rules() -> Vec<Rule> {
    let all = Json::read(RULES).unwrap_or(Json::Null);
    let list = all.get("headers").and_then(Json::list).unwrap_or_default();
    let text = |j: &Json, n: &str| j.get(n).and_then(Json::text).unwrap_or_default().to_string();
    list.iter()
        .map(|r| Rule { source: text(r, "source"), heads: r.get("headers").and_then(Json::list).unwrap_or_default().iter().map(|h| (text(h, "key"), text(h, "value"))).collect() })
        .collect()
}

fn kind(file: &Path) -> &'static str {
    match file.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "webmanifest" => "application/manifest+json; charset=utf-8",
        "txt" | "md" => "text/plain; charset=utf-8",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "mp4" => "video/mp4",
        _ => "application/octet-stream",
    }
}

/// The path an address names, written out. None: it names nothing that could be in the folder.
fn decode(path: &str) -> Option<String> {
    let b = path.split(['?', '#']).next()?.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = b.get(i + 1..i + 3).filter(|h| h.iter().all(u8::is_ascii_hexdigit))?;
            out.push(u8::from_str_radix(std::str::from_utf8(hex).ok()?, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    let text = String::from_utf8(out).ok()?;
    let inside = text.strip_prefix('/')?;
    let whole = inside.strip_suffix('/').unwrap_or(inside);
    // No step up, no hidden file, no Windows drive or stream, no empty step.
    let good = whole.is_empty() && inside.is_empty() || whole.split('/').all(|s| !s.is_empty() && !s.starts_with('.') && !s.contains(['\\', ':']) && !s.chars().any(char::is_control));
    good.then_some(text)
}

/// `bytes=5-`, `bytes=5-9` or `bytes=-3`, as the first byte and the one behind the last.
fn range(asked: &str, size: u64) -> Option<(u64, u64)> {
    let (from, to) = asked.strip_prefix("bytes=")?.split_once('-')?;
    let (from, to) = match (from.parse::<u64>(), to.parse::<u64>()) {
        (Ok(a), Ok(b)) => (a, b.saturating_add(1).min(size)),
        (Ok(a), Err(_)) if to.is_empty() => (a, size),
        (Err(_), Ok(b)) if from.is_empty() => (size.saturating_sub(b), size),
        _ => return None,
    };
    (from < to).then_some((from, to))
}

struct Site {
    root: PathBuf,
    port: u16,
    rules: Vec<Rule>,
}
impl Site {
    fn serve(&self, mut stream: TcpStream) {
        let asked = match read(&mut stream) {
            Ok(a) => a,
            Err(code) => return unread(&mut stream, code),
        };
        if !host_ok(asked.head("host"), self.port) {
            return answer(&mut stream, 403, "", &[], "");
        }
        if asked.method != "GET" && asked.method != "HEAD" {
            return answer(&mut stream, 405, "", &[("Allow", "GET, HEAD")], "");
        }
        let Some(path) = decode(&asked.path) else { return self.missing(&mut stream) };
        let Ok(mut file) = self.root.join(&path[1..]).canonicalize() else { return self.missing(&mut stream) };
        if file.is_dir() {
            if !path.ends_with('/') {
                let to = format!("{}/", asked.path.split(['?', '#']).next().unwrap_or(""));
                return answer(&mut stream, 308, "", &[("Location", &to)], "");
            }
            let Ok(page) = file.join("index.html").canonicalize() else { return self.missing(&mut stream) };
            file = page;
        } else if path.ends_with('/') {
            return self.missing(&mut stream);
        }
        // A link in the folder may lead out of it.
        if !file.starts_with(&self.root) {
            return self.missing(&mut stream);
        }
        let Ok(mut from) = File::open(&file) else { return self.missing(&mut stream) };
        let Some(about) = from.metadata().ok().filter(|m| m.is_file()) else { return self.missing(&mut stream) };
        let size = about.len();
        let time = about.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |t| t.as_nanos());
        let tag = format!("\"{size:x}-{time:x}\"");

        let mut heads = self.heads(&path, kind(&file));
        heads.push(("ETag".into(), tag.clone()));
        let (mut code, mut part) = (200, (0, size));
        if asked.head("if-none-match").split(',').any(|t| t.trim().trim_start_matches("W/") == tag) {
            (code, part) = (304, (0, 0));
        } else {
            heads.push(("Accept-Ranges".into(), "bytes".into()));
            if let Some((a, b)) = range(asked.head("range"), size).filter(|_| asked.method == "GET") {
                heads.push(("Content-Range".into(), format!("bytes {a}-{}/{size}", b - 1)));
                (code, part) = (206, (a, b));
            }
            heads.push(("Content-Length".into(), (part.1 - part.0).to_string()));
        }
        let heads: String = heads.iter().map(|(a, b)| format!("{a}: {b}\r\n")).collect();
        if write!(stream, "HTTP/1.1 {code} Kabto\r\n{heads}Connection: close\r\n\r\n").is_err() || asked.method == "HEAD" || part.1 == part.0 {
            return;
        }
        if from.seek(SeekFrom::Start(part.0)).is_ok() {
            let _ = io::copy(&mut from.take(part.1 - part.0), &mut stream); // the page may have been closed
        }
    }
    fn missing(&self, stream: &mut TcpStream) {
        let heads = self.heads("/404", "text/plain; charset=utf-8");
        let heads: Vec<(&str, &str)> = heads.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
        answer(stream, 404, "", &heads, "There is no such file here.");
    }
    /// The rules in their order: a later one replaces an earlier one, as on the site.
    fn heads(&self, path: &str, kind: &str) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = vec![("Content-Type".into(), kind.into()), ("Cache-Control".into(), "no-cache".into())];
        for r in self.rules.iter().filter(|r| fits(&r.source, path) == Some(true)) {
            for h in &r.heads {
                out.retain(|o| !o.0.eq_ignore_ascii_case(&h.0));
                out.push(h.clone());
            }
        }
        out
    }
}

/// Where the app can be: beside the program, or where the installer puts it.
pub fn folder() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?.canonicalize().ok()?;
    let beside = program.parent()?;
    ["dist", "../dist", "../share/kabto/dist", "../../dist"].iter().map(|f| beside.join(f)).chain([PathBuf::from("dist")]).find_map(|f| f.join("app/index.html").is_file().then(|| f.canonicalize().ok()).flatten())
}
/// The id of the build in a folder, or of the one that answers at a port.
fn id(text: &str) -> Option<String> {
    Some(Json::read(text).ok()?.get("id")?.text()?.to_string())
}
pub fn running(port: u16) -> Option<String> {
    ask(port, "GET", "/app/build.json", "", Duration::from_millis(800)).filter(|h| h.code == 200).and_then(|h| id(&h.body))
}
/// Windows writes a path in full as \\?\C:\...
pub fn shown(p: &Path) -> String {
    let s = p.display().to_string();
    s.strip_prefix(r"\\?\").map_or(s.clone(), String::from)
}

pub fn run(from: Option<&str>, port: Option<u16>, browser: bool) -> Result<(), String> {
    let root = match from {
        Some(f) => {
            let p = Path::new(f).canonicalize().map_err(|e| format!("{f}: {e}"))?;
            if !p.join("app/index.html").is_file() {
                return Err(format!("{f} does not hold the app: app/index.html is missing in it. From the source code, sh build.sh makes the right folder, named dist"));
            }
            p
        }
        None => folder().ok_or("the app is not beside this program. Put the folder dist beside it, or say where it is: kabto open --folder dist. From the source code, sh build.sh makes that folder")?,
    };
    let mine = std::fs::read_to_string(root.join("app/build.json")).ok().and_then(|t| id(&t));
    let first = port.unwrap_or(PORT);
    let (listener, at) = match listen(first) {
        Ok(l) => l,
        Err(e) => {
            if let Some(there) = running(first) {
                let url = format!("http://localhost:{first}/app/");
                println!("Kabto is already running at {url}");
                if mine.is_some_and(|m| m != there) {
                    println!("It is another version than the one in {}. To change, stop that one first.", shown(&root));
                }
                if browser {
                    show(&url);
                }
                return Ok(());
            }
            if port.is_some() {
                return Err(e);
            }
            let l = (PORT + 1..PORT + 20).find_map(|p| listen(p).ok()).ok_or(e)?;
            println!("Port {PORT} is in use by another program, so the address is another one today.\nChats belong to their address: the ones you made at port {PORT} are not lost, but they are not shown here.\n");
            l
        }
    };
    let url = format!("http://localhost:{at}/app/");
    println!("Kabto is running at {url}\n\nIt comes from {}. Only this computer can open it.\nKeep this window open while you use it. Stop with Ctrl+C.", shown(&root));
    let _ = io::stdout().flush();
    if browser {
        std::thread::spawn(move || show(&url));
    }
    let site = Site { root, port: at, rules: rules() };
    forever(&listener, |s| site.serve(s));
    Ok(())
}

fn show(url: &str) {
    let mut c = if cfg!(windows) {
        let mut c = Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler");
        c
    } else {
        Command::new(if cfg!(target_os = "macos") { "open" } else { "xdg-open" })
    };
    let done = c.arg(url).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    if !done.is_ok_and(|s| s.success()) {
        println!("\nThe browser did not open by itself. Open this address in it: {url}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_every_rule_of_the_site() {
        let all = rules();
        assert!(all.len() >= 5);
        for r in &all {
            assert!(fits(&r.source, "/x").is_some(), "{} is written in a new way: teach it to fits()", r.source);
            assert!(!r.heads.is_empty() && r.heads.iter().all(|h| !h.0.is_empty() && !h.1.is_empty() && !h.1.contains(['\r', '\n'])));
        }
        let s = Site { root: PathBuf::new(), port: 1, rules: all };
        let get = |path: &str, name: &str| s.heads(path, "x").into_iter().filter(|h| h.0.eq_ignore_ascii_case(name)).map(|h| h.1).collect::<Vec<_>>().join("|");
        for path in ["/app/", "/app/js/main.js"] {
            assert_eq!(get(path, "cross-origin-opener-policy"), "same-origin");
            assert_eq!(get(path, "cross-origin-embedder-policy"), "require-corp");
            assert!(get(path, "content-security-policy").contains("wasm-unsafe-eval"));
        }
        assert_eq!(get("/docs/", "cross-origin-embedder-policy"), "");
        assert!(get("/", "content-security-policy").starts_with("default-src 'none'") && !get("/", "content-security-policy").contains("wasm"));
        assert_eq!(get("/404", "x-content-type-options"), "nosniff");
        assert!(get("/app/manifest.webmanifest", "content-type").contains("manifest"));
    }
    #[test]
    fn stays_in_its_folder() {
        assert_eq!(decode("/app/?x=1#y").as_deref(), Some("/app/"));
        assert_eq!(decode("/").as_deref(), Some("/"));
        assert_eq!(decode("/a%20b/%C3%A9.js").as_deref(), Some("/a b/é.js"));
        for no in ["", "app", "/..", "/../x", "/a/../../x", "/%2e%2e/x", "/a/%2e%2e%2fx", "/..%5cx", "/a\\b", "/c:/x", "/.git/config", "//evil.example/", "/a//b", "/%", "/%2", "/%zz", "/%ff", "/a%00", "/a%0d%0aX: y", "/a%2"] {
            assert!(decode(no).is_none(), "{no}");
        }
    }
    #[test]
    fn a_part_of_a_file() {
        assert_eq!(range("bytes=0-0", 9), Some((0, 1)));
        assert_eq!(range("bytes=5-", 9), Some((5, 9)));
        assert_eq!(range("bytes=-3", 9), Some((6, 9)));
        assert_eq!(range("bytes=2-18446744073709551615", 9), Some((2, 9)));
        for no in ["", "bytes=9-", "bytes=5-2", "bytes=-", "bytes=1-2,4-5", "bytes=a-b", "bytes=-0", "bytes=99999999999999999999-"] {
            assert_eq!(range(no, 9), None, "{no}");
        }
    }
}
