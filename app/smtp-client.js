// Sends one letter through Gmail's SMTP server (gmail-imap.js), or only signs in to test a password. Nothing here is
// repeated by itself: once the text has gone out and the connection breaks, the letter may have been sent already.
import { mailError, networkError, openSocket, signInCause } from './imap-client.js';

const isAddress = value => /^[\x21-\x7e]+@[\x21-\x7e]+$/.test(value) && !/[<>]/.test(value);

// The letter on the wire: CRLF line ends, a dot at the start of a line doubled, the closing dot.
export function dataOf(raw) {
  const text = raw.replace(/\r\n|\r|\n/g, '\r\n').replace(/^\./gm, '..');
  return `${text}${text.endsWith('\r\n') ? '' : '\r\n'}.\r\n`;
}

async function session(server, { user, password, timeoutMs = 60_000, connect = openSocket }, action) {
  const socket = connect(server);
  let buffer = '';
  let waiting = null;
  let broken = null;
  const replies = [];
  const settle = () => {
    if (!waiting || (!replies.length && !broken)) return;
    const { resolve, reject, timer } = waiting;
    waiting = null;
    clearTimeout(timer);
    if (replies.length) resolve(replies.shift()); else reject(broken);
  };
  const fail = error => { broken ??= networkError(error); settle(); socket.destroy(); };
  socket.on('error', fail);
  socket.on('close', () => fail(mailError('network', 'connection closed')));
  socket.on('data', chunk => {
    buffer += chunk.toString('latin1');
    // «250-…» lines go on, «250 …» ends the reply.
    for (let match; (match = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\r?\n/.exec(buffer)); buffer = buffer.slice(match[0].length)) replies.push({ code: Number(match[1]), text: match[0].trim() });
    if (buffer.length > 100_000) fail(mailError('protocol', 'reply too long'));
    settle();
  });
  const reply = () => new Promise((resolve, reject) => {
    waiting = { resolve, reject, timer: setTimeout(() => fail(mailError('network', 'timeout')), timeoutMs) };
    settle();
  });
  const expect = async (wanted, code) => {
    const answer = await reply();
    if (Math.floor(answer.code / 100) !== wanted) throw mailError(typeof code === 'function' ? code(answer.text) : code, answer.text);
    return answer;
  };
  const send = (line, wanted, code = 'refused') => { socket.write(`${line}\r\n`); return expect(wanted, code); };
  try {
    await expect(2, 'refused');
    const { text } = await send('EHLO localhost', 2);
    await send(`AUTH PLAIN ${Buffer.from(`\0${user}\0${password}`).toString('base64')}`, 2, signInCause);
    const result = await action({ socket, send, expect, extensions: text });
    socket.write('QUIT\r\n');
    return result;
  } finally {
    socket.end();
    setTimeout(() => socket.destroy(), 1_000).unref();
  }
}

export const testSmtp = (server, account) => session(server, account, () => true);

export async function sendMail(server, account, { from, to, raw }) {
  if (!isAddress(from) || !to.length || !to.every(isAddress)) throw mailError('address');
  return session(server, account, async ({ socket, send, expect, extensions }) => {
    const wide = /[^\x00-\x7f]/.test(raw) && /8BITMIME/i.test(extensions);
    await send(`MAIL FROM:<${from}>${wide ? ' BODY=8BITMIME' : ''}`, 2);
    for (const address of to) await send(`RCPT TO:<${address}>`, 2, 'address');
    await send('DATA', 3);
    socket.write(dataOf(raw));
    // From here on a lost connection says nothing about the letter.
    try { await expect(2, 'refused'); }
    catch (error) { throw error.code === 'network' ? mailError('sent-unknown', error.message) : error; }
    return true;
  });
}
