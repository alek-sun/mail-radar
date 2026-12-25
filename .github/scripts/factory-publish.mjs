// Publishes factory results: `proposals` creates feature-proposal issues and Telegram notes with buttons,
// `resend <issue>…` repeats the notes for existing proposals, `audit` creates one qa-report issue when the weekly
// audit found problems, `implemented` reports a finished implementation or QA run (and starts the first rework round),
// `rework-result` reports a rework run that produced nothing to check, `plan` posts the Developer's plan for an L proposal,
// `brief` posts the PM's questions or requirements for a task from the owner.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { repo, send, sendPhotos, gh, ghJson, proposalButtons, BRIEF_MARK } from './telegram.mjs';

const mode = process.argv[2];
const parse = (name) => JSON.parse(process.env[name] || '{}');

function createIssue(title, body, labels) {
  return execFileSync('gh', ['issue', 'create', '--repo', repo, '--title', title, ...[labels].flat().flatMap((l) => ['--label', l]), '--body-file', '-'],
    { input: body, encoding: 'utf8' }).trim();
}

const feasibleRu = { yes: 'реализуемо', partly: 'реализуемо частично', no: 'не реализуемо' };
const effortRu = { S: 'до дня', M: '2–3 дня', L: 'больше 3 дней' };
const list = (items) => (items || []).map((item) => `- ${item}`).join('\n') || '—';
const issueNumber = (url) => Number(url.split('/').pop());
const PLAN_HEADING = '## Implementation plan';

// Creates feature-proposal issues; `kind` is '' for the daily PM, 'cleanup' or 'brief' (with the brief's issue number).
function createProposals(proposals, reviews, { kind = '', brief } = {}) {
  const author = { cleanup: 'monthly cleanup', brief: `PM agent from the owner's brief #${brief}` }[kind] || 'PM';
  const labels = { cleanup: ['feature-proposal', 'cleanup'], brief: ['feature-proposal', 'from-owner'] }[kind] || 'feature-proposal';
  return proposals.map((p, i) => {
    const qa = reviews.find((r) => r.index === i + 1);
    const body = [
      ...(brief ? [`Part of the owner's brief #${brief}.`] : []),
      `## Problem\n${p.problem}`,
      `## Proposal\n${p.proposal}`,
      `## Value\n${p.value}`,
      `## Scope and files\n${p.scope}\n\n${list(p.files.map((f) => `\`${f}\``))}`,
      `## Privacy\n${p.privacy}`,
      qa ? `## QA review\nFeasible: **${qa.feasible}** · effort: **${qa.effort}** (S — up to a day, M — 2–3 days, L — more)\n\nRisks: ${qa.risks}\n\nHow to verify: ${qa.tests}`
        : '## QA review\nNo review.',
      `---\nDecision: label \`accepted\` to take it into work; close with \`rejected\` so it is never proposed again. Written by the ${author}.`,
    ].join('\n\n');
    const url = createIssue(p.title, body, labels);
    return { issue: issueNumber(url), text: `${i + 1}. ${p.title_ru || p.title}${qa ? `\n${feasibleRu[qa.feasible]}, ${effortRu[qa.effort]}` : ''}\n${url}` };
  });
}

