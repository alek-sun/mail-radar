// After a claude-code-action step: reads its execution file, writes a notice «Usage» with the role, model, turns and tokens
// (the weekly summary and /usage add them up), a notice «Limits» with what is used of the subscription's 5-hour and weekly
// windows (the pinned status shows the rest), and, when Claude itself refused (usage limit, billing, token, overload),
// one error annotation «Claude: <reason in Russian>» that Telegram notes show as the reason. Never fails the job.
// Usage: claude-error.mjs <execution file> <role>
import fs from 'node:fs';

const [file, role = 'agent'] = process.argv.slice(2);
let messages = [];
try {
  const raw = fs.readFileSync(file, 'utf8').trim();
  messages = raw.startsWith('[') ? JSON.parse(raw) : raw.split('\n').filter(Boolean).map((line) => JSON.parse(line));
} catch (error) {
  console.log(`No execution file (${error.message}).`);
}

const result = [...messages].reverse().find((m) => m?.type === 'result') || {};
const errors = messages.map((m) => m?.error).filter((e) => typeof e === 'string');
const texts = [result.result, ...messages.filter((m) => m?.type === 'assistant')
  .flatMap((m) => (m.message?.content || []).map((c) => c?.text))]
  .filter((t) => typeof t === 'string');
const text = texts.join('\n');
// The raw error text helps when the classification misses; it never holds secrets.
if (result.is_error) console.log(`Claude result: ${String(result.result || '').slice(0, 300)} | errors: ${errors.join(', ')}`);

// «resets 5pm (Europe/Berlin)» or «limit reached|1735142400» → «до 17:00».
function resetAt() {
  const epoch = text.match(/limit reached\|(\d{10})/);
  if (epoch) return new Date(Number(epoch[1]) * 1000).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
  const m = text.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:\(([^)]+)\))?/i);
  if (!m) return '';
  const hour = (Number(m[1]) % 12) + (m[3]?.toLowerCase() === 'pm' ? 12 : 0);
  const zone = m[4] && !/Amsterdam|Berlin|Paris|CET/i.test(m[4]) ? ` (${m[4]})` : '';
  return `${String(m[3] ? hour : Number(m[1])).padStart(2, '0')}:${m[2] || '00'}${zone}`;
}

let reason = '';
if (errors.includes('rate_limit') || /usage limit|hit your limit|limit reached|out of (extra )?usage|weekly limit/i.test(text)) {
  const at = resetAt();
  reason = `закончился лимит подписки Claude${at ? `, сбросится в ${at}` : ''}`;
} else if (errors.includes('billing_error') || /credit balance|billing|purchase credits/i.test(text)) {
  reason = 'закончились кредиты Claude';
} else if (errors.includes('authentication_failed') || /401|oauth token|invalid api key|authentication|please run \/login/i.test(text)) {
  reason = 'токен Claude недействителен — нужен новый CLAUDE_CODE_OAUTH_TOKEN';
} else if (errors.includes('server_error') || /overloaded|529|internal server error|api error: 5\d\d/i.test(text)) {
  reason = 'серверы Claude перегружены — обычно сбой разовый';
} else if (result.is_error && (result.num_turns ?? 0) <= 1 && !result.total_cost_usd) {
  reason = 'Claude не начал работу — скорее всего закончился лимит подписки Claude';
}
if (reason) console.log(`::error title=Claude::Claude: ${reason}`);

// Tokens of every model the run used; cost is what the run would cost at API prices (the subscription is not charged
// per token, but the number shows who spends the limit).
const usage = Object.entries(result.modelUsage || {}).map(([model, u]) => ({
  model, in: (u.inputTokens || 0) + (u.cacheCreationInputTokens || 0), cached: u.cacheReadInputTokens || 0, out: u.outputTokens || 0,
}));
if (result.type) {
  const record = { role, turns: result.num_turns || 0, cost: Math.round((result.total_cost_usd || 0) * 100) / 100, models: usage };
  console.log(`::notice title=Usage::${JSON.stringify(record)}`);
}

// Claude Code reports the subscription's windows with the answers: the share used (0–1) and the reset time (seconds).
const events = messages.filter((m) => m?.type === 'rate_limit_event').map((m) => m.rate_limit_info || {});
const windows = {};
for (const e of events) {
  const seen = { ...(e.rateLimitType && e.utilization != null ? { [e.rateLimitType]: e } : {}), ...e.unifiedWindows };
  for (const name of ['five_hour', 'seven_day']) {
    const w = seen[name];
    if (Number.isFinite(w?.utilization) && Number.isFinite(w?.resetsAt)) windows[name] = { used: Math.round(w.utilization * 100) / 100, resets: w.resetsAt };
  }
}
if (Object.keys(windows).length) console.log(`::notice title=Limits::${JSON.stringify({ at: new Date().toISOString(), ...windows })}`);
// Only the field names, to see what a new version of Claude Code sends.
else if (events.length) console.log(`No limit windows; fields: ${[...new Set(events.flatMap((e) => Object.keys(e)))].join(', ')}`);
