#!/usr/bin/env node
/**
 * Fall '26 invite blast — send from Bryan's own number via Messages.app
 *
 * DRY-RUN by default. Nothing is sent until you pass --send.
 *
 *   node pull-invitees.js
 *   node send-blast.js --template a
 *   node send-blast.js --template a --send --only +15103685413
 *   node send-blast.js --template a --send
 *
 * Flags:
 *   --template a|b|c   required for --send (see templates.js)
 *   --send             actually send
 *   --sms              use SMS (needs iPhone Text Message Forwarding)
 *   --skip-rsvpd       skip anyone marked already_rsvpd in invitees.tsv
 *   --limit N          first N with a phone
 *   --only +1...       single recipient (test)
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { RSVP_URL, WHATSAPP_URL, TEMPLATES } = require("./templates");

const args = process.argv.slice(2);
const SEND = args.includes("--send");
const USE_SMS = args.includes("--sms");
const SKIP_RSVPD = args.includes("--skip-rsvpd");
const SERVICE = USE_SMS ? "SMS" : "iMessage";

function argVal(flag) {
  const i = args.indexOf(flag);
  return i !== -1 ? args[i + 1] : null;
}

const TEMPLATE_KEY = (argVal("--template") || "a").toLowerCase();
const LIMIT = argVal("--limit") ? Number(argVal("--limit")) : Infinity;
const ONLY = argVal("--only");

const DIR = __dirname;
const IN_FILE = path.join(DIR, "invitees.tsv");
const LOG_FILE = path.join(DIR, "sent-log.tsv");
const APPLESCRIPT = path.join(DIR, "send.applescript");

const MIN_DELAY_MS = 12000;
const MAX_DELAY_MS = 25000;
const BUBBLE_DELAY_MS = 2000;

if (!TEMPLATES[TEMPLATE_KEY]) {
  console.error(`Unknown --template ${TEMPLATE_KEY}. Use a, b, or c.`);
  process.exit(1);
}

const template = TEMPLATES[TEMPLATE_KEY];

function loadInvitees() {
  if (!fs.existsSync(IN_FILE)) {
    console.error("No invitees.tsv — run: node pull-invitees.js");
    process.exit(1);
  }
  const lines = fs.readFileSync(IN_FILE, "utf8").split(/\r?\n/);
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const [name, phone, already] = line.split("\t");
    if (i === 0 && /^name$/i.test((name || "").trim())) continue;
    rows.push({
      name: (name || "").trim(),
      phone: (phone || "").trim(),
      alreadyRsvpd: /^\s*yes\s*$/i.test(already || ""),
    });
  }
  return rows;
}

function loadAlreadySent() {
  if (!fs.existsSync(LOG_FILE)) return new Set();
  const sent = new Set();
  for (const line of fs.readFileSync(LOG_FILE, "utf8").split(/\r?\n/)) {
    const phone = line.split("\t")[1];
    if (phone && phone.trim()) sent.add(phone.trim());
  }
  return sent;
}

function logSent(name, phone) {
  if (!fs.existsSync(LOG_FILE)) {
    fs.writeFileSync(LOG_FILE, "sent_at\tphone\tname\n", "utf8");
  }
  fs.appendFileSync(
    LOG_FILE,
    `${new Date().toISOString()}\t${phone}\t${name}\n`,
    "utf8"
  );
}

function firstName(name) {
  const cleaned = (name || "").replace(/\s*\([^)]*\)/g, "").trim();
  return cleaned.split(/\s+/)[0] || "there";
}

function personalize(body, name) {
  return body
    .replace(/\{first\}/g, firstName(name))
    .replace(/\{name\}/g, name);
}

function sendOne(phone, message) {
  execFileSync("osascript", [APPLESCRIPT, phone, message, SERVICE], {
    stdio: "pipe",
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min));

function bodyAlreadyHasLinks(body) {
  return body.includes(RSVP_URL) || body.includes(WHATSAPP_URL);
}

function smsCombined(body) {
  if (bodyAlreadyHasLinks(body)) return body;
  return `${body}\n\nRSVP: ${RSVP_URL}\nWhatsApp: ${WHATSAPP_URL}`;
}

(async function main() {
  const all = loadInvitees();
  const sentAlready = loadAlreadySent();

  let withPhone = all.filter((r) => r.phone);
  const noPhone = all.filter((r) => !r.phone);
  const rsvpd = withPhone.filter((r) => r.alreadyRsvpd);
  if (SKIP_RSVPD) withPhone = withPhone.filter((r) => !r.alreadyRsvpd);
  if (ONLY) withPhone = withPhone.filter((r) => r.phone === ONLY);

  const sample = personalize(template.body, "Alex Youngberg");

  console.log("============================================================");
  console.log(
    `Fall '26 blast — ${SEND ? "LIVE SEND" : "DRY RUN"} via ${SERVICE} / template ${TEMPLATE_KEY} (${template.label})`
  );
  console.log("============================================================");
  console.log(`Invitees in file:         ${all.length}`);
  console.log(`Have a phone:             ${all.filter((r) => r.phone).length}`);
  console.log(`Missing a number (skip):  ${noPhone.length}`);
  console.log(`Already RSVP'd:           ${rsvpd.length}${SKIP_RSVPD ? " (skipping)" : " (still texting unless --skip-rsvpd)"}`);
  if (sentAlready.size) console.log(`Already texted (skip):    ${sentAlready.size}`);
  console.log("");
  console.log("Sample (first = Alex):");
  if (USE_SMS || bodyAlreadyHasLinks(sample)) {
    console.log(smsCombined(sample));
  } else {
    console.log("  1) " + sample);
    console.log("  2) " + RSVP_URL);
    console.log("  3) " + WHATSAPP_URL);
  }
  console.log("");

  if (noPhone.length) {
    console.log("No number on file (text these yourself):");
    noPhone.forEach((r) => console.log("   • " + r.name));
    console.log("");
  }

  let count = 0;
  for (const r of withPhone) {
    if (count >= LIMIT) break;
    if (sentAlready.has(r.phone)) {
      console.log(`↷ skip (already texted): ${r.name}`);
      continue;
    }
    const body = personalize(template.body, r.name);
    count++;

    if (!SEND) {
      console.log(`[DRY] → ${r.name}`);
      continue;
    }

    try {
      if (USE_SMS || bodyAlreadyHasLinks(body)) {
        sendOne(r.phone, smsCombined(body));
      } else {
        sendOne(r.phone, body);
        await sleep(BUBBLE_DELAY_MS);
        sendOne(r.phone, RSVP_URL);
        await sleep(BUBBLE_DELAY_MS);
        sendOne(r.phone, WHATSAPP_URL);
      }
      logSent(r.name, r.phone);
      console.log(`✓ sent → ${r.name}`);
    } catch (err) {
      console.error(
        `✗ FAILED → ${r.name}: ${String(err.message || err).split("\n")[0]}`
      );
    }

    const wait = rand(MIN_DELAY_MS, MAX_DELAY_MS);
    if (count < Math.min(withPhone.length, LIMIT)) {
      console.log(`   …waiting ${(wait / 1000).toFixed(0)}s`);
      await sleep(wait);
    }
  }

  console.log("");
  if (!SEND) {
    console.log(`DRY RUN. Would text ${count} people.`);
    console.log("Test yourself first:");
    console.log(`   node send-blast.js --template ${TEMPLATE_KEY} --send --only +15103685413`);
  } else {
    console.log(`Done. Texted ${count} this run. Log: sent-log.tsv`);
  }
})();
