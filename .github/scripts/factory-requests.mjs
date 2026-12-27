// Prints what the owner asked to change in a PR, oldest first, as a numbered list for the Developer and QA; nothing when
// there were no requests. The bot posts each one as an «## Owner's request» comment.
// Usage: node factory-requests.mjs <JSON of `gh pr view --json comments`>
import fs from 'node:fs';

const HEADING = "## Owner's request";
// Only the bot's comments: anyone can comment on a public PR.
const requests = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).comments
  .filter((c) => c.author?.login === 'github-actions' && c.body.startsWith(HEADING))
  .map((c) => c.body.slice(HEADING.length).trim()).filter(Boolean);
if (requests.length) console.log(requests.map((text, i) => `${i + 1}. ${text.replace(/\n/g, '\n   ')}`).join('\n'));
