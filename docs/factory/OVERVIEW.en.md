<h1 align="center">Agent factory</h1>

<p align="center"><b>Mail Radar is developed by a small team of Claude Code agents on GitHub Actions.<br>The owner makes the decisions, with buttons in a Telegram bot.</b></p>

<p align="center">
  <a href="#lifecycle">Lifecycle</a> ·
  <a href="#auto-mode">Auto mode</a> ·
  <a href="#agents">Agents</a> ·
  <a href="#how-a-job-with-a-model-is-isolated">Isolation</a> ·
  <a href="#owners-controls-telegram">Telegram</a> ·
  <a href="#feedback-loops">Feedback loops</a> ·
  <a href="README.md">Full guide</a>
</p>

## Lifecycle

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-map-dark.png">
  <img src="factory-map-light.png" alt="The path of a change: the PM agent brings an idea, the owner presses Do, the Developer agent builds it, a script opens the pull request, the QA agent checks it in a browser while the Reviewer agent reads the code, the owner presses Merge and the Writer agent updates the docs. 33 improvements shipped on 24–29 December 2026, usually 1 h 13 min from Do to merged, 19 without rework, about $4 each" width="100%">
</picture>

<details>
<summary>The same path with every branch and workflow file</summary>

```mermaid
flowchart TD
    PM["PM: keeps 3 proposals waiting<br/>pm-daily.yml"] --> P
    Brief["/task from the owner<br/>factory-brief.yml"] -->|questions answered by reply| Brief
    Brief --> P
    Cleanup["Monthly cleanup<br/>factory-cleanup.yml"] --> P
    Out["Pull request from another person"] --> D4{"Owner: Review / Skip / Reject"}
    D4 -->|Review| Rev["Read as text by an agent,<br/>tests in a job without secrets<br/>factory-external.yml"]
    Rev --> D5{"Owner: Take / Skip / Reject"}
    D5 -->|Take| Copy["Copied on top of master,<br/>its author stays the author"]
    Copy --> Finish["Developer finishes it: tests,<br/>translations, docs, conflicts<br/>factory-rework.yml"]
    Finish --> QA
    P["feature-proposal issue<br/>+ QA feasibility review"] --> D1{"Owner: Do / Later / Reject"}
    D1 -->|Later| Later["stays open, deferred"]
    Later -->|Do or Reject from /list| D1
    D1 -->|Reject + reason| X1["closed, rejected:reason"]
    Queue -->|effort L, no plan yet| Plan["Developer writes a plan<br/>factory-plan.yml"]
    Plan --> D2{"Owner: Approve plan"}
    D2 --> Queue
    D1 -->|Do| Queue["Task queue, one at a time<br/>factory-queue.mjs"]
    Queue -->|previous PR merged or closed| Impl["Developer implements<br/>factory-implement.yml"]
    Impl --> QA["Checks + browser QA + code review<br/>factory-qa.yml"]
    QA -->|problems, code errors or failed checks: round 1, in auto mode up to 5| Rework["Developer reworks<br/>factory-rework.yml"]
    Rework --> QA
    QA --> D3{"Owner: Merge / Rework / Reject"}
    D3 -->|Rework, any further round| Rework
    D3 -->|says what is wrong| Rework
    D1 -.->|auto mode: one a day| Queue
    D3 -.->|auto mode: clean checks| Merge
    D3 -->|Merge| Merge["Update with master, fix conflicts,<br/>check, merge as one commit<br/>factory-merge.yml"]
    Merge --> Docs["Tech Writer updates docs<br/>and the knowledge base<br/>factory-docs.yml"]
    Docs -.->|every agent reads it| Know["Knowledge base<br/>docs/knowledge/"]
```

</details>


## Auto mode

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-auto-dark.png">
  <img src="factory-auto-light.png" alt="Auto mode: pick a small task after 10:00, build, check with up to five reworks, then merge if everything is clean or leave it to the owner if it is doubtful" width="100%">
</picture>

Off by default; `/auto` in Telegram switches it (`factory-auto.mjs`, run by every Telegram poll).

