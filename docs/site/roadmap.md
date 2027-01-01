# Roadmap

What works, what needs more testing, and what does not exist. State on 31 December 2026.

## Works in our own tests

- Chat, with stop, retry, copy, history and search
- [Versions of an answer, branches, messages that wait, pins, temporary chats](chat.md), and what Kabto should know about you
- The [library](library.md): documents that stay in the browser, and answers with numbers that open the passage
- The smallest model in the browser: downloaded, started and answering on a computer without a graphics chip
- Chat, files, 3D and Teach in Chromium, Firefox and WebKit, the engine of Safari, on Linux
- Connecting to a server that uses the OpenAI format
- The index, with search and licenses in plain words
- The bridge: programs that speak MCP, and model servers that do not answer web pages, on Linux
- Seal: sign and check files on the device, tested with the real contract in a real EVM. The wallet was a stand-in

## New, and tried only with stand-ins or on few devices

- Files and the library: PDF, Word, Excel, PowerPoint, EPUB and text from many different programs
- [Tables](tables.md), with real models: whether a model asks the table calculator well, and whether it repeats the number it was given. Tried only with stand-ins, and with tables we made
- Chats from ChatGPT and Claude, with the pictures and files of ChatGPT: tried only with files made in the shape of their exports, not with real ones
- Search words that a model writes for the library, and scanned pages given to a model that sees: tried only with stand-ins for the models
- The new instructions for small models, measured on real ones
- The Agent, with real models. It was tried only with scripted stand-ins
- How well a small model writes a summary, or puts the right number behind a sentence
- All of the app on real phones
- The translations of the app: made by a machine, not checked by native speakers
- 3D scenes, on many kinds of graphics cards and phones
- Teach, on many kinds of computers and phones
- Corrections: a wrong answer you corrected goes to the model with the next similar question
- The tiny browser, in the desktop app
- [Answer options](chat.md): length, context, wording and thinking, tried only with stand-ins for the services
- Listening to an answer: tried with a stand-in for the voices of a device
- Memory, sealed skills, the Agent reading X Layer and the new steps for a launch on X Layer: tried only with stand-ins for the models, the chain and the launchpads. Bonsai 1.7B: not tried on a real graphics card
- Who buys, who sells, and sealing a report: tried on one real token, the rest with a stand-in for the chain, the seal with the real contract in a real EVM
- What changed since your last report, and the newer rules for who holds and who buys: tried with made-up trades
- The examples of Seal that anyone can check: the signatures are real, the check by X Layer was a stand-in for the newest ones
- Reading a transaction or a wallet on X Layer: tried with one real transaction, the rest with a stand-in for the chain
- Speaking instead of typing: tried with the real model and one recording in English, not in other languages or on phones
- Recording a seal on X Layer itself: the contract is on the chain since 31 December 2026, and the first seal was recorded on that day. Short links and ending a key are untried there
- Five newer models in the browser: Qwen3.5 0.8B and 2B, that see pictures and use extensions, SmolLM2 360M, Granite 4.0 1B and Qwen 2.5 Coder 1.5B. SmolLM2 answered one question in a real browser, the others were not tried
- Bonsai 1.7B in the browser, with one bit for each weight: its files and settings were checked on Hugging Face, it was not run on a real graphics chip
- LFM3 1.7B and LFM2.5 350M of Liquid AI in the browser: their files, sizes and settings were read on Hugging Face on 1 January 2027. Neither was run in a real browser, and LFM3 did not use an extension for real
- [Any model from Hugging Face](models.md): the search was tried on the real site, a download of such a model only with a stand-in
- The larger models in the browser, on many kinds of computers and phones
- OpenRouter and Hugging Face, with many real accounts
- More online services by name. First we have to see that each one answers a web page. Until then, type the address in **Other service**
- Skills: what small models make of the 31 built-in ones. Only their text and the automatic choice are tested
- Extensions: MCP servers from many different makers
- Token reports on many real tokens, and Who holds it, which adds up every transfer of a young token
- [Launch](launch.md), as a page and in a chat: tried only with a stand-in for the wallet and the chain, not with a real token
- [Create](create.md): pictures and videos through Hugging Face, tried only with stand-ins. Whether Hugging Face, fal and WaveSpeedAI answer a web page is not confirmed
- The first message: the download by one button, and the model of Ollama, LM Studio or Jan that the desktop app takes by itself, tried only with stand-ins for the site and the programs
- The offer of another free model when one has reached its limit, and the list of models by maker: tried only with a stand-in for OpenRouter
- Summaries of long chats, token reports and pictures in a chat: tried only with stand-ins for the model and the chain
- [Web](web.md): tried only with stand-ins. Wikipedia, the weather service and real sites were not reached yet
- The app in Chinese, Spanish, Portuguese, French, Japanese, Russian and German: translated by a machine, with some sentences still in English
- The files for Windows, macOS and Linux
- The `kabto` command on Windows and macOS: written, not tried

If one of these fails for you, that is useful to know.

## Does not exist

- Training one of the larger chat models on your text
- Files and pictures from an export of Claude: its export does not hold them. Sound and projects of ChatGPT
- A skill that is chosen by itself in another language than English. With `/` it works in any language
- An audit of the Seal contract by an outside firm
- Signing in to an extension with an account (OAuth). A token works. So Higgsfield does not work in Kabto yet: see [Create](create.md)
- Making pictures or videos on your own device
- This site and the docs in other languages than English
- Search by meaning in the library. It compares words, and a model can add some
- Scripts and extra files that come with a skill
- Accounts, or chats that follow you to another device
- A list of the holders of an old token, or a report on a token of another chain than X Layer
- Signed files, and automatic updates for them
- Searching a scanned PDF in the library
- An outside security review
- What a 1.0 still needs is in [our list](https://github.com/KabtoNet/KabtoApp/blob/main/docs/V1.md)

## Next

1. Fix what the first users find.
2. Try the newest small models on many graphics chips, and drop the older ones.
3. Search by meaning in the library.
4. Sign the desktop files.

No dates. When something works, it moves up this page.
