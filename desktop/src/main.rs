// Kabto desktop shell. It shows ../app in the system web view and adds nothing the page can call:
// no Tauri command and an empty permission list (capabilities/default.json). The page can only ask, with a click, for the
// newest release of Kabto: the shell knows where it is and takes it only with the signature of Kabto.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    collections::HashMap,
    fs::{self, File},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use tauri_plugin_updater::UpdaterExt;

use tauri::{
    webview::{Color, DownloadEvent, NewWindowResponse},
    AppHandle, Manager, PhysicalPosition, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window,
    WindowEvent,
};

/// The app's own address: tauri://localhost on macOS and Linux, http://tauri.localhost on Windows.
fn is_app(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" => cfg!(windows) && url.host_str() == Some("tauri.localhost"),
        _ => false,
    }
}

/// Links in answers are untrusted: only https reaches the system browser.
fn open_outside(url: &Url) {
    if url.scheme() == "https" {
        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
    }
}

/// The tiny browser: one small window for pages of the web. It has no rights in the app (capabilities/default.json names
/// only the window "main"), stays on https, and its title always says which site is open.
fn open_web(app: &AppHandle, address: &str) {
    let Ok(url) = Url::parse(address) else { return };
    if url.scheme() != "https" {
        return;
    }
    let app = app.clone();
    // Not on this thread: on Windows a window made inside another window's event never opens.
    std::thread::spawn(move || {
        if let Some(open) = app.get_webview_window("web") {
            let _ = open.navigate(url);
            let _ = open.set_focus();
            return;
        }
        let made = WebviewWindowBuilder::new(&app, "web", WebviewUrl::External(url))
            .title("Kabto Web")
            .inner_size(520.0, 820.0)
            .min_inner_size(320.0, 400.0)
            .on_navigation(|url| matches!(url.scheme(), "https" | "about" | "blob"))
            .on_new_window(|url, _| {
                open_outside(&url);
                NewWindowResponse::Deny
            })
            .on_download(|_, _| false)
            .on_page_load(|window, load| {
                let _ = window.set_title(&format!("{} - Kabto Web", load.url().host_str().unwrap_or("Page")));
            })
            .build();
        if let Err(error) = made {
            eprintln!("Kabto Web could not open: {error}");
        }
    });
}

/// The key that a new version has to be signed with, from tauri.conf.json. Without one there is no update from inside the app.
fn has_key(app: &AppHandle) -> bool {
    let key = app.config().plugins.0.get("updater").and_then(|u| u.get("pubkey")).and_then(|k| k.as_str());
    key.is_some_and(|k| !k.is_empty())
}

/// Tells the page how the update goes. The words are fixed ones and numbers, never text from outside.
fn tell(app: &AppHandle, how: &str, share: u64) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!("dispatchEvent(new CustomEvent('kabto-update', {{ detail: {{ how: '{how}', share: {share} }} }}))"));
    }
}

/// Fetches the newest release, checks its signature and the version in it, puts it in place and opens Kabto again.
/// Nothing is changed before the whole file is here and its signature is right.
/// A line that went dead ends it after QUIET, and until then the page hears something every few seconds. The page gives up later
/// than that (updates.js): it must never say that nothing changed while this still goes on and closes Kabto in the middle of something.
const QUIET: Duration = Duration::from_secs(45);
async fn update(app: AppHandle) {
    let got = async {
        let Some(new) = app.updater_builder().timeout(Duration::from_secs(1800)).configure_client(|c| c.connect_timeout(QUIET).read_timeout(QUIET)).build()?.check().await? else {
            return Ok::<_, tauri_plugin_updater::Error>(false);
        };
        tell(&app, "part", 0);
        let (mut have, mut said, mut at) = (0u64, 0u64, Instant::now());
        let file = new
            .download(
                |part, whole| {
                    have += part as u64;
                    let share = whole.filter(|w| *w > 0).map_or(0, |w| (have * 100 / w).min(100));
                    if share > said || at.elapsed().as_secs() >= 10 {
                        (said, at) = (share, Instant::now());
                        tell(&app, "part", share);
                    }
                },
                || {},
            )
            .await?;
        tell(&app, "install", 100);
        // Time for the page to say so: on Windows the installer closes this program at once.
        thread::sleep(Duration::from_millis(700));
        new.install(file)?;
        Ok(true)
    }
    .await;
    match got {
        Ok(true) => app.restart(),
        Ok(false) => tell(&app, "same", 0),
        Err(error) => {
            eprintln!("The update did not work: {error}");
            tell(&app, "failed", 0);
        }
    }
}

