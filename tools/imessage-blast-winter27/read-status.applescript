-- Read-only: opens the conversation with one number and returns the text Messages shows
-- in the transcript (last items), so the delivery line ("Delivered", "Read", "Not Delivered",
-- "Sent as Text Message") can be picked out. Types nothing and sends nothing.
on run argv
	set targetNumber to item 1 of argv
	do shell script "open " & quoted form of ("sms:" & targetNumber)
	delay 2.2
	set out to {}
	tell application "System Events"
		tell process "Messages"
			set winTitle to ""
			try
				set winTitle to name of window 1
			end try
			set allItems to entire contents of window 1
			repeat with e in allItems
				try
					set c to class of e as text
					if c is "static text" or c is "text area" or c is "group" or c is "button" then
						set v to ""
						try
							set v to (description of e) as text
						end try
						set v2 to ""
						try
							set v2 to (value of e) as text
						end try
						if v2 is not "" and v2 is not "missing value" then set end of out to c & ": " & v2
						if v is not "" and v is not c and v is not "text" and v is not "group" and v is not "button" then set end of out to c & " desc: " & v
					end if
				end try
			end repeat
		end tell
	end tell
	set AppleScript's text item delimiters to linefeed
	return "WINDOW: " & winTitle & linefeed & (out as text)
end run
