# Local Gmail dashboard

This app runs on `http://localhost:8765`. While the local server is running, it checks the 30 newest received Gmail messages every hour, regardless of age, with a pause between Gmail API requests to stay under request quotas. It uses a local Ollama model to classify messages and write Russian summaries, then saves important messages from the last seven days locally. You can also refresh manually or hide a saved message from the app; hiding never changes the Gmail message.

Requires Node.js 22 or later. No npm packages are required.

## Google OAuth setup

The Gmail connector in Codex is not available to a local web server, so this app uses Google's Gmail API and needs its own OAuth client.

1. In Google Cloud Console, create or select a project, enable the Gmail API, and create an OAuth Client ID of type **Web application**.
2. Add `http://localhost:8765/oauth2callback` as an authorized redirect URI. Configure the OAuth consent screen and add your account as a test user.
3. Run `npm start` from this folder, then open `http://localhost:8765`. Paste the Client ID and Client secret into the local setup form; it stores them in `.env` with owner-only permissions.
4. Choose **Подключить Gmail через Google** and approve access.

## Local model

Install and open Ollama, then run `ollama run qwen3.5:4b` once to download the model. Keep Ollama running while using the dashboard. The app sends email text only to Ollama at `127.0.0.1:11434`; it does not call Gemini or another hosted model. Only summaries and importance decisions are cached locally in `.data/summary-cache.json`, not original email bodies.

The app requests the read-only `gmail.readonly` scope. OAuth tokens are stored in `.data/token.json` with owner-only file permissions. The server binds to `127.0.0.1` and does not expose a public network listener. Use **Disconnect** through the app or delete `.data/token.json` to remove the local token.

The server analyzes each of the 30 newest received messages individually, regardless of date. The local model marks appointments, meetings, invitations, reminders, tasks, deadlines, and other concrete significant actions as important; ordinary advertisements and newsletters are unimportant unless they contain such an action. A discovered event also makes its message important. Important messages from the last seven days, concise Russian headlines, summaries, and extracted event dates are saved locally in `.data/important-mail.json`; message bodies are not retained. The classification cache only keeps the latest 30 analyzed messages. Dates from saved important messages appear in the right-side site calendar. Hidden messages remain as faded, dot-free calendar events for the rest of the seven-day retention window, with the original Gmail messages left untouched. If an event has an explicit location, its details include a Google Maps link.
