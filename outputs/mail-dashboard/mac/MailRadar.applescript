-- Mail Radar for macOS: starts the local server and opens the page, and shows notifications from the server.
-- PROJECT_DIR and NODE_DIR are filled in by build-app.sh.
property projectDir : "PROJECT_DIR"
property nodeDir : "NODE_DIR"

on run
	set queueDir to projectDir & "/.data/notify"
	set pending to ""
	try
		set pending to do shell script "ls -1 " & quoted form of queueDir & " 2>/dev/null | sort"
	end try
	if pending is not "" then
		-- The server queued notifications: show them and quit without opening anything.
		repeat with fileName in paragraphs of pending
			set filePath to queueDir & "/" & fileName
			try
				set msgLines to paragraphs of (do shell script "cat " & quoted form of filePath)
				do shell script "rm -f " & quoted form of filePath
				set theTitle to item 1 of msgLines
				set theSubtitle to ""
				set theBody to ""
				if (count of msgLines) > 1 then set theSubtitle to item 2 of msgLines
				if (count of msgLines) > 2 then
					set AppleScript's text item delimiters to linefeed
					set theBody to (items 3 thru -1 of msgLines) as text
					set AppleScript's text item delimiters to ""
				end if
				display notification theBody with title theTitle subtitle theSubtitle
				delay 0.4
			end try
		end repeat
		return
	end if
	if not folderFound() then return
	-- Launched by the user: start the server when it is not running, then open the page.
	startServer()
	openPage()
end run

-- A click on a notification or on the Dock icon lands here: bring the open Mail Radar tab in Chrome to the front instead of
-- opening another one. Chrome raises its last window on `activate`, so the window is raised after it (and by id: a
-- reference into `windows` points at another window once the order changes).
on openPage()
	try
		if application id "com.google.Chrome" is running then
			tell application id "com.google.Chrome"
				set found to missing value
				repeat with w in windows
					set tabIndex to 0
					repeat with t in tabs of w
						set tabIndex to tabIndex + 1
						set tabURL to URL of t
						if tabURL starts with "http://localhost:8765" or tabURL starts with "http://127.0.0.1:8765" then
							set found to {id of w, tabIndex}
							exit repeat
						end if
					end repeat
					if found is not missing value then exit repeat
				end repeat
				if found is not missing value then
					set theWindow to window id (item 1 of found)
					if minimized of theWindow then set minimized of theWindow to false
					set active tab index of theWindow to item 2 of found
					activate
					set index of theWindow to 1
					return
				end if
				if (count of windows) is 0 then make new window
				tell front window to make new tab with properties {URL:"http://localhost:8765"}
				activate
				set index of front window to 1
				return
			end tell
		end if
	end try
	open location "http://localhost:8765"
end openPage

-- mailradar://start from the page's «Включить сервер» button: the page reloads itself once the server answers.
on open location theURL
	if folderFound() then startServer()
end open location

-- The path is fixed when the app is built. If the project folder is not there any more, the app says so.
on folderFound()
	try
		do shell script "test -f " & quoted form of (projectDir & "/server.js")
		return true
	end try
	activate
	display dialog movedText() with title "Mail Radar" buttons {"OK"} default button 1 with icon caution
	return false
end folderFound

-- In the system language when Mail Radar speaks it, otherwise in English.
on movedText()
	set lang to "en"
	try
		set lang to do shell script "defaults read -g AppleLanguages | tr -cs 'A-Za-z-' '\\n' | grep -m1 . | cut -d- -f1"
	end try
	set oldPlace to linefeed & projectDir & linefeed & linefeed
	if lang is "ru" then return "Папку Mail Radar переместили, переименовали или удалили. Она была здесь:" & oldPlace & "Откройте папку Mail Radar на новом месте и дважды нажмите «Install Mail Radar»."
	if lang is "de" then return "Der Mail-Radar-Ordner wurde verschoben, umbenannt oder gelöscht. Er war hier:" & oldPlace & "Öffne den Mail-Radar-Ordner am neuen Ort und doppelklicke auf „Install Mail Radar“."
	if lang is "es" then return "La carpeta de Mail Radar se movió, se renombró o se eliminó. Estaba aquí:" & oldPlace & "Abre la carpeta de Mail Radar en su nueva ubicación y haz doble clic en «Install Mail Radar»."
	if lang is "fr" then return "Le dossier de Mail Radar a été déplacé, renommé ou supprimé. Il était ici :" & oldPlace & "Ouvre le dossier de Mail Radar à son nouvel emplacement et double-clique sur « Install Mail Radar »."
	if lang is "nl" then return "De map van Mail Radar is verplaatst, hernoemd of verwijderd. De map stond hier:" & oldPlace & "Open de map van Mail Radar op de nieuwe plek en dubbelklik op ‘Install Mail Radar’."
	return "The Mail Radar folder was moved, renamed or deleted. It was here:" & oldPlace & "Open the Mail Radar folder in its new place and double-click “Install Mail Radar”."
end movedText

on startServer()
	set httpStatus to "000"
	try
		set httpStatus to do shell script "curl -s -o /dev/null -w '%{http_code}' -m 2 http://127.0.0.1:8765/api/status"
	end try
	if httpStatus is not "200" then
		do shell script "cd " & quoted form of projectDir & " && export PATH=" & quoted form of nodeDir & ":$PATH && nohup npm start > /tmp/mail-radar.log 2>&1 &"
		repeat 20 times
			delay 0.5
			try
				if (do shell script "curl -s -o /dev/null -w '%{http_code}' -m 1 http://127.0.0.1:8765/api/status") is "200" then exit repeat
			end try
		end repeat
	end if
end startServer
