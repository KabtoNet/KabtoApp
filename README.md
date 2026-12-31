<p align="center">
  <a href="https://www.kabto.cloud"><img src="docs/images/banner.webp" alt="Kabto. Open models. Your skills. One app." width="100%"></a>
</p>

<p align="center">
  <b>Kabto is a free app for open AI models. It runs in your browser or on your computer. No account.</b>
</p>

<p align="center">
  <a href="https://www.kabto.cloud/app/"><b>Try it in your browser</b></a> ·
  <a href="https://www.kabto.cloud/download">Download</a> ·
  <a href="https://www.kabto.cloud/docs/">Docs</a> ·
  <a href="#install">Install</a> ·
  <a href="docs/learn">Course</a> ·
  <a href="https://x.com/KabtoAI">X</a> ·
  <a href="https://t.me/KabtoAI">Telegram</a>
</p>

<p align="center">
  <b><a href="https://www.kabto.cloud/token">$KABTO</a> on X Layer:</b> <code>0xa965a7468286dd7914bb5068f7092a973ca17777</code>
</p>

<p align="center">
  <a href="https://github.com/KabtoNet/KabtoApp/actions/workflows/check.yml"><img src="https://github.com/KabtoNet/KabtoApp/actions/workflows/check.yml/badge.svg" alt="Checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-f3f0ec" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/engine-Rust-f3f0ec" alt="Engine written in Rust">
</p>

![The Kabto app: a question about a lease, the answer with a number that opens the passage, and the menu with Launch and the choice of language](docs/images/app.webp)

*A question about a document. The answer in this picture is an example that we wrote, in place of a model.*

Choose a model, give it skills, connect extensions, and ask about your own files. Make games and 3D scenes from a sentence, and a very small AI from your own text.

## See it

### Say it, and play it

| | |
| --- | --- |
| ![A kart race on the beach](docs/images/game-karts.webp) | ![A penguin runs through the snow and dodges bears](docs/images/game-run.webp) |
| *a kart race on the beach* | *a penguin runs through the snow and dodges bears* |
| ![A spaceship fights ufos](docs/images/game-space.webp) | ![A mouse steals cheese in a maze guarded by cats](docs/images/game-maze.webp) |
| *a spaceship fights ufos with a dragon boss* | *a mouse steals cheese in a maze guarded by cats* |

Built and drawn by Kabto on your device, in about a second, without a model.

### Say it, and see it

| | |
| --- | --- |
| ![An astronaut riding a horse on the moon](docs/images/3d-moon.webp) | ![A lion with a crown, a pig and a penguin on the grass](docs/images/3d-farm.webp) |
| *an astronaut riding a horse on the moon* | *a lion with a crown on the grass and a pig and a penguin with a scarf* |
| ![A cat with sunglasses on a red sofa](docs/images/3d-cat.webp) | ![A samurai holding a sword next to a gate at sunset](docs/images/3d-samurai.webp) |
| *a cat with sunglasses on a red sofa* | *a samurai holding a sword next to a gate at sunset* |
| ![A house in the snow with a pine tree and a snowman](docs/images/3d-house.webp) | ![A dragon on a castle at sunset](docs/images/3d-dragon.webp) |
| *a house in the snow with a pine tree and a snowman* | *a dragon on a castle at sunset* |

No model is asked: Kabto reads the words and builds the shapes, on your device. When it does not know a word it says so, and a model you connected can build the thing instead.

### Watch an AI learn

![The Teach page: how wrong the model is, going down, and a story it wrote](docs/images/teach.webp)

A real training run in a browser tab, with our own engine. The result is one GGUF file for Ollama, Jan, LM Studio or llama.cpp. It is a very small model: it learns to write like your text and knows nothing else.

### Prepare a token

![The Launch page: a conversation on the left, the form filling up on the right](docs/images/launch.webp)

*An invented token. Kabto prepares it, the launchpad makes it, and your own wallet signs. No real token was made with it yet.*

## Features

