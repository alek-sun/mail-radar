import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';
import { ImapConnection, Reader, imapString, mailServers, parseResponse, quote, signInCause } from './imap-client.js';

test('only a test server on this computer can replace Gmail', () => {
  const gmail = { imap: { host: 'imap.gmail.com', port: 993 }, smtp: { host: 'smtp.gmail.com', port: 465 } };
  for (const setting of [undefined, '', 'evil.example:1:2', '127.0.0.1', '127.0.0.1:1:2.evil.example', '10.0.0.1:1:2', 'x127.0.0.1:1:2']) assert.deepEqual(mailServers(setting), gmail, setting);
  assert.deepEqual(mailServers('127.0.0.1:1430:4650').imap, { host: '127.0.0.1', port: 1430, plain: true });
});

test('responses are read in packets of any size, with literals inside', () => {
  const stream = Buffer.concat([
    Buffer.from('* 1 FETCH (X-GM-MSGID 18446744073709551615 X-GM-LABELS ("\\\\Inbox" "a \\"b\\"") BODY[HEADER.FIELDS (FROM TO)] {13}\r\n'),
    Buffer.from('a)\r\nПри {9}', 'utf8'), Buffer.from(' BODY[1]<0> {0}\r\n NIL "")\r\n* OK [X] fine\r\n')
  ]);
  const wanted = [['*', '1', 'FETCH', ['X-GM-MSGID', '18446744073709551615', 'X-GM-LABELS', ['\\Inbox', 'a "b"'], 'BODY[HEADER.FIELDS (FROM TO)]', Buffer.from('a)\r\nПри {', 'utf8')]]];
  const parts = size => {
    const found = [];
    const reader = new Reader(pieces => found.push(parseResponse(pieces)));
    for (let at = 0; at < stream.length; at += size) reader.push(stream.subarray(at, at + size));
    return found;
  };
  const whole = parts(stream.length);
  assert.equal(whole.length, 2);
  assert.deepEqual(whole[0][3].slice(0, 5), wanted[0][3].slice(0, 5));
  assert.equal(whole[0][3][5].length, 13);
  assert.deepEqual(whole[0][3].slice(-4), ['BODY[1]<0>', Buffer.alloc(0), null, '']);
  for (const size of [1, 2, 7, 50]) assert.deepEqual(parts(size), whole, `packets of ${size}`);
  assert.throws(() => new Reader(() => {}).push(Buffer.from('* 1 FETCH (BODY[] {999999999999}\r\n')), { code: 'protocol' });
});

test('texts are quoted, or sent as literals when a quoted string cannot carry them', () => {
  assert.equal(quote('a "b" \\'), '"a \\"b\\" \\\\"');
  assert.throws(() => quote('a\r\nR2 LOGOUT'), { code: 'protocol' });
  assert.deepEqual(imapString('тест'), { literal: Buffer.from('тест') });
});

test('the cause of a refused sign-in', () => {
  assert.equal(signInCause('[AUTHENTICATIONFAILED] Invalid credentials (Failure)'), 'auth');
  assert.equal(signInCause('[ALERT] Application-specific password required: https://support.google.com/accounts/answer/185833 (Failure)'), 'auth');
  assert.equal(signInCause('535 5.7.8 Username and Password not accepted.'), 'auth');
  assert.equal(signInCause('[ALERT] Your account is not enabled for IMAP use. (Failure)'), 'imap-off');
  assert.equal(signInCause('[ALERT] Please log in via your web browser: https://support.google.com/mail/accounts/answer/78754 (Failure)'), 'blocked');
  assert.equal(signInCause('[ALERT] Too many simultaneous connections. (Failure)'), 'refused');
});

// A server that answers every line through `answer(tag, line, socket)`.
async function serve(t, answer) {
  const server = net.createServer(socket => {
    socket.on('error', () => {});
    socket.write('* OK ready\r\n');
    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk;
      for (let end; (end = buffer.indexOf('\r\n')) >= 0; buffer = buffer.slice(end + 2)) { const line = buffer.slice(0, end); answer(line.split(' ')[0], line, socket); }
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { host: '127.0.0.1', port: server.address().port, plain: true };
}

test('commands go one at a time, and the dangerous ones never leave', async t => {
  const lines = [];
  const server = await serve(t, (tag, line, socket) => { lines.push(line); setTimeout(() => socket.write(`${tag} OK\r\n`), 5); });
  const connection = new ImapConnection(server);
  await connection.start('anna@example.com', 'secret "x"');
  assert.equal(lines[0], 'R1 LOGIN "anna@example.com" "secret \\"x\\""');
  await Promise.all([connection.command('UID SEARCH', 'ALL'), connection.command('UID SEARCH', 'UNSEEN')]);
  assert.deepEqual(lines.slice(2), ['R3 UID SEARCH ALL', 'R4 UID SEARCH UNSEEN']);
  for (const [name, ...args] of [['EXPUNGE'], ['UID EXPUNGE', '1'], ['CLOSE'], ['APPEND', 'x'], ['DELETE', 'x'], ['UID STORE', '1', '+FLAGS', '(\\Deleted)'], ['UID SEARCH', 'ALL\r\nR9 EXPUNGE']]) {
    await assert.rejects(connection.command(name, ...args), { code: 'protocol' }, name);
  }
  assert.equal(lines.length, 4);
  connection.close();
});

test('a lost connection, a silent server and no server are network errors', async t => {
  const broken = new ImapConnection(await serve(t, (tag, line, socket) => /LOGIN|CAPABILITY/.test(line) ? socket.write(`${tag} OK\r\n`) : socket.destroy()));
  await broken.start('a', 'b');
  await assert.rejects(broken.command('UID SEARCH', 'ALL'), { code: 'network' });
  await assert.rejects(broken.command('UID SEARCH', 'ALL'), { code: 'network' });
  const silent = new ImapConnection(await serve(t, () => {}), { timeoutMs: 50 });
  await assert.rejects(silent.start('a', 'b'), { code: 'network' });
  await assert.rejects(new ImapConnection({ host: '127.0.0.1', port: 1, plain: true }).start('a', 'b'), { code: 'network' });
});
