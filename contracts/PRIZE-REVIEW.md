# A second reading of KabtoPrize

This is an inside review. A model that did not write `KabtoPrize.sol` read it line by line, tried to break it in a real
EVM, and wrote down what it found. **It is not an audit.** No outside firm looked at this contract, and nothing here was
tried on X Layer itself. The contract holds tokens that nobody can take back, so read the risks before you fund it.

What was used: `contracts/prize_test.mjs` (57 checks, `KABTO_MODULES=/tmp/seald/node_modules node contracts/prize_test.mjs`),
the library of X Layer's own kit (`xlayer-pqc/ml-dsa`, built on `@noble/post-quantum` 0.7.1) as a stand-in for the check
built into the chain, FIPS 204 for the key and signature encoding, and a stand-in for $KABTO that can misbehave in six ways.

## What was tried, and what holds

**The key.** Every string of 1952 bytes really is a public key. ML-DSA-65 reads a key as 32 bytes of seed and six
polynomials of 256 coefficients packed 10 bits each: 32 + 6 x 320 = 1952, and a 10 bit number has no forbidden value, so
there is nothing to reject. Ten keys, among them all zeros and all ones, were given to the library: it read each one and
simply said no. The key of the contract is 61 sha256 hashes in a row, which is exactly 1952 bytes, and the test works the
same hashes out in JavaScript and compares them with what `key()` returns.

**Is a key of hashes as hard as a normal one?** Almost, and the "almost" was worth finding. There is one class of keys
that anybody breaks without a secret: if the second part of the key (t1) is all zeros, a signature whose z is all zeros
makes the check's answer stop depending on the challenge, so the one free field in the signature can simply be filled in
with the right hash. The test builds that signature and the library accepts it for such a key. The key of the hashes is
not of that kind, and the same signature is refused, by the library and by the contract. That is the good news. The
honest limit: we found one weak class and ruled it out. Nobody proved that there is no other.

**The assembly.** `key()` allocates 1952 bytes and writes 61 words at offsets 0 to 1920, so the last word ends exactly at
the end. Nothing is written past it. The test checks the length word, the offset word and the last hash, and that
`message()` still answers right after that code has run.

**The question put to the chain.** Key, then signature, then message, in that order, which is the order of the ML-DSA
precompile (the other one, SLH-DSA, takes key, message, signature: not used here). The context string is empty, the pure
FIPS 204 variant, the same as the kit. The test compares the 5293 bytes that reach the stand-in check byte for byte.

**Odd answers.** Only a full word of exactly 1 is a yes. A two, a one with a high bit set, all ones: no. An answer of 31,
33 or 64 bytes, or no answer at all: the contract reverts with `NoAnswer` and nothing moves, so a chain without the check
can never be read as a no that burns somebody's chance, and never as a yes.

**Odd calls.** A signature placed further back in the call with rubbish in front of it is read all the same, and pays the
winner when it fits. Rubbish after the end of the call changes nothing. A length that points outside the call is refused
by the compiler's own check. Only 3309 bytes are accepted, nothing shorter or longer.

**Front running.** The message names the chain id, the contract and the winner. A stranger who copies a claim out of the
queue and sends it first still pays the winner. The test does exactly that from another address.

**Another chain.** The same code at the same address on chain 1952 asks for another message, and a signature made for
X Layer is worth nothing there.

**The address.** The test puts the real bytecode of the usual proxy `0x4e59b448...` in the EVM, calls it with salt 0 and
the code of the build, and gets `0x84bb703fe58690c8286daa55c0f7aeb3a9efd0bc`, the address in `app/js/prize-call.js`.
Anyone can put the contract there, and nobody can put anything else there.

**Time.** `END` is 1799280000, which is 7 January 2027 00:00:00 UTC. One second before it a claim still counts. At that
second a claim is too late and the burn works. No gap, no overlap.

**The token.** A token that answers false: nothing is called won. A token with a 1% tax: the rest arrives. A token that
calls `burn()` again from inside its own transfer, and a token that calls `claim()` again from inside `balanceOf`: in
both the prize moves once or not at all, never twice. With too little gas the claim fails and nothing moves: it never
half pays.

