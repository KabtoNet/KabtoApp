# Models

The model is the AI that answers. You choose where it runs, and that decides where your messages go.

## Where it can run

| Runs on | You need | Your messages go |
| --- | --- | --- |
| In this browser | One download, from about 300 MB to 1.6 GB | Nowhere. They stay on your device. |
| Jan, Ollama or LM Studio | One of these free apps, with a model | To that app, on your computer. If you choose a cloud model there, it sends them out. |
| OpenRouter | An account. Some models are free. | To OpenRouter, then to the company that runs the model |
| Hugging Face | An account and a token. Use can cost money. | To Hugging Face, then to the company that runs the model |
| Other service | Its address, usually a key | To the address you type |

Some companies behind online models keep messages or train on them. Your settings with the service, and the company's own rules, decide.

[Extensions](extensions.md) are separate. When the model uses one, the data for that call goes to its server, whichever model you use.

## The first message

Write, and press send. If no model is there yet, Kabto proposes one under your question, with its size and one button. Nothing is downloaded before you press it. You see how far it is, you can pause, and the answer comes by itself when it is ready. After that, no download is needed.

- On a computer with little memory, or without a graphics chip and with an old processor, Kabto proposes the smallest model first. That one knows only English, so in another language it takes the next one.
- When a model turns out to be too much for the device, Kabto says so and proposes a lighter one.
- The desktop app first asks Ollama, LM Studio and Jan on your computer for their lists of models. When one of them is open and has a model for chats, that one answers, without a download, and Kabto says which. Models that run at a service, such as those with *cloud* in their name, are never taken by themselves. It happens once: if you choose something else, that stays. On Windows, Ollama has to accept the app first: Models shows how.

## Free first

The menu of the message box shows what is free before what costs money:

| | Cost | Account | Who sees your messages |
| --- | --- | --- | --- |
| In this browser | Free | None | Nobody |
| An app on this computer | Free | None | Nobody, unless you choose a cloud model there |
| Larger models online | Free, with limits for a minute and a day | OpenRouter | OpenRouter and the company that runs the model |
| GPT, Claude, Gemini, Grok and others | Paid | OpenRouter, with credit | OpenRouter, and the maker or its host |

When a free model online has reached its limit, Kabto says so and offers the next free one by name. It never changes the model by itself. When your free questions of the day are used up, that counts for all free models there, and Kabto offers a model on your device.

## Any model from Hugging Face

At the end of Models, search the public models by name, or paste a link such as `huggingface.co/Qwen/Qwen3-0.6B`. Open a result, and Kabto says how that model can answer:

- **In this browser**, when it has files for a browser that fit your device. You see the size first. After the download your messages stay on your device.
- **Online**, when a service runs it for Hugging Face. It needs your access token, and use can cost money.
- **On your computer**, with one line for Ollama to copy.

A browser holds about 2.6 GB of files at most, or 900 MB without a good graphics chip. A model that asks you to accept its terms cannot be downloaded by Kabto. We have not tried most of them: if one does not start, tell us its name.

The search asks huggingface.co, which sees your IP address and what you search, not your messages. Nothing is asked before you press a button.

## Find a model

In Models, **Pick for me** asks three questions and gives at most three open models, each with its reason. **See all models** shows the public list of OpenRouter, with search, filters, prices and room for text in words, and up to three models side by side. "Use it" makes a model the one that answers. The first time, you sign in at OpenRouter, and Kabto remembers your choice. When Ollama has the same model and it fits your memory, you can also run it on your computer.

"Open" means that the maker is one of those below and the list names the published files. When Kabto is not sure, it does not say open. Words are worked out from tokens as in English, so prices and room are about right, not exact. The list comes from openrouter.ai when you ask for it, which sees your IP address, and stays on this device for a day. It was tried only with made-up lists in the documented format, not with the live one.

## In this browser

| Model | Download | Needs | Good for |
| --- | --- | --- | --- |
| Qwen 2.5 0.5B | 519 MB | A computer with a recent browser. No graphics chip needed. | Short answers and rewording. Slow, many mistakes. |
| Qwen3 0.6B | 579 MB | WebGPU, about 3 GB of free memory | Quick everyday answers. Still makes mistakes. |
| Qwen3 1.7B | 1.4 GB | WebGPU, 8 GB of memory, a good graphics chip | Longer, more careful answers |
| Qwen3.5 0.8B, new | 665 MB | WebGPU, about 3 GB of free memory | Quick answers, pictures, extensions |
| Qwen3.5 2B, new | 1.6 GB | WebGPU, 8 GB of memory, a good graphics chip | More careful answers, pictures, extensions |
| SmolLM2 360M, new | 367 MB | A computer with a recent browser. No graphics chip needed. | The smallest download without a graphics chip. Very simple answers, in English only. |
| Granite 4.0 1B, new | 1.3 GB | WebGPU, 8 GB of memory, a good graphics chip | Summaries and questions about a text |
| Qwen 2.5 Coder 1.5B, new | 1.4 GB | WebGPU, 8 GB of memory, a good graphics chip | Code: short functions and explanations |
| Bonsai 1.7B, new | 301 MB | WebGPU, about 3 GB of free memory | The smallest download: 1.7 billion weights with one bit each. Not tried on a real graphics chip. Expect mistakes. |
| LFM3 1.7B, new | 1.1 GB | WebGPU, 8 GB of memory, a good graphics chip | 16 languages and extensions. Made by Liquid AI. Not tried on a real graphics chip. |
| LFM2.5 350M, new | 514 MB | A computer with a recent browser. No graphics chip needed. | Short tasks in 9 languages. Not for facts or code. Not tried in a real browser. |

