# Contributing

Thank you for looking. Small changes are welcome as a pull request. For a large one, open an issue first and say what you want to change and why.

New here? [docs/GOOD_FIRST_ISSUES.md](../docs/GOOD_FIRST_ISSUES.md) has small first tasks, [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) says how the app is made, and [examples/](../docs/examples) shows how to add a model provider, a skill and an extension.

## Run it

You need Git, Python 3 and Node. We use Python 3.13 and Node 22. Rust only if you change `crates/`.

```sh
git clone https://github.com/KabtoNet/KabtoApp
cd KabtoApp
sh build.sh
python3 -m http.server 8080 --bind localhost --directory dist
```

Open http://localhost:8080/app/ in a browser. Stop the server with Ctrl+C.

**On macOS**, the first `git` or `python3` may offer to install Apple's command line tools. Say yes, then start again.

**On Windows**, use the terminal Git Bash, which comes with Git for Windows. Write `python` where it says `python3`, and type `export PYTHONUTF8=1` once in each terminal, so that Python reads our files as UTF-8. If the page stays empty, Windows gives Python a wrong type for `.js` files. Then use our own small server: copy `dist` to `run/kabto` and double-click `desktop/run/Start Kabto.cmd`.

These steps were tried on Linux. For macOS and Windows we only read them through. If one is wrong, tell us.

**Without a model:** `node docs/examples/provider/server.mjs` stands in for one. In the app, open **Models**, **Other service**, and paste `http://localhost:8099/v1`.

## Change something

Change a file in `app/`, run `sh build.sh`, reload the page. There is nothing else to compile.

Quicker, while you work: `python3 -m http.server 8081 --bind localhost --directory app`, then open http://localhost:8081/ and only reload. The search in the index of projects does not work this way, and `build.json` is reported as missing. Both are normal.

A local server does not send the headers of the real site. So Teach trains with one worker, and the page policy (CSP) is not active. The tests do have both.

## Before you send it

```sh
sh build.sh                       # stops when a file is missing
for t in tests/*_test.mjs; do node "$t" || break; done
node docs/examples/check.mjs
python3 desktop/check.py          # every new file is in the lists it has to be in
python3 tests/links.py            # every link of the site and the docs, after the build
```

The app in a real browser needs Playwright. Once:

```sh
python3 -m venv .venv
. .venv/bin/activate              # Windows, Git Bash: . .venv/Scripts/activate
pip install playwright==1.63.0    # the version our checks use
playwright install chromium       # on Linux, if it asks for libraries: playwright install --with-deps chromium
```

In every new terminal, the `activate` line again. Then:

```sh
python3 tests/app_test.py         # all of it, several minutes
python3 tests/app_test.py library # only the tests with "library" in their name
python3 docs/examples/check_app.py
```

Pictures of what the tests saw are in `tests/shots/`. Do not add `.venv` to your commit.

**Changed `crates/`?** Then you need [Rust](https://rustup.rs), a current stable version:

```sh
cargo build --release             # the command is target/release/kabto
cargo test --release
python3 tests/bridge_test.py
rustup target add wasm32-unknown-unknown    # once
sh crates/engine/build.sh         # only for crates/engine: makes app/engine/kabto.wasm, add it to your commit
```

`wasm-opt`, from Binaryen, makes that file smaller. The script uses it when it is there.

**Changed a page of the docs?** They are in `docs/site/`. Run `python3 site/build_docs.py` and add the pages it writes to `site/docs/`. It stops at a broken link.

## Common changes

- **A model provider:** one line, and an answer in a real browser. [docs/examples/provider](../docs/examples/provider/README.md)
- **A built-in skill:** one folder in `skills/`. It has to help with one task that many people have. [skills/README.md](../skills/README.md) shows how in ten minutes.
- **An extension:** a server of your own, nothing to change here. [docs/examples/mcp-extension](../docs/examples/mcp-extension/README.md)
- **A 3D thing.** One entry in `app/js/things3d.js`: its words, its color, its shapes. Look at it with `python3 tests/look3d.py out.png "your thing"` (needs Playwright, and `pip install pillow`).
- **An open model.** One line in `app/js/open-models.js`: its name in the library of Ollama, the memory it needs, its license as its maker states it.
- **A project in the index.** `site/projects.json`, with its license as its own repository states it.
- **A text of the app.** They are in `app/js/words.js`, in short and plain English. A new sentence shows in English in every language until it is translated.
- **A translation.** One file for each language in `app/js/lang/`, with the same tree as `words.js`, and one in `app/js/lang/reports/` with the tree of `report-words.js`. Run `node tests/lang_test.mjs`, then choose the language beside Settings and read it on the screen. Say in the pull request whether you speak it natively.
- **A new file of the app.** Its name goes in the lists of `build.sh` and `app/sw.js`. A language is different: `build.sh` and `LANGS` in `words.js` name it, and `sw.js` keeps it when it is first used.

## House rules

- No framework, and no new library without a strong reason.
- Text from people, models, tools and pages enters the page as text, never as HTML.
- Say what does not work. A claim in the README needs a check behind it.
- Nothing leaves the device unless the screen says so first.
- A fact about the outside world, such as an address, a price or a license, needs a source in the pull request.

## You do not write code?

You can still help. Try the app on your phone or with your model, and [tell us](https://github.com/KabtoNet/KabtoApp/issues) what happened. We have not tested it on real phones, and only with a few models. A sentence that is hard to understand is a bug too.

Be kind: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Working with a coding agent? It reads [AGENTS.md](../AGENTS.md).

By contributing you agree that your work is published under the MIT license.
