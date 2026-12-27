<h1 align="center">Mail Radar</h1>

<p align="center"><b>Your Gmail, read by an AI that lives on your own computer.</b><br>
Only the letters that matter, each in two sentences, with the dates in a calendar.</p>

<p align="center">
  <a href="#setup-about-30-minutes">Setup</a> ·
  <a href="#everyday-use">Everyday use</a> ·
  <a href="#your-privacy">Privacy</a> ·
  <a href="#if-something-doesnt-work">Problems</a>
</p>

<p align="center"><img src="docs/screenshots/overview-light.png" alt="Mail Radar: the owl's strip, letters with short summaries, and a calendar with dates from the letters" width="900"></p>

<table align="center">
  <tr>
    <td align="center">🔒 <b>Private</b><br>The AI model runs on your computer.<br>Letters are not sent to an online AI.</td>
    <td align="center">🆓 <b>Free</b><br>No account,<br>no subscription.</td>
    <td align="center">🦉 <b>Friendly</b><br>A pixel owl sorts your mail<br>while it is checked.</td>
  </tr>
</table>

> The app speaks English, German, Spanish, French, Dutch and Russian. It starts in your browser's language; to switch, press **⋯** → **View** → **Language**. Summaries and the owl's lines follow the chosen language. This guide uses the English interface.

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

<p><img src="docs/screenshots/owl.png" alt="The owl dozes between checks and tells a fact about the mail"></p>

While mail is checked, the owl sorts letters and a mouse carries the progress bar to the cheese. Between checks the owl dozes. Click her and she tells you something about your mail or about owls. Press 👍 or 👎 on what she says: she repeats what you like more often and drops what you do not. She hoots when new letters arrive.

### Your look

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/overview-dark.png" alt="Dark theme during a mail check"><br>Dark theme</td>
    <td align="center"><img src="docs/screenshots/classic.png" alt="The plain Classic style"><br>Plain style</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings.png" alt="Settings menu with the owl section open: owl kinds, sounds, volume" width="320"><br>Settings: pick your owl, sounds and more</td>
    <td align="center"><img src="docs/screenshots/phone.png" alt="Phone layout" width="260"><br>On a phone</td>
  </tr>
</table>

<p align="center"><sub>All screenshots show made-up letters.</sub></p>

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
5. Press **Connect Gmail through Google**, choose your account and allow access. Google may say the app is not verified. It is your own app, so press **Continue**.

Done. The first check reads your recent mail and can take a few minutes. The owl shows the progress.

All important letters are in one list at first. The row **Add tabs** above it offers **Security**, **Events** and **Finance**: press one to get a tab with those letters. Press × if you don't need them. Later you can add any of them, or your own tab, with **+** at the end of the tabs.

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
- **How often:** **⋯** → **Mail**.
- **Notifications:** press the bell at the top. A crossed-out bell means notifications are off.

### Working with letters

- **Read a letter:** click its card or headline to see details. **Show original** shows the full text with its links, and **Open in Gmail** opens the letter in Gmail.
- **Find a letter:** type in the search field above the list. It looks through the open tab. If other tabs, the archive or the bin have matches too, **Also found in** below the list shows how many; click one to open it with the same search.
- **Spot attachments:** a paperclip next to the time means the letter has attachments. It is a guess until you open the details; then the card shows what the letter really has.
- **Copy a sign-in code:** when a letter brings a one-time code, its card shows the code with **Copy code** for 24 hours. If the app is not sure which number is the code, it shows nothing.
- **Deals:** the **Marketing** tab shows each offer in one line. **Open offer** (the ↗ button on a wide screen) goes to the shop's site; the button is there when the mailing has a link. A click anywhere else on the line, the headline too, shows the details. The same mailing has **Open offer** in other tabs too.
- **See one sender's letters:** click the sender's name on a card, in **Marketing** too. The open tab shows only their letters, and **From: name** appears above the list. **Archive these** archives all the letters shown, with one **Undo**. Press × or `Esc` to get the full list back. Senders with exactly the same name are shown together.
- **Archive:** `Cmd+]` or the box icon on the card. In the archive tab, the same key brings a letter back.
- **Unsubscribe:** the envelope-with-minus icon on a mailing, or **Unsubscribe** in its details. It waits 6 seconds so you can undo. A mailing from **Marketing** then goes to the bin; any other letter stays and is marked **Unsubscribed**.
- **Mute a sender:** **Mute sender** in a letter's details. Letters from that address no longer show in Mail Radar, now or later. Letters in **Security** still do, and nothing changes in Gmail. To bring a sender back, press **⋯** → **Mail** → **Muted senders**.
- **Delete:** `Cmd+Backspace` or the bin icon. Deleted letters stay in the bin tab for 30 days.
- **Undo:** the notice at the bottom has **Undo**. It brings back all the letters you have just moved.
- **If something fails:** when a letter could not be archived, deleted or brought back, the notice at the bottom says why and has **Try again**. The letter stays where it was.
- **All shortcuts:** the keyboard button at the top.

### Replying

