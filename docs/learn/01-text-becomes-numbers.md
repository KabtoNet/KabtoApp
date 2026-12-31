# 1. Text becomes numbers

A model cannot read. It works with numbers, so the text has to become a list of numbers first, and the list has to become text again at the end.

## Why not letters, or words?

With one number for each letter, the lists get very long, and the model has to learn that `t`, `h`, `e` is a word. With one number for each word, a new word has no number at all.

So we go halfway: **pieces**. Common words are one piece, rare words are made of several.

## How the pieces are found

1. Start with single bytes. That is 256 pieces, enough to write anything in any language.
2. Look for the two pieces that stand next to each other most often. In English this is often `h` and `e`.
3. Join them into a new piece, `he`, and give it the next free number.
4. Do it again, until there are 512 pieces.

After a while there are pieces such as ` the` and `ing`. The space belongs to the piece, so nothing is lost: joining the pieces again gives exactly the text you started with.

In the code: `Tokenizer::learn` in [`tokenizer.rs`](../../crates/engine/src/tokenizer.rs).

## What to notice

The pieces come from **your** text. A text about cooking gets pieces for cooking words. That is why a model made from English stories writes French badly: French words fall into tiny pieces it has never seen side by side.

## Try it

```sh
kabto train notes.txt --steps 1
kabto info notes.kbt
```

"512 pieces of words" is the size of its alphabet. The command takes up to 320 for a short text and up to 1,024 for a long one. A very short text gives fewer, because no two pieces come twice.

Next: [Guess the next piece](02-guess-the-next-piece.md)