- **One improvement a day**: after 10:00 Amsterdam, with an empty queue and no task in progress, it takes one undecided proposal that QA rated feasible with effort S or M (the owner's own tasks first). If none fits, it asks the PM again, up to five times a day; after two requests a partly feasible one will do.
- **Merges by itself** only when QA passed the exact last version of the branch, the tests passed and no existing test was changed. The change lands as a few commits: code, tests, translations, docs.
- **Reworks and repeats by itself**: QA problems and failed checks start up to five rework rounds. Apart from them, a task gets up to five repeats: a failed implementation, rework or merge, a stuck browser check, a version QA has not seen. A run the owner stopped is not repeated until the branch changes.
- **A waiting PR does not hold the next task**: once a PR is left to the owner, the queue goes on. Several PRs may then be open, and the Developer resolves their conflicts at the merge.
- **Leaves to the owner**: L and deferred proposals, problems that five reworks or repeats did not fix, and changes to the mail clients, sending, deleting, sign-in, tokens, network addresses, the privacy documents or anything outside the app and its docs.
- **Rollback** (`factory-rollback.yml`, no model): switching back to manual offers to undo the last one to five automatic changes. The tests run on the result in a job without write access, then a second job repeats the reverts and pushes them only if the files are the same. A PR whose code was changed again later is skipped and reported.

## Agents

| Agent | Model | What it does | Starts |
|:-:|---|---|---|
| <img src="owls/eagle.png" width="48" alt=""><br>**PM** | Sonnet | brings small ideas, turns the owner's words into a task | daily, `/ideas`, `/task` |
| <img src="owls/grey.png" width="48" alt=""><br>**Developer** | Opus | code, tests, translations, rework, conflicts | "Do" or auto mode |
| <img src="owls/spectacled.png" width="48" alt=""><br>**QA** | Haiku, Sonnet, Opus | rates ideas, clicks through the change on demo mail, reads outside pull requests | after new ideas and after every change |
| <img src="owls/tawny.png" width="48" alt=""><br>**Reviewer** | Opus | reads the diff with fresh eyes, blocks only errors it can show | at the same time as QA |
| <img src="owls/barn.png" width="48" alt=""><br>**Writer** | Sonnet | docs, screenshots and the knowledge base | after a merge, twice a day |
| <img src="owls/snowy.png" width="48" alt=""><br>**Bot** | no model | brings every decision to Telegram, starts what comes next | every minute |

<details>
<summary>Every role with its workflow, trigger and rights</summary>

| Role | Workflow | Trigger | Model | Can do |
|---|---|---|---|---|
| PM (UX review) | `pm-daily.yml` | only on request (`/ideas` → in the interface, or `/pmux`), before the PM | Sonnet | open every tab, menu and dialog and walk the main flows in a browser on demo mail (1440/390 px, dark, Classic, German), judge them by Nielsen's heuristics, consistency, hierarchy and WCAG 2.2 AA; return up to 12 findings with screenshots and what it could not open; all findings are kept in a `ux-review` issue |
| PM | `pm-daily.yml` | daily, 10:00 Amsterdam: tops undecided proposals up to 3 (skipped at 3); `/ideas` (`/pm`, `/pmux`) always brings 3 | Sonnet | read code (and the UX findings), return the missing proposals as JSON, small ones only: L and not feasible are dropped after the QA review (after a UX review all from its findings, with screenshots; otherwise at least one from the open review's unticked findings) |
| PM (brief) | `factory-brief.yml` | `/task` in Telegram | Sonnet | read code, ask up to 5 questions with lettered options or write requirements and a proposal (up to 3 for independent parts) |
| QA (review) | `pm-daily.yml`, `factory-brief.yml` | after the PM | Haiku | rate feasibility, effort S/M/L, risks, how to test |
| Developer (plan) | `factory-plan.yml` | the queue, for an L proposal | Opus | read code, return a plan |
| Developer | `factory-implement.yml`, `factory-rework.yml`, `factory-merge.yml` | «Do», «Approve plan», QA findings, the owner's request, an outside PR taken in, merge conflicts | Opus | edit files in the runner; no git push, no `gh`, no web |
| QA (browser) | `factory-qa.yml` | implementation and rework rounds that change the UI | Sonnet | run the branch on made-up mail in Playwright, return a verdict and up to 6 screenshots |
| Reviewer | `factory-qa.yml` | together with QA (browser), when more than documents changed | Opus | read the diff and the code, return errors that block and advice that does not; 12 minutes, a failed review holds nothing |
| QA (audit) | `qa-weekly.yml` | Sundays, if the app changed | Sonnet | review the week's diff; problems become one `qa-report` issue |
| QA (outside PR) | `factory-external.yml` | «Review» on another person's PR | Opus | read the PR as text files; no shell, no edits, no web; return a verdict (`ok`, `concerns`, `unsafe`), findings and what is left to finish |
| Cleanup | `factory-cleanup.yml` | 1st of the month | Sonnet | propose one removal of duplicated or stale code |
| Tech Writer | `factory-docs.yml` | after the last merge of a series, twice a day if code changed, `/docs` | Sonnet | edit Markdown docs, the knowledge base, README screenshots and agent guides only |
| Tests | `qa-push.yml` | every push to `master` | — | `node --test`, translation check, style-rule check |
| Telegram buttons | `telegram-poll.yml` | every minute via `workflow_dispatch` from cron-job.org; each run then listens to Telegram until the next one | — | read the owner's presses, commands and replies, start and cancel runs, start the next queued task, refresh the progress and status messages, report failed runs |

</details>

Agent instructions live in `.claude/agents/*.md`; shared rules in `docs/factory/RULES.md`.

## How a job with a model is isolated

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-safety-dark.png">
  <img src="factory-safety-light.png" alt="Two separate jobs: the agent job has a model, a read-only token and a limited network; only files go to the publish job, which has no model, looks for secrets and opens the pull request" width="100%">
</picture>

- **Network**: `step-security/harden-runner` with `egress-policy: block`; each workflow lists the hosts it needs (Anthropic, GitHub, npm, artifact storage; Playwright and apt only where a browser is installed). Telegram is never reachable from an agent job.
- **Tokens**: agent jobs get a read-only `GITHUB_TOKEN` and no Telegram token. Push, PRs, comments, merges and messages happen in separate jobs without a model.
- **Handover**: the change travels as a git bundle; the publish job takes only the file tree and makes its own commit, so the agent's commits, authors and history are not trusted.
- **Guards before publishing**: no Claude token in the diff or screenshots; no changes to `.github/`; Docs may change documents only; a merge may keep `.github/` only as in `master` or in the branch.
- **Outside pull requests**: nobody's code runs next to a secret before the owner has read a review of that exact commit. The reviewing agent works on `master` and gets the PR as plain text, with reading of the working copy as its only tool. The tests run in another job that has no secret at all. A PR that changes the factory, the agents' instructions, git attributes or submodules, or adds a symlink, is refused; so is one with the verdict `unsafe`. New commits need a new review. After «Take» the code is treated like the factory's own, so the review and the owner's look at the diff are the real gate: a review by a model can miss something.
- **Supply chain**: every action is pinned to a commit SHA.
- **Input**: agents read only issues and comments written by the factory's own bot; buttons and commands work only for the owner's chat id. Agents never react to `@claude` or to other people's issues in the public repository; another person's PR is read only when the owner presses «Review».
- **Data**: CI has no mail, Gmail tokens or `.env`. Browser QA runs on made-up letters (`tools/demo-mail.mjs`), and real data cannot reach screenshots.
- **Authorship**: factory commits and PRs carry `Generated-by: factory <role> (<model>)`. In `master` the owner is the author of these commits (for a PR taken from another person, that person: `factory-squash.sh` reads the `Factory-outside-pr` trailer) and `github-actions[bot]` is the co-author (`factory-squash.sh`, `factory-docs.yml`); PRs are opened by the bot.

## Owner's controls (Telegram)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="factory-telegram-dark.png">
  <img src="factory-telegram-light.png" alt="The Telegram bot: an idea arrives with Do, Later and Reject; a live message shows the stages with Stop; the result comes with Merge, Reject, What's wrong and Open on Mac; below are the commands" width="100%">
</picture>

| Where | Buttons and commands |
|---|---|
| Proposal | Do · Later · Reject → reason: not needed / exists / too big / other · Bring back |
| Queued task | Do next · Start now (without waiting for the previous PR; not for a task that still needs a plan) · Remove from the queue |
| Plan (effort L) | Approve plan · Reject · Plan again |
| PR after QA | Merge · Rework (as many rounds as the owner wants) · Reject · Open on Mac (a launchd agent on the owner's Mac runs the branch in a macOS sandbox on demo mail) · What is wrong (or a text reply) = rework by the owner's words · Check again (tests passed but the browser check did not run or got stuck) |
| Another person's PR | Review · Take into the factory (after a review) · Add changes (or a text reply): the owner's own wishes, handed over with the PR · Skip (stays open, `/pr N` brings it back) · Reject (closes it with a short comment, asks for a second press) |
| Running task | Stop |
| Failed run | Retry (re-runs the failed jobs; for Docs starts a new run on the current `master`; after a conflict with `master` Docs first does this once by itself) · a failed or empty implementation: Retry (a new implementation) / Later / Reject · a failed plan: Plan again / Reject |
| Merge failed | Resolve (Developer tries again) · Reject |
| Brief | reply to the PM's questions · Up to the PM · Cancel brief |
| Commands | `/status` what to decide and what runs · `/list` the decisions one by one, with the queue and the deferred proposals behind their own buttons · `/task` give the PM a task · `/ideas` three more proposals, from the code or after a UI walk-through (`/pm` and `/pmux` do it without asking) · `/auto` switch the auto mode, undo its changes · `/pr` or `/pr N` other people's PRs · typed only: `/docs`, `/gist`, `/usage` |

Messages are Telegram HTML cards (`card()` in `.github/scripts/telegram.mjs`): a bold title, a subtitle, sections and a link; all text is escaped. They are short, with details left to GitHub. Messages about a task use its Russian title, kept in a hidden `factory-ru` block of the proposal issue; proposal cards show `#N · effort`, work reports label the numbers as proposal and PR.

- **One thread per task**: messages about a task reply to its proposal. While an implementation, plan, rework, merge or QA run goes, one message in the thread shows its stages and minutes and is refreshed by every poll; it is deleted when the run ends, because the result comes as its own message. Message ids are kept in a hidden `factory-tg` block of the issue.
- **Pinned status**: one short pinned message shows what to decide, what runs now and what is left of the Claude subscription's 5-hour and weekly limits as of the last agent run. `/status` moves it to the end of the chat instead of sending a copy.
- **Receipts and sound**: a pressed message gets the time, the outcome and a link to the started run. Messages with buttons, failure reports included, make a sound; the rest arrive silently, and so does a QA report that already started a rework. Several proposals at once make one sound. A routine Docs success and an empty morning note are not sent; a Docs run that had to skip the screenshots (the browser could not be set up) updates the texts and says so.

## Feedback loops

- **Plain words**: a text or a photo caption without a command is offered as a task for the PM. A reply to a proposal is saved in the issue under "Owner's notes", which every agent reads; a reply to a message about a PR starts a rework.
- **One message for `/list`**: only what waits for a decision, one item per page with its buttons; the pages stay after a decision. Rejecting a PR asks for a second press, because the branch is deleted.
- **Gist copies**: when a merged factory PR or Docs changes PRIVACY.md or TERMS.md, the owner's Mac copies them to a gist by itself (`/gist` for direct edits in master); the factory's token cannot edit gists.
- **Buttons in the pinned status**: merge a PR that passed QA, open the card of one that did not, approve a plan, get the undecided proposals.
- **Task queue**: «Do» can be pressed on several proposals; they are implemented one at a time (WIP limit of one). The next starts from a fresh `master` within a minute after the previous PR is merged or closed, so PRs rarely conflict (in the auto mode a PR that waits for the owner does not hold it). A failed or empty run does not hold the queue. Plans for L tasks wait for their turn too and hold the queue while they are written, but not while they wait for approval; a task that builds on another waits for its merge. Messages about queued tasks show their place and are updated whenever the order changes. The order lives in the "Factory state" issue.
- **Other people's PRs**: each poll looks for open PRs to `master` by people (not bots) and tells the owner once. «Take» copies the reviewed commit into `factory/issue-N` as one commit on top of `master` and opens the factory's own PR; the Developer finishes it first, then the usual QA, rework and merge follow. The owner's replies to messages about the PR are kept in the "Factory state" issue until then and become `## Owner's request` comments on the new PR; after that a reply starts a rework at once. A conflict arrives as markers that the Developer resolves. After the merge the original PR is closed with a thank-you; if the factory's copy is rejected, the original stays open for a separate decision.
- **Knowledge base** (`docs/knowledge/`): what reviews, QA, the owner's requests and rejected proposals taught, one line per rule with its source. The Tech Writer adds to it after a merge, every agent reads the index and the topics of its task, a script keeps it short and in form.
- **Code review**: the Reviewer reads the diff while QA is in the browser. Errors it can show go into the same rework round, advice does not start one. In the auto mode the review alone starts no rework after the second round; then the owner decides.
- **Rework**: a QA verdict `issues`, errors found by the review or failed checks starts one rework round automatically (up to five in the auto mode); every further round needs the button, with no limit. Rounds are counted by `Factory-rework: N` trailers in the branch.
- **Owner's request**: the «What is wrong» button opens the reply field; its answer, or a text reply to any message about a PR, becomes an `## Owner's request` comment of the bot. The Developer (in every rework round) and QA get all requests of the PR (`factory-requests.mjs`): they win over the task and the QA report, and QA says for each one whether it is done. An open Mac preview is replaced with the new version by itself. These rounds are counted apart and carry a `Factory-owner-request: 1` trailer.
- **One-press merge**: «Merge» updates the branch with `master`; on a conflict or failed checks the Developer fixes them in the same run, and the PR is merged only when `node --test` and the translation check pass.
- **Failures**: a note names the failed step and the reason. When Claude itself refused (usage limit, credits, token, overload), `claude-error.mjs` says which, with the reset time of a limit if Claude gave it.
- **Test tampering**: a PR that deletes existing `*.test.js` files or removes lines from them is flagged in the PR, the QA comment and Telegram.
- **Decision log**: issue labels (`accepted`, `rejected:<reason>`, `deferred`, `plan-approved`, `from-owner`, `cleanup`) are read by the PM, so nothing rejected is proposed again.
- **Weekly summary** (Sundays, no model, `factory-summary.mjs`): merged, proposed, accepted, rejected, median time from «Do» to merge, how many needed no rework, cost per agent, and one line with a link to the QA audits that are still open.

## Schedules

GitHub runs scheduled workflows on a best-effort basis: runs may start hours late or be dropped. The PM, the audit and the cleanup therefore have spare schedules, and a first step without a model skips the extra runs (one batch a day, one audit a Sunday, one cleanup a month). Button presses are read by `telegram-poll.yml`, which an external scheduler (cron-job.org) starts every minute through the `workflow_dispatch` API with a fine-grained token limited to Actions on this repository; the workflow's own GitHub schedule is only a fallback. Each run first handles what came in between, reports failures and starts the next task, then listens with Telegram long polling for the rest of its 48 seconds, so a press is usually answered in seconds.

## Files

| Path | What |
|---|---|
| `.github/workflows/factory-*.yml`, `pm-daily.yml`, `qa-weekly.yml`, `qa-push.yml`, `telegram-poll.yml` | the workflows |
| `.github/scripts/factory-publish.mjs` | issues, PR comments and Telegram reports from agent JSON |
| `.github/scripts/factory-outside.mjs` | other people's PRs: the note, the facts from git, the report, the copy into the factory |
| `.github/scripts/factory-telegram.mjs` | owner's buttons and commands |
| `.github/scripts/test/`, `bot-tests.yml` | the bot's tests against a fake GitHub and a fake Telegram, on every push that changes it |
| `.github/scripts/factory-alerts.mjs` | reports failed Actions runs from each Telegram poll; a failed poll only after three in a row |
| `.github/scripts/factory-progress.mjs` | the live stage message of each running task |
| `.github/scripts/factory-status.mjs`, `factory-pin.mjs` | what runs and what waits: the pinned message, `/status`, `/list` |
| `.github/scripts/telegram.mjs` | message cards, buttons, hidden blocks of the issues |
| `.github/scripts/claude-error.mjs` | records an agent's usage and the subscription limits it saw; turns a refusal by Claude into a readable reason of a failed run |
| `.github/scripts/factory-limits.mjs` | takes the newest recorded limits into the factory state for the pinned message |
| `.github/scripts/factory-take.sh` | rebuilds the agent's change as a trusted commit |
| `.github/scripts/factory-summary.mjs` | weekly numbers |
| `.claude/agents/*.md` | instructions for PM, QA, Developer, Reviewer, Tech Writer |
| `docs/knowledge/` | the knowledge base |
| `.github/scripts/factory-lessons.mjs`, `knowledge-check.mjs` | collect the material for the knowledge base; check its form |
| `app/tools/rules-check.mjs` | colour tokens and «Mono» style rules as a test |
