# The update button of the window

Settings of the desktop window can show **Update now**. It fetches the newest release from GitHub, checks a signature, puts the new version in place and opens Kabto again. Nothing happens without a click.

**Today the button is off.** It needs a key that only the owner of Kabto has, and there is none yet: `pubkey` in `tauri.conf.json` is empty. Until then Settings gives a link to the download page, and releases are made as before.

## Why a key

Whoever could change a file of a release could otherwise put a program of their own on every computer with Kabto. So every file is signed with a secret key. The public half is inside the window, and the window refuses

- a file that was not signed with this key,
- a file that was signed for another version than the one it is offered as,
- a version that is not newer than its own.

This key has nothing to do with a wallet, with Seal or with the developer certificates of Apple and Microsoft. Windows and macOS still warn at the first installation.

## Make the key, once

Do this on **your own computer**, not in a chat, not in a workflow and not with somebody who offers help. Nobody at Kabto and no assistant ever needs the secret half or its password.

1. Install [Node.js](https://nodejs.org) if `npx` is not there. Then, in a terminal:

   ```sh
   npx @tauri-apps/cli@2.13.1 signer generate -w kabto-updates.key
   ```

   It asks for a password. Take a long one from a password manager. It then writes two files where the terminal is: `kabto-updates.key`, the **secret** half, and `kabto-updates.key.pub`, the public one. Do this in a folder that is not the code of Kabto, so that the secret can never be added to it by mistake.

2. **Copy the secret file and its password to two safe places**, such as a password manager and a USB stick in a drawer. GitHub never shows a secret again, so it is no copy.

3. On GitHub, in the repository: **Settings > Secrets and variables > Actions > New repository secret**. Two of them:

   | Name | What goes in |
   | --- | --- |
   | `TAURI_SIGNING_PRIVATE_KEY` | everything that is in `kabto-updates.key` |
   | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | the password |

4. Put everything that is in `kabto-updates.key.pub`, one long line, between the quotes of `"pubkey": ""` in `desktop/tauri.conf.json`. This half is public and may be read by anybody.

5. Run `python3 desktop/check.py`. It says so when the line is not a public key.

6. These sentences are true only without the button. Change them in the same commit: "Updates and going back" and the first lines in `desktop/README.md`, "The window does not update by itself" in `docs/site/download.md`, "The desktop app does not update itself" in `.github/SECURITY.md`, and "Who already installed it" in `docs/RELEASING.md`.

## What a release does then

Start it as always, see [docs/RELEASING.md](../docs/RELEASING.md). When the secret is there, `release.yml` does three more things:

- After everything is compiled, one step packs the program again with `tauri.updates.json` and signs each package. **Only this step sees the key.**
- The draft also gets the signatures (`.sig`), `Kabto-macos-universal.app.tar.gz` for Macs, and `latest.json`, which `latest.py` writes. It names the file and the signature for each system. A system without a signature is not in it.
- The run stops when a signature comes from another key than `pubkey`, or is for another version.

With the secret and an empty `pubkey` the run stops at the start. With a `pubkey` and no secret it goes on with a warning: people then have a button that finds nothing.

**Nobody is offered the version before you press Publish release.** The window asks for `releases/latest/download/latest.json`, and GitHub gives that only from a published release that is set as the latest.

- **The first version with the key inside has to be installed by hand.** The ones before it have no button.
- Try it before you tell people: publish a version with the button, then a small next one, and press the button on Windows, macOS and Linux. **This was never done with a real key.**
- To take a bad version back, set the last good release as the latest. Nobody else gets the bad one then. Who has it keeps it until a **higher** version comes: the button never goes back.

## If the key is lost

No new version can be signed for the windows that are out there. Their button then says that the update did not work, and nothing changes on those computers. Everything else goes on working.

1. Make a new key as above, and change both secrets and `pubkey`.
2. Publish the next version. People have to **install it once by hand** from the download page, over the old one. Their chats stay.
3. Say so where people read it: the release, the site, X. From then on the button works again.

## If somebody else has the key

A signature alone is not enough for them: they also need to publish a release in this repository, or to stand between a computer and GitHub. Treat it as an emergency all the same.

1. Delete both secrets on GitHub. Look at the releases and at who can write to the repository. Take away every file that you did not make.
2. Make a new key and publish a version with it, as if the old one were lost. Say openly what happened: a window with the old key goes on trusting the old key until it is replaced by hand.

Everybody who can change the workflows of this repository can reach its secrets. Keep that list short, with two-factor login.
