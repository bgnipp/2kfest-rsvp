# Winter '27 invite blast

Texts the Winter '27 invite list from your own number through **Messages.app** on this Mac.
Used on December 2, 2026: 94 invites, no hand-over failures.

Phone lists, logs and run output stay on this Mac (see `.gitignore`). The repo is public.

## What gets sent

One text per person, pasted into the Messages window so the RSVP link gets its poster preview:

```
Hey {first}! Winter 2K Fest is Jan 15–18 (MLK weekend) 🎶🔥 You're invited! Please RSVP by
Dec 10 to hold your spot and help us plan (limited space, invite-only, so please DM me
before inviting anyone else)

https://2kfest.com/rsvp/
```

Things learned the hard way:

- A message handed to Messages with AppleScript `send` gets **no link preview**, only a grey
  "2kfest.com" box. Pasting the text into the window (`send-paste.applescript`) does get one,
  within a second or so.
- Use the full `https://2kfest.com/rsvp/` with the trailing slash.
- People who aren't on iMessage get it as a green SMS (needs Text Message Forwarding on the
  iPhone). SMS shows no preview and may deliver the link and the text as two messages.
- The preview text comes from the RSVP page's `og:title`, and iMessage shows only the title,
  so the deadline lives in the title.

## Where the list comes from

RSVP sheet → tab **Winter '27 Guests** (one row per person, with an `omit` checkbox) → tab
**Winter '27 send list** (name, phone, first), which leaves out omitted rows, people with no
number and anyone who has already RSVP'd. Download that tab as TSV to `invitees-pending.tsv`.

## Run

```bash
node check-contacts.js          # who on the list isn't in Contacts (read-only)
node add-contacts.js            # dry run; add --add to create the missing cards
node send-blast.js              # dry run: prints every message, sends nothing
node send-blast.js --send --only +15103685413    # one real test to yourself
node send-blast.js --send --limit 5              # first five
node send-blast.js --send                        # everyone not yet texted
./watch.sh                      # progress and sanity check while it runs
node check-ui.js                # delivery, read from the Messages window
node check-delivery.js          # delivery, read from Messages' database (needs Full Disk Access)
```

While `--send` or `check-ui.js` runs, leave the Mac unlocked with Messages in front and
don't use the keyboard: both work through the Messages window. They need **Accessibility**
permission for the app that runs them (System Settings → Privacy & Security).

Other flags for `send-blast.js`: `--sms` (hand over one combined text as SMS, no paste),
`--retry-failed` (only people `delivery-report.tsv` marks failed), `--pretend` (write the
logs without touching Messages).

## Tracking

| File | What it holds |
| --- | --- |
| `attempt-log.tsv` | Every attempt: time, name, number, text, result, error, and the title of the conversation window it was sent in |
| `sent-log.tsv` | Who has been texted. Re-runs skip them |
| `ui-delivery-report.tsv` | Per person: iMessage or text message, and delivered / read / not delivered |
| `delivery-report.tsv` | The same from Messages' database, when it can be read |
| `contacts-added.tsv` | Contact cards created or updated. Each is tagged in its note and put in a "2K Fest" group |

The send stops by itself after three failures in a row.
