# Good first tasks

Eleven small, real tasks, found by reading the code on 30 December 2026. Each one is small and touches one or two files. [CONTRIBUTING.md](../.github/CONTRIBUTING.md) gets you from nothing to a running app.

Before you start, look at the open issues and pull requests: someone may be on it. Line numbers move, so the names are given too. When a task is done, remove it from this page in the same pull request.

## 1. The name of a saved skill loses its letters

- **Where:** `app/js/skills-view.js`, `skillRow()`, the line with `.SKILL.md`
- **Now:** "Résumé à la française" is saved as `r-sum-la-fran-aise.SKILL.md`, and a Japanese name as `skill.SKILL.md`.
- **Expected:** the file has the same name as inside the file: `resume-a-la-francaise.SKILL.md`, `会議メモ.SKILL.md`. `slug()` in `app/js/skills.js` does this and could be exported.
- **Try it:** write a skill with such a name in the app and press **Export as SKILL.md**. A line in `tests/skills_test.mjs` for the name.

## 2. "1000 MB"

- **Where:** `app/js/words.js`, `size` near the top
- **Now:** a download that has reached 999.7 MB is shown as "1000 MB of 1.6 GB".
- **Expected:** "1.0 GB". Below 999.5 nothing changes.
- **Try it:** in Node, `(await import('./app/js/words.js')).W.connect.browser.size(999.7)`.

## 3. Sentences that nobody sees

- **Where:** `app/js/words.js`
- **Now:** some sentences are left from an older version, such as `composer.chipFor`, `composer.autoHint`, `connect.intro`, `errors.noModel`, `thread.handedTo`, `models.goodFor`, `models.disconnect`, `settings.privacyCloud` and `token.nameNote`. No file reads them.
- **Expected:** they are gone, and a small test finds the next one: it walks through `W` and looks for each name in the other files. Some names are put together in the code (`game.ui.aim`), so the test needs a short list of exceptions.
- **Try it:** the new test, then `python3 tests/app_test.py`.

## 4. `desktop/run/start.sh` gives up when the port is taken

- **Where:** `desktop/run/start.sh`
- **Now:** without the `kabto` command it knows one port, 4680. If another program has it, the script says so and stops.
- **Expected:** it takes the next free port up to 4699 and opens that one, as `desktop/run/serve.ps1` does on Windows.
- **Try it:** `cp -R dist desktop/run/kabto`, run `python3 -m http.server 4680` in one terminal and `KABTO_PYTHON=1 sh desktop/run/start.sh` in another. `python3 tests/run_test.py` still passes.

## 5. The preview of a search result starts in the wrong place

- **Where:** `app/js/library-view.js`, `glimpse()`
- **Now:** the search finds a passage for "deposits" or "kundigungsfrist", but the preview looks for these exact letters. The text says "deposit" and "Kündigungsfrist", so the preview shows the beginning of the passage and not the place that fits.
- **Expected:** the preview begins near the first word that fits, with the same comparison as the search: `words()` and `alike()` in `app/js/passages.js`.
- **Try it:** add `tests/library/mietvertrag.txt` to a collection and search for "Kündigungsfrist" and "kundigungsfrist". Both show the same piece of text.

## 6. One version number, checked

- **Where:** `CLIENT` in `app/js/extensions.js`, and `desktop/check.py`
- **Now:** the app tells every MCP server its version. The number is typed in by hand and nothing compares it with the others.
- **Expected:** `python3 desktop/check.py` fails when it differs from the version in `Cargo.toml` and `desktop/tauri.conf.json`.
- **Try it:** change the number, run the check, see it fail, change it back.

## 7. Check a translation (no code needed)

- **Where:** `app/js/lang/`, one file for each language: `zh`, `es`, `pt`, `fr`, `ja`, `ru`, `de`
- **Now:** a machine translated them. No native speaker has read them on the screen.
- **Expected:** a native speaker uses the app in their language and fixes what sounds wrong or says something else than the English. One part of the app in one pull request is plenty.
- **Try it:** choose the language beside Settings. After a change: `node tests/lang_test.mjs` and `sh build.sh`.

## 8. A translation may change a size or a time unnoticed

- **Where:** `kept()` in `tests/lang_test.mjs`
- **Now:** its comment says that numbers with a unit are kept, but it only compares addresses, code and key names. A translation that says "5 MB" for "50 MB" passes.
- **Expected:** the numbers that stand before a unit are compared too, allowing for a decimal comma.
- **Try it:** change a number in one language file, run the test, see it fail, change it back.

## 9. Launch understands an order in English and French only

- **Where:** `wantsLaunch()` and `firstWords()` in `app/js/launch.js`
- **Now:** "Launch a token" and "lance un token" open Launch. "Lanza un token" goes to the model as a question.
- **Expected:** plain orders in one more language that you speak, and questions about tokens still go to the model.
- **Try it:** add the sentences, and some that must not match, to `tests/launch_test.mjs`.

## 10. "Skip" in your own language

- **Where:** `NO` in `app/js/launch.js`
- **Now:** Launch skips a question after "no", "skip" or a French word such as "aucun". "Nein" or "pular" is taken as the answer itself.
- **Expected:** the words for no and skip of the languages of the app.
- **Try it:** cases in `tests/launch_test.mjs`. A name that only begins with such a word must still be a name.

## 11. Drop the token picture on the Launch page

- **Where:** `takePicture()` in `app/js/launch-view.js`
- **Now:** the picture can only be chosen with a button. A file dropped on the page is not taken.
- **Expected:** dropping a picture on the form sets it, as the button does, and another file says why not.
- **Try it:** drop a PNG and a text file. A line in `t_launch_alone` in `tests/app_test.py`.

## Larger, and wanted

These need a plan in an issue first: files and pictures from ChatGPT and Claude exports (`app/js/import-chats.js`), search by meaning in the library (`search()` in `app/js/passages.js` has a place for a second ranking), and library questions in another language than the documents. You do not write code? Try the app on your phone, or with your own model, and tell us what happened: neither has been tested enough.