| | |
| --- | --- |
| **Models** | Open models run inside your browser, with nothing to install. Some can look at a picture. Or connect Ollama, Jan or LM Studio on your computer, or an online service that speaks the OpenAI format. |
| **[Chat](docs/site/chat.md)** | Every new answer keeps the one before. Branch a chat, write the next message early, go on with a summary when a chat gets long, or start one that is not saved. Bring the text of your chats from ChatGPT or Claude. |
| **[Agent](docs/site/agent.md)** | A task in several steps. You check the plan first, watch each step, and can stop at any time. Not yet tried with real models. |
| **Files** | Ask about a PDF, Word, Excel, PowerPoint, EPUB or text file. It is read on your device, and the answer links to the passage it comes from. |
| **[Tables](docs/site/tables.md)** | Attach a CSV or Excel file and ask for a total, an average or a top 5. Kabto works out the number on the real cells, shows which rows it used, and says what it left out. Not yet tried with real models. |
| **[Library](docs/site/library.md)** | Documents that stay in your browser, for any chat. The answer carries numbers, and each one opens the passage. When nothing fits, Kabto says so. |
| **Skills** | Instructions for one kind of task, in the open `SKILL.md` format. 31 are built in, in six groups, and [anyone can add one](skills/README.md). Write your own, or import one from a file or from GitHub: Kabto shows what it asks for and warns about known tricks. |
| **Create** | A picture or a video from one sentence, by an open model at a service, with your own Hugging Face token. It costs money there. Tried only with stand-ins for the services. |
| **Extensions** | Tools the model can use: a calculator, dates, units, a text counter and a table calculator on your device, 13 programs to add from a list, or any MCP server. Kabto shows every call to a server you added, with the exact data, and waits for your yes. |
| **Seal** | Sign what you make, with signatures that a quantum computer is not expected to break. Anyone can check who made it and that nothing changed. [X Layer](docs/site/seal.md) checks it too, and can keep the time. |
| **[Launch](docs/site/launch.md)** | Prepare a token in a conversation. Kabto asks for what a launchpad needs and hands it to Xeno (X Layer) or Pump.fun (Solana), where your own wallet signs. No real token was made with it yet. |
| **Games** | A sentence becomes a game you can play a second later: fights, mazes, platforms, races, flights, towers. The next one changes it. Share a link, or one HTML file. |
| **3D** | A sentence becomes a scene. The next one changes it. Save a picture, a film, a GLB, or an STL for a 3D printer. |
| **Teach** | Correct an answer, and the correction comes back with the next similar question. Or train a very small model on your own text, and open it in Ollama. |
| **Web** | A tiny browser, in a small window beside the chat. |
| **Index** | 1,277 open AI projects, each with its license in plain words. |
| **Languages** | English, Chinese, Spanish, Portuguese, French, Japanese, Russian and German. English is the original, the others are machine translations. |

### Open models, from every maker

Qwen, DeepSeek, GLM, Kimi, MiniMax, MiMo, Hy, ERNIE, Step, Gemma, gpt-oss, Mistral, Llama, Nemotron, Granite, OLMo. The app says which of them fit your computer, how much memory they need and under which license, and gives you the line to paste.

## Where your messages go

