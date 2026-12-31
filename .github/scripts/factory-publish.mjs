// Publishes factory results: `proposals` creates feature-proposal issues and Telegram notes with buttons,
// `resend <issue>…` repeats the notes for existing proposals, `audit` creates one qa-report issue when the weekly
// audit found problems, `implemented` reports a finished implementation or QA run (and starts the first rework round),
// `rework-result` reports a rework run that produced nothing to check, `plan` posts the Developer's plan for an L proposal,
// `rollback` reports what was undone (factory-rollback.yml), `brief` posts the PM's questions or requirements for a task from the owner.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { repo, send, sendPhotos, gh, ghJson, proposalButtons, BRIEF_MARK, card, ruBlock, parseRu, taskOf, taskNumbers, saveTg, shorten, failureOf, failureNote, rerunButton, quietFailure, rejectReasons, askButton, lookButtons, optionLetter, readState } from './telegram.mjs';
import { nextTask } from './factory-queue.mjs';
import { askGist } from './factory-gist.mjs';
import { LIMIT, autoOn, isAuto, qaMark, nextStep, repeatNote } from './factory-auto.mjs';

// PRIVACY.md or TERMS.md changed in master: asks the Mac to update the gist, and gives the note and, if it could not ask,
// the button for the message.
function gistUpdate(changed) {
  if (!changed) return {};
  try { if (askGist()) return { note: '🔄 Копии в Gist обновятся сами.' }; } catch (error) { console.log(`::warning::Gist: ${String(error.message).split('\n')[0]}`); }
  return { note: '⚠️ Копии в Gist устарели, а попросить Mac не получилось.', buttons: [['🔄 Обновить Gist', 'gist:0']] };
}

// Sends a proposal with its buttons and remembers the message as the start of the task's thread.
async function sendProposal(issue, message, options) {
  const sent = await send(message, proposalButtons(issue), options);
  if (sent?.message_id) try { saveTg(issue, { root: sent.message_id }); } catch (error) { console.log(`::warning::Thread of #${issue}: ${error.message}`); }
}
// Several proposals at once make one sound.
async function sendProposals(notes) {
  for (const [i, note] of notes.entries()) await sendProposal(note.issue, note.text, { silent: i > 0 });
}

const mode = process.argv[2];
const parse = (name) => JSON.parse(process.env[name] || '{}');

function createIssue(title, body, labels) {
  return execFileSync('gh', ['issue', 'create', '--repo', repo, '--title', title, ...[labels].flat().flatMap((l) => ['--label', l]), '--body-file', '-'],
    { input: body, encoding: 'utf8' }).trim();
}

const effortRu = { S: 'до дня', M: '2–3 дня', L: 'больше 3 дней' };
const list = (items) => (items || []).map((item) => `- ${item}`).join('\n') || '—';
const issueNumber = (url) => Number(url.split('/').pop());
const PLAN_HEADING = '## Implementation plan';

// A screenshot from today's UX review, if the PM cited one and it was published.
function shotUrl(name) {
  const { SHOTS_DIR: dir, SHOTS_URL: url } = process.env;
  const file = String(name || '').split('/').pop();
  return url && dir && /^[\w.-]+\.png$/.test(file) && fs.existsSync(`${dir}/${file}`) ? `${url}/${file}` : '';
}

