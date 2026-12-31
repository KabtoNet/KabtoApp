# Answers others can check

Somebody shows you a picture of what an AI said. Did it really say that? A picture cannot tell you. With Kabto you can ask the same model again and compare.

## Get an answer that others can check

1. Open [Seal](../app/#v=seal) and press **Seal an answer of an AI**. Or, under an answer in a chat, open the menu **Other ways to answer** and choose **An answer others can check**.
2. Write one question, up to 500 letters, and choose a model. It is downloaded once: 367 or 519 MB.
3. Press **Get the answer**, then **Seal this answer**. The first time, you make a key.
4. Send the link.

The model answers the question alone. It does not see the rest of your chat. The answer in your chat was made in another way, so this one can be different.

Whoever has the link can read the question and the answer. They are in the part after `#`, which a browser does not send to our server.

## Check one

1. Open the link. The page shows the question, the answer and which model gave it.
2. The page first checks the seal: did anybody change a word since?
3. Press **Ask the model again**. The same model is downloaded once and gets the same question, on your own device. No account, and the question goes nowhere.

| It says | It means |
| --- | --- |
| Yes, the same answer | Word for word, and all the numbers the model worked out on the way are the same too |
| The same words, other numbers | Another engine can do that, or somebody changed the record |
| No, another answer | On your device the model says something else. You see what, and where it begins to differ |

A person can invent an answer and seal it with their own key. Then the seal is good, and the second check finds the lie.

## Why it works

A chat model normally picks its words with some luck, so the same question gives another answer each time. Here it always takes the most likely word. It also runs on the processor, not on the graphics chip, because graphics chips round numbers in different ways.

The record names the exact files of the model and of the engine, and holds one fingerprint of all the numbers. So a person who wants to can compare more than the words.

## What it does not show

- **That the answer is right.** These models are small and make many mistakes. It shows only that this model says this.
- **What ChatGPT, Claude or another online service said.** Nobody outside can run those again. It works with two small models: SmolLM2 360M and Qwen 2.5 0.5B.
- **That the question was fair.** Somebody can try many questions and show you one.
- **A long talk.** One question, and an answer of about 100 words.

## What we tried

We asked a real model, SmolLM2 135M, four questions in Chromium on one Linux computer, set up in four ways: with several threads, with one, without the newer parts of the processor, and with a simpler compiler. All words and all numbers were the same. This model is a smaller sister of the one in the app and stood in for it.

Not tried yet: the two models of the app themselves, Firefox, Safari, phones, computers with an ARM chip such as newer Macs, and two different computers. If you get another answer where it should be the same, [tell us](https://github.com/KabtoNet/KabtoApp/issues), with your browser and your device.

Is the answer itself right? That is another question: see [Check this answer](check.md).
