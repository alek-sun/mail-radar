# Using Mail Radar

Everything you can do once Mail Radar is [set up](../README.md#setup).

- [Start and stop](#start-and-stop)
- [Checking mail](#checking-mail)
- [Working with letters](#working-with-letters)
- [Tabs and categories](#tabs-and-categories)
- [Calendar](#calendar)
- [Replying](#replying)
- [Connecting Gmail](#connecting-gmail)
- [Settings and the model](#settings-and-the-model)

## Start and stop

- **Start:** open the Mail Radar app: it is in the *Applications* folder in your home folder, in Launchpad and in Spotlight. Without the app, run `npm start` in `app` and open [http://localhost:8765](http://localhost:8765).
- **After moving the Mail Radar folder, or to get the app back:** double-click **Install Mail Radar** in the folder. Your settings and saved mail cards stay.
- **Stop:** press the power button in the top right corner, or close the Terminal window.

## Checking mail

- Mail is checked automatically. The line next to the owl says when it was last checked and when the next check is.
- **Check now:** at the very top of the page, pull it down, or swipe up with two fingers on the trackpad.
- **How often:** **⋯** → **Mail**.
- **How far back:** the slider above the list, from 1 to 30 days (7 at first).
- **Notifications:** press the bell at the top. A crossed-out bell means notifications are off. They come from the Mail Radar app, so they work only on a Mac with the app installed.

## Working with letters

- **Read a letter:** click its card or headline to see details. **Show original** shows the full text with its links, and **Open in Gmail** opens the letter in Gmail.
- **Find a letter:** type in the search field above the list. It looks through the open tab and highlights your words on the cards. You can also type the sender's email address or a part of it, such as a company domain (three characters or more). When a word is only in the letter's original subject or in the sender's address, the card shows that subject or address under the headline. If other tabs, the archive or the bin have matches too, **Also found in** below the list shows how many; click one to open it with the same search.
- **Spot attachments:** a paperclip next to the time means the letter has attachments. It is a guess until you open the details; then the card shows what the letter really has.
- **Copy a sign-in code:** when a letter brings a one-time code, its card shows the code with **Copy code** for 24 hours. If the app is not sure which number is the code, it shows nothing.
- **Copy an account number:** when a letter's text has an IBAN, its details show the full number with **Copy IBAN**, two numbers at most. Mail Radar checks that the number has no typing mistake, not whose account it is, so compare it with the invoice before you pay. Numbers inside attachments are not found, and **Marketing** letters have no button.
- **Deals:** the **Marketing** tab shows each offer in one line. **Open offer** (the ↗ button on a wide screen) goes to the shop's site; the button is there when the mailing has a link. A click anywhere else on the line, the headline too, shows the details. The same mailing has **Open offer** in other tabs too.
- **Deals that end soon:** offers whose last day is today or tomorrow are at the top of **Marketing**, under **Ends soon**. Those that end first come first.
- **See one sender's letters:** click the sender's name on a card, in **Marketing** too. The open tab shows only their letters, and **From: name** appears above the list. **Archive these** archives all the letters shown, with one **Undo**. Press × or `Esc` to get the full list back. Senders with exactly the same name are shown together.
- **Archive:** `Cmd+]` or the box icon on the card. In the archive tab, the same key brings a letter back.
- **Unsubscribe:** the envelope-with-minus icon on a mailing, or **Unsubscribe** in its details. It waits 6 seconds so you can undo. A mailing from **Marketing** then goes to the bin; any other letter stays and is marked **Unsubscribed**.
- **Mute a sender:** **Mute sender** in a letter's details. Letters from that address no longer show in Mail Radar, now or later. Letters in **Security** still do, and nothing changes in Gmail. To bring a sender back, press **⋯** → **Mail** → **Muted senders**.
- **Delete:** `Cmd+Backspace` or the bin icon. Deleted letters stay in the bin tab for 30 days.
- **Read and unread:** a letter is marked read, in Gmail too, once its card has been on screen for a second.
- **Clear what you have read:** **Archive read emails** above the list archives the read letters you see in the open tab, in Gmail too. With a search or a filter on, the other letters stay.
- **Start over:** **⋯** → **Mail** → **Restore archived and mark unread** brings archived letters back and marks saved letters unread, in Gmail too.
- **Undo:** the notice at the bottom has **Undo**. It brings back all the letters you have just moved. While the notice is there (about 6 seconds), `Cmd+Z` does the same, for every notice with **Undo**: a muted sender or a hidden event too. In a text field or a reply draft, `Cmd+Z` undoes your typing as usual.
- **If something fails:** when a letter could not be archived, deleted or brought back, the notice at the bottom says why and has **Try again**. The letter stays where it was.
- **All shortcuts:** the keyboard button at the top.

## Tabs and categories

- **Ready-made tabs:** **Security**, **Events** and **Finance** are offered in the **Add tabs** row, and later with **+** at the end of the tabs.
- **Your own tab:** press **+** and describe which letters belong there, or list words from the subject or the sender. The model sorts your letters into it.
- **Change or remove a tab:** open it. **Edit rule** (for your own tabs) and **Delete category** are above the list.
- **On a phone or in a narrow window** the tabs are one row: swipe it sideways to see the rest. **Marketing**, the archive, the bin and **+** are at its end.
- **Marketing, Archive and Deleted** are tabs with only an icon and a number. Open one, and the line above the list starts with its name, for example **Archive · 40 emails**. The name stays while you search.
- **Filter deals:** in **Marketing**, choose **All**, **Promotions**, **Deals** or **Best** above the list. **Delete all** moves the offers shown to the bin. **Pause deal search** makes mail checks skip newsletters; **Resume deal search** turns it back on.

## Calendar

- **Dates from letters** appear in the calendar and in the list of upcoming events. **3 months** shows two more months. After you move to another month, **Today** brings you back to the current one.
- **Add to Google Calendar:** press **Add to calendar**, check the short form and confirm. If the time overlaps another entry in your calendar, you see what and when. An account connected with an app password has **Open in Google Calendar** instead: you save the event there, and there are no overlap warnings. See [Connecting Gmail](#connecting-gmail).
- **Hide an event:** press the eye button. The letter and Google Calendar do not change. To bring the event back, open **Hidden events** under the list, or press **Show in calendar** in the letter details.
- **Move the letter from the calendar:** the **⋯** button next to the eye archives the letter or moves it to the bin.
- **Archived and deleted letters:** when you archive or delete a letter, its event is removed from Google Calendar too, if the calendar entry has the same title or you added it from Mail Radar since the app last started. An entry with only a similar title stays. Bring the letter back and the removed event returns. **Archive read emails** does not change Google Calendar.

## Replying

Letters that wait for an answer have two blue icons. **Awaiting reply** above the list shows only these letters. Once you have answered, the letter leaves this list and gets a **Replied** label. If you answered in Gmail itself, for example on your phone, this happens at the next mail check. The reply icons stay, in grey, in case you want to add something.

If a letter does not need an answer, press **No reply needed**: on the card while **Awaiting reply** is on, or in the letter details at any time. The letter leaves **Awaiting reply**, stays in the list and gets a **No reply needed** label. Nothing changes in Gmail. Press **Undo** in the message at the bottom, or **Awaiting reply again** in the letter details, to put it back.

1. Press the **pencil**. The app writes a short draft in the letter's language. On a wide screen it opens in a small window next to the pencil. On a phone or in a narrow window it opens below the letter, so you can read the letter while you answer. Press the pencil again to close it.
2. To read the draft in Russian, press **RU** in the switch at the top (for example **DE | RU**). Press the letter's language to switch back. For now the second language of the switch is always Russian: drafts are written for a Russian-speaking reader and translated into the letter's language.
3. To add a question, press one of the phrases under **You can add more**.
4. To write your own answer, press **Dictate** and speak, or just type.
5. **Improve** fixes mistakes and matches your earlier letters to this person. **Restore** brings your text back.
6. If your answer is not in the letter's language, the app offers to translate it.
7. Press **Send**, then press the same button again to confirm. By then it says **Confirm send**, or asks about the language if your answer is not in the letter's language. The reply goes into the same Gmail thread.
8. If you are done with the letter, press **Archive** in the **Reply sent** notice at the bottom. It works like **Archive** on the card, with **Undo**. The notice stays for about 6 seconds; if you do not press the button, the letter stays in the list. A letter that is already in the archive or the bin has no such button.

You can stop and come back later. Once you change the text, it is saved in your browser for up to 14 days, and the letter gets an **Unsent reply** label. To find such letters, press **Unsent reply** above the list: it shows only them, and it is there only when the open tab has at least one. The pencil or **Reply** opens your text again, even after you reload the page or switch accounts. If you archive or delete the letter, the saved text goes too; **Undo** brings it back.

The speech-bubble icon opens ChatGPT with the letter and a ready request instead.

## Connecting Gmail

There are two ways to connect a Gmail account. The page shows both when nothing is connected, and when you press **+** next to your address.

| | Your Google key | App password |
| --- | --- | --- |
| Setup | About 20 minutes in Google Cloud | About five minutes in your Google account |
| Mail: summaries, archive, bin, **Undo**, replies, unsubscribe | Yes | Yes |
| Google Calendar | Adds events, marks those you have, warns about overlaps | Only **Open in Google Calendar**: you save the event there |
| You need | A free Google Cloud project | 2-Step Verification |

- **With a Google key:** press **Set up step by step**. Each of the seven steps has a link to the right Google page. **Copy the redirect address** and **Load JSON file** save you typing. If Google shows an error, look for its name under the steps. If an error page of Mail Radar opens, its link takes you back to the step to fix. When the key is saved, further accounts need only **Connect Gmail through Google**.
- **With an app password:** press **Connect with an app password**, create the password in your Google account and paste its 16 letters with your address. Mail Radar tries it and saves it only if it works. Your normal Google password does not work here, and Mail Radar does not send it anywhere.
- **What an app password means:** it opens your whole mailbox. It is kept in a file on your computer that only your user account can read, but the file is not encrypted. You can revoke it at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) at any time.
- **Change the way later:** click your address at the top (or the tab of the open account), then **Change how it connects**. Your cards, hidden events and muted senders stay. Before the change Mail Radar checks that it finds the same letters the new way; if not, nothing changes and it tells you.
- **"Sign in again" at the top:** Google no longer accepts the saved access. Press it, then sign in or enter a new app password.
- **Disconnect:** the same menu → **Disconnect account**. Mail Radar asks first and says what will be removed; **Cancel** leaves everything as it is. The saved access is deleted from your computer, and with several accounts the local data of that account too. Nothing changes in Gmail.

## Settings and the model

- **Settings:** press **⋯**. The menu has the look (theme, language, style, font, text size, colour), the owl (kind, sounds, volume), and tools for developers, such as the owl debug panel with tabs for her facts, lines, charts and model requests.
- **Language:** **⋯** → **View** → **Language**. The page reloads in the new language at once; the model then translates the cards you already have, which takes a few minutes, and a notice tells you when it is done. The **On this day** sheet (click the clock) shows the holidays of that language's country.
- **Likes and dislikes:** the facts in **On this day** and what the owl and the mouse say have 👍 and 👎. A text goes away as soon as you rate it. A disliked one gives way to another and does not come back, and topics you like come up more often. To hide the buttons, turn off **⋯** → **More** → **Likes and dislikes**. To start over, press **Clear ratings** there. Your letters are not affected.
- **Another Gmail account:** press **+** next to your address at the top and choose how to connect it. See [Connecting Gmail](#connecting-gmail).
- **Disconnect an account:** click your address (with several accounts, the tab of the open one) and choose **Disconnect account**, then confirm. Letters in Gmail do not change.
- **Time spent on mail:** the line **Mail this week** under the clock shows how long you were busy with mail since Monday, in all accounts. Click it to see each day. A page that is just left open does not count.
- **If the model is missing:** the block **Set up the local model** appears with three steps: Ollama installed, Ollama running, model downloaded. It has a button for the step you are at: a link to ollama.com, **Start Ollama** (on a Mac; on Windows and Linux it says how to start it) or **Download the model**. The download goes on if you reload or close the page, but not if you stop Mail Radar. If something fails, the block says why and has **Try again**. Your letters stay in the list below, and the block goes away when all is ready.
- **Another model:** press the model's name at the top and choose one of the models installed in Ollama. **Download the model** always downloads the one that is chosen there.
- **On a phone or in a narrow window** the header becomes one row when you scroll down. The model is then just its dot with an arrow, and **Sign in again** is a key icon. The number of new letters is hidden for an account that does not fit: swipe the accounts sideways to see it. Scroll to the top to see the names again. On a small phone **+** is also only at the top, and on the narrowest ones a dot replaces the number of new letters while the key icon is shown.
- **What the model is doing:** its dot in the header blinks while it works. Point at the dot to see what it is doing. After each check the model prepares details and reply drafts in advance, so they open at once. By the owl, each job of the model (preparing letters, sorting a tab of your own) has its own line with a small pale bar.

---

[← Back to the README](../README.md)
