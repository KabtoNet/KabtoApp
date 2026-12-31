//! `kabto bridge`: gives a program that speaks MCP on its input and output (stdio) an address on this computer, so that
//! a web page can use it. One session is one run of the program.
//!
//! Who may call: this computer only (127.0.0.1), with the token that is new at every start, and from a page only when
//! the page is Kabto. The name in the address is checked too, or another site could point its own name at this computer.
//! The program's text is passed on as it came. Nothing is written to a file.
//!
//! With --config it reads the usual `mcpServers` file of other apps, and every program in it gets its own address.
//!
//! With an address instead of a program (`kabto bridge http://localhost:20128/v1`) it does the same for a model server on
//! this computer that does not answer web pages by itself. The token is then a part of the address.
use crate::http::{Asked, answer, cors, forever, listen, pages, welcome, MAX_HEAD};
use crate::json::Json;
use crate::web::{Rules, Web};
use std::{
    collections::HashMap,
    hash::{BuildHasher, Hasher},
    io::{BufRead, BufReader, Read, Write},
    net::TcpStream,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        mpsc::{channel, RecvTimeoutError, Sender},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};

const HEADERS: &str = "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name";
const MAX_SESSIONS: usize = 6;
const MAX_WAIT: Duration = Duration::from_secs(600);
/// The longest line of a program. A picture is a few million letters.
const MAX_LINE: u64 = 64 * 1024 * 1024;

/* ---------- just enough JSON ---------- */

/// The members of the outer object, as they are written: `[("id", "7"), ("method", "\"ping\"")]`. None when it is not an object.
pub fn members(text: &str) -> Option<Vec<(&str, &str)>> {
    let b = text.as_bytes();
    let space = |mut i: usize| {
        while i < b.len() && b[i].is_ascii_whitespace() {
            i += 1;
        }
        i
    };
    let string = |mut i: usize| -> Option<usize> {
        // From an opening quote to behind the closing one.
        i += 1;
        while i < b.len() {
            match b[i] {
                b'\\' => i += 2,
                b'"' => return Some(i + 1),
                _ => i += 1,
            }
        }
        None
    };
    let value = |mut i: usize| -> Option<usize> {
        let mut deep = 0usize;
        loop {
            match *b.get(i)? {
                b'"' => i = string(i)?,
                b'{' | b'[' => {
                    deep += 1;
                    i += 1;
                }
                b'}' | b']' if deep > 0 => {
                    deep -= 1;
                    i += 1;
                }
                b',' | b'}' | b']' if deep == 0 => return Some(i),
                _ => i += 1,
            }
            if deep == 0 {
                let next = space(i);
                if matches!(b.get(next), Some(b',' | b'}')) {
                    return Some(i);
                }
                i = next; // or a million spaces would be looked at a million times each
            }
        }
    };
    let mut i = space(0);
    if b.get(i) != Some(&b'{') {
        return None;
    }
    i = space(i + 1);
    let mut out = Vec::new();
    if b.get(i) == Some(&b'}') {
        return Some(out);
    }
    loop {
        if b.get(i) != Some(&b'"') {
            return None;
        }
        let end = string(i)?;
        let name = text.get(i + 1..end - 1)?;
        i = space(end);
        if b.get(i) != Some(&b':') {
            return None;
        }
        let from = space(i + 1);
        let to = value(from)?;
        out.push((name, text.get(from..to)?.trim_end()));
        i = space(to);
        match b.get(i)? {
            b',' => i = space(i + 1),
            b'}' => return Some(out),
            _ => return None,
        }
    }
}
fn member<'a>(list: &[(&'a str, &'a str)], name: &str) -> Option<&'a str> {
    list.iter().rev().find(|m| m.0 == name).map(|m| m.1)
}

/* ---------- the program ---------- */

/// How to start one program, and the address it gets.
#[derive(Debug, Default, PartialEq)]
pub struct Program {
    name: String,
    path: String,
    command: Vec<String>,
    env: Vec<(String, String)>,
    folder: Option<String>,
}

