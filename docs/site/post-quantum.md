# Post-quantum AI

AI moves text between people: instructions, answers, work. You often cannot tell who wrote it, or whether somebody changed it on the way. A signature can. But the signatures of today may be forged by a quantum computer later, and work should still count in twenty years.

So in Kabto the things around the model can carry a signature that a quantum computer is not expected to break. It is called ML-DSA-65, a standard of NIST. Your device checks it, and X Layer, a public blockchain, can check it too.

## What is signed

| | What you can check |
| --- | --- |
| **What the AI is told** | A [skill](skills.md) can come with a [seal](seal.md). When somebody changed it, you see that before you save it. |
| **What the AI says** | You can [seal an answer](check-answers.md) of a small open model. Others ask the same model again and compare. |
| **What the AI does** | The [Agent](agent.md) can seal its whole work: the task, each step, the tools it used and the result. |

A second key, which rests on hashes alone (SLH-DSA-SHA2-128s), can end the first one if it is stolen.

## What it does not mean

- The model itself is an ordinary one. It does not run on a quantum computer, and it is not smarter.
- A seal shows who signed and that nothing changed. It does not show that a text is right or safe.
- Your chats with a service online travel as they do in every browser. Kabto does not add its own encryption to them.
- A wallet signs its transactions in the usual way. Only what Kabto signs is post-quantum.
- "Not expected to break" is what experts think today. Nobody can prove it.
- No outside firm has reviewed our code or our contracts.

## Try it

[Check a sealed file](../app/check.html): one is as it was sealed, one has one letter changed, one comes under a false name. You need no account and no wallet.
