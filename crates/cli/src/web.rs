//! `kabto web`: reads a web page for Kabto and gives back its title, its text and its links. A page in a browser may only
//! read sites that allow it; a program on the computer may read them all, and must be careful for the same reason.
//!
//! What it does not do: run scripts, send cookies, sign in, fill in forms, or touch anything that is not on the public internet.
//! A name is looked up here, every address behind it is checked, and curl then has to use exactly the one that was checked
//! (--resolve), so a name cannot point somewhere else a moment later. The same again for each redirect.
//! https comes from the curl of the system, started without a shell and without its settings file.
use crate::json::{quote, Json};
use std::{
    io::Read,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};

const MAX_PAGE: usize = 3_000_000; // bytes that are read of one page
const MAX_HEAD: usize = 128 * 1024;
const MAX_TEXT: usize = 120_000; // bytes of text that are given back
const MAX_LINKS: usize = 150;
const MAX_ADDRESS: usize = 4000;
const MAX_HOPS: usize = 5;
const MAX_TIME: Duration = Duration::from_secs(25); // for a page with all its redirects
const MAX_AT_ONCE: usize = 6;
const KEEP: Duration = Duration::from_secs(300); // a page that was just read is not asked for again

type Res<T> = Result<T, String>;

/* ---------- addresses ---------- */

#[derive(Clone, Debug, PartialEq)]
pub struct Address {
    https: bool,
    host: String,
    port: u16,
    path: String,
}
impl Address {
    pub fn read(text: &str) -> Res<Address> {
        let text = text.trim();
        let bad = || format!("This is not an address of a web page: {}", text.chars().filter(|c| !c.is_control()).take(200).collect::<String>());
        if text.len() > MAX_ADDRESS {
            return Err("This address is too long".into());
        }
        let (scheme, rest) = text.split_once("://").ok_or_else(bad)?;
        let https = match scheme.to_ascii_lowercase().as_str() {
            "https" => true,
            "http" => false,
            _ => return Err("Only addresses that start with https:// or http:// can be read".into()),
        };
        let end = rest.find(['/', '?', '#', '\\']).unwrap_or(rest.len());
        let (place, path) = rest.split_at(end);
        if path.starts_with('\\') || place.contains('@') {
            return Err("An address with a user name in it, or with a backslash, is not read".into());
        }
        let (host, port) = match place.strip_prefix('[') {
            Some(six) => {
                let (ip, port) = six.split_once(']').ok_or_else(bad)?;
                (ip.parse::<Ipv6Addr>().map_err(|_| bad())?.to_string(), port)
            }
            None => {
                let (host, port) = place.find(':').map_or((place, ""), |i| place.split_at(i));
                (host.trim_end_matches('.').to_ascii_lowercase(), port)
            }
        };
        let port = match port {
            "" | ":" => {
                if https {
                    443
                } else {
                    80
                }
            }
            p => p.strip_prefix(':').filter(|p| p.bytes().all(|c| c.is_ascii_digit())).and_then(|p| p.parse::<u16>().ok()).ok_or_else(bad)?,
        };
        if port != 80 && port != 443 && port < 1024 {
            return Err(format!("Port {port} is not for web pages"));
        }
        if !place.starts_with('[') {
            // A last part that is a number means an address in numbers. There are many ways to write one, such as 127.1,
            // 0x7f000001 or 2130706433: only the plain way is read, so nobody has to guess what a program makes of it.
            let last = host.rsplit('.').next().unwrap_or("");
            let number = last.bytes().next().is_some_and(|c| c.is_ascii_digit()) && (last.bytes().all(|c| c.is_ascii_digit()) || last.starts_with("0x"));
            if number && host.parse::<Ipv4Addr>().is_err() {
                return Err("An address in numbers is only read when it is written like 93.184.215.14".into());
            }
            if !host.is_ascii() {
                return Err("Write the name of the site in its xn-- form".into());
            }
            let plain = host.split('.').all(|l| !l.is_empty() && l.len() < 64) && host.len() < 254 && host.bytes().all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c));
            if !plain {
                return Err(bad());
            }
        }
        let path = path.split('#').next().unwrap_or("");
        let path = if path.starts_with('/') { path.to_string() } else { format!("/{path}") };
        Ok(Address { https, host, port, path: tidy(&path) })
    }
    /// An address as it stands in a page or in a redirect, seen from here.
    fn join(&self, to: &str) -> Res<Address> {
        let to: String = to.trim().chars().filter(|c| !matches!(c, '\n' | '\r' | '\t')).collect();
        let scheme = to.split(['/', '?', '#']).next().unwrap_or("").contains(':');
        if scheme {
            return Address::read(&to);
        }
        let place = format!("{}://{}", if self.https { "https" } else { "http" }, self.place());
        if to.starts_with("//") {
            return Address::read(&format!("{}:{to}", if self.https { "https" } else { "http" }));
        }
        let own = self.path.split('?').next().unwrap_or("/");
        let path = match to.chars().next() {
            None | Some('#') => self.path.clone(),
            Some('/') => to,
            Some('?') => format!("{own}{to}"),
            _ => format!("{}{to}", &own[..own.rfind('/').map_or(0, |i| i + 1)]),
        };
        Address::read(&format!("{place}{path}"))
    }
    fn named(&self) -> String {
        if self.host.contains(':') { format!("[{}]", self.host) } else { self.host.clone() }
    }
    fn place(&self) -> String {
        if self.port == if self.https { 443 } else { 80 } { self.named() } else { format!("{}:{}", self.named(), self.port) }
    }
    pub fn text(&self) -> String {
        format!("{}://{}{}", if self.https { "https" } else { "http" }, self.place(), self.path)
    }
    /// www.example.com and example.com are one site, everything else is another one.
    fn site(&self) -> &str {
        self.host.strip_prefix("www.").unwrap_or(&self.host)
    }
}

/// Without "." and "..", and with the signs that do not belong in an address written as codes.
fn tidy(path: &str) -> String {
    let (path, query) = path.find('?').map_or((path, ""), |i| path.split_at(i));
    let mut parts: Vec<&str> = Vec::new();
    let last = path.rsplit('/').next().unwrap_or("");
    for p in path.split('/').skip(1) {
        match p {
            "." => {}
            ".." => {
                parts.pop();
            }
            p => parts.push(p),
        }
    }
    let mut out = format!("/{}", parts.join("/"));
    if (last == "." || last == "..") && !out.ends_with('/') {
        out.push('/');
    }
    out.push_str(query);
    out.bytes().fold(String::new(), |mut s, b| {
        if b > 0x20 && b < 0x7f && !b"\"<>`{}|\\^".contains(&b) { s.push(b as char) } else { s.push_str(&format!("%{b:02X}")) }
        s
    })
}

/// Is this a machine on the public internet? Everything that is not surely one is refused: this computer, the network at
/// home or at work, the address with the secrets of a cloud machine (169.254.169.254), and forms of IPv6 that hide an IPv4 address.
fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, c, _] = v.octets();
            !(a == 0
                || a == 10
                || a == 127
                || a >= 224
                || (a == 100 && (64..128).contains(&b))
                || (a == 169 && b == 254)
                || (a == 172 && (16..32).contains(&b))
                || (a == 192 && (b == 168 || (b == 0 && (c == 0 || c == 2)) || (b == 88 && c == 99)))
                || (a == 198 && ((18..20).contains(&b) || (b == 51 && c == 100)))
                || (a == 203 && b == 0 && c == 113))
        }
        IpAddr::V6(v) => {
            let s = v.segments();
            let inside = |hi: u16, lo: u16| public(IpAddr::V4(Ipv4Addr::new((hi >> 8) as u8, hi as u8, (lo >> 8) as u8, lo as u8)));
            if s[..5] == [0; 5] && s[5] == 0xffff {
                return inside(s[6], s[7]);
            }
            if s[..6] == [0x64, 0xff9b, 0, 0, 0, 0] {
                return inside(s[6], s[7]); // how a network without IPv4 reaches one
            }
            (0x2000..0x4000).contains(&s[0]) && !(s[0] == 0x2001 && (s[1] < 0x200 || s[1] == 0xdb8)) && s[0] != 0x2002 && !(s[0] == 0x3fff && s[1] < 0x1000)
        }
    }
}

/// Lets the tests read from a server on this computer. In the program that people get it is always false.
#[derive(Clone, Copy, Default)]
pub struct Rules {
    local: bool,
}
impl Rules {
    pub fn of_this_build() -> Rules {
        Rules { local: cfg!(debug_assertions) && std::env::var_os("KABTO_TEST_LOCAL").is_some() }
    }
}

/// The one address that curl has to use. Refuses the name when only one of the addresses behind it is not public.
fn look_up(a: &Address, rules: Rules) -> Res<IpAddr> {
    let all: Vec<IpAddr> = match a.host.parse::<IpAddr>() {
        Ok(ip) => vec![ip],
        Err(_) => (a.host.as_str(), a.port).to_socket_addrs().map_err(|_| format!("There is no site with the name {}, or this computer is not connected", a.host))?.map(|s| s.ip()).collect(),
    };
    if !rules.local && !all.iter().all(|ip| public(*ip)) {
        return Err(format!("{} is on this computer or in a private network. Kabto reads public pages only", a.host));
    }
    all.iter().find(|ip| ip.is_ipv4()).or(all.first()).copied().ok_or(format!("There is no site with the name {}", a.host))
}

/* ---------- fetching ---------- */

