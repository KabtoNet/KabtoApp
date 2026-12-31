# X Layer and the agentic layer of OKX: notes for 0.7

Notes from 31 December 2026: what OKX and X Layer give to AI agents, what Kabto 0.7 uses, and what could come next. Every fact about OKX below has its source beside it. What was not checked is said. Kabto is not a partner of OKX, and nothing here says otherwise.

## What Kabto 0.7 adds

The Agent can read X Layer by itself. Three tools come with the built-in extension "X Layer reader" (`app/js/agent-chain.js`, wired in `app/js/agent-view.js`):

| Tool | What it reads | Reader it calls |
| --- | --- | --- |
| `xlayer_token_trades` | Who bought and who sold a token in the last 1, 6 or 24 hours, from its Uniswap v2 and v3 pools, up to the newest block | `readFlows()` and `tellFlows()` of `flows.js` |
| `xlayer_token_holders` | Who holds a young token, added up from all its transfers, at one block | `readHolders()` and `tell()` of `holders.js` |
| `kabto_seal_check` | A Kabto Seal, from the transaction that recorded it: X Layer checks the ML-DSA-65 signature with its built-in check, the contract says when and by which maker | `recordedIn()`, `chainSays()` and `look()` of `seal.js` |

With `xlayer_token_report` of the same extension (a token, a transaction or a wallet), a task such as "What happened today with this token?" is answered only from chain reads, and every result names its block. The Agent page has it as a task to try, "A token's day".

How it stays safe:

- Only questions go out: `eth_call`, `eth_getLogs`, `eth_getCode`, `eth_getBlockByNumber`, `eth_getTransactionByHash`, `eth_blockNumber`, `eth_chainId`. No key of any kind, no wallet, nothing signed, nothing sent. The RPC is the one in Settings, the public one of X Layer when none is set. `tests/app_test.py agent_chain` checks the list of methods.
- They are built in, so nothing is asked before a call, like the other tools of the extension. Turned off in Extensions, the Agent has none of them.
- What they return is marked as data, cleaned like every text from outside (`outside()` of `extensions.js`), and cut at 20,000 characters. After one of them, "Allow for this task" of an added server asks again, because a token chooses its own name.
- Each result ends with its limits: facts at one block, read by a program, not an audit, not advice.

Not done here, on purpose: the same tools in a chat (they would go into `extensions.js`, which another change of 0.7 is editing), and the readers themselves (`flows.js`, `holders.js`, `xlayer-read.js`, which are being corrected at the same time). The tools only call what those files export.

Tested: `node tests/agent_chain_test.mjs` (a stand-in chain; the seal is the real example of the app, checked with the real ML-DSA code of `app/vendor`, one changed bit included) and `python3 tests/app_test.py agent_chain` (a scripted model, a stand-in RPC). Not tested: a real model on these tools, and the real X Layer RPC, which this machine could not reach.

## OKX Onchain OS

Onchain OS is the developer platform of OKX's Web3 side. Its parts, as OKX describes them:

