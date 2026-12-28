// A small IMAP client for gmail-imap.js: one connection, one command at a time. Only the commands below can be sent, so
// nothing is ever deleted for good: there is no EXPUNGE, no \Deleted flag and no APPEND. Errors carry a `code`; the texts
// for people are in server.js.
import net from 'node:net';
import tls from 'node:tls';

const allowed = /^(?:CAPABILITY|LOGIN|LIST|SELECT|LOGOUT|UID (?:SEARCH|FETCH|STORE|MOVE))$/;
const maxLiteral = 80 * 1024 * 1024; // more than Gmail's largest letter
const maxLine = 4 * 1024 * 1024;

export const mailError = (code, message = code) => Object.assign(new Error(message), { code });

// The servers of Gmail. `MAIL_TEST_SERVER=127.0.0.1:<imap>:<smtp>` is for the tests: this computer only, without TLS.
export function mailServers(setting = process.env.MAIL_TEST_SERVER) {
  const [, imap, smtp] = /^127\.0\.0\.1:(\d{1,5}):(\d{1,5})$/.exec(setting || '') || [];
  if (imap) return { imap: { host: '127.0.0.1', port: Number(imap), plain: true }, smtp: { host: '127.0.0.1', port: Number(smtp), plain: true } };
  return { imap: { host: 'imap.gmail.com', port: 993 }, smtp: { host: 'smtp.gmail.com', port: 465 } };
}
export const openSocket = ({ host, port, plain }) => plain && host === '127.0.0.1' ? net.connect({ host, port, noDelay: true }) : tls.connect({ host, port, servername: host, noDelay: true });
// Codes of Node are in capitals (ECONNRESET, CERT_HAS_EXPIRED): all of them mean no usable connection.
export const networkError = error => /^[a-z]/.test(error?.code || '') ? error : mailError('network', error?.message || 'connection closed');

// A text as an IMAP string; anything a quoted string cannot carry is refused here and goes as a literal instead.
const quotable = text => /^[\x20-\x7e]*$/.test(text);
export const quote = text => {
  if (!quotable(text)) throw mailError('protocol', 'not a quoted string');
  return `"${text.replace(/["\\]/g, '\\$&')}"`;
};
// An argument for command(): quoted when possible, a literal otherwise.
export const imapString = text => quotable(text) ? quote(text) : { literal: Buffer.from(text) };

