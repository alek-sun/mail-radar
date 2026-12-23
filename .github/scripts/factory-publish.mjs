// Publishes factory results: `proposals` creates feature-proposal issues and Telegram notes with buttons,
// `resend <issue>…` repeats the notes for existing proposals, `audit` creates one qa-report issue when the weekly
// audit found problems, `implemented` reports a finished implementation run.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { repo, send, sendPhotos, gh, ghJson, proposalButtons } from './telegram.mjs';

const mode = process.argv[2];
const parse = (name) => JSON.parse(process.env[name] || '{}');

function createIssue(title, body, label) {
  return execFileSync('gh', ['issue', 'create', '--repo', repo, '--title', title, '--label', label, '--body-file', '-'],
    { input: body, encoding: 'utf8' }).trim();
}

const feasibleRu = { yes: 'реализуемо', partly: 'реализуемо частично', no: 'не реализуемо' };
const effortRu = { S: 'до дня', M: '2–3 дня', L: 'больше 3 дней' };
const list = (items) => (items || []).map((item) => `- ${item}`).join('\n') || '—';
const issueNumber = (url) => Number(url.split('/').pop());

if (mode === 'proposals') {
  const proposals = parse('PM_JSON').proposals || [];
  const reviews = parse('QA_JSON').reviews || [];
  if (!proposals.length) throw new Error('PM returned no proposals');
  const notes = proposals.map((p, i) => {
    const qa = reviews.find((r) => r.index === i + 1);
    const body = [
      `## Problem\n${p.problem}`,
      `## Proposal\n${p.proposal}`,
      `## Value\n${p.value}`,
      `## Scope and files\n${p.scope}\n\n${list(p.files.map((f) => `\`${f}\``))}`,
      `## Privacy\n${p.privacy}`,
      qa ? `## QA review\nFeasible: **${qa.feasible}** · effort: **${qa.effort}** (S — up to a day, M — 2–3 days, L — more)\n\nRisks: ${qa.risks}\n\nHow to verify: ${qa.tests}`
        : '## QA review\nNo review.',
      '---\nDecision: label `accepted` to take it into work; close with `rejected` so it is never proposed again. Written by the PM agent.',
    ].join('\n\n');
    const url = createIssue(p.title, body, 'feature-proposal');
    return { issue: issueNumber(url), text: `${i + 1}. ${p.title_ru || p.title}${qa ? `\n${feasibleRu[qa.feasible]}, ${effortRu[qa.effort]}` : ''}\n${url}` };
  });
  await send('Mail Radar — предложения на сегодня');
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
  if (changed !== 'true') {
    await send(`#${issue}: агент ничего не изменил.\n${dev.summary_ru || ''}\n${runUrl}`);
  } else {
    const pr = issueNumber(prUrl);
    const qa = parse('QA_JSON');
    const shots = (qa.shots || []).filter((s) => shotsDir && fs.existsSync(path.join(shotsDir, path.basename(s.file))))
      .map((s) => ({ ...s, file: path.join(shotsDir, path.basename(s.file)) }));
    const verdictRu = { pass: 'QA в браузере: работает.', issues: 'QA в браузере: есть проблемы.', blocked: 'QA в браузере: проверить не удалось.' };
    if (qa.verdict) {
      const images = shotsUrl ? shots.map((s) => `![${s.caption_en}](${shotsUrl}/${path.basename(s.file)})\n*${s.caption_en}*`).join('\n\n') : '';
      const comment = `## Browser QA: ${qa.verdict}\n\n${qa.findings_en || ''}\n\n${images}\n\nChecked on made-up mail by the factory QA agent.`;
      try { gh('pr', 'comment', String(pr), '--repo', repo, '--body', comment); } catch (error) { console.log(`::warning::PR comment: ${error.message}`); }
    }
    await sendPhotos(shots.map((s) => ({ file: s.file, caption: s.caption_ru || s.caption_en })));
    const checks = checksOk === 'true' ? 'Тесты и переводы: прошли.' : 'Тесты или переводы НЕ прошли — смотри PR.';
    const qaText = qa.verdict ? `${verdictRu[qa.verdict] || qa.verdict}\n${qa.findings_ru || ''}` : 'QA в браузере не запускался — смотри журнал.';
    const buttons = checksOk === 'true' ? [['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]] : [['Отклонить', `close:${pr}`]];
    await send(`#${issue}: готов PR\n\n${process.env.SUMMARY_RU || dev.summary_ru || process.env.PR_TITLE || ''}\n\n${checks}\n${qaText}\nНа реальной почте не проверено.\n${prUrl}`, buttons);
  }
} else if (mode === 'merge-result') {
  const { STATUS: status, PR_URL: prUrl = '', RUN_URL: runUrl } = process.env;
  const pr = issueNumber(prUrl);
  const summary = parse('DEV_JSON').summary_ru;
  const fixButtons = [['Разрешить', `resolve:${pr}`], ['Отклонить', `close:${pr}`]];
  const notes = {
    merged: ['✔ Влито в master.'],
    conflict: ['Конфликт с master: эти же места уже изменились. «Разрешить» — агент сольёт ветку с master и разберёт конфликт.', fixButtons],
    'checks-failed': ['После обновления с master тесты или переводы не прошли. «Разрешить» — агент починит.', fixButtons],
    unresolved: ['Агент не разрешил конфликт до конца.', fixButtons],
    resolved: [`Конфликт разрешён, проверки прошли.${summary ? `\n\n${summary}` : ''}\nПосмотри PR перед слиянием.`, [['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]]],
    'merge-failed': ['Проверки прошли, но GitHub не дал влить PR.', [['Влить в master', `merge:${pr}`], ['Отклонить', `close:${pr}`]]],
    failed: [`Не получилось.\n${runUrl}`],
  };
  const [text, buttons] = notes[status] || notes.failed;
  await send(`PR #${pr || '?'}: ${text}\n${prUrl}`, buttons);
} else if (mode === 'failed') {
  await send(`#${process.env.ISSUE}: реализация сорвалась.\n${process.env.RUN_URL}`);
} else {
  throw new Error(`Unknown mode: ${mode}`);
}