With a model in your browser, or an app on your computer, your messages stay on your device. With an online service, they go to that service, and the app says which one before you start. Some parts you turn on yourself use the network too, such as Web and extensions: [the full list](docs/ARCHITECTURE.md#where-data-goes). There is no Kabto account and no Kabto server that receives your chats.

## How it is checked

Most of these run on every push. Models, wallets and outside services are replaced by stand-ins.

| What | What the tests do |
| --- | --- |
| The app | 83 runs in Chromium: chat, versions, files, the library, the Agent, Web, extensions and their approvals, keys that stay home, games, 3D, Teach, Seal, Launch, broken and hostile input |
| The logic | [Tests in Node](tests) for the answer loop, the Agent, extensions, skills, the library, games, 3D, Teach, Seal, security and Launch |
| Translations | Every sentence in another language exists in English too, and keeps its addresses and code |
| The search | 82 questions with one right passage, in 18 documents among 72 others, all written by us: it comes first for 91%, among the first five for 98% |
| The engine | `cargo test`: tokenizer, training, gradients against measured slopes, model files, closed 3D meshes |
| Tokenizer | [A proof](crates/engine/proofs), written for the checker of Rattle: encoding and decoding any text gives back the same bytes |
| Model files | A model trained here and opened in llama.cpp writes the same text (checked by hand for 0.2) |
| The command | 48 checks of open, doctor, serve, training and damaged files, on Linux |
| The bridge | 30 checks with a real MCP conversation and a model server, wrong pages and wrong tokens included |
| Seal | [66 checks](contracts) of the contract in a real EVM with real keys, run by hand. The two checks built into X Layer were stand-ins there. No outside audit |
| Examples | Each one is connected to the app and used |
| Other browsers | Chat, files, 3D and training in Firefox on every push, in WebKit by hand (Linux) |
| The live site | [A robot](.github/workflows/live.yml) opens it when started by hand: pages, security headers, start, engine |
| Every Monday | [Known holes](.github/workflows/security.yml) in Rust packages and our code, and the sums of the bundled libraries |

[CONTRIBUTING.md](.github/CONTRIBUTING.md) says how to run them.

### Measured

| | |
| --- | --- |
| 3D, first picture, Chrome engine on Windows, RTX 4060 | about 4 seconds the first time, then at once |
| Training in the browser, 0.65 million weights, 8 workers of a 12-thread PC | 200 steps of 12 lines in about 70 seconds |
| The same in the terminal, two processor cores | 120 steps in 26 seconds |

## What it does not do yet

- It has not been tested on real phones, and most models have never been tried with it. Our tests use stand-ins for models.
- The Agent has not been tried with real models.
- The translations are by a machine. No native speaker has checked them, and some sentences are still in English.
- 3D reads English only. Games read English and French. In a chat, *Launch* orders are understood in English and French.
- The library compares words, not meaning, and wants the question in the language of the document.
- The models that run in the browser are small: expect mistakes. The two newest ones, which see pictures and use extensions, have not been tried on many computers yet.
- Teach makes a new, very small model. It does not train the larger ones you chat with.
- The desktop builds are not signed, and they have not been tested on every system. In the Linux window the built-in models do not run and films cannot be made: use Ollama, Jan or LM Studio there, or the browser.

The [roadmap](https://www.kabto.cloud/docs/roadmap) says what works, what needs more testing and what does not exist.

## Install

**The app.** Nothing to install: [open it in your browser](https://www.kabto.cloud/app/). In its own window:

| | |
| --- | --- |
| **Windows** 10 or 11 | [`.exe`](https://github.com/KabtoNet/KabtoApp/releases/latest/download/Kabto-windows-x64-setup.exe) |
| **macOS**, Apple silicon and Intel | [`.dmg`](https://github.com/KabtoNet/KabtoApp/releases/latest/download/Kabto-macos-universal.dmg) |
| **Linux** | [`.AppImage`](https://github.com/KabtoNet/KabtoApp/releases/latest/download/Kabto-linux-x64.AppImage) or [`.deb`](https://github.com/KabtoNet/KabtoApp/releases/latest/download/Kabto-linux-x64.deb) |

All of them are on the [release page](https://github.com/KabtoNet/KabtoApp/releases/latest) and on [kabto.cloud](https://www.kabto.cloud/download). They are not signed: your system warns the first time.

**The command**, to train your own small model in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.sh | sh     # Linux, macOS
irm https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.ps1 | iex          # Windows, PowerShell
```

The command is new in version 0.2. If the latest release does not have it yet, build it: `cargo build --release` makes `target/release/kabto`.

Both lines compare the file with its published SHA-256 sum and put one file in your own folder. No administrator.

```console
$ kabto train notes.txt
0.72 million weights, 1024 pieces of words, 2 threads
██████████████████████████████ 100%  on your text 3.43  on a part it never saw 4.05

$ kabto teach notes.kbt "The capital of Kabto is" "a red helmet" --text notes.txt
Practiced 4 times. Now it says:
The capital of Kabto is a red helmet

$ kabto export notes.kbt        # one file for Ollama, Jan, LM Studio and llama.cpp
```

```console
$ kabto bridge npx -y @modelcontextprotocol/server-filesystem ./notes    # an MCP program, for the app
$ kabto bridge http://localhost:20128/v1                                  # a model server, for the app
```

`kabto open` runs the app from your own computer. `kabto doctor` says why a model does not answer. `kabto serve notes.kbt` gives your small model to other programs. [All commands](docs/site/command.md).

The [bridge](docs/site/works-with.md) answers only Kabto, only on your computer.

New to this? [`docs/learn/`](docs/learn) explains in four short lessons how a small AI learns, with the code that does it.

## Build it

The site and the app need Git, `sh` and Python 3. There is no package to install. On Windows, use Git Bash.

```sh
git clone https://github.com/KabtoNet/KabtoApp
cd KabtoApp
sh build.sh
python3 -m http.server 8080 --bind localhost --directory dist    # then open http://localhost:8080/app/
```

No model at hand? `node docs/examples/provider/server.mjs` stands in for one. The engine and the command need Rust: `cargo build --release` makes `target/release/kabto`. The desktop window: [desktop/README.md](desktop/README.md). On Windows without Python, copy `dist` to `run/kabto` and start `desktop/run/Start Kabto.cmd`.

[CONTRIBUTING.md](.github/CONTRIBUTING.md) goes on from here: the tests, and what is different on Windows and macOS.

## How it is built

```mermaid
flowchart LR
  app[app/<br/>plain JavaScript] --> browser[Model in the browser]
  app --> server[Model server on your computer or online]
  app --> engine[crates/engine<br/>Rust, as WebAssembly]
  cli[crates/cli<br/>the kabto command] --> engine
  app -->|after a yes| mcp[MCP server you added]
```

| Folder | What is in it |
| --- | --- |
| [`app/`](app) | The app. Plain JavaScript, no framework |
| [`crates/engine`](crates/engine) | The engine, in Rust, without any dependency: tokenizer, transformer, training, model files, 3D meshes. 185 KB in the browser |
| [`crates/cli`](crates/cli) | The `kabto` command |
| [`desktop/`](desktop) | The window for Windows, macOS and Linux (Tauri, Rust) |
| [`site/`](site), [`docs/`](docs) | The site, the docs and the index |
| [`docs/examples/`](docs/examples) | A model provider, a skill and an extension that work, to start from |
| [`docs/learn/`](docs/learn) | How a small AI learns, in four lessons |
| [`contracts/`](contracts) | The contract of Seal for X Layer, and its tests |
| [`crates/engine/proofs/`](crates/engine/proofs) | A proof that the tokenizer loses nothing |
| [`tests/`](tests) | The app in a real browser, against local stand-ins |

Three libraries are in `app/vendor`, with their licenses and sums: [pdf.js](https://github.com/mozilla/pdf.js), which reads a PDF you add, [transformers.js](https://github.com/huggingface/transformers.js) with ONNX Runtime, which runs the chat models in the browser, and the post-quantum signatures for Seal. The first two are unchanged, the third was put in one file: [app/vendor/README.md](app/vendor/README.md).

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) says where things are, where your data goes, and why there is no framework.

## Contributing

[CONTRIBUTING.md](.github/CONTRIBUTING.md) says how to run, change and test it. There are [small first tasks](docs/GOOD_FIRST_ISSUES.md), and some need no code: check a translation in your own language, or try the app on your phone. Found a security problem? [SECURITY.md](.github/SECURITY.md).

## Thanks

The index starts from [Awesome Open Source AI](https://github.com/tonyzedginidze/awesome-opensource-ai) (CC0). Typeface: Geist (OFL). Project names belong to their owners; being listed is not an endorsement. Kabto is not affiliated with OKX or X Layer. MIT license.
