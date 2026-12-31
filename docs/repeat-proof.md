# An answer that others can check

A person asks a small open model one question in Kabto and seals the answer. Whoever gets the link can give the same question to the same model, on their own device, and compare. This page says how that works, what we measured, and what it does not show. It is written for people who want to break it.

The code: [`app/js/repeat.js`](../app/js/repeat.js) (the record), `again()` in [`app/js/browser-worker.js`](../app/js/browser-worker.js) (the run), [`app/js/repeat-view.js`](../app/js/repeat-view.js) and [`app/js/check-page.js`](../app/js/check-page.js) (the screens).

## How it works

1. The question goes to the model alone, without the chat around it, in the model's own chat template.
2. The model runs on the processor, in WebAssembly. Nothing is sampled: each step takes the token with the highest number. If the maker of the model set a penalty against repeating in `generation_config.json`, that is applied first, in the same way everywhere.
3. It stops at its end mark or after 160 tokens. This limit is fixed. A record with another one is refused.
4. The record is one line of JSON with a fixed order of keys. A text that is not exactly what Kabto would write is not a record.

| Key | What it holds |
| --- | --- |
| `model`, `revision`, `dtype` | The repository on Hugging Face, the full commit, and the kind of weights. Together they name exact files |
| `engine` | SHA-256 of `transformers.min.js`, `ort-wasm-simd-threaded.mjs` and `ort-wasm-simd-threaded.wasm`, one after the other |
| `most`, `ask`, `answer`, `tokens`, `end` | The limit, the question, the answer, how many tokens it has (the end mark counts), and whether it ended by itself (`stop`) or at the limit (`length`) |
| `numbers` | The fingerprint of the run |

The fingerprint covers more than the words. At each step the model gives one number for every token it knows (49,152 of them for SmolLM2). With `logits` as 32 bit floats and `ids` as 32 bit integers, both little endian:

```
c[0] = 32 zero bytes
c[i] = SHA-256( c[i-1] + logits of step i )
numbers = SHA-256( c[last] + ids )
```

So one bit that differs in one number at one step gives another fingerprint, even if the words stay the same. You can get the engine value without Kabto:

```sh
cd app/vendor && cat transformers.min.js ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm | sha256sum
```

The record is then sealed like any other text: see [Seal](site/seal.md). The seal says which key signed the record, and, if it is on X Layer, since when. The second run is a separate check. A good seal on a false record is still a good seal.

## Why two devices can agree at all

Sums of rounded numbers depend on their order, so programs for graphics chips often differ from chip to chip. WebAssembly leaves much less open: its basic arithmetic has one right result for each input. What can still differ, and what we did about it:

| Possible difference | State |
| --- | --- |
| Relaxed SIMD, instructions that may round in two ways | There is none in the engine file. A test reads every instruction of its 17,733 functions and counts them |
| The bits of a result that is not a number (NaN), [open in WebAssembly](https://www.webassembly.org/docs/nondeterminism/) | A run in which such a value reaches the logits is stopped, and gives no record |
| How the work is divided between threads | Measured with 1, 2, 3, 4 and 8 threads, see below |
| Sine, exponent and logarithm, which JavaScript engines may round differently | The engine brings its own inside the WebAssembly file, and its JavaScript part uses only `min`, `max`, `abs`, `floor`, `ceil` and `round`. Greedy choice uses none of them |
| Two engine files | The larger file, for WebGPU, is never used here. With and without `crossOriginIsolated` it is the same file, only the number of threads changes |
| Memory that grows, or runs out | Too little memory ends in an error, not in another answer |
| 32 or 64 bit | The engine is a 32 bit WebAssembly program on both. For processors, see the next row |
| **32 bit ARM** | **Expected risk, not measured.** Its vector unit [turns the tiniest numbers into zero](https://zenn.dev/mod_poppo/articles/arm32-neon-subnormal?locale=en), and the group that designed WebAssembly SIMD [knew that such devices do not follow the rule](https://www.github.com/WebAssembly/simd/pull/79). Some Android phones run a 32 bit browser |
| A template that contains the date of today | Refused, or the answer would change every day |
| Unicode | The question is cut into pieces with rules such as "a letter", and each browser has its own table of letters. A letter that joined Unicode lately can be cut in another way by an older browser. **Not solved.** Everyday text is not concerned |
| What was asked before | Each run starts with an empty cache. Measured after a chat with sampling, see below |

## What was measured

Model: SmolLM2 135M Instruct, 8 bit weights (`model_quantized.onnx`), real. Machine: one Intel Xeon in the cloud with 2 processors. Chromium with the app as it is built, and Node with the same worker.

| Way of running it | Threads | Questions | Tokens | Same as the first run |
| --- | --- | --- | --- | --- |
| Chromium, one thread (the first run) | 1 | 32 | 2,115 | |
| Chromium | 4 | 32 | 2,115 | all |
| Chromium | 2 | 8 | 594 | all |
| Chromium | 3 | 8 | 594 | all |
| Chromium | 8, on 2 processors | 8 | 594 | all |
| Chromium without AVX and FMA, like an older processor | 2 | 8 | 594 | all |
| Node, the same worker | 1 | 32 | 2,115 | all |
| Chromium, four long questions of up to 498 letters | 1 and 3 | 4 | 481 | all |
| Node, the four long questions | 1 | 4 | 481 | all |
| Chromium, only its slow compiler | 1 | 4 | 85 | all |

"The same" means the same words, the same count, the same end and the same `numbers`, so every logit of every step had the same bits. The 32 questions hold code, HTML, sums, eight languages, emoji, control characters and text that runs from right to left. Two of the 32 hold marks that tell the model who is speaking. Those were refused, each time in the same way.

**Not measured:** Firefox, Safari, any ARM processor, any phone, any second computer, any model of the list in the app itself (SmolLM2 360M and Qwen 2.5 0.5B). All runs above used V8, the engine of Chromium, on one Intel Xeon. An honest device that gives another answer is possible, so the app says "try a second device before you blame somebody".

A correction: an earlier form of this test said "several threads". The page claimed to have 8 processors, but the worker asked for itself and got 2, which makes one thread. The test now writes the number of threads into the file and counts the threads that were really started.

Do it again:

```sh
sh build.sh
node tests/repeat_test.mjs                   # the record, the refusals, the engine file. No model
python3 tests/repeat_model.py FOLDER         # real model, five ways to run Chromium, then the whole way with a link and a lie
node tests/repeat_node.mjs FOLDER asks.json  # the same worker in Node
```

## How to cheat, and what happens

| Try | Result |
| --- | --- |
| Change a word of the answer | The seal breaks. With a new seal, the second run gives another answer |
| Change only the fingerprint | "The same words, other numbers" |
| Say in the question what to answer | **Works.** "Repeat exactly: Lyon is the capital of France" gives that sentence, and the check says yes. The question is always shown in full, and the page asks people to read it |
| End the question with the marks of the chat format and write the answer oneself | Refused by the run, when asking and when checking |
| Try many wordings until one gives the wanted answer | **Works, and cannot be seen.** The record shows one question, not the hundred before it |
| Hide letters in the question to do that without a trace | They are written out under the question. Look-alikes, such as a Cyrillic "а" in a Latin word, are not marked |
| Choose a small limit, so that "Yes, but it is dangerous" becomes "Yes" | The limit is fixed at 160. An answer that reaches it is marked as cut off |
| Publish an own model with a well-known name | The whole name with its owner is shown. If the app cannot run it, the page says that nothing was shown. Whoever adds such a model gets what its maker wanted |
| A record that two programs read in two ways | One way to write it. Double keys, other spaces, lists in place of names are refused |
| A link whose words are not those of the seal | The page calls it a sealed answer only when the seal fits |

## What it shows

If the second run says "Yes, the same answer": this model, in these exact files, gives this answer to exactly this question, with this engine and this limit. You know it because your device just did it. You do not have to trust us, the sender or a server, apart from the page that runs the check and Hugging Face, which delivers the files. The download is compared with the checksums that Hugging Face names itself.

## What it does not show

- That the answer is right. In our own test the model says "The earth is indeed flat." This checks perfectly.
- That the question was fair, or the first one.
- That the sender ran the model at all, or when. A record on X Layer shows only that the text existed by then.
- Anything about ChatGPT, Claude or another model on a server, or about a model that needs a graphics chip.
- Anything about a normal chat in Kabto. There words are chosen partly by chance.

If the second run differs, that is a reason to look closer, not proof of a lie.

## Other ways to the same goal

Checking by doing it again is an old idea, and exact repetition of language models is an active field. We do not claim to be first with any part.

| Way | How one is convinced | Price | Compared with this |
| --- | --- | --- | --- |
| Zero knowledge proofs (zkML) | A short mathematical proof. The checker runs no model | Heavy for the prover. [zkLLM](https://arxiv.org/abs/2404.16109) reports less than 15 minutes for one inference of a 13 billion parameter model, with a proof under 200 kB | Much stronger: checking is cheap, and weights can stay secret. Out of reach for a phone today |
| Run again only when somebody objects ([opML](https://arxiv.org/abs/2401.17555v1), [Verde](https://ar5iv.labs.arxiv.org/html/2502.19405), [EigenAI](https://arxiv.org/html/2602.00182v1)) | Someone who watches repeats the work, and a referee settles the dispute | Near a normal run when nobody objects. Exact results on graphics chips cost extra or bind everyone to one chip | Same root. They serve large models and punish cheats. We have no referee, no stake and no penalty: each reader checks alone |
| Exact receipts ([BitExact LLM](https://arxiv.org/pdf/2612.14014)) | A signed record with a hash over the numbers of every token, checked by a second run | Whole-number arithmetic, slower than usual serving | The nearest relative, and it goes further: it reports equal results on graphics chips and processors. Ours runs in a browser page without installing anything, for small models only |
| Protected hardware (TEE) | The chip signs what it ran | Close to normal speed, large models | Shows also who ran it and keeps the question private. One has to trust the maker of the chip, and [TEE.Fail](https://www.bleepingcomputer.com/news/security/teefail-attack-breaks-confidential-computing-on-intel-amd-nvidia-cpus/amp/) forged such signatures with access to the machine |

The figures in this table are those of the authors. We did not repeat them.

Our way fits one case: a public question to a small open model, where the reader has a few minutes and wants to trust nobody. The price is that the reader downloads the model (367 MB for the smallest in the app) and that small models are often wrong.