/// A path in `dir` that does not exist yet, so an export never replaces a file.
fn free_path(dir: &Path, suggested: &Path) -> PathBuf {
    let name = suggested
        .file_name()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("kabto-chats.json"));
    let stem = name.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let ext = name
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    let mut path = dir.join(&name);
    let mut n = 1;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    path
}

/// Where the window was: left, top (pixels of the screen), width, height (without the scale of the screen), and full size or not.
#[derive(Clone, Copy, PartialEq)]
struct Place(i32, i32, f64, f64, bool);

impl Place {
    fn read(file: &Path) -> Option<Self> {
        let text = fs::read_to_string(file).ok()?;
        let n: Vec<f64> = text.split_whitespace().map_while(|w| w.parse().ok()).filter(|n: &f64| n.is_finite()).collect();
        match n[..] {
            [x, y, w, h, full] if (200.0..20_000.0).contains(&w) && (200.0..20_000.0).contains(&h) => {
                Some(Self(x as i32, y as i32, w, h, full == 1.0))
            }
            _ => None,
        }
    }

    fn write(&self, file: &Path) {
        let _ = fs::write(file, format!("{} {} {:.0} {:.0} {}\n", self.0, self.1, self.2, self.3, u8::from(self.4)));
    }

    /// None while the window is small in the task bar: Windows then gives a place outside every screen.
    fn of(window: &Window, before: Option<Self>) -> Option<Self> {
        if window.is_minimized().ok()? || window.is_fullscreen().ok()? {
            return before;
        }
        if window.is_maximized().ok()? {
            // The size to go back to is the one before it was made as large as the screen.
            return before.map(|p| Self(p.0, p.1, p.2, p.3, true));
        }
        let at = window.outer_position().ok()?;
        let size = window.inner_size().ok()?.to_logical::<f64>(window.scale_factor().ok()?);
        Some(Self(at.x, at.y, size.width, size.height, false))
    }

    /// The top of the window is on a screen that is there today, so that it can be seen and moved.
    fn visible(&self, window: &WebviewWindow) -> bool {
        window.available_monitors().unwrap_or_default().iter().any(|m| {
            let (at, size) = (m.position(), m.size());
            let middle = self.0 + (self.2 * m.scale_factor() / 2.0) as i32;
            middle >= at.x && middle < at.x + size.width as i32 && self.1 >= at.y - 40 && self.1 < at.y + size.height as i32 - 80
        })
    }
}

/// One Kabto at a time, without a plugin or an open port: the first one holds a lock. A second one leaves a note and ends,
/// and the first, which looks twice a second, comes to the front. None: another one is open and has answered.
fn only_one(dir: &Path) -> Option<Option<File>> {
    let _ = fs::create_dir_all(dir);
    let note = dir.join("show");
    let Ok(lock) = File::create(dir.join("lock")) else { return Some(None) };
    if lock.try_lock().is_ok() {
        let _ = fs::remove_file(&note);
        return Some(Some(lock));
    }
    if fs::write(&note, "").is_err() {
        return Some(None);
    }
    for _ in 0..40 {
        thread::sleep(Duration::from_millis(100));
        if !note.exists() {
            return None;
        }
        // The other one was just closing.
        if lock.try_lock().is_ok() {
            let _ = fs::remove_file(&note);
            return Some(Some(lock));
        }
    }
    // It holds the lock and does not answer. A click that does nothing would be worse than a second window.
    let _ = fs::remove_file(&note);
    Some(None)
}

