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
	startServer()
end open location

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
