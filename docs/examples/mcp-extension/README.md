# Add an extension

An extension gives the model tools. It is a server that speaks [MCP](https://modelcontextprotocol.io), an open standard, so it also works with other apps. `server.mjs` here has two tools: `add_note` and `list_notes`.

## Try it

1. `node docs/examples/mcp-extension/server.mjs`. It prints an address.
2. In the app, open **Extensions** and press **Add an extension**. Paste `http://localhost:8098/mcp`, give it a name and press **Connect**.
3. Ask in the chat: "Note that the printer comes on Friday." You need a model that can use tools. Without one, use the [stand-in](../provider/README.md) and write `note: the printer comes on Friday`.
4. Kabto stops and shows the server, the tool and the exact data. Nothing is sent before you press **Allow once**.

The server answers only pages on this computer, so this works with your own copy of the app. The published app reaches it through the bridge, as a program:

```sh
cargo build --release
target/release/kabto bridge node docs/examples/mcp-extension/server.mjs --stdio
```

It prints an address and a token. Paste both in the app.

## Make your own tool

Change `TOOLS` in `server.mjs`. A tool is:

- **name:** letters, numbers and `_`.
- **description:** when to use it. The model reads this to decide, and so does the person.
- **inputSchema:** the data it takes, as JSON Schema. Describe each field.
- **run:** gets the data, gives a text. The model can send anything, so check it. When something is wrong, throw an error with a sentence that helps: the model reads it.

Stop the server, start it again, and press **Connect again** in Extensions. When a tool that was there before has changed, Kabto turns it off until the person has looked at it.

## What Kabto expects

- **Streamable HTTP.** One address that takes `POST`. The four messages in `answer()` are enough for a server with tools. Versions from 2025-03-26 to 2026-07-28 work. The older kind, HTTP with SSE, does not.
- **CORS.** The answer to `OPTIONS` allows the headers in `server.mjs`. Without that, the browser does not let any web page in, and Kabto says that the server did not answer.
- **Know who calls.** Any web page can send requests to a server on your computer. This one refuses pages it does not know. Yours should too, or ask for a token: Kabto sends it as `Authorization: Bearer`.
- **Text.** Only text goes to the model. Pictures and links in a result are named, not loaded.
- **Limits.** 40 tools for one server, 1,000 characters for a description, 32 KB for the data of a call. Of a result, the model gets the first 20,000 characters.

## Check it

```sh
node docs/examples/check.mjs
```

It connects with the code of the app, sees that a call without a yes is refused, and then runs one.

A tool that belongs in the app itself is another matter: it has to work on the device or say where it goes, and help many people. The two that are there are in `BUILT_IN` in `app/js/extensions.js`. Open an issue first.