fn main() {
    let place = Arc::new(Mutex::new(None::<Place>));
    let (at_start, at_end) = (place.clone(), place.clone());
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_window_event(move |window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
                // Read before the lock is taken: asking the window can bring the next event at once.
                let before = *place.lock().unwrap();
                if let Some(now) = Place::of(window, before) {
                    *place.lock().unwrap() = Some(now);
                }
            }
            // The small window for the web closes with the app.
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            let dir = app.path().app_local_data_dir()?;
            let Some(lock) = only_one(&dir) else { std::process::exit(0) };
            let (file, was) = (dir.join("window"), Place::read(&dir.join("window")));
            *at_start.lock().unwrap() = was;
            let (width, height) = was.map_or((1200.0, 800.0), |p| (p.2, p.3));
            let names = Mutex::new(HashMap::new());
            let (updates, updating) = (has_key(&handle), Arc::new(AtomicBool::new(false)));
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Kabto")
                .initialization_script(format!("window.kabtoUpdates = {updates}"))
                .inner_size(width, height)
                .min_inner_size(390.0, 560.0)
                // Many laptops have a screen that is smaller than 1200 by 800.
                .prevent_overflow()
                .center()
                .visible(false)
                .background_color(Color(17, 15, 14, 255))
                // Without this, Windows keeps files that are dropped on the window away from the page.
                .disable_drag_drop_handler()
                // Ctrl and + or -. Elsewhere it would need a permission: there, the app has a setting for the text size.
                .zoom_hotkeys_enabled(cfg!(windows))
                .general_autofill_enabled(false)
                // The window never leaves the app. blob: is what "Export chats" uses.
                .on_navigation(move |url| {
                    if url.scheme() == "kabto-web" {
                        open_web(&handle, url.as_str().trim_start_matches("kabto-web:"));
                        return false;
                    }
                    if url.scheme() == "kabto-update" {
                        // One at a time.
                        if updates && !updating.swap(true, Ordering::SeqCst) {
                            let (app, busy) = (handle.clone(), updating.clone());
                            tauri::async_runtime::spawn(async move {
                                update(app).await;
                                busy.store(false, Ordering::SeqCst);
                            });
                        }
                        return false;
                    }
                    if is_app(url) || url.scheme() == "blob" {
                        return true;
                    }
                    open_outside(url);
                    false
                })
                .on_new_window(|url, _| {
                    open_outside(&url);
                    NewWindowResponse::Deny
                })
                // Only files made by the page itself, saved in the Downloads folder. The page is told the name, to show it.
                .on_download(move |webview, event| match event {
                    DownloadEvent::Requested { url, destination } => {
                        if url.scheme() != "blob" {
                            return false;
                        }
                        let path = webview.path();
                        // Some Linux systems declare no Downloads folder: use the home folder.
                        let Ok(dir) = path.download_dir().or_else(|_| path.home_dir()) else { return false };
                        let _ = fs::create_dir_all(&dir);
                        *destination = free_path(&dir, destination);
                        let part = |p: Option<&std::ffi::OsStr>| p.unwrap_or_default().to_string_lossy().into_owned();
                        names.lock().unwrap().insert(url.to_string(), (part(destination.file_name()), part(dir.file_name())));
                        true
                    }
                    DownloadEvent::Finished { url, success, .. } => {
                        if let Some((name, folder)) = names.lock().unwrap().remove(url.as_str()) {
                            // {:?} writes a text the way JavaScript reads it, with every quote and control character escaped.
                            let _ = webview.eval(format!(
                                "dispatchEvent(new CustomEvent('kabto-saved', {{ detail: {{ ok: {success}, name: {name:?}, folder: {folder:?} }} }}))"
                            ));
                        }
                        true
                    }
                    _ => true,
                })
                .build()?;
            if let Some(p) = was.filter(|p| p.visible(&window)) {
                let _ = window.set_position(PhysicalPosition::new(p.0, p.1));
            }
            if was.is_some_and(|p| p.4) {
                let _ = window.maximize();
            }
            window.show()?;
            thread::spawn(move || {
                let (_lock, mut written) = (lock, was);
                loop {
                    thread::sleep(Duration::from_millis(500));
                    if fs::remove_file(dir.join("show")).is_ok() {
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                    }
                    let now = *at_start.lock().unwrap();
                    if let Some(p) = now.filter(|_| now != written) {
                        p.write(&file);
                        written = now;
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Kabto could not start");
    app.run(move |app, event| {
        if let (RunEvent::Exit, Ok(dir), Some(p)) = (event, app.path().app_local_data_dir(), *at_end.lock().unwrap()) {
            p.write(&dir.join("window"));
        }
    });
}