struct Answer {
    code: u16,
    heads: Vec<(String, String)>,
    body: Vec<u8>,
    cut: bool,
}
impl Answer {
    fn head(&self, name: &str) -> &str {
        self.heads.iter().find(|h| h.0 == name).map_or("", |h| h.1.as_str())
    }
}

fn ask(a: &Address, ip: IpAddr, left: Duration) -> Res<Answer> {
    let host = a.named();
    let at = if ip.is_ipv6() { format!("[{ip}]") } else { ip.to_string() };
    let mut child = Command::new("curl")
        .arg("-q") // first, or the settings file of the person is read
        .args(["--silent", "--show-error", "--globoff", "--include", "--max-redirs", "0", "--proto", "=http,https", "--connect-timeout", "10"])
        .args(["--max-time", &left.as_secs().max(1).to_string()])
        .args(["--resolve", &format!("{host}:{}:{at}", a.port)])
        .args(["--noproxy", &a.host]) // a proxy would look the name up again
        .args(["--user-agent", concat!("Kabto/", env!("CARGO_PKG_VERSION"), " (+https://www.kabto.cloud)")])
        .args(["--header", "Accept: text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5", "--header", "Accept-Encoding: identity"])
        .args(["--url", &a.text()])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| if e.kind() == std::io::ErrorKind::NotFound { "The program curl is missing on this computer. Install it, then try again".to_string() } else { format!("curl did not start: {e}") })?;
    let mut raw = Vec::new();
    if let Some(out) = child.stdout.take() {
        let _ = out.take((MAX_PAGE + MAX_HEAD) as u64).read_to_end(&mut raw);
    }
    // A page without an end is stopped here. What came is still worth reading.
    let full = raw.len() >= MAX_PAGE + MAX_HEAD;
    if full {
        let _ = child.kill();
    }
    let end = child.wait().map_err(|e| e.to_string())?.code().unwrap_or(-1);
    let mut from = 0;
    let (code, heads) = loop {
        let Some((to, next)) = end_of_head(&raw[from..]) else { return Err(why(end, &a.host)) };
        let head = String::from_utf8_lossy(&raw[from..from + to]).into_owned();
        from += next;
        let mut lines = head.lines();
        let code: u16 = lines.next().and_then(|l| l.split(' ').nth(1)).and_then(|c| c.parse().ok()).ok_or(format!("{} did not answer like a web site", a.host))?;
        if (100..200).contains(&code) {
            continue; // news before the answer
        }
        break (code, lines.filter_map(|l| l.split_once(':')).map(|(n, v)| (n.trim().to_ascii_lowercase(), v.trim().to_string())).collect());
    };
    let body = raw.split_off(from);
    if end != 0 && !full && body.is_empty() && !(300..400).contains(&code) {
        return Err(why(end, &a.host));
    }
    Ok(Answer { code, heads, cut: full || end != 0, body })
}
/// Where the lines above the page end, and where the page begins.
fn end_of_head(raw: &[u8]) -> Option<(usize, usize)> {
    let raw = &raw[..raw.len().min(MAX_HEAD)];
    (0..raw.len()).find_map(|i| if raw[i..].starts_with(b"\r\n\r\n") { Some((i, i + 4)) } else if raw[i..].starts_with(b"\n\n") { Some((i, i + 2)) } else { None })
}
fn why(code: i32, host: &str) -> String {
    match code {
        6 => format!("There is no site with the name {host}"),
        7 => format!("{host} does not answer"),
        28 => format!("{host} took too long"),
        35 | 51 | 53 | 54 | 58 | 59 | 60 | 66 | 77 | 80 | 82 | 83 | 90 | 91 => format!("The secure connection to {host} did not work, so nothing was read"),
        _ => format!("{host} could not be read (curl {code})"),
    }
}

/* ---------- letters ---------- */

const HIGH_1252: [char; 32] = ['€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8d}', 'Ž', '\u{8f}', '\u{90}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9d}', 'ž', 'Ÿ'];
const HIGH_1251: &str = "ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u{98}™љ›њќћџ\u{a0}ЎўЈ¤Ґ¦§Ё©Є«¬\u{ad}®Ї°±Ііґµ¶·ё№є»јЅѕї";

/// The upper half of other alphabets that keep a letter in one byte: central Europe, Greek, Turkish, Hebrew, Arabic, the
/// Baltic, Cyrillic, Thai. Before utf-8 every country had its own, and old pages still do.
const OTHERS: [(&str, &str); 12] = [
    ("windows-1250 cp1250", "€\u{fffd}‚\u{fffd}„…†‡\u{fffd}‰Š‹ŚŤŽŹ\u{fffd}‘’“”•–—\u{fffd}™š›śťžź\u{a0}ˇ˘Ł¤Ą¦§¨©Ş«¬\u{ad}®Ż°±˛ł´µ¶·¸ąş»Ľ˝ľżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙"),
    ("iso-8859-2 iso8859-2 latin2", "\u{80}\u{81}\u{82}\u{83}\u{84}\u{85}\u{86}\u{87}\u{88}\u{89}\u{8a}\u{8b}\u{8c}\u{8d}\u{8e}\u{8f}\u{90}\u{91}\u{92}\u{93}\u{94}\u{95}\u{96}\u{97}\u{98}\u{99}\u{9a}\u{9b}\u{9c}\u{9d}\u{9e}\u{9f}\u{a0}Ą˘Ł¤ĽŚ§¨ŠŞŤŹ\u{ad}ŽŻ°ą˛ł´ľśˇ¸šşťź˝žżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙"),
    ("windows-1253 cp1253", "€\u{fffd}‚ƒ„…†‡\u{fffd}‰\u{fffd}‹\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}‘’“”•–—\u{fffd}™\u{fffd}›\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{a0}΅Ά£¤¥¦§¨©\u{fffd}«¬\u{ad}®―°±²³΄µ¶·ΈΉΊ»Ό½ΎΏΐΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡ\u{fffd}ΣΤΥΦΧΨΩΪΫάέήίΰαβγδεζηθικλμνξοπρςστυφχψωϊϋόύώ\u{fffd}"),
    ("iso-8859-7 iso8859-7", "\u{80}\u{81}\u{82}\u{83}\u{84}\u{85}\u{86}\u{87}\u{88}\u{89}\u{8a}\u{8b}\u{8c}\u{8d}\u{8e}\u{8f}\u{90}\u{91}\u{92}\u{93}\u{94}\u{95}\u{96}\u{97}\u{98}\u{99}\u{9a}\u{9b}\u{9c}\u{9d}\u{9e}\u{9f}\u{a0}‘’£€₯¦§¨©ͺ«¬\u{ad}\u{fffd}―°±²³΄΅Ά·ΈΉΊ»Ό½ΎΏΐΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡ\u{fffd}ΣΤΥΦΧΨΩΪΫάέήίΰαβγδεζηθικλμνξοπρςστυφχψωϊϋόύώ\u{fffd}"),
    ("windows-1254 cp1254 iso-8859-9 iso8859-9 latin5", "€\u{fffd}‚ƒ„…†‡ˆ‰Š‹Œ\u{fffd}\u{fffd}\u{fffd}\u{fffd}‘’“”•–—˜™š›œ\u{fffd}\u{fffd}Ÿ\u{a0}¡¢£¤¥¦§¨©ª«¬\u{ad}®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏĞÑÒÓÔÕÖ×ØÙÚÛÜİŞßàáâãäåæçèéêëìíîïğñòóôõö÷øùúûüışÿ"),
    ("windows-1255 cp1255 iso-8859-8 iso-8859-8-i", "€\u{fffd}‚ƒ„…†‡ˆ‰\u{fffd}‹\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}‘’“”•–—˜™\u{fffd}›\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{a0}¡¢£₪¥¦§¨©×«¬\u{ad}®¯°±²³´µ¶·¸¹÷»¼½¾¿\u{5b0}\u{5b1}\u{5b2}\u{5b3}\u{5b4}\u{5b5}\u{5b6}\u{5b7}\u{5b8}\u{5b9}\u{fffd}\u{5bb}\u{5bc}\u{5bd}\u{5be}\u{5bf}\u{5c0}\u{5c1}\u{5c2}\u{5c3}װױײ׳״\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}אבגדהוזחטיךכלםמןנסעףפץצקרשת\u{fffd}\u{fffd}\u{200e}\u{200f}\u{fffd}"),
    ("windows-1256 cp1256", "€پ‚ƒ„…†‡ˆ‰ٹ‹Œچژڈگ‘’“”•–—ک™ڑ›œ\u{200c}\u{200d}ں\u{a0}،¢£¤¥¦§¨©ھ«¬\u{ad}®¯°±²³´µ¶·¸¹؛»¼½¾؟ہءآأؤإئابةتثجحخدذرزسشصض×طظعغـفقكàلâمنهوçèéêëىيîï\u{64b}\u{64c}\u{64d}\u{64e}ô\u{64f}\u{650}÷\u{651}ù\u{652}ûü\u{200e}\u{200f}ے"),
    ("windows-1257 cp1257", "€\u{fffd}‚\u{fffd}„…†‡\u{fffd}‰\u{fffd}‹\u{fffd}¨ˇ¸\u{fffd}‘’“”•–—\u{fffd}™\u{fffd}›\u{fffd}¯˛\u{fffd}\u{a0}\u{fffd}¢£¤\u{fffd}¦§Ø©Ŗ«¬\u{ad}®Æ°±²³´µ¶·ø¹ŗ»¼½¾æĄĮĀĆÄÅĘĒČÉŹĖĢĶĪĻŠŃŅÓŌÕÖ×ŲŁŚŪÜŻŽßąįāćäåęēčéźėģķīļšńņóōõö÷ųłśūüżž˙"),
    ("iso-8859-5 iso8859-5", "\u{80}\u{81}\u{82}\u{83}\u{84}\u{85}\u{86}\u{87}\u{88}\u{89}\u{8a}\u{8b}\u{8c}\u{8d}\u{8e}\u{8f}\u{90}\u{91}\u{92}\u{93}\u{94}\u{95}\u{96}\u{97}\u{98}\u{99}\u{9a}\u{9b}\u{9c}\u{9d}\u{9e}\u{9f}\u{a0}ЁЂЃЄЅІЇЈЉЊЋЌ\u{ad}ЎЏАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя№ёђѓєѕіїјљњћќ§ўџ"),
    ("koi8-r", "─│┌┐└┘├┤┬┴┼▀▄█▌▐░▒▓⌠■∙√≈≤≥\u{a0}⌡°²·÷═║╒ё╓╔╕╖╗╘╙╚╛╜╝╞╟╠╡Ё╢╣╤╥╦╧╨╩╪╫╬©юабцдефгхийклмнопярстужвьызшэщчъЮАБЦДЕФГХИЙКЛМНОПЯРСТУЖВЬЫЗШЭЩЧЪ"),
    ("koi8-u", "─│┌┐└┘├┤┬┴┼▀▄█▌▐░▒▓⌠■∙√≈≤≥\u{a0}⌡°²·÷═║╒ёє╔ії╗╘╙╚╛ґ╝╞╟╠╡ЁЄ╣ІЇ╦╧╨╩╪Ґ╬©юабцдефгхийклмнопярстужвьызшэщчъЮАБЦДЕФГХИЙКЛМНОПЯРСТУЖВЬЫЗШЭЩЧЪ"),
    ("windows-874 tis-620 iso-8859-11", "€\u{fffd}\u{fffd}\u{fffd}\u{fffd}…\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}‘’“”•–—\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{a0}กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรฤลฦวศษสหฬอฮฯะ\u{e31}\u{e32}\u{e33}\u{e34}\u{e35}\u{e36}\u{e37}\u{e38}\u{e39}\u{e3a}\u{fffd}\u{fffd}\u{fffd}\u{fffd}\u{e3f}เแโใไๅๆ\u{e47}\u{e48}\u{e49}\u{e4a}\u{e4b}\u{e4c}\u{e4d}\u{e4e}๏๐๑๒๓๔๕๖๗๘๙๚๛\u{fffd}\u{fffd}\u{fffd}\u{fffd}"),
];

