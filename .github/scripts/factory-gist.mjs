// The copies of PRIVACY.md and TERMS.md in the owner's gist: updated after a merged PR or Docs changes one
// of them, and on /gist. The factory's token cannot edit gists, so the owner's Mac does it with its own `gh` (mac/factory-preview.mjs). They talk
// through labels of the "Factory state" issue, which only writers can set: `gist-sync` asks, `gist-done` or `gist-failed` answers.
import { repo, gh, send, readState, writeState } from './telegram.mjs';

const RESULTS = ['gist-done', 'gist-failed'];

// Only labels, no state: the report jobs run next to the poll, and two writers of the state would lose each other's changes.
// reportGist() picks the request up. Returns false when there is no state issue.
export function askGist() {
  const { issue, labels } = readState();
  if (!issue) return false;
  for (const name of ['gist-sync', ...RESULTS]) gh('label', 'create', name, '--repo', repo, '--color', 'ededed', '--description', 'Gist copies of PRIVACY.md and TERMS.md', '--force');
  const old = labels.filter((name) => RESULTS.includes(name));
  gh('issue', 'edit', String(issue), '--repo', repo, '--add-label', 'gist-sync', ...old.flatMap((name) => ['--remove-label', name]));
  return true;
}

export function requestGist() {
  if (!askGist()) return 'Нет issue «Factory state»: Mac не узнает о просьбе.';
  writeState({ ...readState().state, gist: { at: new Date().toISOString() } });
  return '🔄 Обновлю Gist через твой Mac и напишу, когда будет готово. Обычно это пара минут.';
}

// Each poll: tells how the request ended, or once that the Mac does not answer.
export async function reportGist() {
  const { issue, state, labels } = readState();
  const result = RESULTS.find((name) => labels.includes(name));
  if (!state.gist && !result) {
    // Asked by a report job: the ten minutes for the Mac start now.
    if (labels.includes('gist-sync')) writeState({ ...state, gist: { at: new Date().toISOString() } });
    return;
  }
  if (result) {
    gh('issue', 'edit', String(issue), '--repo', repo, '--remove-label', result);
    const { gist, ...rest } = state;
    writeState(rest);
    if (result === 'gist-done') await send('✅ Gist обновлён: PRIVACY.md и TERMS.md как в master.');
    else await send('❌ Gist не обновился. Причина — в журнале на Mac: ~/Library/Caches/MailRadarPreview/agent.log', [['Повторить', 'gist:0']]);
  } else if (!state.gist.warned && Date.now() - new Date(state.gist.at) > 10 * 60 * 1000) {
    writeState({ ...state, gist: { ...state.gist, warned: true } });
    await send('💤 Mac не отвечает, похоже, выключен или спит. Gist обновится, когда он включится.');
  }
}
