# Mail Radar

Для описания архитектуры, потока обработки и локального состояния см. [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md).

Mail Radar runs on `http://localhost:8765`. While the local server is running, it checks non-sent Gmail messages from the selected period (1–30 days, 7 by default, up to 500 messages) plus explicit Mail Radar test messages at the selected interval (one hour by default). For uncached messages, it first checks the sender, subject, date, and Gmail excerpt with a local Ollama model; it downloads full text only for likely-important candidates, then summarizes those messages in batches of three. Results are saved after each batch, and the dashboard polls progress while the background refresh runs. Unchanged messages reuse their local metadata and classification cache. Gmail requests use up to three concurrent workers and retry temporary rate limits with exponential backoff. Important messages from the selected period (1–30 days, default 7) are saved locally. You can move a message into the in-app archive and restore it to the main list; neither action changes the Gmail message.

Requires Node.js 22 or later. No npm packages are required.

## Google OAuth setup

The Gmail connector in Codex is not available to a local web server, so this app uses Google's Gmail API and needs its own OAuth client.

1. In Google Cloud Console, create or select a project, enable the Gmail API, and create an OAuth Client ID of type **Web application**.
2. Add `http://localhost:8765/oauth2callback` as an authorized redirect URI. Configure the OAuth consent screen and add your account as a test user.
3. Run `npm start` from this folder, then open `http://localhost:8765`. Paste the Client ID and Client secret into the local setup form; it stores them in `.env` with owner-only permissions.
4. Choose **Подключить Gmail через Google** and approve access.

## Local model

Install and open Ollama, then run `ollama run qwen3.5:4b` once to download the model. Any other chat model installed in Ollama can be chosen later from the **Модель** menu in the header. Keep Ollama running while using the dashboard. The app sends email text only to Ollama at `127.0.0.1:11434`; it does not call Gemini or another hosted model. `.data/accounts/<id>/summary-cache.json` stores local sender/subject metadata, the short Gmail excerpt, importance decisions, summaries, and event dates. Full message bodies are used in memory for shortlisted candidates and for the detailed summary you open by clicking a message; neither the bodies nor the detailed summaries are saved.

The app requests the `gmail.modify` scope to synchronize read/unread status with Gmail. An unread message is automatically marked read in both places after any part of its card remains visible for one second while the dashboard tab is active; the accent stripe on the left then fades out in half a second. Clearing the new-message cache restores archived messages to their categories and marks all saved messages unread in Gmail and Mail Radar. If Gmail was connected before this permission was added, choose **Обновить доступ Gmail** in the dashboard and approve the updated permission. OAuth tokens are stored per account in `.data/accounts/<id>/token.json` with owner-only file permissions. The server binds to `127.0.0.1` and does not expose a public network listener. Use **Disconnect** through the app or delete the account's `token.json` to remove the local token. To add another Google account, use the **+** button next to the address in the header; switch accounts with the tabs or keys `1`–`9`.

The local model marks appointments, meetings, invitations, reminders, tasks, deadlines, and other concrete significant actions as important; ordinary advertisements and newsletters are unimportant unless they contain such an action. A discovered event also makes its message important, except in advertising: important messages then pass a separate advertising check that uses the Gmail Promotions tab and mass-mailing headers as hints, so a sale with an "order by" date is dropped. Important messages from the selected period (1–30 days, default 7), concise Russian headlines, summaries, and extracted event dates are saved locally in `.data/accounts/<id>/important-mail.json`. Each check reads all mail from the period, up to 500 messages; the period slider sits above the message list. Dates from saved important messages appear in the right-side site calendar. Hidden messages remain as faded, dot-free calendar events for the rest of the retention period, with the original Gmail messages left untouched. If an event has an explicit location, its details include a Google Maps link.
