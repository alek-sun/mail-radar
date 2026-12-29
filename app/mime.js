// Letters as they come over IMAP, turned into the shape of the Gmail API (gmail-imap.js): header lines with encoded words,
// character sets, transfer encodings and BODYSTRUCTURE.

const decoderFor = charset => {
  // Names seen in real mail that TextDecoder does not know.
  const name = String(charset || 'utf-8').trim().toLowerCase().replace(/^cp-?(125\d)$/, 'windows-$1').replace(/^(?:ansi|iso)_?x3\.4.*$/, 'us-ascii').replace(/^utf8mb4$/, 'utf-8');
  try { return new TextDecoder(name); } catch { return new TextDecoder('utf-8'); }
};
export const decodeCharset = (bytes, charset) => decoderFor(charset).decode(bytes);

function decodeQuoted(text) {
  const bytes = [];
  for (let index = 0; index < text.length; index++) {
    const hex = text[index] === '=' && /^[\da-f]{2}$/i.test(text.slice(index + 1, index + 3)) ? text.slice(index + 1, index + 3) : '';
    if (hex) { bytes.push(parseInt(hex, 16)); index += 2; } else bytes.push(text.charCodeAt(index) & 0xff);
  }
  return Buffer.from(bytes);
}

// The bytes of a part. A part that was read only up to a limit may end in the middle of a code: the tail is dropped.
export function decodeTransfer(bytes, encoding) {
  const name = String(encoding || '').toLowerCase();
  if (name === 'base64') return Buffer.from(bytes.toString('latin1').replace(/[^A-Za-z0-9+/]/g, ''), 'base64');
  if (name === 'quoted-printable') return decodeQuoted(bytes.toString('latin1').replace(/[ \t]+(?=\r?\n)/g, '').replace(/=\r?\n/g, '').replace(/=[\da-f]?$/i, ''));
  return bytes;
}

// «=?UTF-8?B?…?=» in a header. Neighbouring words of one kind are joined as bytes first: some senders cut a letter in two.
export function decodeWords(text) {
  const word = /=\?([^?\s]+)\?([bq])\?([^?]*)\?=/i;
  return String(text || '').replace(/=\?[^?\s]+\?[bq]\?[^?]*\?=(?:\s*=\?[^?\s]+\?[bq]\?[^?]*\?=)*/gi, run => {
    const groups = [];
    for (const piece of run.match(new RegExp(word.source, 'gi'))) {
      const [, charsetName, kind, data] = word.exec(piece);
      const charset = charsetName.replace(/\*.*$/, '').toLowerCase();
      const bytes = kind.toLowerCase() === 'b' ? Buffer.from(data, 'base64') : decodeQuoted(data.replace(/_/g, ' '));
      if (groups.at(-1)?.charset === charset) groups.at(-1).bytes.push(bytes);
      else groups.push({ charset, bytes: [bytes] });
    }
    return groups.map(group => decodeCharset(Buffer.concat(group.bytes), group.charset)).join('');
  });
}

// Raw header bytes: UTF-8 where they are valid UTF-8, single bytes otherwise.
const headerText = bytes => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return Buffer.from(bytes).toString('latin1'); }
};
// A header block as [{ name, value }], folded lines joined and words decoded.
export function parseHeaders(bytes) {
  const headers = [];
  for (const line of headerText(bytes).replace(/\r?\n(?=[ \t])/g, '').split(/\r?\n/)) {
    const match = /^([^\s:]+)[ \t]*:[ \t]*(.*)$/s.exec(line);
    if (match) headers.push({ name: match[1], value: decodeWords(match[2]).trim() });
  }
  return headers;
}

