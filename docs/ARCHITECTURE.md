# How the app is made

Kabto is a web page. There is no server of ours behind it: the page talks to the model you choose, and to nothing else unless you add it. To run and change it, see [CONTRIBUTING.md](../.github/CONTRIBUTING.md). This page says where things are and why. It was compared with the code on 30 December 2026. If you find a difference, the code is right and this page needs a fix.

```mermaid
flowchart LR
  subgraph device[Your device]
    views[Views<br/>main.js, *-view.js] --> store[(Store<br/>store.js)]
    views --> loop[Answer loop<br/>main.js]
    loop --> llm[Model client<br/>llm.js]
    loop --> tools[Tools<br/>extensions.js]
    loop --> library[(Library<br/>library-worker.js)]
    llm --> local[Model in this browser<br/>browser-worker.js]
    views --> engine[Engine in Rust<br/>engine-worker.js]
  end
  llm -->|messages| server[Model server<br/>on this computer or online]
  tools -->|one call, after a yes| mcp[MCP server you added]
  local -.->|download, once| hf[huggingface.co]
```

## The folders

| Place | What it is |
| --- | --- |
| `app/index.html` | The page. One empty `<section>` for each part of the app |
| `app/js/start.js` | The first file. Starts `main.js`, and says so when a file did not arrive |
| `app/js/look.js` | A plain script in the head: colors and text size before the first picture, and the browser's offer to install |
| `app/js/main.js` | The chat, the answer loop, and which part is open |
| `app/js/settings-view.js` | The Settings view. `main.js` gives it export, import and delete |
| `app/js/nearby.js` | Looks for Ollama, LM Studio and Jan on this computer, only after a click |
| `app/js/*-view.js` | One file for each other part. `models.js` draws Models |
| `app/js/ui.js` | Small building blocks: `el()`, `button()`, `field()`, a sheet, a menu, a toast |
| `app/js/words.js` | The sentences of the app, in English |
| `app/js/lang/*.js` | The other languages. In `reports/` the sentences of reports |
| `app/js/launch.js`, `launch-view.js` | Launch: the rules of a token launch, and its page, which also stands inside a chat |
| `app/js/create.js`, `create-view.js` | Create: a picture or a video through a provider of Hugging Face, and its page |
| `app/js/wallet.js` | The only file that speaks to a wallet |
| `crates/engine` | The engine in Rust. `crates/cli` is the `kabto` command around it |
| `desktop/` | A Tauri window around `app/`. The page can call nothing in it |
| `site/` | The home page and the docs, plain files too |

## Views

A view is a function that puts nodes into its section. `el('p', { textContent: text })` makes a node, and there is nothing between that and the browser. Text from people, models, tools and files only enters as text nodes. `markdown.js` builds nodes too: it never parses HTML.

Main parts load at the start. Agent, Library, Projects, Skills, 3D, Games, Teach, Launch, Seal and Web are loaded with `import()` when someone opens them: see `DRAW` in `main.js`. The views do not import `main.js`. What they need from it is in the object `app` in `ui.js`.

The address says what is open: `#v=models` for a part, `#c=<id>` for a chat. A temporary chat has no address.

## Reports that are compared

`chain.js` keeps the bare numbers of a token report beside its sentences. When a token is read again, `reportsOf()` in `store.js` finds the older reports in the chats and `lastBefore()` in `token-changes.js` takes the newest from an earlier block. A small copy of it is kept as `before` on the new message, so the comparison stays when the older chat is deleted. Nothing runs in the background.

## The words of a report

The readers (`chain.js`, `xlayer-read.js`, `coin.js`) save codes: `['owner.is', '0x…']` is a sentence with something in it. `report-words.js` holds the English sentences and makes the text that is kept beside the codes. That text is what a model gets, what Seal seals and what an older Kabto shows. In another language the screen says the codes with `app/js/lang/reports/`, loaded with the first report. A report without codes is shown as it was saved. `holders.js`, `flows.js` and `token-changes.js` keep numbers and make their sentences when they are shown. `tests/report_words_test.mjs` holds the English text to the letter.

