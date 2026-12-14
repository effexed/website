// Book by Book — monthly progress emails.
// Paste into a third Apps Script file named "Emails".
// One-time setup: pick "setupMonthlyEmails" in the function menu at the top and click Run (approve the permissions).
// To preview: pick "sendTestToMe" and click Run. It emails YOU the summary for the first reader who has an email.
// To stop the monthly emails: pick "stopMonthlyEmails" and click Run.

const SITE = "https://effexed.com";
const REPLY_TO = "bookbybook@effexed.com";
const BOOKS = [["Genesis",1,16],["Exodus",17,29],["Leviticus",30,38],["Numbers",39,50],["Deuteronomy",51,61],["Joshua",62,69],["Judges",70,76],["Ruth",77,77],["1 Samuel",78,87],["2 Samuel",88,95],["1 Kings",96,102],["2 Kings",103,110],["1 Chronicles",111,119],["2 Chronicles",120,131],["Ezra",132,134],["Nehemiah",135,138],["Esther",139,141],["Job",142,151],["Psalms",152,188],["Proverbs",189,198],["Ecclesiastes",199,202],["Song of Songs",203,204],["Isaiah",205,226],["Jeremiah",227,243],["Lamentations",244,244],["Ezekiel",245,260],["Daniel",261,264],["Hosea",265,268],["Joel",269,269],["Amos",270,272],["Obadiah",272,272],["Jonah",273,273],["Micah",274,275],["Nahum",276,276],["Habakkuk",277,277],["Zephaniah",278,278],["Haggai",279,279],["Zechariah",280,283],["Malachi",284,284],["Matthew",285,293],["Mark",294,298],["Luke",299,306],["John",307,313],["Acts",314,322],["Romans",323,327],["1 Corinthians",328,332],["2 Corinthians",333,336],["Galatians",337,338],["Ephesians",339,340],["Philippians",341,341],["Colossians",342,342],["1 Thessalonians",343,343],["2 Thessalonians",344,344],["1 Timothy",345,346],["2 Timothy",347,347],["Titus",348,348],["Philemon",348,348],["Hebrews",349,352],["James",353,353],["1 Peter",354,354],["2 Peter",355,355],["1 John",356,356],["2 John",357,357],["3 John",357,357],["Jude",357,357],["Revelation",358,365]]; // [book, first plan day, last plan day]

function setupMonthlyEmails() {
  stopMonthlyEmails();
  ScriptApp.newTrigger("sendMonthlySummaries").timeBased().onMonthDay(1).atHour(7).create();
  Logger.log("Monthly emails are set for the 1st of each month around 7 am.");
}

function stopMonthlyEmails() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "sendMonthlySummaries")
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

function sendMonthlySummaries() {
  readersWithEmail().forEach((r) => {
    try { sendSummary(r, r.email); } catch (e) { Logger.log("Could not email " + r.name + ": " + e); }
  });
}

function sendTestToMe() {
  const r = readersWithEmail()[0];
  if (!r) { Logger.log("No readers have an email yet."); return; }
  sendSummary(r, Session.getEffectiveUser().getEmail(), true);
  Logger.log("Sent a test summary for " + r.name + " to you.");
}

function readersWithEmail() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const s = ss.getSheetByName("Readers");
  if (!s) return [];
  return s.getDataRange().getValues().slice(1)
    .map((row) => ({ name: String(row[0]), email: String(row[5] || "").trim() }))
    .filter((r) => r.name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email))
    .map((r) => {
      const t = ss.getSheetByName("Reader – " + r.name);
      const v = t ? t.getRange(2, 3, 66, 1).getValues() : [];
      r.done = v.map((x, i) => (x[0] ? i : -1)).filter((i) => i >= 0);
      return r;
    });
}

function planDay(d) {
  if (d.getMonth() === 1 && d.getDate() === 29) d = new Date(d.getFullYear(), 2, 1);
  return Math.round((Date.UTC(2025, d.getMonth(), d.getDate()) - Date.UTC(2025, 0, 1)) / 864e5) + 1;
}

