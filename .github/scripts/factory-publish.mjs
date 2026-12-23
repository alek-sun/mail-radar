// Publishes factory results: `proposals` creates feature-proposal issues and a Telegram note,
// `audit` creates one qa-report issue when the weekly audit found problems.
import { execFileSync } from 'node:child_process';

const mode = process.argv[2];
const repo = process.env.GITHUB_REPOSITORY;
const parse = (name) => JSON.parse(process.env[name] || '{}');

function createIssue(title, body, label) {
  return execFileSync('gh', ['issue', 'create', '--repo', repo, '--title', title, '--label', label, '--body-file', '-'],
    { input: body, encoding: 'utf8' }).trim();
}

async function telegram(text) {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;
  if (!token || !chat) return console.log('::warning::Telegram secrets are not set, message skipped');
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`Telegram answered ${res.status}`);
}

const feasibleRu = { yes: 'реализуемо', partly: 'реализуемо частично', no: 'не реализуемо' };
const effortRu = { S: 'до дня', M: '2–3 дня', L: 'больше 3 дней' };
const list = (items) => (items || []).map((item) => `- ${item}`).join('\n') || '—';

if (mode === 'proposals') {
  const proposals = parse('PM_JSON').proposals || [];
  const reviews = parse('QA_JSON').reviews || [];
  if (!proposals.length) throw new Error('PM returned no proposals');
  const links = proposals.map((p, i) => {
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
    return `${i + 1}. ${p.title_ru || p.title}${qa ? `\n${feasibleRu[qa.feasible]}, ${effortRu[qa.effort]}` : ''}\n${url}`;
  });
  await telegram(`Mail Radar — предложения на сегодня\n\n${links.join('\n\n')}`);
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
} else {
  throw new Error(`Unknown mode: ${mode}`);
}
