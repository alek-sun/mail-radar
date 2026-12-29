// The operations of gmail-api.js over IMAP, against the pretend Gmail of tools/fake-mail-server.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmailImap, toApiId, toImapId } from './gmail-imap.js';
import { mailServers } from './imap-client.js';
import { answeredInThread } from './mail-helpers.js';
import { plainLetter, startFakeGmail } from './tools/fake-mail-server.mjs';

const address = 'anna@example.com';
const password = 'abcdabcdabcdabcd';
// Near the end of 64 bits: a JavaScript number would round them.
const big = 1844674407370955100n;
const msgid = index => String(big + BigInt(index));
const id = index => toApiId(msgid(index));

async function start(t, letters = [], options = {}) {
  const gmail = await startFakeGmail({ accounts: { [address]: password }, letters });
  const mail = createGmailImap({ address, password, servers: mailServers(gmail.setting), retryMs: 5, ...options });
  t.after(() => { mail.close(); gmail.stop(); });
  return { gmail, mail };
}

test('ids are the same numbers as in the API, without rounding', () => {
  assert.equal(toApiId('1278455344230334865'), '11bdfc5cae0c8191');
  assert.equal(toImapId(id(7)), msgid(7));
  assert.notEqual(id(7), id(8));
  assert.throws(() => toImapId('1 OR ALL'), { code: 'not-found' });
});

test('a search gives pages of letters, the newest first', async t => {
  const { gmail, mail } = await start(t, [0, 1, 2, 3, 4].map(index => plainLetter({ msgid: msgid(index), thrid: msgid(index % 2) })));
  gmail.packet = 9;
  const first = await mail.list({ q: 'newer_than:7d', maxResults: 2, pageToken: '' });
  assert.deepEqual(first.messages, [{ id: id(4), threadId: id(0) }, { id: id(3), threadId: id(1) }]);
  // A letter that comes between the pages moves nothing.
  gmail.add(plainLetter({ msgid: msgid(9) }));
  const second = await mail.list({ q: 'newer_than:7d', maxResults: 2, pageToken: first.nextPageToken });
  assert.deepEqual(second.messages.map(item => item.id), [id(2), id(1)]);
  assert.equal((await mail.list({ q: 'newer_than:7d', maxResults: 2, pageToken: second.nextPageToken })).nextPageToken, undefined);
  gmail.find(msgid(1)).seen = true;
  assert.equal((await mail.list({ q: 'is:unread newer_than:7d', maxResults: 500 })).messages.length, 5);
});

test('Cyrillic goes into a search as UTF-8', async t => {
  const own = plainLetter({ msgid: msgid(1), from: address, subject: '[Mail Radar тест] Привет', labels: ['\\Sent', '\\Inbox'] });
  const { mail } = await start(t, [own, plainLetter({ msgid: msgid(2), labels: ['\\Sent'] })]);
  const { messages } = await mail.list({ q: `(-in:sent OR (in:sent to:${address} subject:"Mail Radar тест")) newer_than:7d`, maxResults: 100 });
  assert.deepEqual(messages.map(item => item.id), [id(1)]);
  const letter = await mail.message(id(1), ['From', 'Subject']);
  assert.ok(letter.labelIds.includes('SENT'));
  assert.equal(letter.payload.headers.find(item => item.name === 'Subject').value, '[Mail Radar тест] Привет');
});

