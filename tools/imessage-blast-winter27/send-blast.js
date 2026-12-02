#!/usr/bin/env node
/**
 * 2K Fest Winter '27 — invite blast from Bryan's Mac via Messages.app
 * ----------------------------------------------------------------------------
 * DRY-RUN by default: prints exactly what it would send and sends nothing.
 *
 *   node send-blast.js                       # dry run
 *   node send-blast.js --send --only +15103685413    # one real test
 *   node send-blast.js --send                # send to everyone not yet texted
 *   node send-blast.js --send --sms          # send as SMS (one combined text)
 *   node send-blast.js --send --sms --retry-failed   # SMS only the ones that failed
 *   node send-blast.js --limit 5             # first 5 only
 *   node send-blast.js --pretend             # run the whole send path and write the
 *                                            # logs, but never touch Messages (test)
 *
 * Tracking (all files are git-ignored, they hold phone numbers):
 *   attempt-log.tsv   one row per bubble we tried to send: when, who, service,
 *                     which bubble, whether Messages accepted it, and any error.
 *   sent-log.tsv      people Messages accepted both bubbles for. Re-runs skip them.
 *   Then run:  node check-delivery.js   to see what was actually delivered.
 *
 * invitees-pending.tsv columns: name, phone (E.164), first (optional greeting name).
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// {first} = the "first" column, or the first word of the name.
// The RSVP link goes as its own bubble so iMessage shows the poster preview.
const MESSAGE =
  "Hey {first}! Winter 2K Fest is Jan 15–18 (MLK weekend) 🎶🔥 You're invited! " +
  "Please RSVP by Dec 10 to hold your spot and help us plan " +
  "(limited space, invite-only, so please DM me before inviting anyone else)";
// Trailing slash matters: /rsvp answers with a redirect, and iMessage then shows no preview.
const LINK = "https://2kfest.com/rsvp/";

// The Winter poster, sent as a picture before the text. Kept under ~/Pictures so Messages can read it.
// iMessage sends go through send-paste.applescript: it opens the conversation, pastes the
// text into the Messages window, waits for the link preview, and presses Return. That is the
// only way the RSVP link gets its poster preview (a message handed over with "send" gets none).
const PASTE_SCRIPT = path.join(__dirname, "send-paste.applescript");
const PREVIEW_WAIT_S = 3;     // seconds to let the preview load before pressing Return
const MAX_FAILS_IN_A_ROW = 3; // stop the run if this many sends fail back to back
const MIN_DELAY_MS = 12000;   // between people
const MAX_DELAY_MS = 25000;

const args = process.argv.slice(2);
const PRETEND = args.includes("--pretend");
const SEND = args.includes("--send") || PRETEND;
const USE_SMS = args.includes("--sms");
const RETRY_FAILED = args.includes("--retry-failed");
const SERVICE = USE_SMS ? "SMS" : "iMessage";
function argVal(flag) { const i = args.indexOf(flag); return i !== -1 ? args[i + 1] : null; }
const LIMIT = argVal("--limit") ? Number(argVal("--limit")) : Infinity;
const ONLY = argVal("--only");

const DIR = __dirname;
const P = PRETEND ? "pretend-" : "";
const IN_FILE = path.join(DIR, "invitees-pending.tsv");
const LOG_FILE = path.join(DIR, P + "sent-log.tsv");
const ATTEMPT_FILE = path.join(DIR, P + "attempt-log.tsv");
const REPORT_FILE = path.join(DIR, "delivery-report.tsv");
const APPLESCRIPT = path.join(DIR, "send.applescript");

function loadInvitees() {
  const rows = [];
  fs.readFileSync(IN_FILE, "utf8").split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [name, phone, first] = line.split("\t");
    if (i === 0 && /^name$/i.test((name || "").trim())) return;
    rows.push({ name: (name || "").trim(), phone: (phone || "").trim(), first: (first || "").trim() });
  });
  return rows;
}

function loadAlreadySent() {
  const sent = new Set();
  if (!fs.existsSync(LOG_FILE)) return sent;
  for (const line of fs.readFileSync(LOG_FILE, "utf8").split(/\r?\n/)) {
    const phone = line.split("\t")[1];
    if (phone && phone.trim() && phone.trim() !== "phone") sent.add(phone.trim());
  }
  return sent;
}

// Phones check-delivery.js marked as failed, for --retry-failed.
function loadFailed() {
  const failed = new Set();
  if (!fs.existsSync(REPORT_FILE)) return failed;
  const lines = fs.readFileSync(REPORT_FILE, "utf8").split(/\r?\n/).filter(Boolean);
  const head = lines[0].split("\t");
  const iPhone = head.indexOf("phone"), iVerdict = head.indexOf("verdict");
  for (const line of lines.slice(1)) {
    const c = line.split("\t");
    if (/^failed/i.test(c[iVerdict] || "")) failed.add((c[iPhone] || "").trim());
  }
  return failed;
}

const clean = (s) => String(s == null ? "" : s).replace(/[\t\r\n]+/g, " ").trim();
function appendRow(file, header, cols) {
  if (!fs.existsSync(file)) fs.writeFileSync(file, header.join("\t") + "\n", "utf8");
  fs.appendFileSync(file, cols.map(clean).join("\t") + "\n", "utf8");
}
const ATTEMPT_HEAD = ["attempted_at", "name", "phone", "service", "bubble", "result", "error", "text", "window"];
function logAttempt(r, bubble, result, error, text, win) {
  appendRow(ATTEMPT_FILE, ATTEMPT_HEAD, [new Date().toISOString(), r.name, r.phone, SERVICE, bubble, result, error || "", text, win || ""]);
}
function logSent(r) {
  appendRow(LOG_FILE, ["sent_at", "phone", "name", "service"], [new Date().toISOString(), r.phone, r.name, SERVICE]);
}

function personalize(template, r) {
  const first = r.first || (r.name || "").replace(/\s*\([^)]*\)/g, "").trim().split(/\s+/)[0] || "there";
  return template.replace(/\{first\}/g, first).replace(/\{name\}/g, r.name);
}

// Hands one message to Messages.app. Returns "" when accepted, or the error text.
// "Accepted" is not "delivered": check-delivery.js reads the real outcome afterwards.
function sendOne(phone, message, isFile) {
  if (PRETEND) return "";
  try {
    execFileSync("osascript", [APPLESCRIPT, phone, message, SERVICE], { stdio: "pipe", timeout: 30000 });
    return "";
  } catch (err) {
    const out = (err.stderr && err.stderr.toString()) || err.message || String(err);
    return clean(out).slice(0, 300) || "unknown AppleScript error";
  }
}

// Pastes the message into the Messages window and presses Return. Returns
// { err, win }: err is "" when it went through; win is the title of the conversation
// window it was sent in, which is logged so each send can be checked against the name.
function sendPaste(phone, message) {
  if (PRETEND) return { err: "", win: "(pretend)" };
  try {
    const out = execFileSync("osascript", [PASTE_SCRIPT, phone, message, String(PREVIEW_WAIT_S)], { stdio: "pipe", timeout: 45000 });
    return { err: "", win: clean(out.toString()) };
  } catch (err) {
    const out = (err.stderr && err.stderr.toString()) || err.message || String(err);
    return { err: clean(out).slice(0, 300) || "unknown AppleScript error", win: "" };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, PRETEND ? 0 : ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min));

(async function main() {
  const all = loadInvitees();
  const sentAlready = loadAlreadySent();
  const failed = RETRY_FAILED ? loadFailed() : null;

  let targets = all.filter((r) => r.phone);
  const noPhone = all.filter((r) => !r.phone);
  if (ONLY) {
    targets = targets.filter((r) => r.phone === ONLY);
    // A number that isn't in the list (e.g. your own, for a test) still gets the text.
    if (!targets.length) targets = [{ name: "Test (not in list)", phone: ONLY, first: "Bryan" }];
  }
  if (RETRY_FAILED) targets = targets.filter((r) => failed.has(r.phone));

  const mode = PRETEND ? "PRETEND (logs only, Messages untouched)" : SEND ? "LIVE SEND" : "DRY RUN";
  console.log("============================================================");
  console.log(`2K Fest Winter '27 blast — ${mode} via ${SERVICE}${RETRY_FAILED ? " — retrying failed only" : ""}`);
  console.log("============================================================");
  console.log(`Invitees in file:         ${all.length}`);
  console.log(`Have a phone number:      ${all.filter((r) => r.phone).length}`);
  console.log(`Missing a number (skip):  ${noPhone.length}`);
  if (RETRY_FAILED) console.log(`Marked failed in report:  ${failed.size}`);
  else if (sentAlready.size) console.log(`Already texted (skip):    ${sentAlready.size}`);
  console.log("");
  if (USE_SMS) console.log("SMS: one combined text per person:\n  " + MESSAGE + "\n  " + LINK);
  else console.log("Pasted into Messages, one text per person (blank line, then the link):\n  " + MESSAGE + "\n\n  " + LINK);
  console.log("");
  noPhone.forEach((r) => console.log("no number, text by hand: " + r.name));

  let count = 0, ok = 0, bad = 0, failsInARow = 0, lastWin = "";
  for (const r of targets) {
    if (count >= LIMIT) break;
    if (!RETRY_FAILED && sentAlready.has(r.phone)) { console.log(`↷ skip (already texted): ${r.name} ${r.phone}`); continue; }
    const msg = personalize(MESSAGE, r);
    count++;

    if (!SEND) {
      console.log(`[DRY] → ${r.name} <${r.phone}>`);
      if (USE_SMS) console.log(`        sms:  ${msg} ${LINK}`);
      else console.log(`        msg:  ${msg}\n\n              ${LINK}`);
      continue;
    }

    let errors = 0;
    if (USE_SMS) {
      const text = msg + "\n\n" + LINK;
      const e = sendOne(r.phone, text);
      logAttempt(r, "combined", e ? "applescript_error" : "accepted_by_messages", e, text);
      if (e) errors++;
    } else {
      // One text with the link at the end. Links sent by a script get no preview in
      // Messages (tested Dec 2, 2026), and a link on its own shows as an empty grey box,
      // so it rides inside the text. No picture is sent.
      const text = msg + "\n\n" + LINK;
      const res = sendPaste(r.phone, text);
      logAttempt(r, "text+link (pasted)", res.err ? "applescript_error" : "accepted_by_messages", res.err, text, res.win);
      if (res.err) errors++;
      else lastWin = res.win;
    }
    if (errors) {
      bad++; failsInARow++;
      console.error(`✗ FAILED → ${r.name} <${r.phone}> (see attempt-log.tsv)`);
      if (failsInARow >= MAX_FAILS_IN_A_ROW) { console.error(`\nStopping: ${failsInARow} sends failed in a row. Nothing more was sent.`); break; }
    } else {
      ok++; failsInARow = 0; logSent(r);
      console.log(`✓ sent → ${r.name} <${r.phone}>${lastWin ? `   [window: ${lastWin}]` : ""}`);
    }

    if (count < Math.min(targets.length, LIMIT)) {
      const wait = rand(MIN_DELAY_MS, MAX_DELAY_MS);
      if (!PRETEND) console.log(`   …waiting ${(wait / 1000).toFixed(0)}s`);
      await sleep(wait);
    }
  }

  console.log("\n------------------------------------------------------------");
  if (!SEND) {
    console.log(`DRY RUN complete. Would have texted ${count} people. Nothing was sent.`);
    console.log("Test first with:   node send-blast.js --send --only +15103685413");
  } else {
    console.log(`${PRETEND ? "PRETEND run" : "Done"}. Tried ${count}: ${ok} accepted by Messages, ${bad} failed to hand over.`);
    console.log(`Every attempt is in ${path.basename(ATTEMPT_FILE)}.`);
    if (!PRETEND) console.log("Wait a minute, then run:   node check-delivery.js");
  }
})();
