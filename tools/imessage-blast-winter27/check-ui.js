#!/usr/bin/env node
/**
 * Delivery check by reading the Messages window (no database access needed).
 * Read-only: opens each conversation and reads what Messages shows. Sends nothing.
 *
 *   node check-ui.js              # everyone in sent-log.tsv
 *   node check-ui.js --limit 5
 *
 * For each person it looks for the invite bubble and reports:
 *   service   iMessage or Text Message (SMS), as Messages labels the bubble
 *   verdict   delivered / read / not delivered / sent as text (no receipt) /
 *             sent, no receipt shown / invite not found in the window
 * Only those facts are kept. The rest of each conversation is not saved or printed.
 * Writes ui-delivery-report.tsv. Needs Accessibility permission; don't use the Mac while it runs.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DIR = __dirname;
const args = process.argv.slice(2);
const li = args.indexOf("--limit");
const LIMIT = li !== -1 ? Number(args[li + 1]) : Infinity;
const MARK = "Winter 2K Fest is Jan 15";

const sent = fs.readFileSync(path.join(DIR, "sent-log.tsv"), "utf8").split(/\r?\n/).filter(Boolean).slice(1)
  .map((l) => { const c = l.split("\t"); return { phone: c[1], name: c[2] }; });

const rows = [["name", "phone", "window", "service", "verdict", "checked_at"]];
const counts = {};
let n = 0;
for (const p of sent) {
  if (n >= LIMIT) break;
  n++;
  let win = "", service = "", verdict = "";
  try {
    const out = execFileSync("osascript", [path.join(DIR, "read-status.applescript"), p.phone], { encoding: "utf8", timeout: 90000, maxBuffer: 16 * 1024 * 1024 });
    const lines = out.split("\n");
    win = (lines[0] || "").replace(/^WINDOW: /, "").trim();
    const invite = lines.filter((l) => l.includes(MARK) && /Your (iMessage|Text Message|SMS|RCS)/i.test(l));
    if (invite.length) service = /Your iMessage/i.test(invite[invite.length - 1]) ? "iMessage" : "Text Message";
    const statuses = lines.filter((l) => /^static text( desc)?: /.test(l)).map((l) => l.replace(/^static text( desc)?: /, "").trim());
    const notDelivered = lines.some((l) => /not delivered/i.test(l));
    const read = statuses.some((s) => /^Read\b/i.test(s));
    const delivered = statuses.some((s) => /^Delivered\b/i.test(s));
    if (!invite.length) verdict = "invite not found in the window";
    else if (notDelivered) verdict = "NOT DELIVERED";
    else if (read) verdict = "read";
    else if (delivered) verdict = "delivered";
    else if (service === "Text Message") verdict = "sent as text (no receipt)";
    else verdict = "sent, no receipt shown";
  } catch (e) {
    verdict = "could not read window: " + String(e.message || e).replace(/\s+/g, " ").slice(0, 80);
  }
  counts[verdict] = (counts[verdict] || 0) + 1;
  rows.push([p.name, p.phone, win, service, verdict, new Date().toISOString()]);
  console.log(`${String(n).padStart(3)}  ${p.name.padEnd(26)} ${service.padEnd(13)} ${verdict}`);
  fs.writeFileSync(path.join(DIR, "ui-delivery-report.tsv"), rows.map((r) => r.join("\t")).join("\n") + "\n", "utf8");
}
console.log("\nSummary:");
Object.keys(counts).sort().forEach((k) => console.log(`  ${String(counts[k]).padStart(3)}  ${k}`));
console.log("\nFull report: ui-delivery-report.tsv");
