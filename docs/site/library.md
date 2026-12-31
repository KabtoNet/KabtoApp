# Library

Keep documents in Kabto and ask about them in any chat. They stay in this browser. An answer carries small numbers, and each number opens the passage it stands for.

The library reads the same kinds of files as a message does, but no pictures: see [Files](files.md#what-kabto-reads).

## Add documents

Open **Library** and add files, add a folder, paste text, or drop files and folders on the page. You can make several collections, for example one for your contracts and one for your studies.

- Files are read one after another. You see how far it is and can stop. What was added stays.
- A file that cannot be read is listed with the reason. The others are added.
- The same document is not added twice to one collection.
- A file can have 200 MB. From a very long one, the first 10,000 pages or 20 million characters are kept, and the list says so. The whole library holds 200 million characters.

The original file is not kept, only its text. If you change the file, delete the old document and add the new one.

## Ask

Press **Ask in a chat**, or **Library** in the message box, and choose a collection. The button in the message box appears once you have a collection. Every question in that chat then does this:

1. Kabto searches the collection on your device.
2. The passages that fit go to the model you chose, as many as it can read at once. The rest stays here.
3. The answer has small numbers. Click one to read the passage it stands for, with the words marked. **Before** and **After** go on reading in the document.

The numbers come from the model, or Kabto adds one when most of the words of a sentence stand in a passage. That is a help for checking, not a proof. **What the model got** shows the other passages it read, those the answer does not name.

When too little of your question is in the collection, Kabto says so and does not ask the model. You can then use other words, give the model the closest passages all the same, or ask without the library.

## Search without a model

Each collection has a search box. It finds passages with the same search, with no model and without a network.

## Where it is

In a database of this browser, on this device. It is not encrypted by the app. Settings says how much room it takes. **Export everything** includes the library, and **Load a saved file** brings it back. **Save a copy** in a collection saves only that one. **Delete everything** deletes it as well. Deleting the data of this website in your browser deletes it too, so save a copy of what you cannot get again.

## How good is the search?

It compares words, not meaning. It knows that "cancelled" and "cancel" belong together, finds "Frist" in "Kündigungsfrist", and forgives one wrong letter. Headings and the name of a document count as well. We tried it in English, French, German, Spanish, Italian, Portuguese, Russian, Chinese and Japanese.

We measured it with 18 short documents in nine languages, placed among 72 others that use the same words, and 82 questions with one right passage. We wrote all of them ourselves, so take the numbers as a check of our work, not as a promise for your documents.

| What we counted | Result |
| --- | --- |
| The right passage is the first one | 91% |
| It is among the first five | 98% |
| It is in what a small model gets | 94% |
| 20 questions without an answer: Kabto says so | 18 of 20 |

In 4 of the 82, Kabto said that nothing fits although the answer was there. Anyone can repeat this: `node tests/library_test.mjs`.

What it does not do:

- **Other words for the same thing.** "Deposit" finds more than "the money I paid first".
- **Another language than the document.** A question in English about a German contract finds little. In our five tries it found none in the first five. Ask in the language of the document.

## When to be careful

- **The model did not read everything.** Under the answer you see how many passages it got. For a question about the whole collection, such as "summarize this", it gets samples from the beginning to the end, not every page.
- **The answer can still be wrong.** Open the passage and compare, above all for amounts and dates.
- **A document can hold orders for the model.** Kabto tells the model to treat it as material, not as instructions. That helps, it is no guarantee.

## What we tried

Adding files that are damaged, locked or empty, thirty long documents at once, a full disk, a browser that keeps nothing, and a copy saved and loaded again: in Chromium, with documents we wrote and only a stand-in for the model. It has not been tested on real phones, with most models, or with other people's documents.
