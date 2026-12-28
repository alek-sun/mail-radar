import assert from 'node:assert/strict';
import test from 'node:test';
import { parseResponse } from './imap-client.js';
import { decodeCharset, decodeTransfer, decodeWords, excerpt, parseHeaders, parseStructure, textParts } from './mime.js';

const structure = text => parseStructure(parseResponse([text])[0]);

test('encoded words: character sets, neighbours, a letter cut in two', () => {
  assert.equal(decodeWords('=?UTF-8?B?0J/RgNC40LLQtdGC?= Anna'), 'Привет Anna');
  assert.equal(decodeWords('=?windows-1251?Q?=CF=F0=E8=E2=E5=F2?='), 'Привет');
  assert.equal(decodeWords('=?koi8-r?B?8NLJ18XU?='), 'Привет');
  assert.equal(decodeWords('=?iso-8859-1?Q?Caf=E9_du_Nord?='), 'Café du Nord');
  assert.equal(decodeWords('=?UTF-8?Q?one?=\r\n =?UTF-8?Q?_two?= three'), 'one two three');
  assert.equal(decodeWords('=?UTF-8?B?0J/R?= =?UTF-8?B?gNC40LI=?='), 'Прив');
  assert.equal(decodeWords('=?unknown-set?Q?abc?= 50% =?'), 'abc 50% =?');
});

test('headers: folded lines, raw UTF-8 and latin1 bytes', () => {
  const raw = Buffer.concat([Buffer.from('From: "=?UTF-8?B?0JvQtdC90LA=?=" <lena@example.com>\r\nSubject: one\r\n two\r\nX-Raw: Встреча\r\n')]);
  assert.deepEqual(parseHeaders(raw), [
    { name: 'From', value: '"Лена" <lena@example.com>' }, { name: 'Subject', value: 'one two' }, { name: 'X-Raw', value: 'Встреча' }
  ]);
  assert.deepEqual(parseHeaders(Buffer.from('Subject: Café\r\n\r\n', 'latin1')), [{ name: 'Subject', value: 'Café' }]);
});

test('transfer encodings, also of a part cut by a limit', () => {
  assert.equal(decodeTransfer(Buffer.from('0J/RgNC4\r\n0LLQtdGC'), 'BASE64').toString(), 'Привет');
  assert.equal(decodeTransfer(Buffer.from('0J/RgNC40'), 'base64').toString(), 'При');
  assert.equal(decodeCharset(decodeTransfer(Buffer.from('=CF=F0=E8=\r\n=E2=E5=F2 = x'), 'quoted-printable'), 'windows-1251'), 'Привет = x');
  assert.equal(decodeTransfer(Buffer.from('abc=C'), 'quoted-printable').toString(), 'abc');
  assert.equal(decodeTransfer(Buffer.from('as is'), '7BIT').toString(), 'as is');
  assert.equal(decodeCharset(Buffer.from('ok'), 'no-such-set'), 'ok');
});

test('structure: sections, attachments and their names', () => {
  const single = structure('("TEXT" "HTML" ("CHARSET" "koi8-r") NIL NIL "QUOTED-PRINTABLE" 120 4 NIL NIL NIL)');
  assert.deepEqual([single.mimeType, single.section, single.charset, single.encoding, single.body], ['text/html', '1', 'koi8-r', 'quoted-printable', { size: 120 }]);

  const mixed = structure('((("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "7BIT" 10 1 NIL NIL NIL)("TEXT" "HTML" ("CHARSET" "UTF-8") NIL NIL "7BIT" 20 1 NIL NIL NIL) "ALTERNATIVE" ("BOUNDARY" "x") NIL NIL)'
    + '("APPLICATION" "PDF" ("NAME" "=?UTF-8?B?0KHRh9GR0YIucGRm?=") NIL NIL "BASE64" 7800 NIL ("ATTACHMENT" ("FILENAME*" "UTF-8\'\'%D0%A1%D1%87%D1%91%D1%82.pdf")) NIL)'
    + '("IMAGE" "PNG" ("NAME" "logo.png") "<logo@x>" NIL "BASE64" 780 NIL ("INLINE" ("FILENAME*0*" "UTF-8\'\'lo%67" "FILENAME*1" "o.png")) NIL)'
    + '("TEXT" "PLAIN" ("NAME" "notes.txt") NIL NIL "7BIT" 5 1 NIL ("ATTACHMENT" ("FILENAME" "notes.txt")) NIL)'
    + '("MESSAGE" "RFC822" NIL NIL NIL "7BIT" 900 ("date" "subject" NIL NIL NIL NIL NIL NIL NIL "<id>") ("TEXT" "PLAIN" NIL NIL NIL "7BIT" 5 1) 20 NIL ("ATTACHMENT" NIL) NIL) "MIXED" ("BOUNDARY" "y") NIL NIL)');
  assert.equal(mixed.mimeType, 'multipart/mixed');
  assert.deepEqual(textParts(mixed).map(part => [part.mimeType, part.section]), [['text/plain', '1.1'], ['text/html', '1.2']]);
  assert.deepEqual(mixed.parts.slice(1).map(part => [part.filename, part.body.attachmentId, part.body.size]), [['Счёт.pdf', '2', 5700], ['logo.png', '3', 570], ['notes.txt', '4', 5], ['message.eml', '5', 900]]);
  assert.deepEqual(mixed.parts[2].headers, [{ name: 'Content-Disposition', value: 'inline' }, { name: 'Content-ID', value: '<logo@x>' }]);
});

test('the excerpt: one line of text, no styles, also from a cut page', () => {
  assert.equal(excerpt('Your code:\r\n  482913\r\n'), 'Your code: 482913');
  assert.equal(excerpt('<html><head><style>p{color:red}</style></head><body><p>Caf&eacute; &amp; &#8364;5</p><!-- x --><a href="https://x', { html: true }), 'Caf&eacute; & €5');
  assert.equal(excerpt('<p>Hi</p><style>.a{', { html: true }), 'Hi');
  assert.equal(excerpt(`Sale‌­ ${'x'.repeat(400)}`).length, 200);
});
