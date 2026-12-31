# Web

The model can read a page of the web, look something up on Wikipedia, and tell the weather. You see each page in a small browser beside the chat, with the passages the model got.

It is an extension, and it is off until you turn it on: Extensions, Web. Your model must be able to use tools. With one that cannot, Kabto reads the links in your question by itself, after it asked you.

## What it can read

A page in a browser may only read sites that allow it, and most do not. So there are two steps.

**With nothing installed:**

- Wikipedia: a search and whole articles, in the language of your question
- the weather now and for the next days, from Open-Meteo
- a README or another text file on GitHub
- the few other sites that let any page read them

**With the `kabto` command:** any public page. Start it in a terminal and leave it open:

```
kabto web
```

Then open Extensions, Web, Read more sites, and paste what it prints. The token is new each time and stays in this tab. How to get the command: [The kabto command](command.md).

It reads the text of a page and nothing more. It runs no scripts, signs in nowhere and sends no cookies, so a page that writes its text with a script looks empty. It is not a search of the whole web: for that, add a search under [Extensions](extensions.md).

When a page cannot be read, Kabto says so. Open it in your browser and copy the text into the chat.

## You are asked first

Before the first page of each site in a chat, Kabto shows the whole address. You choose:

- **Allow once.** This page only.
- **Allow for this site in this chat.** Other pages of this site follow without a question.
- **Deny.** Nothing is sent.

A site gets the address and sees your IP address. An address can also carry words out of your chat. So Kabto always asks about an address that the model wrote by itself when it is long, holds a string nobody can read, or holds words you wrote. It also asks when a file, your library or another extension is in play. Read such an address to its end.

One question in a chat uses at most 8 calls to tools, so it reads 8 pages at most.

## The small browser

It opens with the first page. On a phone it comes from below. It shows the text of the page, never its scripts, pictures or forms. The passages that went to the model are marked and have a number. The same numbers stand in the answer: click one, and the page opens at that passage.

The text of these pages is kept with the chat, up to about 600,000 characters. Then the oldest go. A temporary chat keeps nothing.

## In the Agent

The [Agent](agent.md) can use it too, with the same questions. You can allow a site for one task. How many pages it may read is part of the limits of the task. Its result names the address of a page instead of numbers.

## The part called Web

Type an address: Kabto shows its text when it can read it, or else opens the page in a window. Type a few words: Kabto looks them up on Wikipedia, and one button searches the whole web with DuckDuckGo in a window. Nothing of this goes to a model, unless you click Ask about this page.

## What can go wrong

What a page says can be wrong, and it can hold orders for the model. Kabto takes out the marks that could pass for a message from you, and tells the model that the page is not an instruction. A model can still be fooled by ordinary words. That is why each new site asks you.

`kabto web` refuses addresses on your computer and in your own network, also behind another name or a redirect.

## What was tried

All of it with stand-ins: made-up answers in the shape that Wikipedia, Open-Meteo and GitHub are known to give, and a server on the same computer for `kabto web`. The real services were not reached yet. If one of them answers in another shape, Kabto says so and uses nothing of it.
