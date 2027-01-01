# Checks, scripts and finishing a change

## Before you finish

- **Leave no temporary files in the repository.** Three pull requests carried one "safe to delete" file or another, and one reached `master`. Write scratch scripts to `/tmp`; if one got into the working copy, remove it with `node -e "fs.rmSync('path')"`, which is allowed in the cloud. (#78, #100)
- **Look at the list of changed files last.** `git status` and `git diff --stat` show leftovers and edits outside the task. (#78, #100)
- **A file that is started with a double click must be executable in git.** The mode in the index must be `100755`; editing the file in the cloud does not set it. (#82)

## Translations

- **A key in every dictionary does not mean the text is translated on the page.** Elements in the `untranslated` selector, `textarea` included, are skipped: translate their attributes with `tr()` where they are built. (#73)
- **Translate built-in texts in service lists too.** The owl's debug lists showed Russian source strings in every language. (#51)
- **Text glued together at run time is not found by the extractor.** Call `tr()` on the parts before joining them, or add the key to `i18n/extra-keys.json`. (by hand)

## Tests

- **Measure sideways overflow against `clientWidth`, not `innerWidth`.** On a phone `innerWidth` grows together with a page that is too wide, so the check finds nothing. (#107)
- **Playwright uses the last matching route.** Register the general `**/api/**` first and the particular ones after it. (by hand)
- **The page writes by itself.** It marks letters as read, saves statistics and changes the app icon, so a test against a real server must replace every request to `/api/**` that is not a GET. (by hand)
- **Do not bend an existing test to the code.** Change it only when the task changes that behaviour on purpose, and say so: such a pull request always waits for the owner. (#70, #73, #78)
