# Mail Radar

Mail Radar is a mail dashboard that runs **on your own computer**. It reads your Gmail and shows only the letters that matter, such as appointments, bills, deadlines and security alerts. Each letter gets a short summary, and its dates go into a calendar.

- **Private.** An AI model on your own computer reads your mail. Letters are not sent to an online AI.
- **Free.** You need no account and no subscription.
- **Friendly.** A pixel owl sorts your mail while it is checked.

> The app's buttons are in Russian. This guide is in English and gives each Russian button name with its meaning.

![Mail Radar: the owl's strip, letters with short summaries, and a calendar with dates from the letters](docs/screenshots/overview-light.png)

**Contents:** [What it does](#what-it-does) · [Setup](#setup-about-30-minutes) · [Everyday use](#everyday-use) · [Your privacy](#your-privacy) · [Problems](#if-something-doesnt-work) · [Removing](#removing-mail-radar)

## What it does

| | |
| --- | --- |
| **Short cards** | Each important letter gets a one-line headline and a two-sentence summary. Dates, times and amounts are in bold. Click a card to see the main points, what to do, and the attachments. |
| **Tabs** | Letters are sorted into tabs: events, finance, security and the rest. You can add your own tabs, for example "Home and bills" or "Trips". Newsletters, the archive and deleted letters have their own tabs. |
| **Calendar** | Dates from letters appear in the calendar on the right. One button adds an event to Google Calendar after you check it. |
| **Replies** | Letters that wait for your answer are marked. The app writes a short draft in the letter's language, and you can see it in Russian too. You can also dictate your own answer and let the app tidy it up. |
| **Looks** | Light and dark themes, a pixel style and a plain one, and a layout for phones. |

| A quick reply | Checking mail, dark theme | On a phone |
| --- | --- | --- |
| ![Quick reply window with a German draft, a DE / RU switch and phrases to add](docs/screenshots/quick-reply.png) | ![Dark theme during a mail check: the owl reads letters, a mouse runs along the progress bar](docs/screenshots/overview-dark.png) | ![Phone layout](docs/screenshots/phone.png) |

*The screenshots show made-up letters.*

## Setup (about 30 minutes)

You need:
- a Mac (Windows and Linux work too, but these steps are for macOS);
- a Gmail account;
- about 5 GB of free disk space for the AI model.

You do this once. There are four steps.

### Step 1. Install two free programs

1. **Node.js** runs Mail Radar. Go to [nodejs.org](https://nodejs.org), download the **LTS** version (22 or newer) and install it.
2. **Ollama** runs the AI model. Go to [ollama.com](https://ollama.com), download it, install it and open it. A small llama icon appears in the menu bar.
3. Download the AI model. Open the **Terminal** app: press `⌘ Space`, type *Terminal*, press Enter. Paste this line and press Enter:

   ```
   ollama pull qwen3.5:4b
   ```

   Wait until it says *success*. It downloads a few gigabytes.

### Step 2. Download Mail Radar

1. On this GitHub page, press the green **Code** button, then **Download ZIP**.
2. Open the ZIP file and move the folder to a place you will remember, for example **Documents**.

The app is in the folder `outputs/mail-dashboard` inside it.

### Step 3. Get a Google key

Google lets an app read your mail only with a key. You make this key yourself, for free, in Google Cloud. It looks technical, but you fill in the form only once.

1. Open [console.cloud.google.com](https://console.cloud.google.com) and sign in with your Gmail account. Accept the terms if asked.
2. At the top, open the project list, press **New project**, name it *Mail Radar* and press **Create**. Make sure the new project is selected.
3. Turn on two services. Open the menu ☰ → **APIs & Services** → **Library**. Search for **Gmail API** and press **Enable**. Do the same for **Google Calendar API**.
4. Open ☰ → **APIs & Services** → **OAuth consent screen** (it may be called **Google Auth Platform**).
   - Choose **External** and name the app *Mail Radar*.
   - Enter your email where asked and save.
   - Under **Audience** (or **Test users**), add your own Gmail address.
5. Open **Clients** (or **Credentials** → **Create credentials** → **OAuth client ID**):
   - Application type: **Web application**.
   - Under **Authorized redirect URIs**, press **Add URI** and paste exactly: `http://localhost:8765/oauth2callback`
   - Press **Create**. Google shows a **Client ID** and a **Client secret**. Keep this window open for the next step.

Keep the Client secret to yourself. Don't post it or send it to anyone.

### Step 4. Start Mail Radar and connect Gmail

1. In Terminal, type `cd ` (with a space at the end). Drag the `mail-dashboard` folder from Finder into the Terminal window and press Enter.
2. Start the app:

   ```
   npm start
   ```

   Keep this Terminal window open while you use Mail Radar.
3. Open [http://localhost:8765](http://localhost:8765) in Chrome or Safari.
4. Paste the **Client ID** and **Client secret** into the form and press the button below it. They are saved only on your computer.
5. Press **Подключить Gmail через Google** (Connect Gmail through Google), choose your account and allow access. Google may say the app is not verified. It is your own app, so press **Continue**.

Done. The first check reads your recent mail and can take a few minutes. The owl shows the progress.

### Optional: a Mac app with notifications

With the Mac app, you start Mail Radar from the Dock instead of Terminal, and you get notifications about important mail. In Terminal, inside the `mail-dashboard` folder, run once:

```
mac/build-app.sh
```

This adds **Mail Radar** to your *Applications* folder. Open it and allow its notifications in **System Settings → Notifications**.

## Everyday use

### Start and stop

- **Start:** open the Mail Radar app. Or run `npm start` in the app folder and open [http://localhost:8765](http://localhost:8765).
- **Stop:** press the power button in the top right corner, or close the Terminal window.

### Checking mail

- Mail is checked automatically. The line next to the owl says when it was last checked and when the next check is.
- **Check now:** at the very top of the page, pull it down, or swipe up with two fingers on the trackpad.
- **How often:** **⋯** → **Почта** (Mail).
- **Notifications:** press the bell at the top. A crossed-out bell means notifications are off.

### Working with letters

- **Read a letter:** click its card to see details. **Показать оригинал** (Show original) shows the full text.
- **Archive:** `Cmd+]` or the box icon on the card. In the archive tab, the same key brings a letter back.
- **Delete:** `Cmd+Backspace` or the bin icon. Deleted letters stay in the bin tab for 30 days.
- **Undo:** the notice at the bottom has **Отменить** (Undo). It brings back all the letters you have just moved.
- **All shortcuts:** the keyboard button at the top.

### Replying

Letters that wait for an answer have two blue icons. **Ждут ответа** (Waiting for a reply) above the list shows only these letters.

1. Press the **pencil**. The app writes a short draft in the letter's language.
2. To read the draft in Russian, press **RU** in the switch at the top (for example **DE | RU**). Press the letter's language to switch back.
3. To add a question, press one of the phrases under **Можно дописать** (You can add).
4. To write your own answer, press **Надиктовать** (Dictate) and speak, or just type.
5. **Улучшить** (Improve) fixes mistakes and matches your earlier letters to this person. **Вернуть** (Undo) brings your text back.
6. If your answer is not in the letter's language, the app offers to translate it.
7. Press **Отправить** (Send) twice. The reply goes into the same Gmail thread.

The speech-bubble icon opens ChatGPT with the letter and a ready request instead.

### Settings and the model

- **Settings:** press **⋯**. The menu has the look (theme, style, font, text size, colour), the owl (kind, sounds, volume), and tools for developers.
- **Another Gmail account:** press **+** next to your address at the top.
- **What the model is doing:** its dot in the header blinks while it works. Point at the dot to see what it is doing. After each check the model prepares details and reply drafts in advance, so they open at once. A small pale bar by the owl shows its progress.

## Your privacy

- Everything runs on your computer. Only your own computer can open the page (`localhost`).
- Your letters are read by the AI model in Ollama, on your computer.
- Mail Radar saves only short summaries, categories, dates and counts, in the `.data` folder next to the app. Full letters are not saved.
- Some things leave your computer only when you ask for them:
  - **ChatGPT button:** the text of that one letter goes to ChatGPT.
  - **Dictation:** your browser recognises speech. If it cannot do this on your computer, it sends the sound to its maker (Google for Chrome, Apple for Safari). Mail Radar asks you before the first time.
  - **Owl facts and the calendar:** Mail Radar asks Wikipedia about owls and public services about holidays. No mail data goes there.
- Mail Radar changes a few things in Gmail, and you can undo all of them:
  - it marks a letter as read after you have seen it for a second;
  - **archive** moves a letter out of the inbox;
  - **delete** moves it to the Gmail Trash, where Gmail keeps it for 30 days.
- It adds events to Google Calendar only after you confirm.

More detail: [PRIVACY.md](outputs/mail-dashboard/PRIVACY.md).

## If something doesn't work

- **"Ollama is not running", or there are no summaries:** open the Ollama app. Check that the llama icon is in the menu bar.
- **Google asks you to connect again after a week:** while your Google Cloud app is in *Testing* mode, Google keeps access for only 7 days. Press the reconnect button on the page. To stop this, publish the app on the **Audience** page in Google Cloud.
- **"Address already in use":** Mail Radar is already running. Open [http://localhost:8765](http://localhost:8765), or close the other Terminal window first.
- **An error about the redirect URI:** in Google Cloud, check that the redirect address is exactly `http://localhost:8765/oauth2callback`.

## Removing Mail Radar

1. Delete the Mail Radar folder. If you built the Mac app, delete *Mail Radar* from *Applications* too.
2. Remove its access to your Google account at [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
3. If you like, delete the AI model with `ollama rm qwen3.5:4b` and uninstall Ollama.

## For developers

- How the app works: [PROJECT_SUMMARY.md](outputs/mail-dashboard/PROJECT_SUMMARY.md) and the [technical README](outputs/mail-dashboard/README.md).
- The pixel owl: [OWL.md](outputs/mail-dashboard/OWL.md).
- The screenshots above are made by [`readme-shots.mjs`](outputs/mail-dashboard/tools/readme-shots.mjs) on demo data.
