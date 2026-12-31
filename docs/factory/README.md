<h1 align="center">Mail Radar factory</h1>

<p align="center"><b>Claude Code agents propose, build, check and document improvements. The owner only decides.</b></p>

<p align="center">
  <img alt="agents: Claude Code" src="https://img.shields.io/badge/agents-Claude_Code-2457c5?style=flat-square">
  <img alt="runs on: GitHub Actions" src="https://img.shields.io/badge/runs_on-GitHub_Actions-2457c5?style=flat-square">
  <img alt="control: Telegram" src="https://img.shields.io/badge/control-Telegram-2457c5?style=flat-square">
  <a href="https://github.com/alek-sun/mail-radar/actions/workflows/bot-tests.yml"><img alt="Bot tests" src="https://img.shields.io/github/actions/workflow/status/alek-sun/mail-radar/bot-tests.yml?branch=master&label=bot%20tests&style=flat-square"></a>
  <a href="https://github.com/alek-sun/mail-radar/actions/workflows/workflow-lint.yml"><img alt="Workflow lint" src="https://img.shields.io/github/actions/workflow/status/alek-sun/mail-radar/workflow-lint.yml?branch=master&label=workflow%20lint&style=flat-square"></a>
</p>

<p align="center">
  <a href="#the-team">Team</a> ·
  <a href="#cycle">Cycle</a> ·
  <a href="#knowledge-base">Knowledge base</a> ·
  <a href="#auto-mode">Auto mode</a> ·
  <a href="#safety">Safety</a> ·
  <a href="#the-telegram-bot">Telegram bot</a> ·
  <a href="#setup">Setup</a> ·
  <a href="#running-things-by-hand">By hand</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-map-dark.png">
  <img src="factory-map-light.png" alt="The path of a change: the PM agent brings an idea, the owner presses Do, the Developer agent builds it, a script opens the pull request, the QA agent checks it in a browser while the Reviewer agent reads the code, the owner presses Merge and the Writer agent updates the docs. 33 improvements shipped on 24–29 December 2026, usually 1 h 13 min from Do to merged, 19 without rework, about $4 each" width="100%">
</picture>

> [!TIP]
> This is the full description. For five minutes of reading, take the [overview](OVERVIEW.en.md).
> The bot speaks Russian: button names here are translations, the Russian labels are in [Button names](#button-names).

## The team

| Agent | Model | What it does | Starts |
|:-:|---|---|---|
| <img src="owls/eagle.png" width="48" alt=""><br>**PM** | Sonnet | brings small ideas, turns the owner's words into a task | daily, `/ideas`, `/task` |
| <img src="owls/grey.png" width="48" alt=""><br>**Developer** | Opus | code, tests, translations, rework, conflicts | "Do" or auto mode |
| <img src="owls/spectacled.png" width="48" alt=""><br>**QA** | Haiku, Sonnet, Opus | rates ideas, clicks through the change on demo mail, reads outside pull requests | after new ideas and after every change |
| <img src="owls/tawny.png" width="48" alt=""><br>**Reviewer** | Opus | reads the diff with fresh eyes, blocks only errors it can show | at the same time as QA |
| <img src="owls/barn.png" width="48" alt=""><br>**Writer** | Sonnet | docs, screenshots and the knowledge base | after a merge, twice a day |
| <img src="owls/snowy.png" width="48" alt=""><br>**Bot** | no model | brings every decision to Telegram, starts what comes next | every minute |

### Every role in detail

<details>
<summary>Where each one runs, when it starts and what it may do</summary>

| Role | Where | When | Rights |
|---|---|---|---|
| PM (`.claude/agents/pm.md`) | GitHub Actions, `pm-daily.yml` | every day around 10:00 Amsterdam time, tops the undecided proposals up to three; on request (`/ideas` → "In the interface", or `/pmux`) a UX review in a browser comes first | proposals: only reads the repository; UX review: a separate job with its own Playwright script and screenshots in `.factory-ux/`, the answer is findings only |
| QA (`.claude/agents/qa.md`) | GitHub Actions, `pm-daily.yml`, `qa-weekly.yml` and `factory-qa.yml` | rates the PM's proposals; audit on Sundays at 10:00; checks factory PRs in a browser | rating and audit: read only (the audit also has `git diff/log/show`); the browser check writes its script and screenshots to `.factory-qa/`, and the workflow publishes the comment and pictures |
| Reviewer (`.claude/agents/reviewer.md`) | GitHub Actions, `factory-qa.yml`, the job `review` | next to the browser check, after every implementation and rework that changes more than documents | only reads the branch (`git diff/log/show`); a job without a model writes the PR comment. Its guide and the knowledge base come from `master`, not from the branch |
| Tests | GitHub Actions, `qa-push.yml` | every push to `master` that changes the app | `node --test`, `i18n-check` and `tools/rules-check.mjs` (colours only through tokens, no rounded corners in "Mono"; old violations are listed in `tools/rules-baseline.json`), no model |
| Brief (`factory-brief.yml`) | GitHub Actions | `/task <task>` to the bot; a reply to the PM's questions; "Up to the PM" | a job without a model opens a `brief` issue with the task; the PM (read only) asks questions, or writes requirements and turns them into a `from-owner` proposal (several, up to three, only for independent parts); QA rates them; issues and Telegram belong to a job without a model |
| Plan (`factory-plan.yml`) | GitHub Actions | "Do" on a proposal rated L | the Developer only reads code and writes a plan; a job without a model sends the issue comment and the Telegram message with "Approve plan" |
| Developer (`.claude/agents/developer.md`) | local Claude Code or GitHub Actions, `factory-implement.yml` | "take #N" locally, or the "Do" button in Telegram (for L, "Approve plan") | edits code; in the cloud only files, while the workflow makes the commit and the PR |
| Rework (`factory-rework.yml`) | GitHub Actions | by itself after the first QA verdict `issues` or failed checks; the "Rework" button; the owner's text: the "What is wrong" button or a reply to a message about the PR | the Developer edits files in the PR branch by the QA report and the output of the checks (or by the owner's requests), the workflow commits and pushes, then QA checks again; the first round after a QA report starts by itself (in auto mode up to five), further ones only by the button, as many times as the owner presses it |
| Another person's PR (`factory-external.yml`) | GitHub Actions | the "Review" button under the message about a new PR (or `/pr N`), then "Take into the factory" | review: a QA agent (Opus) only reads the PR laid out as text, and the tests run in a job without secrets; a job without a model moves it to a factory branch, and the Developer finishes it (`factory-rework.yml`, `request=outside`) |
| Merge (`factory-merge.yml`) | GitHub Actions | the "Merge" and "Resolve" buttons | updates the branch with `master`, checks and merges; the Developer sorts out a conflict or failed checks in the same run |
| Docs (`.claude/agents/tech-writer.md`, the section on the cloud Docs worker) | GitHub Actions, `factory-docs.yml` | after a merged factory PR (in a series of merges, after the last one); at 06:00 and 18:00 UTC if code has changed since the last pass; `/docs` in Telegram | updates documents, README screenshots and agent guides, and commits straight to `master`; does not touch code. If the browser for screenshots cannot be prepared, it updates the texts only and says so in Telegram; the line `Screenshots-pending-since` in the commit tells the next pass from which commit to check the screenshots |
| Cleanup (`factory-cleanup.yml`) | GitHub Actions | on the 1st of every month around 10:00 Amsterdam time | read only; one `feature-proposal` with the label `cleanup` (duplicates, stale code) or nothing; a job without a model creates it |
| Telegram buttons | GitHub Actions, `telegram-poll.yml` | every minute: cron-job.org starts it from outside through `workflow_dispatch`; GitHub's own schedule is a spare one (see [Timing](#timing)) | labels and closing of issues, starting of implementation and rework, cancelling a run, merging and closing factory PRs; refreshes the live task messages and the pinned status; reports any Actions run that has failed since the last poll if its own report did not (`factory-alerts.mjs`); reports a failure of the poll itself only when the last three in a row failed |
| Tech Writer (`.claude/agents/tech-writer.md`) | local Claude Code | after the Developer | edits documents |