- **Skills and MCP servers.** Its abilities are "packaged as Skills and MCP Server, installable with a single command" ([What is Onchain OS](https://web3.okx.com/onchainos/dev-docs/home/what-is-onchainos)). The services page names three: Trade (swaps through routing across DEXs), Market (prices and market streams) and Payment ([Skills/MCP services](https://web3.okx.com/onchainos/dev-docs/home/skills-mcp-services)). The skill library is `npx skills add okx/onchainos-skills`, from [github.com/okx/onchainos-skills](https://github.com/okx/onchainos-skills); its CLI works without a key but is rate limited, and production use takes `OKX_API_KEY`, `OKX_SECRET_KEY` and `OKX_PASSPHRASE` (as described by [Helius](https://www.helius.dev/docs/agents/skills/okx.md), not by OKX itself). The OKX learn page lists Open API, Wallet, Payments (x402), Trade, Analyze and DApp Connect ([Onchain OS, OKX Learn](https://www.okx.com/en-us/learn/onchainos-our-ai-toolkit-for-developers), published 3 March 2026, updated 2 June 2026).
- **Open API.** Every request is signed: `OK-ACCESS-KEY`, `OK-ACCESS-TIMESTAMP`, `OK-ACCESS-PASSPHRASE`, `OK-ACCESS-SIGN` (HMAC-SHA256 with the secret) ([Authentication](https://web3.okx.com/onchainos/dev-docs/home/api-access-and-usage)). So the market data of OKX needs a developer account and a secret. Kabto keeps "no key needed" and reads the chain itself.
- **Agentic Wallet.** A wallet for agents whose keys are made, kept and used inside a trusted execution environment; sign in by email, Google or Apple, no developer key needed to start; detection of bad approvals and odd transfers; up to 50 sub-wallets ([Agentic Wallet](https://web3.okx.com/onchainos/dev-docs/home/agentic-wallet-overview), [Authentication](https://web3.okx.com/onchainos/dev-docs/home/api-access-and-usage)). The page does not say how an agent's spending is limited.
- **Plugin Store.** A registry of skills and MCP servers for Claude Code, Cursor and OpenClaw: `npx skills add okx/plugin-store --skill plugin-store`, repository [github.com/okx/plugin-store](https://github.com/okx/plugin-store). Plugins come from OKX, from verified partners (Uniswap and Polymarket are named) and from the community after a review; a new one is made with `plugin-store init`, checked with `plugin-store lint` and sent as a pull request ([Plugin Store, OKX Learn](https://web3.okx.com/learn/web3-plugins), published 7 April 2026, updated 6 July 2026; [the plugin page](https://web3.okx.com/onchainos/plugins/detail/plugin-store)). The review is described as lint, an AI review and a build check, not as an audit.
- **Payments.** Built on x402, MPP and OKX's own Agent Payments Protocol (one-time, batch, pay as you go, subscription, escrow); payments are made with stablecoins on X Layer ([Payments overview](https://web3.okx.com/onchainos/dev-docs/payments/overview)). The OKX learn page speaks of zero gas fees for payments on X Layer. The protocol was announced on 29 April 2026 ([The Block](https://www.theblock.co/news/business/2026-04-29-okx-agent-payments-protocol-ai-business-cycles-quotes-disputes-transactions-399490)).
- **Networks.** X Layer (196) is supported by every service: wallets, Agentic Wallet, Wallet API, Trade, Market, Payments, DApp Connect. Payments are only on X Layer for now; Solana, BNB Chain and Base are "coming soon". The X Layer testnet (1952) is not in this list; the only testnet listed is Sepolia ([Supported networks](https://web3.okx.com/onchainos/dev-docs/home/supported-chain)).

## X Layer

- The gas token is OKB; blocks come every second ([X Layer docs](https://web3.okx.com/xlayer/docs/developer/rpc-endpoints/rpc-endpoints), [Network information](https://web3.okx.com/fi/xlayer/docs/developer/build-on-xlayer/network-information)). The pages read here did not list RPC limits; Kabto already finds the largest log window an RPC accepts by itself (`flows.js`, `holders.js`).
- Testnet: chain 1952, `https://testrpc.xlayer.tech/terigon` and `https://xlayertestrpc.okx.com/terigon`, the post-quantum kit at [okx/xlayer-sdk/pqc](https://github.com/okx/xlayer-sdk/tree/main/pqc) ([Testnet PQC](https://web3.okx.com/onchainos/dev-docs/xlayer/testnetpqc)).

### The post-quantum checks

Two signature checks are built into the chain as precompiles: ML-DSA-65 (FIPS 204) and SLH-DSA (FIPS 205). Kabto Seal calls them at `0x786c…0100` and `0x786c…0101` (see [contracts/README.md](../contracts/README.md)).

| Where | Since | Source |
| --- | --- | --- |
| Testnet | 12 December 2026 | [OKX Learn](https://www.okx.com/learn/x-layer-post-quantum-verifiable), [Crypto Briefing](https://cryptobriefing.com/x-layer-post-quantum-signature-testnet/), [DefiLlama](https://defillama.com/quantum-readiness/x-layer) |
| Mainnet, for contracts | Announced 23 December 2026 | [Coin Gabbar](https://www.coingabbar.com/en/post-quantum-signature-verification-x-layer-mainnet), [DefiLlama](https://defillama.com/quantum-readiness/x-layer) ("Mainnet opt-in", node release v0.0.8.2 of okx/xlayer-reth) |
| Accounts that sign with these keys | No date | OKX Learn calls it a later phase; DefiLlama: "experimental only", no audited wallet yet |

The OKX page of 14 December still said that mainnet was unchanged; the mainnet news came after it. Kabto does not take either for granted: `app/xlayer.html` asks the chain itself with fresh keys, and `kabto_seal_check` says "not checked" when the check does not answer, never "wrong". Not checked from here: the machine that wrote this could not reach the X Layer RPC.

## What Kabto could use next

In order of use for people, all without a key:

1. **The same tools in a chat.** One entry each in the "X Layer reader" of `extensions.js`, calling `agent-chain.js`. Small, once the other changes of 0.7 are in.
2. **A Kabto skill server for other agents (design only, no code yet).** `kabto mcp`, beside `kabto serve` in the Rust command, or a page of the site: an MCP server over stdio and streamable HTTP with four tools that only read: `xlayer_token_report`, `xlayer_token_trades`, `xlayer_token_holders`, `kabto_seal_check`. The same words as in the app, the same RPC rules, no key, no wallet, every result with its block and its limits. A `SKILL.md` beside it says when to use each tool and that none of them can trade. Then it could go to the Plugin Store as a community plugin (`plugin-store init`, `lint`, pull request), in the category of onchain data. Kabto itself would stay out of trading: the store is full of plugins that trade, and an honest reader is what is missing. A seal for the plugin's own files, made with Kabto Seal, would let anyone check that what they install is what was published.
3. **SLH-DSA in the check of a seal.** `kabto_seal_check` checks the ML-DSA signature. When a maker ends a key, the end is signed with SLH-DSA; a tool could show that X Layer checks that one too.
4. **Payments.** x402 and the Agent Payments Protocol would let a person pay a service in stablecoins on X Layer, for example the professional Seal services of the token page. That moves money, so it would need a new rule in AGENTS.md first, and the person's own wallet, never Kabto. Not for now.
5. **Agentic Wallet.** Its keys live in OKX's enclave and its sign-in is an account at OKX. That is the opposite of "the app never holds a key and never asks for one". Kabto should not drive it. A page could explain what it is.

Nothing here needs the Open API of OKX. If Market data of OKX is ever wanted (prices, risk tags), it needs a key and a secret of the person, kept like the keys of model services, and the screen must say that the address goes to OKX.
