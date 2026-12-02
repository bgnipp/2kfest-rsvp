/**
 * Fall '26 invite text templates.
 *
 * Pick one with:  node send-blast.js --template a
 * Placeholders: {first}  {name}
 *
 * RSVP and WhatsApp URLs are sent as their own follow-up bubbles in iMessage
 * (so they get a link preview). SMS mode concatenates everything into one text.
 */

const RSVP_URL = "https://2kfest.com/rsvp/";
const WHATSAPP_URL = "https://chat.whatsapp.com/BhTU5u4LCcCAMQjmE06knH";

const TEMPLATES = {
  a: {
    label: "Short + clear",
    body:
      "Hey {first} — you're invited to Fall 2K Fest, Oct 23–26 in Murphys. " +
      "RSVP to secure your spot — limited capacity. Please fill this out, then join the WhatsApp so you get updates:\n\n" +
      RSVP_URL +
      "\n\n" +
      WHATSAPP_URL,
  },
  b: {
    label: "Warm / familiar",
    body:
      "Hey {first}! Fall 2K Fest is October 23–26 🎶🪩 You're invited. " +
      "Please RSVP so we can plan (invite-only, limited space — text me before bringing anyone new). " +
      "WhatsApp is where dates, rides, and last-minute stuff land:",
  },
  c: {
    label: "Casual",
    body:
      "{first}!! 2K Fall is Oct 23–26. Need you to RSVP, and hop in the WhatsApp for updates. Can't wait — Bryan",
  },
};

module.exports = { RSVP_URL, WHATSAPP_URL, TEMPLATES };
