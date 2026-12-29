// A pretend Gmail for the tests: IMAP and SMTP on this computer, letters in memory, no TLS. Behaves as Gmail is
// documented to: All Mail with labels, X-GM-RAW searches, ids of 64 bits, a Trash that a letter moves to.
//   const gmail = await startFakeGmail({ accounts: { 'anna@example.com': 'abcdabcdabcdabcd' } }); env: gmail.setting
import net from 'node:net';
import { Reader, parseResponse } from '../imap-client.js';

const allMail = '[Gmail]/&BBIEQQRP- &BD8EPgRHBEIEMA-'; // a localized name: the folder is found by its flag
const trash = '[Gmail]/Trash';
const listen = handler => new Promise(resolve => {
  const server = net.createServer({ noDelay: true }, handler).listen(0, '127.0.0.1', () => resolve(server));
});
const str = value => Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
const quoted = text => `"${text.replace(/["\\]/g, '\\$&')}"`;

// A letter: { msgid, thrid (decimal), headers, structure, parts: { section: text or Buffer }, labels, seen, date, promo }.
// `headers` is text; `structure` is written as IMAP sends it. Without them a plain text letter is made of from/subject/text.
export function plainLetter({ msgid, thrid = msgid, from = 'Lena <lena@example.com>', to = 'anna@example.com', subject = 'Hello', text = 'Hello Anna', headers = '', labels = ['\\Inbox'], seen = false, date = new Date(), promo = false }) {
  const body = Buffer.from(text).toString('base64');
  const word = /[^\x20-\x7e]/.test(subject) ? `=?UTF-8?B?${Buffer.from(subject).toString('base64')}?=` : subject;
  return {
    msgid: String(msgid), thrid: String(thrid), labels, seen, date, promo,
    headers: `From: ${from}\r\nTo: ${to}\r\nSubject: ${word}\r\nMessage-ID: <${msgid}@example.com>\r\n${headers}`,
    structure: `("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "BASE64" ${body.length} 1 NIL NIL NIL)`,
    parts: { 1: body }
  };
}

