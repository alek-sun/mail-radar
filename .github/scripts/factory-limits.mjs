// Runs inside each Telegram poll: takes what is left of the Claude subscription from the newest finished agent run (its
// «Limits» notice, see claude-error.mjs) and keeps it in the factory state for the pinned status. One request per poll
// when no agent has finished; the state is written only after a run it has not looked at yet.
import { repo, ghJson, readState, writeState, AGENT_WORKFLOWS } from './telegram.mjs';

const { state } = readState();
const seen = state.limitsSeen || '';
// Only the needed fields: the full answer is over 1 MB, more than execFileSync takes.
const runs = ghJson('api', `repos/${repo}/actions/runs?status=completed&per_page=100`,
  '--jq', '{workflow_runs: [.workflow_runs[] | {id, path, updated_at}]}').workflow_runs
  .filter((r) => AGENT_WORKFLOWS.includes(String(r.path).split('@')[0].split('/').pop()) && r.updated_at > seen)
  .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
if (runs.length) {
  let limits = state.limits;
  // The newest runs may have had no agent at all (skipped by their own checks): look a little further back.
  for (const run of runs.slice(0, 5)) {
    const found = ghJson('api', `repos/${repo}/actions/runs/${run.id}/jobs`).jobs.filter((j) => j.conclusion !== 'skipped')
      .flatMap((j) => ghJson('api', `repos/${repo}/check-runs/${j.id}/annotations`))
      .filter((a) => a.title === 'Limits').map((a) => JSON.parse(a.message)).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (!found) continue;
    if (!limits || found.at > limits.at) limits = found;
    break;
  }
  writeState({ ...state, limitsSeen: runs[0].updated_at, ...(limits ? { limits } : {}) });
}
