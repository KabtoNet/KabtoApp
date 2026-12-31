# The contract of Kabto Seal

A seal says who made a file and that nobody changed it. It should still count in twenty years, when signatures like those of today's wallets may be forged. So it is signed with post-quantum signatures, and X Layer can check those itself: a contract does not have to bring its own code for it.

[`KabtoSeal.sol`](KabtoSeal.sol) keeps, for each maker and file, the time a seal was brought and the fingerprint of its note. It calls the two signature checks that are built into X Layer:

| | Address | Input | Used for |
| --- | --- | --- | --- |
| ML-DSA-65, FIPS 204 | `0x786c617965720000000000000000000000000100` | key 1952, signature 3309, message 32 | every seal |
| SLH-DSA-SHA2-128s, FIPS 205 | `0x786c617965720000000000000000000000000101` | key 32, message 32, signature 7856 | ending a maker, naming the next |

No owner, no upgrade, no fee. It takes no money, and money sent to its address would be lost.

**Address:** `0x2f9D654C82d59C041d2d51049933100b12747b1C`, on every chain that has the proxy below. It follows from the code, by the usual proxy `0x4e59b44847b379578588920cA78FbF26c0B4956C` with salt 0. So anyone can put it there, and nobody can put anything else there.

**What a maker is:** `sha256("Kabto Seal v1 maker\n" + sha256(ML-DSA key) + SLH-DSA key)`.
**What is signed:** `sha256("Kabto Seal v1 seal\n" + maker + sha256(file) + sha256(note))`. No chain in it: a seal is also good without any chain.
**What ends a maker:** `sha256("Kabto Seal v1 retire\n" + chain id + contract + maker + next maker + since)`, since as 8 bytes.

## Is it on the chain?

Yes, on X Layer since 31 December 2026: [the transaction](https://www.okx.com/web3/explorer/xlayer/tx/0x9ea6363b1f14a8a425ab959bdbee4078776da4cc37ca585829794befea852a78). Do not take our word for it.

Open [the page that asks X Layer](https://www.kabto.cloud/app/xlayer). It checks both signature checks with fresh keys, compares the code at the address with this source, and offers to put the contract there when it is missing. `?chain=1952` asks the testnet.

## Build and test

```sh
npm install solc@0.8.30 @noble/post-quantum@0.7.1 @noble/hashes@2.4.0 @ethereumjs/evm @ethereumjs/common @ethereumjs/util
git clone https://github.com/okx/xlayer-sdk && cp -r xlayer-sdk/pqc/js node_modules/xlayer-pqc
node contracts/build.mjs                    # writes KabtoSeal.json and app/seal-contract.json
node contracts/test.mjs                     # 66 checks in a real EVM, with real keys and signatures
node contracts/chain.mjs 8545 & node contracts/chain.mjs 8546 empty &
sh build.sh && python3 contracts/app_test.py   # the app, a stand-in wallet and the contract together
KABTO_PORTS=8645,8646 python3 contracts/app_test.py   # when the two chains listen on other ports
python3 contracts/prize_page_test.py        # the page of the prize: it starts its own two chains, with a stand-in token
```

[`film/film.py`](film/film.py) makes the film about Seal from the real app and the same test chain. It says so in the picture.

In these tests the two built-in checks are stood in for by the library that X Layer's kit uses. The real ones are asked by the page above.

A change of the source changes the address. Then put the new one in `CONTRACT` in `app/js/seal.js`; `chain.mjs` says whether it fits.

## What the 66 checks try

| Somebody tries | The contract |
| --- | --- |
| One bit of a signature changed, at its beginning, in the middle, at its end | refuses |
| A seal moved to another file, or with other words in its note | refuses |
| The first or the second key of the maker exchanged | refuses |
| The same seal twice | refuses |
| To end the key of somebody else, or with an end made for another chain | refuses |
| To change who comes next, or the time of the theft, in a signed end | refuses |
| A new seal after the end, a second end, an end that goes back to a maker that has ended | refuses |
| To send it money | refuses |
| A chain without the two checks | gives no answer, instead of a false no |

`app_test.py` goes on where the contract stops: changed files and folders, damaged links, a wallet that lies, a chain that is silent.

## Known limits

- One review by an AI model that did not write the contract, on 30 December 2026. Its findings are fixed. No review by an outside firm.
- A record costs about 236,000 gas in all, the end of a maker about 338,000, mostly for the size of post-quantum signatures. The network price decides the rest.
- **X Layer can switch its two checks off.** Then nothing new can be recorded and no maker can be ended until they are on again. What is on record stays readable, and a seal can still be checked on any device.
- The time is that of the block, set by the operator of the chain.
- "On record since" is about one maker. It does not say who was first: anyone who has a file can seal it as their own maker.
- `by` in an event is whoever sent the transaction, not the maker.
- `next` is only what the ended maker says. The next one has not agreed to it. Follow it forwards, and never count the seals of the first as seals of the second.
- An end counts on one chain and in this contract only.
