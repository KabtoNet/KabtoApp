# Check a seal on the command line

`check-seal.mjs` checks a [Kabto seal](../../site/seal.md) without the app and without a browser. It is one file. It needs Node 20.19 or newer and the signature kit of X Layer.

```sh
git clone https://github.com/okx/xlayer-sdk
npm install ./xlayer-sdk/pqc/js

node check-seal.mjs tool.zip.seal.json tool.zip              # one file
node check-seal.mjs my-tool-1.2.seal.json my-tool-1.2/       # a whole folder
node check-seal.mjs my-tool-1.2.seal.json my-tool-1.2/cli.js # one file out of the list
```

| Option | |
| --- | --- |
| `--maker CODE` | Fail unless this maker signed. Use it always when you know the maker: without it, a good seal only says that somebody signed. |
| `--record` | Fail unless X Layer has the seal on record. |
| `--offline` | Ask nobody. Then nobody tells you that a key was ended or stolen. |
| `--rpc URL` | Another address of X Layer. |
| `--json` | One line for programs. |

The exit code is 0 for good, 1 for not good and 2 when it could not check.

Your files are read here only. X Layer gets fingerprints, the maker's public keys and the signature.

## With a library by other people

`check_seal.py` checks a file, or one file out of a list, with Python and OpenSSL. The app and `check-seal.mjs` use `@noble/post-quantum`. When two libraries by different people agree, you have to trust neither alone. It asks nobody, so it does not know the time on record, or whether a key has ended.

```sh
pip install cryptography==50.0.1
python3 check_seal.py tool.zip.seal.json tool.zip --maker K7QF-29XM-4C8T-H1RB
```

## For people who publish software

1. Seal the folder of a release in the app: Seal, Choose a folder. One seal covers all files.
2. Put the seal beside the release, and your maker code on your website.
3. Tell people the command, with your code in it: `node check-seal.mjs my-tool-1.2.seal.json my-tool-1.2/ --maker K7QF-29XM-4C8T-H1RB`

A folder has to hold exactly the sealed files. A link in it counts as changed or extra, because it could lead anywhere. `.git`, `.DS_Store`, `Thumbs.db` and `desktop.ini` are left out and named.

The list inside a seal is plain text that `sha256sum -c` reads as well:

```sh
node -p 'JSON.parse(fs.readFileSync("my-tool-1.2.seal.json")).list' | sha256sum -c
```
