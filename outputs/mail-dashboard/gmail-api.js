// Gmail over its HTTP API (OAuth). gmail-imap.js offers the same operations and answers for an app password.
const base = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// `failed`: the text for an answer without a message of its own.
export function createGmailApi(token, { failed = status => `HTTP ${status}`, pause = wait } = {}) {
  async function request(pathname, options = {}) {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(`${base}${pathname}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
      const result = await response.json().catch(() => ({}));
      if (response.ok) return result;
      const errorMessage = result.error?.message || failed(response.status);
      const retryable = response.status === 429 || response.status >= 500 || (response.status === 403 && /rate limit|quota exceeded|too many requests/i.test(errorMessage));
      if (!retryable || attempt >= 5) throw Object.assign(new Error(errorMessage), { notFound: response.status === 404 });
      await pause(Math.min(30_000, 1_000 * (2 ** attempt)) + Math.floor(Math.random() * 1_000));
    }
  }
  const post = (pathname, body) => request(pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const letter = id => `messages/${encodeURIComponent(id)}`;
  const withHeaders = (params, headers) => {
    for (const name of headers) params.append('metadataHeaders', name);
    return params;
  };

  return {
    profile: () => request('profile'),
    // One page of a search: { messages: [{ id, threadId }], nextPageToken }.
    list({ q, maxResults, fields, pageToken }) {
      const params = new URLSearchParams({ q, maxResults: String(maxResults) });
      if (fields) params.set('fields', fields);
      if (pageToken) params.set('pageToken', pageToken);
      return request(`messages?${params}`);
    },
    // Labels, date, excerpt and the named headers, without the text.
    message: (id, headers) => request(`${letter(id)}?${withHeaders(new URLSearchParams({ format: 'metadata' }), headers)}`),
    full: id => request(`${letter(id)}?format=full`),
    threadId: async id => (await request(`${letter(id)}?format=minimal&fields=threadId`)).threadId,
    // The letters of a thread; `fields` leaves the excerpts out.
    thread: (threadId, headers) => request(`threads/${encodeURIComponent(threadId)}?${withHeaders(new URLSearchParams({ format: 'metadata', fields: 'messages(id,labelIds,internalDate,payload(headers))' }), headers)}`),
    // `change`: { addLabelIds } or { removeLabelIds }; one id, or up to 1000 of them in a list.
    modify: (ids, change) => Array.isArray(ids) ? post('messages/batchModify', { ids, ...change }) : post(`${letter(ids)}/modify`, change),
    trash: id => request(`${letter(id)}/trash`, { method: 'POST' }),
    untrash: id => request(`${letter(id)}/untrash`, { method: 'POST' }),
    attachment: (id, attachmentId) => request(`${letter(id)}/attachments/${encodeURIComponent(attachmentId)}`),
    // `raw`: the whole letter as text.
    send: ({ raw, threadId }) => post('messages/send', { raw: Buffer.from(raw).toString('base64url'), ...(threadId ? { threadId } : {}) })
  };
}
