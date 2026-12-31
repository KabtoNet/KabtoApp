# Skills

Each folder here is one skill: a page of instructions for one kind of task, in the open `SKILL.md` format. Kabto shows them in the app, and any other app that reads the format can use them too.

You can add one in ten minutes. You need no code, only a text editor.

## Add a skill

1. **Look first.** Is there a skill for this already? Then make that one better instead. Two skills that want the same questions are refused.
2. **Copy a folder**, for example `make-quiz`, and give it a new name: small letters, words joined with `-`.
3. **Change `SKILL.md`**, the text for the model.
4. **Change `EXAMPLES.md`**, the questions for the check.
5. **Try it with a model.** Copy the instructions into Kabto (Skills, Write a skill) and ask your example questions. Use a small model too, because many people have one.
6. **Run the check**, if you have [Node](https://nodejs.org). It says in plain words what to change:

   ```sh
   node tests/skills_check.mjs     # looks at every folder
   node skills/build.mjs           # makes app/skills.json
   ```

7. **Send one pull request with one skill.** Say which model you tried and paste one answer.

## The seal of the project

The owner of the project can seal all built-in skills with the key of the project, so that the app shows beside each one whether it is the skill that was sealed. After `node skills/build.mjs`:

```sh
node skills/seal.mjs ~/keys/kabto-maker-XXXX.json   # the backup of the project key, made in the app under Seal. Asks for its password
node skills/seal.mjs --check                        # does app/skills.seal.json still fit app/skills.json?
```

It writes `app/skills.seal.json`, the maker of the project in `app/js/skill-seal.js` the first time, and a new `VERSION` in `app/sw.js`. It refuses a backup that lies inside the project, and a key that is not the one of the project. Never commit the backup. A pull request that changes a skill does not need to seal it.

## SKILL.md

```
---
name: make-quiz
description: "Make a quiz, flashcards or test questions from a text, lesson, notes or topic, to learn it."
license: MIT
metadata:
  title: Make a quiz
  group: reading
  author: Your name
---

Help the user learn something by asking them about it.

1. If they gave a text, use only that text.
2. ...
```

- **name** is the name of the folder.
- **description** decides when Kabto uses the skill by itself. Begin with the task, in the words people type: "Write a payment reminder". 40 to 180 characters, in double quotes.
- **license** is one that lets everyone use the skill: MIT, MIT-0, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CC0-1.0 or CC-BY-4.0. Only send a text that you wrote yourself, or that you may share under this license.
- **title** is what people read in the app. **group** is one of `writing`, `reading`, `planning`, `business`, `job`, `computer`.
- **The instructions** have 50 to 185 words. Say what to do and in which order, what to leave out, and what to do when something is missing. Say in which language to answer.

## EXAMPLES.md

```
# Try it

Make a quiz with five questions from this: Bees collect nectar and pollen ...

# Fits

- Make a quiz from this lesson
- Make flashcards from my history notes
- Make test questions from this text

# Does not fit

- Let's play a quiz game
- This is a test

# A good answer

- Uses only the text that was given
- Puts the answers after all questions
```

"Try it" is the question that the app puts in the message box. The questions under "Fits" must choose your skill, those under "Does not fit" must not. "A good answer" is for the person who reviews the skill, and for everyone who changes it later.

## What helps people

- One task that many people have. Not your own workflow, not one company or product.
- Instructions, not knowledge. A model does not learn facts from a skill, and facts get old.
- Honest work: no invented numbers, no made-up reviews, gaps such as [date] for what is not known.
- For health, law and money: help people understand and prepare, and say who can really decide.

## What is refused

Missing parts, long texts, a description that fits everything, invisible characters, addresses, scripts and other files, and text that tries to change the rules of the app, to hide something from the person, to send data somewhere or to get a password.

The check finds known tricks and careless texts. It does not understand a text, so a person reads every skill too. It also cannot say whether the answers are good: no model runs in the check. The skills that are here now passed the check, but their answers were not judged by running them.
