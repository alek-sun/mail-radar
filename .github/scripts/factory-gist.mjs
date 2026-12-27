// «Обновить Gist»: the copies of PRIVACY.md and TERMS.md in the owner's gist. The factory's token cannot edit gists,
// so the owner's Mac does it with its own `gh` (mac/factory-preview.mjs). They talk through labels of
// the "Factory state" issue, which only writers can set: `gist-sync` asks, `gist-done` or `gist-failed` answers.
import { repo, gh, ghJson, send, readState, writeState } from './telegram.mjs';

const RESULTS = ['gist-done', 'gist-failed'];
const labelsOf = (issue) => ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'labels').labels.map((l) => l.name);

export function requestGist() {
  const { issue, state } = readState();
  if (!issue) return 'Нет issue «Factory state»: Mac не узнает о просьбе.';
  for (const name of ['gist-sync', ...RESULTS]) gh('label', 'create', name, '--repo', repo, '--color', 'ededed', '--description', 'Gist copies of PRIVACY.md and TERMS.md', '--force');
  const old = labelsOf(issue).filter((name) => RESULTS.includes(name));
  gh('issue', 'edit', String(issue), '--repo', repo, '--add-label', 'gist-sync', ...old.flatMap((name) => ['--remove-label', name]));
  writeState({ ...state, gist: { at: new Date().toISOString() } });
  return '🔄 Обновлю Gist через твой Mac и напишу, когда будет готово. Обычно это пара минут.';
}

// Each poll: tells how the request ended, or once that the Mac does not answer.
export async function reportGist() {
  const { issue, state } = readState();
  if (!state.gist) return;
  const labels = labelsOf(issue);
  const result = RESULTS.find((name) => labels.includes(name));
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
