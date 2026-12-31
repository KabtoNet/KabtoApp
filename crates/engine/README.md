# The engine

Rust, no dependency, about 170 KB as WebAssembly. The app loads it only for Teach and for 3D files.

| File | What it does |
| --- | --- |
| `src/tokenizer.rs` | Learns the pieces of words from the text (byte-level BPE, split like GPT-2) |
| `src/math.rs` | Matrix operations, four numbers at a time (WebAssembly SIMD) |
| `src/model.rs` | A small Llama, forward and backward, and AdamW |
| `src/trainer.rs` | A run, the exam on text it never saw, and corrections |
| `src/file.rs` | Kabto's own model file, and GGUF |
| `src/solid.rs` | A 3D scene as one closed mesh: GLB and STL |
| `src/web.rs` | The functions the page calls |

```sh
cargo test --release    # the gradients, the files, a whole small run
sh build.sh             # writes ../../app/engine/kabto.wasm
```

Several workers train together: each one works out the gradients of its own lines, they are averaged in shared memory, and all take the same step (`app/js/engine-worker.js`). Without shared memory, one worker does it all.

## Which settings the app uses, and why

`SIZES` and `fit()` in `app/js/engine.js`. Measured on 30 December 2026, natively, on one core. Before: 200 steps of 12 lines, 512 pieces of words, 96 pieces a line, rate 3e-3, the last weights are kept. Now: 4 lines of 64 pieces, rate 2e-3, up to 1,024 pieces of words for a long text, 320 with a smaller model for a short one, and the best moment is kept. Both got the time of the old 200 steps, counted with the measured time of one line, one step and one exam, and the same seed. The number is how wrong the model is on the last tenth of the text, which neither the training nor the choice of the best moment saw (nats for each byte, lower is better).

| Text | Before | Now |
| --- | --- | --- |
| A short handbook, 2 KB (mean of three tenths) | 4.15 | 2.51 |
| Speeches, French, 166 KB | 1.41 | 1.22 |
| Newton's Opticks, 567 KB | 1.83 | 1.69 |
| The code of a web page, 41 KB (mean of three seeds) | 0.81 | 0.88 |
| A manual, English, 208 KB | 1.68 | 1.51 |
| A manual, French, 120 KB | 1.75 | 1.57 |
| The first 41 KB of the speeches | 1.40 | 1.40 |
| The first 41 KB of the English manual | 1.81 | 1.89 |

The last three rows were worse or equal, so texts from 20,000 to 60,000 characters now get a model of 0.38 million weights with 8 lines a step: 1.40 on the speeches, 1.83 on the manual, 0.89 on the web page. Two things are mixed in these numbers: where the test part comes from (now from the whole text) changes them too. With the old settings but the test part and the best moment as now, the web page gives 0.91 and 0.93 (two seeds), the speeches 1.40 and the manual 1.81.

The settings were chosen on the first four texts, the two manuals came later. The code of a web page got worse; the app offers to take only its sentences. Except where it says so, this is one seed. The tool that measured this is not in the repository.

## Which settings the command uses

`fit` in `src/trainer.rs` and `Plan::fit` in `src/team.rs`: the sizes of the app, the exam from the whole text, and a stop when it only learns by heart. `cargo run --release -p kabto-engine --example learn` measures it on texts of this repository. The number is again how wrong the model is on a tenth that nothing saw (nats for each byte, lower is better), the mean of three tenths, with the time of one run. Measured on 31 December 2026 on two shared cores, so the times are rough.

| Text | One size for all, 200 steps | Fitted |
| --- | --- | --- |
| A handbook, 2 KB | 2.593, 33 s | 2.473, 3 s |
| Notes in eight languages, 28 KB | 2.450, 37 s | 2.342, 23 s |
| Code, 20 KB | 1.551, 38 s | 1.488, 19 s |
| The docs of the app, 97 KB | 1.583, 27 s | 1.499, 21 s |

The app takes its smallest size for texts of up to 20,000 characters, the command only up to 5,000: with the smallest size the code above got 1.603, worse than before. On a text of 10,000 characters that was tried besides, the fitted size was equal and not better (2.150 before, 2.160 now).