// All findings of a UX review go into one issue (label ux-review): a backlog the PM proposes from on the next days.
// Findings are F1, F2… in order; a finding taken into a proposal is ticked and linked to it.
const UX_LABEL = 'ux-review';
function uxBody(ux, taken = {}) {
  const findings = (ux.findings || []).map((f, i) => {
    const id = `F${i + 1}`;
    const shot = shotUrl(f.shot);
    return [
      `- [${taken[id] ? 'x' : ' '}] **${id} · ${f.severity}** — ${f.problem}${taken[id] ? ` → #${taken[id]}` : ''}`,
      `  - Where: ${f.where}`, `  - Principle: ${f.principle}`, `  - Suggestion: ${f.suggestion}`,
      ...(shot ? [`  - Screenshot: ![${f.shot}](${shot})`] : []),
    ].join('\n');
  });
  return [
    `## Summary\n${ux.summary_en || '—'}`,
    `## Findings\nA ticked finding is already taken into a proposal; the PM takes the unticked ones first.\n\n${findings.join('\n') || '—'}`,
    `## Not covered\n${ux.not_covered_en || '—'}`,
    `---\nWritten by the PM after a walk through the app on demo mail. A newer UX review replaces this one.`,
  ].join('\n\n');
}
function createUxReview(ux) {
  if (!ux.findings?.length) return null;
  execFileSync('gh', ['label', 'create', UX_LABEL, '--repo', repo, '--force', '--color', '8ecbff', '--description', 'Findings of the PM\'s UX review']);
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
  const number = issueNumber(createIssue(`UX review — ${day}`, uxBody(ux), UX_LABEL));
  // Only the latest review is the backlog: older ones are closed.
  const older = ghJson('issue', 'list', '--repo', repo, '--label', UX_LABEL, '--state', 'open', '--json', 'number')
    .map((i) => i.number).filter((n) => n !== number);
  for (const n of older) gh('issue', 'close', n, '--repo', repo, '--comment', `Replaced by the newer UX review #${number}.`);
  return number;
}
// Ticks the findings the new proposals took, in the review they came from (today's or the backlog).
function tickFindings(review, ux, created) {
  const taken = {};
  for (const { issue, findings } of created) for (const id of findings || []) taken[id] = issue;
  if (!review || !Object.keys(taken).length) return;
  if (ux.findings) return gh('issue', 'edit', review, '--repo', repo, '--body', uxBody(ux, taken));
  // A backlog review: tick its lines in place.
  let body = ghJson('issue', 'view', review, '--repo', repo, '--json', 'body').body;
  for (const [id, issue] of Object.entries(taken)) {
    body = body.replace(new RegExp(`^- \\[ \\] \\*\\*${id} · ([a-z]+)\\*\\* — (.*)$`, 'm'), `- [x] **${id} · $1** — $2 → #${issue}`);
  }
  gh('issue', 'edit', review, '--repo', repo, '--body', body);
}

// Creates feature-proposal issues; `kind` is '' for the daily PM, 'cleanup' or 'brief' (with the brief's issue number).
function createProposals(proposals, reviews, { kind = '', brief, review, found = 0 } = {}) {
  const author = { cleanup: 'monthly cleanup', brief: `PM agent from the owner's brief #${brief}` }[kind] || 'PM';
  const labels = { cleanup: ['feature-proposal', 'cleanup'], brief: ['feature-proposal', 'from-owner'] }[kind] || 'feature-proposal';
  let previous;
  return proposals.map((p, i) => {
    const qa = reviews.find((r) => r.index === i + 1);
    const after = p.after_previous && previous ? previous : undefined;
    const body = [
      ...(brief ? [`Part of the owner's brief #${brief}.${after ? ` Builds on #${after}: start it after #${after} is merged.` : ''}`] : []),
      ...(review && p.findings?.length ? [`From the UX review #${review} (${p.findings.join(', ')}).`] : []),
      `## Problem\n${p.problem}`,
      `## Proposal\n${p.proposal}`,
      `## Value\n${p.value}`,
      `## Scope and files\n${p.scope}\n\n${list(p.files.map((f) => `\`${f}\``))}`,
      `## Privacy\n${p.privacy}`,
      ...(shotUrl(p.shot) ? [`## Seen in the UX review\n![${p.shot}](${shotUrl(p.shot)})`] : []),
      qa ? `## QA review\nFeasible: **${qa.feasible}** · effort: **${qa.effort}** (S — up to a day, M — 2–3 days, L — more)\n\nRisks: ${qa.risks}\n\nHow to verify: ${qa.tests}`
        : '## QA review\nNo review.',
      `---\nDecision: label \`accepted\` to take it into work; close with \`rejected\` so it is never proposed again. Written by the ${author}.`,
      ruBlock(p.title_ru || p.title, p.summary_ru || '', after),
    ].join('\n\n');
    const url = createIssue(p.title, body, labels);
    previous = issueNumber(url);
    return { issue: issueNumber(url), findings: p.findings, text: card({
      title: p.title_ru || p.title,
      subtitle: [`#${issueNumber(url)}`, qa && effortRu[qa.effort], after && `после #${after}`, kind === 'cleanup' && 'уборка кода'].filter(Boolean).join(' · '),
      text: shorten(p.summary_ru, 140),
      // The first proposal after a UX review also leads to everything the review found.
      link: [['GitHub', url], ...(found && i === 0 ? [[`Все замечания обхода: ${found}`, `https://github.com/${repo}/issues/${review}`]] : [])],
    }) };
  });
}