The shared rules are in `docs/factory/RULES.md` (the local `CLAUDE.md` is not in Git and is not available in the cloud).

</details>

## Cycle

### 1. Proposals

- **UX review, only on request** (`/ideas` → "In the interface", or `/pmux`). In a separate job (Playwright needs sudo) the PM opens every tab, menu and dialog and walks the main flows on made-up letters: 1440 and 390 px, dark theme, "Classic", German (up to 300 steps and 90 minutes; only the screenshots that findings refer to go to the `factory-shots` branch). It judges the interface critically by Nielsen's heuristics, consistency, hierarchy and WCAG 2.2 AA (the UX review section of `pm.md`). The answer is up to 12 findings with screenshots and a list of what could not be opened. All findings are kept in an issue "UX review — date" (label `ux-review`, numbers F1, F2…, screenshots); only the latest review is open, older ones are closed. If the review failed or was not asked for, the PM proposes from the code as usual.
- **On schedule** the PM tops the undecided proposals (neither accepted nor deferred) up to three: with 0 waiting it brings three, with 2 waiting one, and with 3 or more the day is skipped. `/ideas` (like `/pm` and `/pmux`) always brings three. The PM reads code, documents, the factory's past proposals and the commits of the last 30 days and proposes as many improvements as the run asks for (one to three). After a UX review all of them come from its findings, with a screenshot (branch `factory-shots`, folder `ux-run-<id>`) in the section "Seen in the UX review"; without one, at least one comes from the unticked findings of the open review. Used findings get a tick and a link to the proposal in the review issue. After a review the first card has the link "All findings of the review: N".
- **QA** checks the proposals against the code: feasibility, effort, risks, how to test.
- **Only small improvements**: the PM is asked for up to a day of work, two or three days at most. What QA rates L or not feasible gets no issue and is not shown (the run log names it), so a run may bring fewer than three; if nothing is left, the bot says so (in auto mode the PM is simply asked again). The owner's own tasks (`/task`) and the monthly cleanup are not cut.
- **A separate step without a model** creates an issue with the label `feature-proposal` for each proposal and sends short cards to Telegram: the Russian title, "#N · effort", one sentence and a link to GitHub. There is no header and no "more ideas" message, and only the first card makes a sound; a cleanup says so in its subtitle. Issues and QA reports are in English (the repository is public), Telegram messages are in Russian.
- **The owner's decisions** are the decision log: the owner sets `accepted`, or closes the issue with the label `rejected`. The PM does not repeat anything open (deferred ones with the label `deferred` included), accepted or rejected. After "Reject" in Telegram the bot asks for a reason ("not needed", "exists", "too big", "other") and sets the label `rejected:<reason>`.

### 2. "Do", plans and the queue

- "Do" in Telegram sets the label `accepted`. If QA rated the proposal L, `factory-plan.yml` runs first: the Developer writes a plan, which arrives as an issue comment and in Telegram with the "Approve plan" button (label `plan-approved`). An L task never starts without an approved plan; with one, the implementation gets the plan from the bot's comment.
- **Queue** (`factory-queue.mjs`): "Do" can be pressed on several tasks, but they are done one at a time, plans too. The next one starts by itself from a fresh `master` within a minute after the previous PR is merged or rejected (no implementation is running, no plan is being written and there are no open factory PRs), so PRs hardly ever conflict. In auto mode a PR that waits for the owner does not hold the queue (`auto.waits`).
- A failed or empty implementation does not hold the queue; "Retry" under its result puts the task first. A plan for an L task is written in its turn and holds the queue while it is being written; waiting for approval does not hold it, and after "Approve plan" the task joins the queue again. "Plan again" puts it first. A part of a brief that builds on another part waits for that part's merge; if that part is closed without an implementation, the dependent one leaves the queue with a message.
- Buttons of a queued task: "Do next", "Start now" (do not wait for the previous PR; a task that still needs a plan does not have it), "Remove from the queue". On every change of order the bot updates the place and the reason for waiting in the messages of all queued tasks (`cards` in the same issue).
- The order is kept in the issue "Factory state" (`tasks`). It is visible in `/list` under "Queue" and in the morning note; the pinned status shows the number of tasks. During a pause on a usage limit the queue stands still.

