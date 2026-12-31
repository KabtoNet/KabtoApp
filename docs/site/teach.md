# Teach

Two different things help an AI do better. Kabto has both.

## Correct an answer in the chat

Press **Correct** under a wrong answer and write the right one. Kabto keeps it in this browser. The next time you ask the same thing, or something close, your correction goes to the model with the question.

The model itself does not change, so this works with every model, large or small. The list is under [Teach](../app/#v=teach), where you can delete corrections or save them as JSONL, the usual format to fine-tune a model elsewhere.

## Make a small AI from your text

This makes a very small model that writes in the style of your text. **It is not a chat assistant.** It does not answer questions, it knows nothing but your text, and it makes things up.

1. Open [Teach](../app/#v=teach) and paste a text, or open a file. At least 2,000 characters. A few pages are better, a book is best. "Try it with small stories" fills in an example.
2. Choose how long it learns, and press Start learning. One minute is enough to see how it works.
3. Watch what it writes. The left box shows what it wrote earlier, the right box what it writes now, from the same beginning. The line above says in words whether it still gets better, and how much time is left.
4. Write a beginning, and it goes on from there.
5. If it goes on wrong, write what it should say and press Teach it. It practices until it says it.

Everything happens on your device. Your text is not sent anywhere.

## Which text

| Your text | What to expect |
| --- | --- |
| A page or two | Some spelling and a few phrases. It stops by itself after a short time, because more time only makes it repeat your text |
| 20 to 100 pages | Words and short phrases in the right style, with sentences that make no sense |
| A book | The best you can get here. Give it 20 minutes or more |

Any language works. Kabto warns you when a text looks like the code of a web page, like data, or like numbers, and can keep only the sentences of a page or a JSON file. From a PDF, a Word file or an EPUB it takes the text.

## Stop, close, go on

You can close the tab while it learns. What it learned is saved every half minute. The next time, press Go on learning. It does not learn while the tab is closed.

A model that has finished can learn for longer in the same way. When Kabto says that it finished before the time was over, more time does not help, only more text does.

Your models are kept in this browser, each with its name and its text. **Export everything** in Settings includes them, and **Delete everything** deletes them.

## Take it with you

- **Save for Kabto** gives a .kbt file, to open here again, on another computer, or with the `kabto` command.
- **Save for Ollama, Jan or LM Studio** gives a .gguf file. For Ollama, put it in a folder with a file named `Modelfile` that contains `FROM ./small-stories.gguf` (the name of your file), then run:

```
ollama create my-model -f Modelfile
ollama run my-model "One morning"
```

There too it goes on writing a text. It does not chat.

Your text is not in these files, but the model can repeat parts of it. Do not share a model made from a private text.

## What it is good for

Lines, names and moods in the style of your text, and to see how an AI learns. The models have about 0.3 to 2 million weights. The smallest one in the chat has about 500 million. For questions, facts and summaries use [Chat](chat.md), and for questions about your own documents the [Library](library.md).

## How Kabto knows that it gets better

It keeps one tenth of the text aside and never learns from it. From time to time it tests the model on that part. "It hesitates between about 20 choices" is the result of that test in words: fewer is better. When the result gets worse again, the model has begun to learn your text by heart. Then Kabto stops and keeps the model from its best moment. Under "The numbers" is the chart.

## In a terminal

The same engine is a command, for longer texts and more threads:

```
kabto train notes.txt
kabto write notes.kbt "One morning"
kabto teach notes.kbt "The capital of Kabto is" "a red helmet" --text notes.txt
kabto export notes.kbt
```

`kabto serve notes.kbt` lets other programs on your computer use the model. [The kabto command](command.md) says how to install it, and the rest.

## The engine

It is written in Rust, without any library, and runs as WebAssembly: the tokenizer, the matrices, the way forward and back, the optimizer and the files. It uses several processor cores when the browser allows it. The code is in `crates/engine`, and its tests compare every kind of gradient with one measured by hand.