if (mode === 'proposals') {
  // The monthly cleanup reuses this mode: KIND=cleanup adds its label and may return nothing.
  const cleanup = process.env.KIND === 'cleanup';
  const proposals = parse('PM_JSON').proposals || [];
  const reviews = parse('QA_JSON').reviews || [];
  if (!proposals.length && cleanup) {
    await send(card({ title: '🧹 Уборка кода за месяц', text: 'Ничего стоящего не нашлось.' }));
    process.exit(0);
  }
  if (!proposals.length) throw new Error('PM returned no proposals');
  const ux = cleanup ? {} : parse('UX_JSON');
  // Today's review, or else the open backlog review the PM may have proposed from.
  const review = cleanup ? null : (createUxReview(ux) || Number(process.env.UX_BACKLOG) || null);
  // Only small improvements are proposed: what QA rated L or not feasible is dropped. The owner's own tasks (/task) are not cut.
  const kept = proposals.map((p, i) => ({ p, qa: reviews.find((r) => r.index === i + 1) })).filter(({ qa }) => cleanup || (qa?.effort !== 'L' && qa?.feasible !== 'no'));
  if (kept.length < proposals.length) console.log(`Dropped as too big or not feasible: ${proposals.filter((p) => !kept.some((k) => k.p === p)).map((p) => p.title).join('; ')}`);
  // In the auto mode the poll asks the PM again by itself.
  if (proposals.length && !kept.length && !autoOn()) await send(card({ title: '💡 Небольших улучшений в этот раз нет', text: 'PM предложил только большие или невыполнимые, я их не показываю.', note: 'Попросить ещё — /ideas.' }));
  const notes = createProposals(kept.map((k) => k.p), kept.flatMap(({ qa }, i) => (qa ? [{ ...qa, index: i + 1 }] : [])), { kind: cleanup ? 'cleanup' : '', review, found: ux.findings?.length });
  try { tickFindings(review, ux, notes); } catch (error) { console.log(`::warning::Could not tick the UX findings: ${error.message}`); }
  await sendProposals(notes);
} else if (mode === 'brief') {
  // A task from the owner: the PM either asks questions (the owner answers by replying to the message) or writes
  // the requirements and splits them into proposals; the brief issue keeps the whole conversation.
  const { BRIEF: brief, STATUS: status, ROUND: round, RUN_URL: runUrl } = process.env;
  const pm = parse('PM_JSON');
  const issueUrl = `https://github.com/${repo}/issues/${brief}`;
  const closeButton = ['Отменить бриф', `briefclose:${brief}`];
  if (status !== 'success' || !pm.requirements_en) {
    await send(card({ title: `🧭 ${BRIEF_MARK}${brief}: PM не справился`, link: ['Журнал запуска', runUrl] }), [['Повторить', `brief:${brief}`], closeButton]);
    process.exit(0);
  }
  const questions = pm.questions || [];
  // The next round's PM reads this list to understand an answer like «1Б».
  const questionsEn = questions.map((q, i) => [`${i + 1}. ${q.question_en}`,
    ...(q.options || []).map((o, n) => `   - ${optionLetter(n)}: ${o.en}${q.recommended === n + 1 ? ' (suggested)' : ''}`)].join('\n')).join('\n');
  const comment = [
    `## Requirements (round ${round})`, pm.requirements_en,
    ...(questions.length ? ['### Open questions', 'Options are lettered А, Б, В, Г (Cyrillic, in this order), as in Telegram.', questionsEn] : []),
  ].join('\n\n');
  execFileSync('gh', ['issue', 'comment', brief, '--repo', repo, '--body-file', '-'], { input: comment, encoding: 'utf8' });
  if (questions.length && !(pm.proposals || []).length) {
    await send(card({
      title: `🧭 ${BRIEF_MARK}${brief}: нужны уточнения`,
      subtitle: `раунд ${round}`,
      text: shorten(pm.summary_ru, 250),
      questions,
      note: `${questions.some((q) => q.recommended) ? '💡 — совет PM. ' : ''}Ответь на это сообщение сразу на все вопросы: коротко («1Б, 2А») или своими словами. «На усмотрение PM» — PM решит сам и запишет допущения.`,
      link: ['Бриф и черновик требований', issueUrl],
    }), [['На усмотрение PM', `brief:${brief}`], closeButton]);
    process.exit(0);
  }
  const notes = createProposals(pm.proposals || [], parse('QA_JSON').reviews || [], { kind: 'brief', brief });
  execFileSync('gh', ['issue', 'close', brief, '--repo', repo, '--reason', 'completed', '--comment',
    `Requirements are split into ${notes.map((n) => `#${n.issue}`).join(', ') || 'nothing'}.`], { encoding: 'utf8' });
  await send(card({
    title: `🧭 ${BRIEF_MARK}${brief}: требования готовы`,
    subtitle: `${notes.length} ${notes.length === 1 ? 'предложение' : 'предложения'} ниже, по порядку`,
    text: pm.summary_ru,
    sections: [{ title: 'Допущения PM', lines: pm.assumptions_ru || [] }],
    link: ['Требования полностью', issueUrl],
  }));
  await sendProposals(notes);
} else if (mode === 'resend') {
  for (const issue of process.argv.slice(3).map(Number).filter(Boolean)) {
    const { title, url, state, body } = ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'title,url,state,body');
    const ru = parseRu(body);
    if (state === 'OPEN') await sendProposal(issue, card({ title: ru.title || title, subtitle: `#${issue}`, text: shorten(ru.summary, 140), link: ['GitHub', url] }));
  }
} else if (mode === 'audit') {
  const audit = parse('AUDIT_JSON');
  const problems = audit.problems || [];
  if (!problems.length) {
    console.log(`No problems found. ${audit.summary || ''}`);
  } else {
    const body = [
      audit.summary,
      ...problems.map((p, i) => `## ${i + 1}. ${p.title} (${p.severity})\n${p.where}\n\n${p.details}\n\n**Suggested fix:** ${p.suggestion}`),
      '---\nWritten by the QA agent. Close the issue once the problems are fixed or turn out to be false.',
    ].join('\n\n');
    const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
    console.log(createIssue(`QA audit ${date}: ${problems.length} problem(s)`, body, 'qa-report'));
  }
} else if (mode === 'implemented') {
  const { ISSUE: issue, PR_URL: prUrl, CHANGED: changed, CHECKS_OK: checksOk, RUN_URL: runUrl, SHOTS_DIR: shotsDir, SHOTS_URL: shotsUrl } = process.env;
  const dev = parse('DEV_JSON');
  // Existing tests the branch changed or deleted: a sign the code was bent to pass them.
  const testsChanged = String(process.env.TESTS_CHANGED || '').split(/\s+/).filter(Boolean);
  const rounds = Number(process.env.ROUNDS || 0);
  if (changed !== 'true') {
    const task = taskOf({ issue });
    await send(card({
      title: `🤷 Ничего не изменено: ${task.title || `#${issue}`}`,
      subtitle: taskNumbers(issue),
      text: shorten(dev.summary_ru, 260),
      note: 'Что дальше: «Повторить» — ещё раз, когда причина устранена (например, влита нужная задача); «Отложить» — вернуться позже; «Отклонить» — не делать.',
      link: ['Журнал запуска', runUrl],
    }), [['Повторить', `retry:${issue}`], ['Отложить', `later:${issue}`], ['Отклонить', `reject:${issue}`]], { replyTo: task.root });
  } else {
    const pr = issueNumber(prUrl);
    const qa = parse('QA_JSON');
    const shots = (qa.shots || []).filter((s) => shotsDir && fs.existsSync(path.join(shotsDir, path.basename(s.file))))
      .map((s) => ({ ...s, file: path.join(shotsDir, path.basename(s.file)) }));
    // The code review (factory-qa.yml, job `review`): an empty answer means it did not take place.
    const review = parse('REVIEW_JSON');
    const errors = review.blocking || [];
    const reviewState = !review.blocking ? 'none' : review.skipped ? 'skipped' : errors.length ? 'problems' : 'clean';
    if (['problems', 'clean'].includes(reviewState)) {
      const body = [`## Code review: ${reviewState}`, review.summary_en,
        errors.length && `### Errors\n\n${errors.map((e, i) => `${i + 1}. **${e.title_en}** (\`${e.where}\`)\n   - ${e.scenario_en}\n   - Fix: ${e.fix_en}`).join('\n')}`,
        review.advice_en?.length && `### Advice, not required\n\n${review.advice_en.map((a) => `- ${a}`).join('\n')}`,
        'Read by the factory Reviewer agent, which has not seen how the code was written.', `<!-- factory-review ${process.env.HEAD_SHA} -->`].filter(Boolean).join('\n\n');
      try { gh('pr', 'comment', String(pr), '--repo', repo, '--body', body); } catch (error) { console.log(`::warning::PR comment: ${error.message}`); }
    }
    // What the auto mode decides by; it also stays in the PR comment for the poll (factory-auto.mjs).
    const result = { head: process.env.HEAD_SHA, checks: checksOk === 'true', verdict: qa.verdict, testsChanged: testsChanged.length > 0, rounds,
      // problems, clean, skipped (documents only) or none (no review: it failed or ran out of time).
      review: reviewState };
    let commented = false;
    if (qa.verdict) {
      const images = shotsUrl ? shots.map((s) => `![${s.caption_en}](${shotsUrl}/${path.basename(s.file)})\n*${s.caption_en}*`).join('\n\n') : '';
      const warning = testsChanged.length ? `⚠️ **Existing tests changed:** ${testsChanged.map((f) => `\`${f}\``).join(', ')}\n\n` : '';
      const comment = `## Browser QA: ${qa.verdict}${rounds ? ` (after rework round ${rounds})` : ''}\n\n${warning}${qa.findings_en || ''}\n\n${images}\n\nChecked on made-up mail by the factory QA agent.\n\n${qaMark(result)}`;
      try { gh('pr', 'comment', String(pr), '--repo', repo, '--body', comment); commented = true; } catch (error) { console.log(`::warning::PR comment: ${error.message}`); }
    }
    const task = taskOf({ issue });
    await sendPhotos(shots.map((s) => ({ file: s.file, caption: s.caption_ru || s.caption_en })), { replyTo: task.root });
    const checksPassed = checksOk === 'true';
    // The first line answers «did it pass?»; details stay in the PR comment.
    const head = !checksPassed ? '❌ Тесты не прошли'
      : errors.length ? (qa.verdict === 'issues' ? '⚠️ QA и ревьюер нашли проблемы' : '⚠️ Ревьюер нашёл ошибки')
      : qa.verdict === 'pass' ? '✅ Проверки пройдены'
      : qa.verdict === 'skipped' ? '✅ Тесты пройдены'
      : qa.verdict === 'issues' ? '⚠️ QA нашёл проблемы'
      : '⚠️ Тесты прошли, проверка в браузере не запустилась';
    const found = [...(qa.problems_ru || []), ...errors.map((e) => `Код: ${e.title_ru}`)];
    const problems = found.slice(0, 3);
    const more = found.length > 3 ? [`и ещё ${found.length - 3} — в PR`] : [];
    // In the auto mode the poll makes the next step (factory-auto.mjs), the report only tells it; null for the owner's own task.
    let step = null;
    try { if (autoOn() && isAuto(issue)) step = nextStep(pr, commented ? result : null, result.head, readState().state.auto.work?.[issue]); }
    catch (error) { console.log(`::warning::Auto mode: ${String(error.message).split('\n')[0]}`); }
    // Otherwise one automatic rework round, then as many by the button as the owner wants.
    const needsWork = !checksPassed || qa.verdict === 'issues' || errors.length > 0;
    let autoRework = step?.action === 'rework';
    if (!step && needsWork && rounds === 0) {
      try { gh('workflow', 'run', 'factory-rework.yml', '--repo', repo, '-f', `pr=${pr}`); autoRework = true; }
      catch (error) { console.log(`::warning::Rework: ${error.message}`); }
    }
    const message = card({
      title: task.title ? `${head}: ${task.title}` : `${head} · PR #${pr}`,
      subtitle: `${taskNumbers(issue, pr)}${rounds ? ` · после доработки ${rounds}` : ''}`,
      text: shorten(process.env.SUMMARY_RU || dev.summary_ru || process.env.PR_TITLE),
      sections: [
        // Said only when something is wrong: the title already tells that all passed.
        { title: 'Проверки', lines: checksPassed && ['pass', 'skipped'].includes(qa.verdict) && !testsChanged.length && ['clean', 'skipped'].includes(reviewState) ? [] : [
          `Тесты ${checksPassed ? '✅' : '❌'} · браузер ${{ pass: '✅', issues: '⚠️', blocked: '⚠️ не проверен', skipped: '— не нужен, интерфейс не менялся' }[qa.verdict] || '⚠️ не запустился'}${{ clean: ' · ревью ✅', problems: ' · ревью ⚠️', none: ' · без ревью кода' }[reviewState] || ''}`,
          ...(testsChanged.length ? [`⚠️ Изменены существующие тесты: ${testsChanged.join(', ')}`] : []),
        ] },
        { title: 'Проблемы', lines: [...problems.map((p) => shorten(p, 140)), ...more] },
      ],
      note: autoRework ? `🔁 Developer дорабатывает по замечаниям (круг ${rounds + 1}${step ? ` из ${LIMIT}` : ''}), пришлю новый итог.`
        : step?.action === 'merge' ? '🤖 Волью сам в течение пары минут.' : step?.action === 'qa' ? repeatNote(issue, 'Проверю ещё раз сам')
        : step ? `🤖 Сам не вливаю: ${step.wait}. Реши ты, новые улучшения это не держит.` : '',
      link: ['Подробности и скриншоты в PR', prUrl],
    });
    // The browser check did not run or got stuck: run it again instead of asking the owner to check by hand.
    const browserMissed = checksPassed && !['pass', 'issues', 'skipped'].includes(qa.verdict);
    const decisions = [
      ...(browserMissed && !step?.action ? [['🔁 Проверить снова', `qa:${pr}`]] : []),
      ...(checksPassed && !autoRework ? [['Влить в master', `merge:${pr}`]] : []),
      ...(needsWork && !autoRework ? [['Доработать', `rework:${pr}`]] : []),
      ['Отклонить', `close:${pr}`],
    ];
    // A second row: say what is wrong, or look at the PR on the Mac before deciding (mac/factory-preview.mjs).
    const buttons = autoRework ? decisions : [decisions, lookButtons(pr)];
    // While the Developer already reworks it, the owner has nothing to decide: no sound.
    await send(message, buttons, { replyTo: task.root, ...(autoRework || step?.action ? { silent: true } : {}) });
  }
} else if (mode === 'merge-result') {
  const { STATUS: status, PR_URL: prUrl = '', RUN_URL: runUrl } = process.env;
  const pr = issueNumber(prUrl);
  const summary = parse('DEV_JSON').summary_ru;
  const fixButtons = [[['Разрешить', `resolve:${pr}`], ['Отклонить', `close:${pr}`]], [askButton(pr)]];
  const mergeButtons = [[['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]], lookButtons(pr)];
  const notes = {
    merged: ['✔ Влито в master', summary && 'Developer поправил ветку перед слиянием, проверки прошли.'],
    'checks-failed': ['❌ Проверки не прошли', 'После обновления с master тесты или переводы не прошли, Developer не починил. «Разрешить» — ещё попытка.', fixButtons],
    unresolved: ['⚠️ Конфликт разрешён не до конца', 'В файлах остались маркеры конфликта.', fixButtons],
    resolved: ['🔧 Конфликт разрешён', 'Проверки прошли. Посмотри PR перед слиянием.', mergeButtons],
    'merge-failed': ['⚠️ GitHub не дал влить', 'Проверки прошли, но слияние отклонено.', mergeButtons],
    failed: ['❌ Слияние сорвалось', ''],
  };
  let [title, text, buttons] = notes[status] || notes.failed;
  const failure = notes[status] && status !== 'failed' ? null : failureOf(process.env.GITHUB_RUN_ID);
  if (failure) buttons = [[rerunButton(process.env.GITHUB_RUN_ID), ['Отклонить', `close:${pr}`]], [askButton(pr)]];
  if (failure && quietFailure(failure)) { console.log('Quiet: the Telegram poll handles this failure.'); process.exit(0); }
  const next = status === 'merged' && nextTask();
  const copies = gistUpdate(status === 'merged' && process.env.GIST === 'true');
  buttons ||= copies.buttons;
  if (status === 'merged' && process.env.AUTO === 'true') {
    title = '🤖 Улучшение дня влито';
    buttons = [[['↩ Откатить', `undo:${pr}:${pr}`]], ...(copies.buttons ? [copies.buttons] : [])];
  }
  const task = taskOf({ pr });
  const repeat = process.env.AUTO === 'true' && status !== 'merged' ? repeatNote(task.issue, status === 'resolved' ? 'QA проверит новую версию, и волью сам' : 'Попробую влить ещё раз сам') : '';
  if (repeat) {
    buttons = [['Отклонить', `close:${pr}`]];
    if (status === 'resolved') text = 'Перед слиянием Developer поправил ветку, а QA этого ещё не видел.';
  }
  await send(card({
    title: task.title ? `${title}: ${task.title}` : `${title} · PR #${pr || '?'}`,
    subtitle: taskNumbers(task.issue, pr),
    text,
    sections: failure ? [{ title: 'Почему', lines: failure.lines }] : [{ title: 'Что сделал Developer', lines: summary ? [shorten(summary)] : [] }],
    note: repeat || (failure ? failureNote(failure, '«Повторить» — ещё раз (обычно сбой разовый).') : [copies.note, next && `▶ Дальше по очереди: ${next}, начну сам.`].filter(Boolean).join('\n')),
    link: status === 'failed' || !notes[status] ? ['Журнал запуска', runUrl] : ['PR в GitHub', prUrl],
  }), buttons, { replyTo: task.root, silent: !buttons || Boolean(repeat) });
} else if (mode === 'rollback') {
  const { STATUS: status, RUN_URL: runUrl, PRS: prs = '' } = process.env;
  const numbers = (name) => (process.env[name] || '').split(' ').filter(Boolean);
  const lines = (list) => list.map((n) => `${taskOf({ pr: n }).title || 'Изменение'} · PR #${n}`);
  const done = status === 'done' ? numbers('DONE') : [];
  const all = prs.split(' ');
  const [title, note] = {
    done: ['↩ Откат сделан', 'PM не предложит это снова. Вернуть — задачей: /task.'],
    nothing: ['⚠️ Откатить не получилось', ''],
    'checks-failed': ['⚠️ Откат не сделан: без этих изменений тесты не проходят', 'В master ничего не изменилось. Попробуй откатить меньше или опиши, что убрать: /task.'],
    moved: ['⚠️ Откат не сделан: master изменился во время проверки', 'Нажми ещё раз.'],
  }[status] || ['❌ Откат сорвался', 'В master могло ничего не измениться: смотри журнал.'];
  await send(card({ title, sections: [
    { title: 'Откачено', lines: lines(done) },
    ...(['done', 'nothing'].includes(status) ? [{ title: 'Осталось: этот код потом меняли ещё раз', lines: lines(numbers('SKIPPED')) }] : []),
  ], note: numbers('SKIPPED').length && status === 'nothing' ? 'Опиши, что убрать, задачей: /task.' : note, link: ['Журнал запуска', runUrl] }),
  done.length === 1 ? [Object.entries(rejectReasons).map(([key, label]) => [label, `why:${taskOf({ pr: done[0] }).issue}:${key}`])]
    : ['moved', 'failed'].includes(status) ? [['Повторить', `undoyes:${all.at(-1)}:${all[0]}`]] : null);
} else if (mode === 'docs') {
  const { STATUS: status, CHANGED: changed, GIST: gist, SHA: sha, REASON: reason, RUN_URL: runUrl } = process.env;
  const writer = parse('WRITER_JSON');
  const why = reason === 'schedule' ? 'по расписанию' : reason === 'manual' || reason === 'telegram' ? 'по запросу' : `после ${reason}`;
  if (status !== 'success') {
    const failure = failureOf(process.env.GITHUB_RUN_ID);
    if (failure && quietFailure(failure)) { console.log('Quiet: the Telegram poll handles this failure.'); process.exit(0); }
    await send(card({
      title: '📝 Docs: документы не обновлены',
      subtitle: why,
      sections: [{ title: 'Почему', lines: failure.lines.length ? failure.lines : ['причина не найдена — смотри журнал'] }],
      note: failureNote(failure, '«Повторить» — запустить Docs ещё раз; код уже в master, документы догонят.'),
      link: ['Журнал запуска', runUrl],
    }), [rerunButton(process.env.GITHUB_RUN_ID)]);
  }
  else {
    const copies = gistUpdate(changed === 'true' && gist === 'true');
    const noShots = process.env.SHOTS_PENDING ? '⚠️ Скриншоты не проверены: не удалось подготовить браузер. Проверю при следующем обновлении, сейчас — /docs.' : '';
    // A success is told only to the owner who asked for it, when the screenshots were skipped, or with the button when the gist needs a hand.
    const asked = reason === 'manual' || reason === 'telegram';
    if (!asked && !copies.buttons && !noShots) console.log('Docs are up to date, no message.');
    else if (changed !== 'true') await send(card({ title: '📝 Docs: всё актуально', subtitle: why, text: noShots ? 'Тексты уже соответствуют коду.' : 'Документы и скриншоты уже соответствуют коду.', note: noShots }));
    else await send(card({
      title: '📝 Документы обновлены',
      subtitle: why,
      text: shorten(writer.summary_ru),
      note: [noShots, copies.note].filter(Boolean).join('\n'),
      link: [`Коммит ${String(sha).slice(0, 7)}`, `https://github.com/${repo}/commit/${sha}`],
    }), copies.buttons);
  }
} else if (mode === 'rework-result') {
  const { STATUS: status, PR: pr, ROUND: round, RUN_URL: runUrl } = process.env;
  const notes = {
    unchanged: ['🤷 Доработка ничего не изменила', shorten(parse('DEV_JSON').summary_ru)],
    failed: [round === 'outside' ? '❌ Доводка чужого PR сорвалась' : '❌ Доработка сорвалась', ''],
  };
  const [title, text] = notes[status] || notes.failed;
  const failure = notes[status] && status !== 'failed' ? null : failureOf(process.env.GITHUB_RUN_ID);
  if (failure && quietFailure(failure)) { console.log('Quiet: the Telegram poll handles this failure.'); process.exit(0); }
  // «Влить» is safe here: factory-merge.yml runs the checks again and merges only when they pass.
  const task = taskOf({ pr });
  const repeat = round === 'outside' ? '' : repeatNote(task.issue);
  await send(card({
    title: task.title ? `${title}: ${task.title}` : `${title} · PR #${pr}`,
    subtitle: [taskNumbers(task.issue, pr), round && ({ owner: 'по твоему комментарию', outside: 'до первой проверки QA' }[round] || `круг ${round}`)].filter(Boolean).join(' · '),
    text,
    sections: failure ? [{ title: 'Почему', lines: failure.lines }] : [],
    note: repeat || (failure ? failureNote(failure) : ''),
    link: status === 'failed' || !notes[status] ? ['Журнал запуска', runUrl] : ['PR в GitHub', `https://github.com/${repo}/pull/${pr}`],
  }), repeat ? [['Отклонить', `close:${pr}`]] : [...(failure ? [[rerunButton(process.env.GITHUB_RUN_ID)]] : []), // Another person's PR is not offered for a merge before QA has seen it.
    [...(round === 'outside' ? [] : [['Влить в master', `merge:${pr}`]]), ...(status === 'unchanged' ? [['Доработать', `rework:${pr}`]] : []), ['Отклонить', `close:${pr}`]], lookButtons(pr)], { replyTo: task.root, ...(repeat ? { silent: true } : {}) });
} else if (mode === 'plan') {
  const { ISSUE: issue, STATUS: status, RUN_URL: runUrl, DEV_MODEL: model } = process.env;
  const plan = parse('PLAN_JSON');
  if (status !== 'success' || !plan.plan_en) {
    const task = taskOf({ issue });
    const failure = failureOf(process.env.GITHUB_RUN_ID);
    if (failure && quietFailure(failure)) { console.log('Quiet: the Telegram poll handles this failure.'); process.exit(0); }
    await send(card({ title: `📋 План не получился: ${task.title || `#${issue}`}`, subtitle: taskNumbers(issue),
      sections: [{ title: 'Почему', lines: failure.lines }], note: failureNote(failure, '«Сделать план заново» — ещё раз.'), link: ['Журнал запуска', runUrl] }), [['Сделать план заново', `replan:${issue}`], ['Отклонить', `reject:${issue}`]], { replyTo: task.root });
  } else {
    // factory-implement.yml finds the plan by this heading in the bot's own comments.
    const body = `${PLAN_HEADING}\n\n${plan.plan_en}\n\n---\nApprove with «Одобрить план» in Telegram. Generated-by: factory developer (${model})`;
    execFileSync('gh', ['issue', 'comment', issue, '--repo', repo, '--body-file', '-'], { input: body, encoding: 'utf8' });
    const task = taskOf({ issue });
    await send(card({
      title: `📋 План: ${task.title || `#${issue}`}`,
      subtitle: `${taskNumbers(issue)} · задача большая — сначала план, код после одобрения`,
      text: shorten(plan.plan_ru, 700),
      link: ['План полностью', `https://github.com/${repo}/issues/${issue}`],
    }), [['Одобрить план', `plan:${issue}`], ['Отклонить', `reject:${issue}`]], { replyTo: task.root });
  }
} else if (mode === 'failed') {
  const task = taskOf({ issue: process.env.ISSUE });
  const failure = failureOf(process.env.GITHUB_RUN_ID);
  if (failure && quietFailure(failure)) { console.log('Quiet: the Telegram poll handles this failure.'); process.exit(0); }
  const repeat = repeatNote(process.env.ISSUE);
  await send(card({
    title: `❌ Реализация сорвалась: ${task.title || `#${process.env.ISSUE}`}`,
    subtitle: taskNumbers(process.env.ISSUE),
    sections: [{ title: 'Почему', lines: failure.lines },
      ...(process.env.WIP_FILES ? [{ title: 'Сделанное сохранено', lines: [`файлов: ${process.env.WIP_FILES} — «Повторить» продолжит с этого места, а не с нуля`] }] : [])],
    note: repeat || failureNote(failure, '«Повторить» — ещё раз (обычно сбой разовый); «Отложить» — вернуться позже; «Отклонить» — не делать.'),
    link: ['Журнал запуска', process.env.RUN_URL],
  }), [...(repeat ? [] : [['Повторить', `retry:${process.env.ISSUE}`]]), ['Отложить', `later:${process.env.ISSUE}`], ['Отклонить', `reject:${process.env.ISSUE}`]], { replyTo: task.root, ...(repeat ? { silent: true } : {}) });
} else {
  throw new Error(`Unknown mode: ${mode}`);
}
