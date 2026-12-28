<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/banner-dark.png">
    <img src="docs/screenshots/banner-light.png" alt="Mail Radar: your Gmail, read by an AI that lives on your own computer" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="#your-privacy"><img alt="AI: 100% local" src="https://img.shields.io/badge/AI-100%25_local-2457c5?style=flat-square"></a>
  <a href="https://ollama.com"><img alt="Runs on Ollama" src="https://img.shields.io/badge/runs_on-Ollama-2457c5?style=flat-square&logo=ollama&logoColor=white"></a>
  <a href="https://nodejs.org"><img alt="Node.js 22 or newer" src="https://img.shields.io/badge/Node.js-22%2B-2457c5?style=flat-square&logo=nodedotjs&logoColor=white"></a>
  <img alt="6 languages" src="https://img.shields.io/badge/languages-6-2457c5?style=flat-square">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2457c5?style=flat-square"></a>
</p>

<p align="center"><b>Only the letters that matter, each in two sentences, with the dates in a calendar.</b></p>

<p align="center">
  <a href="#what-it-does">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#setup">Setup</a> ·
  <a href="docs/GUIDE.md">User guide</a> ·
  <a href="#your-privacy">Privacy</a> ·
  <a href="#if-something-doesnt-work">Problems</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
    <img src="docs/screenshots/overview-light.png" alt="Mail Radar during a mail check: the owl sorts letters with a magnifier, letters with short summaries, and a calendar with dates from the letters" width="900">
  </picture>
</p>

<table align="center">
  <tr>
    <td align="center" width="33%">🔒 <b>Private</b><br>The AI model runs on your computer.<br>Letters are not sent to an online AI.</td>
    <td align="center" width="33%">🆓 <b>Free</b><br>No account,<br>no subscription.</td>
    <td align="center" width="33%">🦉 <b>Friendly</b><br>A pixel owl sorts your mail<br>while it is checked.</td>
  </tr>
</table>

## What it does

### Two sentences instead of a long letter

<table>
  <tr>
    <td width="45%" valign="top">
      Mail Radar picks out the letters that matter: appointments, bills, deadlines, tickets, security alerts. Each one gets a headline and a two-sentence summary, with dates, times and amounts in bold.<br><br>
      Click a card to see the main points, what to do and the attachments. <b>Show original</b> shows the whole letter.<br><br>
      Letters are sorted into tabs. You start with a clean list and pick the tabs you need: security, events, finance or the rest. You can add your own tabs, for example "Home and bills" or "Trips". The model sorts letters into them, mailings from the <b>Marketing</b> tab too. <b>Edit rule</b> lets you rename a tab, change its description, or send every letter whose subject or sender contains a word straight into it.
    </td>
    <td><img src="docs/screenshots/details.png" alt="An open letter: summary, main points, what to do, an attachment and the original text"></td>
  </tr>
</table>

### Replies in the sender's language

<table>
  <tr>
    <td align="center"><img width="440" src="docs/screenshots/quick-reply.png" alt="Quick reply window: a German draft, a DE / RU switch, dictation, Improve and phrases to add"></td>
    <td width="50%" valign="top">
      Letters that wait for your answer are marked. The pencil writes a short draft in the letter's language, and <b>RU</b> shows it in Russian.<br><br>
      Add a ready question with one click, dictate your own answer, or let the app tidy up your text in the style of your earlier letters to this person.<br><br>
      <b>Send</b> puts the reply into the same Gmail thread.
    </td>
  </tr>
</table>

### Dates go to your calendar

<table>
  <tr>
    <td width="50%" valign="top">
      Meetings, appointments, deadlines and tickets from your letters appear in the calendar and in the list of upcoming events.<br><br>
      <b>Add to calendar</b> opens a short form. If the letter offers several times, they are ready to pick. If the time overlaps something in your calendar, you see what and when. The event goes to Google Calendar only after you confirm.<br><br>
      The <b>eye</b> button, in the calendar and in the letter details, hides an event you do not need. The letter stays, and so does the event in Google Calendar if you have added it. To bring it back, open <b>Hidden events</b> under the list or press <b>Show in calendar</b> in the letter details. The <b>⋯</b> button next to the eye in the calendar moves the whole letter to the archive or the Gmail bin.
    </td>
    <td align="center"><img width="380" src="docs/screenshots/calendar.png" alt="Upcoming events with the form that adds an event to Google Calendar, with the times from the letter"></td>
  </tr>
