// The address, method and body of every request to the Gmail API, and what is tried again.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmailApi } from './gmail-api.js';

function fakeFetch(t, answers = []) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, { method = 'GET', headers, body } = {}) => {
    assert.equal(headers.Authorization, 'Bearer token-1');
    if (body) assert.equal(headers['Content-Type'], 'application/json');
    calls.push([method, decodeURIComponent(url.replace('https://gmail.googleapis.com/gmail/v1/users/me/', '').replaceAll('+', ' ')), ...(body ? [JSON.parse(body)] : [])]);
    const { status = 200, data = {} } = answers.shift() || {};
    return new Response(typeof data === 'string' ? data : JSON.stringify(data), { status });
  });
  return calls;
}

test('every operation sends the request it always sent', async t => {
  const calls = fakeFetch(t, [{}, { data: { messages: [{ id: 'a' }], nextPageToken: 'n' } }, {}, {}, {}, { data: { threadId: 't1' } }]);
  const mail = createGmailApi('token-1');
  await mail.profile();
  assert.deepEqual(await mail.list({ q: 'is:unread newer_than:7d', maxResults: 500, pageToken: '' }), { messages: [{ id: 'a' }], nextPageToken: 'n' });
  await mail.list({ q: 'in:sent after:5', maxResults: 500, fields: 'messages(threadId),nextPageToken', pageToken: 'n' });
  await mail.message('a/1', ['From', 'To']);
  await mail.full('a1');
  assert.equal(await mail.threadId('a1'), 't1');
  await mail.thread('t1', ['From']);
  await mail.modify(['a1', 'a2'], { removeLabelIds: ['INBOX'] });
  await mail.modify('a1', { addLabelIds: ['UNREAD'] });
  await mail.trash('a1');
  await mail.untrash('a1');
  await mail.attachment('a1', 'x_-1');
  await mail.send({ raw: 'To: лена', threadId: 't1' });
  await mail.send({ raw: 'x' });
  assert.deepEqual(calls, [
    ['GET', 'profile'],
    ['GET', 'messages?q=is:unread newer_than:7d&maxResults=500'],
    ['GET', 'messages?q=in:sent after:5&maxResults=500&fields=messages(threadId),nextPageToken&pageToken=n'],
    ['GET', 'messages/a/1?format=metadata&metadataHeaders=From&metadataHeaders=To'],
    ['GET', 'messages/a1?format=full'],
    ['GET', 'messages/a1?format=minimal&fields=threadId'],
    ['GET', 'threads/t1?format=metadata&fields=messages(id,labelIds,internalDate,payload(headers))&metadataHeaders=From'],
    ['POST', 'messages/batchModify', { ids: ['a1', 'a2'], removeLabelIds: ['INBOX'] }],
    ['POST', 'messages/a1/modify', { addLabelIds: ['UNREAD'] }],
    ['POST', 'messages/a1/trash'],
    ['POST', 'messages/a1/untrash'],
    ['GET', 'messages/a1/attachments/x_-1'],
    ['POST', 'messages/send', { raw: Buffer.from('To: лена').toString('base64url'), threadId: 't1' }],
    ['POST', 'messages/send', { raw: 'eA' }]
  ]);
});

test('busy answers are tried again with growing pauses, other errors are not', async t => {
  const pauses = [];
  const mail = createGmailApi('token-1', { failed: status => `failed ${status}`, pause: async ms => { pauses.push(Math.floor(ms / 1000)); } });
  const limit = { status: 403, data: { error: { message: 'User rate limit exceeded.' } } };
  let calls = fakeFetch(t, [{ status: 429 }, { status: 503, data: 'oops' }, limit, { data: { emailAddress: 'anna@example.com' } }]);
  assert.deepEqual(await mail.profile(), { emailAddress: 'anna@example.com' });
  assert.deepEqual([calls.length, pauses], [4, [1, 2, 4]]);
  t.mock.restoreAll();
  calls = fakeFetch(t, Array.from({ length: 9 }, () => ({ status: 500 })));
  await assert.rejects(mail.profile(), { message: 'failed 500', notFound: false });
  assert.equal(calls.length, 6);
  t.mock.restoreAll();
  calls = fakeFetch(t, [{ status: 404, data: { error: { message: 'Requested entity was not found.' } } }, { status: 403, data: { error: { message: 'Insufficient Permission' } } }]);
  await assert.rejects(mail.full('gone'), { message: 'Requested entity was not found.', notFound: true });
  await assert.rejects(mail.trash('a'), { message: 'Insufficient Permission' });
  assert.equal(calls.length, 2);
});
