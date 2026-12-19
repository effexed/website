// Paste into a second Apps Script file named "Progress".

function readersSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName("Readers");
  if (!s) {
    s = ss.insertSheet("Readers");
    s.appendRow(["Name", "PIN (scrambled)", "Joined", "Failed tries", "Locked until", "Email for updates"]);
    s.getRange(1, 1, 1, 6).setFontWeight("bold");
    s.setFrozenRows(1);
  }
  if (!s.getRange(1, 6).getValue()) s.getRange(1, 6).setValue("Email for updates").setFontWeight("bold");
  if (!s.getRange(1, 7).getValue()) s.getRange(1, 7).setValue("Last self-sent email").setFontWeight("bold");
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
      const names = vals.sort((a, b) => a.localeCompare(b));
      const counts = {}; // books read per reader, for the bar graph on My reading
      names.forEach((n) => {
        const t = ss.getSheetByName(tabName(n));
        counts[n] = t ? t.getRange(2, 3, 66, 1).getValues().filter((x) => x[0]).length : 0;
      });
      return { ok: true, names: names, counts: counts };
    }
    const r = name ? findReader(s, name) : null;

    if (d.action === "get") {
      if (!r) return { error: "no reader" };
      const t = ss.getSheetByName(tabName(r.v[0]));
      const v = t ? t.getRange(2, 3, 66, 1).getValues() : [];
      const reflected = String(r.v[10] || "") === String(new Date().getFullYear()); // column K
      return { ok: true, name: r.v[0], days: v.map((x, i) => (x[0] ? i + 1 : 0)).filter(Boolean), reflected: reflected };
    }

    if (d.action === "join") {
      if (r) return { error: "taken" };
      s.appendRow([safe(name), hash(name, String(d.pin)), new Date(), 0, "", safe(String(d.email || ""))]);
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

    if (d.action === "reflect") {
      const t = ss.getSheetByName(tabName(r.v[0]));
      const n = t ? t.getRange(2, 3, 66, 1).getValues().filter((x) => x[0]).length : 0;
      if (n < 66) return { error: "not finished" };
      const year = String(new Date().getFullYear());
      if (String(r.v[10] || "") === year) return { ok: true }; // already answered this year
      const a = (Array.isArray(d.answers) ? d.answers : []).slice(0, 4).map((x) => safe(String(x || "").slice(0, 2000)));
      let rs = ss.getSheetByName("Reflections");
      if (!rs) {
        rs = ss.insertSheet("Reflections");
        rs.appendRow(["Date", "Name", "Year", "How has reading through the Bible helped you or changed the way you view God or people?",
          "What would you say to someone about reading through the Bible in a year?", "How has it changed the way you spend time with God?", "Favorite Bible verse"]);
        rs.getRange(1, 1, 1, 7).setFontWeight("bold").setWrap(true);
        rs.setFrozenRows(1);
      }
      rs.appendRow([new Date(), r.v[0], "'" + year].concat(a));
      if (!s.getRange(1, 11).getValue()) s.getRange(1, 11).setValue("Reflection year").setFontWeight("bold");
      s.getRange(r.row, 11).setValue("'" + year);
      const emailed = sendAfterReflection(r, a);
      return { ok: true, emailed: emailed };
    }

    if (d.action === "setemail") {
      s.getRange(r.row, 6).setValue(safe(String(d.email || "")));
      return { ok: true };
    }

    if (d.action === "emailme") {
      const email = String(r.v[5] || "").trim();
      if (!email) return { error: "no email" };
      const last = r.v[6] ? new Date(r.v[6]) : null;
      if (last && new Date() - last < 10 * 60000) return { error: "wait" };
      const t = ss.getSheetByName(tabName(r.v[0]));
      const v = t ? t.getRange(2, 3, 66, 1).getValues() : [];
      const done = v.map((x, i) => (x[0] ? i : -1)).filter((i) => i >= 0);
      sendSummary({ name: r.v[0], email: email, done: done }, email);
      s.getRange(r.row, 7).setValue(new Date());
      return { ok: true };
    }

    if (d.action === "set") {
      const t = ss.getSheetByName(tabName(r.v[0]));
      if (!t) return { error: "no tab" };
      const books = (Array.isArray(d.days) ? d.days : [d.day]).map(Number).filter((n) => n >= 1 && n <= 66);
      books.forEach((n) => t.getRange(n + 1, 3, 1, 2).setValues([[d.done ? "✓" : "", d.done ? new Date() : ""]]));
      if (d.done) maybeSendCompletionCertificate(s, r, t);
      return { ok: true };
    }
    return { error: "unknown action" };
  } finally {
    lock.releaseLock();
  }
}
