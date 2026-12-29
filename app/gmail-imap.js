// Gmail with an app password: the operations and answers of gmail-api.js over IMAP and SMTP. Letters keep the ids of the
// API (X-GM-MSGID and X-GM-THRID are the same numbers, written in decimal), so the saved cards fit both ways to connect.
import { randomBytes } from 'node:crypto';
import { ImapConnection, imapString, mailError, mailServers, quote } from './imap-client.js';
import { decodeCharset, decodeTransfer, excerpt, flatParts, parseHeaders, parseStructure, textParts } from './mime.js';
import { sendMail, testSmtp } from './smtp-client.js';

const idleMs = 60_000;
const maxText = 2_000_000; // of one text part
const promoDays = 31; // Mail Radar never looks further back
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const chunks = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
// Through BigInt: the ids are longer than a JavaScript number can hold.
export const toApiId = decimal => BigInt(decimal).toString(16);
export const toImapId = id => {
  if (!/^[\da-f]{1,16}$/i.test(id)) throw mailError('not-found');
  return BigInt(`0x${id}`).toString();
};
const systemLabels = { '\\Inbox': 'INBOX', '\\Sent': 'SENT', '\\Draft': 'DRAFT', '\\Drafts': 'DRAFT', '\\Important': 'IMPORTANT', '\\Starred': 'STARRED', '\\Trash': 'TRASH' };
const str = value => Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');

