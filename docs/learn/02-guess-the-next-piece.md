# 2. Guess the next piece

A language model does one thing. It reads some pieces and says how likely each piece is to come next. Everything it writes is this guess, repeated.

## From a number to a meaning

Each piece has its own row of 128 numbers, its **weights**. At the start they are chance. Pieces that are used in the same way end up with similar rows.

## Two steps, three times

The small model has three layers. Each layer does two things to every piece of the text:

- **Look back** (attention). Each piece asks the earlier ones: who matters to me? In "There was a black cat. It was very ...", the piece `It` can take something from `cat`. A piece never looks forward, or the guess would be cheating.
- **Think** (feed-forward). Each piece is worked on alone, with what it has just gathered.

After the last layer, the numbers of the last piece are compared with the row of every piece of the alphabet. The closest one is the most likely to come next.

In the code: `Model::loss` in [`model.rs`](../../crates/engine/src/model.rs) does it for a whole line at once, and `Reader::read` for one piece at a time. A test checks that both give the same answer.

## Choosing

If it always took the likeliest piece, it would say the same thing every time. So there is a dial, often called temperature, here **heat**. At 0 it takes the likeliest. At 0.7 it is free enough to be interesting. At 2 it is nonsense.

## Try it

```sh
kabto write notes.kbt "One morning" --heat 0
kabto write notes.kbt "One morning" --heat 0.7 --seed 2
kabto write notes.kbt "One morning" --heat 2
```

Next: [Learn from the mistake](03-learn-from-the-mistake.md)
