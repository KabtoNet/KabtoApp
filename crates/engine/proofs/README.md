# A proof, with Rattle's checker

[Rattle](https://github.com/anthropics/rattle) is a language that looks like Rust and proves that a function does what its contract says. It is a research preview by Anthropic: not maintained, and its authors ask not to use it in production. It makes programs for x86-64 Linux only, so it cannot make our engine, which runs in a browser and on Windows. What we use is its proof checker, AnTT.

## What is proved

[`src/Lib.antt`](src/Lib.antt), 10 definitions and theorems, no gaps and no axioms:

> Take any text, as bytes. Encode it with any pairs the tokenizer could have learned, in any order. Decode the result. It is the same bytes.

A test tries some texts. This holds for all of them. Change the rule so that a merge drops something, and the checker refuses the proof: we tried.

## What is not

- The proof is about the rule, written a second time. It is not about the Rust file itself. A test in [`tokenizer.rs`](../src/tokenizer.rs) compares the two on 20,000 random lists.
- It says nothing about how words are split, about speed, or about whether a model is right.
- It trusts AnTT, and the compiler that built it.

## Check it yourself

You need Rust and about 10 GB of memory. Building the checker takes 15 to 20 minutes, checking the proof two seconds.

```sh
git clone https://github.com/anthropics/rattle && cd rattle && git checkout 3237c1496bb7566637d2bacf51c67d8c984d4e56
(cd antt && cargo build --release -p antt) && cd ..
sh crates/engine/proofs/check.sh rattle
```

Last checked on 30 December 2026 with that version. It does not run on every push: the build is too heavy for what it adds.