Letters that wait for an answer have two blue icons. **Awaiting reply** above the list shows only these letters. Once you have answered, the letter leaves this list and gets a **Replied** label. If you answered in Gmail itself, for example on your phone, this happens at the next mail check. The reply icons stay, in grey, in case you want to add something.

1. Press the **pencil**. The app writes a short draft in the letter's language.
2. To read the draft in Russian, press **RU** in the switch at the top (for example **DE | RU**). Press the letter's language to switch back. For now the second language of the switch is always Russian: drafts are written for a Russian-speaking reader and translated into the letter's language.
3. To add a question, press one of the phrases under **You can add more**.
4. To write your own answer, press **Dictate** and speak, or just type.
5. **Improve** fixes mistakes and matches your earlier letters to this person. **Restore** brings your text back.
6. If your answer is not in the letter's language, the app offers to translate it.
7. Press **Send** twice. The reply goes into the same Gmail thread.

You can stop and come back later. Once you change the text, it is saved in your browser for up to 14 days, and the letter gets an **Unsent reply** label. To find such letters, press **Unsent reply** above the list: it shows only them, and it is there only when the open tab has at least one. The pencil or **Reply** opens your text again, even after you reload the page or switch accounts. If you archive or delete the letter, the saved text goes too; **Undo** brings it back.

The speech-bubble icon opens ChatGPT with the letter and a ready request instead.

### Settings and the model

- **Settings:** press **⋯**. The menu has the look (theme, language, style, font, text size, colour), the owl (kind, sounds, volume), and tools for developers, such as the owl debug panel with tabs for her facts, lines, charts and model requests.
- **Language:** **⋯** → **View** → **Language**. The page reloads in the new language at once; the model then translates the cards you already have, which takes a few minutes, and a notice tells you when it is done. The **On this day** sheet (click the clock) shows the holidays of that language's country.
- **Likes and dislikes:** the facts in **On this day** and what the owl and the mouse say have 👍 and 👎. A text goes away as soon as you rate it. A disliked one gives way to another and does not come back, and topics you like come up more often. To hide the buttons, turn off **⋯** → **More** → **Likes and dislikes**. To start over, press **Clear ratings** there. Your letters are not affected.
- **Another Gmail account:** press **+** next to your address at the top.
- **Time spent on mail:** the line **Mail this week** under the clock shows how long you were busy with mail since Monday, in all accounts. Click it to see each day. A page that is just left open does not count.
- **What the model is doing:** its dot in the header blinks while it works. Point at the dot to see what it is doing. After each check the model prepares details and reply drafts in advance, so they open at once. By the owl, each job of the model (preparing letters, sorting a tab of your own) has its own line with a small pale bar.

## Your privacy

- Everything runs on your computer. Only your own computer can open the page (`localhost`).
- Your letters are read by the AI model in Ollama, on your computer.
- Mail Radar saves only short summaries, categories, dates and counts, in the `.data` folder next to the app. Full letters are not saved.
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

- **The page says "Couldn't load your mail":** check that Mail Radar is still running on your computer, then press **Try again**. The page also tries again by itself every minute.
- **"Ollama is not running", or there are no summaries:** open the Ollama app. Check that the llama icon is in the menu bar.
- **Google asks you to connect again after a week:** while your Google Cloud app is in *Testing* mode, Google keeps access for only 7 days. Press the reconnect button on the page. To stop this, publish the app on the **Audience** page in Google Cloud.
- **"Address already in use":** Mail Radar is already running. Open [http://localhost:8765](http://localhost:8765), or close the other Terminal window first.
- **An error about the redirect URI:** in Google Cloud, check that the redirect address is exactly `http://localhost:8765/oauth2callback`.

## Removing Mail Radar

1. Delete the Mail Radar folder. If you built the Mac app, delete *Mail Radar* from *Applications* too.
2. Remove its access to your Google account at [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
3. If you like, delete the AI model with `ollama rm qwen3.5:4b` and uninstall Ollama.

## Agent factory

Mail Radar is developed by a team of Claude Code agents on GitHub Actions. A PM agent proposes ideas, a developer agent builds them, a QA agent checks them in a browser on demo mail, and a writer agent updates the docs. The owner makes every decision with one tap in Telegram.

![The Mail Radar agent factory](docs/factory/factory-diagram.png)

- How it works, with diagrams: [docs/factory/OVERVIEW.en.md](docs/factory/OVERVIEW.en.md).
- Full description and setup (in Russian): [docs/factory/README.md](docs/factory/README.md).

## For developers

- How the app works: [PROJECT_SUMMARY.md](outputs/mail-dashboard/PROJECT_SUMMARY.md) and the [technical README](outputs/mail-dashboard/README.md).
- The pixel owl: [OWL.md](outputs/mail-dashboard/OWL.md).
- The screenshots above are made by [`readme-shots.mjs`](outputs/mail-dashboard/tools/readme-shots.mjs) on demo data.

## License

[MIT](LICENSE) © 2026 Irina Fediaeva. The bundled fonts keep their own licenses ([`fonts/*-LICENSE.txt`](outputs/mail-dashboard/fonts)), and the sound sources are listed in [`sounds/CREDITS*.txt`](outputs/mail-dashboard/sounds).
