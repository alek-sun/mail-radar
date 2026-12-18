# Local Gmail dashboard

This app runs on `http://localhost:8765`. It reads Gmail messages for a selected date range, uses the local Ollama model to classify importance and write Russian summaries, and applies Gmail's `IMPORTANT` label to messages the model flags. The page can refresh manually or every five minutes.

Requires Node.js 22 or later. No npm packages are required.

## Google OAuth setup

The Gmail connector in Codex is not available to a local web server, so this app uses Google's Gmail API and needs its own OAuth client.

1. In Google Cloud Console, create or select a project, enable the Gmail API, and create an OAuth Client ID of type **Web application**.
2. Add `http://localhost:8765/oauth2callback` as an authorized redirect URI. Configure the OAuth consent screen and add your account as a test user.
3. Run `npm start` from this folder, then open `http://localhost:8765`. Paste the Client ID and Client secret into the local setup form; it stores them in `.env` with owner-only permissions.
4. Choose **Подключить Gmail через Google** and approve access.

## Local model

Install and open Ollama, then run `ollama run qwen3.5:4b` once to download the model. Keep Ollama running while using the dashboard. The app sends email text only to Ollama at `127.0.0.1:11434`; it does not call Gemini or another hosted model. Only summaries and importance decisions are cached locally in `.data/summary-cache.json`, not original email bodies.

The app requests the `gmail.modify` scope so it can add the Gmail **Important** label. OAuth tokens are stored in `.data/token.json` with owner-only file permissions. The server binds to `127.0.0.1` and does not expose a public network listener. Use **Disconnect** through the app or delete `.data/token.json` to remove the local token.

The date range is interpreted in the browser's local time zone. The dashboard only loads threads marked IMPORTANT by Gmail, analyzes the newest received important message in each thread, and processes up to 100 threads per refresh. It never requests message bodies for mail without Gmail's IMPORTANT label. Russian summaries and event extraction run locally with Ollama.
