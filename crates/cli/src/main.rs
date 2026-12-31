//! `kabto` in a terminal: a small model of your own, from a text file to a GGUF, and a bridge to extensions on this computer.
mod bridge;
mod doctor;
mod gguf;
mod http;
mod json;
mod open;
mod serve;
mod web;
use kabto_engine::{file, model::Config, team::{self, Plan}, trainer::{fit, spread, Trainer}};
use std::{
    ffi::OsString,
    io::{self, IsTerminal, Write},
    path::{Path, PathBuf},
    process::ExitCode,
    time::Instant,
};

const HELP: &str = "\
kabto: the app and a small AI of your own, on this computer

  kabto open                           opens the app from this computer, without any website
        --folder dist                  the folder of the app, when it is not beside this program
        --port 4680  --no-browser      another port, and do not open the browser
  kabto doctor                         what it finds here (Ollama, LM Studio, Jan, llama.cpp), and what to type to fix a problem
        --ollama 11434  --lmstudio 1234  --jan 1337  --llamacpp 8080
                                       when one of them has another port than the usual one

  kabto train notes.txt                learn from a text file, and save notes.kbt beside it
        --size small|medium            0.6 or 2 million weights. Without it, the size that fits the length of the text
        --steps 200                    how long it learns. Without it, until it begins to learn by heart, or its time is over
        --out model.kbt                where to save it
  kabto write notes.kbt \"One morning\"  go on writing after these words
        --count 80  --heat 0.7         how many pieces of words, and how free (0: always the likeliest)
  kabto teach notes.kbt \"The capital of Kabto is\" \"a red helmet\"
                                       correct it: it practices until it says it
        --text notes.txt               the text it learned from, so that it forgets less
  kabto export notes.kbt notes.gguf    one file for Ollama, Jan, LM Studio and llama.cpp
  kabto info notes.kbt                 what is in the file. Reads any GGUF file too
  kabto serve notes.kbt                lets other programs use it, in the OpenAI format, at http://localhost:8410/v1
        --port 8410  --name notes      another port, and the name that programs see
        --key-file key.txt             programs must send the key in this file. Or set it as KABTO_KEY.
                                       --key word works too, but the list of running programs shows it
        --page https://my.site         your own copy of the app may call it too

  The models made here are very small: 0.2 to 2 million weights. They learn to write like your text and know nothing
  else. They do not answer questions and do not follow instructions.

  kabto bridge npx -y @modelcontextprotocol/server-filesystem ./notes
                                       lets the app use an MCP server that is a program on this computer
  kabto bridge http://localhost:20128/v1
                                       lets the app use a model server here that does not answer web pages
  kabto bridge --config mcp.json       every program in a file with mcpServers, as other apps use it, each with its address
        --only name                    only this one of them. Can be given more than once
        --port 8420                    before the program or address: another port
        --page https://my.site         before it too: your own copy of the app may call it too

  kabto web                            lets the app read web pages that you allow there
        --port 8430  --page https://my.site

Nothing leaves this computer, except that kabto web asks a site for the page you want. The app: https://www.kabto.cloud";

type Res<T> = Result<T, String>;
struct Args {
    plain: Vec<String>,
    named: Vec<(String, String)>,
}
impl Args {
    /// `known` options have a value behind them, as "--port 80" or "--port=80". Those that end in ! stand alone.
    fn read(list: impl Iterator<Item = String>, known: &[&str]) -> Res<Args> {
        let mut a = Args { plain: Vec::new(), named: Vec::new() };
        let mut list = list;
        while let Some(s) = list.next() {
            if let Some(name) = s.strip_prefix("--") {
                let (name, value) = name.split_once('=').map_or((name, None), |(n, v)| (n, Some(v.to_string())));
                if value.is_none() && known.iter().any(|k| k.strip_suffix('!') == Some(name)) {
                    a.named.push((name.into(), String::new()));
                    continue;
                }
                if !known.contains(&name) {
                    return Err(format!("--{name} is not an option here. See: kabto help"));
                }
                let value = value.or_else(|| list.next()).ok_or(format!("--{name} needs a value"))?;
                a.named.push((name.into(), value));
            } else {
                a.plain.push(s);
            }
        }
        Ok(a)
    }
    fn at(&self, i: usize, what: &str) -> Res<&str> {
        self.plain.get(i).map(String::as_str).ok_or(format!("{what} is missing. See: kabto help"))
    }
    fn get(&self, name: &str) -> Option<&str> {
        self.named.iter().rev().find(|x| x.0 == name).map(|x| x.1.as_str())
    }
    fn port(&self, name: &str) -> Res<Option<u16>> {
        self.get(name).map(|v| v.parse().map_err(|_| format!("--{name} needs a number up to 65535, not {v}"))).transpose()
    }
    fn number<T: std::str::FromStr>(&self, name: &str, or: T) -> Res<T> {
        self.get(name).map_or(Ok(or), |v| v.parse().map_err(|_| format!("--{name}: {v} is not a number it can use")))
    }
}

