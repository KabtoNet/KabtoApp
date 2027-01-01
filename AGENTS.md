# For coding agents

Kabto is a free app for open AI models. Plain JavaScript in `app/`, a Rust engine in `crates/`, a static site in `site/`. README.md says what it does, docs/ARCHITECTURE.md how it is made, docs/examples/ how to add a provider, a skill and an extension.

## Commands

```sh
sh build.sh                              # makes dist/, stops when a file is missing
for t in tests/*_test.mjs; do node "$t" || break; done
node tests/lang_missing.mjs                   # sentences that a language does not have yet; with fr: each of them
node docs/examples/check.mjs                  # providers are complete, the examples work with the app
node docs/examples/provider/server.mjs        # a stand-in for a model server: http://localhost:8099/v1
python3 desktop/check.py                 # every file of the app is in the lists it has to be in
python3 tests/app_test.py                # the app in Chromium; needs Playwright and a build. With a word: only those tests
python3 tests/speed_test.py              # slow network, slow processor, large chats, two tabs, a server that misbehaves
python3 tests/access_test.py             # every screen at five sizes: names, touch targets, contrast, keyboard
node tests/answers_bench.mjs             # 40 questions to a real model on your computer, old and new instructions side by side
node tests/agent_bench.mjs                # the Agent against stand-ins with the mistakes of small models: what becomes of each
cargo build --release && cargo test --release
python3 tests/bridge_test.py             # the bridge, after cargo build
python3 tests/web_test.py                # kabto web, after cargo build --release and sh build.sh
python3 tests/command_test.py            # open, doctor, serve, train and damaged files; install_test.py and run_test.py for the scripts
cargo run --release -p kabto-engine --example speed   # before and after a change of the engine: the same sum is the same result
python3 site/build_docs.py               # docs/site/*.md become site/docs/*.html; header and footer of the other pages too
python3 site/shots.py                    # the pictures of the app on the site, after a build; needs Playwright and Pillow
python3 site/repeat_shot.py folder        # the picture of an answer that others can check; needs a small real model, see the file
python3 tests/links.py                   # every link of the site and the docs in dist/, no network
python3 tests/site_test.py               # the site in Chromium, after a build
node tools/burns.mjs                     # site/burns.json from X Layer: written only when the burns add up. --check looks at the file that is there
```

## Rules

- No framework and no new dependency. The engine has none.
- Text from people, models, tools and files enters the page with `textContent`, never `innerHTML`.
- Every sentence the app shows is in `app/js/words.js`, those of reports in `app/js/report-words.js`: short, plain English.
- A new file of the app goes in the lists of `build.sh` and `app/sw.js`. If the start needs it, `app/index.html` names it too (`modulepreload`). Raise `VERSION` in `app/sw.js` when files change.
- Nothing leaves the device unless the screen says so first. Keys stay in the tab and never in an export or a log.
- The app never holds the key of a wallet and never asks for one. One file, `app/js/wallet.js`, may ask the person's own wallet for a transaction: only for Seal, only without money. Launch asks a wallet for its address and nothing else: the token is made on the site of the launchpad.
- Changed `contracts/KabtoSeal.sol`? Its address changes with it: see contracts/README.md.
- A claim in the README or the docs needs a check behind it. Say what was not tested.
- Changed `crates/engine`? Run `sh crates/engine/build.sh` and add the new `app/engine/kabto.wasm`.
