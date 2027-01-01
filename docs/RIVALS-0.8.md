# The first minute in other apps, and what 0.8 took from them

Looked at on 1 January 2027, from their docs and from reviews: not from running each app. One reviewer is one person on one
computer, so a praise or a complaint below is a hint, not a count.

## What they do

| App | The first minute | Praised | Complained about |
|---|---|---|---|
| [LM Studio](https://lmstudio.ai/docs/app/basics) | Discover tab: curated models or a search, download, then load the model in Chat (Ctrl+L). | Not read: the docs only describe the steps. | Not read. Our own reading: two steps before the first answer, download, then load. |
| [Jan](https://www.storagereview.com/review/jan-v0-8-6-hands-on-running-local-llms-on-windows) | No account. Asks about usage data, then offers one recommended model (2.8 GB). A notice says when the download is done. The Hub shows size, quantization and a green "Fits" label per model. | "One installer, one model download, and a few clicks"; size and fit shown [before the download](https://www.storagereview.com/review/jan-v0-8-6-hands-on-running-local-llms-on-windows); choice guided by RAM ([review](https://dev.to/jovan_chan_9500711396d4e6/jan-ai-review-2026-13ei)). | About 1 GB of memory for the app itself; adding a .gguf by hand is clumsy. |
| [Ollama app](https://www.windowscentral.com/artificial-intelligence/ollamas-new-app-makes-using-local-ai-llms-on-your-windows-11-pc-a-breeze-no-more-need-to-chat-in-the-terminal) | A model list in the chat window. Picking a model and sending a message pulls the model first. | Simple chat, no terminal, files dropped into the chat. | The download button did nothing yet; the review describes no progress indicator. |
| [Msty](https://www.promptquorum.com/power-local-llm/msty-hands-on-test) | First screen: one local model (3.6 GB) with "Download & Get Started", or connect a provider. Model cards say "Should run fast on this Mac · ~3.2 GB memory needed, 16.8 GB available". | The fit hint on each card; reusing the models of Ollama. | The first screens do not say what the app is for; no clear sign that a connection worked. |
| [WebLLM](https://web.dev/articles/ai-chatbot-webllm) (chat in the browser) | The model is downloaded before the first use (1.4 GB for a 3B model), shown with a progress callback, then kept in the Cache API and works offline. | Nothing to install, offline after the first time. | Each site downloads its own copy; a large first download. |
| Open WebUI, HuggingChat, Venice | Searched, not read closely: [Open WebUI](https://docs.openwebui.com/features/chat/) starts from a server that someone already set up; HuggingChat needs an [account](https://discuss.huggingface.co/t/hugging-chat-page-stuck/177591). Venice's review pages did not load. | | |

## What Kabto 0.8 already had

A question that waits for the download; size, time on this line and what to expect, shown before the yes; Pause and go on;
a download that goes on after a closed tab or a lost line; the percent in the tab title; Games, 3D and Teach while waiting;
Ollama, LM Studio and Jan found on the computer; Works offline and Downloaded.

## What this branch adds

1. **A download that goes quiet says so, and starts again by itself.** Ollama was criticized for waiting without a sign.
   Kabto had a gap of its own: a connection that stays open and sends nothing held the download for ever, with a bar that
   did not move. Now the worker asks again from where it is after 30 seconds without a byte, and after 10 seconds the line
   under the bar says that nothing has arrived and that Kabto keeps trying. The last number of a burst is shown too, so a
   quiet line does not show an old one. Test: `first_silent_line`.
2. **The tab says when the download ended**, the way Jan shows a notice: "✓ Model ready" (or "Download stopped") stands
   before the title of the tab while the person is elsewhere, and goes when the tab is seen. No browser notification, so no
   permission is asked. Test: `first_tab_mark`.
3. **"It fits" before the download**, like Jan's "Fits" and Msty's memory hint: the card says how much room this browser
   still has. Only what the browser reports for storage; Kabto does not claim the model will be fast. Test: `first_fits`.

## Not done, worth a look

- Msty and Jan show memory fit per model. Kabto only knows `navigator.deviceMemory` in Chrome, rounded; a claim about speed
  would need measurements on real devices.
- Download speed in MB/s next to the time left (LM Studio, Jan).
