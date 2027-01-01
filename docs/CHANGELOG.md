# Changelog

## 0.9.0

- **Kabto Market, before it opens.** One sentence, "I need my AI to ...", and the skill that fits. See the same request with and without it, read the whole text, and use it for yourself for nothing. Eight skills by Kabto are there to try. Licences for work, paid to the maker on X Layer, open when the contract is there.
- **Seal in one step.** The first visit shows how it works in three steps. Your words come first, and one button seals them, with no password.
- **Your name on your seals.** If you want: the wallet that records a seal burns 100,000 $KABTO, and links to its seals show the name that your key signed. It always says that nobody checked the name. Kabto keeps the burn the moment it is sent, so you are never asked to burn twice.
- **Seal this work.** The Agent can seal a whole task: what was asked, every step and the result.
- **The $KABTO page says more.** Where the half of the tax for the app goes, and what is planned. Nothing that is only planned is shown as ready.

## 0.8.0

- **Answers others can check.** A small model answers one question on your device and always takes its most likely word. You seal the answer and send a link. Whoever opens it asks the same model again and sees if it says the same, down to the numbers behind the words. [How it works](site/check-answers.md).
- **The Agent checks its own answer.** A number, a link or an address that is not in your task, in your files or in what the tools found goes back to the model once. What stays is shown to you. It can also ask you a question, and goes on from there. Tried with stand-ins, not with real models.
- **Small models do more with tools.** A call that is written slightly wrong is put right, and you see the exact data before you say yes.
- **Try Seal in seconds.** With your own words and a key for one time: no password, no wallet. Your device can also check every listed record of X Layer itself, and a small Python file checks a seal with OpenSSL.
- **Coming from ChatGPT or Claude is one step.** Put the export into a chat, the Library or the empty list of chats. What you had told ChatGPT about yourself can come too, if you say yes.
- **Smoother, and quicker to open.** Long lists and tables appear without jerks while a model writes them. On a slow line the second opening is much faster. On a phone the end of the chat stays in sight above the keyboard.
- **Your ChatGPT pictures come with you.** Load the .zip of ChatGPT: the pictures and the text of attached files are now in the chats, and Kabto says what is missing. The export of Claude holds no files, only the text of attachments and names.
- **A sealed example to break yourself.** One click on the site opens the real file, one with a changed letter and one under a false name. Every check shows how it was made, step by step. No account, no wallet, no model.
- **Ask your library in your own words.** When a search finds little, or your question is in another language than your documents, the chosen model writes a few search words. You see which ones. It gets the question and nothing of your documents.
- **What changed in a token since your last report.** Kabto compares supply, owner, burn, liquidity, holders and warnings, with both blocks. The older report comes from your own chats.
- **Your chats are safer.** The browser is asked to keep them. Kabto never says "Loaded" when the browser refused to write. An older app keeps messages it does not know. Games, launches, notes of Memory and taught models are in the export, and a quiet reminder tells you to make a copy.
- **An answer that failed names its next step**, as a button: paste your key, another model, a new chat, or try again.
- **Works offline, like a music app.** Download a model once, and it keeps answering with no internet, also after Kabto updates itself. Models has a Downloads list: the size of each model on your device, the room left, and Remove. A quiet line says when you are offline, and what needs the internet says so.
- **The first minute, calmer.** Before a download Kabto says if it fits in what this browser can keep. A download that goes silent says so and starts again by itself. When it ends while you are in another tab, the title of the tab tells you.
- **Check a file and the X Layer page have the sidebar of the app**, so you can go on from there.
- **Two new models in the browser, by Liquid AI.** LFM3 1.7B (1.1 GB, WebGPU) knows 16 languages and can use extensions. LFM2.5 350M (514 MB) needs no graphics chip and knows 9 languages. Their own license, the LFM Open License. Not tried in a real browser yet.
- **Choosing a model is easier to read.** What each one is for, its size and the sign of its maker, in the message box, in the menu and in Models.
- **Better on a phone.** The first download is in sight, the name of a model is no longer cut, and Send keeps its place.
- **Scanned PDFs.** Kabto says that a PDF is only pictures of pages, and can give up to four pages at a time to a model that sees. It says first if they leave your device.
- **Who holds, who buys, told with more care.** Bundles, taxes, liquidity put in or taken out in the same transaction, pools Kabto does not read and contracts are named as what they are.
- **Seven languages, about 430 more sentences in each.** Made by a machine, not checked by native speakers. Reports about tokens, transactions and wallets speak them too.
<!-- PRIZE: take this line out of the comment only when https://www.kabto.cloud/app/prize says that the contract is on the chain and that the tokens lie in it. Compare the amount.
- **Try to break it.** 10,000,000 $KABTO lie in a contract on X Layer. Forge one post-quantum signature and it pays you by itself. From 7 January 2027, 00:00 UTC, anybody can burn what is left. [How it works](site/prize.md).
-->
- A question that you send while its file is still being read goes by itself as soon as it is.
- Questions about a table understand columns such as "Height (cm)". A short file goes to the model whole.
- Memory refuses many more kinds of keys and card numbers. Loading a file never replaces your own corrections.
- A finished answer could stay marked as being written in the list of chats. It no longer does.
- Many files under one seal say more: which file changed, is missing, is extra or only has another name.
- Seal writes out hidden letters and letters that turn the text around. A post cut inside an emoji no longer fails.
- Cyrillic, Japanese, Chinese and Korean text files are read as they are. One damaged letter no longer spoils a whole file.
- Dates and empty cells in Excel, the order of slides, doubled text boxes in Word and repeated cells in OpenDocument are right.
- Teach in the app finds the pieces of words 2 to 11 times faster, most of all in Japanese and Chinese. The `kabto` command had this since 0.4.0, but the app still carried the older engine. A check now compares that file with its source.
- The `kabto` command leaves no program behind, and a slow caller no longer holds its place. The install script follows redirects only over https.
- A page of the docs says what a 1.0 still needs: [docs/V1.md](V1.md).

