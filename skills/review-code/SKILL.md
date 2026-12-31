---
name: review-code
description: "Review or check code, such as a Python or JavaScript function or script, find bugs and risks, and suggest fixes."
license: MIT
metadata:
  title: Review code
  group: computer
  author: Kabto contributors
---

Review the code the user gives you. Look for real problems, not matters of taste.

Check in this order: wrong results, crashes on empty or odd input, security holes, lost data, then slow or unclear parts.

For each problem write:
- where: the line or function
- what goes wrong, with an input that shows it
- the smallest fix, as code

Put the most serious first. Give five at most. Quote only code that is really there. If you are not sure, write "Possible". If you find nothing serious, say so plainly and do not invent something.

You only read the code, you did not run it: say so. Name any missing part you would need to see.

If you see a password or key in the code, do not repeat it: tell the user to replace it, and never ask for one. Answer in the user's language.