export function createGmailImap({ address, password, servers = mailServers(), explain = error => error, idle = idleMs, retryMs = 400 }) {
  let connection = null;
  let folders = null;
  let idleTimer = null;
  let turn = Promise.resolve();
  let promo = null; // { at, newest, ids }
  // Where a letter lies: api id → { folder, uid, threadId }. Thrown away when Gmail numbers a folder anew.
  const places = new Map();
  const validity = {};
  const labelsBeforeTrash = new Map(); // for «Отменить»; in memory only
  let stopped = false; // the account is gone or connected another way: no new sign-in
  let newest = 0; // the highest number seen in All Mail

  async function open() {
    if (stopped) throw mailError('network', 'closed');
    if (connection?.open) return;
    const next = new ImapConnection(servers.imap);
    await next.start(address, password);
    try {
      const { lines } = await next.command('LIST', '""', '"*"');
      const special = flag => {
        const line = lines.find(item => item[1] === 'LIST' && item[2]?.some?.(value => str(value).toLowerCase() === flag));
        return line && (Buffer.isBuffer(line[4]) ? line[4].toString('latin1') : line[4]);
      };
      folders = { all: special('\\all'), trash: special('\\trash') };
      if (!folders.all) throw mailError('no-all-mail');
    } catch (error) { next.close(); throw error; }
    connection = next;
  }
  async function select(folder) {
    if (!folders[folder]) throw mailError('no-trash');
    if (connection.selected === folders[folder]) return;
    connection.selected = '';
    const { lines } = await connection.command('SELECT', quote(folders[folder]));
    connection.selected = folders[folder];
    const mark = lines.map(line => /UIDVALIDITY (\d+)/i.exec(str(line[2]))?.[1]).find(Boolean) || '';
    if (validity[folder] !== undefined && validity[folder] !== mark) {
      for (const [id, place] of places) if (place.folder === folder) places.delete(id);
      if (folder === 'all') { newest = 0; promo = null; }
    }
    validity[folder] = mark;
  }

  // One operation at a time: they share the connection and the folder open on it. A connection lost meanwhile (Gmail
  // closes idle ones) is opened again once: every operation here gives the same result when repeated.
  function inTurn(action) {
    const run = turn.then(async () => {
      clearTimeout(idleTimer);
      try {
        for (let attempt = 0; ; attempt++) {
          const reused = Boolean(connection?.open);
          try { await open(); return await action(); }
          catch (error) {
            if (error.code !== 'network' || !reused || attempt) throw error;
            connection = null;
          }
        }
      } catch (error) { throw await explain(error); }
      finally {
        idleTimer = setTimeout(rest, idle);
        idleTimer.unref();
      }
    });
    turn = run.catch(() => {});
    return run;
  }
  function rest() {
    clearTimeout(idleTimer);
    connection?.close();
    connection = null;
  }

  const search = async (...criteria) => {
    const { lines } = await connection.command('UID SEARCH', ...criteria);
    return lines.filter(line => line[1] === 'SEARCH').flatMap(line => line.slice(2)).map(Number).filter(Boolean);
  };
  // uid → { 'FLAGS': […], 'X-GM-MSGID': '…', 'BODY[…]': Buffer… } for the letters of the open folder.
  async function fetchItems(uids, items) {
    const found = new Map();
    if (!uids.length) return found;
    const { lines } = await connection.command('UID FETCH', uids.join(','), `(${items})`);
    for (const line of lines) {
      if (line[2] !== 'FETCH' || !Array.isArray(line[3])) continue;
      const entry = {};
      for (let index = 0; index + 1 < line[3].length; index += 2) entry[str(line[3][index]).toUpperCase()] = line[3][index + 1];
      // Lines without a uid are news about other letters.
      if (entry.UID) found.set(Number(entry.UID), { ...found.get(Number(entry.UID)), ...entry });
    }
    return found;
  }
  const bodyOf = (entry, start) => {
    const value = Object.entries(entry).find(([name]) => name.startsWith(start))?.[1];
    return Buffer.isBuffer(value) ? value : Buffer.from(value || '', 'latin1');
  };

  // Ids and threads of letters given by number, in that order.
  const byUid = new Map(); // of All Mail: uid → id
  async function describe(uids, folder) {
    await select(folder);
    const known = uid => { const id = byUid.get(uid); return folder === 'all' && places.get(id)?.uid === uid && places.get(id).folder === 'all' ? id : ''; };
    for (const batch of chunks(uids.filter(uid => !known(uid)), 500)) {
      for (const [uid, entry] of await fetchItems(batch, 'UID X-GM-MSGID X-GM-THRID')) {
        if (!entry['X-GM-MSGID']) continue;
        const id = toApiId(entry['X-GM-MSGID']);
        places.set(id, { folder, uid, threadId: toApiId(entry['X-GM-THRID'] || entry['X-GM-MSGID']) });
        if (folder === 'all') byUid.set(uid, id);
      }
    }
    if (folder !== 'all') return [];
    for (const uid of uids) newest = Math.max(newest, uid);
    return uids.map(known).filter(Boolean).map(id => ({ id, threadId: places.get(id).threadId }));
  }

  // Finds letters by id, in All Mail and then in the Trash. Those that are nowhere are left out of the answer.
  async function locate(ids, { only = '' } = {}) {
    const wanted = [...new Set(ids)];
    const has = id => places.has(id) && (!only || places.get(id).folder === only);
    for (const folder of only ? [only] : ['all', 'trash']) {
      const missing = wanted.filter(id => !has(id));
      if (!missing.length) break;
      if (!folders[folder]) continue;
      await select(folder);
      for (const batch of chunks(missing, 20)) {
        const keys = batch.map(id => `X-GM-MSGID ${toImapId(id)}`);
        await describe(await search(keys.map((key, index) => index < keys.length - 1 ? `OR ${key}` : key).join(' ')), folder);
      }
    }
    return new Map(wanted.filter(has).map(id => [id, places.get(id)]));
  }
  // Reads one letter. A remembered place may be out of date (moved in Gmail itself): then it is looked for once more.
  async function read(id, items) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const place = (await locate([id])).get(id);
      if (!place) break;
      await select(place.folder);
      const entry = (await fetchItems([place.uid], `UID X-GM-MSGID ${items}`)).get(place.uid);
      if (entry?.['X-GM-MSGID'] && toApiId(entry['X-GM-MSGID']) === id) return { place, entry };
      places.delete(id);
    }
    throw mailError('not-found');
  }

  const envelope = 'X-GM-LABELS FLAGS INTERNALDATE';
  const headerFields = names => `BODY.PEEK[HEADER.FIELDS (${names.join(' ').toUpperCase()})]`;
  function letterOf(id, place, entry) {
    const labels = (entry['X-GM-LABELS'] || []).map(str);
    const flags = (entry.FLAGS || []).map(str);
    return {
      id, threadId: place.threadId,
      labelIds: [...labels.map(label => systemLabels[label]).filter(Boolean), ...(flags.includes('\\Seen') ? [] : ['UNREAD']), ...(place.folder === 'trash' ? ['TRASH'] : [])],
      internalDate: String(Date.parse(str(entry.INTERNALDATE).trim().replace(/^(\d{1,2})-(\w{3})-(\d{4})/, '$1 $2 $3')) || 0)
    };
  }
  const withText = async (place, part, limit) => {
    await select(place.folder);
    const entry = (await fetchItems([place.uid], `UID BODY.PEEK[${part.section}]<0.${limit}>`)).get(place.uid) || {};
    return decodeCharset(decodeTransfer(bodyOf(entry, `BODY[${part.section}]`), part.encoding), part.charset);
  };

  // Which letters Gmail put into «Промоакции»: one search for all of them, again when a newer letter has come.
  async function promotions(uid) {
    if (!promo || uid > promo.newest || Date.now() - promo.at > 10 * 60_000) {
      await select('all');
      const found = await search('X-GM-RAW', quote(`category:promotions newer_than:${promoDays}d`));
      promo = { at: Date.now(), newest: Math.max(newest, uid), uids: new Set(found) };
    }
    return promo.uids.has(uid);
  }

  async function store(ids, change) {
    const adding = Boolean(change.addLabelIds);
    const [label] = change.addLabelIds || change.removeLabelIds;
    let done = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const found = await locate(ids);
      if (!found.size) break;
      for (const folder of ['all', 'trash']) {
        const uids = [...found.values()].filter(place => place.folder === folder).map(place => place.uid);
        if (!uids.length) continue;
        await select(folder);
        for (const batch of chunks(uids, 200)) {
          // «Непрочитанное» is a missing flag here.
          if (label === 'UNREAD') await connection.command('UID STORE', batch.join(','), `${adding ? '-' : '+'}FLAGS`, '(\\Seen)');
          else if (label === 'INBOX') await connection.command('UID STORE', batch.join(','), `${adding ? '+' : '-'}X-GM-LABELS`, '(\\Inbox)');
          else throw mailError('protocol', `label ${label}`);
        }
      }
      // A command for a letter that has moved meanwhile does nothing: it is looked for once more.
      const gone = [];
      for (const folder of ['all', 'trash']) {
        const listed = [...found].filter(([, place]) => place.folder === folder);
        if (!listed.length) continue;
        await select(folder);
        for (const batch of chunks(listed, 500)) {
          const there = await fetchItems(batch.map(([, place]) => place.uid), 'UID X-GM-MSGID');
          for (const [id, place] of batch) if (!there.has(place.uid)) gone.push(id);
        }
      }
      done += found.size - gone.length;
      if (!gone.length) break;
      for (const id of gone) places.delete(id);
      ids = gone;
    }
    // Like the API: letters deleted for good are passed over, unless there is nothing else.
    if (!done) throw mailError('not-found');
    return {};
  }

  // Moves a letter between All Mail and the Trash; Gmail tells its new number, or it is looked for.
  async function move(id, from, to) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const place = (await locate([id], { only: from })).get(id);
      if (!place) break;
      if (!folders[to]) throw mailError('no-trash');
      await select(from);
      if (from === 'all') {
        const entry = (await fetchItems([place.uid], 'UID X-GM-LABELS')).get(place.uid);
        if (!entry) { places.delete(id); continue; }
        labelsBeforeTrash.set(id, (entry['X-GM-LABELS'] || []).map(label => Buffer.isBuffer(label) ? label.toString('latin1') : label));
      }
      const { lines, text } = await connection.command('UID MOVE', String(place.uid), quote(folders[to]));
      places.delete(id);
      const uid = [text, ...lines.map(line => str(line[2]))].map(value => /COPYUID \d+ \d+ (\d+)\]/i.exec(value || '')?.[1]).find(Boolean);
      if (uid) places.set(id, { folder: to, uid: Number(uid), threadId: place.threadId });
      return;
    }
    // Already there: the wanted state, e.g. after a repeated request.
    if (!(await locate([id], { only: to })).size) throw mailError('not-found');
  }

  return {
    address,
    close() { stopped = true; rest(); },
    // Signs in to both servers; nothing is kept when one of them refuses.
    test: () => inTurn(() => testSmtp(servers.smtp, { user: address, password })),
    profile: async () => ({ emailAddress: address }),

    list: ({ q, maxResults, pageToken }) => inTurn(async () => {
      await select('all');
      // A letter that came after the first page must not shift the next ones: the page starts below the last number given.
      const below = Number(pageToken) || Infinity;
      const raw = imapString(q);
      const uids = (await search(...(typeof raw === 'string' ? [] : ['CHARSET UTF-8']), 'X-GM-RAW', raw)).filter(uid => uid < below).sort((a, b) => b - a);
      const page = uids.slice(0, Number(maxResults));
      return { messages: await describe(page, 'all'), ...(uids.length > page.length ? { nextPageToken: String(page.at(-1)) } : {}) };
    }),

    message: (id, headers) => inTurn(async () => {
      const { place, entry } = await read(id, `${envelope} RFC822.SIZE BODYSTRUCTURE ${headerFields(headers)}`);
      const structure = parseStructure(entry.BODYSTRUCTURE);
      const [part] = textParts(structure);
      const html = part?.mimeType === 'text/html';
      const snippet = part ? excerpt(await withText(place, part, html ? 24_000 : 3_000), { html }) : '';
      const letter = letterOf(id, place, entry);
      if (place.folder === 'all' && await promotions(place.uid)) letter.labelIds.push('CATEGORY_PROMOTIONS');
      return { ...letter, snippet, sizeEstimate: Number(entry['RFC822.SIZE']) || 0, payload: { mimeType: structure.mimeType, headers: parseHeaders(bodyOf(entry, 'BODY[HEADER')) } };
    }),

    full: id => inTurn(async () => {
      const { place, entry } = await read(id, `${envelope} RFC822.SIZE BODYSTRUCTURE ${headerFields(['From', 'To', 'Cc', 'Reply-To', 'Subject', 'Date', 'Message-ID', 'In-Reply-To', 'References'])}`);
      const payload = parseStructure(entry.BODYSTRUCTURE);
      let snippet = '';
      // Only the text is downloaded; an attachment waits until it is opened.
      for (const part of textParts(payload)) {
        const text = await withText(place, part, maxText);
        part.body = { size: part.body.size, data: Buffer.from(text).toString('base64url') };
        snippet ||= excerpt(text, { html: part.mimeType === 'text/html' });
      }
      payload.headers = [...parseHeaders(bodyOf(entry, 'BODY[HEADER')), ...payload.headers];
      return { ...letterOf(id, place, entry), snippet, sizeEstimate: Number(entry['RFC822.SIZE']) || 0, payload };
    }),

    threadId: id => inTurn(async () => {
      const place = (await locate([id])).get(id);
      if (!place) throw mailError('not-found');
      return place.threadId;
    }),

    thread: (threadId, headers) => inTurn(async () => {
      await select('all');
      const uids = await search('X-GM-THRID', toImapId(threadId));
      const letters = await describe(uids, 'all');
      const entries = await fetchItems(letters.map(({ id }) => places.get(id).uid), `UID ${envelope} ${headerFields(headers)}`);
      const messages = letters.filter(({ id }) => entries.has(places.get(id).uid)).map(({ id }) => {
        const entry = entries.get(places.get(id).uid);
        return { ...letterOf(id, places.get(id), entry), payload: { headers: parseHeaders(bodyOf(entry, 'BODY[HEADER')) } };
      });
      return { messages: messages.sort((a, b) => Number(a.internalDate) - Number(b.internalDate)) };
    }),

    modify: (ids, change) => inTurn(() => store([].concat(ids), change)),

    trash: id => inTurn(async () => { await move(id, 'all', 'trash'); return { id }; }),
    untrash: id => inTurn(async () => {
      await move(id, 'trash', 'all');
      const labels = labelsBeforeTrash.get(id)?.filter(label => /^[\x20-\x7e]+$/.test(label) && !/^\\(?:sent|drafts?|trash|muted)$/i.test(label)) || [];
      // Gmail may need a moment before a search finds the letter in its old place.
      let place;
      for (let attempt = 0; attempt < 5 && !place; attempt++) {
        if (attempt) { await pause(retryMs); connection.selected = ''; }
        place = (await locate([id], { only: 'all' })).get(id);
        // The number from the answer to the move is checked: a wrong one would label another letter.
        if (!place) continue;
        await select('all');
        const [entry] = (await fetchItems([place.uid], 'UID X-GM-MSGID')).values();
        if (entry?.['X-GM-MSGID'] && toApiId(entry['X-GM-MSGID']) === id) continue;
        places.delete(id);
        place = undefined;
      }
      if (!place) throw mailError('not-found');
      if (labels.length) {
        await connection.command('UID STORE', String(place.uid), '+X-GM-LABELS', `(${labels.map(label => /^\\\w+$/.test(label) ? label : quote(label)).join(' ')})`);
      }
      labelsBeforeTrash.delete(id);
      return { id };
    }),

    attachment: (id, section) => inTurn(async () => {
      if (!/^\d+(?:\.\d+)*$/.test(section)) throw mailError('not-found');
      const { entry } = await read(id, `BODYSTRUCTURE BODY.PEEK[${section}]`);
      const part = flatParts(parseStructure(entry.BODYSTRUCTURE)).find(item => item.section === section);
      if (!part) throw mailError('not-found');
      const data = decodeTransfer(bodyOf(entry, `BODY[${section}]`), part.encoding);
      return { size: data.length, data: data.toString('base64url') };
    }),

    // The thread is kept by the headers In-Reply-To and References of `raw`. SMTP needs no IMAP connection.
    async send({ raw }) {
      const head = /^[\s\S]*?(?=\r?\n\r?\n)/.exec(raw)?.[0] || raw;
      const [to] = /(?<=^To:[ \t]*)[^\r\n]+/im.exec(head) || [''];
      const extra = [
        ...(/^Date:/im.test(head) ? [] : [`Date: ${new Date().toUTCString().replace('GMT', '+0000')}`]),
        ...(/^Message-ID:/im.test(head) ? [] : [`Message-ID: <${randomBytes(16).toString('hex')}@${address.split('@')[1]}>`])
      ];
      try { await sendMail(servers.smtp, { user: address, password }, { from: address, to: [to.trim()], raw: [...extra, raw].join('\r\n') }); }
      catch (error) { throw await explain(error); }
      return {};
    }
  };
}
