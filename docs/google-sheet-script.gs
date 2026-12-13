// Book by Book — Google Sheet script for the website.
// 1) Verse rankings go to the first tab.
// 2) Reading progress: each reader gets a tab named "Reader – <name>" listing the 66 books, and the
//    "Readers" tab stores names and (scrambled) PINs. Don't rename those tabs.
// This is Code.gs; the reading-progress functions are in google-sheet-progress.gs (a second file named Progress).
// After pasting a new version: Save, then Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy.

const TOKEN = "PASTE-YOUR-SECRET-PHRASE-HERE"; // must match SHEET_TOKEN in Cloudflare

const HEADERS = ["Received", "Day #", "Date", "Reading", "Verse of the day",
  "Their ranking (most important first)", "# ranked", "Why they chose", "Other verses suggested", "Name"];

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out({ error: "bad data" }); }
  if (d.token !== TOKEN) return out({ error: "unauthorized" });
  if (d.action) return out(progress(d));
  return out(saveRanking(d));
}

function saveRanking(d) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  sheet.appendRow([new Date(), d.day, d.date, d.reading, d.verseOfDay, d.ranked, d.count, d.why, d.other, d.name].map(safe));
  return { ok: true };
}

// Prefix with ' so nothing a visitor types is treated as a formula
function safe(v) { return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v; }

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
