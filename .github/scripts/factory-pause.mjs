// The pause on a Claude usage limit. While it lasts, button presses that would start an agent are put in a queue
// instead, and failed runs that hit the limit join it; when the limit resets, the poll starts them all again.
import { repo, gh, ghJson, send, card, readState, writeState, amsterdamTime, resetTime } from './telegram.mjs';

let cached;
export function pauseState() {
  cached ||= readState().state;
  return cached;
}
export const pausedUntil = () => {
  const until = pauseState().pause?.until;
  return until && new Date(until) > new Date() ? new Date(until) : null;
};

function save(state) {
  cached = state;
  writeState(state);
}

// `items`: [{ run, name }] failed runs or [{ dispatch: [...gh workflow run args], name }]; `failure` gives the reset time.
export async function pause(items, failure) {
  const { state } = readState();
  // A press during the pause (no failure) keeps the known reset time.
  const until = failure || !state.pause ? resetTime(failure) : new Date(state.pause.until);
  const known = new Set((state.queue || []).map((q) => q.run || JSON.stringify(q.dispatch)));
  state.queue = [...(state.queue || []), ...items.filter((q) => !known.has(q.run || JSON.stringify(q.dispatch)))];
  const first = !state.pause;
  state.pause = { until: (state.pause && new Date(state.pause.until) > until ? new Date(state.pause.until) : until).toISOString() };
  // One note per pause, and at most one in six hours if the limit is hit again right after a reset.
  if (first && (!state.notifiedAt || Date.now() - new Date(state.notifiedAt) > 6 * 3600 * 1000)) {
    state.notifiedAt = new Date().toISOString();
    await send(card({
      title: '⏸ Лимит Claude: агенты на паузе',
      subtitle: `до ≈${amsterdamTime(state.pause.until)}`,
      sections: [{ title: 'Отложено', lines: state.queue.map((q) => q.name) }],
      note: 'После сброса лимита фабрика сама запустит отложенное. Остаток и время сброса — claude.ai → Settings → Usage. «Запустить сейчас» — не ждать (если лимит ещё не сбросился, запуски снова встанут в очередь).',
    }), [['Запустить сейчас', 'resume:0']]);
  }
  save(state);
}

// Starts what waited for the limit. Called by the poll once the pause is over, or by «Запустить сейчас».
export async function resume({ force = false } = {}) {
  const { state } = readState();
  if (!state.pause || (!force && new Date(state.pause.until) > new Date())) return null;
  const started = [];
  for (const q of state.queue || []) {
    try {
      if (q.run) {
        const run = ghJson('run', 'view', String(q.run), '--repo', repo, '--json', 'status,conclusion');
        if (run.status !== 'completed' || run.conclusion === 'success') continue;
        gh('run', 'rerun', String(q.run), '--failed', '--repo', repo);
      } else gh('workflow', 'run', ...q.dispatch);
      started.push(q.name);
    } catch (error) {
      console.log(`::warning::Resume ${q.name}: ${error.message}`);
    }
  }
  // Only the pause ends: the task queue, the digest day and the rest of the state stay.
  const { pause: ended, queue, ...rest } = state;
  save(rest);
  await send(card({ title: '▶ Пауза снята', subtitle: 'лимит Claude', sections: [{ title: 'Запущено снова', lines: started.length ? started : ['ничего не ждало'] }] }));
  return started;
}