## Languages

`words.js` holds the English sentences as one tree, `W`. A file in `app/js/lang/` has the same tree with the sentences it knows. At the start, `speak()` puts them over the English ones. What is missing, or has another shape, stays English. Only the file of the chosen language is loaded, and changing the language opens the page again. `tests/lang_test.mjs` checks the shape.

## Launch

`launch.js` has no page: the launchpads, the rules for each field, what a sentence says about them, and what a model may fill in. `launch-view.js` is the page. A model can fill in words, never a wallet address or a share. The token is made on the site of the launchpad. A wallet is only asked for its address.

## Store: what is kept, and where

Everything is in the browser. Reading checks every field, because an old version or another tab may have written it.

| What | Where |
| --- | --- |
| Chats | IndexedDB `kabto`: `chats` holds them whole, `heads` holds the rows of the list. Both are written in one transaction |
| Documents of the library | IndexedDB `kabto-library`, used only by `library-worker.js` |
| The models made in Teach, with their texts | IndexedDB `kabto-brain` |
| The keys of Seal | IndexedDB `kabto-maker` |
| Models that run in the browser | The private file system of the browser, folder `kabto-models` |
| Settings, skills, addresses of extensions, corrections, notes of Memory, games, launches, the language | `localStorage`, names that begin with `kabto.` |
| Keys and tokens of services | `sessionStorage`: this tab only. Each is tied to the address it was given for, and dropped when that changes |

When the browser refuses to write a chat, it stays in memory, is tried again with the next one, and the app says so. A message of a kind that this version does not know, written by a newer one, is kept aside in the chat (`unknown`) and comes back when it is known. New fields on a chat or a message stay with it in `later`, in the same way: a new field needs its name in `CHAT` or `MESSAGE` in `store.js`, or it is taken for one of a newer version. After the first saved chat the browser is asked not to clear the site, except Firefox, which would show a question. **Export everything** (`copy.js`) writes one JSON file without keys, piece by piece, and `read-parts.js` reads it one chat at a time, so the file can be longer than the longest text of a browser. It is read once to its end before anything is written. Downloaded models and the keys of Seal are not in it. The app does not encrypt what it keeps, except the keys of Seal.

## Providers

A provider is a place where a model runs. `TABLE` in `providers.js` lists them: the browser itself, Jan, Ollama, LM Studio, OpenRouter, Hugging Face, services we know by address but have not confirmed, and any other address. All but the first speak the same format, the one of OpenAI: a list at `/models` and a stream from `/chat/completions`. So a new one is one line, not new code: [docs/examples/provider](examples/provider/README.md).

`llm.js` does the parts that differ between servers: pieces of tool calls that arrive in several ways, reasoning that must not be shown, errors in many wordings, and silence. It throws an `LlmError` with a `kind`, and `words.js` has a sentence for each kind. Requests never follow a redirect, so a key cannot travel to another address.

The model in the browser runs in `browser-worker.js`, with transformers.js and ONNX Runtime from `app/vendor`. `browser.js` starts it and gives it one job at a time.

## The answer loop

`answer()` in `main.js`, for one question:

1. Turned-on extensions are connected. One that is down does not stop the question.
2. `recall()` looks for corrections of similar questions. `memory.chosen()` adds the notes of Memory that fit in what is left of a quarter of the room, those that share words with the question first; not in a temporary chat. The answer keeps how many (`remembered`, at most 9). The Agent reads them too, with its task as the question, at each turn.
3. With a library or files, `passages.js` finds the passages that fit. When the library has nothing that fits, it stops here and no model is asked.
4. `fitMessages()` in `llm.js` puts the request together: the rules, what the person wrote about themselves, the skill, the corrections and the notes, then as many messages as fit, from the newest back. It says how many did not fit. A summary stands for everything before it.
5. `converse()` streams the answer. The text is drawn as it comes, after `tidy()` in `answers.js` took out what the model should have kept for itself. `loopAt()` finds an answer that goes round in a circle, and `speak()` stops it.
6. If the model asks for tools, each call runs, its result goes in the chat, and the loop goes back to step 4. At most 6 rounds and 8 calls for one question.
7. If the server says that the chat is too long, the room for this model is made smaller and step 4 runs again.