The new ones have not been tried on many computers yet. If one fails, take another and tell us.

Nine have the Apache-2.0 license. The two of Liquid AI have its own, the LFM Open License v1.0: free to use, but a company with more than 10 million dollars of revenue a year may not use them commercially. WebGPU lets a page use your graphics chip. The app checks what your device can run.

The files come from huggingface.co. It sees your IP address and which model you take, not your messages. A paused download goes on from where it was, also after you closed the tab.

The two Qwen3.5 models can use [extensions](extensions.md) and look at a picture. LFM3 1.7B can use extensions, but only reads text. The others only read text.

## On your computer

Open Models in the app and choose Jan, Ollama or LM Studio. The app shows the steps, with the exact address to allow. In short: download a model there, start its local server, and let it accept this page.

On a phone this does not work: the phone cannot see your computer this way.

9router is under More programs. Another program with a server in the OpenAI format? Type its address in Other service. If it does not answer web pages, the bridge helps: see [Works with](works-with.md).

## Models, by maker

One list in Models. First the open ones: Qwen, DeepSeek, GLM, Kimi, MiniMax, MiMo, Hy, ERNIE and Step from China, Gemma, gpt-oss, Llama, Nemotron, Granite, OLMo and River from the United States, and Mistral from Europe. Then closed ones: GPT, Claude, Gemini and Grok, which run only online.

Press **Show**, and Kabto asks openrouter.ai for the models of that maker, with their prices. **Use it** makes one the model that answers. The first time you sign in at OpenRouter. For an open maker the row also shows the models that fit a home computer, the memory they need, the license, and the line to paste in a terminal.

The memory is worked out, not measured: a model with 4 bits for each weight, plus room for a chat. Names and sizes come from the library of Ollama, and licenses from the makers or from two published comparisons, read on 29 December 2026. The largest models, such as Kimi K3.1 Pro, need a data center. Open does not always mean free to use for everything: some have a license of their own.

With a service that has many models, choose a maker first, then the model.

## Pictures

Add a picture with the + button, or paste it. It is made smaller on your device and its hidden data, such as the place it was taken, is removed. Then it goes to the model with your question. If the model cannot see, the app says so.

## Online

- **OpenRouter:** click Connect and sign in there. Each connection creates a new key in your account. Closing the tab forgets it here, but does not delete it there, so remove old keys in your OpenRouter account.
- **Hugging Face:** create a fine-grained token with one permission, "Make calls to Inference Providers", and paste it.
- **Other service:** type its address and paste its key. It must speak the OpenAI format. Some services refuse calls from a web page.

### Services the app knows

Type one of these addresses in Other service, and the app shows its name, where its keys are made and, for most, what it does with messages.

| Service | Address |
| --- | --- |
| DeepSeek | `https://api.deepseek.com` |
| Mistral | `https://api.mistral.ai/v1` |
| Moonshot (Kimi) | `https://api.moonshot.ai/v1` |
| Z.ai | `https://api.z.ai/api/paas/v4` |
| Groq | `https://api.groq.com/openai/v1` |
| Cerebras | `https://api.cerebras.ai/v1` |
| Together AI | `https://api.together.ai/v1` |
| Fireworks AI | `https://api.fireworks.ai/inference/v1` |
| SiliconFlow | `https://api.siliconflow.com/v1` |
| Novita AI | `https://api.novita.ai/openai/v1` |
| Nebius Token Factory | `https://api.tokenfactory.nebius.com/v1` |
| DeepInfra | `https://api.deepinfra.com/v1/openai` |

The addresses come from the documentation of each service, read on 30 December 2026. We did not try these services, and could not confirm that they answer web pages. If one does not, use the same model through OpenRouter or Hugging Face.

## More than one

Every model you connect stays under Set up in Models, and in the menu of the message box. Click one to switch. Nothing has to be typed again in the same tab.

Each key belongs to one service and one address, and goes nowhere else. If you change the address, the key field is empty. Forget removes a connection and its key from the app. The key itself still works at the service until you delete it there.

## When it does not work

| The app says | What to do |
| --- | --- |
| The key was refused | Paste it again, or make a new one |
| No credit left | Add credit, or a way to pay, on the site of the service |
| The model is not available there | Choose another. Services remove old models. |
| Too many requests | Wait. The app says how long when the service tells it. |
| No answer, from a program on your computer | Start it, and let it accept this page. If it cannot, use the [bridge](works-with.md). |
| No answer, from a service | It is down, or it refuses web pages. A page cannot see which. |

## What is kept, and where

- **Chats, notes in Memory, skills and extension addresses** are saved in this browser, on this device. The app does not encrypt them.
- **Connections** (service, address, model) are saved in this browser too, without their keys.
- **Keys and tokens** stay in one tab, one for each connection. They are never put in an export.

You can export or delete your data in Settings.