/// Reads the `mcpServers` file that many apps use. Gives the programs, and a sentence for each part that is not used.
pub fn config(text: &str) -> Result<(Vec<Program>, Vec<String>), String> {
    let file = Json::read(text)?;
    let (mut programs, mut notes): (Vec<Program>, Vec<String>) = (Vec::new(), Vec::new());
    let named = |n: &str| ["mcpServers", "servers"].contains(&n);
    let list = file.object().and_then(|o| o.iter().find(|m| named(&m.0))).and_then(|m| m.1.object()).ok_or("there is no list named mcpServers in it")?;
    for (n, _) in file.object().unwrap_or_default().iter().filter(|m| !named(&m.0)) {
        notes.push(format!("{}: this part of the file is not used here", shown(n)));
    }
    for (name, s) in list {
        let who = shown(name);
        let text = |n: &str| s.get(n).and_then(Json::text);
        let on = |n: &str| if let Some(Json::Bool(b)) = s.get(n) { Some(*b) } else { None };
        if on("disabled") == Some(true) || on("enabled") == Some(false) {
            notes.push(format!("{who}: left out, because it is turned off in the file"));
            continue;
        }
        let Some(command) = text("command").filter(|c| !c.trim().is_empty()) else {
            notes.push(if text("url").or(text("serverUrl")).is_some() {
                format!("{who}: left out, because it is an address and not a program. Add its address in the app: Extensions, Add")
            } else {
                format!("{who}: left out, because it has no command")
            });
            continue;
        };
        // A list of texts, or nothing at all. Numbers are written as such by some people.
        let plain = |v: &Json| match v {
            Json::Text(t) => Some(t.clone()),
            Json::Number(_) | Json::Bool(_) => Some(v.to_string()),
            _ => None,
        };
        let args: Option<Vec<String>> = s.get("args").map_or(Some(vec![]), |a| a.list()?.iter().map(plain).collect());
        let env: Option<Vec<(String, String)>> = s.get("env").map_or(Some(vec![]), |e| e.object()?.iter().map(|(k, v)| Some((k.clone(), plain(v)?))).collect());
        let (Some(args), Some(env)) = (args, env) else {
            notes.push(format!("{who}: left out, because args must be a list of texts and env a list of names with a text"));
            continue;
        };
        if env.iter().any(|(k, v)| k.is_empty() || k.contains(['=', '\0']) || v.contains('\0')) || args.iter().any(|a| a.contains('\0')) || command.contains('\0') {
            notes.push(format!("{who}: left out, because a name or value in it cannot be used"));
            continue;
        }
        let folder = text("cwd").map(String::from);
        if let Some(v) = [command].into_iter().chain(args.iter().map(String::as_str)).chain(env.iter().map(|e| e.1.as_str())).chain(folder.as_deref()).find(|v| v.contains("${")) {
            // The value may be a secret, so only the name of the hole is shown.
            let hole: String = v.split("${").nth(1).unwrap_or("").chars().take_while(|c| *c != '}').take(40).collect();
            notes.push(format!("{who}: left out, because ${{{}}} is filled in by another app. Write the value itself in the file", shown(&hole)));
            continue;
        }
        for (k, _) in s.object().unwrap_or_default() {
            match k.as_str() {
                "command" | "args" | "env" | "cwd" | "disabled" | "enabled" => {}
                "type" | "transport" if text(k) == Some("stdio") => {}
                "autoApprove" | "alwaysAllow" => notes.push(format!("{who}: {k} is not used. Kabto asks before each call")),
                _ => notes.push(format!("{who}: {} is not used here", shown(k))),
            }
        }
        let mut slug: String = name.to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect::<String>().split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
        if slug.is_empty() {
            slug = "program".into();
        }
        let mut path = format!("/{slug}/mcp");
        for n in 2.. {
            if programs.iter().all(|p| p.path != path) {
                break;
            }
            path = format!("/{slug}-{n}/mcp");
        }
        programs.push(Program { name: who, path, command: [command.to_string()].into_iter().chain(args).collect(), env, folder });
    }
    Ok((programs, notes))
}
/// A name from a file, fit for a terminal.
fn shown(name: &str) -> String {
    name.chars().map(|c| if c.is_control() { ' ' } else { c }).take(60).collect()
}