export async function startFakeGmail({ accounts = {}, letters = [] } = {}) {
  let nextUid = 100;
  const gmail = {
    accounts, letters: [], commands: [], sent: [], mails: new Map(),
    // Set by a test: how signing in fails, whether All Mail is shown, whether the connection breaks after DATA, bytes per packet.
    imapRefusal: '', smtpRefusal: '', hideAllMail: false, dropAfterData: false, packet: 0, copyUid: true, signIns: 0, sockets: new Set(),
    add(letter, owner = Object.keys(accounts)[0]) { const entry = { ...letter, labels: [...letter.labels], owner, folder: allMail, uid: nextUid++ }; gmail.letters.push(entry); return entry; },
    find: msgid => gmail.letters.find(letter => letter.msgid === String(msgid)),
    // Gmail closes connections whenever it likes.
    drop() { for (const socket of gmail.sockets) socket.destroy(); }
  };
  for (const letter of letters) gmail.add(letter);

  const matches = (letter, query) => {
    const days = Number(/newer_than:(\d+)d/.exec(query)?.[1]) || Infinity;
    const after = Number(/after:(\d+)/.exec(query)?.[1]) || 0;
    const to = /in:sent to:(\S+)/.exec(query)?.[1];
    const isSent = letter.labels.includes('\\Sent');
    if (Date.now() - letter.date > days * 86_400_000 || letter.date / 1000 < after) return false;
    if (/category:promotions/.test(query)) return letter.promo;
    if (/is:unread/.test(query)) return !letter.seen;
    if (/-in:sent/.test(query)) return !isSent || (/Mail Radar тест/.test(query) && /Mail Radar тест/.test(Buffer.from(/B\?([^?]*)/.exec(letter.headers)?.[1] || '', 'base64').toString()));
    if (/in:sent/.test(query)) return isSent && (!to || letter.headers.includes(`To: ${to}`));
    return true;
  };

  const imap = await listen(socket => {
    gmail.sockets.add(socket);
    let user = '';
    let folder = '';
    const write = data => {
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1');
      if (!gmail.packet) return socket.write(bytes);
      for (let at = 0; at < bytes.length; at += gmail.packet) socket.write(bytes.subarray(at, at + gmail.packet));
    };
    const here = () => gmail.letters.filter(letter => letter.owner === user && letter.folder === folder);
    const literal = (name, bytes) => [`${name} {${bytes.length}}\r\n`, bytes];
    function find(words) {
      let found = here();
      const texts = words.map(str);
      if (texts[0] === 'CHARSET') texts.splice(0, 2);
      if (texts[0] === 'X-GM-RAW') found = found.filter(letter => matches(letter, texts[1]));
      else if (texts[0] === 'X-GM-THRID') found = found.filter(letter => letter.thrid === texts[1]);
      else { const ids = texts.filter(text => /^\d+$/.test(text)); found = found.filter(letter => ids.includes(letter.msgid)); }
      return found.map(letter => letter.uid);
    }
    function fetch(letter, items) {
      const out = [`* ${here().indexOf(letter) + 1} FETCH (`];
      const names = [...items.matchAll(/BODY\.PEEK\[[^\]]*\](?:<[\d.]+>)?|[A-Z0-9.-]+/g)].map(match => match[0]);
      names.forEach((name, index) => {
        if (index) out.push(' ');
        if (name === 'UID') out.push(`UID ${letter.uid}`);
        else if (name === 'X-GM-MSGID') out.push(`X-GM-MSGID ${letter.msgid}`);
        else if (name === 'X-GM-THRID') out.push(`X-GM-THRID ${letter.thrid}`);
        else if (name === 'X-GM-LABELS') out.push(`X-GM-LABELS (${letter.labels.map(quoted).join(' ')})`);
        else if (name === 'FLAGS') out.push(`FLAGS (${letter.seen ? '\\Seen' : ''})`);
        else if (name === 'RFC822.SIZE') out.push('RFC822.SIZE 1234');
        else if (name === 'INTERNALDATE') { const [, day, month, year, time] = /(\d\d) (\w{3}) (\d{4}) (\S+)/.exec(letter.date.toUTCString()); out.push(`INTERNALDATE "${day}-${month}-${year} ${time} +0000"`); }
        else if (name === 'BODYSTRUCTURE') out.push(`BODYSTRUCTURE ${letter.structure}`);
        else {
          const [, section, limit] = /^BODY\.PEEK\[([^\]]*)\](?:<0\.(\d+)>)?$/.exec(name);
          if (section.startsWith('HEADER.FIELDS')) {
            const wanted = /\((.*)\)/.exec(section)[1].split(' ');
            const lines = letter.headers.split(/\r\n(?![ \t])/).filter(line => wanted.includes(line.split(':')[0].toUpperCase()));
            out.push(...literal(`BODY[${section}]`, Buffer.from(`${lines.join('\r\n')}\r\n\r\n`)));
          } else {
            const bytes = Buffer.from(letter.parts[section] ?? '', 'latin1');
            out.push(...literal(`BODY[${section}]${limit ? '<0>' : ''}`, limit ? bytes.subarray(0, Number(limit)) : bytes));
          }
        }
      });
      out.push(')\r\n');
      write(Buffer.concat(out.map(piece => Buffer.isBuffer(piece) ? piece : Buffer.from(piece, 'latin1'))));
    }
    const reader = new Reader(pieces => {
      const [tag, name, ...rest] = parseResponse(pieces);
      const command = name === 'UID' ? `UID ${rest.shift()}` : name;
      gmail.commands.push(command === 'LOGIN' ? 'LOGIN' : pieces.map(str).join(''));
      const ok = (text = 'done') => write(`${tag} OK ${text}\r\n`);
      const no = text => write(`${tag} NO ${text}\r\n`);
      if (command === 'LOGIN') {
        gmail.signIns++;
        if (gmail.imapRefusal) return no(gmail.imapRefusal);
        if (!accounts[str(rest[0])] || accounts[str(rest[0])] !== str(rest[1])) return no('[AUTHENTICATIONFAILED] Invalid credentials (Failure)');
        user = str(rest[0]);
        return ok();
      }
      if (command === 'CAPABILITY') { write('* CAPABILITY IMAP4rev1 UNSELECT IDLE NAMESPACE QUOTA ID XLIST CHILDREN X-GM-EXT-1 UIDPLUS MOVE\r\n'); return ok(); }
      if (command === 'LOGOUT') { write('* BYE bye\r\n'); ok(); return socket.end(); }
      if (!user) return no('not signed in');
      if (command === 'LIST') {
        write('* LIST (\\HasNoChildren) "/" "INBOX"\r\n* LIST (\\HasChildren \\Noselect) "/" "[Gmail]"\r\n');
        if (!gmail.hideAllMail) write(`* LIST (\\All \\HasNoChildren) "/" "${allMail}"\r\n`);
        write(`* LIST (\\HasNoChildren \\Trash) "/" "${trash}"\r\n`);
        return ok();
      }
      if (command === 'SELECT') { folder = str(rest[0]); write('* FLAGS (\\Seen)\r\n* OK [UIDVALIDITY 7] UIDs valid.\r\n'); return ok('[READ-WRITE] selected'); }
      if (command === 'UID SEARCH') { write(`* SEARCH ${find(rest).join(' ')}\r\n`); return ok(); }
      const uids = str(rest[0]).split(',').map(Number);
      const chosen = here().filter(letter => uids.includes(letter.uid));
      if (command === 'UID FETCH') { for (const letter of chosen) fetch(letter, pieces.map(str).join('').replace(/^.*?FETCH \S+ /, '')); return ok(); }
      if (command === 'UID STORE') {
        const [, change, values] = rest;
        for (const letter of chosen) {
          if (change.endsWith('FLAGS')) letter.seen = change[0] === '+';
          else letter.labels = change[0] === '+' ? [...new Set([...letter.labels, ...values.map(str)])] : letter.labels.filter(label => !values.map(str).includes(label));
        }
        return ok();
      }
      if (command === 'UID MOVE') {
        const moved = chosen.map(letter => {
          const from = letter.uid;
          letter.folder = str(rest[1]);
          letter.uid = nextUid++;
          // Out of the inbox on the way to the Trash; the way back does not restore anything.
          letter.labels = [];
          return [from, letter.uid];
        });
        if (moved.length && gmail.copyUid) write(`* OK [COPYUID 7 ${moved.map(pair => pair[0]).join(',')} ${moved.map(pair => pair[1]).join(',')}] (Success)\r\n`);
        return ok();
      }
      write(`${tag} BAD unknown command\r\n`);
    });
    socket.on('error', () => {});
    socket.on('close', () => gmail.sockets.delete(socket));
    socket.on('data', chunk => {
      // A literal is asked for before it comes.
      if (/\{\d+\}\r\n$/.test(chunk.toString('latin1'))) write('+ go ahead\r\n');
      reader.push(chunk);
    });
    write('* OK Gimap ready\r\n');
  });

  const smtp = await listen(socket => {
    gmail.sockets.add(socket);
    let buffer = '';
    let letter = null;
    let from = '';
    let to = [];
    socket.on('error', () => {});
    socket.on('close', () => gmail.sockets.delete(socket));
    socket.write('220 smtp ready\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      for (;;) {
        if (letter !== null) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          gmail.sent.push({ from, to, raw: buffer.slice(0, end), user: letter });
          buffer = buffer.slice(end + 5);
          letter = null;
          if (gmail.dropAfterData) return socket.destroy();
          socket.write('250 2.0.0 OK\r\n');
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (/^EHLO/.test(line)) socket.write('250-smtp at your service\r\n250-8BITMIME\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^AUTH PLAIN/.test(line)) {
          const [, user, password] = Buffer.from(line.slice(11), 'base64').toString().split('\0');
          if (gmail.smtpRefusal) socket.write(gmail.smtpRefusal);
          else if (accounts[user] !== password) socket.write('535-5.7.8 Username and Password not accepted. For more information, go to\r\n535 5.7.8 https://support.google.com/mail/?p=BadCredentials\r\n');
          else { gmail.smtpUser = user; socket.write('235 2.7.0 Accepted\r\n'); }
        } else if (/^MAIL FROM:/.test(line)) { from = line.slice(10); to = []; socket.write('250 OK\r\n'); }
        else if (/^RCPT TO:/.test(line)) { to.push(line.slice(9, -1)); socket.write('250 OK\r\n'); }
        else if (line === 'DATA') { letter = gmail.smtpUser; socket.write('354 Go ahead\r\n'); }
        else if (line === 'QUIT') { socket.end('221 bye\r\n'); }
        else socket.write('502 unknown\r\n');
      }
    });
  });

  gmail.imapPort = imap.address().port;
  gmail.smtpPort = smtp.address().port;
  gmail.setting = `127.0.0.1:${gmail.imapPort}:${gmail.smtpPort}`;
  gmail.stop = () => { gmail.drop(); imap.close(); smtp.close(); };
  return gmail;
}
