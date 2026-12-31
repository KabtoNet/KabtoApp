# Desktop app

A small Tauri 2 window around `../app`. The app files are built in; the window uses the web view of the system.
It has no automatic update and no telemetry. The page can call nothing in Tauri (`capabilities/default.json` is empty).
Only `https` links leave the app, and they open in your normal browser. Only files made by the page itself are saved: in Downloads, under a name that is free.

`src/main.rs` also does what a window should: one Kabto at a time, the size and place of last time, and files dropped on it. For that it writes three small files (`lock`, `show`, `window`) beside the data of the web view. No plugin and no open port.

The program is called `kabto-desktop`, because `kabto` is the command from `crates/cli`.

## Read this first: these builds are not signed

No developer certificate is used, so nobody vouches for who made the file. Expect:

- **Windows:** SmartScreen shows "Windows protected your PC". `More info`, then `Run anyway`. Some company computers block it.
- **macOS:** the app has an ad hoc signature only and is not notarized. macOS refuses the first opening. Then: System Settings > Privacy & Security > `Open Anyway`.
- **Linux:** no warning, and no proof of origin either.

A hash in `SHA256SUMS.txt` proves the file was not altered after the build. It does not prove who built it.
Before a public release, buy signing: an Apple Developer account with notarization, and a Windows code signing certificate.
Do not ask the public to click past these warnings. [docs/site/download.md](../docs/site/download.md) says what a person sees, and never tells anyone to switch a protection off.

## Build on your own computer

Everywhere: install [Rust](https://rustup.rs) (1.90 or later) and [Node](https://nodejs.org) 22, keep `app/` beside `desktop/`, then `cd desktop` and run `sh prepare.sh` (on Windows in Git Bash). It copies the app to `ui/` and writes the version that Settings shows. Run it again after every change in `app/`.
Each command builds only for the system it runs on. Results are in `target/release/bundle/`.

**Windows** (needs "Desktop development with C++" from Visual Studio Build Tools)

```
npx @tauri-apps/cli@2.13.1 build --bundles nsis,msi -- --locked
```

The installer downloads Microsoft WebView2 if the computer lacks it.

**macOS** (needs `xcode-select --install`; the result runs on Apple silicon and Intel)

```
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx @tauri-apps/cli@2.13.1 build --bundles app,dmg --target universal-apple-darwin -- --locked
```

Result in `target/universal-apple-darwin/release/bundle/`.

**Linux** (Ubuntu 22.04 or later, Debian 12 or later)

```
sudo apt install build-essential libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev patchelf xdg-utils
npx @tauri-apps/cli@2.13.1 build --bundles deb,appimage -- --locked
```

Build on the oldest system you want to support: a build from a newer one may not start on an older one.

## Build all three on GitHub

`.github/workflows/release.yml` does it. Set the same `version` in `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`, then push the tag (`v0.1.0`), or use Actions > Release > Run workflow.
It fills a **draft** release: installers, `SHA256SUMS.txt`, and notes that say what started on the build machine. Text from `docs/releases/<tag>.md` goes first if that file exists.
GitHub names the one who made the draft as the author, so make it yourself first: Releases, Draft a new release, the tag, **Save draft**. Without a draft the last job stops and says so; run it again after that, nothing is built twice. Try the files, then press Publish yourself. `only` rebuilds one system in a draft of the same commit. `notes` builds nothing and writes the text again. A published release is never changed.

File names never change: `Kabto-windows-x64-setup.exe`, `Kabto-windows-x64.msi`, `Kabto-macos-universal.dmg`, `Kabto-linux-x64.deb`, `Kabto-linux-x64.AppImage`.
So `https://github.com/KabtoNet/KabtoApp/releases/latest/download/<file>` always gives the newest published one.

`python3 desktop/check.py` compares versions, page policy and the service worker list. `check.yml` runs it with the tests on every push.

## Models on this computer

The model server must accept the address of the app: `tauri://localhost` on macOS and Linux, `http://tauri.localhost` on Windows.
Ollama accepts the first by default ([its list](https://github.com/ollama/ollama/blob/main/envconfig/config.go)). On Windows set `OLLAMA_ORIGINS=http://tauri.localhost` and restart it. Jan and LM Studio: turn on CORS. The app shows these steps under Models.

## What does not work in the window

| | Linux, tried | Windows and macOS, not tried |
| --- | --- | --- |
| Models that run in the app itself | No: the web view offers no place for their files | The app looks, and says it when it is not possible |
| Teach | Works, with one worker: the web view has no shared memory, so it is slower | Not known |
| Films of a game or a scene | No: the web view cannot record. Pictures work | The app looks, and says it when it is not possible |
| A wallet, for the record of a seal | No. The app says how to do it from a browser | The same |
| Connect OpenRouter with a click | No: it needs a page on the web. Paste a key | The same |
| Update, install, open a file with a double click | No. Files are dropped on the window, or chosen | The same |
| Print | The app has no button for it on any system. Save a chat as a text file and print that | The same |

The chats of the browser and of the window are two separate sets. Export everything and Load a saved file move them.

## Updates and going back

There is no updater, and Settings says so with a link to the download page. Install the new file over the old one. Keep every old installer, so a user can go back.
Chats are kept in the web view's folder for the identifier `app.kabto.desktop`. Never change it: doing so after a release makes existing chats disappear from the app.
Raise `version` in `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`.

## Where the data is

| | Folder |
| --- | --- |
| Linux | `~/.local/share/app.kabto.desktop`, and `~/.cache/app.kabto.desktop` |
| Windows | `%LOCALAPPDATA%\app.kabto.desktop`. The uninstaller removes it when its box is ticked |
| macOS | `~/Library/WebKit/app.kabto.desktop`, `~/Library/Application Support/app.kabto.desktop` and `~/Library/Caches/app.kabto.desktop` |

The Windows and macOS lines come from the documentation and source of Tauri, not from a computer.

## Test

```
xvfb-run -a -s '-screen 0 1366x768x24' python3 desktop/try.py
```

It uses the real window on Linux: a question to a stand-in model, a document, a game, a seal, saved files, links, a second start, the place of the window, closing and opening again, deleting everything. `release.yml` runs it on the file it built.

30 December 2026, version 0.2.0, Ubuntu 24.04 x64, Rust 1.97.1, Tauri 2.13.1, WebKitGTK 2.52.6, on a virtual screen: every step of `try.py` worked, and the `.deb` was made. The program was taken out of the `.deb` and used; the package was not installed on a clean system.

**Not tested yet:** Windows, macOS, the AppImage, the `.msi`, the workflows on GitHub, a real model server, an update over an older version, a screen with a scale other than 100%, a file dropped from another program, sound, a page in the small web window (there was no network).
