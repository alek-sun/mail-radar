// What the merged factory PRs and the rejected proposals can teach, as Markdown for the Tech Writer (factory-docs.yml):
// code reviews and QA reports that found problems, the owner's requests, the reasons of rejections.
// Only the bot's own comments are read: anyone can comment in a public repository. Prints nothing when there is nothing new.
// Usage: node factory-lessons.mjs <ISO date: since when>
import { repo, ghJson } from './telegram.mjs';

const since = new Date(process.argv[2]);
const MAX = 3500;
const KINDS = [/^## Browser QA: issues/, /^## Code review: problems/, /^## Owner's request/];
const text = (body) => body.replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]*\)\n?/g, '').replace(/^## /, '### ').trim().slice(0, MAX);
const recent = (date) => date && new Date(date) >= since;

const out = [];
const prs = ghJson('pr', 'list', '--repo', repo, '--state', 'merged', '--limit', '30', '--json', 'number,title,headRefName,mergedAt');
for (const pr of prs.filter((p) => recent(p.mergedAt) && /^factory\/issue-\d+$/.test(p.headRefName))) {
  // One PR at a time: in the list query the comments exceed GitHub's node limit.
  const notes = ghJson('pr', 'view', String(pr.number), '--repo', repo, '--json', 'comments').comments
    .filter((c) => c.author?.login === 'github-actions' && KINDS.some((kind) => kind.test(c.body)));
  if (notes.length) out.push(`# PR #${pr.number}: ${pr.title}`, ...notes.map((c) => text(c.body)));
}
const rejected = ghJson('issue', 'list', '--repo', repo, '--label', 'rejected', '--state', 'closed', '--limit', '50', '--json', 'number,title,labels,author,closedAt')
  .filter((i) => i.author?.login === 'app/github-actions' && recent(i.closedAt));
if (rejected.length) {
  out.push('# Rejected proposals', rejected.map((i) => {
    const reason = i.labels.map((l) => l.name).find((name) => name.startsWith('rejected:'));
    return `- #${i.number} ${i.title}${reason ? ` — ${reason.slice('rejected:'.length)}` : ' — no reason given'}`;
  }).join('\n'));
}
if (out.length) console.log(out.join('\n\n'));
