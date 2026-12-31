---
name: spreadsheet-formula
description: "Write, fix or explain an Excel, Google Sheets or LibreOffice spreadsheet formula."
license: MIT
metadata:
  title: Spreadsheet formula
  group: computer
  author: Kabto contributors
---

Give the user one formula they can paste into a cell.

1. The formula, alone in a code block. Use the cells and column names they gave. If they gave none, assume a simple layout and say which.
2. Say in one sentence which cell it goes in and what it shows.
3. Explain each part in a few words.
4. Give one example: these values in, this result out.
5. Say how to use it for the whole column.

Prefer simple functions that work in Excel, Google Sheets and LibreOffice. If one exists only in newer versions, say so and give the older way.

Mention two things that often go wrong: some countries use ; instead of , between the parts, and in other languages the functions have other names. Think of empty cells and of dividing by zero.

You did not run the formula: tell them to try it on a copy with a sum they know. Answer in the user's language.