### 3. Implementation

- The Developer in the cloud makes the change and updates the documents. The workflow runs `node --test` and `i18n-check` and opens a PR from the branch `factory/issue-N`. The agent works and is checked in its own job; a separate job without a model makes the commit and the PR. If the agent changed anything in `.github/`, nothing is published.
- If `master` has moved on during the run, it is merged into the branch before the push (otherwise GitHub refuses to create the branch when a workflow has changed in `master`).
- If the implementation changed nothing or failed, the message has "Retry" (the task starts anew), "Later" (the label `accepted` is removed) and "Reject".
- **An unfinished implementation is not lost.** If the Developer was cut off (out of steps or limit), a job without a model saves the edits and the note `.factory-progress.md` (what is done, what is left) to the branch `factory/issue-N-wip`. The next run ("Retry", or the repeat after a pause) puts it on top of a fresh `master` and goes on from there; on a conflict it starts over. The `-wip` branch is deleted once the PR is open.
- A change made in the cloud is not checked on real mail, and the PR says so.

### 4. Browser QA, code review and rework

- In `factory-qa.yml` the QA agent starts the branch's server on made-up letters (`tools/demo-mail.mjs`) and walks through the change in Chromium with Playwright: the main flow, edge cases, 390 px, dark theme, "Classic", another language. Its conclusion and up to 6 screenshots become a PR comment (the pictures are in the `factory-shots` branch) and an album in Telegram, and the bot sends the result with buttons.
- **Code review.** While QA clicks through the page, the Reviewer reads the change in a job of its own. It sees the task, the diff and the [knowledge base](../knowledge/README.md), not how the Developer reasoned. Its answer has two parts, both in one PR comment:
  - **errors**: what it has checked in the code and can show (file, line, the steps and the wrong result), a broken rule of `RULES.md`, a leftover file. They start a rework, in the same round as the QA findings;
  - **advice**: everything else, up to five lines. It starts nothing.

  After a rework the Reviewer looks only at whether its errors are fixed and at the new edits.
- **The review never holds a PR up.** It has 12 minutes. If it fails, gets stuck or meets the usage limit, the PR goes on, and the Telegram result says "no code review". It is skipped when only documents changed.
- The job repeats a failed Playwright installation once and prints the end of its log after a second failure. If the tests passed but the browser check did not start or got stuck, the result has "Check again", which starts `factory-qa.yml` for this PR anew.
- If the verdict is `issues`, the review found errors or the checks failed, a rework round (`factory-rework.yml`) starts by itself first. That message comes without a sound and only with "Reject"; a new result comes after the new check. Otherwise the buttons are "Merge into master" (only if the checks passed), "Rework" (if there is something to fix, after any number of rounds) and "Reject".
- Rounds are counted by the lines `Factory-rework: N` in the commits of the branch: only the first starts by itself (in auto mode up to five, see "Auto mode"), every further one by the button, without a limit. If a rework changed nothing or failed, the bot says so and offers "Merge into master" (the merge checks the branch again) and "Reject", and after a failure "Retry" too.
- If a PR deletes existing tests (`*.test.js`) or removes lines from them (`import` lines and new tests do not count), the PR description, the QA comment and the Telegram message warn about it.
- "Reject" under a PR deletes the branch and removes the label `accepted`, and the bot asks what to do with the proposal: "Do again", "Later" or "Reject for good". "Reject" under a proposal closes the issue with the label `rejected`.

### 5. Merge

