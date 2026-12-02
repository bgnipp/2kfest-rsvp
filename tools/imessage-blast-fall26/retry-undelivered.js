#!/usr/bin/env node
/**
 * Retry Fall '26 invites that failed as iMessage (error 22) via SMS/RCS.
 *
 *   node retry-undelivered.js          # dry run
 *   node retry-undelivered.js --send
 *
 * Reads/writes undelivered.tsv. Skips anyone already marked in the retry column.
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { RSVP_URL, WHATSAPP_URL, TEMPLATES } = require("./templates");

const SEND = process.argv.includes("--send");
const DIR = __dirname;
const TSV = path.join(DIR, "undelivered.tsv");
const APPLESCRIPT = path.join(DIR, "send.applescript");
const CHAT_DB = path.join(process.env.HOME, "Library/Messages/chat.db");
const template = TEMPLATES.a;

const MIN_DELAY_MS = 12000;
const MAX_DELAY_MS = 25000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min));

function firstName(name) {
  const cleaned = (name || "").replace(/\s*\([^)]*\)/g, "").trim();
  return cleaned.split(/\s+/)[0] || "there";
}

function loadRows() {
  const lines = fs.readFileSync(TSV, "utf8").split(/\r?\n/).filter((l) => l.length);
  const header = lines[0].split("\t");
  const rows = lines.slice(1).map((line) => {
    const cols = line.split("\t");
    const o = {};
    header.forEach((h, i) => {
      o[h] = cols[i] || "";
    });
    return o;
  });
  return { header, rows };
}

function saveRows(header, rows) {
  const lines = [header.join("\t")];
  for (const r of rows) {
    lines.push(header.map((h) => r[h] || "").join("\t"));
  }
  fs.writeFileSync(TSV, lines.join("\n") + "\n", "utf8");
}

function last10(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  return d.slice(-10);
}

function latestStatus(phone) {
  const n = last10(phone);
  if (!n) return null;
  const sql = `
    SELECT m.error, m.is_sent, m.is_delivered, m.service, m.date
    FROM message m
    LEFT JOIN handle h ON h.ROWID = m.handle_id
    WHERE m.is_from_me = 1 AND replace(replace(h.id, '+', ''), '-', '') LIKE '%${n}'
    ORDER BY m.date DESC LIMIT 1;
  `.replace(/\s+/g, " ");
  try {
    const out = execFileSync(
      "sqlite3",
      ["-separator", "\t", CHAT_DB, sql],
      { encoding: "utf8", timeout: 5000 }
    ).trim();
    if (!out) return null;
    const [error, is_sent, is_delivered, service] = out.split("\t");
    return {
      error: Number(error),
      sent: Number(is_sent),
      delivered: Number(is_delivered),
      service,
    };
  } catch {
    return null;
  }
}

function sendOne(phone, message) {
  execFileSync("osascript", [APPLESCRIPT, phone, message, "SMS"], {
    stdio: "pipe",
  });
}

(async function main() {
  const { header, rows } = loadRows();
  if (!header.includes("retry")) header.push("retry");

  const pending = rows.filter((r) => r.phone && !(r.retry || "").trim());
  console.log("============================================================");
  console.log(
    `Fall '26 SMS retry — ${SEND ? "LIVE SEND" : "DRY RUN"} / ${pending.length} remaining`
  );
  console.log("============================================================");
  pending.forEach((r) => console.log("  • " + r.name + "  " + r.phone));
  console.log("");

  if (!SEND) {
    console.log(`DRY RUN. Would SMS ${pending.length} people.`);
    console.log("   node retry-undelivered.js --send");
    return;
  }

  let ok = 0;
  let fail = 0;
  for (let i = 0; i < pending.length; i++) {
    const r = pending[i];
    const body = template.body.replace(/\{first\}/g, firstName(r.name)).replace(
      /\{name\}/g,
      r.name
    );
    try {
      sendOne(r.phone, body);
      await sleep(6000);
      const st = latestStatus(r.phone);
      if (st && st.delivered && !st.error) {
        r.retry = `2026-09-18 ${st.service} delivered`;
        ok++;
        console.log(`✓ delivered → ${r.name} (${st.service})`);
      } else if (st && st.error) {
        r.retry = `2026-09-18 ${st.service || "SMS"} failed error=${st.error}`;
        fail++;
        console.log(`✗ FAILED → ${r.name}: error ${st.error} (${st.service || "?"})`);
      } else {
        r.retry = "2026-09-18 SMS sent, delivery unknown";
        ok++;
        console.log(`~ sent → ${r.name} (no delivery status yet)`);
      }
    } catch (err) {
      r.retry = `2026-09-18 AppleScript failed`;
      fail++;
      console.log(
        `✗ FAILED → ${r.name}: ${String(err.message || err).split("\n")[0]}`
      );
    }
    saveRows(header, rows);

    if (i < pending.length - 1) {
      const wait = rand(MIN_DELAY_MS, MAX_DELAY_MS);
      console.log(`   …waiting ${(wait / 1000).toFixed(0)}s`);
      await sleep(wait);
    }
  }

  console.log("");
  console.log(`Done. Delivered/sent ${ok}, failed ${fail}. See undelivered.tsv`);
})();
