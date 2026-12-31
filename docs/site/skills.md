# Skills

A skill is a page of instructions for one kind of task. It tells the model how to work, so you do not have to explain it each time.

A skill does not teach the model new facts, and it gives it no new rights. A weak model with a good skill is still a weak model.

## Use one

- Type `/` in the message box and choose from the list.
- Or just ask. Kabto uses a skill by itself only when it clearly fits. It always shows which one, and you can remove it.
- Or open Skills, find one, and press Try it.

The text of the skill goes to your model with your message.

## Find one

31 skills are built in, in six groups: Write, Read and learn, Plan and decide, Small business, Find a job, Code and computer. Search by the word you have in mind, such as "invoice" or "landlord", or choose a group.

Open a skill to read all that it tells the model. Turn it off if you do not want it. To change it, press Copy and edit: your copy then goes before the original.

## When Kabto chooses by itself

Your message has to begin with the task, such as "Write a payment reminder" or "Explain this letter". This works in English only. In another language, choose the skill with `/`.

We test this with 658 questions. Of 249 that fit a skill, 200 got the right one, 48 got none and 1 got a wrong one. Of 409 that fit none, 9 got a skill they did not need. We wrote these questions ourselves and used most of them to improve the choice, so expect a little less in real life.

This says nothing about the answers. We checked the text of the built-in skills, but we did not judge their answers by running them with models.

## Write your own

A skill has three parts:

- **Name:** short, such as `meeting-notes`.
- **When to use it:** one or two sentences. Kabto reads this to decide if the skill fits.
- **Instructions:** what to do, in which order, and what to avoid.

Kabto uses the open SKILL.md format, a plain text file:

```
---
name: meeting-notes
description: Turns rough meeting notes into decisions and tasks. Use when someone pastes notes from a meeting.
---

1. List the decisions first, one per line.
2. Then list the tasks: who, what, by when.
3. If a name or a date is missing, write "not said". Never guess.
4. End with the questions that stayed open.
```

You can export a skill as this file and use it in other apps that read the format.

Is your skill useful for many people? Send it to the project: one folder, one pull request. The file `skills/README.md` in the repository shows how.

## Import one

Choose a SKILL.md file, or paste its address on GitHub. Before anything is saved, Kabto shows you:

- **What it asks for,** in plain words: commands, the web, tools, personal details, addresses.
- **Places to look at.** Kabto knows some common tricks, such as a text that tries to change the rules, hide something from you, get a password or send your text away. It shows the words it found.
- **The whole text.**

An imported skill starts turned off, and Kabto never uses it before you turn it on. If it has a warning, Kabto asks once more.

No warning does not mean that a skill is safe. Kabto compares the text with patterns, mostly in English, and does not understand it. So read it. Save it only if you understand it.

Only the text is imported. Some skills come with scripts and other files. Kabto does not take those, so such a skill will not work fully here.

## A skill with a seal

A [seal](seal.md) shows which key signed a file and that nobody changed it since. If a skill comes with one, choose both files together. On GitHub, Kabto looks for it beside the skill, as `SKILL.md.seal.json`.

Your device checks the seal and shows the code of the maker. Compare it with the code the maker shows on a page you trust. A button asks X Layer too: that sends the public key, the signature and two fingerprints there.

A seal does not show that a skill is good or safe. When you change the text of the skill, Kabto forgets the seal.
