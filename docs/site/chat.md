# Chat

One box for your question, your earlier chats beside it. This page is about what you can do with an answer, and with a chat that grows.

## Speak instead of typing

Press **Speak** at the message box, say it, then press **Stop and write**. Your words appear in the box, where you can change them before you send. Nothing is sent by itself.

The first time, Kabto downloads a speech model, [Whisper base](https://huggingface.co/onnx-community/whisper-base) by OpenAI (Apache-2.0), 80 MB. It writes down English, Chinese, Spanish, Portuguese, French, Japanese, Russian and German. You choose the language there, or later in Settings under Voice, where you can also delete the model.

- **The sound stays on your device.** It is thrown away once the text is there. Only the download asks huggingface.co, which sees your IP address, not your voice.
- Three minutes at most in one go. Escape stops without writing.
- It makes mistakes, above all with names, noise and mixed languages. Read the text before you send it.
- The button is there only when your browser can use a microphone.

## Answer options

In the menu of models, or under Settings, Answers:

- **Longest answer (output).** From 256 to 16,384 tokens. A token is about three quarters of an English word. The answer stops there, even in the middle of a sentence. A model in this browser stops at 4,096.
- **Memory of the chat (context).** This is not [Memory](#memory), the notes. It is how much of the chat, your files and your rules the model reads, from 2,048 to 131,072 tokens. A program such as Ollama has a limit of its own, which you set there.
- **Wording.** Exact, balanced or free.
- **Thinking.** For models at a service that think before they answer.

They count for every answer in a chat, not for the Agent, games or Teach. If a service refuses one, Kabto asks again without all of them. Tried only with stand-ins for the services.

## Listen to an answer

Press **Listen** under an answer. Kabto reads it aloud, without code and tables, and **Stop reading** ends it. It uses only voices that are on your device, so nothing is sent. Some browsers also offer voices that send the text to a company: Kabto leaves them out. If there is no voice for the language, the app says so, and you can add one in the settings of your system. Tried with a stand-in for the voices, not with many real ones.

## Another answer, and back

- **Try again**, under the last answer, writes a new one. The one before is kept: "2 of 2" shows which one you see, and the arrows beside it go back and forth.
- **Edit**, under your last question, puts it back in the message box. Send it, and the old question stays as a version too. In an empty message box, the arrow up key does the same.

- **The arrow beside Try again** asks for the same answer in another way: shorter, longer, simpler, or from another model. The answer you had is kept as a version. If the other model is a service online, the chat goes there.

What you wrote after a version belongs to that version. Go back to the first one, and the messages that followed it are there again. The model only reads the version that is on the screen.

## Branch

**Branch**, under an answer, copies the chat up to that answer into a new chat. The first one stays as it is. Use it to try another direction. Only the versions on the screen are copied.

## Send the next message early

You can write while an answer is still coming. Press Enter, and your message waits above the box, marked **Next**. It is sent when the answer is finished. You can edit it or take it out before that.

Press Stop, or let the answer fail, and the waiting message goes back in the box instead of being sent.

You can also open another chat. The answer goes on, and the list shows which chat is being answered and which one has a new answer. Kabto writes one answer at a time, so a question in the other chat waits for its turn. All of this stops when you close the tab.

## What the model did

While an answer is made, a line above it says what happens now: thinking, searching your library, using a tool, waiting for your yes, writing. Afterwards the line says how long the work took. Click it to see each step with its time, and for a tool what was sent and what came back. The time you took to answer a question does not count. A quick answer without such steps has no line.

## When a chat gets long

A model can read only so much at once. When a chat is longer than that, a line under the answer says how many of the first messages it no longer sees in full.

Press **Go on with a summary**. The model writes a short summary of what came before your last question, and from then on it reads that in place of those messages. They stay in the chat, for you. You can open the summary, correct it or remove it. Read it once: a small model can leave out what matters.

## When a small model goes wrong

A small model can say the same thing again and again, answer in another language, or show text that was meant for itself. Kabto does what it can from outside:

- It gives small models short instructions and large models fuller ones. It names the language of your question, and today's date only when you ask about time.
- It stops an answer that goes round in a circle, keeps the first time, and says so under the answer. Ask for something "50 times", and it does not interfere.
- It takes out marks of the chat format, reasoning and its own instructions when a model repeats them.
- It asks a small model to choose its words with less freedom. A service that refuses this is asked without it.

None of this makes a model know more. We tried it with bad answers that we wrote ourselves, not with real models, so we cannot say how much better the answers get. You can measure it: `node tests/answers_bench.mjs` asks a model on your computer 40 questions, with the old instructions and with the new ones, and prints both.

In Settings, under Answers, you can turn on **Suggest what to ask next**: up to three short questions under the last answer. It is off at first, because every answer then takes a little longer.

## The list at the side

New chat, Agent, Search chats, Library and Projects are always there. The other parts are under **More**, below your chats, which stays open or closed as you leave it. The part you used last stays in sight.

## Find a chat again

- **Pin to the top** is in the menu of a chat, the three dots beside its name. So are **Rename**, **Move to a project**, **Save as a text file** and **Delete chat**.
- **Search chats** looks through the titles and the words of all your chats, and shows where the words are. Capitals and accents do not matter. The arrow keys and Enter work.

## Projects

A project keeps chats about one thing together. Open **Projects**, make one, and give it what it needs:

- **Instructions** go to the model with every question asked in the project.
- **Files**, up to 20, are read on your device. The passages that fit a question go to the model. A question about something else gets none.
- **Library**: a collection that new chats in the project begin with. When nothing in it fits a question, the model answers without it, and Kabto says so.

**New chat here** starts a chat in the project. **Task for the Agent** starts a task that gets the same instructions, files and collection. Its name stands at the top of the chat. Move an older chat in, or out, from its menu. When you delete a project, Kabto asks whether its chats go too. Projects are in the file that **Export everything** saves.

## Temporary chat

Turn on **Temporary** beside New chat, before your first message. This chat is not saved in this browser. It is gone when you leave it or close the tab. Changed your mind? Press **Keep this chat**.

It is temporary here, not elsewhere. The model you use still gets your messages, and an online service has its own rules for them.

## What Kabto should know about you

In Settings you can write something once, for every chat: what you do, how long answers should be, which language you want. Up to 2,000 characters. It is kept in this browser and goes to the model with every question, so do not write a password or anything the model should not read. A switch turns it off without deleting it.

A small model may not always follow it.

## Memory

Write "remember that I am vegetarian", or `/remember I am vegetarian`, and Kabto keeps it as a short note in this browser. No model is asked for that. It also works in French, Spanish, Portuguese, German and Russian, and in Chinese and Japanese with a colon. In Settings, under Memory, you can add, change, download or forget notes, or turn Memory off.

- **What the model gets.** Notes go with every question in a chat, and with every step of the [Agent](agent.md). First come those that share a word with it, then the newest, about 1,200 characters at most. So a few short notes all go along every time. A line at an answer in a chat says how many went along. The Agent does not say it.
- **Where they go.** To the model you use. With an online service, they leave your device.
- **Limits.** 200 notes of up to 300 characters. Kabto does not make notes by itself.
- **Never write a password, a key or a seed phrase.** Kabto refuses many notes that look like one, but it cannot recognize them all.

A [temporary chat](#temporary-chat) neither reads nor writes notes. **Export everything** includes them, and **Delete everything** deletes them. Memory was tried only with a stand-in for the model.

## Shortcuts

| Keys | What they do |
| --- | --- |
| Enter | Send. While an answer is written: send after it |
| Shift + Enter | New line |
| / | Choose a skill, in an empty message box |
| Arrow up | Edit your last question, in an empty message box |
| Esc | Stop the answer |
| Ctrl + K | Search your chats |
| Ctrl + Shift + O | New chat |
| Ctrl + / | Show this list |

On a Mac, use the Command key in place of Ctrl.

## Bring your chats from ChatGPT or Claude

1. Ask for an export of your data in the settings of ChatGPT or Claude. They send you a `.zip` file.
2. In Kabto, open Settings and press **Load a saved file**. Choose that `.zip`. You do not have to unpack it.
3. The chats are in your list, with their dates.

The file is read on your device. From a ChatGPT chat you get the version that was shown last. Load the same file twice, and nothing is there twice.

| What | ChatGPT | Claude |
| --- | --- | --- |
| The text of the chats | Yes | Yes |
| Pictures you sent, and pictures the model made | Yes, when the `.zip` holds them | No, only their names: Claude does not put them in the export |
| Files you attached | Their name and their text, when the `.zip` holds them | The text Claude wrote down for them. Other files only by name |
| What you said aloud | The words | - |
| Sound, canvas pages, artifacts, projects, what the model thought to itself | No | No |

Afterwards Kabto says how many pictures and files came and how many are missing. In the chat, a name with a dashed line stands where one is missing.

- **Pictures are made smaller**, as when you attach one: 1,280 pixels at most. Keep the `.zip` if you want the originals.
- **There is a limit**, because a browser keeps only so much: about 200 million characters of pictures and text from one export, which is about a thousand pictures, or half of the room that is free. The newest chats come first. Ten pictures and ten files at most stay in one message, and one can have 40 MB.
- **Did you load your export before version 0.7?** Load it again. The pictures go into the chats that are here.

Neither format has an official description, and both can change. We know them from what others wrote about their exports. We tried it only with files we made in that shape, not with real exports. If yours does not load, tell us, without sending the file.

## What we tried

Speaking was tried with the real speech model and one English recording, 11 seconds long, in Chromium on a computer. It has not been tried with other languages, on phones or in the desktop app.

All of this runs on every change, in Chromium, at the size of a computer, but only with a stand-in for the model. It has not been tested on real phones, or with most models. How good a summary is, and how well a model follows what you wrote about yourself, depends on the model.