fn main() -> ExitCode {
    // Whoever reads this may stop early, as in: kabto help | head. That is no fault, and needs no report.
    let usual = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |why| {
        if why.payload().downcast_ref::<String>().is_some_and(|t| t.starts_with("failed printing to stdout")) {
            std::process::exit(0);
        }
        usual(why);
    }));
    let mut args = std::env::args().skip(1);
    let command = args.next().unwrap_or_else(|| "help".into());
    let done = match command.as_str() {
        "train" => Args::read(args, &["size", "steps", "out"]).and_then(train),
        "write" => Args::read(args, &["count", "heat", "seed"]).and_then(write),
        "teach" => Args::read(args, &["text"]).and_then(teach),
        "export" => Args::read(args, &[]).and_then(export),
        "info" => Args::read(args, &[]).and_then(info),
        "open" => Args::read(args, &["folder", "port", "no-browser!"]).and_then(|a| open::run(a.get("folder"), a.port("port")?, a.get("no-browser").is_none())),
        "doctor" => Args::read(args, &["ollama", "lmstudio", "jan", "llamacpp"]).and_then(|a| doctor::run([a.port("ollama")?, a.port("lmstudio")?, a.port("jan")?, a.port("llamacpp")?])),
        "serve" => Args::read(args, &["port", "page", "key", "key-file", "name"]).and_then(serve),
        "bridge" => bridge(args),
        "web" => Args::read(args, &["port", "page"]).and_then(web),
        "help" | "--help" | "-h" => {
            println!("{HELP}");
            Ok(())
        }
        "version" | "--version" | "-V" => {
            println!("kabto {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        other => Err(format!("{other} is not a command. See: kabto help")),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("kabto: {e}");
            ExitCode::FAILURE
        }
    }
}

/// The address of a copy of the app that may call too.
fn page(address: &str) -> Res<String> {
    let a = address.trim_end_matches('/');
    let name = a.strip_prefix("https://").or_else(|| a.strip_prefix("http://")).unwrap_or("");
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_graphic() && b != b'/') {
        return Err("--page needs an address, such as https://my.site".into());
    }
    Ok(a.to_string())
}

fn serve(a: Args) -> Res<()> {
    let from = a.at(0, "The model")?;
    let model = load(from)?;
    let name = a.get("name").map_or_else(|| Path::new(from).file_stem().map_or("kabto".into(), |s| s.to_string_lossy().into_owned()), String::from);
    let pages = a.named.iter().filter(|x| x.0 == "page").map(|x| page(&x.1)).collect::<Res<Vec<_>>>()?;
    serve::run(model, name, a.port("port")?.unwrap_or(8410), pages, key(a.get("key"), a.get("key-file"), std::env::var_os("KABTO_KEY"))?)
}

/// The key that programs must send. An option comes before the variable. One that is empty is a mistake, never "no key".
fn key(word: Option<&str>, file: Option<&str>, variable: Option<OsString>) -> Res<Option<String>> {
    let (from, key) = match (word, file, variable) {
        (Some(_), Some(_), _) => return Err("give --key or --key-file, not both".into()),
        (Some(w), ..) => {
            eprintln!("kabto: the list of running programs shows this key to everyone on this computer. --key-file or KABTO_KEY does not.");
            ("--key", w.to_string())
        }
        (_, Some(f), _) => (f, std::fs::read_to_string(f).map_err(|e| format!("{f}: {e}"))?),
        (.., Some(v)) => ("KABTO_KEY", v.into_string().map_err(|_| "KABTO_KEY is not text in UTF-8")?),
        _ => return Ok(None),
    };
    let key = key.trim_start_matches('\u{feff}').trim(); // an editor ends the file with a new line
    if key.is_empty() || key.chars().any(char::is_control) {
        return Err(format!("{from} must hold one key, on one line"));
    }
    Ok(Some(key.to_string()))
}