const textOf = value => Buffer.isBuffer(value) ? headerText(value) : typeof value === 'string' ? value : '';
// (name value name value) → { name: value }, with the long forms of RFC 2231: name*=UTF-8''…, name*0*=…, name*1=…
function parseParams(list) {
  const params = {};
  const long = {};
  for (let index = 0; Array.isArray(list) && index + 1 < list.length; index += 2) {
    const value = textOf(list[index + 1]);
    const [, name, order, coded] = /^([^*]+)(?:\*(\d+))?(\*)?$/.exec(textOf(list[index]).toLowerCase()) || [];
    if (!name) continue;
    if (order === undefined && !coded) params[name] = decodeWords(value);
    else (long[name] ??= []).push({ order: Number(order) || 0, coded: Boolean(coded), value });
  }
  for (const [name, pieces] of Object.entries(long)) {
    let charset = 'utf-8';
    const bytes = pieces.sort((a, b) => a.order - b.order).map(({ coded, value }, index) => {
      if (!coded) return Buffer.from(value);
      const start = index === 0 && /^([^']*)'[^']*'/.exec(value);
      if (start) { charset = start[1] || charset; value = value.slice(start[0].length); }
      return decodeQuoted(value.replace(/=/g, '=3D').replace(/%(?=[\da-f]{2})/gi, '='));
    });
    params[name] = decodeCharset(Buffer.concat(bytes), charset);
  }
  return params;
}

// BODYSTRUCTURE as a tree of parts in the shape of the Gmail API, plus what is needed to read a part: `section`,
// `encoding`, `charset`. A part with a file name (or sent as an attachment) gets its section as `body.attachmentId`.
export function parseStructure(node, section = '') {
  if (!Array.isArray(node)) return { mimeType: 'text/plain', filename: '', headers: [], body: { size: 0 }, section: section || '1', encoding: '', charset: '' };
  if (Array.isArray(node[0])) {
    const count = node.findIndex(item => !Array.isArray(item));
    const children = count < 0 ? node : node.slice(0, count);
    return {
      mimeType: `multipart/${(textOf(node[count]) || 'mixed').toLowerCase()}`, filename: '', headers: [], body: { size: 0 },
      parts: children.map((child, index) => parseStructure(child, `${section ? `${section}.` : ''}${index + 1}`))
    };
  }
  const [type, subtype, rawParams, contentId, , rawEncoding, rawSize] = node;
  const mimeType = `${textOf(type) || 'text'}/${textOf(subtype) || 'plain'}`.toLowerCase();
  const params = parseParams(rawParams);
  // After the common fields a text part has its lines, a letter inside a letter its envelope, structure and lines; then the checksum.
  const extra = 7 + (mimeType.startsWith('text/') ? 1 : mimeType === 'message/rfc822' ? 3 : 0);
  const rawDisposition = Array.isArray(node[extra + 1]) ? node[extra + 1] : [];
  const disposition = textOf(rawDisposition[0]).toLowerCase();
  const attached = parseParams(rawDisposition[1]);
  const encoding = textOf(rawEncoding).toLowerCase();
  const filename = attached.filename || params.name || (disposition === 'attachment' ? (mimeType === 'message/rfc822' ? 'message.eml' : 'attachment') : '');
  const encodedSize = Number(rawSize) || 0;
  const headers = [];
  if (disposition) headers.push({ name: 'Content-Disposition', value: disposition });
  if (contentId) headers.push({ name: 'Content-ID', value: textOf(contentId) });
  return {
    mimeType, filename, headers,
    // The size on the wire; base64 takes 78 characters with the line end for every 57 bytes.
    body: { size: encoding === 'base64' ? Math.floor(encodedSize * 57 / 78) : encodedSize, ...(filename ? { attachmentId: section || '1' } : {}) },
    section: section || '1', encoding, charset: params.charset || ''
  };
}
export const flatParts = part => part.parts ? part.parts.flatMap(flatParts) : [part];
export const textParts = part => flatParts(part).filter(item => /^text\/(plain|html)$/.test(item.mimeType) && !item.body.attachmentId);

// The start of the text in one line, in place of Gmail's own excerpt (IMAP has none). `text` may be cut anywhere.
export function excerpt(text, { html = false } = {}) {
  if (html || /<(p|div|br|span|table|html)\b[^>]*>/i.test(text)) {
    text = text.replace(/<(style|script|head|title)\b[\s\S]*?(?:<\/\1>|$)/gi, ' ').replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/<[^>]*(?:>|$)/g, ' ');
  }
  const names = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (match, number, hex, name) => {
      if (name) return names[name.toLowerCase()] ?? match;
      try { return String.fromCodePoint(number ? Number(number) : parseInt(hex, 16)); } catch { return match; }
    })
    // Invisible fillers that mailings put after the first line.
    .replace(/[­͏؜​-‏⁠-⁤﻿]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}
