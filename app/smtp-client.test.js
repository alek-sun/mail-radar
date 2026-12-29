import assert from 'node:assert/strict';
import test from 'node:test';
import { dataOf, sendMail, testSmtp } from './smtp-client.js';
import { startFakeGmail } from './tools/fake-mail-server.mjs';

const anna = { user: 'anna@example.com', password: 'abcdabcdabcdabcd' };
async function start(t) {
  const gmail = await startFakeGmail({ accounts: { [anna.user]: anna.password } });
  t.after(gmail.stop);
  return { gmail, server: { host: '127.0.0.1', port: gmail.smtpPort, plain: true } };
}

test('line ends and dots at line starts', () => {
  assert.equal(dataOf('a\n.b\r\n..c\r.'), 'a\r\n..b\r\n...c\r\n..\r\n.\r\n');
  assert.equal(dataOf('a\r\n'), 'a\r\n.\r\n');
});

test('a letter is sent as written', async t => {
  const { gmail, server } = await start(t);
  await sendMail(server, anna, { from: anna.user, to: ['lena@example.com'], raw: 'Subject: x\r\n\r\n.hidden\r\nПривет' });
  assert.deepEqual(gmail.sent, [{ from: '<anna@example.com> BODY=8BITMIME', to: ['lena@example.com'], raw: 'Subject: x\r\n\r\n..hidden\r\nПривет', user: anna.user }]);
  for (const to of ['lena@example.com>\r\nRCPT TO:<eve@example.com', 'лена@example.com', '']) {
    await assert.rejects(sendMail(server, anna, { from: anna.user, to: [to], raw: 'x' }), { code: 'address' });
  }
  assert.equal(gmail.sent.length, 1);
});

test('a wrong password and a blocked sign-in are told apart, without the password in the error', async t => {
  const { gmail, server } = await start(t);
  await testSmtp(server, anna);
  await assert.rejects(testSmtp(server, { ...anna, password: 'wrongwrongwrongw' }), error => error.code === 'auth' && !error.message.includes('wrongwrong'));
  gmail.smtpRefusal = '534-5.7.14 Please log in via your web browser and\r\n534 5.7.14 try again\r\n';
  await assert.rejects(testSmtp(server, anna), { code: 'blocked' });
  await assert.rejects(testSmtp({ ...server, port: 1 }, anna), { code: 'network' });
});

test('a connection lost after the text went out is not a failed sending, and nothing is sent again', async t => {
  const { gmail, server } = await start(t);
  gmail.dropAfterData = true;
  await assert.rejects(sendMail(server, anna, { from: anna.user, to: ['lena@example.com'], raw: 'Subject: x\r\n\r\nHello' }), { code: 'sent-unknown' });
  assert.equal(gmail.sent.length, 1);
});