/// Options come before the program: all that follows belongs to it.
fn bridge(args: impl Iterator<Item = String>) -> Res<()> {
    let mut args = args.peekable();
    let (mut port, mut pages, mut file, mut only) = (8420u16, Vec::new(), None, Vec::new());
    while let Some(s) = args.next_if(|a| a.starts_with("--")) {
        match s.as_str() {
            "--" => break,
            "--port" => port = args.next().and_then(|v| v.parse().ok()).ok_or("--port needs a number up to 65535")?,
            "--page" => pages.push(page(&args.next().unwrap_or_default())?),
            "--config" => file = Some(args.next().ok_or("--config needs a file")?),
            "--only" => only.push(args.next().ok_or("--only needs the name of a program in the file")?),
            other => return Err(format!("{other} is not an option here. See: kabto help")),
        }
    }
    if let Some(file) = file {
        if args.next().is_some() {
            return Err("give a program or --config, not both".into());
        }
        return bridge::run_all(&file, &only, port, pages);
    }
    let program: Vec<String> = args.collect();
    if program.is_empty() {
        return Err("the program is missing, such as: kabto bridge npx -y @modelcontextprotocol/server-filesystem ./notes".into());
    }
    bridge::run(program, port, pages)
}

fn web(a: Args) -> Res<()> {
    if let Some(p) = a.plain.first() {
        return Err(format!("{p}: this command needs no address. Start it, then open pages in the app"));
    }
    let pages = a.named.iter().filter(|x| x.0 == "page").map(|x| page(&x.1)).collect::<Res<Vec<_>>>()?;
    bridge::run_web(a.port("port")?.unwrap_or(8430), pages)
}

fn load(path: &str) -> Res<Trainer> {
    let data = std::fs::read(path).map_err(|e| format!("{path}: {e}"))?;
    if data.starts_with(b"GGUF") {
        return Err(format!("{path} is a GGUF file. This needs the .kbt file it was made from. For any other GGUF use Ollama, LM Studio, Jan or llama.cpp; kabto info says what is in it"));
    }
    let (model, tokens) = file::unpack(&data).ok_or(if data.starts_with(b"KBT1") { format!("{path} is damaged") } else { format!("{path} is not a model Kabto made") })?;
    Ok(Trainer::open(model, tokens))
}
/// Written beside, then moved: a stop halfway never leaves half a model.
fn save(path: &Path, data: &[u8]) -> Res<()> {
    let part = path.with_extension("part");
    std::fs::write(&part, data).and_then(|()| std::fs::rename(&part, path)).map_err(|e| format!("{}: {e}", path.display()))
}

fn train(a: Args) -> Res<()> {
    let from = a.at(0, "The text file")?;
    let bytes = std::fs::read(from).map_err(|e| format!("{from}: {e}"))?;
    let text = String::from_utf8(bytes).map_err(|_| format!("{from} is not a text file in UTF-8"))?;
    let chars = text.chars().count();
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let mut plan = Plan::fit(chars, threads);
    if a.get("size").is_some() {
        plan = Plan { steps: 200, lines: 12, rate: 3e-3, ..plan };
    }
    if a.get("steps").is_some() {
        plan = Plan { steps: a.number("steps", 200u32)?.clamp(1, 100_000), early: false, ..plan };
    }
    let steps = plan.steps;
    let (size, cfg) = match a.get("size").unwrap_or("fit") {
        "fit" => fit(chars),
        "small" => (512, Config { vocab: 0, dim: 128, layers: 3, heads: 4, hidden: 336, ctx: 96 }),
        "medium" => (1024, Config { vocab: 0, dim: 192, layers: 4, heads: 6, hidden: 512, ctx: 128 }),
        other => return Err(format!("--size {other}: choose small or medium")),
    };
    let out = a.get("out").map_or_else(|| Path::new(from).with_extension("kbt"), PathBuf::from);
    if text.trim().len() < 2000 {
        return Err(format!("{from} has {} characters. It needs at least 2,000, and learns better from 50,000 or more", text.trim().chars().count()));
    }

    let mut model = Trainer::new(&spread(&text), size, cfg, 7).ok_or("this text says too little to learn from: it is short, or repeats itself")?;
    println!("{:.2} million weights, {} pieces of words, {} threads", model.model.weights.len() as f32 / 1e6, model.model.cfg.vocab, threads.min(plan.lines));

    let shown = io::stdout().is_terminal();
    let clock = Instant::now();
    let best = team::train(&mut model, &plan, |n| {
        let (i, last) = (n.step, n.step == steps);
        if shown {
            let done = i as f32 / steps as f32;
            let bar = (done * 30.0) as usize;
            let wait = clock.elapsed().as_secs_f32() / done * (1.0 - done);
            print!("\r{}{} {:>3}%  on your text {:.2}  on a part it never saw {:.2}  {wait:>4.0} s left ", "█".repeat(bar), "░".repeat(30 - bar), (done * 100.0) as u32, n.loss, n.held);
            let _ = io::stdout().flush();
        } else if i % 50 == 0 || last {
            println!("step {i} of {steps}: on your text {:.2}, on a part it never saw {:.2}", n.loss, n.held);
        }
    });
    if shown {
        println!();
    }
    if best < steps {
        println!("It did best on the part it never saw after step {best}, and then began to learn by heart. Those weights are kept.\nMore text would help more than more steps.");
    }
    save(&out, &file::pack(&model.model, &model.tokens))?;
    println!("\nIt writes:\n{}\n", String::from_utf8_lossy(&model.write("\n", 70, 0.7, 1)).trim());
    println!("Saved in {} after {:.0} seconds. Next: kabto write {} \"your words\"", out.display(), clock.elapsed().as_secs_f32(), out.display());
    Ok(())
}

