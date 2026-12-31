# Works with

Kabto speaks two open standards: the OpenAI format for models, and MCP for tools. So it works with programs that nobody made for it.

## Programs we tried

| Program | What it does | How to use it with Kabto |
| --- | --- | --- |
| [Ollama](https://ollama.com), [Jan](https://jan.ai), [LM Studio](https://lmstudio.ai) | Run open models on your computer | Open Models in the app and follow the steps |
| [9router](https://github.com/decolua/9router) 0.6.5 | One address for many model services | Through the bridge, below |
| [Headroom](https://github.com/headroomlabs-ai/headroom) 0.46.0 | Makes long tool results shorter before the model reads them | Between Kabto and your model, below |
| MCP programs, such as the file server of the MCP project | Give the model tools | Through the bridge: [Extensions](extensions.md) |
| Programs that speak the OpenAI format | Chat windows, editors, scripts | They can use a small model you trained: [kabto serve](command.md) |

Ollama, Jan and LM Studio were tried with stand-ins that answer the way they do. The others were started and used for real, on Linux.

## The bridge

Most programs on your computer do not answer web pages, for good reason. The `kabto` command stands in between: it answers only Kabto, only on this computer, and only with an address that is new each time.

```
kabto bridge http://localhost:20128/v1
```

It prints an address. In the app, open Models, then Other service, and paste it. For 9router there is a place under More programs. The command is not published yet: it comes with version 0.2. [The kabto command](command.md) says how to get it and what else it does.

Not sure what blocks what? `kabto doctor` looks at Ollama, LM Studio, Jan and llama.cpp on your computer and gives the line to type for each problem. Often the short way is `kabto open`: the app then comes from your own computer, and Ollama and Jan accept that without any setting.

### Several MCP programs at once

Other apps keep their MCP programs in a file with `mcpServers`. The bridge reads the same file:

```
kabto bridge --config mcp.json
```

Every program in it gets its own address, with one token for all. What cannot be used is named. More in [The kabto command](command.md).

### 9router

```
9router --host 127.0.0.1
kabto bridge http://localhost:20128/v1
```

Without `--host`, 9router also answers other devices on your network. Your messages go to 9router, and from there to the service you chose in it. Some of its connections use the login of a subscription: read the terms of that service first.

### Headroom, in front of Ollama

```
headroom proxy --openai-api-url http://localhost:11434
kabto bridge http://localhost:8787/v1
```

Useful when extensions send back long lists. In our test, 400 lines of a table went from 42 KB to 12 KB. It changes what the model reads, so an answer can miss a detail that was cut.

## Other apps with your models and skills

Kabto locks nothing in. A skill is a SKILL.md file, a model you trained is a GGUF file, and a game is one HTML file. An agent such as [OpenHands](https://github.com/OpenHands/OpenHands) can use the same Ollama models at the same time.
