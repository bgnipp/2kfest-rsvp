# Fall '26 invite blast

Texts everyone on the **Fall '26 invite list** from your own number via
**Messages.app** on this Mac (iMessage, or SMS if Text Message Forwarding is on).

Same approach as last summer's blast in `../imessage-blast`. Dry-run by default.
Invite phones stay in git-ignored `invitees.tsv` / `sent-log.tsv`.

## Prereqs

- Mac signed into Messages as you (`bgnipp@gmail.com` / your iPhone number)
- First send: approve **Automation** for Terminal/Node → Messages
  (System Settings → Privacy & Security → Automation)
- For Android / SMS-only people: iPhone → Settings → Messages →
  **Text Message Forwarding** → this Mac

## Run

```bash
cd /Users/bryan/workspace/2ksignup/tools/imessage-blast-fall26

node pull-invitees.js
node send-blast.js --template a          # dry run — pick a, b, or c
node send-blast.js --template a --send --only +15103685413
node send-blast.js --template a --send
```

`--sms` sends one combined text instead of three iMessage bubbles.
`--skip-rsvpd` skips anyone already on the Fall RSVPs tab.
`--limit N` sends the first N with a phone.

Re-runs skip anyone in `sent-log.tsv`. Delete that file to reset.

## Undelivered (2026-09-13 blast)

23 iMessages never delivered (Messages.app error 22 — number not on iMessage).
The send script still wrote them to `sent-log.tsv` because AppleScript returned
before delivery failed. List is in `undelivered.tsv` (gitignored, same as the
send log). None had been retried as of 2026-09-18. Retry as SMS with `--sms`
once Text Message Forwarding is on.

## Templates

Edit copy in `templates.js`. `{first}` is the first word of the name
(parentheticals stripped, so `kevin (handyman)` → `kevin`).