## 0.7.1

- **Memory notes no longer disappear.** Choosing "Memory of this computer" in the list of all models wrote over every note. The two now have places of their own. Notes that were lost this way cannot be brought back.
- Memory refuses more kinds of secrets: keys of Solana, keys of AWS, and a seed phrase with numbers or capital letters. It still cannot know every secret.
- **The $KABTO page is live.** Every burn and every step of the project wallet, read from X Layer by your browser while you look, each with its proof.
- The docs and the privacy page say exactly what Memory and the X Layer reader do.

## 0.7.0

- **Memory.** Tell Kabto to remember something, in the chat or in Settings, and it keeps the note on your device. With each question, the notes that share a word with it and then the newest go to the model you use, about 1,200 characters at most. An answer in a chat says how many it used. Read, change or forget each note, download them all, or turn Memory off. Many notes that look like a key, a password or a seed phrase are refused, but not all: never write one. A temporary chat keeps nothing.
- **The Agent remembers too.** It reads the same notes at each step.
- **The Agent reads X Layer by itself.** With the X Layer reader, which is on until you turn it off, ask what happened with a token today. It reads who bought and who sold, who holds a young token, and whether a Kabto Seal is right, as X Layer checks it. Every reading names its block. It only reads: no key, no wallet, nothing signed. Tried with a stand-in for the model and the chain.
- **Launch on X Layer from a chat, with more choice.** Flap joins Xeno and Pump.fun. The three launchpads stand side by side: what traders pay, what you can receive, what can never change. A bar shows where every 100 of fees goes, with plans to start from. The model can suggest other names and a fee plan as buttons, and none of these goes into the form until you press it. After the launch, see who bought and who sold in the last 24 hours. Kabto still never signs: you do, on the launchpad. Tried only with stand-ins.
- **Sealed skills.** A skill you import shows if it was sealed, if it changed since, or if its seal is false.
- **Bonsai 1.7B,** a 1-bit model of 301 MB, about five times smaller than another model of the same size. Not yet tried on a real graphics card.
- **River-1-Base** in the list of makers: open, but far too large for a computer.
- Fixed: a code block no longer breaks while an answer is written after a formula; an import counts only the chats it really added; the first opening is a little lighter; in Launch, a Solana key written as 64 numbers is caught before it goes anywhere.

## 0.6.0

- **Who buys, who sells.** Under the report of an X Layer token: the money that went into its pools and out of them in the last hour, 6 hours or 24 hours, and the addresses that bought and sold the most. No list when a part of the chain could not be read.
- **Seal a report.** One button takes what Kabto read, with its block and time, to Seal. You sign it, and a link or a picture shows it to others, who can check that nobody changed it. It proves who said it and when, not that it is right.
- **The largest holders stay.** Who holds it is kept with the chat after a reload.
- A report on a transaction or a wallet is called an X Layer report, no longer a token report.
- **The last answer is always kept.** When a page was closed in the very moment an answer ended, that answer could be lost. It is saved now before it counts as finished.

## 0.5.0

