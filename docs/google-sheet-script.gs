// Book by Book — collects verse rankings from the website into this Google Sheet.
// Paste this whole file into Extensions > Apps Script, set TOKEN, then Deploy > New deployment > Web app.

const TOKEN = "PASTE-YOUR-SECRET-PHRASE-HERE"; // must match SHEET_TOKEN in Cloudflare

const HEADERS = ["Received", "Day #", "Date", "Reading", "Verse of the day",
  "Their ranking (most important first)", "# ranked", "Why they chose", "Other verses suggested", "Name"];

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out({ error: "bad data" }); }
  if (d.token !== TOKEN) return out({ error: "unauthorized" });
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  // Prefix with ' so nothing a visitor types is treated as a formula
  const safe = (v) => (typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v);
  sheet.appendRow([new Date(), d.day, d.date, d.reading, d.verseOfDay, d.ranked, d.count, d.why, d.other, d.name].map(safe));
  return out({ ok: true });
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
