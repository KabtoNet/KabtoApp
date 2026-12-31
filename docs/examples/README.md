# Examples

Four small things that work, each with a page that goes from nothing to done. They need Node and nothing to install, except the last one.

| | What it is | What you learn |
| --- | --- | --- |
| [provider](provider/README.md) | A stand-in for a model server | Trying the app without a model, and adding a place where models run |
| [skill](skill/README.md) | One `SKILL.md` | Writing a skill, importing it, and adding one to the app |
| [mcp-extension](mcp-extension/README.md) | An MCP server with two tools | Giving a model a tool, and what the person has to allow |
| [seal](seal/README.md) | A check of a Kabto seal on the command line | Checking a file or a release without the app. Needs the signature kit of X Layer |

Do they still work with the app? This runs on every push too:

```sh
node docs/examples/check.mjs          # a second, no browser
sh build.sh
python3 docs/examples/check_app.py    # the same with clicks; needs Playwright, see CONTRIBUTING.md
```
