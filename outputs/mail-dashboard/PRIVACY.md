# Mail Radar — Privacy Policy

Last updated: 24 December 2026

Mail Radar (OAuth client "Local Gmail Dashboard") is a personal application that runs entirely on the user's own computer. It is not a hosted service: there is no Mail Radar server on the internet, and no data is sent to the developer.

## What the app accesses

With the user's consent through Google OAuth, the app uses:

- **Gmail (`gmail.modify`)** — to read message metadata (sender, subject, date, snippet) and, for messages that may need attention, the message text; to see which messages the user has already answered (the list of sent messages and, for conversations with a message that awaits a reply, the dates, labels and address headers of their messages; see below); to mark messages as read or unread when the user reads them in the app; to move a message to the Gmail archive or to the Gmail Trash only when the user archives or deletes it in the app (both can be undone, and Gmail empties the Trash after 30 days). The app sends email only on the user's explicit action: a reply the user wrote or reviewed and sent with «Отправить» (a reply in the same Gmail thread, sent after a second confirming click), or an unsubscribe message when the mailing list asks for one. It never deletes messages permanently.
- **Google Calendar (`calendar.events`)** — to read events of the user's primary calendar, so the app can show which dates from mail are already in the calendar and warn when a date from mail overlaps another entry (for this it also reads whether an entry is cancelled, marked as free, or declined by the user; the titles and times of the timed entries around the dates from mail are sent to the local page, stay in memory and are not written to disk), to create an event only after the user confirms it in the app, and to remove the events that match one message when the user archives or deletes that message in the app. Restoring the message or pressing "Undo" brings those events back; removed events also stay in the Google Calendar trash.

## How the data is processed

- All processing happens on the user's computer. Message text is analysed by a local language model (Ollama) running on the same computer; it is not sent to any third-party AI service.
- Full message bodies are kept only in memory while they are analysed and are not written to disk. The original text the user opens in a message's details is fetched from Gmail at that click and stays only in the open page.
- The app stores on the local disk only: OAuth tokens, short summaries, categories and dates extracted from important messages, the same short card data for messages the user moved to the Gmail Trash from the app (with the time of deletion, kept 30 days so the user can bring them back from the «Удалённые» tab), a generated headline and one- or two-sentence summary for mailings the user's own categories take (written by the local model from the subject and Gmail's short snippet), a yes/no mark per message whether it awaits a reply (decided by the local model from the headline and summary), a "replied" mark by message ID for messages the user has answered, IDs of calendar events it removed (to bring them back), mail statistics for the owl character, kept for one year (the last 35 days by day, older ones folded into weeks): counts by category, hour, sender name, sender domain, language and rough size, the number of messages with attachments, ads by shop, and counts of frequent words from subjects and generated headlines — no message text; counts of what the user does in the app by day and hour (page opens, time the page was visible, time to the first action and until new mail is read, checks, archive and trash, calendar actions, tabs, keyboard shortcuts, searches as a count only — no search words or message text); a daily set of owl facts the local model writes from these counts; and the user's settings. These files stay on the user's computer and can be removed by deleting the app's `.data` folder or by disconnecting the account in the app.
- For the owl character's facts about owls, the app asks Wikipedia for an article about one owl species; only the species name is sent. For the owl colouring cards in the settings menu it asks Wikipedia and Wikidata for the species' summary, photo and range map (only the article name is sent) and keeps them in `.data/owl-species-cache.json`; the photo and the map are then loaded by the browser from Wikimedia servers.
- When the user opens a day in the app calendar, the app asks two public services for information about that date only: Nager.Date (public holidays for the year of the country that matches the interface language, for example the Netherlands for Dutch; the request names that country) and the Wikimedia "On this day" feed. No mail data, account data or other personal data is sent with these requests. The local model turns the answers into short notes, which are cached in the `.data` folder by date.
- **Reply in ChatGPT (only when the user clicks it).** The app fetches the text of that one message from Gmail and opens `chatgpt.com` in the user's browser with a prompt that contains the sender, subject, date and up to 6000 characters of the message text. From that moment the text is handled by OpenAI under the user's own ChatGPT account and OpenAI's terms. Nothing is sent to ChatGPT without this click; the local reply draft is written by the local model and stays on the computer.
- **Dictating a reply (only when the user presses «Надиктовать»).** Speech is recognised by the browser. Where the browser can recognise it on the device, it does so. Otherwise the sound from the microphone goes to the browser maker's speech service (for example Google for Chrome, Apple for Safari) under its terms; the app says so and asks before the first such use, and remembers the answer in the browser. The app itself neither records nor stores sound, and no mail text is sent.
- **Messages already answered.** When it checks mail, the app asks Gmail which conversations have sent messages since the oldest message that awaits a reply. For conversations that contain such a message it then asks for the date, labels and a few headers of their messages (From, Reply-To, To, Cc, In-Reply-To, Auto-Submitted, Precedence), to find an answer newer than the message and addressed to its sender. The text and the snippet of sent messages are not requested for this. Only the "replied" mark is kept, in `replied.json` on this computer; it is removed when the app no longer lists the message.
- **Improving a reply («Улучшить»).** The app reads up to three of the user's own earlier letters to the same address from Gmail, so the local model can follow their style. They are used in memory for that one answer and are not stored.
- No data is sold, shared with third parties, used for advertising, or used to train AI models.

## Google API Services User Data Policy

Mail Radar's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Revoking access

The user can disconnect an account in the app at any time, and can revoke the app's access in the Google Account settings: <https://myaccount.google.com/permissions>.

## Contact

const.sunrise@gmail.com
