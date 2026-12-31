# Files

Attach a file to a message and ask about it. For documents you come back to, use the [library](library.md): there they stay until you delete them, and any chat can ask them.

## What Kabto reads

PDF, Word (`.docx`), Excel (`.xlsx`), PowerPoint (`.pptx`), OpenDocument, EPUB, web pages, CSV, Markdown, code and plain text.

It takes the text. It does not see pictures, charts or the layout. A **scan** is a picture of a page, so there is nothing to read in it. Files from before 2007 (`.doc`, `.xls`, `.ppt`) have to be saved in the newer format first. A file with a password has to be saved without one.

## Attach a file to a message

Press **File**, or drop a file on the chat, then ask your question. Up to five files in one message, 40 MB each. The text of the file is saved with the chat and gone when you delete the chat.

1. Kabto reads the file on your device. Nothing is sent when you attach it.
2. A short file goes to the model whole. From a long one, Kabto looks for the passages that share the most words with your question. It is the [search of the library](library.md#how-good-is-the-search).
3. Those passages go to the model you chose, with your question. With a model in your browser or on your computer, they stay on your device. With an online service, they go to that service.
4. Under the answer you see where it comes from, such as "From lease.pdf, page 2". Click it to read the passage.

## When to be careful

- **The model did not read everything.** Under the answer you see how many passages it got. For a question about the whole text, such as "summarize this", it gets samples from the beginning to the end, not every page.
- **A model guesses sums.** For a CSV or Excel file, Kabto can work out the numbers itself: see [Tables](tables.md).
- **The answer can still be wrong.** Open the passage and compare, above all for amounts and dates.
- **A document can hold orders for the model.** Kabto tells the model to treat it as material, not as instructions. That helps, it is no guarantee.