fn write(a: Args) -> Res<()> {
    let t = load(a.at(0, "The model")?)?;
    let start = a.at(1, "The beginning, between quotes,")?;
    let heat: f32 = a.number("heat", 0.7f32)?.clamp(0.0, 5.0);
    let said = t.write(start, a.number("count", 80usize)?.min(5000), heat, a.number("seed", 1u64)?);
    println!("{start}{}", String::from_utf8_lossy(&said).trim_end());
    Ok(())
}

fn teach(a: Args) -> Res<()> {
    let path = a.at(0, "The model")?;
    let mut t = load(path)?;
    let (ask, answer) = (a.at(1, "The beginning")?, a.at(2, "What it should say")?);
    if !t.teach(ask.trim_end(), &format!(" {}\n", answer.trim())) {
        return Err("there is nothing to learn in that".into());
    }
    if let Some(from) = a.get("text") {
        t.read(&std::fs::read_to_string(from).map_err(|e| format!("{from}: {e}"))?);
    }
    // Without the text there is nothing to hold the rest in place: small steps.
    let rate = if t.counts().0 > 16 { 1.5e-3 } else { 5e-4 };
    let mut n = 0u32;
    while n < 80 && !t.knows() {
        n += 1;
        t.repeat((n as f32 / 5.0).min(1.0) * rate, u64::from(n));
    }
    save(Path::new(path), &file::pack(&t.model, &t.tokens))?;
    println!("Practiced {n} times. Now it says:\n{ask}{}", String::from_utf8_lossy(&t.write(ask.trim_end(), 24, 0.0, 1)).lines().next().unwrap_or(""));
    if !t.knows() {
        println!("It did not learn it fully. Try a shorter answer.");
    }
    Ok(())
}

fn export(a: Args) -> Res<()> {
    let from = a.at(0, "The model")?;
    let t = load(from)?;
    let out = a.plain.get(1).map_or_else(|| Path::new(from).with_extension("gguf"), PathBuf::from);
    let name = out.file_stem().map_or("Kabto model".into(), |s| s.to_string_lossy().into_owned());
    save(&out, &file::gguf(&t.model, &t.tokens, &name))?;
    println!("{0} is ready.\n\nFor Ollama, put this line in a file named Modelfile beside it:\n  FROM ./{1}\nthen: ollama create {name} -f Modelfile", out.display(), out.file_name().unwrap_or_default().to_string_lossy());
    Ok(())
}

fn info(a: Args) -> Res<()> {
    let path = a.at(0, "The model")?;
    let from = std::fs::File::open(path).map_err(|e| format!("{path}: {e}"))?;
    if let Some(about) = gguf::read(from).map_err(|e| format!("{path}: {e}"))? {
        let g = about.map_err(|e| format!("{path}: {e}"))?;
        // The file comes from anywhere: nothing in it may move the cursor of the terminal.
        let clean = |t: &str| if t.trim().is_empty() { "not said".into() } else { t.chars().filter(|c| !c.is_control()).take(80).collect::<String>() };
        println!("A GGUF file, for Ollama, Jan, LM Studio and llama.cpp\nname          {}\nkind          {}\nlicense       {}\nweights       {:.2} million, about {:.1} bits each\nreads         {} pieces at a time\nmade to chat  {}", clean(&g.name), clean(&g.kind), clean(&g.license), g.weights as f64 / 1e6, g.bits, g.reads, if g.chats { "yes" } else { "it does not say so" });
        return Ok(());
    }
    let t = load(a.at(0, "The model")?)?;
    let c = t.model.cfg;
    println!("{} weights in {} layers\n{} pieces of words\nreads {} pieces at a time", t.model.weights.len(), c.layers, c.vocab, c.ctx);
    Ok(())
}
