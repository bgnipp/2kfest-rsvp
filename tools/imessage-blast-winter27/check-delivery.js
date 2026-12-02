#!/usr/bin/env node
/**
 * 2K Fest Winter '27 — what actually happened to each invite text.
 * ----------------------------------------------------------------------------
 * Read-only. Sends nothing. Run it a minute or more after send-blast.js --send,
 * and again later (delivery receipts can arrive late):
 *
 *   node check-delivery.js
 *   node check-delivery.js --pretend      # read the pretend-* logs instead (test)
 *
 * It combines:
 *   - invitees-pending.tsv   everyone we meant to text
 *   - attempt-log.tsv        what send-blast.js tried, and any hand-over error
 *   - ~/Library/Messages/chat.db   what Messages recorded: sent, delivered, error code
 * and writes delivery-report.tsv (one row per person) plus a summary on screen.
 *
 * Reading chat.db needs Full Disk Access for whatever runs this (Terminal, or the
 * app Claude Code runs in): System Settings → Privacy & Security → Full Disk Access.
 * Without it the report still lists every attempt, with delivery marked "unknown".
 *
 * Verdicts:
 *   delivered            iMessage shows Delivered for every bubble
 *   sent (SMS)           went out as SMS/RCS; carriers give no delivery receipt
 *   sent, not delivered  accepted, no receipt yet (phone off, or check again later)
 *   failed (error N)     Messages recorded an error (22 = number is not on iMessage)
 *   failed (script)      Messages never accepted it; the error text is in the report
 *   unknown              accepted by Messages, but chat.db could not be read
 *   not attempted        in the list, never tried
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const PRETEND = process.argv.includes("--pretend");
const DIR = __dirname;
const P = PRETEND ? "pretend-" : "";
const IN_FILE = path.join(DIR, "invitees-pending.tsv");
const ATTEMPT_FILE = path.join(DIR, P + "attempt-log.tsv");
const REPORT_FILE = path.join(DIR, P + "delivery-report.tsv");
const CHAT_DB = path.join(process.env.HOME, "Library/Messages/chat.db");
const APPLE_EPOCH = 978307200; // seconds between 1970 and 2001

function readTsv(file) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.length);
  if (!lines.length) return [];
  const head = lines[0].split("\t");
  return lines.slice(1).map((l) => { const c = l.split("\t"); const o = {}; head.forEach((h, i) => (o[h] = c[i] || "")); return o; });
}
const last10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);

let dbReadable = null;
function dbRows(phone, sinceIso) {
  const n = last10(phone);
  if (!n || dbReadable === false) return null;
  const sinceNs = Math.floor((Date.parse(sinceIso) / 1000 - APPLE_EPOCH - 5)) * 1e9;
  const sql = `SELECT m.error, m.is_sent, m.is_delivered, ifnull(m.service,''),
      replace(replace(ifnull(m.text,''), char(10), ' '), char(9), ' ')
    FROM message m JOIN handle h ON h.ROWID = m.handle_id
    WHERE m.is_from_me = 1 AND m.date >= ${sinceNs}
      AND replace(replace(replace(replace(h.id,'+',''),'-',''),' ',''),'(','') LIKE '%${n}'
    ORDER BY m.date ASC;`.replace(/\s+/g, " ");
  try {
    const out = execFileSync("sqlite3", ["-readonly", "-separator", "\t", CHAT_DB, sql], { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "pipe"] });
    dbReadable = true;
    return out.split("\n").filter(Boolean).map((l) => { const [error, sent, delivered, service, text] = l.split("\t"); return { error: Number(error), sent: Number(sent), delivered: Number(delivered), service, text: text || "" }; });
  } catch (e) {
    if (dbReadable === null) dbReadable = false;
    return null;
  }
}

function bubbleVerdict(m) {
  if (m.error) return `failed (error ${m.error})`;
  if (m.delivered) return "delivered";
  if (/sms|rcs/i.test(m.service) && m.sent) return "sent (SMS)";
  if (m.sent) return "sent, not delivered";
  return "sent, not delivered";
}
const RANK = ["failed", "unknown", "sent, not delivered", "sent (SMS)", "delivered"];
const worst = (list) => list.slice().sort((a, b) => RANK.findIndex((r) => a.startsWith(r)) - RANK.findIndex((r) => b.startsWith(r)))[0];

const invitees = readTsv(IN_FILE);
const attempts = readTsv(ATTEMPT_FILE);
const byPhone = {};
for (const a of attempts) (byPhone[a.phone] = byPhone[a.phone] || []).push(a);

// Numbers that were texted but aren't in the list (e.g. a test to yourself) get a row too.
const listed = new Set(invitees.map((r) => r.phone));
const extras = Object.keys(byPhone).filter((p) => !listed.has(p)).map((p) => ({ name: byPhone[p][0].name, phone: p }));

const report = [];
for (const r of invitees.concat(extras)) {
  const tries = byPhone[r.phone] || [];
  const row = { name: r.name, phone: r.phone, verdict: "", services_tried: "", attempts: tries.length, first_attempt: "", last_attempt: "", detail: "" };
  if (!r.phone) { row.verdict = "not attempted"; row.detail = "no phone number"; report.push(row); continue; }
  if (!tries.length) { row.verdict = "not attempted"; report.push(row); continue; }
  row.first_attempt = tries[0].attempted_at; row.last_attempt = tries[tries.length - 1].attempted_at;
  row.services_tried = [...new Set(tries.map((t) => t.service))].join(" then ");

  // Judge the most recent round only (a retry replaces an earlier failure).
  const lastService = tries[tries.length - 1].service;
  let start = tries.length - 1;
  while (start > 0 && tries[start - 1].service === lastService && Date.parse(tries[start].attempted_at) - Date.parse(tries[start - 1].attempted_at) < 60000) start--;
  const round = tries.slice(start);
  const scriptErrors = round.filter((t) => t.result !== "accepted_by_messages");
  if (scriptErrors.length) {
    row.verdict = "failed (script)";
    row.detail = scriptErrors.map((t) => `${t.bubble}: ${t.error}`).join(" / ");
    report.push(row); continue;
  }
  const db = PRETEND ? null : dbRows(r.phone, round[0].attempted_at);
  if (db === null) { row.verdict = "unknown"; row.detail = PRETEND ? "pretend run, nothing was sent" : "accepted by Messages; chat.db not readable (Full Disk Access)"; report.push(row); continue; }
  if (!db.length) { row.verdict = "unknown"; row.detail = "accepted by Messages, but no message found in chat.db yet"; report.push(row); continue; }
  const verdicts = db.slice(-round.length).map(bubbleVerdict);
  row.verdict = worst(verdicts);
  row.detail = db.slice(-round.length).map((m, i) => `${round[i] ? round[i].bubble : "bubble"}: ${verdicts[i]} via ${m.service || "?"}`).join(" / ");
  report.push(row);
}

const head = ["name", "phone", "verdict", "services_tried", "attempts", "first_attempt", "last_attempt", "detail"];
fs.writeFileSync(REPORT_FILE, head.join("\t") + "\n" + report.map((r) => head.map((h) => String(r[h]).replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n") + "\n", "utf8");

const counts = {};
for (const r of report) { const k = r.verdict.replace(/ \(error \d+\)/, " (error)"); counts[k] = (counts[k] || 0) + 1; }
console.log("============================================================");
console.log(`Winter '27 blast — delivery report${PRETEND ? " (PRETEND logs)" : ""}`);
console.log("============================================================");
console.log(`People in list: ${invitees.length}   attempts logged: ${attempts.length}`);
if (dbReadable === false) console.log("NOTE: could not read chat.db, so delivery is unknown. Grant Full Disk Access and run again.");
Object.keys(counts).sort().forEach((k) => console.log(`  ${String(counts[k]).padStart(3)}  ${k}`));
const failedRows = report.filter((r) => r.verdict.startsWith("failed"));
if (failedRows.length) {
  console.log("\nFailed:");
  failedRows.forEach((r) => console.log(`  ✗ ${r.name} ${r.phone} — ${r.verdict} — ${r.detail}`));
  console.log("\nRetry those as SMS:   node send-blast.js --send --sms --retry-failed");
}
const pending = report.filter((r) => r.verdict === "sent, not delivered");
if (pending.length) { console.log("\nSent, no delivery receipt yet (check again later):"); pending.forEach((r) => console.log(`  ~ ${r.name} ${r.phone}`)); }
console.log(`\nFull report: ${path.basename(REPORT_FILE)}`);
