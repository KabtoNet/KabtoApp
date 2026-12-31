# 3. Learn from the mistake

At the start the weights are chance and so is the guess. Learning means changing 650,112 weights a little, again and again, so that the guess gets less wrong.

## How wrong is it?

We take a line of your text, hide the next piece and ask for the guess. If the right piece got a high chance, the mistake is small. If it got almost none, the mistake is large. One number says it: the **loss**.

With 512 pieces and no idea, the loss is about 6.2. In the example of the Teach page it falls below 0.4.

## Which way to turn each weight

For every weight we want to know: if I turn it up a little, does the loss go up or down, and how fast? That is its **gradient**.

Trying each weight would take 650,112 runs for one step. Instead we go through the model backwards. The last layer says what it would have liked to receive, the layer before it says the same, down to the first. One way back gives all the gradients at once.

This is easy to get wrong, so a test takes weights from every part of the model, moves each one a little, measures the loss, and compares: `gradients_are_right` in [`model.rs`](../../crates/engine/src/model.rs).

## A small step

Then every weight moves a little against its gradient. Too small, and it takes forever. Too large, and it jumps over the good place. We use AdamW, which remembers the last steps and gives each weight its own pace.

## Several cores

Each processor core works on other lines of your text. Their gradients are averaged, and all take the same step. The command adds them up in the same order every time, so two cores and twelve give the same model, only sooner.

## Try it

Open [Teach](https://www.kabto.cloud/app/#v=teach), press "Try it with small stories", then Start learning. After 5 seconds it writes almost-words. After half a minute, sentences. The two boxes show it side by side.

Next: [Know when to stop](04-know-when-to-stop.md)