- "Merge" (`factory-merge.yml`) first merges a fresh `master` into the branch and runs the checks again. On a conflict or failed checks the Developer sorts them out in the same run by the meaning of both changes, and the checks run again. The PR is merged only if everything passes; then the workflow closes the issue and starts Docs (unless another merge follows in the queue). If the Developer could not do it, the bot offers "Resolve": one more try, without merging.
- Factory commits and PRs carry the line `Generated-by: factory <role> (<model>)`. The owner is the author of factory commits in `master` and `github-actions[bot]` the co-author (`Co-authored-by`): before the merge `factory-squash.sh` folds the PR branch into one commit on top of `master` and overwrites the branch, and the PR is merged with a rebase, which keeps the author (GitHub's squash would make the bot the author, because the bot opens the PR). Docs commits are signed the same way.

### 6. A task from the owner

`/task <what is needed>` to the bot (or `/task`, then the text as a reply to the bot's message). A job without a model opens a public `brief` issue with the text. The PM studies the code and does one of two things:

- **sends up to 5 questions**, each with a topic, lettered options and a 💡 at the PM's advice. The owner replies to that message, briefly ("1B, 2A", with the Russian letters of the options) or in their own words; the bot writes the answer as a comment in the brief and starts the next round. With "Up to the PM" the PM chooses and lists its assumptions. After three rounds of questions the PM decides by itself;
- **writes requirements** (goal, scenarios, acceptance criteria, scope) as a comment in the brief and turns them into proposals with the labels `feature-proposal` and `from-owner`: usually one, with "Step 1", "Step 2"; several, up to three, only if the parts can be built and merged separately in any order. QA rates each, the brief is closed, and the proposals arrive with the usual buttons.

The brief is public: do not put anything personal in the task.

### 7. Another person's PR

`factory-external.yml`, `factory-outside.mjs`. The poll finds open PRs to `master` that are not from bots (Dependabot and drafts do not count) and writes about each once: "Review", "Skip", "Reject". They are also in `/list`, in the status and under `/pr` (`/pr 12` for a particular one, skipped or draft included).

- **"Review"**: a job without a model looks at which files the PR changes and whether it merges with `master`; a QA agent reads the changes (the section on outside PRs in `qa.md`), while `node --test` and `i18n-check` run separately. The Telegram report covers safety, checks and what is left to finish. Verdicts: `ok`, `concerns` (the owner decides), `unsafe` (it cannot be taken).
- **The owner's own additions**: a reply to any message about the PR, or the "Add changes" button under the report. The bot keeps them in the issue "Factory state" (it is public, so nothing personal; the author is not sent anything) and on "Take into the factory" adds them to the factory PR as `## Owner's request` comments. The Developer and QA get them as ordinary requests of the owner: they win over the review report, and a later one wins over an earlier one. "Skip" and "Review again" do not erase them. If the PR is already in the factory, such a reply starts a rework at once.
- **Not taken**: a PR that changes `.github/`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `docs/factory/`, `mac/factory-preview*`, `.mcp.json`, `.gitattributes` or `.gitmodules`, or adds symbolic links or submodules. The bot names the files.
- **"Take into the factory"** holds for the reviewed commit: if the author has added new ones, a new review is needed. A job without a model creates an issue (label `outside`) and a factory PR from the branch `factory/issue-N`, where the author's code is one commit on top of `master`. A conflict is carried over as markers. Finishing starts at once: the Developer (the section on outside PRs in `developer.md`) resolves the conflict, fixes the findings and adds tests, translations and documents; then come QA and the usual path. The task queue waits for a decision on this PR as on any factory PR.
- **After "Merge"** the PR's author stays the author of the commit in `master` (with the `users.noreply.github.com` address of their account; other commit authors become `Co-authored-by`), and the original PR is closed with a thank-you. "Reject" under the factory PR closes only the copy, and the bot asks about the original separately; "Reject" under the original closes it with a short comment to the author.

### 8. Locally, weekly, monthly

- **Locally**: on "take #N" the Developer makes the change in `master`, and the last commit with `Closes #N` closes the issue; the Tech Writer updates the documents and `ROADMAP.md`.
- **On Sundays** QA goes through the week's changes and the test results; if it finds problems, they become one `qa-report` issue. A job without a model (`factory-summary.mjs`) also sends a weekly summary to Telegram: merged, proposed, accepted, rejected, how many needed no rework, the usual time from "Do" to merge, spending per agent and, if there are open `qa-report` issues, a "🔎" line about the QA audit with the number of problems and a link to the list (a report counts while its issue is open). Details (reasons for rejection, QA verdicts, rounds) are in the run log.
- **On the 1st** the cleanup proposes one removal of duplicated or stale code; then the usual cycle follows from the owner's decision.

## Knowledge base

[`docs/knowledge/`](../knowledge/README.md) is what the factory has learned: short rules with a reason and a source, by topic (interface, mail and server, checks, the owl, the owner's decisions). A mistake found once becomes a line that every agent reads before the next task.

- **Who reads it**: the shared rules (`RULES.md`) send every agent to the index and then only to the topics of its task, so it costs little of the limit. The Reviewer looks for repeats of known mistakes first; the PM reads the owner's decisions.
- **Where entries come from**: after a merge `factory-lessons.mjs` (no model) collects the code reviews, QA reports with problems and owner's requests of the PRs merged since the last Docs pass, and the proposals rejected since then with their reasons. Only comments by `github-actions` are read. The Tech Writer keeps what will help in another task, usually nothing to two entries a pass. Local tasks add their own.
- **How it stays small**: `knowledge-check.mjs` allows one line per entry, a source for each and 40 entries in a topic. If new entries break the form, the workflow puts the folder back and publishes the other documents. The monthly cleanup looks for entries the code has outgrown.

## Auto mode

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-auto-dark.png">
  <img src="factory-auto-light.png" alt="Auto mode: pick a small task after 10:00, build, check with up to five reworks, then merge if everything is clean or leave it to the owner if it is doubtful" width="100%">
</picture>

`/auto` in the bot switches it The default is manual: the owner decides everything. In auto mode the factory builds and merges one improvement a day by itself. The logic is in `factory-auto.mjs`, the step "Auto mode" of every Telegram poll; the state is the field `auto` in the issue "Factory state".

- **Choosing a task**: once a day after 10:00 Amsterdam time, if the queue is empty and no task is in progress. PRs that wait for the owner do not get in the way. It takes an undecided proposal that QA rated feasible (`yes`) with effort S or M: the owner's tasks first, then S, then older ones. The issue gets the labels `accepted` and `auto` and joins the ordinary queue. If nothing fits, the PM is asked again and again, up to five times a day (`auto.asks`); a failed PM run counts and is followed by the next one. After two requests without a "yes", a "partly" proposal is taken too. Only after five does the bot say, with a sound, that there is no improvement today. The day is closed only once the task is in the queue, so a failed call to GitHub is made up for by the next poll. L, "no" and deferred proposals are never taken.
- **Merging by itself**: only for tasks with the label `auto`, when nothing is running on the PR, QA checked exactly the latest version of the branch (a hidden `factory-qa` mark in the QA comment), the verdict is `pass` or `skipped`, the tests passed, the code review found no errors (or did not take place) and existing tests were not changed.
- **Reworks**: a verdict `issues`, errors found by the code review or failed checks start a rework by themselves, up to five rounds (`LIMIT`). The review alone starts none after the second round (`REVIEW_LIMIT`): two agents that do not agree are not left to argue, the PR goes to the owner and does not hold the next improvement. The poll starts them within a minute or two; the QA report only says so.
- **Repeats**: apart from the reworks, a task gets up to five repeats (`auto.work`): an implementation that failed before its PR, a rework that failed or changed nothing, a browser check that got stuck, a merge that did not go through, a version of the branch QA has not seen (for example, the Developer corrected it during the merge). A one-off failure and a usage limit are handled by the poll first and do not count. A run the owner stopped is not repeated until the branch changes.
- **A PR left to the owner** does not hold the next improvements, so several may be open. The Developer resolves their conflicts at the merge.
- **Not merged by itself**, but sent to the owner with the reason: problems left after five reworks or five repeats; changed existing tests; changes to the mail clients (`gmail-*`, `imap-*`, `smtp-*`), `PRIVACY.md`, `TERMS.md`, `package.json`, `mac/`, or files outside the app and the documents; changed lines of code with sending, the bin, sign-in, tokens, new network addresses or starting of programs (`SENSITIVE_CODE`). The check is rough and stops too much on purpose.
- **Commits**: the improvement lands in `master` as several commits: code, tests, translations, documents (`SPLIT=true` in `factory-squash.sh`). The subject of each ends with `(#PR)`, which is how the rollback finds them. In manual mode it is one commit, as before.
- **Back to manual**: nothing new is taken or merged, a queued task goes back to the proposals, and one that has started is finished and its PR waits for a decision. The bot at once shows up to five latest automatic changes: undo the last one, the last two and so on. The same is under "Undo changes" in `/auto` and under the message about the merged improvement of the day.
- **Rollback** (`factory-rollback.yml`, `factory-revert.sh`, no model): one commit per PR. The tests run in a job without write access; a second job repeats the rollback and publishes it only if the files match the checked ones. A PR whose code was changed again later is skipped as a whole; in the documents the later text stays, and Docs corrects it. The PR gets the label `rolled-back` and the proposal `rejected`, so the PM does not repeat it.
- A task that the owner took ("Do") waits for "Merge into master" in auto mode too. Code reaches the owner's Mac only after `git pull`.

## Failures, limits and saving

- **A failed run**: the message names the step and the reason (for example, the agent ran out of steps, `--max-turns`). If Claude itself refused, the step `claude-error.mjs` in the agent's job reads its answer and names the reason in Russian: the subscription limit is used up (with the reset time, if Claude gave it), the credits are used up, the token is invalid, the servers are overloaded.
- **"Retry"** restarts the failed jobs of the same run (`gh run rerun --failed`). It is under messages about a failed rework, merge (together with "Reject") and Docs, and under failures found by the poll (except a failure of the poll itself). After a failed implementation it starts a new implementation, not the old run; after a failed plan the button is "Plan again".
- **Docs and conflicts**: if a Docs change collides with new commits in `master`, the workflow starts itself again once (`retry`) without a word, and a message comes only after a second conflict. "Retry" for Docs starts a new run of `factory-docs.yml` on a fresh `master` with the same reason: Docs writes straight to `master`, and repeating the old publish job would fail on the same conflict.
- **Usage limit**: the poll handles these failures (`factory-alerts.mjs`), and the report jobs stay silent. On a Claude **subscription limit** the factory pauses (`factory-pause.mjs`) with one message that gives the reset time. Failed runs, and presses that would start an agent, wait in a queue (a hidden block in the issue "Factory state" with the label `factory-state`), and the pinned status shows the pause. After the reset the poll starts what was put off; "Start now" does not wait.
- **A one-off failure** (overloaded Claude servers, a lost runner or network) is restarted once by the poll; if the repeat fails too, the ordinary message comes.
- **Spending**: after every agent `claude-error.mjs` writes to the run a `Usage` mark (role, model, steps, tokens, cost at API prices) and a `Limits` mark (how much of the subscription's 5-hour and weekly windows is used, for the pinned status). The weekly summary and `/usage` add them up per agent (Developer, QA, Reviewer, Docs, PM; messages show only the cost), and the morning note shows one total.
- **Saving the limit**: browser QA does not run if a PR does not change what a person sees (only `server.js`, tests, `tools/`, documents), and the result then speaks of passed tests, not passed checks. Docs retakes screenshots and starts Playwright only after interface changes. The weekly audit is skipped if the app has not changed during the week (the summary comes anyway). The scheduled PM only tops the proposals up to three and does not run when there are three or more. Agents read large files in pieces (`RULES.md`), and the Developer starts from the files in "Scope and files".
- **Models**: Opus for the Developer (implementation, rework, conflicts, plans for L); Sonnet for the PM, the brief, browser QA, the audit, the cleanup and Docs; Haiku for rating proposals. The code review and the review of another person's PR use Opus.
- **Poll watchdog**: a poll started by GitHub's spare schedule checks when the last poll from cron-job.org was and, if that is more than 30 minutes ago, reports that the Telegram poll has stopped (once per stop).
- **Bot tests**: on every push that changes `.github/` or `mac/factory-preview.mjs`, `bot-tests.yml` runs `.github/scripts/test/`: the bot and the Mac side of the Gist sync against a made-up GitHub (`test/bin/gh`) and Telegram (`fake-telegram.mjs`), without secrets or real calls. They also check the form of the knowledge base. Locally, from the root: `node --test '.github/scripts/test/*.test.mjs'`. A new button or command comes with a test.
- **Workflow checks**: on every push that changes `.github/`, `workflow-lint.yml` runs actionlint and zizmor (dangerous substitutions, credentials in checkout, needless secrets, vulnerable actions). Once a week Dependabot sends a PR that updates the pinned SHAs of the actions; the owner merges it, and the factory does not touch such PRs.

## Safety

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-safety-dark.png">
  <img src="factory-safety-light.png" alt="Two separate jobs: the agent job has a model, a read-only token and a limited network; only files go to the publish job, which has no model, looks for secrets and opens the pull request" width="100%">
</picture>

- **Another person's code does not run next to secrets until the owner has taken the PR after a review.** The reviewing agent works in a copy of `master`, with the PR next to it as text (`.factory-outside/`); it can only read the working folder, with no shell, edits or network. The PR's tests run in a job without a single secret. Long unbroken strings are cut from the agent's answer, so that a token cannot leave through the report. The remaining risk: a model may miss harmful code, and after "Take into the factory" that code runs next to the Claude token like the factory's own. When in doubt, look at the changes first, through the link in the report.
- The repository is public, so agents do not react to `@claude` or to other people's issues and comments (another person's PR is read only when the owner presses the button). Runs start only on schedule, by hand, by the owner's buttons and commands to the bot, or from the factory's own workflows (tests: on a push to `master`). Of the past proposals, only those created by `github-actions` are read.
- When rating and auditing, the PM and QA only read: a separate job creates the issues and the Telegram message from ready JSON. Browser QA runs code only from a factory PR, without `git push`, `gh`, `curl` or web tools. Docs also works without `git push` and `gh`: the workflow undoes everything that is not a document or a file in `docs/` before the commit. The Developer in the cloud edits files, but without `git push`, `gh`, `curl` or web tools; a separate job without a model makes the commit, the push and the PR, and the report scripts come from `master`, not from the changed branch.
- The brief reads only the issue text and comments by `github-actions` (the bot writes the owner's answers in its own name, and only from messages in the owner's chat). Rework takes only open factory PRs and, of the comments, only the QA report and `## Owner's request` by `github-actions` (written by the bot, and only from a reply in the owner's chat). Of the comments, the implementation reads only the plan by `github-actions`, and only with the label `plan-approved`.
- Only jobs without a model have the Telegram token: a separate job sends the report after the agent's work.
- Jobs with a model have a read-only GitHub token: jobs without a model write the push, PR, comments, merge and the `factory-shots` branch. Changes leave the agent's job as an artifact (a git bundle); `.github/scripts/factory-take.sh` takes only the file tree from it and makes the commit anew (the agent's commits, authors and history are not carried over). Publishing is cancelled if the diff contains the Claude token word for word, if an implementation or rework changed `.github/`, if during a merge the `.github/` files differ from both `master` and the branch, or if Docs changed something other than documents. QA screenshots with a token are not published.
- The Reviewer has no shell beyond reading git and no edits. A PR cannot change its own reviewer: the guide and the knowledge base are copied from `master` before the switch to the branch.
- `sudo` is off (`disable-sudo`) in all jobs with a model except Docs and the browser checks (Playwright installs packages for them through apt), so that an agent cannot lift the network block.
- All actions in the workflows are pinned to a commit SHA (with the version in a comment next to it); add new ones the same way.
- The network in jobs with a model is closed (`step-security/harden-runner`, `egress-policy: block`): even through `node`, only the hosts in `allowed-endpoints` can be reached: Claude, GitHub and npm; for Docs and the browser check also Playwright and apt; for implementation, rework, merge, Docs and the browser check also GitHub's artifact storage (including `*.blob.core.windows.net`). Telegram is not in the lists. If a step needs a new host, add it to the list of that workflow.
- Buttons work only when the owner presses them (`TELEGRAM_CHAT_ID`). Implementation takes only open factory issues with the labels `feature-proposal` and `accepted`; merge takes only factory PRs from `factory/` branches. Without a press, only an auto mode task with clean checks is merged (see [Auto mode](#auto-mode)).
- The cloud has no mail, Gmail tokens, `.env` or `.data/`: agents do not see personal data. Issues are public.

## Timing

- GitHub's cron is in UTC, and GitHub starts scheduled runs late, sometimes by several hours (about 7 hours on 24 December 2026), or skips them; in a public repository the schedule is switched off after 60 days without commits. The PM, the audit and the cleanup therefore have a run at 08:00 UTC (10:00 in summer) and spare ones at 09, 12, 15 and 18 UTC, and the first step skips the extra ones: the PM runs from 10:00 Amsterdam time if there have been no proposals today, the audit on Sunday from 10:00 if there has been none today, the cleanup on the 1st from 10:00 if there has been none this month.
- `telegram-poll.yml` is therefore started from outside by cron-job.org every minute (this does not depend on the owner's computer); GitHub's schedule in it is a spare one. Each run first handles what has piled up, checks for failures and starts the next task, and then listens to Telegram (long polling, `LISTEN_UNTIL`) until the 48th second from its start; meanwhile it refreshes the stages of the tasks and the pinned status. An answer therefore comes in 1–3 seconds, and in the gap between runs within half a minute.
- One bot's `getUpdates` cannot be read from two places, so the runs go one at a time (`concurrency`). GitHub cancels a surplus waiting run, and `factory-alerts.mjs` ignores such runs. Every update is confirmed before it is handled: a press that was cut off can be repeated, while a task started twice is worse.

## Setup

The owner's steps (they involve tokens and signing in to accounts):

1. The Claude subscription token: `claude setup-token` in a terminal.
2. The Telegram bot: `/newbot` in @BotFather gives a token; write any message to the bot; the chat id is the field `chat.id` in the answer of `https://api.telegram.org/bot<token>/getUpdates`.
3. Secrets (type the value into the hidden prompt, do not paste it into a chat):
   - `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R alek-sun/mail-radar`
   - `gh secret set TELEGRAM_BOT_TOKEN -R alek-sun/mail-radar`
   - `gh secret set TELEGRAM_CHAT_ID -R alek-sun/mail-radar`
4. GitHub Actions must be allowed to create PRs: Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests".
5. The Telegram poll (a job in the owner's cron-job.org account): every minute `POST https://api.github.com/repos/alek-sun/mail-radar/actions/workflows/telegram-poll.yml/dispatches` with the body `{"ref":"master"}` and the headers `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`; the answer is `204`. The token is fine-grained, for the repository `alek-sun/mail-radar` only, with the right Actions: Read and write. When it expires, cron-job.org gets a `401` and sends an email about the failure: issue a new token and replace it in the job. To check: `gh run list -w telegram-poll.yml` shows a `workflow_dispatch` run every minute.

Without the Telegram secrets proposals are still created, with a warning in the run log.

To check the setup:

1. `gh workflow run pm-daily.yml -R alek-sun/mail-radar`: after a few minutes there are three `feature-proposal` issues and a message in Telegram.
2. `gh workflow run qa-weekly.yml -R alek-sun/mail-radar`: the report is in the run log; there is a `qa-report` issue only if problems were found.
3. Any push to `app`: a green run of "Tests on push".

## The Telegram bot

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-telegram-dark.png">
  <img src="factory-telegram-light.png" alt="The Telegram bot: an idea arrives with Do, Later and Reject; a live message shows the stages with Stop; the result comes with Merge, Reject, What's wrong and Open on Mac; below are the commands" width="100%">
</picture>

### Messages

- Proposals keep the Russian title and summary in a hidden block `<!-- factory-ru … -->` at the end of the issue, and all messages use it to name the task in Russian. In proposal cards the number is short ("#22 · 2–3 days"); messages about work on a task label both numbers, the proposal and the PR. Messages are short, with the details on GitHub.
- Messages are Telegram HTML (`card()` in `.github/scripts/telegram.mjs`): a bold title, a subtitle, sections as lists, a link at the end; all text is escaped. The poll sets the bot's name and profile texts (`PROFILE` in `factory-telegram.mjs`); the avatar is `docs/factory/bot-avatar.png` (drawn by `bot-avatar.py`), set by hand in @BotFather.
- **One thread per task**: all messages about a task are replies to the original proposal (the bot keeps the message numbers in a hidden block `<!-- factory-tg … -->` in the issue). While the task runs, the thread has one live message with the stages (`factory-progress.mjs`, refreshed by every poll) and the "Stop" button (`gh run cancel`). When the run ends, the live message is deleted, because the result comes separately; only the line about a stopped run stays.
- Under a pressed button the bot writes the time, the outcome and a link to the run. After "Merge" and in the result of a merge it names the next task in the queue.
- **Sound**: messages with buttons have it (those about failures too); the rest, and the list from `/list`, arrive silently. The bot reports a successful Docs run only if the owner asked for it (`/docs` or by hand) or the "Update Gist" button is needed, and a failed one always. The section on checks in a QA result is there only when something did not pass or old tests were changed.
- **Morning note** (`factory-digest.mjs`): once a day after 9:00 Amsterdam time: what was merged and how many new proposals came in the last day, what waits for a decision (all undecided proposals of any day, a short line each with number and title), the task queue and the agents' spending; of the deferred proposals only the number is given. If nothing was done and nothing waits, there is no note.

### Commands

`/status`, `/list`, `/task`, `/ideas` (new proposals), `/auto` and `/pr` (other people's PRs) are the main ones; `/docs`, `/gist`, `/usage`, `/pm` and `/pmux` are typed. "Task", "Status" and "List" are buttons under the input field (they appear with the list of commands in answer to `/start` or an unknown command).

- **Pinned status** (`factory-pin.mjs`, refreshed by every poll) is short and has no empty sections. "Decide" lists PRs, plans, briefs with questions and other people's PRs, a line each, and proposals as one number. "In progress" lists runs (by `run-name`; those that GitHub has not given a machine yet are shown as starting), the number of queued tasks and a pause on a limit. Every line has an icon, the Russian name of the task and its number, and running ones have the minutes. At the bottom the "🔋" line shows what is left of the Claude limit and the reset times for the 5-hour and weekly windows; the smaller of the two percentages is also visible in the pin's bar.
- The limit numbers are as of the last agent run: Claude Code reports them with the model's answers, the step `claude-error.mjs` writes the `Limits` mark, and the poll (`factory-limits.mjs`) carries it to the issue "Factory state" (`limits`). The marks and the issue are public, like `Usage`. Without data about the windows there is no line.
- **`/status`** does not send a copy: a new message is pinned and the old one deleted (Telegram does not allow deleting one older than 48 hours; it is then unpinned and loses its text and buttons).
- **Buttons under the status**: "Merge PR #N" if the last browser QA passed and old tests were not changed, otherwise "Decide on PR #N" (sends the PR card with all its buttons); "Approve plan #N"; "Decide on proposals" (sends their cards). The outcome of a press comes as a separate message.
- **`/list`** has only what waits for a decision: one message with one item per page and paging, which stays after a decision. The last row of buttons opens other lists in the same message, "Queue: N" and "Deferred: N", and from there a button leads back to the decisions. These buttons keep the place and the key of the item (`list:<place>:<key>`; the keys `queue…` and `later…` are the queue and the deferred ones), so the list can shrink on the go; the queue does not refresh `/list` messages.
- **"Reject" under a PR** deletes the branch, so the first press only changes the button to one that asks for confirmation.
- Under a proposal there are "Do", "Later" (label `deferred`: the proposal stays open and is in `/list` under "Deferred", from where it can be done or rejected) and "Reject"; after a rejection, also after choosing a reason, there is "Bring back".

### Writing to the bot in plain words

- The bot tells which task a reply belongs to by the title and subtitle of the message (`replyTarget`), not by numbers in the notes. A reply to the status or the morning note counts as ordinary text.
- **Ordinary text** without a command, or a photo caption: the bot asks whether to make it a task for the PM, and a "yes" starts a brief (the text comes from the original message; the picture is not passed on, because the brief is public). To a voice message, a photo without a caption, a sticker or a file the bot answers that it understands only text.
- **A reply to a proposal** (a card, a plan, a failed implementation) is a clarification: the bot adds it to the issue text as the section `## Owner's notes` (`addOwnerNote`), so all agents read it, and gives the buttons for the task's stage: a decision, the queue, "Plan again", "Retry". If the task already has a PR, the reply becomes a rework request; if the Developer is already working, the bot says that it was not written down. The issue is public: nothing personal.
- **Remarks on a PR**: "What is wrong" (under a QA result, under the message about opening on the Mac, in `/list`, under the results of rework and merge, while the PR waits for a decision) opens the reply field; a plain reply to any message about the PR works too. The bot writes the text to the PR as a `## Owner's request` comment and starts a rework, followed by QA.
- The Developer (in every rework round) and QA get all requests on the PR (`factory-requests.mjs`, only the bot's comments): they win over the original task and the QA findings, and a later one wins over an earlier one. QA checks them first and writes about each in the report. A rework by request is `factory-rework.yml` with `request=true`; such rounds are counted apart from the QA rounds, with the line `Factory-owner-request: 1` in the commit. The PR is public: nothing personal in the reply.

### Gist copies of PRIVACY.md and TERMS.md

If a merged factory PR or Docs changed `PRIVACY.md` or `TERMS.md`, their copies in the Gist are updated by themselves; the "Update Gist" button appears only if the Mac could not be asked. For edits made straight in `master` there is `/gist`. The factory's token cannot edit a Gist, so the owner's Mac does it with the same launchd agent as "Open on Mac": the report job (merge or Docs) or the bot puts the label `gist-sync` on the issue "Factory state"; the agent compares `PRIVACY.md` and `TERMS.md` from `master` with the Gist, updates what differs and answers with the label `gist-done` or `gist-failed`, and the bot reports the outcome (`factory-gist.mjs`). If the Mac is silent for 10 minutes, the bot says so once; the request is carried out when the Mac is on again.

### "Open on Mac"

It is under a QA result, under the messages about a resolved conflict and about a merge that GitHub refused, and in `/list`.

- The bot puts the label `preview` on the PR. On the owner's Mac a launchd agent (`app/mac/factory-preview.mjs`, every 30 seconds) finds such a factory PR, makes a shallow copy of the branch in `~/Library/Caches/MailRadarPreview/pr-N`, and starts its server on port 8766 and a Chromium window with made-up letters (the branch's `tools/demo-mail.mjs`).
- Everything runs in the macOS sandbox (`mac/factory-preview.sb`): it cannot read `~/Documents` with the real copy and tokens, or keys and app data; it can write only to the preview folder and temporary ones; its network is localhost only.
- A macOS notification and a PR comment come when the window is open. If new commits appear in the PR branch (for example, after a rework), the open window is replaced by the new version by itself. When the window is closed, the PR is closed or merged, or 2 hours have passed, the preview stops, the copy is deleted and the label is removed. One preview at a time, and only while the Mac is on.
- Install once (and again after changes to the preview files): `app/mac/install-factory-preview.sh`; remove with `--remove`; the log is `~/Library/Caches/MailRadarPreview/agent.log`.

### Button names

| In this document | In the bot |
|---|---|
| Do · Later · Reject · Bring back | Сделать · Отложить · Отклонить · Вернуть |
| Approve plan · Plan again | Одобрить план · Сделать план заново |
| Do next · Start now · Remove from the queue | Сделать следующей · Начать сейчас · Убрать из очереди |
| Merge into master · Rework · Resolve · Retry · Check again | Влить в master · Доработать · Разрешить · Повторить · Проверить снова |
| What is wrong · Open on Mac · Stop | Что не так · Открыть на Mac · Остановить |
| Review · Skip · Take into the factory · Add changes | Проверить · Пропустить · Взять в фабрику · Добавить доработки |
| Up to the PM · In the interface · From the code | На усмотрение PM · В интерфейсе · По коду |
| Queue · Deferred · Undo changes · Update Gist | Очередь · Отложенное · Откатить изменения · Обновить Gist |

## Running things by hand

- **Documents** outside the schedule: `/docs` to the bot.
- **PM** outside the schedule: `/ideas` and one of two buttons, "From the code" (3–5 minutes) or "In the interface" (a walk through the interface first, 30–60 minutes; or `gh workflow run pm-daily.yml -f ux=true`). `/pm` and `/pmux` do the same without asking. It works for the owner only.
- **Rework a factory PR** (the same round as by the button): `gh workflow run factory-rework.yml -R alek-sun/mail-radar -f pr=<N>`.
- **Check an open factory PR in a browser again** (QA sends the result and buttons anew; if there have been no rework rounds yet, or fewer than five on a task of the auto mode, and the verdict is `issues` or the checks failed, a rework starts too): `gh workflow run factory-qa.yml -R alek-sun/mail-radar -f pr=<N>`.
- **Review another person's PR**: `gh workflow run factory-external.yml -R alek-sun/mail-radar -f action=review -f pr=<N>`; take it: the same with `-f action=take -f run=<id of the review run>`.
- **Plan for an accepted proposal**: `gh workflow run factory-plan.yml -R alek-sun/mail-radar -f issue=<N>`; to approve without Telegram, set the label `plan-approved` and run `gh workflow run factory-implement.yml -R alek-sun/mail-radar -f issue=<N>`.
- **Cleanup** outside the schedule: `gh workflow run factory-cleanup.yml -R alek-sun/mail-radar`.
- **Summary for another period**, locally: `GITHUB_REPOSITORY=alek-sun/mail-radar DRY_RUN=1 node .github/scripts/factory-summary.mjs 30`.
- **Send the buttons for existing proposals again**: `gh workflow run telegram-poll.yml -R alek-sun/mail-radar -f resend="2 3"`.
- **The list of allowed hosts** is collected like this: `egress-policy: audit`, a run, and the addresses are behind the link "View security insights" in the log of the harden-runner step (app.stepsecurity.io); then `block` again. Blocked ones are marked "Blocked" there (now this is only Claude Code telemetry to `datadoghq.com`).

## Pictures

| Files | Made by | Shown in |
|---|---|---|
| `factory-map-*`, `factory-telegram-*`, `factory-auto-*`, `factory-safety-*` (`light` and `dark`) | `factory-art.mjs`, how to run it is in its first lines | this file, the overview; the map also in the root `README.md` |
| `factory-diagram.png` (16:9), `factory-diagram-4x5.png` (LinkedIn) | `python3 factory-diagram.py factory-diagram.html factory-diagram-4x5.html`, then a picture of each page at 1920×1080 and 1080×1350, scale 2 | outside GitHub |
| `owls/*.png` | the owl species of the app, one per agent | the table above, `factory-art.mjs` |

- **Rule: after every change to the factory or the bot** (a step, role, model, button, command, or a measure for safety, resilience or saving) **update the pictures that show it, `OVERVIEW.en.md` and this file in the same set of commits.** If the change is not visible in a picture, leave the picture alone. The Docs agent does not edit `docs/factory/`: its changes there are thrown away.
- **Change the map only with the owner's consent.** Its numbers are a snapshot of GitHub data for 24–29 December 2026, typed into `factory-art.mjs` by hand (what each one means is in a comment there). Change the dates together with them.
