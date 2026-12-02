-- Sends one message by doing what a person does: open the conversation, paste the
-- text into the message field, wait for the link preview to load, press Return.
-- Messages only builds a link preview for text entered in its own window; a message
-- handed over with "send" gets none (tested Dec 2, 2026).
--
-- Usage: osascript send-paste.applescript "<recipient E.164>" "<message>" [<seconds to wait for the preview>]
-- Prints the title of the Messages window it sent in, so the run can log who it went to.
--
-- Needs: the Mac unlocked, and Accessibility permission for whatever runs this
-- (System Settings → Privacy & Security → Accessibility). Don't use the keyboard while it runs.
-- It replaces the clipboard.

on run argv
	set targetNumber to item 1 of argv
	set targetMessage to item 2 of argv
	set previewWait to 6
	if (count of argv) > 2 then set previewWait to (item 3 of argv) as number

	set the clipboard to targetMessage
	do shell script "open " & quoted form of ("sms:" & targetNumber)
	delay 2.5
	tell application "Messages" to activate
	delay 1

	tell application "System Events"
		if (name of first application process whose frontmost is true) is not "Messages" then error "Messages is not the front app; nothing was sent."
		tell process "Messages"
			keystroke "v" using command down
			delay previewWait
			if frontmost is false then error "Messages lost focus before sending; the text is left unsent in the message field."
			set winTitle to ""
			try
				set winTitle to name of window 1
			end try
			key code 36
		end tell
	end tell
	delay 1
	return winTitle
end run
