//! `kabto doctor`: what is on this computer that the app can use, and what to type when something is in the way.
//! It only asks: programs at their usual ports, on this computer, and a few commands for their version. It changes nothing.
use crate::{
    http::{ask, listen, Heard, SITE},
    json::Json,
    open,
};
use std::{
    io::Read,
    path::PathBuf,
    process::{Command, Stdio},
    time::{Duration, Instant},
};

const WAIT: Duration = Duration::from_millis(1500);
const HOME: &str = "http://localhost:4680";

#[derive(Clone, Copy, PartialEq, Debug)]
enum Who {
    Ollama,
    Jan,
    LmStudio,
    Llama,
}
use Who::{Jan, Llama, LmStudio, Ollama};

/// What a model server at a port answered.
struct Found {
    port: u16,
    version: Option<String>,
    /// None: it does not say without a key, or in a way we cannot read.
    models: Option<usize>,
    needs_key: bool,
    site: bool,
    home: bool,
}

/// May a page at `origin` read this answer?
fn open_to(h: &Heard, origin: &str) -> bool {
    h.heads.get("access-control-allow-origin").is_some_and(|v| v == "*" || v == origin)
}

fn look(who: Who, port: u16) -> Result<Found, bool> {
    // Err(true): something else answers there. Err(false): nothing does.
    let list = ask(port, "GET", "/v1/models", SITE, WAIT);
    let Some(list) = list else { return Err(std::net::TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), WAIT).is_ok()) };
    let answers = |origin: &str, h: &Heard| {
        // Some refuse a stranger before they say who may call: then the question that a browser asks first tells.
        open_to(h, origin) || [401, 403].contains(&h.code) && ask(port, "OPTIONS", "/v1/models", origin, WAIT).is_some_and(|h| h.code < 300 && open_to(&h, origin))
    };
    let site = answers(SITE, &list);
    let near = ask(port, "GET", "/v1/models", HOME, WAIT);
    let home = near.as_ref().is_some_and(|h| answers(HOME, h));
    // The list as this computer sees it, without a page: a refused page gets no list.
    let mine = ask(port, "GET", "/v1/models", "", WAIT).unwrap_or(list);
    let read = Json::read(&mine.body).ok();
    let data = read.as_ref().and_then(|j| j.get("data"));
    let models = data.map(|d| d.list().map_or(0, <[Json]>::len)); // Ollama says null when it has none
    let needs_key = [401, 403].contains(&mine.code);
    let text = |path: &str, name: &str| ask(port, "GET", path, "", WAIT).filter(|h| h.code == 200).and_then(|h| Some(Json::read(&h.body).ok()?.get(name)?.text()?.chars().filter(|c| !c.is_control()).take(40).collect::<String>()));
    let version = match who {
        Ollama => text("/api/version", "version"),
        Llama => text("/props", "build_info"),
        Jan | LmStudio => None,
    };
    let right = match who {
        Ollama => version.is_some(),
        Llama => version.is_some() || models.is_some() && text("/health", "status").is_some(),
        Jan | LmStudio => models.is_some() || needs_key,
    };
    if right { Ok(Found { port, version, models, needs_key, site, home }) } else { Err(true) }
}

