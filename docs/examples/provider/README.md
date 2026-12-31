# Add a model provider

A provider is a place where a model runs. If it speaks the OpenAI format, a new one is one line.

## First: run the app without a model

`server.mjs` stands in for a model server. It says back what it was sent, so you see what the app does without a download, an account or a key.

1. In one terminal, `node docs/examples/provider/server.mjs`. It prints an address.
2. In another, build and open the app: see [CONTRIBUTING.md](../../../.github/CONTRIBUTING.md).
3. In the app, open **Models**, then **Other service**. Paste `http://localhost:8099/v1` and press **Connect**.
4. Go back to the chat and write something. Write `show`, and it answers with the exact messages the app sent.

It answers only pages on this computer, and the desktop app.

## Do people need a provider of their own?

Any address in the OpenAI format already works through **Other service**. A provider of its own is worth it when many people use the service and it needs its own steps. Two things to find out before you begin, with a source for each:

- **Does it answer web pages?** The browser asks the service for permission (CORS). When the service says no, no code of ours can help. For a program on the computer, `kabto bridge` can.
- **Where do the messages go,** and who keeps them? The app has to say it before anything is sent.

## One line

This adds a service named `example`. In **`app/js/providers.js`**, in `TABLE`, among the others:

```js
  { id: 'example', name: 'Example', base: 'https://api.example.com/v1', needs: true, web: 'yes', key: 'https://example.com/keys', docs: 'https://example.com/docs', privacy: 'https://example.com/privacy' },
```

The comment at the top of the file says what each word means. The service then stands in **Models**, under "More services", with its address, the page for its key and general steps.

`web` decides whether people see it. Write `'yes'` only after you got an answer from it in a real browser. Leave it empty when you have not: the app then knows the name of the address, does not offer it, and says that this is not confirmed. That is why some services in the table have no row. If you have an account at one of them, try it and tell us: that is a good first contribution.

**If it needs steps of its own,** add them in `app/js/words.js`, in `W.connect`, under the same id:

```js
    example: {
      line: "Open models, run by Example.",
      privacy: "Your messages go to Example, with earlier messages from the same chat.",
      steps: ["Sign in at example.com and make a key.", "Paste the key here and test."],
    },
```

## Check it

```sh
node docs/examples/check.mjs     # says what is missing in the line
sh build.sh
python3 tests/app_test.py
```

Then with your own eyes: open **Models**, connect it, ask something, stop the server and ask again. The error should tell a person what to do.

## Also

- How much of a chat is sent at once is in `roomFor()` in `app/js/main.js`. A name that is not there gets a small room.
- A service that sends errors in its own words: `toError()` in `llm.js`.
- Write it in `docs/site/models.md`, then run `python3 site/build_docs.py`.
- In your pull request, say what you tried with the real service, and what you could not try.
