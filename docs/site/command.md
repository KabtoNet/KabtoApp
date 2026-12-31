# The kabto command

One small program for a terminal. It opens the app from your own computer, finds out why a model does not answer, connects programs, reads web pages for the app, and trains a small model on your text. It has no account and sends nothing anywhere, with one exception: `kabto web` asks a site for the page you want.

## Get it

One line installs it for you alone, without an administrator:

- **Windows, in PowerShell:** `irm https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.ps1 | iex`
- **Linux and macOS:** `curl -fsSL https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.sh | sh`

The script compares the file with its published SHA-256 sum and stops when they differ. When there is nothing to download, it says so and changes nothing.

With the source code you can make it yourself. You need Rust:

```
sh build.sh
cargo build --release
target/release/kabto open
```

To remove it, run the same script with one word more:

- **Windows, in PowerShell:** `$env:KABTO_UNINSTALL = 1; irm https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.ps1 | iex`
- **Linux and macOS:** `curl -fsSL https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.sh | sh -s -- --uninstall`

## The app, without a website

```
kabto open
```

It serves the app from a folder on your computer and opens your browser at `http://localhost:4680/app/`. Only this computer can open it. Keep the window open while you use Kabto, and stop it with Ctrl+C.

Two things are different from the public site:

- Ollama and Jan accept pages at localhost without any setting.
- Your chats belong to this address. The ones you made on the public site are not here. Settings in the app can export them there and import them here.

An online model, or a model that you download for the browser, still needs the internet.

## When a model does not answer

```
kabto doctor
```

It looks for Ollama, LM Studio, Jan and llama.cpp at their usual ports, and says for each one whether it runs, which version, how many models it has, and whether it answers web pages. Below each problem is the line to type. It also shows your graphics card when it is from NVIDIA, and whether the programs that extensions need are there. It changes nothing.

Does one of them have another port? Say it: `kabto doctor --ollama 11500`.

## Programs for extensions, and model servers

```
kabto bridge npx -y @modelcontextprotocol/server-filesystem ./notes
kabto bridge http://localhost:20128/v1
kabto bridge --config mcp.json
```

The first gives an address to one MCP program, the second to a model server that refuses web pages. The third reads the file with `mcpServers` that many other apps use, and starts every program in it:

```
{
  "mcpServers": {
    "notes": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:/Users/you/notes"] },
    "memory": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-memory"] }
  }
}
```

Each program gets its own address. The token is the same for all of them, and new each time. In the app, add them one by one under Extensions.

Used from the file: `command`, `args`, `env`, `cwd`, and `disabled` or `enabled`. Everything else is named when it starts, and not used. An entry with an address instead of a command goes into the app directly. With `--only notes` only that one starts.

These programs run with your own rights. Start only those you trust.

## Pages of the web

```
kabto web
```

A page in a browser may only read sites that allow it, and most do not. This command reads a public page for the app and gives back its title, its text and its links. Paste what it prints under Extensions, Web, Read more sites. [Web](web.md) says what the app does with it, and when it asks you.

It needs the program `curl`, and says so when it is missing. A table keeps its columns, a formula is given in LaTeX when the page has it, and old pages in the letters of central Europe, Greek, Turkish, Hebrew, Arabic, Cyrillic, the Baltic or Thai can be read. Old Chinese, Japanese and Korean encodings cannot yet.

It runs no scripts, sends no cookies, and stops after 3 MB or 25 seconds. Addresses on this computer and in your own network are refused, also behind another name or a redirect.

## A small model of your own

```
kabto train notes.txt
kabto write notes.kbt "One morning"
kabto teach notes.kbt "The capital of Kabto is" "a red helmet" --text notes.txt
kabto export notes.kbt
```

It learns to write like your text. [Teach](teach.md) says what to expect, and the app does the same in the browser. It chooses the size that fits the length of the text, stops when it begins to learn by heart, and keeps the weights that did best on a part of the text it never learned from. `--size` and `--steps` choose for yourself. On the same system, the same text and options give the same model, however many processor cores there are.

`kabto info` says what is in a model file. It reads any GGUF file too: name, license, number of weights and bits for each.

## Your model for other programs

```
kabto serve notes.kbt
```

It answers at `http://localhost:8410/v1` in the OpenAI format: the list of models, chat, and text to go on with, whole or piece by piece. In a program that asks for an address and a key, give this address and any key.

These are very small models: 0.2 to 2 million weights, about a thousand times fewer than a small chat model. They go on writing in the way of your text. They do not answer questions and do not follow instructions. In a chat, the model goes on from your last message and does not see the others.

Whoever can run programs on your computer can ask it, and it may repeat lines of the text it learned from. With a key, only programs that send it get an answer. Put it in a file, or in the variable `KABTO_KEY`:

```
kabto serve notes.kbt --key-file key.txt
```

`--key` and the key itself works too, but everyone on this computer can see it in the list of running programs. An empty key is refused: the server does not start without one by mistake.

## Who can call

`open`, `bridge`, `web` and `serve` listen on 127.0.0.1, so other devices cannot reach them. A web page gets an answer from `bridge`, `web` and `serve` only when it is Kabto or a page on this computer. For your own copy of the app, add `--page https://my.site`.

## What was tried

On Linux: all of it, with tests that are part of the source code. For Windows and macOS it is written, and not tried there yet. Ollama, LM Studio, Jan and llama.cpp were stand-ins that answer the way they do. `kabto web` read pages, good and hostile, from a server on the same computer, and no real site yet.
