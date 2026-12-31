# Mail, server and data

- **A bulk action takes only the letters on the screen.** "Archive read emails" also took the letters that a search or "Awaiting reply" had hidden. (f4dc83f)
- **Match events by identity, not by likeness.** Archiving a letter deleted a similar event the person had made. An event goes with its letter only if the title is the same or Mail Radar added it. (6f2e184)
- **Try every feature with two accounts.** Attachments did not open in every account, because the link did not name the account of the letter. (2238c30)
- **Try both ways to connect: a Google key and an app password.** The second has no Calendar API, so links and forms take another path and lose data such as the event's time. (#81)
- **A mail check rewrites the lists.** A mark set by the person must survive it: "Unsubscribed" was wiped by the next check. (97baf61)
- **What the page empties, the server may still keep.** After disconnecting an account the list came back on the next poll. Change both sides or read the state from the server. (#50)
- **The server answers only its own page.** `route()` starts with the `Host` and `Origin` check; a new route goes below it and needs no check of its own. (8763adf)
- **A test and the server it starts must share a time zone.** Otherwise they disagree about today's date, and the test fails on CI only after midnight. (32099e0)
