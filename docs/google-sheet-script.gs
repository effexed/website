// Book by Book — Google Sheet script for the website.
// 1) Verse rankings go to the first tab.
// 2) Reading progress: each reader gets a tab named "Reader – <name>" listing the 66 books, and the
//    "Readers" tab stores names and (scrambled) PINs. Don't rename those tabs.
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

// ---------- Reading progress ----------

function readersSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName("Readers");
  if (!s) {
    s = ss.insertSheet("Readers");
    s.appendRow(["Name", "PIN (scrambled)", "Joined", "Failed tries", "Locked until"]);
    s.getRange(1, 1, 1, 5).setFontWeight("bold");
    s.setFrozenRows(1);
  }
  return s;
}
function findReader(s, name) {
  const vals = s.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) if (String(vals[i][0]).toLowerCase() === name.toLowerCase()) return { row: i + 1, v: vals[i] };
  return null;
}
function hash(name, pin) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, name.toLowerCase() + "|" + pin + "|" + TOKEN);
  return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
}
function tabName(name) { return "Reader – " + name; }

function checkPin(s, r, name, pin) {
  const now = new Date();
  if (r.v[4] && new Date(r.v[4]) > now) return { error: "locked" };
  if (hash(r.v[0], String(pin)) === r.v[1]) { s.getRange(r.row, 4, 1, 2).setValues([[0, ""]]); return null; }
  const fails = Number(r.v[3] || 0) + 1;
  const lock = fails >= 8 ? new Date(now.getTime() + 15 * 60000) : "";
  s.getRange(r.row, 4, 1, 2).setValues([[fails >= 8 ? 0 : fails, lock]]);
  return { error: fails >= 8 ? "locked" : "wrong pin" };
}

function progress(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const s = readersSheet();
    const name = String(d.name || "").trim();

    if (d.action === "list") {
      const vals = s.getDataRange().getValues().slice(1).map((r) => String(r[0])).filter(Boolean);
      return { ok: true, names: vals.sort((a, b) => a.localeCompare(b)) };
    }
    const r = name ? findReader(s, name) : null;

    if (d.action === "get") {
      if (!r) return { error: "no reader" };
      const t = ss.getSheetByName(tabName(r.v[0]));
      const v = t ? t.getRange(2, 3, 66, 1).getValues() : [];
      return { ok: true, name: r.v[0], days: v.map((x, i) => (x[0] ? i + 1 : 0)).filter(Boolean) };
    }

    if (d.action === "join") {
      if (r) return { error: "taken" };
      s.appendRow([safe(name), hash(name, String(d.pin)), new Date(), 0, ""]);
      const t = ss.insertSheet(tabName(name));
      const rows = [["#", "Book (dates)", "Read", "Checked on"]];
      const plan = Array.isArray(d.plan) ? d.plan : [];
      for (let i = 0; i < 66; i++) rows.push([i + 1, safe(String(plan[i] || "")), "", ""]);
      t.getRange(1, 1, rows.length, 4).setValues(rows);
      t.getRange(1, 1, 1, 4).setFontWeight("bold");
      t.setFrozenRows(1);
      return { ok: true, name: name, days: [] };
    }

    if (!r) return { error: "no reader" };
    const bad = checkPin(s, r, name, d.pin);
    if (bad) return bad;

    if (d.action === "auth") return { ok: true };

    if (d.action === "set") {
      const t = ss.getSheetByName(tabName(r.v[0]));
      if (!t) return { error: "no tab" };
      const books = (Array.isArray(d.days) ? d.days : [d.day]).map(Number).filter((n) => n >= 1 && n <= 66);
      books.forEach((n) => t.getRange(n + 1, 3, 1, 2).setValues([[d.done ? "✓" : "", d.done ? new Date() : ""]]));
      return { ok: true };
    }
    return { error: "unknown action" };
  } finally {
    lock.releaseLock();
  }
}

// Prefix with ' so nothing a visitor types is treated as a formula
function safe(v) { return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v; }

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
