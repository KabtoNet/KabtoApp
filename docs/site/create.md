# Create a picture or a video

Say what you want to see, and an open model makes a picture or a short video of it. It runs at a service, with your own Hugging Face token, and it costs money there.

We tried this only with stand-ins for the services. We have not confirmed that they answer a web page. If yours does not work, tell us what the app says.

## How it goes

1. Open **More**, then **Create**.
2. Write one sentence. Kabto picks a model: one for pictures, or one for videos when your sentence asks for a video. You can choose another one from the list.
3. The first time, paste a token from huggingface.co. Give it one permission: *Make calls to Inference Providers*. It stays in the tab.
4. Read what stands above the button, then press it.
5. Save the result. Kabto keeps nothing: it is gone when you close the tab.

## Models

| Model | Maker | Makes |
| --- | --- | --- |
| Qwen-Image | Alibaba | Pictures |
| FLUX.1 Krea, FLUX.1 dev | Black Forest Labs | Pictures |
| HunyuanImage 2.1 | Tencent | Pictures |
| Wan 2.2 5B | Alibaba | Videos |
| HunyuanVideo | Tencent | Videos |

Kabto first asks Hugging Face who runs the model today. If nobody does whom Kabto can ask, it says so, and your sentence is not sent. Qwen-Image and Wan have the Apache-2.0 license. The others have licenses of their own: read them before you use a result for work.

## What it costs

Kabto does not know the price. The service that runs the model, fal or WaveSpeedAI, sets it. Hugging Face takes it from the credits of your account and says that it adds nothing. A free account has no credits and has to buy some first. Read [their page about prices](https://huggingface.co/docs/inference-providers/pricing), as we did on 31 December 2026.

If you press **Stop** while it is being made, the service may finish it and charge for it.

## Who sees it

- Your sentence goes to Hugging Face, and to fal or WaveSpeedAI.
- Your token goes to Hugging Face only.
- The finished file comes from the service that made it, which sees your IP address.
- Your chats, files and other keys are not sent.

## What does not work

- **Higgsfield.** It has a server for AI programs (MCP) where you sign in with your account. Kabto cannot sign in to an extension with an account yet, so it does not work here. From January 2027, Higgsfield says, a new program also needs a public page about itself for this. We have not seen whether its server answers web pages. We have no partnership with Higgsfield.
- **On your own device, for free.** Not yet. There are files of one small model, Janus Pro 1B, made for browsers. We could not run them, so we do not offer them.
- Changing a picture you have, or beginning a video with one.