</table>

### An owl keeps you company

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/owl-dark.gif">
    <img src="docs/screenshots/owl-light.gif" alt="Animation: the owl sorts letters with a magnifier while a mouse runs along the progress bar to the cheese; then the owl comments on it" width="900">
  </picture>
</p>

While mail is checked, the owl sorts letters and a mouse carries the progress bar to the cheese. Between checks the owl dozes. Click her and she tells you something about your mail or about owls. Press 👍 or 👎 on what she says: she repeats what you like more often and drops what you do not. She hoots when new letters arrive.

### Six languages

The app speaks English, German, Spanish, French, Dutch and Russian. It starts in your browser's language; to switch, press **⋯** → **View** → **Language**. Summaries and the owl's lines follow the chosen language. This guide uses the English interface.

### Your look

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/overview-dark.png" alt="Dark theme"><br>Dark theme</td>
    <td align="center"><img src="docs/screenshots/classic.png" alt="The plain Classic style"><br>Plain style</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings.png" alt="Settings menu with the owl section open: owl kinds, sounds, volume" width="320"><br>Settings: pick your owl, sounds and more</td>
    <td align="center"><img src="docs/screenshots/phone.png" alt="Phone layout" width="260"><br>On a phone</td>
  </tr>
</table>

<p align="center"><sub>All screenshots show made-up letters.</sub></p>

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/how-it-works-dark.png">
    <img src="docs/screenshots/how-it-works-light.png" alt="How Mail Radar works: new letters come from Gmail to your computer, where the AI model reads, sorts and sums them up and your page shows summaries, dates and reply drafts; a reply goes to Gmail when you press Send, an event goes to Google Calendar when you confirm it" width="900">
  </picture>
</p>