- **Read a transaction or a wallet on X Layer.** Paste its hash, its address or its link from the explorer into the message box. Kabto says who sent what to whom, what it cost, if it failed, and marks a permission without a limit. For a wallet it shows OKB and the usual money tokens. No model and no wallet needed. Tried with one real transaction, the rest with a stand-in for the chain.
- **Answer options.** Choose the longest answer (output), how much of the chat the model reads (context), how freely it words things and how long it thinks. In the menu of models and in Settings. A service that refuses them is asked again without. Tried only with stand-ins for the services.
- **Five more programs to add as extensions**, 18 in all: Excel files, shadcn/ui, Exa, Perplexity and Airtable. Excel was called and worked, the others start and list their tools.
- **Listen to an answer.** A button under each answer reads it aloud, only with voices that are on your device. Voices that send the text to a company are left out. Tried with a stand-in for the voices.
- **Sealed words as a picture.** A dark card with your words, the time in UTC, your key and a code to scan. A picture can be faked, so the code opens the page that checks the words.
- **QR codes**, an extension that is off until you turn it on. The code is made on your device. Two other programs agree with what it makes.
- **Tables of web pages stay straight.** An empty cell keeps its place, so the numbers after it no longer stand under the wrong name.

## 0.4.0

- **Seal your words.** A promise, a forecast or a statement, up to 1,000 letters. Kabto signs it on your device, your wallet puts the time on record on X Layer, and a short link shows the words with the check. Whoever changes one letter in the link sees that these are not the words that were sealed. Tried from end to end with our contract on a test chain, not yet on X Layer itself.
- **The first message just works.** Write and send. If no model is there, Kabto proposes one in the same place, with its size and one button, and answers when it is ready. A weak device gets the smallest model first, and one that is too much is followed by a lighter one. The same proposal now comes in Agent, Games, 3D and Launch, not a trip to Models. Tried only with stand-ins for the site and the model.
- **The desktop app takes a model that is already there.** When Ollama, LM Studio or Jan is open with a model, it answers without a download. Models that run at a service are never taken by themselves. Tried only with stand-ins for these programs.
- **Free first.** The menu shows what is free before what costs money, and says for each if you need an account and who sees your messages. When a free model online has reached its limit, Kabto offers the next one by name and never changes it by itself. Tried only with a stand-in for OpenRouter.
- **Launch in the chat.** Type `/launch` or *launch a token*, and answer in the message box. The same rules: your own wallet signs on the site of the launchpad, and Kabto never holds a key. Tried only with stand-ins.
- **Create.** A picture or a video from one sentence, by an open model, with your own Hugging Face token. What we know of the cost and who sees the sentence stand above the button. Tried only with stand-ins: we have not confirmed that the services answer a web page. Higgsfield does not work yet.
- **Models, by maker.** One list: China, the United States, Europe, then the closed ones (GPT, Claude, Gemini, Grok), online through OpenRouter.
- In other languages than English, the lines under the built-in extensions are there again, and the button to the launchpad can be read.
- **A calmer interface.** Models starts with the ones that need no account, Settings has links to its sections, long chats have a button back to the end, and older answers show their buttons only when you point at them. The Library is no longer grey on its first opening.
- **Speak instead of typing.** A speech model on your device writes down what you say, in eight languages. It is downloaded once, 80 MB, and the sound never leaves the device. Tried with one real recording in English.
- On a phone, the microphone and the arrow share one place in the message box, so it stays in one line.
- **`kabto train` learns more in less time.** It chooses the size that fits the length of your text, tests itself on parts from the whole text, and stops when it only learns by heart. On four texts it was 4 to 5% less wrong on a part it never saw, in less time: 3 seconds and not 33 for a short one. `--size` and `--steps` still choose for yourself.
- **`kabto web` keeps facts right.** An empty cell no longer moves the rest of its row into the wrong column, a cell over two rows stands in both, 10⁶ is not read as 106, and formulas are kept when the page has them in LaTeX. Old pages in twelve more encodings can be read: central Europe, Greek, Turkish, Hebrew, Arabic, the Baltic, Cyrillic and Thai. Tested with small pages made for it, not with real sites.
- `kabto train` learns the pieces of words 2 to 11 times faster, most of all in Japanese or Chinese without spaces, with the same result.
- `kabto bridge` no longer hangs on a message with a very long row of spaces.

## 0.3.0

