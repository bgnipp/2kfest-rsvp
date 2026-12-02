#!/usr/bin/env node
/**
 * Pull Fall '26 invite list from the RSVP spreadsheet into invitees.tsv
 * (name + E.164 phone). Git-ignored. Does not print phone numbers.
 *
 *   node pull-invitees.js
 *
 * Also flags people who already appear on the Fall '26 RSVPs tab so the
 * blast can skip them with --skip-rsvpd.
 */

const fs = require("fs");
const path = require("path");
const https = require("https");

const SHEET_ID = "10zdsrbqW_HDsNRY1iWonDB74V4p5CC1eo8ZQHe_gfAo";
const INVITE_GID = "1628686379";
const RSVP_GID = "1465757209"; // Fall '26 RSVPs (not the summer tab)
const OUT = path.join(__dirname, "invitees.tsv");

function fetchCsv(gid) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&gid=${gid}`;
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "User-Agent": "2kfest-invite-pull" } }, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for gid=${gid}`));
          res.resume();
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      })
      .on("error", reject);
  });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function digits(s) {
  let d = String(s || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d;
}

function e164(s) {
  const d = digits(s);
  return d.length === 10 ? `+1${d}` : "";
}

function rowsToObjects(rows) {
  if (!rows.length) return [];
  const header = rows[0].map((h) => (h || "").trim().toLowerCase());
  return rows.slice(1).map((r) => {
    const o = {};
    header.forEach((h, i) => {
      o[h] = (r[i] || "").trim();
    });
    return o;
  });
}

function nameKey(s) {
  return (s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

(async function main() {
  const [inviteRaw, rsvpRaw] = await Promise.all([
    fetchCsv(INVITE_GID),
    fetchCsv(RSVP_GID).catch(() => ""),
  ]);

  const invite = rowsToObjects(parseCsv(inviteRaw));
  const rsvps = rsvpRaw ? rowsToObjects(parseCsv(rsvpRaw)) : [];
  const rsvpNames = new Set(
    rsvps.map((r) => nameKey(r.name)).filter(Boolean)
  );

  const out = [["name", "phone", "already_rsvpd"]];
  let withPhone = 0;
  let noPhone = [];
  let already = 0;

  for (const r of invite) {
    const name = (r.name || "").trim();
    if (!name) continue;
    const phone = e164(r.phone);
    const alreadyRsvpd = rsvpNames.has(nameKey(name)) ? "yes" : "";
    if (alreadyRsvpd) already++;
    if (phone) withPhone++;
    else noPhone.push(name);
    out.push([name, phone, alreadyRsvpd]);
  }

  fs.writeFileSync(OUT, out.map((r) => r.join("\t")).join("\n") + "\n", "utf8");

  console.log(`Wrote ${out.length - 1} invitees → invitees.tsv`);
  console.log(`  with phone:     ${withPhone}`);
  console.log(`  missing phone:  ${noPhone.length}${noPhone.length ? " (" + noPhone.join(", ") + ")" : ""}`);
  console.log(`  already RSVP'd: ${already}`);
  console.log("Phones not printed. Next: node send-blast.js --template a");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