The model works on your computer, so your letters are not sent to an online AI. What can leave your computer, and when, is listed in [Your privacy](#your-privacy).

## Setup

About **30 minutes**, once.

You need:
- a Mac (Windows and Linux work too, but these steps are for macOS);
- a Gmail account;
- about 5 GB of free disk space for the AI model.

There are four steps. Click a step to open it.

<details>
<summary><b>Step 1. Install two free programs</b></summary>

1. **Node.js** runs Mail Radar. Go to [nodejs.org](https://nodejs.org), download the **LTS** version (22 or newer) and install it.
2. **Ollama** runs the AI model. Go to [ollama.com](https://ollama.com), download it, install it and open it. A small llama icon appears in the menu bar. You will download the model itself in step 4, with a button on the Mail Radar page.

</details>

<details>
<summary><b>Step 2. Download Mail Radar</b></summary>

1. On this GitHub page, press the green **Code** button, then **Download ZIP**.
2. Open the ZIP file and move the folder to a place you will remember, for example **Documents**.

The app is in the folder `outputs/mail-dashboard` inside it.

</details>

<details>
<summary><b>Step 3. Get a Google key</b></summary>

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

</details>

<details>
<summary><b>Step 4. Start Mail Radar and connect Gmail</b></summary>

1. Open the **Terminal** app: press `⌘ Space`, type *Terminal*, press Enter. Type `cd ` (with a space at the end). Drag the `mail-dashboard` folder from Finder into the Terminal window and press Enter.
2. Start the app:

   ```
   npm start
   ```

   Keep this Terminal window open while you use Mail Radar.
3. Open [http://localhost:8765](http://localhost:8765) in Chrome or Safari.
4. Under **Set up the local model**, press **Download the model**. It downloads a few gigabytes and the page shows the progress. You can go on with the next step meanwhile.
5. Paste the **Client ID** and **Client secret** into the form and press the button below it. They are saved only on your computer.
6. Press **Connect Gmail through Google**, choose your account and allow access. Google may say the app is not verified. It is your own app, so press **Continue**.

Done. As soon as the model is downloaded, the first check reads your recent mail. It can take a few minutes. The owl shows the progress.

All important letters are in one list at first. The row **Add tabs** above it offers **Security**, **Events** and **Finance**: press one to get a tab with those letters. Press × if you don't need them. Later you can add any of them, or your own tab, with **+** at the end of the tabs.

</details>

<details>
<summary><b>Optional: a Mac app with notifications</b></summary>

With the Mac app, you start Mail Radar from the Dock instead of Terminal, and you get notifications about important mail. In Terminal, inside the `mail-dashboard` folder, run once:

```
mac/build-app.sh
```

This adds **Mail Radar** to your *Applications* folder. Open it and allow its notifications in **System Settings → Notifications**.

</details>

## Everyday use

- **Start:** open the Mail Radar app, or run `npm start` in the app folder and open [http://localhost:8765](http://localhost:8765).
- **Mail is checked automatically.** To check now, pull the page down at the very top.
- **Click a card** to read the details. The **pencil** writes a reply draft.
- **Archive** with `Cmd+]`, **delete** with `Cmd+Backspace`. **Undo** is in the notice at the bottom.
- **Settings** are under **⋯**: theme, language, sounds, the owl and more.

Search, unsubscribing, muting senders, replies, settings: all of it is in the **[user guide](docs/GUIDE.md)**.

## Your privacy

- Everything runs on your computer. Only your own computer can open the page (`localhost`).
- Your letters are read by the AI model in Ollama, on your computer.
- Mail Radar saves only short summaries, categories, dates and counts, in the `.data` folder next to the app. Full letters are not saved.
- When you press **Download the model**, Ollama downloads it from its online library. No mail data goes there.
- It also counts how long you are active on its page, to show the time mail takes this week. Only seconds per day are saved, for the last 35 days.
- The addresses of senders you mute are saved in the same folder.
- So are the dates, titles and places of events you hide from the calendar.
- Your likes and dislikes are saved there too, together with the texts you rated. A rated fact about your mail may contain a sender's name.
- Replies you have changed but not sent are kept in your browser on this computer for up to 14 days.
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

<details>
<summary>The page says "Couldn't load your mail"</summary>

check that Mail Radar is still running on your computer, then press **Try again**. The page also tries again by itself every minute.

</details>

<details>
<summary>"Set up the local model" appears, or there are no summaries</summary>

the page shows what is missing: Ollama is not installed, not running, or the model is not downloaded. Press the button next to that step. If a download fails, the page says why and has **Try again**. On Windows and Linux, start Ollama yourself: the page tells you how.

</details>

<details>
<summary>Google asks you to connect again after a week</summary>

while your Google Cloud app is in *Testing* mode, Google keeps access for only 7 days. Press the reconnect button on the page. To stop this, publish the app on the **Audience** page in Google Cloud.

</details>

<details>
<summary>"Address already in use"</summary>

Mail Radar is already running. Open [http://localhost:8765](http://localhost:8765), or close the other Terminal window first.

</details>

<details>
<summary>An error about the redirect URI</summary>

in Google Cloud, check that the redirect address is exactly `http://localhost:8765/oauth2callback`.

</details>

<details>
<summary><b>Removing Mail Radar</b></summary>

1. Delete the Mail Radar folder. If you built the Mac app, delete *Mail Radar* from *Applications* too.
2. Remove its access to your Google account at [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
3. If you like, delete the AI model with `ollama rm qwen3.5:4b` and uninstall Ollama.

</details>

## Agent factory

Mail Radar is developed by a team of Claude Code agents on GitHub Actions. A PM agent proposes ideas, a developer agent builds them, a QA agent checks them in a browser on demo mail, and a writer agent updates the docs. The owner makes every decision with one tap in Telegram.

![The Mail Radar agent factory: the path of a change through agents, scripts and the owner, control from Telegram, and results for 23–28 December 2026](docs/factory/factory-map.png)

- How it works, with diagrams: [docs/factory/OVERVIEW.en.md](docs/factory/OVERVIEW.en.md).
- Full description and setup (in Russian): [docs/factory/README.md](docs/factory/README.md).

## For developers

- How the app works: [PROJECT_SUMMARY.md](outputs/mail-dashboard/PROJECT_SUMMARY.md) and the [technical README](outputs/mail-dashboard/README.md).
- The pixel owl: [OWL.md](outputs/mail-dashboard/OWL.md).
- The screenshots are made by [`readme-shots.mjs`](outputs/mail-dashboard/tools/readme-shots.mjs) and the banner, the “How it works” picture and the animated owl by [`readme-art.mjs`](outputs/mail-dashboard/tools/readme-art.mjs), on demo data.

## License

[MIT](LICENSE) © 2026 Irina Fediaeva. The bundled fonts keep their own licenses ([`fonts/*-LICENSE.txt`](outputs/mail-dashboard/fonts)), and the sound sources are listed in [`sounds/CREDITS*.txt`](outputs/mail-dashboard/sounds).
