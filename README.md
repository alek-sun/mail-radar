<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/banner-dark.png">
    <img src="docs/screenshots/banner-light.png" alt="Mail Radar: your Gmail, read by an AI that lives on your own computer" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="#your-privacy"><img alt="AI: 100% local" src="https://img.shields.io/badge/AI-100%25_local-2457c5?style=flat-square"></a>
  <a href="https://ollama.com"><img alt="Runs on Ollama" src="https://img.shields.io/badge/runs_on-Ollama-2457c5?style=flat-square&logo=ollama&logoColor=white"></a>
  <a href="https://nodejs.org"><img alt="Node.js 22.9 or newer" src="https://img.shields.io/badge/Node.js-22.9%2B-2457c5?style=flat-square&logo=nodedotjs&logoColor=white"></a>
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
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/film-dark.gif">
    <img src="docs/screenshots/film-light.gif" alt="Animation: Mail Radar checks the mail and two new letters appear with short summaries; a letter opens with its main points; a German reply draft is written; an appointment is added to Google Calendar" width="900">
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
      <b>Add to calendar</b> opens a short form. If the letter offers several times, they are ready to pick. If the time overlaps something in your calendar, you see what and when. The event goes to Google Calendar only after you confirm. This needs <a href="#setup">your own Google key</a>; with an app password the event opens in Google Calendar and you save it there.<br><br>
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

## Agent factory

Mail Radar is developed by a team of Claude Code agents on GitHub Actions. A PM agent proposes ideas, a developer agent builds them, a QA agent checks them in a browser on demo mail while a reviewer agent reads the code, and a writer agent updates the docs and adds what was learned to the [knowledge base](docs/knowledge/README.md). The owner decides with one tap in Telegram, or switches on the auto mode: one small improvement a day, merged only when every check is clean.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/factory/factory-map-dark.png">
  <img src="docs/factory/factory-map-light.png" alt="The path of a change: the PM agent brings an idea, the owner presses Do, the Developer agent builds it, a script opens the pull request, the QA agent checks it in a browser while the Reviewer agent reads the code, the owner presses Merge and the Writer agent updates the docs. 33 improvements shipped on 24–29 December 2026, usually 1 h 13 min from Do to merged, 19 without rework, about $4 each" width="100%">
</picture>

- How it works, with diagrams: [docs/factory/OVERVIEW.en.md](docs/factory/OVERVIEW.en.md).
- Full description and setup: [docs/factory/README.md](docs/factory/README.md).

## Setup

About **15 to 30 minutes**, once: it depends on how you connect Gmail.

You need:
- a Mac (Windows and Linux work too, but these steps are for macOS);
- a Gmail account;
- about 5 GB of free disk space for the AI model.

There are four steps. Click a step to open it.

<details>
<summary><b>Step 1. Install two free programs</b></summary>

