# How to make a release

For the person who does it. Nothing here happens by itself: a workflow fills a draft, and a person publishes it.

## Before

1. **One number everywhere.** The new version stands in `Cargo.toml`, `Cargo.lock`, `desktop/tauri.conf.json`, `desktop/Cargo.toml`, `desktop/Cargo.lock`, `app/js/extensions.js` and as the default in `.github/workflows/release.yml`. `python3 desktop/check.py v0.0.0`, with the new number, names each place that was forgotten.
2. **`VERSION` in `app/sw.js` is raised**, or people who have the app keep the old one.
3. **The text is there:** `docs/CHANGELOG.md`, and `docs/releases/v0.0.0.md` with the line `<!-- files -->` where the table of files goes. It says what was not tested.
4. **Push to `main`, and wait until Check is green.** Was `crates/engine` changed? Then Engine file has to be green too.

## The draft

5. **Do you want your name as the author?** Then save an empty draft with the new tag first, on the Releases page, with the same commit as its target. Without it the author is `github-actions`.
6. **Actions > Release > Run workflow**, on `main`, with the version. It takes about 15 minutes. With a key for the update button the files are signed too: see [UPDATES.md](../desktop/UPDATES.md).
7. **Is a system missing or red?** Run it again with `only` set to that system, from the same commit. If `main` has moved on, run it with `all`. `notes` writes only the text again.
8. **Is the job `attest` green?** If not, the files have no statement of where they were built. Run the workflow again before you publish.

## Look, then publish

9. **Read the draft.** All eight files and `SHA256SUMS.txt` are there. "Tested" says for each system that the app started. The target is the commit that you mean.
10. **Try the files**, at least the one for your own system: install it over the version before, open an old chat, ask a question. Then check where it was built:
    `gh attestation verify Kabto-linux-x64.AppImage --repo KabtoNet/KabtoApp --signer-workflow KabtoNet/KabtoApp/.github/workflows/release.yml`
11. **Press Publish release**, with "Set as the latest release". This makes the tag. The download page, the two install scripts and "Look for an update" show it from now on.
12. **Look at the download page** and take one file from it.

A published release is never changed. Something is wrong with it? Raise the version.

## Going back

- **Not published yet:** delete the draft, or run the workflow again. Nobody saw it.
- **Published, and bad:** open the last good release on the Releases page, Edit, "Set as the latest release", Update release. The download page and the install scripts then give that one. Write one line at the top of the bad release that says why. Do not delete it: people need to see what they have.
- **Who already installed it** keeps it: there is no automatic update. They install the older file over it. An older app may not know everything in a newer chat, so tell them to use Export everything first.
- **The app on the site** does not come from the release but from the code. Take the bad commit back with `git revert`, raise `VERSION` in `app/sw.js` once more, and put it online the way you always do.
- **Then repair it** under a new, higher number. Never use a number twice.
- **A file that harms people**, or an account that somebody else got into: take the files out of the release at once, and say so in the open. Then see [SECURITY.md](../.github/SECURITY.md).
