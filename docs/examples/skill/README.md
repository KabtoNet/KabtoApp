# Add a skill

A skill is a page of instructions for one kind of task. It is text: nothing in it is run. [SKILL.md](SKILL.md) here turns meeting notes into decisions and tasks.

## Try it

1. In the app, open **Skills** and press **Import a skill**. Choose `docs/examples/skill/SKILL.md`.
2. Kabto shows the whole text. Press **Save this skill**. It starts turned off: turn it on with the switch.
3. In the chat, type `/meeting-notes` and then your notes, all in one message.

Without a model, use the [stand-in](../provider/README.md): it says which skill it was given, and `show` gives the whole text it got.

## Write your own

```
---
name: meeting-notes
description: Turns rough meeting notes into decisions and tasks. Use when someone pastes notes from a meeting.
---

The instructions.
```

- **name:** short, at most 64 characters. People type it after `/`.
- **description:** what it does and when to use it, at most 1,024 characters. Kabto compares its words with the beginning of a message to propose the skill, without asking a model. Use the words that people use.
- **The instructions:** write to the model. What to do, in which order, what to avoid. Say what to do when something is missing, or a small model invents it.

The whole file can have 64 KB. A small model reads far less: a short skill works better.

Try it with a real model, the smallest one you can, with a good example and with a bad one: half the facts missing, another language, a question that has nothing to do with it.

## Add it to the app

Built-in skills are folders in `skills/`: the text, and questions that it fits or does not fit. [skills/README.md](../../../skills/README.md) shows how, in ten minutes and without code. A check says in plain words what is missing.
