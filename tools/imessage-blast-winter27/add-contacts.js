#!/usr/bin/env node
/**
 * Adds the people in contacts-missing.tsv (from check-contacts.js) to Contacts.
 *
 *   node add-contacts.js            # dry run: prints what it would do
 *   node add-contacts.js --add      # actually add them
 *
 * For each person:
 *   - if a contact with the same first and last name already exists, the phone number
 *     is added to that contact (no duplicate card);
 *   - otherwise a new card is made with first name, last name and mobile number.
 * Every card it touches gets a line in its note, "2K Fest Winter '27 invite list",
 * and goes into a "2K Fest" group, so they are easy to find or remove later.
 * Results are written to contacts-added.tsv.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ADD = process.argv.includes("--add");
const DIR = __dirname;
const TAG = "2K Fest Winter '27 invite list";

const rows = fs.readFileSync(path.join(DIR, "contacts-missing.tsv"), "utf8").split(/\r?\n/).filter(Boolean).slice(1)
  .map((l) => { const [name, phone, first, last, nick] = l.split("\t"); return { name, phone, first, last: last || "", nick: nick || "" }; });

const SCRIPT = `
on run argv
	set fn to item 1 of argv
	set ln to item 2 of argv
	set ph to item 3 of argv
	set tagText to item 4 of argv
	set nick to item 5 of argv
	tell application "Contacts"
		if not (exists group "2K Fest") then make new group with properties {name:"2K Fest"}
		set outcome to "created"
		set p to missing value
		if ln is not "" then
			set matches to (every person whose first name is fn and last name is ln)
			if (count of matches) > 0 then
				set p to item 1 of matches
				set outcome to "added number to existing card"
			end if
		end if
		if p is missing value then
			if ln is "" then
				set p to make new person with properties {first name:fn}
			else
				set p to make new person with properties {first name:fn, last name:ln}
			end if
		end if
		make new phone at end of phones of p with properties {label:"mobile", value:ph}
		if nick is not "" then set nickname of p to nick
		set oldNote to note of p
		if oldNote is missing value then set oldNote to ""
		if oldNote does not contain tagText then
			if oldNote is "" then
				set note of p to tagText
			else
				set note of p to oldNote & return & tagText
			end if
		end if
		add p to group "2K Fest"
		save
		return outcome
	end tell
end run`;
const scriptFile = path.join(DIR, ".add-contact.applescript");
fs.writeFileSync(scriptFile, SCRIPT, "utf8");

const log = ["name\tphone\tadded_as\tresult"];
let ok = 0, bad = 0;
for (const r of rows) {
  const as = `${r.first}${r.last ? " " + r.last : ""}`;
  if (!ADD) { console.log(`[DRY] would add ${as.padEnd(24)} ${r.phone}`); continue; }
  try {
    const out = execFileSync("osascript", [scriptFile, r.first, r.last, r.phone, TAG, r.nick], { encoding: "utf8", timeout: 120000 }).trim();
    ok++; log.push([r.name, r.phone, as, out].join("\t")); console.log(`✓ ${as} — ${out}`);
  } catch (e) {
    bad++; const msg = String((e.stderr && e.stderr.toString()) || e.message).replace(/\s+/g, " ").slice(0, 200);
    log.push([r.name, r.phone, as, "FAILED: " + msg].join("\t")); console.log(`✗ ${as} — ${msg}`);
  }
}
fs.unlinkSync(scriptFile);
if (ADD) { fs.writeFileSync(path.join(DIR, "contacts-added.tsv"), log.join("\n") + "\n", "utf8"); console.log(`\nDone: ${ok} added or updated, ${bad} failed. Log: contacts-added.tsv`); }
else console.log(`\nDRY RUN: ${rows.length} people. Run with --add to add them.`);
