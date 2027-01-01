# Kabto Seal at the X Layer Post-Quantum Hackathon

**Kabto Seal** tells anyone who made a file, a skill or a text, whether it changed since, and since when it exists. Each seal is signed with post-quantum signatures, and X Layer checks them itself with its built-in ML-DSA-65 and SLH-DSA checks.

It lives inside [Kabto](https://www.kabto.cloud), a free and open-source app for open AI models. No account is needed, and no wallet either, except to put a seal on record.

## Try it in one minute

1. Open [the check page](https://www.kabto.cloud/app/check.html#example). A small skill of two sentences is checked as it was sealed.
2. Press **With one letter changed**. "not" becomes "now", and the check fails.
3. Press **Under a false name**. The signature fails, on your device and on X Layer.
4. Under every answer, **How this was checked** lists each step. [seal.md](site/seal.md#check-it-yourself) shows how to repeat them without Kabto: `sha256sum`, `eth_call` to the precompile `0x786c617965720000000000000000000000000100`, and a check with OpenSSL.

## On X Layer mainnet

- The contract: [`0x2f9D654C82d59C041d2d51049933100b12747b1C`](https://web3.okx.com/explorer/x-layer/address/0x2f9D654C82d59C041d2d51049933100b12747b1C), on the chain since 31 December 2026. [This page](https://www.kabto.cloud/app/xlayer.html) compares the code on the chain with its source while you look.
- The source and its tests: [contracts/](../contracts/README.md).
- Transactions: [the contract put on the chain](https://www.okx.com/web3/explorer/xlayer/tx/0x9ea6363b1f14a8a425ab959bdbee4078776da4cc37ca585829794befea852a78), [the first seal on record](https://www.okx.com/web3/explorer/xlayer/tx/0x1b3fdcac8844b76f97e8d079a76ade7896c14ddd90d11dfdf21c0eb1c968085f) (31 December) and [a seal of 1 January](https://www.okx.com/web3/explorer/xlayer/tx/0x3c65d5207f21c4da7d12b9cc373e71e0ffda0d319e6d285a3ad01b0baed19ebb). [This page](https://www.kabto.cloud/app/xlayer.html) lists the newest ones while you look.
- Ending a key with SLH-DSA was tested, but not done on X Layer itself yet.

## How it uses post-quantum cryptography

- **ML-DSA-65** (FIPS 204) signs every seal: the fingerprint of the file, a note, and the maker.
- **SLH-DSA-SHA2-128s** (FIPS 205) can only end a key and name the next one. It rests on hashes alone, so it still holds if a weakness is ever found in the first.
- **X Layer checks both** with its precompiles. The contract only keeps a seal that the chain itself found good. The script that checks a seal without the app uses `xlayer-pqc` from [okx/xlayer-sdk](https://github.com/okx/xlayer-sdk).
- **Ready for post-quantum wallets.** The wallet transaction is not post-quantum today. The contract accepts a record from any kind of account, so once OKX Wallet signs with a post-quantum key, a record is post-quantum from end to end, with no change to the contract or to older seals.

## Who it is for

- **People who get files made with AI:** skills, games, models, documents. They can check who made one and that nobody changed it on the way.
- **People who publish:** makers of skills and software, launchpads and projects that want their files, reports and announcements to be checkable for years.
- **Agents:** Kabto's Agent can check a seal on X Layer by itself and cite the block.

## How it can earn money

The app and checking stay free for everyone. What can be paid, later:

- a service for publishers and launchpads: a badge "sealed" for their pages, and checking at scale through an interface for their own systems;
- help to set up sealing in a release process;
- [Kabto Market](https://www.kabto.cloud/app/market): licences to use a skill at work. The contract sends 95% of the price to the maker and 5% to Kabto. It is written and tested on a test chain, and not open yet.

The $KABTO token is not the business model, and owning it gives no right to anything.

## Built during the hackathon (30 December 2026 to 6 January 2027)

The app existed before. This is what was added during the event, all in [the history of the repository](https://github.com/KabtoNet/KabtoApp/commits/main) and in [the changelog](CHANGELOG.md):

- **30 December:** every attack on the contract listed in [seal.md](site/seal.md#what-we-tried-against-it) passed as a test, on a test chain with the real contract.
- **31 December:** the contract put on X Layer mainnet, and a page that compares it with its source; sealed skills (sealed, changed since, or falsely sealed); the Agent checks a seal on X Layer by itself; answers of an AI that others can check; version 0.7.0.
- **1 January:** every record can be checked again on the device, and a seal with OpenSSL; words sealed without a password; version 0.8.0. Then [Kabto Market](https://www.kabto.cloud/app/market), with a contract that checks a post-quantum signature on every offer (not on X Layer yet), sealing in one step, and version 0.9.0.

## What it does not prove

A seal shows which key signed a file and that nothing changed since. It does not show that the file is safe, true, or that its maker had the right to it. No outside firm has reviewed the contract.

## Team

Kabto is built by one person, KabtoNet ([@KabtoAI](https://x.com/KabtoAI) on X).