/// Bytes to text. What the page says about its letters is only a hint: many say utf-8 and are not, and the other way round.
fn letters(body: &[u8], kind: &str) -> Res<String> {
    let start = String::from_utf8_lossy(&body[..body.len().min(2048)]).to_ascii_lowercase();
    let said = |t: &str| t.split_once("charset=").map(|(_, r)| r.trim_start_matches(['"', '\'', ' ']).chars().take_while(|c| c.is_ascii_alphanumeric() || "-_:".contains(*c)).collect::<String>()).filter(|c| !c.is_empty());
    let name = said(&kind.to_ascii_lowercase()).or_else(|| said(&start)).unwrap_or_default();
    let sixteen = |b: &[u8], big: bool| String::from_utf16_lossy(&b.chunks_exact(2).map(|c| if big { u16::from_be_bytes([c[0], c[1]]) } else { u16::from_le_bytes([c[0], c[1]]) }).collect::<Vec<_>>());
    if let Some(b) = body.strip_prefix(&[0xef, 0xbb, 0xbf]) {
        return Ok(String::from_utf8_lossy(b).into_owned());
    }
    if let Some(b) = body.strip_prefix(&[0xff, 0xfe]) {
        return Ok(sixteen(b, false));
    }
    if let Some(b) = body.strip_prefix(&[0xfe, 0xff]) {
        return Ok(sixteen(b, true));
    }
    if name.starts_with("utf-16") && body.iter().take(400).filter(|b| **b == 0).count() > 40 {
        return Ok(sixteen(body, name.ends_with("be")));
    }
    // One sign may be cut in two at the end of what was read.
    match std::str::from_utf8(body) {
        Ok(t) => return Ok(t.to_string()),
        Err(e) if e.error_len().is_none() => return Ok(String::from_utf8_lossy(&body[..e.valid_up_to()]).into_owned()),
        Err(_) => {}
    }
    match name.as_str() {
        "windows-1251" | "cp1251" => {
            let high: Vec<char> = HIGH_1251.chars().collect();
            Ok(body.iter().map(|&b| match b {
                0..=0x7f => b as char,
                0xc0..=0xff => char::from_u32(0x410 + u32::from(b) - 0xc0).unwrap_or('\u{fffd}'),
                _ => high.get(b as usize - 0x80).copied().unwrap_or('\u{fffd}'),
            }).collect())
        }
        "" | "iso-8859-1" | "iso8859-1" | "latin1" | "iso-8859-15" | "windows-1252" | "cp1252" | "us-ascii" | "ascii" => Ok(west(body)),
        "utf-8" | "utf8" => {
            // A few broken signs in a page in utf-8, or a page that is not in utf-8 at all?
            let t = String::from_utf8_lossy(body);
            let broken = t.chars().filter(|c| *c == '\u{fffd}').count();
            let good = t.chars().filter(|c| !c.is_ascii() && *c != '\u{fffd}').count();
            Ok(if broken > good { west(body) } else { t.into_owned() })
        }
        name if OTHERS.iter().any(|o| o.0.split(' ').any(|n| n == name)) => {
            let high: Vec<char> = OTHERS.iter().find(|o| o.0.split(' ').any(|n| n == name)).map_or(Vec::new(), |o| o.1.chars().collect());
            Ok(body.iter().map(|&b| if b < 0x80 { b as char } else { high.get(b as usize - 0x80).copied().unwrap_or('\u{fffd}') }).collect())
        }
        other => Err(format!("This page is written in {other}, which kabto cannot read yet")),
    }
}
fn west(body: &[u8]) -> String {
    body.iter().map(|&b| if (0x80..0xa0).contains(&b) { HIGH_1252[b as usize - 0x80] } else { b as char }).collect()
}

/* ---------- HTML to text ---------- */

