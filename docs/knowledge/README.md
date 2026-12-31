# Knowledge base

What the project has already learned the hard way: from code reviews, browser QA, reworks and the owner's decisions.
Agents and people read it before they start, so that a mistake is made once.

## Topics

| File | Read it when you |
|---|---|
| [interface.md](interface.md) | change layout, styles, controls, notices or focus |
| [mail.md](mail.md) | change the server, accounts, letters, the calendar or lists of data |
| [checks.md](checks.md) | write tests, scripts or translations, or finish a change |
| [owl.md](owl.md) | touch the owl, the mouse, their texts or sounds |
| [decisions.md](decisions.md) | propose a feature or choose between two ways to do it |

Read this page and only the topics your task touches. The code is the source of truth: if an entry disagrees with it, trust the code and report the entry.

## How it grows

- **In the cloud** the Tech Writer adds entries after a merge (`factory-docs.yml`). Its sources are the code reviews, QA reports and owner's requests of the merged pull requests and the reasons of rejected proposals (`factory-lessons.mjs`).
- **Locally** whoever finishes a task adds what it taught, in the same set of commits.
- **Once a month** the cleanup looks for entries the code has outgrown (`factory-cleanup.yml`).

## What to write

One entry is one line: `- **The rule.** Why, in a sentence or two. (#106)`

- Only what will help again in another task. A bug that was fixed and cannot come back is not knowledge.
- A rule, not a story: what to do, then the reason. The source is a pull request, an issue or a commit; `(by hand)` if there is none.
- Look for a close entry first and extend it instead of adding a second one. Delete an entry that is no longer true.
- What every task must follow belongs in [RULES.md](../factory/RULES.md), what the app does in `PROJECT_SUMMARY.md`.
- The repository is public: no names, addresses, real letters or quotes from them.
- At most 40 entries in a file and 400 characters in an entry. `node .github/scripts/knowledge-check.mjs` checks the form.