// The words of one response: strings, null for NIL, arrays for lists, Buffers for literals. Numbers stay strings: Gmail's
// message ids do not fit into a JavaScript number. `pieces`: text and literals in turn.
export function parseResponse(pieces) {
  const root = [];
  const stack = [root];
  const put = value => stack.at(-1).push(value);
  for (const piece of pieces) {
    if (Buffer.isBuffer(piece)) { put(piece); continue; }
    let at = 0;
    while (at < piece.length) {
      const char = piece[at];
      if (char === ' ') at++;
      else if (char === '(') { const list = []; put(list); stack.push(list); at++; }
      else if (char === ')') { if (stack.length > 1) stack.pop(); at++; }
      else if (char === '"') {
        let text = '';
        for (at++; at < piece.length && piece[at] !== '"'; at++) { if (piece[at] === '\\') at++; text += piece[at] ?? ''; }
        at++;
        // Bytes above ASCII came in as latin1 (see Reader).
        put(/[\x80-\xff]/.test(text) ? Buffer.from(text, 'latin1') : text);
      } else {
        // BODY[HEADER.FIELDS (FROM TO)]<0> is one word.
        let end = at;
        for (let depth = 0; end < piece.length; end++) {
          if (piece[end] === '[') depth++;
          else if (piece[end] === ']') depth = Math.max(0, depth - 1);
          else if (!depth && /[ ()"]/.test(piece[end])) break;
        }
        const word = piece.slice(at, end);
        put(word.toUpperCase() === 'NIL' ? null : word);
        at = end;
      }
    }
  }
  return root;
}

// Cuts the stream into responses: a line, and after «{123}» that many bytes and the rest of the line.
export class Reader {
  constructor(onResponse) { this.onResponse = onResponse; this.chunks = []; this.size = 0; this.pieces = []; this.literal = -1; }
  push(chunk) {
    this.chunks.push(chunk);
    this.size += chunk.length;
    // A long literal is waited for without joining the chunks again and again.
    while (this.size && this.size >= this.literal) {
      const data = this.chunks.length > 1 ? Buffer.concat(this.chunks) : this.chunks[0];
      let used;
      if (this.literal >= 0) {
        used = this.literal;
        this.pieces.push(Buffer.from(data.subarray(0, used)));
        this.literal = -1;
      } else {
        const end = data.indexOf('\r\n');
        if (end < 0) {
          if (data.length > maxLine) throw mailError('protocol', 'line too long');
          this.chunks = [data];
          return;
        }
        const line = data.subarray(0, end).toString('latin1');
        used = end + 2;
        const [mark, length] = /\{(\d+)\}$/.exec(line) || [];
        if (mark) {
          if (Number(length) > maxLiteral) throw mailError('protocol', 'literal too long');
          this.pieces.push(line.slice(0, -mark.length));
          this.literal = Number(length);
        } else {
          const pieces = [...this.pieces, line];
          this.pieces = [];
          this.onResponse(pieces);
        }
      }
      this.chunks = used < data.length ? [data.subarray(used)] : [];
      this.size = data.length - used;
      if (this.literal === 0) { this.pieces.push(Buffer.alloc(0)); this.literal = -1; }
    }
  }
}

export class ImapConnection {
  constructor(server, { timeoutMs = 60_000, connect = openSocket } = {}) {
    Object.assign(this, { server, timeoutMs, connect, open: false, selected: '', capabilities: new Set(), counter: 0, current: null });
    this.queue = Promise.resolve();
  }

  async start(user, password) {
    const greeting = this.wait('', Math.min(this.timeoutMs, 20_000));
    this.socket = this.connect(this.server);
    const reader = new Reader(pieces => this.receive(pieces));
    // Every chunk moves the deadline: a large attachment is not a lost connection.
    this.socket.on('data', chunk => { this.current?.timer.refresh(); try { reader.push(chunk); } catch (error) { this.fail(error); } });
    this.socket.on('error', error => this.fail(error));
    this.socket.on('close', () => this.fail(mailError('network', 'connection closed')));
    await greeting;
    this.open = true;
    try { await this.command('LOGIN', quote(user), quote(password)); }
    catch (error) { this.close(); throw error.code === 'no' ? mailError(signInCause(error.message), error.message) : error; }
    const { lines } = await this.command('CAPABILITY');
    for (const line of lines) if (line[1] === 'CAPABILITY') this.capabilities = new Set(line.slice(2).map(String));
  }

  // The answer to the command in flight; `tag` is '' for the greeting.
  wait(tag, timeoutMs = this.timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(mailError('network', 'timeout')), timeoutMs);
      this.current = { tag, lines: [], timer, more: null, resolve, reject };
    });
  }
  finish(action, value) {
    const { current } = this;
    if (!current) return;
    clearTimeout(current.timer);
    this.current = null;
    current[action](value);
  }

  receive(pieces) {
    const { current } = this;
    const first = pieces[0];
    if (!current) return; // e.g. BYE of an idle connection: the socket closes next
    if (!Buffer.isBuffer(first) && first.startsWith('+')) { current.more?.(); return; }
    if (!Buffer.isBuffer(first) && first.startsWith('* ')) {
      if (!current.tag) return /^\* OK\b/i.test(first) ? this.finish('resolve') : this.fail(mailError('refused', first.slice(2)));
      const status = /^\* (OK|NO|BAD|BYE)\b *(.*)$/i.exec(first);
      if (status) { current.lines.push(['*', status[1].toUpperCase(), status[2]]); return; }
      current.lines.push(parseResponse(pieces));
      return;
    }
    const [, tag, status, text] = /^(\S+) (OK|NO|BAD)\b *(.*)$/is.exec(first) || [];
    if (!tag || tag !== current.tag) return;
    if (status.toUpperCase() === 'OK') this.finish('resolve', { lines: current.lines, text });
    else this.finish('reject', mailError(status.toLowerCase() === 'no' ? 'no' : 'protocol', text));
  }

  // Sends one of the allowed commands, after those before it. Arguments: text as it goes out, or { literal: Buffer }.
  command(name, ...args) {
    const line = args.filter(arg => typeof arg === 'string').join(' ');
    if (!allowed.test(name) || /[\r\n\0]/.test(line) || /\\Deleted/i.test(line)) return Promise.reject(mailError('protocol', `not allowed: ${name}`));
    const run = this.queue.then(() => this.run(name, args));
    this.queue = run.catch(() => {});
    return run;
  }
  async run(name, args) {
    if (!this.open) throw mailError('network', 'connection closed');
    const tag = `R${++this.counter}`;
    const answer = this.wait(tag);
    answer.catch(() => {});
    let text = `${tag} ${name}`;
    for (const arg of args) {
      if (typeof arg === 'string') { text += ` ${arg}`; continue; }
      const { current } = this;
      const ready = new Promise(resolve => { if (current) current.more = resolve; });
      this.socket.write(`${text} {${arg.literal.length}}\r\n`);
      // The server may refuse the command instead of asking for the literal.
      await Promise.race([ready, answer]);
      if (this.current !== current) return answer;
      this.socket.write(arg.literal);
      text = '';
    }
    this.socket.write(`${text}\r\n`);
    return answer;
  }

  async select(mailbox) {
    if (this.selected === mailbox) return;
    this.selected = '';
    await this.command('SELECT', quote(mailbox));
    this.selected = mailbox;
  }

  fail(error) {
    this.open = false;
    this.finish('reject', networkError(error));
    this.socket?.destroy();
  }
  close() {
    if (this.open) try { this.socket.write(`R${++this.counter} LOGOUT\r\n`); } catch { }
    this.open = false;
    this.finish('reject', mailError('network', 'connection closed'));
    this.socket?.end();
    setTimeout(() => this.socket?.destroy(), 1_000).unref();
  }
}

// Why Google refused the sign-in, from the text of its answer.
export function signInCause(text) {
  if (/not enabled for IMAP|IMAP (?:access )?is (?:disabled|turned off)/i.test(text)) return 'imap-off';
  if (/web ?login|WEBALERT|web browser|blocked|administrator|suspicious|not allowed|policy/i.test(text)) return 'blocked';
  if (/AUTHENTICATIONFAILED|invalid credentials|application-specific|username and password not accepted/i.test(text)) return 'auth';
  return 'refused'; // too many connections, a temporary failure
}