if (mode === 'proposals') {
  // The monthly cleanup reuses this mode: KIND=cleanup adds its label and may return nothing.
  const cleanup = process.env.KIND === 'cleanup';
  const proposals = parse('PM_JSON').proposals || [];
  const reviews = parse('QA_JSON').reviews || [];
  if (!proposals.length && cleanup) {
    await send('🧹 Уборка кода за месяц: ничего стоящего не нашлось.');
    process.exit(0);
  }
  if (!proposals.length) throw new Error('PM returned no proposals');
  const notes = createProposals(proposals, reviews, { kind: cleanup ? 'cleanup' : '' });
  await send(cleanup ? '🧹 Mail Radar — уборка кода за месяц' : 'Mail Radar — предложения на сегодня');
  for (const note of notes) await send(note.text, proposalButtons(note.issue));
  if (!cleanup) await send('Нужно больше идей?', [['Ещё предложения', 'pm:0']]);
} else if (mode === 'brief') {
  // A task from the owner: the PM either asks questions (the owner answers by replying to the message) or writes
  // the requirements and splits them into proposals; the brief issue keeps the whole conversation.
  const { BRIEF: brief, STATUS: status, ROUND: round, RUN_URL: runUrl } = process.env;
  const pm = parse('PM_JSON');
  const issueUrl = `https://github.com/${repo}/issues/${brief}`;
  const closeButton = ['Отменить бриф', `briefclose:${brief}`];
  if (status !== 'success' || !pm.requirements_en) {
    await send(`🧭 ${BRIEF_MARK}${brief}: PM не справился.\n${runUrl}`, [['Попробовать снова', `brief:${brief}`], closeButton]);
    process.exit(0);
  }
  const questions = pm.questions_ru || [];
  const comment = [
    `## Requirements (round ${round})`, pm.requirements_en,
    ...(pm.questions_en?.length ? ['### Open questions', list(pm.questions_en)] : []),
  ].join('\n\n');
  execFileSync('gh', ['issue', 'comment', brief, '--repo', repo, '--body-file', '-'], { input: comment, encoding: 'utf8' });
  if (questions.length && !(pm.proposals || []).length) {
    await send([
      `🧭 ${BRIEF_MARK}${brief}: ${pm.summary_ru}`, '',
      'Вопросы PM:', ...questions.map((q, i) => `${i + 1}. ${q}`), '',
      'Ответь на это сообщение (свайп влево или «Ответить») — можно на все вопросы сразу, своими словами. Или «Решай сам»: PM выберет разумный вариант и запишет допущения.',
      issueUrl,
    ].join('\n'), [['Решай сам', `brief:${brief}`], closeButton]);
    process.exit(0);
  }
  const notes = createProposals(pm.proposals || [], parse('QA_JSON').reviews || [], { kind: 'brief', brief });
  execFileSync('gh', ['issue', 'close', brief, '--repo', repo, '--reason', 'completed', '--comment',
    `Requirements are split into ${notes.map((n) => `#${n.issue}`).join(', ') || 'nothing'}.`], { encoding: 'utf8' });
  await send([`🧭 ${BRIEF_MARK}${brief}: требования готовы`, '', pm.summary_ru,
    ...(pm.assumptions_ru?.length ? ['', 'Допущения PM:', ...pm.assumptions_ru.map((a) => `– ${a}`)] : []), '', issueUrl].join('\n'));
  for (const note of notes) await send(note.text, proposalButtons(note.issue));
} else if (mode === 'resend') {
  for (const issue of process.argv.slice(3).map(Number).filter(Boolean)) {
    const { title, url, state } = ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'title,url,state');
    if (state === 'OPEN') await send(`${title}\n${url}`, proposalButtons(issue));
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
    await send(`#${issue}: агент ничего не изменил.\n${dev.summary_ru || ''}\n${runUrl}`);
  } else {
    const pr = issueNumber(prUrl);
    const qa = parse('QA_JSON');
    const shots = (qa.shots || []).filter((s) => shotsDir && fs.existsSync(path.join(shotsDir, path.basename(s.file))))
      .map((s) => ({ ...s, file: path.join(shotsDir, path.basename(s.file)) }));
    if (qa.verdict) {
      const images = shotsUrl ? shots.map((s) => `![${s.caption_en}](${shotsUrl}/${path.basename(s.file)})\n*${s.caption_en}*`).join('\n\n') : '';
      const warning = testsChanged.length ? `⚠️ **Existing tests changed:** ${testsChanged.map((f) => `\`${f}\``).join(', ')}\n\n` : '';
      const comment = `## Browser QA: ${qa.verdict}${rounds ? ` (after rework round ${rounds})` : ''}\n\n${warning}${qa.findings_en || ''}\n\n${images}\n\nChecked on made-up mail by the factory QA agent.`;
      try { gh('pr', 'comment', String(pr), '--repo', repo, '--body', comment); } catch (error) { console.log(`::warning::PR comment: ${error.message}`); }
    }
    await sendPhotos(shots.map((s) => ({ file: s.file, caption: s.caption_ru || s.caption_en })));
    const checksPassed = checksOk === 'true';
    const plain = (text) => String(text || '').replace(/\*\*|__|`/g, '').trim();
    // The first line answers «did it pass?»; details stay in the PR comment.
    const head = !checksPassed ? '❌ Тесты не прошли'
      : qa.verdict === 'pass' ? '✅ Проверки пройдены'
      : qa.verdict === 'issues' ? '⚠️ QA нашёл проблемы'
      : '❓ Тесты прошли, в браузере проверить не удалось';
    const problems = (qa.problems_ru || []).slice(0, 3).map((p) => `• ${plain(p)}`);
    const more = (qa.problems_ru || []).length > 3 ? [`• и ещё ${(qa.problems_ru.length - 3)} — в PR`] : [];
    // One automatic rework round, a second one by the button, then the owner decides.
    const needsWork = !checksPassed || qa.verdict === 'issues';
    let autoRework = false;
    if (needsWork && rounds === 0) {
      try { gh('workflow', 'run', 'factory-rework.yml', '--repo', repo, '-f', `pr=${pr}`); autoRework = true; }
      catch (error) { console.log(`::warning::Rework: ${error.message}`); }
    }
    const lines = [
      `${head} · PR #${pr} (задача #${issue})${rounds ? ` · после доработки ${rounds}` : ''}`,
      '',
      plain(process.env.SUMMARY_RU || dev.summary_ru || process.env.PR_TITLE),
      ...(testsChanged.length ? ['', `⚠️ Изменены существующие тесты: ${testsChanged.join(', ')}`] : []),
      '',
      `Тесты и переводы: ${checksPassed ? '✅' : '❌'}`,
      `Браузер: ${{ pass: '✅ работает', issues: '⚠️ есть проблемы', blocked: '❓ не проверено' }[qa.verdict] || '❓ не запускался'}`,
      ...(qa.headline_ru ? [plain(qa.headline_ru)] : []),
      ...(problems.length ? ['', 'Проблемы:', ...problems, ...more] : []),
      '',
      `Проверь сам на почте: ${plain(qa.not_verified_ru) || 'поведение на настоящих письмах'}.`,
      `Подробно и скриншоты — в PR: ${prUrl}`,
      ...(autoRework ? ['', '🔁 Developer дорабатывает по замечаниям (круг 1 из 2), пришлю новый итог.']
        : needsWork && rounds >= 2 ? ['', 'Два круга доработки прошли — дальше решаешь ты.'] : []),
    ];
    const buttons = [
      ...(checksPassed && !autoRework ? [['Влить в master', `merge:${pr}`]] : []),
      ...(needsWork && !autoRework && rounds < 2 ? [['Доработать', `rework:${pr}`]] : []),
      ['Отклонить', `close:${pr}`],
    ];
    await send(lines.join('\n'), buttons);
  }
} else if (mode === 'merge-result') {
  const { STATUS: status, PR_URL: prUrl = '', RUN_URL: runUrl } = process.env;
  const pr = issueNumber(prUrl);
  const summary = parse('DEV_JSON').summary_ru;
  const fixButtons = [['Разрешить', `resolve:${pr}`], ['Отклонить', `close:${pr}`]];
  const notes = {
    merged: [`✔ Влито в master.${summary ? `\n\nDeveloper поправил ветку перед слиянием, проверки прошли:\n${summary}` : ''}`],
    'checks-failed': ['После обновления с master тесты или переводы не прошли, Developer не починил. «Разрешить» — ещё попытка.', fixButtons],
    unresolved: ['Агент не разрешил конфликт до конца.', fixButtons],
    resolved: [`Конфликт разрешён, проверки прошли.${summary ? `\n\n${summary}` : ''}\nПосмотри PR перед слиянием.`, [['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]]],
    'merge-failed': ['Проверки прошли, но GitHub не дал влить PR.', [['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]]],
    failed: [`Не получилось.\n${runUrl}`],
  };
  const [text, buttons] = notes[status] || notes.failed;
  await send(`PR #${pr || '?'}: ${text}\n${prUrl}`, buttons);
} else if (mode === 'docs') {
  const { STATUS: status, CHANGED: changed, PRIVACY: privacy, SHA: sha, REASON: reason, RUN_URL: runUrl } = process.env;
  const writer = parse('WRITER_JSON');
  const why = reason === 'schedule' ? 'по расписанию' : reason === 'manual' || reason === 'telegram' ? 'по запросу' : `после ${reason}`;
  if (status !== 'success') await send(`📝 Docs (${why}): не получилось.\n${runUrl}`);
  else if (changed !== 'true') await send(`📝 Docs (${why}): документы и скриншоты уже актуальны.`);
  else await send([
    `📝 Документы обновлены (${why})`,
    '',
    String(writer.summary_ru || '').replace(/\*\*|`/g, ''),
    ...(privacy === 'true' ? ['', '⚠️ Изменился PRIVACY.md — обнови Gist (скажи Claude «обнови Gist»).'] : []),
    '',
    `https://github.com/${repo}/commit/${sha}`,
  ].join('\n'));
} else if (mode === 'rework-result') {
  const { STATUS: status, PR: pr, ROUND: round, RUN_URL: runUrl } = process.env;
  const notes = {
    limit: 'два круга доработки уже были — дальше решаешь ты.',
    unchanged: `Developer ничего не изменил (круг ${round}).\n${parse('DEV_JSON').summary_ru || ''}`,
    failed: `доработка сорвалась.\n${runUrl}`,
  };
  // «Влить» is safe here: factory-merge.yml runs the checks again and merges only when they pass.
  await send(`PR #${pr}: ${notes[status] || notes.failed}`, [['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]]);
} else if (mode === 'plan') {
  const { ISSUE: issue, STATUS: status, RUN_URL: runUrl, DEV_MODEL: model } = process.env;
  const plan = parse('PLAN_JSON');
  if (status !== 'success' || !plan.plan_en) {
    await send(`#${issue}: план не получился.\n${runUrl}`, [['Сделать план заново', `replan:${issue}`], ['Отклонить', `reject:${issue}`]]);
  } else {
    // factory-implement.yml finds the plan by this heading in the bot's own comments.
    const body = `${PLAN_HEADING}\n\n${plan.plan_en}\n\n---\nApprove with «Одобрить план» in Telegram. Generated-by: factory developer (${model})`;
    execFileSync('gh', ['issue', 'comment', issue, '--repo', repo, '--body-file', '-'], { input: body, encoding: 'utf8' });
    const text = `📋 #${issue}: план реализации\n\n${String(plan.plan_ru || '').slice(0, 3500)}\n\nhttps://github.com/${repo}/issues/${issue}`;
    await send(text, [['Одобрить план', `plan:${issue}`], ['Отклонить', `reject:${issue}`]]);
  }
} else if (mode === 'failed') {
  await send(`#${process.env.ISSUE}: реализация сорвалась.\n${process.env.RUN_URL}`);
} else {
  throw new Error(`Unknown mode: ${mode}`);
}
