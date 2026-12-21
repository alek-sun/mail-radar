# Mail Radar

Mail Radar is a small mail dashboard that runs **on your own computer**. It reads your Gmail, picks out the letters that matter (appointments, bills, deadlines, security alerts), writes a short summary for each one, and puts the dates into a calendar. A little pixel owl keeps you company while it works.

Your mail is read by an AI model that runs on your computer too, so it never leaves your machine. There is no account to create and nothing to pay for.

> The interface is in Russian. The steps below are in English.

![Mail Radar: the owl's strip, the letters with short summaries and the calendar with dates from the letters](docs/screenshots/overview-light.png)

## What it looks like

- **One short card per letter.** The model reads each new letter and writes a one-line headline and a two-sentence summary, so you rarely need to open Gmail. Bold marks the dates, times and amounts. The details show the main points, what to do and the attachments, and **Показать оригинал** shows the full letter.
- **Categories.** Letters are sorted into tabs: events, finance, security and the rest. You can add your own tabs ("Home and bills", "Trips") with a short description, and the model sorts letters into them. Newsletters go to a separate tab, and the archive and recently deleted letters have their own tabs.
- **Calendar.** Dates from letters (meetings, appointments, deadlines, tickets) appear in the calendar on the right and in "Upcoming events". **Добавить в календарь** opens a short form, and the event goes to Google Calendar after you confirm.
- **Replies.** Letters that wait for an answer are marked, and the **Ждут ответа** filter shows only them. The pencil writes a short draft with the local model and offers a few phrases to add. The draft is in the language of the letter; for a letter that is not in Russian, a switch (e.g. **DE | RU**) shows the Russian version. You can also dictate your own answer (**Надиктовать**) and let the model polish it in the style of your earlier letters to that person (**Улучшить**). You can send the reply from Mail Radar or open it in Gmail or ChatGPT.
- **The owl.** A pixel owl sorts the letters while mail is checked, and a mouse carries the progress bar to the cheese. Between checks the owl dozes and, when clicked, tells facts about your mail statistics and about owls.
- **Light and dark themes**, a pixel style («Моно») and a plain one («Классический»), and a phone-sized layout.

| Quick reply in the letter's language | Mail check in the dark theme | On a phone |
| --- | --- | --- |
| ![Quick reply popover with a German draft, a DE | RU switch, dictation, «Улучшить» and phrases to add](docs/screenshots/quick-reply.png) | ![Dark theme during a mail check: the owl reads letters with a magnifier, the mouse runs along the progress bar](docs/screenshots/overview-dark.png) | ![Phone layout](docs/screenshots/phone.png) |

The screenshots show made-up letters ([`readme-shots.mjs`](outputs/mail-dashboard/tools/readme-shots.mjs) draws them on demo data).

## What you need

- A Mac (Windows and Linux work too, but the steps below are written for macOS).
- A Gmail account.
- About 30 minutes for the first setup, and about 5 GB of free disk space for the AI model.

## Step 1. Install two free programs

1. **Node.js** runs Mail Radar. Go to [nodejs.org](https://nodejs.org), download the **LTS** version (22 or newer) and install it like any other app.
2. **Ollama** runs the AI model on your computer. Go to [ollama.com](https://ollama.com), download it, install it and open it once. You will see a small llama icon in the menu bar.
3. Download the AI model. Open the **Terminal** app (press `⌘ Space`, type *Terminal*, press Enter), paste this line and press Enter:

   ```
   ollama pull qwen3.5:4b
   ```

   It downloads a few gigabytes; wait until it says *success*.

## Step 2. Download Mail Radar

1. On this GitHub page, press the green **Code** button → **Download ZIP**.
2. Open the ZIP file. You get a folder; move it somewhere you will remember, for example your **Documents** folder.

The app itself lives in the folder `outputs/mail-dashboard` inside it.

## Step 3. Let Mail Radar talk to Gmail (Google Cloud)

Google only lets an app read your mail after you give it a "key". You create this key yourself, for free, in Google Cloud. It looks technical, but it is a one-time form.

1. Open [console.cloud.google.com](https://console.cloud.google.com) and sign in with your Gmail account. Accept the terms if asked.
2. At the top, click the project picker → **New project**, name it *Mail Radar*, press **Create**, then make sure it is selected.
3. Turn on the two services Mail Radar uses. Open the menu ☰ → **APIs & Services** → **Library**, search for **Gmail API** and press **Enable**. Do the same for **Google Calendar API**.
4. Open ☰ → **APIs & Services** → **OAuth consent screen** (it may be called **Google Auth Platform**). Choose **External**, give the app the name *Mail Radar*, enter your email where asked, and save. Under **Audience** (or **Test users**) add your own Gmail address.
5. Open **Clients** (or **Credentials** → **Create credentials** → **OAuth client ID**):
   - Application type: **Web application**.
   - Under **Authorized redirect URIs** press **Add URI** and paste exactly: `http://localhost:8765/oauth2callback`
   - Press **Create**. Google shows a **Client ID** and a **Client secret**. Keep this window open, you need both in the next step.

Keep the Client secret to yourself: don't post it anywhere or send it to anyone.

## Step 4. Start Mail Radar and connect your mail

1. In Terminal, go to the app folder. Type `cd ` (with a space), then drag the `mail-dashboard` folder from Finder into the Terminal window, and press Enter.
2. Start the app:

   ```
   npm start
   ```

   Leave this Terminal window open while you use Mail Radar.
3. Open [http://localhost:8765](http://localhost:8765) in Chrome or Safari.
4. Paste the **Client ID** and **Client secret** from Google Cloud into the form and press the button below them. They are saved only on your computer.
5. Press **Подключить Gmail через Google** ("Connect Gmail through Google"), choose your account and allow access. Google may warn that the app is not verified: that is your own app, so press **Continue**.

That's it. The first check reads your recent mail and can take a few minutes; the owl shows the progress.

## Optional: a Mac app with notifications

To start Mail Radar from the Dock instead of Terminal and get notifications about important mail, run this once in Terminal, inside the `mail-dashboard` folder:

```
mac/build-app.sh
```

It creates **Mail Radar** in your *Applications* folder. Open it, keep it in the Dock, and allow its notifications in **System Settings → Notifications**.

## What Mail Radar does with your mail

- Everything runs on your computer. Mail Radar listens only on `localhost`, so other devices can't open it.
- Letters are read by the local model in Ollama. Nothing goes to ChatGPT, Gemini or any other online AI.
- Only short summaries, categories, dates and counts are saved, in the `.data` folder next to the app. Full letters are not stored.
- Mail Radar does change a few things in Gmail, and you can undo all of them:
  - it marks a letter as read after you have seen it for a second;
  - **Archive** moves a letter out of the inbox;
  - the trash button moves it to the Gmail Trash, where Gmail keeps it for 30 days.
- It can add events from your letters to your Google Calendar, and only does so after you confirm.

More detail: [PRIVACY.md](outputs/mail-dashboard/PRIVACY.md).

## Everyday use

- **Start:** open the Mail Radar app, or run `npm start` in the app folder and open [http://localhost:8765](http://localhost:8765).
- **Stop:** the power button in the top right corner of the page, or close the Terminal window.
- **Another Gmail account:** the **+** next to your address at the top.
- **Settings:** the **⋯** button, in folding sections: the look (theme, style, font, text size, colour), the owl (its kind, sounds, volume) and developer tools (owl debug panel, clearing the cache).
- **How often to check mail:** the owl's line says when mail was last checked and when the next check is; the interval is in **⋯ → Почта**.
- **The model at work:** its dot in the header blinks while it works; hover it to see what it is doing. After each check, and as you scroll, the model prepares letter details and reply drafts ahead of time (for the account open on the page first), so they open at once; a quiet line and a small pale bar by the owl show how far it has got.
- **Notifications:** the bell at the top; a crossed-out bell means they are off, a click turns them on.
- **Archive, delete, undo:** `Cmd+]` archives the selected letter (in the archive tab it brings it back), `Cmd+Backspace` moves it to the Trash. Letters handled in a row leave together half a second after the last one, and the notice at the bottom ("5 letters archived") has **Отменить**, which brings the whole batch back.
- **Deleted letters:** the trash-can tab keeps letters you deleted from Mail Radar for 30 days; `Cmd+]` or the arrow on a card brings one back where it was.
- **Replying:** letters that wait for an answer have two blue icons on the card, and **Ждут ответа** above the list shows only them. The pencil writes a quick draft with the local model (with ready phrases to add), the speech bubble opens ChatGPT with the letter and a ready prompt; **Ответить** in the letter's details opens the full draft below them. Drafts come in the language of the letter; for a letter that is not in Russian the switch in the reply box (e.g. **EN | RU**) shows the Russian version and back; if you edit the text, the other version is translated again. **Надиктовать** types what you say (in Russian, or in the letter's language with the small button next to it), and **Улучшить** corrects your text and brings it to the style of your correspondence with this person, in the same language; **Вернуть** undoes it. If the reply is not in the language of the letter, a warning offers to translate it. So you can dictate in Russian, press **Улучшить**, then **Перевести**, and send. Dictation uses your browser: Mail Radar asks before any sound leaves your computer. **Отправить** sends the reply in the same Gmail thread after a second press.
- **Original text:** open a letter's details and press **Показать оригинал** to read the full text of the letter.
- **Check mail now:** pull the page down at the very top (or swipe up with two fingers on the trackpad).

## If something doesn't work

- **"Ollama is not running" or no summaries:** open the Ollama app and check that the llama icon is in the menu bar.
- **Google asks you to connect again after a week:** while your Google Cloud app is in *Testing* mode, Google lets it keep access for only 7 days. Press the reconnect button on the page. To stop this, publish the app on the **Audience** page in Google Cloud.
- **"Address already in use":** Mail Radar is already running. Open [http://localhost:8765](http://localhost:8765), or close the other Terminal window first.
- **Error about redirect URI:** in Google Cloud, check that the redirect address is exactly `http://localhost:8765/oauth2callback`.

## Removing Mail Radar

1. Delete the Mail Radar folder (and the *Mail Radar* app from *Applications*, if you built it).
2. Remove its access to your Google account at [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
3. Optionally delete the AI model with `ollama rm qwen3.5:4b` and uninstall Ollama.

## For developers

How the app works inside: [outputs/mail-dashboard/PROJECT_SUMMARY.md](outputs/mail-dashboard/PROJECT_SUMMARY.md) and [outputs/mail-dashboard/README.md](outputs/mail-dashboard/README.md). The pixel owl: [OWL.md](outputs/mail-dashboard/OWL.md).
