import { isLanguage, language, languages, setLanguage, tr } from '../i18n.js';

// Interface language: the choice in «⋯ → Вид → Язык» (kept in the browser and told to the server for the model), else
// Russian for an existing install, else the browser's language when it is one of ours.
const languageKey = 'mailRadar.lang';
export const languageSwitchedKey = 'mailRadar.langSwitched'; // set before the reload, so the page says what happens next
const savedLanguage = (() => { try { return localStorage.getItem(languageKey); } catch { return null; } })();
const firstVisit = (() => { try { return !Object.keys(localStorage).some(key => key.startsWith('mailRadar.') && key !== languageKey); } catch { return true; } })();
const browserLanguage = (navigator.languages || [navigator.language]).map(code => String(code || '').slice(0, 2).toLowerCase()).find(isLanguage);
// Kept at once: by the next load the page has other keys, and it would no longer look like a first visit.
if (!isLanguage(savedLanguage) && firstVisit && browserLanguage) try { localStorage.setItem(languageKey, browserLanguage); } catch { }
const pageLanguage = isLanguage(savedLanguage) ? savedLanguage : firstVisit && browserLanguage ? browserLanguage : 'ru';
if (pageLanguage !== 'ru') {
  try { setLanguage(pageLanguage, await (await fetch(`/i18n/${pageLanguage}.json`)).json()); }
  catch { setLanguage('ru'); }
}
document.documentElement.lang = language();
// The one interface text that lives in CSS (an empty «Кому» line in a reply draft).
if (language() !== 'ru') document.documentElement.style.setProperty('--to-empty', JSON.stringify(tr('Кому: …')));

// «⋯ → Вид → Язык»: the choice is kept here and sent to the server (the model writes in it), then the page reloads.
function renderLanguageOptions() {
  const box = document.getElementById('language-options');
  if (!box) return;
  box.replaceChildren(...languages.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.short;
    button.title = item.name;
    button.lang = item.code;
    button.setAttribute('aria-label', item.name);
    button.setAttribute('aria-pressed', String(item.code === language()));
    button.addEventListener('click', async () => {
      if (item.code === language()) return;
      try { localStorage.setItem(languageKey, item.code); sessionStorage.setItem(languageSwitchedKey, item.code); } catch { }
      try { await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uiLanguage: item.code }) }); } catch { }
      location.reload();
    });
    return button;
  }));
}
renderLanguageOptions();
// The server learns a language picked here without a click (the browser's), so the model writes in it too. Facts and lines
// are asked for after that, or they would come in the server's previous language.
export const serverKnowsLanguage = fetch('/api/settings').then(response => response.json()).then(async settings => {
  if (settings.uiLanguage && settings.uiLanguage !== language()) await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uiLanguage: language() }) });
}).catch(() => {});

export const $ = selector => document.querySelector(selector);

// The page in another language: every interface text and its title / aria-label / placeholder / alt is translated as it
// appears (rendered later, a toast, an error from the server). What letters and the model wrote is left alone,
// with the attributes of those elements and of a textarea: an interface text there needs its own tr().
const untranslated = '[lang]:not(html), .ai-summary, .mail-headline, .mail-subject-text, .mkt-headline, .mkt-details, .mail-sender-name, .sender-chip-name, .muted-sender, .details-body, .details-points li, .details-actions li, .details-original-text, .details-event-title, .details-attachment-name, .reply-draft-text, .calendar-event-title, .hidden-event-text, .calendar-overlap-list, .day-popover-name, .day-facts-list, .owl-debug-raw, .owl-debug pre, .owl-species-card, .custom-tab-name, textarea, [contenteditable], script, style';
const translatedAttributes = ['title', 'aria-label', 'placeholder', 'alt'];
const hasCyrillic = /[А-Яа-яЁё]/;
function translateText(node) {
  const text = node.data;
  if (!hasCyrillic.test(text) || node.parentElement?.closest(untranslated)) return;
  const core = text.replace(/\s+/g, ' ').trim();
  const done = tr(core);
  if (done !== core) node.data = `${/^\s/.test(text) ? ' ' : ''}${done}${/\s$/.test(text) ? ' ' : ''}`;
}
function translateAttributes(element) {
  if (element.closest(untranslated)) return;
  for (const name of translatedAttributes) {
    const value = element.getAttribute(name);
    if (value && hasCyrillic.test(value)) {
      const done = value.split('\n').map(line => tr(line.replace(/\s+/g, ' ').trim())).join('\n');
      if (done !== value) element.setAttribute(name, done);
    }
  }
}
function translateTree(root) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  translateAttributes(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.nodeType === Node.ELEMENT_NODE && node.matches(untranslated) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) translateText(node);
    else translateAttributes(node);
  }
}
if (language() !== 'ru') {
  translateTree(document.body);
  document.title = tr(document.title);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') translateText(record.target);
      else if (record.type === 'attributes') translateAttributes(record.target);
      else record.addedNodes.forEach(translateTree);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: translatedAttributes });
}
