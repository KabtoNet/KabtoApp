# 4. Know when to stop

A model that learns your text by heart has a tiny loss and is useless: it can only repeat. How do you see the difference?

## Keep a part aside

Before it starts, Kabto hides one tenth of your text. The model never learns from it. From time to time it takes an exam on that part. This is the second line in the chart.

- Both lines go down: it learns how your text works.
- Yours goes down, the other goes **up**: it learns by heart. Stop, or give it more text.

The `kabto` command keeps the weights that did best on the exam. When they are not the last ones, it says after which step they came: `train` in [`team.rs`](../../crates/engine/src/team.rs).

The Teach page does the second part for you: it keeps the model from its best moment, and stops when the exam only gets worse. The line above the samples says so in words.

## What a small model can do

A model of 650,000 weights learns spelling, punctuation, common phrases and the shape of a short story. It does not learn facts it can rely on, and it cannot reason. The smallest model in the Kabto chat has about 500 million weights and has read far more than you will in your life.

Look at what it writes: the sentences are right, and then the wrong person finds the lamp. It has learned the form better than the sense. Larger models make the same mistake later and more politely.

## Correcting it

When you teach it an answer, it practices that line until it says it, and not once more. In between it reads some of your old text. Without that it would forget: every weight serves many sentences, and changing it for one changes the others.

## Try it

Train on 3,000 characters and then on 100,000, with the same number of steps. Compare the second line.

```sh
kabto teach notes.kbt "The capital of Kabto is" "a red helmet" --text notes.txt
kabto write notes.kbt "The capital of Kabto is" --heat 0
kabto export notes.kbt
```

The last line gives a file that opens in Ollama, Jan, LM Studio and llama.cpp.