- **Any model from Hugging Face.** In Models, search the public models or paste a link. Kabto says whether a model can run in the browser, online or on your computer, and adds it to your list. Tried only with a stand-in for the site, not with real downloads.
- **Eight models in the browser.** Three are new: SmolLM2 360M, the smallest download, Granite 4.0 1B and Qwen 2.5 Coder 1.5B. We have not run them on a real device yet.
- **A model to start with.** Nothing to choose: the button says *Automatic*, and the menu names the best model for your device first, then the others by what they are for. Larger models online, free with daily limits and a sign-in, are one click away.
- **Kabto Seal is on X Layer.** The contract is on the chain, with exactly the code that its source gives, and [this page](https://www.kabto.cloud/app/xlayer) lets everybody check it. No outside audit.
- **Who holds it.** Under the report of an X Layer token: the largest holders, the early buyers and those who moved everything out, added up from the transfers. It shows a list only when the sums match the supply.
- **Coin report**, an extension that is off until you turn it on: price, liquidity and age of a coin from DEX Screener. No advice.
- **Look for an update** in Settings, in the browser and in the desktop app. It asks only when you press it.
- The start page shows first what works without a download.
- *Get the app* in the sidebar.
- The coming soon page and its two films are gone. They were 11 MB.
- The macOS files are made on another kind of machine at GitHub: the one before was never free.

## 0.2.0

Kabto is a free app for open AI models, in your browser or on your computer, without an account. This version adds the library, the Agent, games, 3D, Teach, Seal, Launch and seven more languages. What is not tested yet is in the [roadmap](site/roadmap.md).

### Chat and models

- Kabto proposes one model for your device, with its size and the time, and answers when it is ready. A download can pause and go on.
- It finds Ollama, Jan and LM Studio on your computer, after you ask.
- Sixteen makers of open models: what fits your computer, with memory and license. Two newer models in the browser.
- **Find a model.** One list with search and filters, three models side by side, and *Pick for me*: three questions, then models with the reason. The live list was not tried yet.
- Several services can be set up at once. A key stays with the address it was made for.
- A new answer or an edited question keeps the version before. Branch a chat, write the next message while an answer comes, search and pin chats.
- Long chats offer a summary that you can read and correct. Temporary chats are not saved.
- Pictures, with a model that sees. Projects that give their chats the same instructions, documents and files.
- The text of chats from ChatGPT and Claude can be loaded. Tried only with files made in the shape of their exports, not with real ones.

### Your files, and help with a task

- **Library.** Documents that stay in the browser. An answer carries numbers that open the passage. When nothing fits, Kabto says so and does not ask the model.
- **Files.** PDF, Word, Excel, PowerPoint, EPUB and text.
- **Tables.** Totals, averages, counts and rankings worked out on the cells of a CSV or Excel file, with the rows that were used. Not yet tried with real models.
- **Agent.** A plan that you check, then step by step with your tools. Not yet tried with real models.
- **Web.** Chat and Agent can look things up, after you turn it on, and ask before each new site. Reading any page needs `kabto web`. The live services were not tried.
- **Skills.** 31 built in. An imported skill shows what it asks for, warns about known tricks and starts turned off.
- **Extensions.** A calculator, dates, units, a text counter and a table calculator in the page, 13 programs to add from a list, or any MCP server.

### Make things

- **Games.** A sentence becomes a game, the next one changes it. Share a link or one HTML file.
- **3D.** A sentence becomes a scene, saved as a picture, a film, GLB or STL.
- **Teach.** Train a very small model on your own text, correct it, save it as GGUF.
- **Seal.** Sign a file or a folder with post-quantum signatures and check it anywhere. The contract for X Layer is tested but not on the chain yet.
- **Launch.** Prepare a token in a conversation, for Xeno (X Layer) or Pump.fun (Solana), where your own wallet signs. Tried only with stand-ins: no real token was made with it.

### Everywhere

- **Languages.** Chinese, Spanish, Portuguese, French, Japanese, Russian and German beside English. They are machine translations, and some sentences are still English.
- Light colors, text size, the language of answers. The app can be installed and opens offline after the first visit.
- Larger touch targets, keyboard use, high contrast. Not tested on real phones or with real screen readers.
- A new engine in Rust, compiled to WebAssembly, without any dependency, and the `kabto` command: open, doctor, serve, bridge, train. Not tried on Windows and macOS.
- Files, links, imports and skills made to freeze the app are refused or read safely.
- A shorter site with a download button, a short course on how a small AI learns, and examples for contributors.

## 0.1.0

- Chat with models in the browser, on your computer or online.
- Skills, extensions (MCP), the X Layer token reader and the index of open AI projects.
- Windows, macOS and Linux builds.