1. **Node.js** runs Mail Radar. Go to [nodejs.org](https://nodejs.org), download the **LTS** version (22.9 or newer) and install it.
2. **Ollama** runs the AI model. Go to [ollama.com](https://ollama.com), download it, install it and open it. A small llama icon appears in the menu bar. You will download the model itself in step 3, with a button on the Mail Radar page.

</details>

<details>
<summary><b>Step 2. Download Mail Radar</b></summary>

1. On this GitHub page, press the green **Code** button, then **Download ZIP**.
2. Open the ZIP file and move the folder to a place you will remember, for example **Documents**.

</details>

<details>
<summary><b>Step 3. Start Mail Radar</b></summary>

1. In the Mail Radar folder, double-click **Install Mail Radar** (its full name ends with `.command`).
2. The first time, macOS says it can't check this file, because Mail Radar is not signed with Apple. Allow it once:
   - press **Done** (not *Move to Trash*);
   - open **System Settings → Privacy & Security**, scroll down to the line about *Install Mail Radar* and press **Open Anyway**;
   - confirm with your password or Touch ID.

   On macOS 14 or older: hold `Control`, click the file, choose **Open**, then **Open** again.
3. A Terminal window appears and works by itself: you don't type anything. If Node.js is missing or too old, a message offers to open nodejs.org. Install it and double-click **Install Mail Radar** again.
4. If macOS asks whether Terminal or Mail Radar may use files in your folder, press **Allow**. If it asks about notifications, allow them too: Mail Radar uses them for important mail.
5. The Mail Radar page opens in your browser. You can close the Terminal window.
6. Under **Set up the local model**, press **Download the model**. It downloads a few gigabytes and the page shows the progress. You can go on with the next step meanwhile.

The installer adds the **Mail Radar** app to the *Applications* folder inside your home folder. Next time, open it from Launchpad or Spotlight, or drag it to the Dock to keep it there.

</details>

<details>
<summary><b>Step 4. Connect Gmail</b></summary>

The page shows two ways. You can change the way later, and your saved cards stay.

**App password: about five minutes, no Google Cloud.** Everything works with your mail. Google Calendar is not connected: an event opens in Google Calendar and you save it there. A work account may not allow app passwords.

1. Press **Connect with an app password**.
2. Follow the links on the page: turn on 2-Step Verification in your Google account, then create an app password named *Mail Radar*.
3. Type your Gmail address, paste the 16 letters and press **Check and connect**.

An app password opens your whole mailbox, so keep it to yourself. Mail Radar saves it only on your computer.

**Your Google key: about 20 minutes, with Google Calendar.** You make a free key in Google Cloud. It looks technical, but you do it only once.

1. Press **Set up step by step**. The page leads you through seven steps, with a link to the right Google page in each.
2. In step 5, copy the redirect address with the button. It is `http://localhost:8765/oauth2callback`.
3. In step 6, load the file you got from Google with **Download JSON**. The key is saved only on your computer.
4. Press **Connect Gmail through Google**, choose your account and allow access. Google says the app is not verified. It is your own app, so press **Advanced** and go on.

Don't post the file or send it to anyone.

Done. As soon as the model is downloaded, the first check reads your recent mail. It can take a few minutes. The owl shows the progress.

All important letters are in one list at first. The row **Add tabs** above it offers **Security**, **Events** and **Finance**: press one to get a tab with those letters. Press × if you don't need them. Later you can add any of them, or your own tab, with **+** at the end of the tabs.

</details>

<details>
<summary><b>Windows, Linux, or a Mac without the app</b></summary>

1. Open a terminal and go to the folder `app` inside the Mail Radar folder.
2. Run `npm start` and keep this window open while you use Mail Radar.
3. Open [http://localhost:8765](http://localhost:8765) in your browser.

</details>

## Everyday use

- **Start:** open the Mail Radar app. Without it, run `npm start` in `app` and open [http://localhost:8765](http://localhost:8765).
- **Mail is checked automatically.** To check now, pull the page down at the very top.
- **Click a card** to read the details. The **pencil** writes a reply draft.
- **Archive** with `Cmd+]`, **delete** with `Cmd+Backspace`. **Undo** with `Cmd+Z` or the button while the notice is at the bottom.
- **Settings** are under **⋯**: theme, language, sounds, the owl and more.

Search, unsubscribing, muting senders, replies, settings: all of it is in the **[user guide](docs/GUIDE.md)**.

## Your privacy

- Everything runs on your computer. Only your own computer can open the page (`localhost`).
- Your letters are read by the AI model in Ollama, on your computer.
- If you connect Gmail with an app password, it is saved in the `.data` folder in a file only you can read, without encryption, and it goes only to Google's mail servers. Disconnecting the account deletes it.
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
- It adds events to Google Calendar only after you confirm. When you archive or delete a letter, it also removes that letter's event (an entry with the same title, or one added from Mail Radar since the app last started), and bringing the letter back restores it. With an app password it has no access to your calendar: **Open in Google Calendar** sends the event's title, date, time and place to Google when you click it.

More detail: [PRIVACY.md](app/PRIVACY.md).

## If something doesn't work

<details>
<summary>Mail Radar says its folder was moved</summary>

the app remembers where the Mail Radar folder was. Open the folder in its new place and double-click **Install Mail Radar** again. Your settings and saved mail cards stay.

</details>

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

while your Google Cloud app is in *Testing* mode, Google keeps access for only 7 days. Press **Sign in again** at the top of the page. To stop this, publish the app: step 4 of the guide on the page, press **+** next to your address to open it.

</details>

<details>
<summary>"Address already in use"</summary>

Mail Radar is already running. Open [http://localhost:8765](http://localhost:8765), or close the other Terminal window first.

</details>

<details>
<summary>An error about the redirect URI</summary>

in Google Cloud, check that the redirect address is exactly `http://localhost:8765/oauth2callback`. Step 5 of the guide on the page has a button that copies it.

</details>

<details>
<summary>Google does not accept the app password</summary>

check the address, then create a new app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) and paste all 16 letters. If that page is not available, turn on 2-Step Verification first. In a work account an administrator may have turned app passwords off: use a Google key instead.

</details>

<details>
<summary><b>Removing Mail Radar</b></summary>

1. Delete the Mail Radar folder. On a Mac, delete *Mail Radar* from the *Applications* folder in your home folder too.
2. Remove its access to your Google account at [myaccount.google.com/permissions](https://myaccount.google.com/permissions), or delete its app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
3. If you like, delete the AI model with `ollama rm qwen3.5:4b` and uninstall Ollama.

</details>

## For developers

- How the app works: [PROJECT_SUMMARY.md](app/PROJECT_SUMMARY.md) and the [technical README](app/README.md).
- The pixel owl: [OWL.md](app/OWL.md).
- The screenshots are made by [`readme-shots.mjs`](app/tools/readme-shots.mjs), the film at the top by [`readme-film.mjs`](app/tools/readme-film.mjs), and the banner, the “How it works” picture and the animated owl by [`readme-art.mjs`](app/tools/readme-art.mjs), on demo data.

## License

[MIT](LICENSE) © 2026 Irina Fediaeva. The bundled fonts keep their own licenses ([`fonts/*-LICENSE.txt`](app/fonts)), and the sound sources are listed in [`sounds/CREDITS*.txt`](app/sounds).
