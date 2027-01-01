# Extensions

An extension gives the model tools, such as a calculator or a search. Ten are built in, and you can add others.

## What you need

A model that supports tools. Of those that run in this browser, only the Qwen3.5 ones and LFM3 1.7B do. Many larger ones do: choose one in [Models](models.md). If your model cannot use tools, the app says so.

Some models write their request for a tool as plain text, or slightly wrong. Kabto reads the shapes that common open models use. A request that arrives cut or unclear is not guessed: the model is told, and can ask again.

## Built in

These five run in this page and send nothing:

- **Calculator.** Exact arithmetic: 0.1 + 0.2 is 0.3. Percentages, roots, averages, and whole numbers of up to 3,000 digits. It says when a result is rounded.
- **Dates and time.** The time now, a date plus some days or months, days between two dates, another time zone. Holidays are not known.
- **Unit converter.** Length, weight, time, area, volume, speed, data, energy, power, pressure, temperature. No currencies.
- **Text counter.** Counts letters, words, lines, or how often a word occurs. It can also reverse or sort a text.
- **Table calculator.** Sums, averages, counts and rankings on the real cells of a CSV or Excel file in the chat. The model hears of it only when there is a table. See [Tables](tables.md).

And two that read a source:

- **Open-source AI index.** Searches the list of projects on this site. The search happens on your device.
- **X Layer reader.** Reads a token, a transaction or a wallet on the X Layer blockchain. In the [Agent](agent.md#reading-x-layer) it also reads who bought, sold and holds a token, and checks a Kabto Seal. It never connects a wallet, signs or sends anything. See [Read a transaction or a wallet](#read-a-transaction-or-a-wallet). The address goes to a public X Layer server, which also sees your IP address.

And three that are off until you turn them on:

- **Pump.fun and Solana coins.** Reads the market of a coin on Solana. See [Read a coin from Pump.fun](#read-a-coin-from-pump-fun). The address goes to DEX Screener.
- **QR codes.** Makes a code from a link or a short text, on your device. Up to 666 bytes. Save the picture from the chat.
- **[Web](web.md).** Reads pages of the web, looks things up on Wikipedia and tells the weather. It asks before each new site.

The built-in tools run without asking you, except Web. Each has a switch. Every tool that is on is described to the model with every question, so a small model does better with few.

## Add a program from the list

Under Extensions, More to add, there are 18 programs that others made: files, Excel, memory, notes, a browser, searches, Airtable and more. For each the app says who made it, its license, and where data goes.

They run on your computer. You need Node.js and the `kabto` command.

1. Open one and click Add. Copy the line into a terminal.
2. Paste the token that the terminal prints, and click Connect.

The program runs with your own rights, and npx fetches its newest version from npm. We did not review its code. Give a program one folder, not your whole disk.

What we checked, on 30 and 31 December 2026 on Linux: eight of them did what we asked (files, memory, MCPVault, Playwright, Chrome developer tools, ESLint, Excel, the test server). The other ten start and list their tools, but we did not try the service behind them: Context7, AntV charts, shadcn/ui, Brave Search, Tavily, Exa, Perplexity, Airtable, Notion, MongoDB. Seven of these need a key of your own, which you give to the terminal and never to Kabto.

The `kabto` command: see [how to get it](command.md).

## Add any other server

You can add any server that uses MCP, an open standard for tools, over Streamable HTTP. Kabto speaks the versions of 2026-07-28, 2025-11-25, 2025-06-18 and 2025-03-26.

1. Open Extensions in the app and click Add.
2. Paste the server's address. It starts with `https://` and often ends in `/mcp`.
3. If the server needs a token, paste it in its own field. It stays in this tab only.
4. Click Connect and read the list of tools. Turn off the ones you do not need.

If it does not connect, the server may not accept calls from a web page. Ask whoever runs it about CORS. Some servers want you to sign in on their own page (OAuth). Kabto cannot do that yet: it says so, and takes an access token if the server can give you one.

## Any program on your computer

Many MCP servers are not an address but a program (stdio). The `kabto` command gives such a program an address:

```
kabto bridge npx -y @modelcontextprotocol/server-filesystem ./notes
```

It prints an address and a token. Paste both in the app, under Extensions, Add. The token is new each time, only this computer can call the address, and only from Kabto. Stop it with Ctrl+C. For two programs at a time, give the second one another port: `kabto bridge --port 8421 ...`. Or start all of them at once from the file that other apps use: `kabto bridge --config mcp.json`. More in [The kabto command](command.md).

## You decide what leaves

Before a call to a server you added, Kabto stops and shows the server, the tool and the exact data. You choose:

- **Allow once.** This call only.
- **Allow for this chat.** This tool runs without asking until you open another chat. Kabto asks again if the tool changes, if another extension answered in between, or if the chat reads files, pictures or the library: text from outside could be steering the model.
- **Deny.** Nothing is sent.

What the tool finds then goes to the model you chose. A result of more than 20,000 characters is cut, with a note. Pictures are shown to you and not sent to the model.

When a server changes the name, the description or the data of a tool, that tool is off until you read the change and turn it on again.

Add only servers you trust. A server sees what is sent to it and can send back anything, including text that tries to give the model orders. Kabto treats it as data, shows it as plain text, and takes out the marks that could pass for a message from you. A model can still be fooled by ordinary words.

## Read a transaction or a wallet

Paste one of these alone into the message box. No model is needed:

- the hash of a transaction on X Layer, or its link from the explorer of OKX. You see who sent what to whom, the fee, the time, the tokens that moved, and if it failed. A permission without a limit gets a mark: it lets somebody take every token of that kind, now and later.
- the address of a wallet. You see its OKB, the usual money tokens and how many transactions it sent. Other tokens it may hold are not shown.

The name of a token is what its maker chose, so it proves nothing. Tried with one real transaction on X Layer. The rest was tried with a stand-in for the chain.

## Read a coin from Pump.fun

Paste the address of a coin on Solana, or its link on pump.fun, alone, and send it. This works without a model and without an account. Kabto shows the price, the market value, the money in the pools, the age, whether it is still on the price curve of Pump.fun, and the buys and sales of the last hour and day.

The data comes from the public service DEX Screener. It gets the address and sees your IP address. One wrong pool can show a wild price, so pools far from the others are left out, and the report says so.

It never says buy or sell. It does not show who made the coin, who holds it, the best traders or the callouts. Kabto is not a partner of Pump.fun or DEX Screener.

## Read a token

Paste the address of a token on X Layer, alone, and send it. This works without any model. Each check has one of four answers:

- **No problem found.** This one check found nothing wrong. It is not an approval.
- **Look closer.** This can hurt holders. Read why.
- **Note.** A fact worth knowing.
- **Unknown.** We could not tell, so we do not guess.

**Who holds it**, under the report, adds up every transfer of a young token on X Layer and shows the largest holders, how much they have, and how many addresses sold or moved everything. For an old token it gives no list, because half a list would be wrong. Pools of the token are named as pools. A large contract that is not a pool is said beside the largest wallets: it can be a launchpad, a lock or the smart wallet of one person, and Kabto cannot tell which.

**Who buys, who sells** reads the trades of the last hour, 6 hours or 24 hours in the pools of the token, on Uniswap v2 and v3. It shows how much money went in and out, and the five addresses that sold and bought the most, with what they still hold. Purchases and sales of one address are set against each other. A contract in the list can be a bot, a smart wallet or the tax of the token itself. When a contract made a large part of the selling, that is said. Tokens that only pass from one pool to the next, liquidity that is added or taken out, and pools that are not read here do not count as purchases or sales. An address that gets a small part of many purchases is shown as what it often is, a tax or a fee. If one part of the chain cannot be read, there is no list, because it would be wrong.

**Since your last report** appears when you read a token again. It compares the new report with the last one in your chats on this device: supply, owner, burned tokens, liquidity, the marks and, when you counted them both times, the holders. Both blocks are named, and what one of the two reports does not have is not compared. Kabto does not watch a token: it reads when you ask. Delete the older chat and there is nothing to compare with.

**Seal this report** takes what was read, with its block and time, to [Seal](seal.md). You sign it with your key and, if you want, your wallet records it on X Layer. Then others can check that these words are yours, since when they stand, and that nobody changed them. It does not prove that the report is right.

| Check | What it tells you | What it does not prove |
| --- | --- | --- |
| Network | Which chain and block were read | That the server told the truth |
| Contract | There is code at this address | What the code does, or that anyone reviewed it |
| Name and symbol | What the token calls itself, and hidden characters | Who made it. Anyone can copy a name. |
| Supply | The total the contract reports | Who holds it, or that it cannot change |
| Owner | Which address has the owner's powers | Who is behind it. "No owner" does not mean nobody has control. |
| Upgradeable code | Whether the rules can be swapped for new ones | That the code is fixed. Only common patterns are recognised. |
| Minting | Signs that new tokens can be created | That it is impossible, when no sign is found |
| Pause or trading switch | Signs that transfers can be stopped | Same limit |
| Blacklist | Signs that chosen addresses can be blocked | Same limit |
| Tax or fee changes | Signs that the fee can be changed | Same limit |
| Burn addresses | Tokens sent to two addresses nobody is known to control | Every way of burning tokens |
| Recent transfers | Transfers seen in the last blocks read | Holders or real people. A contract can write fake transfers. |
| Holders | "Unknown" until you press Who holds it | Who the people behind the addresses are |
| Liquidity | What some pools hold | The price, or that you could sell |
| Liquidity lock | Pool shares sent to burn addresses | That liquidity is locked. Locker contracts are not recognised. |

Pools are read on Uniswap v2 and v3 only, against WOKB, USDT0, USDT, USDC, USDC.e and USDG. The token may trade elsewhere.

A copy of a token has the same name and a different address, so compare it with the project's own official page. A report without a single "Look closer" does not make a token safe. This is not financial advice.