`work()` around it takes care of Stop, errors and saving. The question is saved before the answer starts. One answer is written at a time, also when another chat is open: the next ones wait in `later`.

What depends on the size of the model is in `answers.js`: `tierOf()` reads the size from the name, `rules()` gives short instructions to small models and fuller ones to large ones, `languageFor()` finds the language to name, `sampling()` how freely the model may choose its words. `tests/answers_test.mjs` tries the code with bad answers that were written for it. `tests/answers_bench.mjs` asks a real model.

A chat can belong to a project: `project` on it is an id. `projects.js` adds the instructions and the files of the project to each question, `projects-view.js` is the page. `store.js` keeps a project in two records, so that the list never reads the text of its files.

An answer has versions: `alts` on a message holds the other ones, with everything that followed them. See `setAside()` and `showVersion()`.

## Tools

`extensions.js` has two built-in tools and speaks MCP over HTTP to servers that the person added. For those, `describeCall()` gives the exact data, the screen shows it, and `runCall()` refuses to run anything that `approve()` was not called for. "Allow for this chat" ends when the server changes the tool. What comes back is marked as data, not instructions, before the model reads it. That helps and is no guarantee.

A program on the computer has no address. `kabto bridge` (`crates/cli/src/bridge.rs`) gives it one, for this computer and for Kabto only. An example of a server: [docs/examples/mcp-extension](examples/mcp-extension/README.md).

A call that is nearly right is put right by `mend()` in `read-calls.js`, from the description of the tool: another way to write its name, a number as text, a call inside a call. Only for the built-in tools a field under another name is taken for the only one there is. What is still missing is told to the model with an example. The card of the call shows the data after that, and that is what the person says yes to.

## The Agent

`agent.js` is the loop, `agent-view.js` the page. A model gets one step at a time. `agent-check.js` holds its answers against the task, the files and what the tools said. A step that was only announced, a named tool that nobody called, and a number or a link that stands nowhere go back to the model once. What stays is shown to the person. These are plain rules: a number that is found can still stand in the wrong sentence. With `ASK:` a model can ask the person, at most twice for one task. `tests/agent_bench.mjs` runs the loop against stand-ins, not against a real model.

## Library and files

`read-files.js` takes the text out of a file on the page. It is loaded with the first file. `library-worker.js` keeps it, cuts it into passages, makes an index of words and searches it, away from the page. The search is in `passages.js`: it counts words (BM25) and asks no model. It knows forms of a word, not other words for the same thing. When it finds little, or no document is in the language of the question, `search-words.js` asks the chosen model for a few search words. The model gets the question and the names of the languages. `tests/library_test.mjs` measures both, the second with words written by hand in the place of a model.

A PDF without text is a scan. `scans.js` draws a few of its pages as pictures, after a yes.

`import-chats.js` reads the `.zip` of ChatGPT and Claude, `import-view.js` puts its chats, pictures and files into the store and says what is missing. A picture is known by its first bytes, not by its name, and is drawn again before it is kept.

Files attached to a message go through the same search and are saved with the chat.

`library-chat.js` turns the numbers in an answer into buttons. A number comes from the model, or is added when most words of a sentence stand in one passage. A number that belongs to no passage is removed.

## Web

`web-tools.js` holds the tools of the extension Web and decides when a call must be asked about. `web-read.js` reads: Wikipedia and Open-Meteo through their public interfaces, a page by itself where the site allows it, and everything else through `kabto web` (`crates/cli/src/web.rs`). Whatever the way, a page becomes plain text with simple marks for headings, items and tables. `web-panel.js` draws that text with `textContent`. The pages are in `chat.pages`, and an answer names its passages by number, as with the library.