function sendSummary(r, to, isTest) {
  const today = planDay(new Date());
  const done = new Set(r.done);
  const n = done.size, pct = Math.round(n / 66 * 100);
  const due = BOOKS.map((b, i) => i).filter((i) => BOOKS[i][2] < today);
  const behind = due.filter((i) => !done.has(i));
  const current = BOOKS.find((b) => b[1] <= today && today <= b[2]);
  const ot = r.done.filter((i) => i < 39).length;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const month = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MMMM");

  let status;
  if (n === 66) status = "You've read all 66 books. Congratulations!";
  else if (!behind.length) status = "You're right on track with the plan. Well done!";
  else if (behind.length <= 3) status = "You're close! Just a few books to catch up on: " + behind.map((i) => BOOKS[i][0]).join(", ") + ".";
  else status = "The plan has covered " + due.length + " books so far this year. Wherever you are, keep going one book at a time.<br><br>“What makes the difference is not how many times you've been through the Bible, but how many times and how thoroughly the Bible has been through you.” — Gypsy Smith";

  const bar = '<div style="background:#e6e8eb;height:12px;width:100%;max-width:420px"><div style="background:#f2c94c;height:12px;width:' + pct + '%"></div></div>';
  const html =
    '<div style="font-family:Georgia,serif;color:#1e2023;max-width:520px">' +
    (isTest ? '<p style="color:#a00;font-family:Arial,sans-serif">[Test email — this is what ' + esc(r.name) + ' would receive]</p>' : "") +
    '<div style="border-left:6px solid #f2c94c;padding-left:14px">' +
    '<h2 style="margin:0 0 4px">Book by Book</h2>' +
    '<p style="margin:0;color:#555;font-family:Arial,sans-serif">Your ' + esc(month) + ' reading update</p></div>' +
    '<p style="font-family:Arial,sans-serif;font-size:16px">Hi ' + esc(r.name) + ',</p>' +
    '<p style="font-family:Arial,sans-serif;font-size:16px"><b>' + n + ' of 66 books read</b> (' + pct + '%)</p>' + bar +
    '<p style="font-family:Arial,sans-serif;font-size:15px;color:#333">Old Testament: ' + ot + ' of 39 &nbsp;·&nbsp; New Testament: ' + (n - ot) + ' of 27</p>' +
    '<p style="font-family:Arial,sans-serif;font-size:16px">' + status + '</p>' +
    (current ? '<p style="font-family:Arial,sans-serif;font-size:15px;color:#333">Today\'s plan is in <b>' + esc(current[0]) + '</b>.</p>' : "") +
    '<p><a href="' + SITE + '/reading?name=' + encodeURIComponent(r.name) + '" style="display:inline-block;background:#f2c94c;color:#1e2023;padding:10px 16px;text-decoration:none;font-family:Arial,sans-serif;font-weight:bold">Update my reading</a></p>' +
    '<p style="font-family:Arial,sans-serif;font-size:12px;color:#777">You signed up for updates at effexed.com. To stop these emails, just reply "stop".</p></div>';

  MailApp.sendEmail({
    to: to,
    subject: (isTest ? "[Test] " : "") + "Your Book by Book reading update: " + n + " of 66 books",
    htmlBody: html,
    name: "Book by Book",
    replyTo: REPLY_TO,
  });
}

// ---------- "Book by Book" menu in the Google Sheet ----------
// Adds a menu next to Help when the sheet is opened (reload the sheet after saving).

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Book by Book")
    .addItem("Send progress emails now", "sendNowWithConfirm")
    .addItem("Send progress email to one reader…", "sendOneReaderPrompt")
    .addItem("Send me a test email", "sendTestToMe")
    .addSeparator()
    .addItem("Delete a reader…", "deleteReaderPrompt")
    .addItem("Start the new year…", "startNewYearPrompt")
    .addToUi();
}

function sendNowWithConfirm() {
  const ui = SpreadsheetApp.getUi();
  const list = readersWithEmail();
  if (!list.length) { ui.alert("No readers have an email address yet."); return; }
  const ok = ui.alert("Send progress emails now?", "This sends a progress summary to " + list.length + " reader(s): " + list.map((r) => r.name).join(", ") + ".", ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  let sent = 0;
  list.forEach((r) => { try { sendSummary(r, r.email); sent++; } catch (e) { Logger.log(e); } });
  ui.alert("Sent " + sent + " of " + list.length + " emails.");
}

function deleteReaderPrompt() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt("Delete a reader", "Type the reader's name exactly as it appears in the Readers tab:", ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const name = res.getResponseText().trim();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const s = ss.getSheetByName("Readers");
  const vals = s ? s.getDataRange().getValues() : [];
  const i = vals.findIndex((row, k) => k > 0 && String(row[0]).toLowerCase() === name.toLowerCase());
  if (i < 1) { ui.alert('No reader named "' + name + '" was found.'); return; }
  const real = String(vals[i][0]);
  const ok = ui.alert("Delete " + real + "?", "This removes " + real + " from the website and deletes their reading record. It can't be undone.", ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    s.deleteRow(i + 1);
    const t = ss.getSheetByName("Reader – " + real);
    if (t) ss.deleteSheet(t);
  } finally { lock.releaseLock(); }
  ui.alert(real + " was deleted.");
}

function sendOneReaderPrompt() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt("Send to one reader", "Type the reader's name exactly as it appears in the Readers tab:", ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const name = res.getResponseText().trim().toLowerCase();
  const r = readersWithEmail().find((x) => x.name.toLowerCase() === name);
  if (!r) { ui.alert("No reader with that name has an email address on file."); return; }
  const ok = ui.alert("Send to " + r.name + "?", "This sends a progress summary to " + r.email + ".", ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  sendSummary(r, r.email);
  ui.alert("Sent to " + r.name + ".");
}
