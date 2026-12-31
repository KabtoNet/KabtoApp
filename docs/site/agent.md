# Agent

Write down a task that takes several steps. The model makes a plan, you check it, and then it works through the steps with the tools you turned on.

## How it works

1. Open **Agent**, write the task and press **Make a plan**. You can add files, or choose a collection of your [library](library.md).
2. Read the plan. It has 3 to 7 steps. Change a step, add one, remove one, or ask for another plan. Nothing is done before you press **Start**.
3. The steps are ticked off one after another. Open a step to see what was sent to a tool, what came back, and how long it took. The model may change the steps that are left. The page then shows what the plan was before.
4. At the end there is a result, and under it what is missing: what the model says, and what Kabto itself saw go wrong.

Six tasks to try are on the page. They need no added extension.

## You stay in charge

- **Pause** and **Stop** are always in sight. A pause during a tool call waits for its answer. Press again to end it at once.
- **Add a remark** at any time. The model reads it before its next step. After the end, the same box asks for a change.
- **Limits**: 10 steps, 20 tool calls and 15 minutes, unless you change them. The time you take to answer a question does not count. When a limit is reached, the work stands still and you can raise it.
- Before anything goes to a server you added, Kabto shows the exact data and asks you, as in a chat. "Allow for this task" asks again once another tool has answered or your files were read.
- Kabto stops the work and says why when the model asks for the same thing three times, repeats a result, or keeps changing the plan.

If you close the page, the finished steps are kept. Open the task and press **Go on**. A call that was on its way when the page closed is not simply made again.

## Reading X Layer

The extension [X Layer reader](extensions.md) is on until you turn it off. With it, the Agent can read a token, a transaction or a wallet, and three things more:

- **Who bought and who sold** a token in the last 1, 6 or 24 hours, in its pools on Uniswap v2 and v3 only.
- **Who holds it,** for a young token. An old or busy one gives no list.
- **Whether a [Kabto Seal](seal.md) is right,** from the transaction that recorded it. X Layer checks the signature itself.

Each reading gives its block to the model. The answer is still written by a model, which can leave the block out or get a number wrong: open the step and compare. These tools only read. They have no key and no wallet, and sign nothing. They do not ask you before a call. A public X Layer server sees the address or the transaction, and your IP address.

## Memory

The Agent reads the notes of [Memory](chat.md#memory) at every step, with your task as the question. It does not show how many it used. You can turn Memory off in Settings.

## Which model

A model that is marked "Can use extensions" in Models is the best choice, and larger ones make better plans. Other models get the tools explained in words, which goes wrong more often. Each step sends only the task, the plan and short results, so that a model with little room can follow.

The task, the plan, your notes in Memory and what the tools find go to the model you chose at every step. With a model on this device, they stay on it.

## What it cannot do yet

- It works only while the page is open.
- One task at a time, and not while a chat is being answered: they use the same model and wait for each other.
- It cannot look at pictures.
- It was tried only with a stand-in for a model, not with real ones. How well a real model plans and works is not measured. The X Layer tools were tried only with a stand-in for the chain.

Tasks are kept in this browser. **Export everything** includes them, and **Delete everything** deletes them.