/// &amp; and its family. What is not known stays as it is written.
fn decode(text: &str) -> String {
    if !text.contains('&') {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let end = rest.bytes().take(12).skip(1).position(|c| !c.is_ascii_alphanumeric() && c != b'#').map_or(rest.len().min(12), |n| n + 1);
        let name = rest.get(1..end).unwrap_or("");
        match entity(name) {
            Some(c) => {
                out.push_str(&c);
                rest = &rest[end..];
                rest = rest.strip_prefix(';').unwrap_or(rest);
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}
fn entity(name: &str) -> Option<String> {
    if name.is_empty() {
        return None;
    }
    if let Some(n) = name.strip_prefix('#') {
        let n = match n.strip_prefix(['x', 'X']) {
            Some(h) => u32::from_str_radix(h, 16).ok()?,
            None => n.parse().ok()?,
        };
        return Some(match n {
            0x80..=0x9f => HIGH_1252[n as usize - 0x80],
            n => char::from_u32(n).filter(|c| *c != '\0').unwrap_or('\u{fffd}'),
        }.to_string());
    }
    const NAMES: &str = "amp & lt < gt > quot \" apos ' nbsp \u{a0} copy © reg ® trade ™ hellip … mdash — ndash – lsquo ‘ rsquo ’ sbquo ‚ ldquo “ rdquo ” bdquo „ laquo « raquo » lsaquo ‹ rsaquo › bull • middot · deg ° plusmn ± times × divide ÷ minus − frac12 ½ frac14 ¼ frac34 ¾ sup2 ² sup3 ³ sup1 ¹ micro µ para ¶ sect § euro € pound £ yen ¥ cent ¢ curren ¤ iexcl ¡ iquest ¿ ordf ª ordm º larr ← rarr → uarr ↑ darr ↓ harr ↔ infin ∞ ne ≠ le ≤ ge ≥ asymp ≈ sum ∑ prod ∏ radic √ int ∫ part ∂ permil ‰ prime ′ Prime ″ dagger † Dagger ‡ \
agrave à aacute á acirc â atilde ã auml ä aring å aelig æ ccedil ç egrave è eacute é ecirc ê euml ë igrave ì iacute í icirc î iuml ï eth ð ntilde ñ ograve ò oacute ó ocirc ô otilde õ ouml ö oslash ø ugrave ù uacute ú ucirc û uuml ü yacute ý thorn þ yuml ÿ szlig ß oelig œ scaron š \
Agrave À Aacute Á Acirc Â Atilde Ã Auml Ä Aring Å AElig Æ Ccedil Ç Egrave È Eacute É Ecirc Ê Euml Ë Igrave Ì Iacute Í Icirc Î Iuml Ï Ntilde Ñ Ograve Ò Oacute Ó Ocirc Ô Otilde Õ Ouml Ö Oslash Ø Ugrave Ù Uacute Ú Ucirc Û Uuml Ü OElig Œ Scaron Š \
alpha α beta β gamma γ delta δ epsilon ε theta θ lambda λ mu μ pi π rho ρ sigma σ tau τ phi φ omega ω Delta Δ Omega Ω Sigma Σ";
    let mut it = NAMES.split(' ');
    while let (Some(n), Some(v)) = (it.next(), it.next()) {
        if n == name {
            return Some(v.to_string());
        }
    }
    match name {
        "shy" | "lrm" | "rlm" => Some(String::new()),
        "zwnj" => Some("\u{200c}".into()), // Persian and Hindi words are written with them
        "zwj" => Some("\u{200d}".into()),
        "ensp" | "emsp" | "thinsp" => Some(" ".into()),
        _ => None,
    }
}

struct Tag<'a> {
    name: String,
    close: bool,
    attributes: Vec<(&'a str, &'a str)>,
}
impl Tag<'_> {
    fn get(&self, name: &str) -> Option<&str> {
        self.attributes.iter().find(|a| a.0.eq_ignore_ascii_case(name)).map(|a| a.1)
    }
}
/// Reads the tag at `i`, which is a '<'. Gives it and the place behind it. None: this '<' is only a sign.
fn tag(html: &str, i: usize) -> Option<(Tag<'_>, usize)> {
    let b = html.as_bytes();
    let close = b.get(i + 1) == Some(&b'/');
    let from = i + 1 + usize::from(close);
    if !b.get(from)?.is_ascii_alphabetic() {
        return None;
    }
    let ends = |c: u8| c.is_ascii_whitespace() || c == b'/' || c == b'>';
    let mut j = from;
    while j < b.len() && !ends(b[j]) {
        j += 1;
    }
    let name: String = html.get(from..j)?.chars().take(40).collect::<String>().to_ascii_lowercase();
    let mut attributes = Vec::new();
    loop {
        while j < b.len() && (b[j].is_ascii_whitespace() || b[j] == b'/') {
            j += 1;
        }
        if j >= b.len() || b[j] == b'>' {
            break;
        }
        let at = j;
        j += 1;
        while j < b.len() && !ends(b[j]) && b[j] != b'=' {
            j += 1;
        }
        let key = html.get(at..j).unwrap_or("");
        while j < b.len() && b[j].is_ascii_whitespace() {
            j += 1;
        }
        let mut value = "";
        if b.get(j) == Some(&b'=') {
            j += 1;
            while j < b.len() && b[j].is_ascii_whitespace() {
                j += 1;
            }
            if let Some(q) = b.get(j).copied().filter(|q| *q == b'"' || *q == b'\'') {
                let start = j + 1;
                j = start;
                while j < b.len() && b[j] != q {
                    j += 1;
                }
                value = html.get(start..j).unwrap_or("");
                j = (j + 1).min(b.len());
            } else {
                let start = j;
                while j < b.len() && !b[j].is_ascii_whitespace() && b[j] != b'>' {
                    j += 1;
                }
                value = html.get(start..j).unwrap_or("");
            }
        }
        if attributes.len() < 60 {
            attributes.push((key, value));
        }
    }
    Some((Tag { name, close, attributes }, (j + 1).min(b.len())))
}
/// Where `</name` begins from `i` on, or the end of the page.
fn end_of(html: &str, mut i: usize, name: &str) -> usize {
    let b = html.as_bytes();
    while i < b.len() {
        if b[i] == b'<' && b.get(i + 1) == Some(&b'/') && b.get(i + 2..i + 2 + name.len()).is_some_and(|n| n.eq_ignore_ascii_case(name.as_bytes())) {
            return i;
        }
        i += 1;
    }
    b.len()
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Text,
    Item,
    Row,
    Code,
}
struct Block {
    kind: Kind,
    text: String,
    main: bool,
    side: bool,
}
struct Open {
    name: String,
    hide: bool,
    main: bool,
    side: bool,
}
#[derive(Clone, Default)]
struct Cell {
    text: String,
    across: usize,
    down: usize,
}
/// How many columns of a table are kept.
const WIDEST: usize = 60;
#[derive(Default)]
struct Reader {
    open: Vec<Open>,
    hide: usize,
    main: usize,
    side: usize,
    pre: usize,
    line: String,
    before: &'static str,
    item: bool,
    row: Option<Vec<Cell>>,
    /// Cells of the rows above that reach into the next row, by their column.
    above: Vec<Cell>,
    /// The row before in this table was one with columns.
    rows: bool,
    /// How many bytes were written more than once for such cells.
    twice: usize,
    /// Where a raised text such as the 6 in 10<sup>6</sup> begins in the line.
    raised: Option<usize>,
    blocks: Vec<Block>,
    link: Option<(String, String)>,
    links: Vec<(String, String, bool)>,
}
impl Reader {
    fn block(&mut self, kind: Kind, text: String) {
        self.blocks.push(Block { kind, text, main: self.main > 0, side: self.side > 0 });
    }
    /// The words so far become a paragraph, or a part of the cell they stand in.
    fn flush(&mut self) {
        self.raised = None;
        let text = self.line.trim().to_string();
        self.line.clear();
        if text.is_empty() {
            return; // the "- " of an item waits for its first words
        }
        if let Some(cell) = self.row.as_mut().and_then(|r| r.last_mut()) {
            if !cell.text.is_empty() {
                cell.text.push('\n');
            }
            cell.text.push_str(&text);
            return;
        }
        let before = std::mem::take(&mut self.before);
        let kind = if std::mem::take(&mut self.item) { Kind::Item } else { Kind::Text };
        self.block(kind, format!("{before}{text}"));
    }
    fn end_row(&mut self) {
        self.flush();
        let Some(row) = self.row.take() else { return };
        let full = row.iter().filter(|c| !c.text.is_empty()).count();
        if full == 0 {
            self.above.iter_mut().for_each(|c| c.down = c.down.saturating_sub(1));
            return;
        }
        let columns = full >= 2 || (full == 1 && (self.above.iter().any(|c| c.down > 0) || (self.rows && row.len() >= 2)));
        // A table that only puts a page in place has whole pages in its cells.
        if !columns || row.iter().any(|c| c.text.len() > 400) {
            for c in row.iter().filter(|c| !c.text.is_empty()) {
                for l in c.text.split('\n') {
                    self.block(Kind::Text, l.to_string());
                }
            }
            self.above.clear();
            self.rows = false;
            return;
        }
        // Every word stays in its column: an empty cell stays empty, a cell over two rows stands in both.
        let mut out: Vec<String> = Vec::new();
        let mut above = std::mem::take(&mut self.above);
        let mut own = row.into_iter();
        loop {
            let at = out.len();
            if let Some(c) = above.get_mut(at).filter(|c| c.down > 0) {
                c.down -= 1;
                self.twice += c.text.len();
                out.push(if self.twice < MAX_TEXT { c.text.clone() } else { String::new() });
                continue;
            }
            let Some(c) = own.next().filter(|_| at < WIDEST) else {
                // Behind the last cell there may still be some from above.
                if above.iter().skip(at).any(|c| c.down > 0) {
                    out.push(String::new());
                    continue;
                }
                break;
            };
            let text = c.text.replace('\n', " ").replace('|', "/");
            for i in 0..c.across.clamp(1, WIDEST - at) {
                let text = if i == 0 { text.clone() } else { String::new() };
                if c.down > 1 {
                    above.resize(above.len().max(at + i + 1), Cell::default());
                    above[at + i] = Cell { text: text.clone(), across: 1, down: c.down - 1 };
                }
                out.push(text);
            }
        }
        self.above = above;
        self.rows = true;
        self.block(Kind::Row, format!("| {} |", out.join(" | ")));
    }
    fn end_table(&mut self) {
        self.end_row();
        self.above.clear();
        self.rows = false;
    }
    /// 10<sup>6</sup> is not 106: a raised number is written with raised digits.
    fn lower(&mut self) {
        let Some(from) = self.raised.take() else { return };
        let Some(text) = self.line.get(from..).map(str::trim).filter(|t| !t.is_empty()) else { return };
        let high: Option<String> = text.chars().map(|c| match c {
            '0'..='9' => "⁰¹²³⁴⁵⁶⁷⁸⁹".chars().nth(c as usize - '0' as usize),
            '+' => Some('⁺'),
            '-' | '−' | '–' => Some('⁻'),
            _ => None,
        }).collect();
        if let Some(high) = high {
            self.line.truncate(from);
            self.line.push_str(&high);
        }
    }
    fn words(&mut self, text: &str) {
        if self.hide > 0 {
            return;
        }
        let text = decode(text);
        if let Some((_, said)) = &mut self.link {
            if said.len() < 300 {
                said.extend(text.chars().take(200));
            }
        }
        if self.pre > 0 && self.row.is_none() {
            for (i, l) in text.split('\n').enumerate() {
                if i > 0 {
                    let line = std::mem::take(&mut self.line);
                    self.block(Kind::Code, line.trim_end().to_string());
                }
                self.line.push_str(l);
            }
            return;
        }
        for c in text.chars() {
            if matches!(c, '\u{ad}' | '\u{200b}' | '\u{2060}' | '\u{feff}') {
                continue; // places where a word may be cut: nobody sees them, and a search would not find the word
            }
            if !c.is_whitespace() {
                self.line.push(c);
            } else if !self.line.is_empty() && !self.line.ends_with([' ', '\n']) {
                self.line.push(' ');
            }
        }
    }
    fn close(&mut self, at: usize) {
        for o in self.open.drain(at..) {
            self.hide -= usize::from(o.hide);
            self.main -= usize::from(o.main);
            self.side -= usize::from(o.side);
        }
    }
}

const EMPTY: &str = " area base br col embed hr img input link meta source track wbr param ";
const RAW: &str = " script style noscript iframe noembed noframes xmp textarea title ";
const NEVER: &str = " template svg math object canvas select datalist audio video dialog button map ";
const INLINE: &str = " a abbr b bdi bdo cite code data dfn em font i ins del kbd label mark q s samp small span strong sub sup time tt u var big ";
const HEADS: [&str; 6] = ["# ", "## ", "### ", "#### ", "##### ", "###### "];
fn is_in(list: &str, name: &str) -> bool {
    !name.contains(' ') && list.contains(&format!(" {name} "))
}

/// A formula as it was typed, in LaTeX, when the page has that too: many programs that draw formulas leave it there.
fn formula(math: &Tag, inside: &str) -> String {
    let typed = match math.get("alttext") {
        Some(t) => t,
        None => {
            let Some(at) = inside.find("application/x-tex") else { return String::new() };
            let Some(from) = inside[at..].find('>').map(|n| at + n + 1) else { return String::new() };
            &inside[from..inside[from..].find('<').map_or(inside.len(), |n| from + n)]
        }
    };
    let typed = typed.trim();
    let bare = typed.strip_prefix("{\\displaystyle").and_then(|t| t.strip_suffix('}')).unwrap_or(typed);
    bare.trim().to_string()
}

/// Title, text and links of a page. No script runs, nothing is loaded. What a person would not see is left out, and the menus
/// around a text too when there is a text. Every byte is looked at a fixed number of times, whatever the page does.
fn from_html(html: &str, base: &Address) -> (String, String, Vec<(String, String)>) {
    let b = html.as_bytes();
    let mut r = Reader::default();
    let mut title = String::new();
    let mut base = base.clone();
    let mut i = 0;
    let mut formulas = true; // false: there is no </math> any more
    while i < b.len() {
        if b[i] != b'<' {
            let end = html[i..].find('<').map_or(b.len(), |n| i + n);
            r.words(&html[i..end]);
            i = end;
            continue;
        }
        if html[i..].starts_with("<!--") {
            i = html[i + 2..].find("-->").map_or(b.len(), |n| i + n + 5); // <!--> is a whole one
            continue;
        }
        if matches!(b.get(i + 1), Some(b'!' | b'?')) {
            i = html[i..].find('>').map_or(b.len(), |n| i + n + 1);
            continue;
        }
        let Some((t, next)) = tag(html, i) else {
            r.words("<");
            i += 1;
            continue;
        };
        i = next;
        let name = t.name.as_str();
        if !t.close && is_in(RAW, name) {
            let end = end_of(html, i, name);
            if name == "title" && title.is_empty() {
                title = decode(&html[i..end]).split_whitespace().collect::<Vec<_>>().join(" ");
            }
            i = end;
            continue;
        }
        if !t.close && name == "math" && r.hide == 0 && formulas {
            let end = end_of(html, i, name);
            formulas = end < b.len();
            if formulas {
                r.words(&formula(&t, &html[i..end]));
                i = html[end..].find('>').map_or(b.len(), |n| end + n + 1);
                continue;
            }
        }
        let head = name.strip_prefix('h').and_then(|n| n.parse::<usize>().ok()).filter(|n| (1..=6).contains(n));
        if t.close {
            if name == "a" {
                if let Some((to, said)) = r.link.take() {
                    let said = said.split_whitespace().collect::<Vec<_>>().join(" ");
                    let to = base.join(&decode(&to)).map(|a| a.text());
                    if let Ok(to) = to {
                        if !said.is_empty() && r.links.len() < 2000 {
                            r.links.push((said.chars().take(120).collect(), to, r.main > 0 && r.side == 0));
                        }
                    }
                }
            }
            match name {
                "tr" => r.end_row(),
                "table" => r.end_table(),
                "sup" => r.lower(),
                "pre" => {
                    let line = std::mem::take(&mut r.line);
                    if !line.trim().is_empty() {
                        r.block(Kind::Code, line.trim_end().to_string());
                    }
                    r.pre = r.pre.saturating_sub(1);
                }
                _ if !is_in(INLINE, name) => {
                    r.flush();
                    if head.is_some() {
                        r.before = "";
                    }
                }
                _ => {}
            }
            // Only the near ones: a page with a million open tags must not make each end tag look through all of them.
            let near = r.open.len().saturating_sub(200);
            if let Some(at) = r.open[near..].iter().rposition(|o| o.name == name) {
                r.close(near + at);
            }
            continue;
        }
        if name == "base" {
            if let Some(Ok(a)) = t.get("href").map(|h| base.join(&decode(h))) {
                base = a;
            }
        }
        if name == "br" || name == "hr" {
            if r.pre > 0 { r.words("\n") } else { r.flush() }
        }
        if is_in(EMPTY, name) {
            continue;
        }
        if !is_in(INLINE, name) {
            // <li>, <p> and the cells are often left open.
            if ["li", "p", "td", "th", "tr", "dt", "dd", "option"].contains(&name) && r.open.last().is_some_and(|o| o.name == name || (name == "td" && o.name == "th") || (name == "th" && o.name == "td")) {
                let at = r.open.len() - 1;
                r.flush();
                r.close(at);
            }
            match name {
                "table" => r.end_table(),
                "tr" => r.end_row(),
                _ => r.flush(),
            }
        }
        let style = t.get("style").unwrap_or("").to_ascii_lowercase().replace(' ', "");
        let hide = is_in(NEVER, name) || t.get("hidden").is_some() || t.get("aria-hidden") == Some("true") || style.contains("display:none") || style.contains("visibility:hidden") || style.contains("font-size:0;") || style.ends_with("font-size:0");
        let o = Open { hide, main: name == "main" || name == "article", side: name == "nav" || name == "footer" || name == "aside" || t.get("role") == Some("navigation"), name: t.name.clone() };
        r.hide += usize::from(o.hide);
        r.main += usize::from(o.main);
        r.side += usize::from(o.side);
        r.open.push(o);
        if r.hide > 0 {
            continue;
        }
        match name {
            "a" => r.link = t.get("href").map(|h| (h.to_string(), String::new())),
            "sup" if r.pre == 0 && r.line.ends_with(|c: char| c.is_alphanumeric() || c == ')') => r.raised = Some(r.line.len()),
            "li" => {
                r.before = "- ";
                r.item = true;
            }
            "pre" => {
                r.before = "";
                r.pre += 1;
            }
            "tr" => r.row = Some(Vec::new()),
            "td" | "th" => {
                if let Some(row) = r.row.as_mut().filter(|w| w.len() < WIDEST) {
                    let many = |what: &str| t.get(what).and_then(|n| n.trim().parse::<usize>().ok()).unwrap_or(1);
                    row.push(Cell { text: String::new(), across: many("colspan"), down: many("rowspan").min(1000) });
                }
            }
            _ => {}
        }
        if let Some(n) = head {
            r.before = HEADS[n - 1];
            r.item = false;
        }
    }
    r.end_row();
    let size = |list: &[&Block]| list.iter().map(|b| b.text.len()).sum::<usize>();
    let text: Vec<&Block> = r.blocks.iter().filter(|b| b.main && !b.side).collect();
    let around: Vec<&Block> = r.blocks.iter().filter(|b| !b.side).collect();
    let chosen = if size(&text) >= 400 { text } else if size(&around) >= 200 { around } else { r.blocks.iter().collect() };
    let mut out = String::new();
    let mut last = Kind::Text;
    let mut code = false;
    for b in chosen {
        if (b.kind == Kind::Code) != code {
            out.push_str(if code { "\n```" } else { "\n\n```" });
            code = !code;
            last = if code { Kind::Code } else { Kind::Text };
        }
        if !out.is_empty() {
            out.push_str(if b.kind != Kind::Text && b.kind == last { "\n" } else { "\n\n" });
        }
        out.push_str(&b.text);
        last = b.kind;
        if out.len() > MAX_TEXT * 2 {
            break;
        }
    }
    if code {
        out.push_str("\n```");
    }
    if title.is_empty() {
        title = r.blocks.iter().find_map(|b| b.text.strip_prefix("# ")).unwrap_or("").to_string();
    }
    let mut links: Vec<(String, String)> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for main in [true, false] {
        for l in r.links.iter().filter(|l| l.2 == main) {
            if links.len() < MAX_LINKS && seen.insert(&l.1) {
                links.push((l.0.clone(), l.1.clone()));
            }
        }
    }
    (title.chars().take(300).collect(), out.trim().to_string(), links)
}

/* ---------- a page ---------- */

#[derive(Debug)]
pub struct Page {
    url: String,
    title: String,
    text: String,
    links: Vec<(String, String)>,
    cut: bool,
}
#[derive(Debug)]
enum Found {
    Page(Page),
    /// The page is on another site, and the caller wants to ask about that one first.
    Moved(String),
}

/// Reads a page. stay: does not follow a redirect to another site.
fn read(url: &str, stay: bool, rules: Rules) -> Res<Found> {
    let mut a = Address::read(url)?;
    let site = a.site().to_string();
    let began = Instant::now();
    for _ in 0..=MAX_HOPS {
        let ip = look_up(&a, rules)?;
        let left = MAX_TIME.saturating_sub(began.elapsed());
        if left.is_zero() {
            return Err(why(28, &a.host));
        }
        let got = ask(&a, ip, left)?;
        if [301, 302, 303, 307, 308].contains(&got.code) && !got.head("location").is_empty() {
            let to = a.join(got.head("location"))?;
            if stay && to.site() != site {
                look_up(&to, rules)?; // nobody is asked about an address that would be refused
                return Ok(Found::Moved(to.text()));
            }
            a = to;
            continue;
        }
        return page(&a, got).map(Found::Page);
    }
    Err(format!("{} sends from one address to the next without an end", a.host))
}
fn page(a: &Address, got: Answer) -> Res<Page> {
    if !(200..300).contains(&got.code) {
        return Err(match got.code {
            401 | 402 | 407 => format!("{} wants a sign-in for this page ({})", a.host, got.code),
            403 | 429 | 503 => format!("{} does not let programs read this page ({})", a.host, got.code),
            404 | 410 => format!("{} has no such page ({})", a.host, got.code),
            c => format!("{} answered with an error ({c})", a.host),
        });
    }
    let kind = got.head("content-type").to_ascii_lowercase();
    let short = kind.split(';').next().unwrap_or("").trim().to_string();
    let is_text = short.starts_with("text/") || ["application/xhtml+xml", "application/json", "application/xml", "application/ld+json", "application/rss+xml", "application/atom+xml"].contains(&short.as_str());
    if !is_text && (!short.is_empty() || got.body.iter().take(4000).any(|b| *b == 0)) {
        return Err(format!("This address holds {}, not a page of text", if short.is_empty() { "a file" } else { &short }));
    }
    if !matches!(got.head("content-encoding").to_ascii_lowercase().as_str(), "" | "identity") {
        return Err(format!("{} sent this page packed, which kabto cannot read", a.host));
    }
    let raw = letters(&got.body, &kind)?;
    let start: String = raw.chars().take(1000).collect::<String>().to_ascii_lowercase();
    let html = short == "text/html" || short == "application/xhtml+xml" || (short.is_empty() && (start.contains("<!doctype html") || start.contains("<html")));
    let (mut title, mut text, links) = if html { from_html(&raw, a) } else { (String::new(), raw.replace("\r\n", "\n").trim().to_string(), Vec::new()) };
    if title.is_empty() {
        title = a.path.split('?').next().unwrap_or("").rsplit('/').find(|p| !p.is_empty()).unwrap_or(&a.host).to_string();
    }
    if text.is_empty() {
        return Err(format!("There is no text in this page of {}. Some pages only write their text with a script, which kabto does not run", a.host));
    }
    let long = text.len() > MAX_TEXT;
    if long {
        text.truncate((0..=MAX_TEXT).rev().find(|n| text.is_char_boundary(*n)).unwrap_or(0));
    }
    Ok(Page { url: a.text(), title, text, links, cut: got.cut || long })
}

/* ---------- MCP ---------- */

const TOOLS: &str = r#"{"tools":[{"name":"open_page","title":"Open a web page","description":"Reads one public web page and gives its title, text and links. It runs no scripts and signs in nowhere.","inputSchema":{"type":"object","properties":{"url":{"type":"string","description":"The whole address, starting with https://"},"stay":{"type":"boolean","description":"true: do not follow a redirect to another site, tell its address instead."}},"required":["url"]},"annotations":{"readOnlyHint":true,"openWorldHint":true}},{"name":"find_in_page","title":"Find in a web page","description":"Gives the parts of one public web page that hold all of the words.","inputSchema":{"type":"object","properties":{"url":{"type":"string","description":"The whole address, starting with https://"},"words":{"type":"string","description":"The words to look for."}},"required":["url","words"]},"annotations":{"readOnlyHint":true,"openWorldHint":true}}]}"#;

#[derive(Default)]
pub struct Web {
    rules: Rules,
    busy: AtomicUsize,
    kept: Mutex<Vec<(String, Instant, Arc<Page>)>>,
}
impl Web {
    pub fn new(rules: Rules) -> Web {
        Web { rules, ..Web::default() }
    }
    /// Answers one JSON-RPC message: the code of the answer and its text.
    pub fn answer(&self, body: &str) -> (u16, String) {
        let Some(m) = Json::read(body).ok().filter(|m| m.object().is_some()) else { return (400, r#"{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"One JSON object is expected"}}"#.into()) };
        let Some(id) = m.get("id") else { return (202, String::new()) };
        let text = |of: Option<&Json>, name: &str| of.and_then(|o| o.get(name)).and_then(Json::text).unwrap_or("").to_string();
        let (method, params) = (text(Some(&m), "method"), m.get("params"));
        let result = |r: String| (200, format!(r#"{{"jsonrpc":"2.0","id":{id},"result":{r}}}"#));
        match method.as_str() {
            "initialize" => {
                let version = Some(text(params, "protocolVersion")).filter(|v| ["2025-11-25", "2025-06-18", "2025-03-26"].contains(&v.as_str())).unwrap_or("2025-06-18".into());
                result(format!(r#"{{"protocolVersion":"{version}","capabilities":{{"tools":{{}}}},"serverInfo":{{"name":"kabto web","version":"{}"}}}}"#, env!("CARGO_PKG_VERSION")))
            }
            "ping" => result("{}".into()),
            "tools/list" => result(TOOLS.into()),
            "tools/call" => {
                let args = params.and_then(|p| p.get("arguments"));
                let done = match text(params, "name").as_str() {
                    "open_page" => self.open(&text(args, "url"), args.and_then(|a| a.get("stay")) == Some(&Json::Bool(true))),
                    "find_in_page" => self.find(&text(args, "url"), &text(args, "words")),
                    _ => Err("There is no such tool".into()),
                };
                result(done.unwrap_or_else(|e| format!(r#"{{"content":[{{"type":"text","text":{}}}],"isError":true}}"#, quote(&e))))
            }
            _ => (if method == "server/discover" { 400 } else { 200 }, format!(r#"{{"jsonrpc":"2.0","id":{id},"error":{{"code":-32601,"message":"Method not found"}}}}"#)),
        }
    }
    fn get(&self, url: &str, stay: bool) -> Res<Result<Arc<Page>, String>> {
        let kept = |all: &mut Vec<(String, Instant, Arc<Page>)>| {
            all.retain(|p| p.1.elapsed() < KEEP);
            all.iter().find(|p| p.0 == url).map(|p| p.2.clone())
        };
        if let Some(p) = self.kept.lock().ok().and_then(|mut k| kept(&mut k)) {
            return Ok(Ok(p));
        }
        if self.busy.fetch_add(1, Ordering::SeqCst) >= MAX_AT_ONCE {
            self.busy.fetch_sub(1, Ordering::SeqCst);
            return Err("Too many pages at the same time. Try again in a moment".into());
        }
        let got = read(url, stay, self.rules);
        self.busy.fetch_sub(1, Ordering::SeqCst);
        Ok(match got? {
            Found::Moved(to) => Err(to),
            Found::Page(p) => {
                let p = Arc::new(p);
                // A page that came from elsewhere is asked for again: the next caller may want to stay on the site.
                let same = Address::read(url).is_ok_and(|a| Address::read(&p.url).is_ok_and(|b| a.site() == b.site()));
                if let Some(mut k) = self.kept.lock().ok().filter(|_| same) {
                    if k.len() > 7 {
                        k.remove(0);
                    }
                    k.push((url.to_string(), Instant::now(), p.clone()));
                }
                Ok(p)
            }
        })
    }
    fn open(&self, url: &str, stay: bool) -> Res<String> {
        let p = match self.get(url, stay)? {
            Ok(p) => p,
            Err(to) => return Ok(format!(r#"{{"content":[{{"type":"text","text":{}}}],"structuredContent":{{"moved":{}}},"isError":false}}"#, quote(&format!("This page is now on another site: {to}")), quote(&to))),
        };
        let links: Vec<String> = p.links.iter().map(|(t, u)| format!(r#"{{"text":{},"url":{}}}"#, quote(t), quote(u))).collect();
        let list: String = p.links.iter().take(30).map(|(t, u)| format!("\n- {t}: {u}")).collect();
        let say = format!("{}\n{}\n\n{}{}{}", p.title, p.url, p.text, if p.cut { "\n\n[Only the first part of the page]" } else { "" }, if list.is_empty() { String::new() } else { format!("\n\nLinks:{list}") });
        Ok(format!(r#"{{"content":[{{"type":"text","text":{}}}],"structuredContent":{{"url":{},"title":{},"text":{},"links":[{}],"cut":{}}},"isError":false}}"#, quote(&say), quote(&p.url), quote(&p.title), quote(&p.text), links.join(","), p.cut))
    }
    fn find(&self, url: &str, words: &str) -> Res<String> {
        let want: Vec<String> = words.to_lowercase().split_whitespace().map(String::from).collect();
        if want.is_empty() {
            return Err("Give the words to look for".into());
        }
        let p = self.get(url, false)?.map_err(|to| format!("This page is now at {to}"))?;
        let hits: Vec<&str> = p.text.split("\n\n").filter(|t| { let t = t.to_lowercase(); want.iter().all(|w| t.contains(w.as_str())) }).take(12).collect();
        let say = if hits.is_empty() { format!("No part of {} holds all of these words", p.url) } else { format!("{}\n{}\n\n{}", p.title, p.url, hits.join("\n...\n")) };
        Ok(format!(r#"{{"content":[{{"type":"text","text":{}}}],"isError":false}}"#, quote(&say)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::Write, net::TcpListener};

    #[test]
    fn addresses() {
        for (from, to) in [
            ("https://Example.COM", "https://example.com/"),
            ("http://example.com:80/a/../b/./c?x=../y#top", "http://example.com/b/c?x=../y"),
            ("https://example.com:8443/a b/é", "https://example.com:8443/a%20b/%C3%A9"),
            ("https://example.com.?q=1", "https://example.com/?q=1"),
            ("https://[2606:4700::1111]/", "https://[2606:4700::1111]/"),
        ] {
            assert_eq!(Address::read(from).unwrap().text(), to);
        }
        for no in ["", "example.com", "ftp://example.com/", "file:///etc/passwd", "javascript:alert(1)", "https://", "https://a@b.com/", "https://example.com\\@127.0.0.1/", "https:///a", "https://a..b/", "https://exa mple.com/", "https://example.com:99999/", "https://example.com:25/", "https://example.com:+80/", "https://münchen.de/", "https://a%2eb.com/", "https://[::1", "https://a.com\u{0}/"] {
            assert!(Address::read(no).is_err(), "{no}");
        }
        let a = Address::read("https://example.com/a/b?x=1").unwrap();
        for (to, is) in [("c", "https://example.com/a/c"), ("/c", "https://example.com/c"), ("../c", "https://example.com/c"), ("?y=2", "https://example.com/a/b?y=2"), ("//other.org/x", "https://other.org/x"), ("#here", "https://example.com/a/b?x=1"), ("http://other.org", "http://other.org/")] {
            assert_eq!(a.join(to).unwrap().text(), is);
        }
        assert!(a.join("mailto:a@b.c").is_err() && a.join("javascript:void(0)").is_err());
    }
    #[test]
    fn private_places_are_refused() {
        for no in ["127.0.0.1", "127.9.9.9", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1", "255.255.255.255", "::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:0:7f00:1::", "2001:db8::1"] {
            assert!(!public(no.parse().unwrap()), "{no}");
        }
        for yes in ["93.184.215.14", "172.32.0.1", "192.167.1.1", "100.128.0.1", "2606:4700::1111", "::ffff:93.184.215.14", "64:ff9b::5db8:d70e"] {
            assert!(public(yes.parse().unwrap()), "{yes}");
        }
        for url in ["http://127.0.0.1/", "http://localhost/", "http://localhost./", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://127.1/", "http://0x7f000001/", "http://0x7f.0.0.1/", "http://2130706433/", "http://0177.0.0.1/", "http://127.0.0.1.:8080/", "http://10.1.2.3/", "http://169.254.169.254/latest/meta-data/"] {
            assert!(read(url, false, Rules::default()).is_err(), "{url}");
        }
    }

    /// A server that gives each path its own answer, as it is written, and tells who asked.
    fn serve(answer: fn(&str, &mut std::net::TcpStream)) -> u16 {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for mut s in l.incoming().flatten() {
                std::thread::spawn(move || {
                    let mut got = Vec::new();
                    let mut one = [0u8; 1];
                    while !got.ends_with(b"\r\n\r\n") && s.read(&mut one).unwrap_or(0) == 1 {
                        got.push(one[0]);
                    }
                    let got = String::from_utf8_lossy(&got).into_owned();
                    answer(got.split(' ').nth(1).unwrap_or(""), &mut s);
                });
            }
        });
        port
    }
    const LOCAL: Rules = Rules { local: true };
    fn open(url: &str) -> Res<Page> {
        match read(url, false, LOCAL)? {
            Found::Page(p) => Ok(p),
            Found::Moved(to) => Err(to),
        }
    }

    #[test]
    fn pages_that_behave_and_pages_that_do_not() {
        let port = serve(|path, s| {
            let ok = "HTTP/1.1 200 OK\r\nConnection: close\r\n";
            let _ = match path {
                "/good" => write!(s, "HTTP/1.1 103 Early Hints\r\nLink: x\r\n\r\n{ok}Content-Type: text/html; charset=utf-8\r\n\r\n<title>Tea &amp; more</title><h1>Tea</h1><p>Green tea is good.<a href=/more>More</a>"),
                "/hop" => write!(s, "HTTP/1.1 302 Found\r\nLocation: good\r\nContent-Length: 0\r\n\r\n"),
                "/round" => write!(s, "HTTP/1.1 302 Found\r\nLocation: /round\r\nContent-Length: 0\r\n\r\n"),
                "/away" => write!(s, "HTTP/1.1 301 Moved\r\nLocation: http://localhost.:{}/good\r\nContent-Length: 0\r\n\r\n", s.local_addr().unwrap().port()),
                "/file" => write!(s, "HTTP/1.1 302 Found\r\nLocation: file:///etc/passwd\r\nContent-Length: 0\r\n\r\n"),
                "/latin" => s.write_all(format!("{ok}Content-Type: text/html; charset=utf-8\r\n\r\n").as_bytes()).and_then(|()| s.write_all(b"<p>caf\xe9 cr\xe8me \x80 5")),
                "/russian" => s.write_all(format!("{ok}Content-Type: text/html\r\n\r\n<meta charset=windows-1251>").as_bytes()).and_then(|()| s.write_all(b"<p>\xcf\xf0\xe8\xe2\xe5\xf2")),
                "/picture" => write!(s, "{ok}Content-Type: image/png\r\n\r\nPNG"),
                "/packed" => write!(s, "{ok}Content-Type: text/html\r\nContent-Encoding: gzip\r\n\r\nxxxx"),
                "/none" => write!(s, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n"),
                "/script" => write!(s, "{ok}Content-Type: text/html\r\n\r\n<title>App</title><script>draw()</script>"),
                "/big" => {
                    let _ = write!(s, "{ok}Content-Type: text/html\r\nContent-Length: 50000000\r\n\r\n<h1>Big</h1>");
                    let line = "<p>All work and no play makes a long page. ".repeat(1000);
                    (0..1200).try_for_each(|_| s.write_all(line.as_bytes()))
                }
                "/slow" => {
                    let _ = write!(s, "{ok}Content-Type: text/html\r\n\r\n<h1>Slow</h1><p>The first words came.</p>");
                    (0..400).try_for_each(|_| { std::thread::sleep(Duration::from_millis(100)); s.write_all(b" . ") })
                }
                _ => write!(s, "nonsense"),
            };
        });
        let at = |p: &str| format!("http://127.0.0.1:{port}{p}");
        let p = open(&at("/good")).unwrap();
        assert_eq!((p.title.as_str(), p.text.as_str(), p.cut), ("Tea & more", "# Tea\n\nGreen tea is good.More", false));
        assert_eq!(p.links, [("More".to_string(), at("/more"))]);
        assert_eq!(open(&at("/hop")).unwrap().url, at("/good"));
        assert!(open(&at("/round")).unwrap_err().contains("without an end"));
        assert!(open(&at("/file")).unwrap_err().contains("Only addresses"));
        assert!(open(&at("/away")).unwrap().url.contains("localhost"));
        assert!(matches!(read(&at("/away"), true, LOCAL), Ok(Found::Moved(to)) if to == format!("http://localhost:{port}/good")));
        assert_eq!(open(&at("/latin")).unwrap().text, "café crème € 5");
        assert_eq!(open(&at("/russian")).unwrap().text, "Привет");
        for (path, said) in [("/picture", "image/png"), ("/packed", "packed"), ("/none", "no such page"), ("/script", "no text"), ("/else", "")] {
            assert!(open(&at(path)).unwrap_err().contains(said), "{path}");
        }
        let began = Instant::now();
        let p = open(&at("/big")).unwrap();
        assert!(p.cut && p.text.len() <= MAX_TEXT && p.text.starts_with("# Big") && began.elapsed() < Duration::from_secs(15));
        let p = ask(&Address::read(&at("/slow")).unwrap(), "127.0.0.1".parse().unwrap(), Duration::from_secs(2)).unwrap();
        assert!(p.cut && String::from_utf8_lossy(&p.body).contains("first words"));
        // With the rules of the program that people get, a redirect cannot lead inside either.
        let (a, ip) = (Address::read(&at("/good")).unwrap(), "127.0.0.1".parse().unwrap());
        assert!(look_up(&a, LOCAL).is_ok() && look_up(&a, Rules::default()).is_err() && ask(&a, ip, MAX_TIME).is_ok());
    }

    /// The name of the address is one, the machine that is asked is the one that was checked.
    #[test]
    fn the_checked_address_is_the_one_that_is_asked() {
        let port = serve(|_, s| { let _ = write!(s, "HTTP/1.1 200 OK\r\nConnection: close\r\n\r\nhere"); });
        let a = Address::read(&format!("http://kabto-test.invalid:{port}/")).unwrap();
        assert_eq!(ask(&a, "127.0.0.1".parse().unwrap(), MAX_TIME).unwrap().body, b"here");
    }

    fn html(page: &str) -> String {
        from_html(page, &Address::read("https://example.com/a/").unwrap()).1
    }
    #[test]
    fn html_becomes_text() {
        assert_eq!(html("<h2>Two  words</h2><p>One<br>two<ul><li>a<li><p>b</p></ul><p>5 &lt; 6 &eacute;&#8364;&#x41;&nope; a < b"), "## Two words\n\nOne\n\ntwo\n\n- a\n- b\n\n5 < 6 é€A&nope; a < b");
        assert_eq!(html("<table><tr><th>Name<th>Price<tr><td>Tea<td>5 | 6</table>End"), "| Name | Price |\n| Tea | 5 / 6 |\n\nEnd");
        assert_eq!(html(&format!("<table><tr><td><h1>Old</h1><p>{}</p><td>x</table>", "word ".repeat(100))).split("\n\n").count(), 3);
        assert_eq!(html("<pre>a\n  b</pre>c"), "```\na\n  b\n```\n\nc");
        // What nobody sees is not read, and a script never is.
        assert_eq!(html("a<script>if (a < b) x('</p>')</script><style>p{}</style><div hidden>no</div><div style='display: none'><p>no</p></div><span aria-hidden=true>no</span><!-- no --><svg><text>no</text></svg><template>no</template> b"), "a\n\nb");
        let long = "A sentence about the thing itself. ".repeat(20);
        let page = html(&format!("<nav><a href=/>Menu</a></nav><main><article>{long}</article><aside>Ads</aside></main><footer>Foot</footer>"));
        assert_eq!(page, long.trim());
        assert_eq!(html("<nav>Only a menu"), "Only a menu"); // a nav that is never closed does not eat the page
        let (_, _, links) = from_html("<a href='b?x=1&amp;y=2'>B <b>b</b></a><a href=javascript:1>no</a><a href=/c></a><a href='b?x=1&amp;y=2'>again</a>", &Address::read("https://example.com/a/").unwrap());
        assert_eq!(links, [("B b".to_string(), "https://example.com/a/b?x=1&y=2".to_string())]);
    }
    /// What a model has to find in a page to answer rightly: the fact as it must stand in the text.
    const FACTS: [(&str, &str); 14] = [
        // An empty cell in the middle: without it the 4 would be the price of Monday.
        ("<table><tr><th>Day<th>Morning<th>Evening<tr><td>Monday<td><td>4 euros<tr><td>Tuesday<td>3 euros<td></table>", "| Monday |  | 4 euros |"),
        ("<table><tr><th>Day<th>Morning<th>Evening<tr><td>Monday<td><td>4 euros<tr><td>Tuesday<td>3 euros<td></table>", "| Tuesday | 3 euros |  |"),
        // One cell for two rows, and for two columns.
        ("<table><tr><th>Land<th>City<th>People<tr><td rowspan=2>Norway<td>Oslo<td>709,000<tr><td>Bergen<td>289,000</table>", "| Norway | Bergen | 289,000 |"),
        ("<table><tr><th>Year<th colspan='2'>Members<th>Fee<tr><td>2024<td>31<td>40<td>12</table>", "| Year | Members |  | Fee |"),
        ("<table><tr><th>Line<th>First<th>Last<tr><td>7<td>05:10<td rowspan=\"2\">23:40<tr><td>9<td>05:25</table>", "| 9 | 05:25 | 23:40 |"),
        ("<table><tr><th>Name<th>Phone<tr><td>Anna<td>12 34<tr><td>Bert<td></table>", "| Bert |  |"),
        ("<p>The sun is 1.5 × 10<sup>11</sup> m away.</p>", "1.5 × 10¹¹ m"),
        ("<p>An area of 30 m<sup>2</sup> and 10<sup>&minus;3</sup> s, on the 1<sup>st</sup> try.</p>", "30 m² and 10⁻³ s, on the 1st try"),
        ("<p>It follows that <math alttext=\"{\\displaystyle E=mc^{2}}\"><mi>E</mi><mo>=</mo><mi>m</mi></math>.</p>", "It follows that E=mc^{2}."),
        ("<p>The root is <span class=katex><math><semantics><mrow><msqrt><mi>a</mi></msqrt></mrow><annotation encoding=\"application/x-tex\">\\sqrt{a} &lt; 2</annotation></semantics></math><span aria-hidden=true>√a</span></span>.</p>", "The root is \\sqrt{a} < 2."),
        ("<p>Die Donau\u{ad}dampf\u{ad}schiffe fahren im Som&shy;mer.</p>", "Donaudampfschiffe fahren im Sommer"),
        ("<p>این کتاب&zwnj;ها خوب است</p>", "کتاب\u{200c}ها"),
        ("<p>Open from 9.</p><!--><p>Closed on Sunday.</p><!-- x -->", "Closed on Sunday."),
        ("<p>Open from 9.</p><!---><p>Closed on Monday.</p><!-- x -->", "Closed on Monday."),
    ];
    #[test]
    fn facts_stay_right() {
        let lost: Vec<&str> = FACTS.iter().filter(|(page, fact)| !html(page).contains(fact)).map(|f| f.1).collect();
        println!("{} of {} facts are right", FACTS.len() - lost.len(), FACTS.len());
        assert!(lost.is_empty(), "{lost:#?}");
        // A table that only puts a page in place does not become one, and a table inside a cell does not take its rows along.
        assert_eq!(html(&format!("<table><tr><td>Menu<td>{}</table>", "word ".repeat(100))).matches('|').count(), 0);
        assert_eq!(html("<table><tr><td rowspan=9>A<td>1</table><table><tr><td>B<td>2</table>"), "| A | 1 |\n| B | 2 |");
        assert_eq!(html("<table><tr><td>A<td>1<tr><td><td><tr><td>B<td>2</table>"), "| A | 1 |\n| B | 2 |");
        assert!(html("<p>one <math> two").contains("one")); // never closed
    }
    /// Words in the letters that each country had before utf-8. The bytes are from another program (Python).
    #[test]
    fn old_letters() {
        let all: [(&str, &str, &[u8]); 12] = [
            ("windows-1250", "Příliš žluťoučký kůň", b"\x50\xf8\xed\x6c\x69\x9a\x20\x9e\x6c\x75\x9d\x6f\x75\xe8\x6b\xfd\x20\x6b\xf9\xf2"),
            ("iso-8859-2", "Zażółć gęślą jaźń", b"\x5a\x61\xbf\xf3\xb3\xe6\x20\x67\xea\xb6\x6c\xb1\x20\x6a\x61\xbc\xf1"),
            ("windows-1253", "Καλημέρα κόσμε", b"\xca\xe1\xeb\xe7\xec\xdd\xf1\xe1\x20\xea\xfc\xf3\xec\xe5"),
            ("iso-8859-7", "Ελληνικά νησιά", b"\xc5\xeb\xeb\xe7\xed\xe9\xea\xdc\x20\xed\xe7\xf3\xe9\xdc"),
            ("iso-8859-9", "Işık ağaç şöyle", b"\x49\xfe\xfd\x6b\x20\x61\xf0\x61\xe7\x20\xfe\xf6\x79\x6c\x65"),
            ("windows-1255", "שלום עולם", b"\xf9\xec\xe5\xed\x20\xf2\xe5\xec\xed"),
            ("windows-1256", "مرحبا بالعالم", b"\xe3\xd1\xcd\xc8\xc7\x20\xc8\xc7\xe1\xda\xc7\xe1\xe3"),
            ("windows-1257", "Labas rytas ąžuolas", b"\x4c\x61\x62\x61\x73\x20\x72\x79\x74\x61\x73\x20\xe0\xfe\x75\x6f\x6c\x61\x73"),
            ("iso-8859-5", "Привет мир", b"\xbf\xe0\xd8\xd2\xd5\xe2\x20\xdc\xd8\xe0"),
            ("koi8-r", "Привет, мир", b"\xf0\xd2\xc9\xd7\xc5\xd4\x2c\x20\xcd\xc9\xd2"),
            ("koi8-u", "Її ґанок", b"\xb7\xa7\x20\xad\xc1\xce\xcf\xcb"),
            ("tis-620", "สวัสดีชาวโลก", b"\xca\xc7\xd1\xca\xb4\xd5\xaa\xd2\xc7\xe2\xc5\xa1"),
        ];
        let read = all.iter().filter(|(name, text, bytes)| letters(bytes, &format!("text/html; charset={name}")).is_ok_and(|t| t == *text)).count();
        assert_eq!(read, all.len());
        assert!(OTHERS.iter().all(|o| o.1.chars().count() == 128));
        assert!(letters(b"<meta charset=shift_jis>\x82\xa0", "text/html").is_err());
    }
    #[test]
    fn hostile_html_ends_soon() {
        let began = Instant::now();
        let n = 400_000;
        for page in ["<", "<a", "<a href=\"", "<!--", "</", "<div>", "<div></p>", "<table><tr><td>", "<script>", "&", "&amp", "&#", "<li>", "<a href=x>", "<b =\"", "\u{0}", "é<é", "<pre>\n", "<title>", "<td>|", "<nav>x", "<math>", "<math></math>", "<sup>2", "&b", "<tr><td rowspan=999>x<td colspan=999>y"] {
            html(&page.repeat(n / page.len()));
            html(&format!("<p>{}", page.repeat(n / page.len())));
        }
        assert!(began.elapsed() < Duration::from_secs(60), "{:?}", began.elapsed());
        for cut in ["<p>é", "<a hréf='é'>é</a>", "&é;", "<é>", "<p title='é"] {
            for i in 0..cut.len() {
                if cut.is_char_boundary(i) { html(&cut[..i]); }
            }
        }
    }
    #[test]
    fn speaks_mcp() {
        let w = Web::new(Rules::default());
        assert!(w.answer(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}"#).1.contains(r#""protocolVersion":"2025-06-18""#));
        assert_eq!(w.answer(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#), (202, String::new()));
        assert!(w.answer(r#"{"id":2,"method":"tools/list"}"#).1.contains("open_page"));
        let no = w.answer(r#"{"id":"a","method":"tools/call","params":{"name":"open_page","arguments":{"url":"http:\/\/127.0.0.1\/"}}}"#).1;
        assert!(no.contains(r#""isError":true"#) && no.contains("private network"), "{no}");
        assert!(w.answer("[]").0 == 400 && w.answer(r#"{"id":1,"method":"x"}"#).1.contains("-32601"));
        assert!(w.answer(r#"{"id":1,"method":"tools/call"}"#).1.contains("no such tool"));
    }
}