**No doors.** The list of functions holds nothing for an owner: no pause, no upgrade, no way out. Money sent to the
address is refused. There is no fallback.

## What remains a risk

- **The real check was never asked.** Everything about the signature here was tried against the library of X Layer's kit,
  not against the chain. If the chain's own check differs from it, there are two ways out: it refuses the key or the
  shape of the question, and then nobody can ever claim and the prize can only be burned; or it says yes to something the
  library says no to, and somebody takes the prize. The second is the game. The first is worth one free question before
  you fund anything (step 2 below).
- **$KABTO itself was never read.** The contract wants `balanceOf` to answer exactly one word and `transfer` to answer
  nothing or true. If the real token answers two words, blocks the burn address, caps a transfer at less than ten million,
  or is paused, then nothing moves and the tokens stay at that address for ever. Two of those cases are in the tests, with
  a stand-in. Step 3 below finds out for one token.
- **One weak class of keys was ruled out, not all of them.** See above.
- **Nothing stops a forger from naming the zero address** as the winner. That is his loss, not yours, but it is in the
  tests so that nobody is surprised.
- **A claim must land in a block before the end**, not be sent before it. From that second on anyone can burn.
- **A candidate signature tested through a public node** is seen by whoever runs that node. It is still useless to them,
  because it only ever pays the address in the message. Test with your own address.
- **Gas in a real EVM with a check that costs 9006:** about 133,000 for a claim, about 27,000 for a burn. The real token
  decides the rest.
- **No outside audit.** Two readings inside the project, this one and the one of 30 December 2026 on the Seal contract.

## Before you put ten million in: what to try on the real chain, in order

1. Check that nothing is at `0x84bb703fe58690c8286daa55c0f7aeb3a9efd0bc` yet (`eth_getCode`). The address follows from
   the code, so it is the same for everybody.
2. Ask the real check once, free, with `eth_call` to `0x786c617965720000000000000000000000000100`: the 1952 bytes of the
   key, then 3309 zero bytes, then the message for your own address (the prize page prints both). An answer of
   `0x00...00` means the check is live and reads this key as a key. An empty `0x` means the check is not there: then a
   claim could never work on that chain, and you should not fund the contract at all.
3. Try the real token for about one $KABTO, with a twin that can be emptied at once: copy `KabtoPrize.sol` to a scratch
   file, set `END = 1` in the copy, build it, put it on chain through the proxy, send it 1 $KABTO, and call `burn()`.
   If the token arrives at `0x...dEaD`, then `balanceOf`, `transfer` and the burn address all work as the contract
   expects. Delete the scratch file afterwards and never show that address as the prize: its code is not the published
   code.
4. Put the real contract on chain through the proxy `0x4e59b44847b379578588920cA78FbF26c0B4956C` with salt 0, from any
   address you like. Then compare `eth_getCode` with `deployed` in `app/prize-contract.json`: the prize page says "the
   same" when it fits.
5. Send a small amount first, say ten $KABTO. The page should show it. Then, still free: `eth_call` of
   `check(yourAddress, 3309 zero bytes)` has to answer false, not revert, and `eth_call` of `claim(yourAddress, 3309 zero
   bytes)` has to revert with `BadSignature`. That walks the whole way to the check without spending anything.
6. Only then send the rest. It cannot come back: no key exists, and nothing in the contract can move the tokens out
   except a signature that fits or the burn after 7 January 2027 00:00 UTC.
7. Say in public what you did in step 3 and step 5, and that this review is an inside reading and not an audit.

## Put the page back in the docs

Nothing on the site links to the prize while the contract is not on the chain. When it is there and the tokens lie in it: move
`contracts/prize-page.md` to `docs/site/prize.md`, put 'prize' after 'check-answers' in `site/build_docs.py`, run it, and link to it from
`docs/site/index.md`, `docs/site/seal.md` and the part about Seal in `site/index.html`.
