#!/usr/bin/env node
/**
 * Which people on the invite list are not in Contacts yet? Read-only: changes nothing.
 *
 *   node check-contacts.js
 *
 * Matches on the last 10 digits of the phone number. Writes the missing ones to
 * contacts-missing.tsv (name, phone, first, last, nick) for add-contacts.js.
 * Needs permission for this app to read Contacts (macOS asks the first time).
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DIR = __dirname;
const last10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);

const raw = execFileSync("osascript", ["-e", 'tell application "Contacts" to get value of phones of every person'], { encoding: "utf8", timeout: 900000, maxBuffer: 64 * 1024 * 1024 });
const have = new Set(raw.split(",").map((x) => last10(x)).filter((x) => x.length === 10));

const rows = fs.readFileSync(path.join(DIR, "invitees-pending.tsv"), "utf8").split(/\r?\n/).filter(Boolean).slice(1)
  .map((l) => { const [name, phone, first] = l.split("\t"); return { name, phone, first }; });

// "Jonathan Brandon (JB)" -> Jonathan / Brandon; "Ivy" -> Ivy / (none); "AJ (with ZiZi)" -> AJ
function split(name) {
  const cleaned = name.replace(/\s*\([^)]*\)/g, "").replace(/"[^"]*"\s*/g, "").trim();
  const parts = cleaned.split(/\s+/);
  return { first: parts[0] || name, last: parts.slice(1).join(" ") };
}

const missing = rows.filter((r) => !have.has(last10(r.phone)));
console.log(`Contacts with a phone number: ${have.size} numbers`);
console.log(`Invite list: ${rows.length}   already in Contacts: ${rows.length - missing.length}   missing: ${missing.length}\n`);
const out = ["name\tphone\tfirst\tlast\tnick"];
for (const r of missing) {
  const s = split(r.name);
  // nick: the greeting name from the list when it differs from the first name (e.g. "Yogurt").
  out.push([r.name, r.phone, s.first, s.last, r.first && r.first !== s.first ? r.first : ""].join("\t"));
  console.log(`  ${r.name.padEnd(26)} ${r.phone.padEnd(15)} → would add as: ${s.first}${s.last ? " " + s.last : ""}`);
}
fs.writeFileSync(path.join(DIR, "contacts-missing.tsv"), out.join("\n") + "\n", "utf8");
console.log(`\nWrote contacts-missing.tsv`);