/// Where a command is, looked up the way a terminal does.
fn which(name: &str) -> Option<PathBuf> {
    let ends: &[&str] = if cfg!(windows) { &[".exe", ".cmd", ".bat"] } else { &[""] };
    std::env::split_paths(&std::env::var_os("PATH")?).flat_map(|d| ends.iter().map(move |e| d.join(format!("{name}{e}")))).find(|p| p.is_file())
}
/// The first line a command says, when it says it soon.
fn says(name: &str, args: &[&str]) -> Option<String> {
    let mut c = Command::new(which(name)?).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let began = Instant::now();
    while c.try_wait().ok()?.is_none() {
        if began.elapsed() > Duration::from_secs(6) {
            let _ = c.kill();
            let _ = c.wait();
            return None;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let mut out = String::new();
    c.stdout.take()?.take(4096).read_to_string(&mut out).ok()?;
    let line: String = out.lines().next()?.chars().filter(|c| !c.is_control()).take(100).collect();
    (!line.trim().is_empty()).then(|| line.trim().to_string())
}

fn line(name: &str, text: &str) {
    println!("  {name:<12} {text}");
}
fn fix(text: &str) {
    for t in text.lines() {
        println!("  {:<12}   {t}", "");
    }
}

/// The lines that let the public site use Ollama. Addresses that are allowed already stay allowed.
fn ollama_origins(now: &str) -> String {
    let value = if now.is_empty() { SITE.to_string() } else { format!("{now},{SITE}") };
    if cfg!(windows) {
        format!("setx OLLAMA_ORIGINS \"{value}\"\nThen quit Ollama from the taskbar and open it again.")
    } else if cfg!(target_os = "macos") {
        format!("launchctl setenv OLLAMA_ORIGINS \"{value}\"\nThen quit Ollama and open it again.")
    } else {
        format!("If Ollama runs as a service: sudo systemctl edit ollama.service, and add these two lines:\n  [Service]\n  Environment=\"OLLAMA_ORIGINS={value}\"\nthen: sudo systemctl daemon-reload && sudo systemctl restart ollama\nIf you start it yourself: OLLAMA_ORIGINS=\"{value}\" ollama serve")
    }
}

fn fix_page(who: Who) -> String {
    match who {
        Ollama => ollama_origins(&std::env::var("OLLAMA_ORIGINS").unwrap_or_default()),
        LmStudio => "lms server start --cors\nor in LM Studio, in the settings of its server, turn CORS on.".into(),
        Jan => format!("In Jan, Settings, Local API Server: turn CORS on, and add {} to Trusted Hosts.", SITE.trim_start_matches("https://")),
        Llama => format!("Start it again with one more option: llama-server --cors-origins {SITE}"),
    }
}

/// `ports`: other ports than the usual ones, as the person gave them.
pub fn run(ports: [Option<u16>; 4]) -> Result<(), String> {
    println!("kabto {} on {} ({}), {} threads", env!("CARGO_PKG_VERSION"), std::env::consts::OS, std::env::consts::ARCH, std::thread::available_parallelism().map_or(1, |n| n.get()));
    if let Some(card) = says("nvidia-smi", &["--query-gpu=name,memory.total", "--format=csv,noheader"]) {
        println!("Graphics: {card}");
    }

    println!("\nThe app");
    match (open::running(open::PORT), open::folder()) {
        (Some(_), _) => line("kabto open", &format!("is running at http://localhost:{}/app/", open::PORT)),
        (None, Some(f)) => line("kabto open", &format!("can start it from {}", open::shown(&f))),
        (None, None) => {
            line("kabto open", "the app is not beside this program.");
            fix(&format!("Use it at {SITE}/app/, or say where it is: kabto open --folder dist"));
        }
    }

    println!("\nPrograms with models");
    // Two for llama.cpp: 8080 was its usual port for years, newer ones say 9931.
    let usual: [(Who, &str, &[u16], &str); 4] = [(Ollama, "Ollama", &[11434], "ollama"), (LmStudio, "LM Studio", &[1234], "lms"), (Jan, "Jan", &[1337], ""), (Llama, "llama.cpp", &[8080, 9931], "llama-server")];
    let found: Vec<Vec<(u16, Result<Found, bool>)>> = std::thread::scope(|s| {
        let work: Vec<_> = usual
            .iter()
            .zip(ports)
            .map(|((who, _, all, _), own)| {
                let all = own.map_or(all.to_vec(), |p| vec![p]);
                s.spawn(move || all.into_iter().map(|p| (p, look(*who, p))).collect::<Vec<_>>())
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap_or_default()).collect()
    });
    let (mut any, mut closed) = (false, false);
    for ((who, name, _, command), seen) in usual.iter().zip(&found) {
        let mut here = false;
        for f in seen.iter().filter_map(|(_, r)| r.as_ref().ok()) {
            (any, here) = (true, true);
            let version = f.version.as_ref().map_or(String::new(), |v| format!(" {v}"));
            let models = match f.models {
                _ if f.needs_key => ", wants its key: paste it in the app too".into(),
                Some(1) => ", 1 model".to_string(),
                Some(n) => format!(", {n} models"),
                None => String::new(),
            };
            line(name, &format!("runs{version} at port {}{models}", f.port));
            if f.models == Some(0) && !f.needs_key {
                fix(if *who == Ollama { "It has no model yet. Type: ollama pull qwen3.5:4b" } else { "It has no model yet. Download one in it." });
            }
            match (f.home, f.site) {
                (true, true) => line("", "answers the app, from this computer and from the public site"),
                (true, false) => {
                    closed = true;
                    line("", "answers the app when you start it with: kabto open");
                    line("", "does not answer the public site. To allow it, type:");
                    fix(&fix_page(*who));
                }
                (false, true) => line("", "answers the public site, but not kabto open"),
                (false, false) => {
                    closed = true;
                    line("", "does not answer web pages. To allow the app, type:");
                    fix(&fix_page(*who));
                }
            }
            if !f.home && !f.site || !f.site && *who == Llama {
                fix(&format!("Or without changing it: kabto bridge http://localhost:{}/v1", f.port));
            }
        }
        if here {
            continue;
        }
        let other: Vec<String> = seen.iter().filter(|(_, r)| matches!(r, Err(true))).map(|(p, _)| p.to_string()).collect();
        if !other.is_empty() {
            line(name, &format!("is not at port {}: another program answers there", other.join(" or ")));
        } else if !command.is_empty() && which(command).is_some() {
            line(name, "is installed, but does not run. To start it:");
            fix(match who {
                Ollama => "Open Ollama, or type: ollama serve",
                LmStudio => "lms server start --cors",
                _ => "llama-server -m model.gguf",
            });
        } else {
            line(name, if *who == Jan { "does not answer. If you have it: Settings, Local API Server, Start Server" } else { "was not found" });
        }
    }
    if !any {
        println!("\n  None of them runs. The app also has small models that run in the browser, with nothing to install.\n  For better answers: install Ollama from ollama.com, then type: ollama pull qwen3.5:4b");
    } else if closed && open::folder().is_some() {
        println!("\n  The short way: type kabto open. An app at localhost is allowed by more programs than a public site.");
    }
    let host = std::env::var("OLLAMA_HOST").unwrap_or_default();
    if host.contains("0.0.0.0") || host.contains("[::]") {
        println!("\n  Look closer: OLLAMA_HOST is {}. Other devices on your network can use your Ollama too.\n  If you do not want that, remove this variable and start Ollama again.", host.chars().filter(|c| !c.is_control()).take(60).collect::<String>());
    }

    println!("\nFor extensions that are programs on this computer");
    for (command, what) in [("npx", "needed by those that start with npx. It comes with Node.js: nodejs.org"), ("uvx", "needed by those that start with uvx. It comes with uv: docs.astral.sh/uv")] {
        match says(command, &["--version"]) {
            Some(v) => line(command, v.trim_start_matches("uvx ").trim_start_matches("uv ")),
            None if which(command).is_some() => line(command, "is there, but did not say its version"),
            None => line(command, &format!("was not found. {what}")),
        }
    }

    println!("\nPorts of this command");
    for (port, what) in [(open::PORT, "kabto open"), (8420, "kabto bridge"), (8410, "kabto serve")] {
        let free = listen(port).is_ok();
        line(&port.to_string(), &if free { format!("free for {what}") } else { format!("in use, by {what} or by another program. Another one: {what} --port {}", port + 100) });
    }
    println!("\nNothing was changed, and nothing left this computer.");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn who_may_read() {
        let h = |v: &str| Heard { code: 200, heads: [("access-control-allow-origin".to_string(), v.to_string())].into(), body: String::new() };
        assert!(open_to(&h("*"), SITE) && open_to(&h(SITE), SITE));
        assert!(!open_to(&h(HOME), SITE) && !open_to(&h(""), SITE) && !open_to(&h("null"), SITE));
        assert!(ollama_origins("https://a.example").contains(&format!("https://a.example,{SITE}")));
    }
}
