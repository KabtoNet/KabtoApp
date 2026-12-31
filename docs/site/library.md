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

When too little of your question is in the collection, the model helps with [other search words](#other-words-from-the-model). If that finds nothing either, Kabto says so and does not ask the model for an answer. You can then use other words, give the model the closest passages all the same, or ask without the library.

## Other words from the model

The search compares words. A question in English finds little in a German contract, and "vermin" does not find "rats". So when the search finds little, or when your question is in a language that none of the documents has, Kabto does one more step:

1. The model you chose writes a few search words, in the language of the documents.
2. Kabto searches the collection for them, on your device.
3. Under the answer you see which words were used. When nothing was found, you see them as well.

For the first step the model gets your question and the names of the languages, such as "German". It gets nothing of your documents. With a model online, that goes to its service. When the plain search finds enough, this step does not happen. In a project it happens only for another language.

It takes one more short answer of the model. If the model writes no usable words, the plain search counts alone.

## Search without a model

Each collection has a search box. It finds passages with the same search, with no model and without a network.

## Where it is

In a database of this browser, on this device. It is not encrypted by the app. Settings says how much room it takes. **Export everything** includes the library, and **Load a saved file** brings it back. **Save a copy** in a collection saves only that one. **Delete everything** deletes it as well. Deleting the data of this website in your browser deletes it too, so save a copy of what you cannot get again.

## How good is the search?

The numbers here are for the plain search, without a model. It compares words, not meaning. It knows that "cancelled" and "cancel" belong together, finds "Frist" in "Kündigungsfrist", and forgives one wrong letter. Headings and the name of a document count as well. We tried it in English, French, German, Spanish, Italian, Portuguese, Russian, Chinese and Japanese.

We measured it with 18 short documents in nine languages, placed among 72 others that use the same words, and 82 questions with one right passage. We wrote all of them ourselves, so take the numbers as a check of our work, not as a promise for your documents.

| What we counted | Result |
| --- | --- |
| The right passage is the first one | 91% |
| It is among the first five | 98% |
| It is in what a small model gets | 94% |
| 20 questions without an answer: Kabto says so | 18 of 20 |

In 4 of the 82, Kabto said that nothing fits although the answer was there. Anyone can repeat this: `node tests/library_test.mjs`.

Alone, it does not know **other words for the same thing**, and finds little in **another language than the document**. For that there are the words from the model. We measured the step with 26 more questions that are hard in this way, and 10 without an answer. **We wrote the search words by hand, in the place of a model, and we knew the documents.** So this shows what the step can do with good words, not how good your model is at writing them:

| Questions that find their passage | Before | With the words | With only two of the words |
| --- | --- | --- | --- |
| Another language, 16 questions | 1 | 16 | 10 |
| Other words, 10 questions | 2 | 10 | 8 |
| No answer in the documents, 10 questions: Kabto says so | 9 | 8 | 9 |

As the last line shows, more words can also find something that does not fit. The model is told to say when the passages do not answer. No real model was measured.

## When to be careful

- **The model did not read everything.** Under the answer you see how many passages it got. For a question about the whole collection, such as "summarize this", it gets samples from the beginning to the end, not every page.
- **The answer can still be wrong.** Open the passage and compare, above all for amounts and dates.
- **A document can hold orders for the model.** Kabto tells the model to treat it as material, not as instructions. That helps, it is no guarantee.

## What we tried

A PDF that is a scan holds no text, so the library cannot use it and says so. Of a PDF where some pages are scans, the other pages are added, and you see how many are missing. In a chat you can give a few pages of a scan to a model that sees pictures: see [Files](files.md#scans).

Adding files that are damaged, locked or empty, thirty long documents at once, a full disk, a browser that keeps nothing, and a copy saved and loaded again: in Chromium, with documents we wrote and only a stand-in for the model. It has not been tested on real phones, with most models, or with other people's documents.
