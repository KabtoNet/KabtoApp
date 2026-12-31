# Security

## Report a problem

Please report it in private, not in a public issue: on GitHub, open the **Security** tab of this repository and choose **Report a vulnerability**.

Say what happens, how to repeat it, and which version (the build id is at `/build.json`; the desktop app shows its version in Settings).
Do not send real keys, tokens or other people's chats. Do not test on other people's devices, accounts or servers.
You get an answer from a person. Kabto is a small project: there is no reward programme and no promised delay. The page "Try to break it" is something else: a contract that pays for one forged signature by itself, see [its page in the docs](../docs/site/prize.md).

Only the latest version gets fixes. The desktop app does not update itself: install the new file.

## What Kabto never does

Kabto never asks for a seed phrase or a private key, holds no wallet and never messages you first. Anyone who does that in its name is lying.

Only Seal and its page "Try to break it" can ask your own wallet for a transaction, when you press a button such as Record, End this key or, on that page, the one that brings a signature. It carries no money, goes to an address that is written in the code, and your wallet shows it to you first.

Launch asks a wallet for its address and nothing else. The token is made on the site of the launchpad, not by Kabto.

## What counts as a vulnerability

- An answer, a skill, a tool result, a token name or a link that runs code in the app.
- A key or token that leaves for another address than the one it was given for, or that ends up in a chat, an export, an error or a log.
- A call to an added extension that is sent without your approval, or with other data than you were shown.
- An extension, skill or link that adds an extension, changes settings or makes the app contact an address you did not enter.
- A message that goes somewhere else than the app says.
- A text from a model, a link or a loaded file that sets a wallet address in Launch, or a text or a link that sets a share.
- An update that the desktop window puts in place without the signature of Kabto, or that is older than what is there.
- A file in `app/vendor/` that differs from `SHA256SUMS`, or a release file that differs from its published sum.

These are known limits, not vulnerabilities:

- A model can be wrong, and text it reads can mislead it. Check before you act.
- A server you add sees what you approve, your IP address, and its token. Kabto cannot check what it does with them.
- "Allow for this chat" approves later calls of that tool without asking. They stay visible in the chat.
- A program or browser extension with access to your browser can read your chats, the documents in your library and your keys. Chats and documents are not encrypted on your device.
- A document in the library can hold orders for the model. It is marked as material, not as instructions. That helps and is no guarantee.
- A temporary chat is not saved by Kabto. The model you use still gets it.
- Desktop builds are not signed. A SHA-256 sum shows that a file did not change; it does not prove who made it.

## For contributors

Run `python3 tests/vendor_check.py` before a release.