`kabto web` looks a name up, refuses it when one of its addresses is not public, and tells curl to use exactly the address it checked. It does the same again for each redirect.

## The engine in Rust

`crates/engine` has no dependency. It is a tokenizer, a very small Llama with training, GGUF files, and the mesh of 3D scenes. The app uses it for Teach, for 3D files and for games, not for chat. `crates/engine/src/web.rs` is the list of functions the page can call. `engine-worker.js` calls them.

Several workers train one model through shared memory. That exists only when the page comes with two headers (`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`). They are in `vercel.json`. Without them, as with `python3 -m http.server`, one worker does it all, slower.

`app/engine/kabto.wasm` is the compiled engine. It is in the repository, so nobody needs Rust to work on the app.

## Service worker

`app/sw.js` keeps the files of the app, so that it opens without a network. It asks the network first and uses its copy only when that fails, so it never hides a new version. When `build.json` names the very build that the copy was made from, the whole visit uses the copy: one question instead of forty. It touches only the files in its list and `vendor/`, on our own address, and no request to a model. If one file of the list is missing, it does not install.

## Build

`sh build.sh` copies `site/` and `app/` into `dist/`. Nothing is compiled or made smaller: what you read is what runs. It then checks that every file named in a page, a style, a module or `sw.js` is there, looks for things that look like a key, and writes the build id. When something is wrong, the old `dist/` stays.

A new file of the app goes in three places, and the checks tell you when one is missing: the list in `build.sh`, the list in `app/sw.js`, and, when the start needs it, a `modulepreload` line in `app/index.html` (`python3 desktop/check.py`).

## Where data goes

| Where | When | What |
| --- | --- | --- |
| The model you chose | In Launch, with what you write | Your message, the form and what was said before |
| The model you chose | With every question | The messages that fit, with the skill, the passages, your corrections that match, notes of Memory (those that share a word with the question first, then the newest, 1,200 characters at most), and what you wrote about yourself |
| The same model | When the library finds little for your question | The question and the names of the languages of the documents |
| The model you chose | With your question, after you chose pages of a scan | Up to four pages as pictures |
| The same model | When you press "Let the model build it" in 3D or Games | Your sentence |
| A server you added as an extension | When it connects, and when you allow a call | Its token, and the data you were shown |
| huggingface.co | When you download a model | Which model. No message |
| openrouter.ai | When you connect it | The sign-in, and the list of models |
| raw.githubusercontent.com | When you import a skill by its address | Which file |
| A public X Layer server | When you or the Agent read a token, its trades or its holders, or a seal is checked or recorded | The address or the transaction, or the prints of a seal |
| A public X Layer server | When you connect a wallet in Launch for X Layer | The address of the wallet, to read its OKB |
| The page you open, Wikipedia, or duckduckgo.com | When you use the Web part | The address, or the words you search for |
| A site, Wikipedia, Open-Meteo or raw.githubusercontent.com | When the extension Web is on and you allow it | The address you were shown |
| `kabto web` on this computer | The same, when you connected it | The address, and its token |
| The address of the app | When it opens, and now and then | Its own files, and the build id |

The page policy in `vercel.json` allows calls to `https:` addresses and to this computer, because people bring their own servers. It allows no script, style or font from elsewhere, and no inline script. There is no analytics.

## Why no framework

- **Anyone can read it.** What is in the repository is what the browser runs. A change is: edit, build in a few seconds, reload.
- **Less to trust.** The app handles keys and private chats. There is no package to install for it, and so no package that can change under us. Three libraries are in `app/vendor`, with their sums, for work we could not do well ourselves: models, PDF, and post-quantum signatures.
- **It lasts.** There is no version of a framework to move away from.

It has a price. Every view draws and redraws its own nodes, and has to keep the focus and the scroll position itself. `main.js` is long. We think that is worth it for an app of this size.

## What is not tested

The tests run in Chromium on Linux, with stand-ins for models and servers, and a part of them in Firefox. Nothing here has been tested on real phones. The files for Windows and macOS are built on GitHub, which only looks whether the window starts. Most models have never been tried.