test('one letter: labels, date, excerpt, «Промоакции»; reading it does not mark it', async t => {
  const date = new Date(Math.floor(Date.now() / 1000) * 1000 - 5 * 86_400_000);
  const { gmail, mail } = await start(t, [plainLetter({ msgid: msgid(1), text: 'Ваш код:\n482913', headers: 'List-Unsubscribe: <https://example.com/u>\r\nX-Other: no\r\n', date, promo: true }), plainLetter({ msgid: msgid(2) })]);
  const letter = await mail.message(id(1), ['From', 'List-Unsubscribe']);
  assert.deepEqual(letter.payload.headers, [{ name: 'From', value: 'Lena <lena@example.com>' }, { name: 'List-Unsubscribe', value: '<https://example.com/u>' }]);
  assert.deepEqual([letter.id, letter.threadId, letter.snippet, Number(letter.internalDate), letter.payload.mimeType], [id(1), id(1), 'Ваш код: 482913', date.getTime(), 'text/plain']);
  assert.deepEqual(letter.labelIds, ['INBOX', 'UNREAD', 'CATEGORY_PROMOTIONS']);
  assert.ok(!(await mail.message(id(2), ['From'])).labelIds.includes('CATEGORY_PROMOTIONS'));
  const full = await mail.full(id(1));
  assert.equal(Buffer.from(full.payload.body.data, 'base64url').toString(), 'Ваш код:\n482913');
  assert.equal(gmail.find(msgid(1)).seen, false);
  assert.ok(gmail.commands.filter(line => /BODY(?!STRUCTURE)/.test(line)).every(line => /BODY\.PEEK\[/.test(line) && !/BODY\[/.test(line)));
});

test('attachments are listed, not downloaded, until one is opened', async t => {
  const file = Buffer.from('%PDF-1.7 pretend');
  const letter = {
    ...plainLetter({ msgid: msgid(1) }),
    structure: '(("TEXT" "PLAIN" ("CHARSET" "windows-1251") NIL NIL "QUOTED-PRINTABLE" 18 1 NIL NIL NIL)("APPLICATION" "PDF" ("NAME" "bill.pdf") NIL NIL "BASE64" 24 NIL ("ATTACHMENT" ("FILENAME" "bill.pdf")) NIL) "MIXED" ("BOUNDARY" "x") NIL NIL)',
    parts: { 1: '=CF=F0=E8=E2=E5=F2', 2: file.toString('base64') }
  };
  const { gmail, mail } = await start(t, [letter]);
  const { payload } = await mail.full(id(1));
  assert.equal(Buffer.from(payload.parts[0].body.data, 'base64url').toString(), 'Привет');
  assert.deepEqual([payload.parts[1].filename, payload.parts[1].body.attachmentId, payload.parts[1].body.data], ['bill.pdf', '2', undefined]);
  assert.ok(!gmail.commands.some(line => line.includes('PEEK[2]')));
  assert.equal(Buffer.from((await mail.attachment(id(1), '2')).data, 'base64url').toString(), file.toString());
  await assert.rejects(mail.attachment(id(1), '1] BODY[2'), { code: 'not-found' });
  await assert.rejects(mail.attachment(id(1), '5'), { code: 'not-found' });
});

test('read state and archive, 36 letters at once', async t => {
  const ids = Array.from({ length: 36 }, (_, index) => id(index));
  const { gmail, mail } = await start(t, ids.map((_, index) => plainLetter({ msgid: msgid(index), labels: ['\\Inbox', 'Work'] })));
  await mail.modify(ids, { removeLabelIds: ['INBOX'] });
  assert.ok(gmail.letters.every(letter => letter.labels.join() === 'Work' && !letter.seen));
  await mail.modify(ids, { addLabelIds: ['INBOX'] });
  assert.ok(gmail.letters.every(letter => letter.labels.join() === 'Work,\\Inbox'));
  await mail.modify(ids[3], { removeLabelIds: ['UNREAD'] });
  assert.deepEqual(gmail.letters.filter(letter => letter.seen).map(letter => letter.msgid), [msgid(3)]);
  await mail.modify(ids[3], { addLabelIds: ['UNREAD'] });
  assert.equal(gmail.find(msgid(3)).seen, false);
  // Gone for good meanwhile: passed over in a batch, an error on its own.
  gmail.letters.splice(5, 1);
  await mail.modify(ids, { removeLabelIds: ['INBOX'] });
  assert.ok(gmail.letters.every(letter => letter.labels.join() === 'Work'));
  await assert.rejects(mail.modify(ids[5], { removeLabelIds: ['UNREAD'] }), { code: 'not-found' });
});

for (const copyUid of [true, false]) test(`Trash and back, ${copyUid ? 'with' : 'without'} the new number in the answer`, async t => {
  const { gmail, mail } = await start(t, [plainLetter({ msgid: msgid(1), labels: ['\\Inbox', '\\Important', 'My "work"'] }), plainLetter({ msgid: msgid(2), labels: ['Work'] })]);
  gmail.copyUid = copyUid;
  const letter = gmail.find(msgid(1));
  const home = letter.folder;
  await mail.trash(id(1));
  assert.equal(letter.folder, '[Gmail]/Trash');
  // The letter can still be read from «Удалённые».
  assert.equal((await mail.full(id(1))).snippet, 'Hello Anna');
  await mail.trash(id(1)); // a repeated request
  await mail.untrash(id(1));
  assert.deepEqual([letter.folder, letter.labels], [home, ['\\Inbox', '\\Important', 'My "work"']]);
  await mail.trash(id(2));
  await mail.untrash(id(2));
  assert.deepEqual(gmail.find(msgid(2)).labels, ['Work']); // it was not in the inbox
  await assert.rejects(mail.trash(id(8)), { code: 'not-found' });
});

test('nothing can delete a letter for good', async t => {
  const { gmail, mail } = await start(t, [plainLetter({ msgid: msgid(1) })]);
  await mail.modify([id(1)], { removeLabelIds: ['INBOX'] });
  await mail.trash(id(1));
  await mail.untrash(id(1));
  await mail.send({ raw: `From: ${address}\r\nTo: lena@example.com\r\nSubject: x\r\n\r\nHi` });
  assert.ok(gmail.commands.length > 5);
  assert.ok(!gmail.commands.some(line => /EXPUNGE|Deleted|APPEND|DELETE|CLOSE/i.test(line)));
  assert.equal(gmail.letters.length, 1);
});

test('the answer in a thread is found', async t => {
  const hour = 3_600_000;
  const { mail } = await start(t, [
    plainLetter({ msgid: msgid(1), date: new Date(Date.now() - 2 * hour) }),
    plainLetter({ msgid: msgid(2), thrid: msgid(1), from: address, to: 'lena@example.com', labels: ['\\Sent'], seen: true, date: new Date(Date.now() - hour) })
  ]);
  assert.equal(await mail.threadId(id(2)), id(1));
  const { messages } = await mail.thread(id(1), ['From', 'To', 'In-Reply-To']);
  assert.deepEqual(messages.map(item => item.id), [id(1), id(2)]);
  assert.equal(answeredInThread(messages, id(1)), true);
  assert.deepEqual((await mail.list({ q: 'in:sent to:lena@example.com', maxResults: 3 })).messages.map(item => item.id), [id(2)]);
});

test('a reply goes to the address in the letter, with a date and an id of its own', async t => {
  const { gmail, mail } = await start(t);
  await mail.send({ raw: `From: ${address}\r\nTo: lena@example.com\r\nSubject: Re: x\r\nIn-Reply-To: <1@example.com>\r\nReferences: <0@example.com> <1@example.com>\r\n\r\nTo: not-this@example.com`, threadId: id(1) });
  const [{ to, raw }] = gmail.sent;
  assert.deepEqual(to, ['lena@example.com']);
  assert.match(raw, /^Date: \w{3}, .* \+0000\r\nMessage-ID: <[\da-f]{32}@example\.com>\r\nFrom: anna@example\.com\r\n/);
  assert.match(raw, /\r\nReferences: <0@example\.com> <1@example\.com>\r\n/);
  assert.equal(gmail.signIns, 0); // sending needs no IMAP
});

test('a connection that Gmail closed is opened again, once', async t => {
  const { gmail, mail } = await start(t, [plainLetter({ msgid: msgid(1) })]);
  await mail.list({ q: 'newer_than:7d', maxResults: 5 });
  gmail.drop();
  assert.equal((await mail.message(id(1), ['From'])).id, id(1));
  assert.equal(gmail.signIns, 2);
  mail.close();
  await assert.rejects(mail.list({ q: 'x', maxResults: 5 }), { code: 'network' });
  assert.equal(gmail.signIns, 2);
});

test('errors pass through `explain`, and a hidden All Mail has its own code', async t => {
  const { gmail, mail } = await start(t, [], { explain: error => Object.assign(new Error('told'), { code: `x-${error.code}` }) });
  gmail.hideAllMail = true;
  await assert.rejects(mail.test(), { code: 'x-no-all-mail', message: 'told' });
  gmail.hideAllMail = false;
  await mail.test();
  gmail.accounts[address] = 'changedchangedch';
  gmail.drop();
  await assert.rejects(mail.list({ q: 'x', maxResults: 5 }), { code: 'x-auth' });
});