struct Session {
    /// Which program it runs: its place in the list.
    of: usize,
    child: Mutex<Child>,
    /// None: the session is over.
    input: Mutex<Option<ChildStdin>>,
    /// Who waits for which answer. None: the program has ended.
    waiting: Mutex<Option<HashMap<String, Sender<String>>>>,
    used: Mutex<Instant>,
}
impl Session {
    fn start(program: &Program, of: usize) -> Result<Arc<Session>, String> {
        let mut child = open(program)?;
        let input = child.stdin.take().ok_or("no input")?;
        let output = child.stdout.take().ok_or("no output")?;
        let s = Arc::new(Session { of, child: Mutex::new(child), input: Mutex::new(Some(input)), waiting: Mutex::new(Some(HashMap::new())), used: Mutex::new(Instant::now()) });
        let me = s.clone();
        std::thread::spawn(move || {
            let mut output = BufReader::new(output);
            let mut line = Vec::new();
            loop {
                line.clear();
                match (&mut output).take(MAX_LINE).read_until(b'\n', &mut line) {
                    Ok(n) if n > 0 && (n as u64) < MAX_LINE => me.heard(String::from_utf8_lossy(&line).trim_end_matches(['\n', '\r'])),
                    _ => break,
                }
            }
            me.waiting.lock().unwrap().take(); // everyone who waits is told by the closed channel
            me.end(); // it says nothing any more: nothing of it stays behind
        });
        Ok(s)
    }
    fn heard(&self, line: &str) {
        let Some(m) = members(line) else { return }; // some programs also print other things
        match (member(&m, "id"), member(&m, "method")) {
            (Some(id), None) => {
                if let Some(to) = self.waiting.lock().unwrap().as_mut().and_then(|w| w.remove(id)) {
                    let _ = to.send(line.to_string());
                }
            }
            // The program asks us something: it lives without an answer, but not without a refusal.
            (Some(id), Some(method)) => {
                let _ = self.say(&if method == "\"ping\"" { format!(r#"{{"jsonrpc":"2.0","id":{id},"result":{{}}}}"#) } else { format!(r#"{{"jsonrpc":"2.0","id":{id},"error":{{"code":-32601,"message":"Not supported"}}}}"#) });
            }
            (None, _) => {
                // News, such as progress: to everyone who waits.
                if let Some(w) = self.waiting.lock().unwrap().as_ref() {
                    for to in w.values() {
                        let _ = to.send(line.to_string());
                    }
                }
            }
        }
    }
    /// One message is one line.
    fn say(&self, message: &str) -> std::io::Result<()> {
        let line: String = message.chars().map(|c| if c == '\n' || c == '\r' { ' ' } else { c }).collect();
        let mut to = self.input.lock().unwrap();
        let to = to.as_mut().ok_or(std::io::ErrorKind::BrokenPipe)?;
        to.write_all(line.as_bytes())?;
        to.write_all(b"\n")?;
        to.flush()
    }
    /// Closes the input, which tells the program to end, and stops it when it does not. `npx` starts the real program as a
    /// child of its own, so those are looked up first and stopped too: a program that ends leaves its children running.
    fn end(self: &Arc<Self>) {
        let me = self.clone();
        std::thread::spawn(move || {
            let first = me.input.lock().unwrap().is_some();
            let id = me.child.lock().unwrap().id();
            let behind = if first { family(id) } else { Vec::new() };
            me.input.lock().unwrap().take();
            for _ in 0..30 {
                if !matches!(me.child.lock().unwrap().try_wait(), Ok(None)) && behind.is_empty() {
                    return;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            let mut c = me.child.lock().unwrap();
            if matches!(c.try_wait(), Ok(None)) {
                if cfg!(windows) {
                    quiet("taskkill", &["/PID", &id.to_string(), "/T", "/F"]);
                }
                let _ = c.kill();
                let _ = c.wait();
            }
            // The number of a program that ended can belong to another one by now: only the same number with the same words counts.
            let now = running();
            for p in behind.iter().filter(|p| now.iter().any(|n| n.id == p.id && n.words == p.words)) {
                quiet("kill", &["-KILL", &p.id.to_string()]);
            }
        });
    }
}

/// A program that runs, as the list of the system names it.
#[derive(Clone)]
struct Running {
    id: u32,
    parent: u32,
    words: String,
}
/// Every program that runs. Nothing on Windows, where taskkill knows the children by itself, or when there is no `ps`.
fn running() -> Vec<Running> {
    if cfg!(windows) {
        return Vec::new();
    }
    let Ok(out) = Command::new("ps").args(["-A", "-o", "pid=,ppid=,args="]).stdin(Stdio::null()).stderr(Stdio::null()).output() else { return Vec::new() };
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .filter_map(|l| {
            let mut w = l.split_whitespace();
            Some(Running { id: w.next()?.parse().ok()?, parent: w.next()?.parse().ok()?, words: w.collect::<Vec<_>>().join(" ") })
        })
        .collect()
}
/// The children of a program, and theirs.
fn family(of: u32) -> Vec<Running> {
    let all = running();
    let (mut found, mut at): (Vec<Running>, usize) = (Vec::new(), 0);
    let mut parent = of;
    loop {
        found.extend(all.iter().filter(|p| p.parent == parent && p.id != of).cloned());
        let Some(next) = found.get(at) else { return found };
        (parent, at) = (next.id, at + 1);
    }
}
fn quiet(program: &str, args: &[&str]) {
    let _ = Command::new(program).args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
}

/// On Windows `npx` is a file named npx.cmd, which only opens under that name.
fn open(program: &Program) -> Result<Child, String> {
    let (first, rest) = program.command.split_first().ok_or("no program")?;
    let names = if cfg!(windows) && !first.contains('.') { vec![first.clone(), format!("{first}.cmd"), format!("{first}.exe")] } else { vec![first.clone()] };
    let mut why = String::new();
    for name in names {
        let mut c = Command::new(&name);
        if let Some(f) = &program.folder {
            c.current_dir(f);
        }
        match c.args(rest).envs(program.env.iter().map(|(k, v)| (k, v))).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn() {
            Ok(c) => return Ok(c),
            Err(e) => why = format!("{first}: {e}"),
        }
    }
    if program.folder.as_ref().is_some_and(|f| !std::path::Path::new(f).is_dir()) {
        why = "its folder (cwd) does not exist".into();
    }
    Err(why)
}

/* ---------- the address ---------- */

/// A server for models on this computer: its port, and where its address starts, such as "/v1".
struct Server {
    port: u16,
    base: String,
}
/// Only this computer: http://localhost or http://127.0.0.1.
fn server(address: &str) -> Result<Server, String> {
    let rest = address.strip_prefix("http://").and_then(|r| r.strip_prefix("localhost").or_else(|| r.strip_prefix("127.0.0.1"))).ok_or("the address must start with http://localhost")?;
    let (port, base) = rest.split_once('/').map_or((rest, String::new()), |(p, b)| (p, format!("/{}", b.trim_end_matches('/'))));
    let port = if port.is_empty() { Some(80) } else { port.strip_prefix(':').and_then(|p| p.parse().ok()) };
    let plain = base.bytes().all(|c| c.is_ascii_alphanumeric() || b"/-_.".contains(&c)) && !base.contains("..");
    match port {
        Some(port) if plain => Ok(Server { port, base: base.trim_end_matches('/').to_string() }),
        _ => Err(format!("{address} is not an address such as http://localhost:20128/v1")),
    }
}

struct Bridge {
    programs: Vec<Program>,
    server: Option<Server>,
    port: u16,
    token: String,
    pages: Vec<String>,
    sessions: Mutex<HashMap<String, Arc<Session>>>,
    /// `kabto web`: this program answers by itself, see web.rs.
    web: Option<Web>,
}

/// Unpredictable without a library: the keys of RandomState come from the system.
fn secret() -> String {
    (0..4u64).map(|i| {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u64(i);
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |t| t.as_nanos()));
        format!("{:016x}", h.finish())
    }).collect()
}
/// Takes the same time wherever the first difference is.
pub fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

impl Bridge {
    fn serve(&self, mut stream: TcpStream) {
        let Some((asked, origin)) = welcome(&mut stream, self.port, &self.pages, HEADERS) else { return };
        if let Some(server) = &self.server {
            return self.pass(server, &mut stream, &origin, &asked);
        }
        let Some(of) = self.programs.iter().position(|p| p.path == asked.path) else { return answer(&mut stream, 404, &origin, &[], "") };
        let token = asked.heads.get("authorization").and_then(|a| a.strip_prefix("Bearer ")).unwrap_or("");
        if !same(token, &self.token) {
            return answer(&mut stream, 401, &origin, &[("WWW-Authenticate", "Bearer")], "");
        }
        if let (Some(web), "POST") = (&self.web, asked.method.as_str()) {
            let (code, text) = web.answer(&asked.body);
            return answer(&mut stream, code, &origin, &[("Content-Type", "application/json"), ("Cache-Control", "no-store")], &text);
        }
        let id = asked.heads.get("mcp-session-id").cloned().unwrap_or_default();
        match asked.method.as_str() {
            "POST" => self.post(&mut stream, &origin, of, &id, &asked.body),
            "DELETE" => {
                let mut all = self.sessions.lock().unwrap();
                let gone = if all.get(&id).is_some_and(|s| s.of == of) { all.remove(&id) } else { None };
                drop(all);
                if let Some(s) = &gone {
                    s.end();
                }
                answer(&mut stream, if gone.is_some() { 204 } else { 404 }, &origin, &[], "");
            }
            _ => answer(&mut stream, 405, &origin, &[("Allow", "POST, DELETE")], ""),
        }
    }
    /// Hands a question to the model server and its answer back, piece by piece, as it comes.
    fn pass(&self, server: &Server, stream: &mut TcpStream, origin: &str, asked: &Asked) {
        let Some((token, path)) = asked.path.strip_prefix('/').and_then(|p| p.split_once('/')) else { return answer(stream, 404, origin, &[], "") };
        if !same(token, &self.token) {
            return answer(stream, 401, origin, &[], "");
        }
        let path = format!("/{path}");
        let inside = path.strip_prefix(server.base.as_str()).is_some_and(|r| r.starts_with('/'));
        if !inside || path.contains("..") || path.contains('%') || !["GET", "POST"].contains(&asked.method.as_str()) {
            return answer(stream, 404, origin, &[], "");
        }
        let Ok(mut to) = TcpStream::connect(("localhost", server.port)) else {
            return answer(stream, 502, origin, &[("Content-Type", "application/json")], r#"{"error":{"message":"The model server does not answer. Is it running?"}}"#);
        };
        let _ = to.set_read_timeout(Some(MAX_WAIT));
        let more: String = ["authorization", "content-type", "accept"].iter().filter_map(|n| asked.heads.get(*n).map(|v| format!("{n}: {v}\r\n"))).collect();
        let sent = write!(to, "{} {path} HTTP/1.1\r\nHost: localhost:{}\r\nConnection: close\r\n{more}Content-Length: {}\r\n\r\n{}", asked.method, server.port, asked.body.len(), asked.body);
        let mut from = BufReader::new(to);
        let mut head = Vec::new();
        while sent.is_ok() && !head.ends_with(b"\r\n\r\n") {
            match (&mut from).take((MAX_HEAD - head.len()) as u64).read_until(b'\n', &mut head) {
                Ok(n) if n > 0 => {}
                _ => break,
            }
        }
        let head = String::from_utf8_lossy(&head);
        let mut lines = head.trim_end().split("\r\n");
        let Some(code) = lines.next().and_then(|l| l.split(' ').nth(1)).and_then(|c| c.parse::<u16>().ok()) else {
            return answer(stream, 502, origin, &[("Content-Type", "application/json")], r#"{"error":{"message":"The model server sent nothing that can be read"}}"#);
        };
        // What the page may read is for us to say, so only these come through.
        let keep: String = lines.filter(|l| l.split_once(':').is_some_and(|(n, _)| ["content-type", "content-length", "transfer-encoding", "content-encoding", "retry-after"].iter().any(|k| n.eq_ignore_ascii_case(k)))).map(|l| format!("{l}\r\n")).collect();
        if write!(stream, "HTTP/1.1 {code} Kabto\r\n{}Cache-Control: no-store\r\nConnection: close\r\n{keep}\r\n", cors(origin)).is_err() {
            return;
        }
        let mut piece = [0u8; 16 * 1024];
        while let Ok(n) = from.read(&mut piece) {
            if n == 0 || stream.write_all(&piece[..n]).and_then(|()| stream.flush()).is_err() {
                break;
            }
        }
    }
    fn post(&self, stream: &mut TcpStream, origin: &str, of: usize, session: &str, body: &str) {
        let refuse = |stream: &mut TcpStream, code: u16, id: &str, number: i32, why: &str| {
            let why: String = why.chars().map(|c| if c == '"' || c == '\\' || c.is_control() { ' ' } else { c }).collect();
            answer(stream, code, origin, &[("Content-Type", "application/json")], &format!(r#"{{"jsonrpc":"2.0","id":{id},"error":{{"code":{number},"message":"{why}"}}}}"#));
        };
        let Some(m) = members(body) else { return refuse(stream, 400, "null", -32700, "One JSON object is expected") };
        let (id, method) = (member(&m, "id"), member(&m, "method"));
        if method == Some("\"server/discover\"") {
            // The newer way of connecting has no sessions. The page falls back to `initialize`.
            return refuse(stream, 400, id.unwrap_or("null"), -32601, "Method not found");
        }
        let mut name = session.to_string();
        let run = if method == Some("\"initialize\"") {
            match Session::start(&self.programs[of], of) {
                Ok(s) => {
                    name = secret();
                    let mut all = self.sessions.lock().unwrap();
                    // A page that was reloaded does not say goodbye.
                    while all.values().filter(|s| s.of == of).count() >= MAX_SESSIONS {
                        let Some(old) = all.iter().filter(|(_, s)| s.of == of).min_by_key(|(_, s)| *s.used.lock().unwrap()).map(|(k, _)| k.clone()) else { break };
                        if let Some(s) = all.remove(&old) {
                            s.end();
                        }
                    }
                    all.insert(name.clone(), s.clone());
                    s
                }
                Err(e) => {
                    eprintln!("{} did not start. {e}", self.programs[of].name);
                    return refuse(stream, 500, id.unwrap_or("null"), -32603, &format!("The program did not start. {e}"));
                }
            }
        } else {
            let found = self.sessions.lock().unwrap().get(session).filter(|s| s.of == of).cloned();
            let Some(s) = found else { return refuse(stream, if session.is_empty() { 400 } else { 404 }, id.unwrap_or("null"), -32000, "No such session") };
            s
        };
        *run.used.lock().unwrap() = Instant::now();
        let Some(id) = id.filter(|_| method.is_some()) else {
            let code = if run.say(body).is_ok() { 202 } else { 404 };
            return answer(stream, code, origin, &[], "");
        };
        let (to, from) = channel();
        let waits = run.waiting.lock().unwrap().as_mut().map(|w| w.insert(id.to_string(), to)).is_some();
        if !waits || run.say(body).is_err() {
            self.sessions.lock().unwrap().remove(&name);
            run.end();
            return refuse(stream, 500, id, -32603, "The program has ended. Its own window or this one may say why");
        }
        // A stream, because news can come before the answer, and because an answer can take minutes.
        let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: close\r\n{}Mcp-Session-Id: {name}\r\n\r\n", cors(origin));
        let began = Instant::now();
        loop {
            match from.recv_timeout(Duration::from_secs(10)) {
                Ok(line) => {
                    let last = members(&line).is_some_and(|m| member(&m, "id") == Some(id) && member(&m, "method").is_none());
                    if write!(stream, "data: {line}\n\n").and_then(|()| stream.flush()).is_err() || last {
                        break;
                    }
                }
                Err(RecvTimeoutError::Timeout) if began.elapsed() < MAX_WAIT => {
                    if stream.write_all(b": still working\n\n").is_err() {
                        break;
                    }
                }
                Err(_) => {
                    let _ = write!(stream, "data: {{\"jsonrpc\":\"2.0\",\"id\":{id},\"error\":{{\"code\":-32603,\"message\":\"The program ended or did not answer\"}}}}\n\n");
                    break;
                }
            }
        }
        if let Some(w) = run.waiting.lock().unwrap().as_mut() {
            w.remove(id);
        };
    }
}

/// One program, or the address of a model server. `more`: other addresses of the app that may call. Runs until it is stopped.
pub fn run(program: Vec<String>, port: u16, more: Vec<String>) -> Result<(), String> {
    let name = program.join(" ");
    if program[0].starts_with("http://") || program[0].starts_with("https://") {
        let to = server(&program[0])?;
        return start(vec![], Some(to), None, port, more, |b, base| {
            format!("{name} is ready for Kabto. In the app: Models, Other service.\n\n  Address  {base}/{}{}\n\nIf the server wants a key, paste its key in the app too. The address is new each time.", b.token, b.server.as_ref().map_or("", |s| &s.base))
        });
    }
    let one = Program { name: name.clone(), path: "/mcp".into(), command: program, ..Default::default() };
    // Better now than at the first question.
    try_out(std::slice::from_ref(&one)).remove(0).map_err(|e| format!("the program did not start. {e}"))?;
    start(vec![one], None, None, port, more, |b, base| format!("{name} is ready for Kabto. In the app: Extensions, Add.\n\n  Address  {base}/mcp\n  Token    {}\n\nThe token is new each time.", b.token))
}

/// `kabto web`: the same address, token and rules, for reading web pages. No program runs behind it.
pub fn run_web(port: u16, more: Vec<String>) -> Result<(), String> {
    let me = Program { name: "web".into(), path: "/mcp".into(), ..Default::default() };
    start(vec![me], None, Some(Web::new(Rules::of_this_build())), port, more, |b, base| {
        format!("Kabto can read web pages now. In the app: Extensions, Web, Read more sites.\n\n  Address  {base}/mcp\n  Token    {}\n\nA site sees a visitor from this computer. Private addresses are refused. The token is new each time.", b.token)
    })
}

/// Every program of a file, or those in `only`.
pub fn run_all(file: &str, only: &[String], port: u16, more: Vec<String>) -> Result<(), String> {
    let text = std::fs::read_to_string(file).map_err(|e| format!("{file}: {e}"))?;
    let (mut programs, notes) = config(&text).map_err(|e| format!("{file}: {e}"))?;
    if let Some(no) = only.iter().find(|o| programs.iter().all(|p| p.name != **o)) {
        let all: Vec<&str> = programs.iter().map(|p| p.name.as_str()).collect();
        return Err(format!("{file} has no program named {no} that can be used. It has: {}", if all.is_empty() { "none".into() } else { all.join(", ") }));
    }
    programs.retain(|p| only.is_empty() || only.contains(&p.name));
    notes.iter().for_each(|n| println!("{n}."));
    let mut results = try_out(&programs).into_iter();
    programs.retain(|p| match results.next() {
        Some(Err(e)) => {
            println!("{}: left out, because it did not start. {e}.", p.name);
            false
        }
        _ => true,
    });
    if programs.is_empty() {
        return Err(format!("no program in {file} can be used"));
    }
    println!();
    start(programs, None, None, port, more, |b, base| {
        let wide = b.programs.iter().map(|p| p.name.chars().count()).max().unwrap_or(0).max(5);
        let list: String = b.programs.iter().map(|p| format!("  {:<wide$}  {base}{}\n", p.name, p.path)).collect();
        let n = b.programs.len();
        format!("{n} program{} ready for Kabto. In the app: Extensions, Add{}.\n\n{list}  {:<wide$}  {}\n\nThe token is {}new each time.", if n == 1 { " is" } else { "s are" }, if n == 1 { "" } else { ", once for each" }, "Token", b.token, if n == 1 { "" } else { "the same for all of them, and " })
    })
}

/// Starts each program for a moment, all at the same time: does it open, and does it stay?
fn try_out(programs: &[Program]) -> Vec<Result<(), String>> {
    let first: Vec<_> = programs.iter().enumerate().map(|(i, p)| Session::start(p, i)).collect();
    std::thread::sleep(Duration::from_millis(400));
    first
        .into_iter()
        .map(|s| {
            let s = s?;
            let ended = s.child.lock().unwrap().try_wait().ok().flatten();
            s.end();
            ended.map_or(Ok(()), |e| Err(format!("It ended at once ({e}). Its own message, if there is one, is above")))
        })
        .collect()
}

fn start(programs: Vec<Program>, server: Option<Server>, web: Option<Web>, port: u16, more: Vec<String>, hello: impl Fn(&Bridge, &str) -> String) -> Result<(), String> {
    let (listener, port) = listen(port)?;
    let bridge = Bridge { programs, server, port, token: secret(), pages: pages(more), sessions: Mutex::new(HashMap::new()), web };
    println!("{} Only this computer can call it. Stop with Ctrl+C.", hello(&bridge, &format!("http://localhost:{port}")));
    let _ = std::io::stdout().flush();
    forever(&listener, |stream| bridge.serve(stream));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_the_outer_members_only() {
        let m = members(r#" {"jsonrpc":"2.0", "id" : "a\"}b", "params":{"id":3,"x":[1,{"method":"no"}]},"method":"tools/call" } "#).unwrap();
        assert_eq!(member(&m, "id"), Some(r#""a\"}b""#));
        assert_eq!(member(&m, "method"), Some(r#""tools/call""#));
        assert_eq!(member(&m, "params"), Some(r#"{"id":3,"x":[1,{"method":"no"}]}"#));
        assert_eq!(member(&members(r#"{"id":7}"#).unwrap(), "id"), Some("7"));
        for bad in ["", "[]", "[{\"id\":1}]", "{", "{\"a\"", "{\"a\":", "{\"a\":1", "{\"a\":\"\\", "nope", "{a:1}", "{\"é", "{\"a\" 1}"] {
            assert!(members(bad).is_none(), "{bad}");
        }
        assert_eq!(members("{}").unwrap().len(), 0);
        assert_eq!(members("{\"a\": 1 \n , \"b\":[ ] }").unwrap(), [("a", "1"), ("b", "[ ]")]);
        let began = Instant::now();
        let long = format!("{{\"a\":1{}x", " ".repeat(1_000_000));
        assert!(members(&long).is_none() && began.elapsed() < Duration::from_secs(5), "{:?}", began.elapsed());
    }
    #[test]
    fn model_servers_on_this_computer_only() {
        let s = server("http://localhost:20128/v1/").unwrap();
        assert_eq!((s.port, s.base.as_str()), (20128, "/v1"));
        assert_eq!(server("http://127.0.0.1:8080").unwrap().base, "");
        for no in ["https://localhost:1/v1", "http://example.com/v1", "http://localhost.evil.example/v1", "http://localhost:99999/v1", "http://localhost:80@evil.example/v1", "http://localhost:1/a b", "http://localhost:1/../x", "http://localhost:1/v1\r\nX: y"] {
            assert!(server(no).is_err(), "{no}");
        }
    }
    #[test]
    fn reads_the_file_of_other_apps() {
        let (p, notes) = config(r#"{"mcpServers": {
            "Files": {"command": "npx", "args": ["-y", "fs", 7], "env": {"KEY": "very-secret"}, "cwd": "/tmp", "type": "stdio", "alwaysAllow": ["x"], "timeout": 60},
            "files": {"command": "uvx"}, "日本": {"command": "x", "disabled": false},
            "off": {"command": "x", "disabled": true}, "far": {"url": "https://a.example/mcp"}, "none": {}, "odd": 7, "wrong": {"command": "x", "args": "y"},
            "hole": {"command": "x", "env": {"A": "very-secret ${input:token} b"}}, "nul": {"command": "x", "env": {"A=B": "1"}}
        }, "inputs": []}"#).unwrap();
        assert_eq!(p.iter().map(|p| p.path.as_str()).collect::<Vec<_>>(), ["/files/mcp", "/files-2/mcp", "/program/mcp"]);
        assert_eq!((p[0].command.join(" ").as_str(), p[0].env[0].1.as_str(), p[0].folder.as_deref()), ("npx -y fs 7", "very-secret", Some("/tmp")));
        let all = notes.join("\n");
        for said in ["inputs: this part", "Files: alwaysAllow is not used. Kabto asks", "Files: timeout is not used", "off: left out", "far: left out, because it is an address", "none: left out, because it has no command", "odd: left out", "wrong: left out", "hole: left out, because ${input:token}", "nul: left out"] {
            assert!(all.contains(said), "{said}\n{all}");
        }
        assert!(!all.contains("very-secret") && notes.len() == 10, "{all}");
        for bad in ["", "[]", "{}", r#"{"mcpServers": []}"#, r#"{"mcpServers": {"a": }}"#] {
            assert!(config(bad).is_err(), "{bad}");
        }
        assert!(config(r#"{"servers": {"a": {"command": "x"}}}"#).is_ok());
    }
    #[test]
    fn a_token_is_new_each_time() {
        assert_eq!(secret().len(), 64);
        assert_ne!(secret(), secret());
        assert!(same("ab", "ab") && !same("ab", "ac") && !same("ab", "a"));
    }
}
