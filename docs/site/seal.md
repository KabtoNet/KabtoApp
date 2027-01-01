# Seal: who made it, and since when

People pass around games, skills, models and texts made with AI. Whoever gets one cannot tell who made it, or whether someone changed it on the way. A seal answers both.

A seal should still count in twenty years. So it is signed in a way that a quantum computer is not expected to break, and [X Layer](https://web3.okx.com/xlayer), a public blockchain, can check that signature itself and keep the time.

## Check it yourself

You need a browser and a minute. No account, no wallet, no AI model and no file of yours.

1. Open [the example](../app/check.html#example). The check runs by itself: a small skill of two sentences, as it was sealed. Your browser asks X Layer about its signature.
2. Press **With one letter changed**. It turns "not" into "now", so the skill says the opposite. The check fails.
3. Change the text yourself and press **Check my version**.
4. Press **Under a false name**. The file is the real one, but somebody wrote another name of the maker into the seal. Now the signature fails, on your device and on X Layer.
5. Press **Three files, tampered**. One file was changed, one is missing and one was added. The check names each.

Under every answer, **How this was checked** lists the steps with their numbers. You can do them again without us:

| Step | What is compared | Without Kabto |
| --- | --- | --- |
| Fingerprint | The SHA-256 of the file with the one in the seal | `sha256sum` or any other tool |
| Maker | The code, worked out from the two public keys in the seal | The rule is in [the contract](https://github.com/KabtoNet/KabtoApp/blob/main/contracts/README.md) |
| Signature | ML-DSA-65 over fingerprint, note and maker | Any library for FIPS 204, or one of the two command line checks below |
| X Layer | The same signature, by the check built into the chain | `eth_call` to `0x786c617965720000000000000000000000000100` |
| Time | What our contract has on record | `eth_call` to the contract |

The examples are signed with **demo keys**. They were made for these examples and not kept, they belong to nobody, and their seals are not on record. So the time says "Not recorded".

## Seal a file

1. Open Seal in the app and make a key. Save the backup file and write down its password.
2. Choose a file, or press Seal it in Games, Skills or Teach.
3. Save the seal, a small file that ends in `.seal.json`. Give it to people together with your file.

Your file stays on your device. Only its fingerprint, a SHA-256, is signed.

## Seal a folder

Choose a folder, or several files, and they get one seal. The seal holds a list with the name and the fingerprint of every file, and one record on X Layer covers all of them. Up to 5,000 files fit.

Put the seal in the folder and give people both. Hidden files that a system makes by itself, such as `.DS_Store`, and the folder `.git` are left out, and the app says how many.

Everyone who gets the seal can read the names in the list.

## Seal your words

Say something now that nobody can change later, you included: a promise, a forecast, a statement.

1. In Seal, write the words, up to 1,000 letters, and press Seal the words. The first time, you make a key on the way.
2. Press Record it on X Layer. Your wallet asks you first and pays a small network fee.
3. Send the link. It shows the words, the key that signed them and since when they are on record.

Only want to see it work? Press **Try it with a key for one time**. There is no password and no file, and the key is thrown away after this one seal. Then press **See what others see**. Such a seal shows that the words are unchanged, not that they are yours.

You can also press **Link to check it**, then **Save as a picture**. The picture shows your words, the time and your key. Anybody can fake a picture, so it carries a code that opens the check. Very long words leave no room for the code.

The words themselves are in the part of the link after `#`, which a browser does not send to our server. X Layer keeps only their fingerprint. Whoever has the link can read them. Letters that cannot be seen, or that turn the text around, are written out on the page of the check, so that nobody reads something else than what was sealed.

Without a record the signature still counts, but nobody can tell when you wrote it. Sealed words can still be wrong: a seal shows who said something and when, not that it is true. And someone can seal many different forecasts and show only the right one.

## Seal an answer of an AI

A small model answers one question on your device, and you seal the answer. Whoever gets the link can check the seal, and ask the same model again to see if it really says that. [How it works](check-answers.md).

## Check a file

Choose the file and its seal together. The app looks at both on your device and then asks X Layer to check the signature too. That is free and needs no wallet.

A seal shows **which key** signed and that nothing changed since. It does not show the name of a person. So compare the code of the maker, such as `K7QF-29XM-4C8T-H1RB`, with the one they show on a page you trust. It also does not show that a file is safe or true.

If X Layer does not answer, the check on your device still counts. But then nobody can tell you whether the key was ended or stolen.

## Check a folder

Choose the folder, with the seal in it. The app names the files that were changed, that are missing and that were added. A file that only got another name counts as missing and added, and a line says where it went. Two files that changed places are found too. You can also check one file, or some files, out of the list with the same seal. Then the app says which ones of the list you did not choose.

A file that is right but has another name than in the seal gets a line that says so.

## Skills

Import a skill together with its seal, or from GitHub, where Kabto looks for `SKILL.md.seal.json` beside it. Your device checks the seal before you save the skill, and the result stays beside the skill: sealed, with the code of the maker, or changed since it was sealed, or a false seal, or none. A skill is never refused because of its seal. [More about skills with a seal](skills.md#a-skill-with-a-seal).

To seal a skill of your own, open it in Skills and press Seal it. Give people the exported `SKILL.md` and its seal together.

The built-in skills can carry one seal of the Kabto project, in `app/skills.seal.json`. It holds a list with one line for each skill, so a change of one skill shows on that skill alone. Only a seal from the key of the project, written into the app, counts as ours. The project has not sealed them yet: each built-in skill says Not sealed yet. The owner seals them with `node skills/seal.mjs` and the backup of the project key, which stays outside the project. `node skills/seal.mjs --check` says whether the seal still fits.

Extensions are not sealed. An extension is a server that you add by its address, not a file. What Kabto does instead: it keeps a fingerprint of every tool a server shows, and turns a tool off when its description changes, until you have read the change.

## Check without the app

[This page](../app/check.html) does only the check. It needs no account and no wallet.

A maker can give you a link to it. There are three kinds:

- **A link with a seal in it.** Then you only choose the file. The seal is in the part of the link after `#`, which a browser does not send to our server. Such a link has about 7,300 letters, because post-quantum signatures are large. That is fine behind a button on a website, but too long for a message.
- **A short link**, a few hundred letters when there is no list in it. It works once the seal is on record: the page reads the signature from X Layer and checks it on your device.
- **A link that names a maker.** The page then says whether a seal is from this maker.

A link says only what the page around it is worth. When a stranger sends one, compare the code of the maker.

## For your own website

Under Your maker key there is a small block of HTML, or text, with your code and a link that names you. Put it where people get your files. After sealing, Link to check it gives you a link or a button for that one file.

## For people who publish software

`docs/examples/seal/check-seal.mjs` in our source code checks a seal on the command line, for one file or a whole folder. It is one file, needs only Node and the signature kit of X Layer, and gives an exit code that a script can use.

`check_seal.py`, beside it, checks one file with Python and OpenSSL, a library by other people than the one in the app. Both have to give the same answer.

## Put the time on record

The date in a seal is only what the maker says. To prove that it existed no later than a moment, by the clock of X Layer, record the seal there. Your own wallet asks you, and you pay a small network fee in OKB. Kabto never sees the key of your wallet, and the transaction carries no money.

Our contract is on X Layer since 31 December 2026, at `0x2f9D654C82d59C041d2d51049933100b12747b1C`. [This page](../app/xlayer.html) asks X Layer and compares it with its source while you look. Everything else on this page works without it, except ending a key and the short links.

Before your wallet is asked, the app says about how much the fee is, and stops when your wallet has too little OKB. It says "on record" only when the contract itself has the seal, not when a wallet says so.

This becomes public for good: the fingerprint of the file, the fingerprint of the note, your public maker keys, the time and the address of your wallet. The file and the words of the note do not.

## Why these signatures

Most signatures of today, those of wallets included, could be forged by a large quantum computer. None exists yet. A payment is over in seconds, but who made a file, and when, is a question people ask years later. So a seal uses two methods that such a computer is not expected to break, both standards of NIST:

- **ML-DSA-65** (FIPS 204) signs every seal. It is quick.
- **SLH-DSA-SHA2-128s** (FIPS 205) can do one thing: end your key and name the next one. It rests on hashes alone, so it still works if a weakness is found in the first.

X Layer has both checks built in since 23 December 2026. Kabto Seal is made for that.

Your wallet still signs its transaction in the old way, so the transaction itself is not post-quantum. That is not what a seal rests on: a forged wallet could pay for a record, but it could not make your seal.

### Ready for post-quantum wallets

OKX has said that OKX Wallet will get a post-quantum update. The contract does not care which kind of account sends a record: it checks the seal with the post-quantum checks of X Layer, and keeps the address of the sender only as a note of who paid. So when a wallet signs its transactions with a post-quantum key, a record becomes post-quantum from end to end, with no change to the contract or to the seals made before. Until then, the part that must last, the seal, already is.

## What you sealed

The app keeps a list of what you sealed, only in this browser. There you can save a seal again, record it later or get its link. Save the list as a file to keep it: a browser that is cleaned forgets it. When you add a file, every seal in it is checked first.

## Lost or stolen

Open your backup once after you made the key. The app reminds you until you did. Then you know that the file and the password are right.

- **New device:** Use a backup, in Seal.
- **Stolen key:** End this key. It needs the backup file, because the second key is only there. On X Layer new seals of that maker are then refused, also honest ones that were never recorded. Those already on record stay. You can also say since when it was stolen: everyone who checks a record from after that moment gets a warning.
- **A new key instead of an old one:** make the new one, then choose End this key with the backup of the old one. The old one then names the new one.
- **No backup:** nobody can bring the key back, we neither.

## What we tried against it

Each of these is a test. On 30 December 2026 all of them passed, on a test chain with the real contract. The two checks built into X Layer were stand-ins there.

- **The file:** one letter changed, another file, two files of a folder that changed places, a file added or taken away. The check says so and names the files.
- **The seal:** one bit of the signature changed, other words in the note, the seal of one file put on another, the list of a folder changed or taken out. Refused.
- **The maker:** either of the two keys exchanged, or somebody who writes your name into their own seal. The code of the maker is then another one.
- **The link:** cut off, changed, or pointing to a transaction of somebody else. It never says good.
- **The wallet:** on another network, without OKB, or one that says "done" when it is not. The app believes the contract, not the wallet.
- **A stolen key:** once you end it, new records are refused. Only the second key can end it, and an end that was signed for one chain does not count on another.
- **X Layer:** silent, or with its checks switched off. The app says so, and the check on your device stands.

What a seal cannot stop: a thief who has your key can sign until you end it. And a person can seal a file that somebody else made.


## Look for yourself

[This page](../app/xlayer.html) makes two keys in your browser and asks X Layer about them, and compares the contract with its source. Below that it lists every seal on record, newest first, read from the contract while you look. A record is one seal and a maker is one key, so the list does not count people. **Check these signatures here** reads the keys and signatures out of those transactions, and your own device checks each one, without believing the contract. The contract has no owner, takes no money and cannot be changed.

The signatures come from the kit of X Layer and the library `@noble/post-quantum`. Our contract was tested in a real virtual machine and reviewed by an AI model that did not write it, but not by an outside firm. X Layer can switch its built-in checks off. Then nothing new can be recorded for that time, but a seal can still be checked on your device.
