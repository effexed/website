// Book by Book — start a new reading year.
// Paste into a fifth Apps Script file named "NewYear".
// Then add this line to onOpen() in the Emails file (just above .addToUi()):
//     .addItem("Start the new year…", "startNewYearPrompt")

function startNewYearPrompt() {
  const ui = SpreadsheetApp.getUi();
  const now = new Date();
  const year = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear(); // run in January → archives last year
  const ok = ui.alert(
    "Start the new year?",
    "This saves every reader's " + year + " results to the \"Archive\" tab, then clears all checkmarks so everyone starts fresh. Names, PINs and emails stay the same. Do this after the December 31 certificates have gone out.",
    ui.ButtonSet.YES_NO
  );
  if (ok !== ui.Button.YES) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const readers = ss.getSheetByName("Readers");
  if (!readers) { ui.alert("There is no Readers tab yet."); return; }
  let arch = ss.getSheetByName("Archive");
  if (!arch) {
    arch = ss.insertSheet("Archive");
    arch.appendRow(["Year", "Name", "Books read (of 66)", "Finished all 66?", "Books read"]);
    arch.getRange(1, 1, 1, 5).setFontWeight("bold");
    arch.setFrozenRows(1);
  }

  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let count = 0;
  try {
    const rows = readers.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const name = String(rows[i][0]);
      if (!name) continue;
      const t = ss.getSheetByName("Reader – " + name);
      if (!t) continue;
      const v = t.getRange(2, 2, 66, 2).getValues(); // [Book (dates), Read]
      const read = v.filter((x) => x[1]).map((x) => String(x[0]).replace(/\s*\(.*\)$/, ""));
      arch.appendRow([year, name, read.length, read.length === 66 ? "Yes" : "No", read.join(", ")]);
      t.getRange(2, 3, 66, 2).clearContent();      // clear Read + Checked on
      readers.getRange(i + 1, 7, 1, 2).clearContent(); // clear last self-sent email + completion certificate sent
      count++;
    }
  } finally { lock.releaseLock(); }
  ui.alert("Done! Archived " + count + " reader(s) for " + year + " and cleared their charts for the new year.");
}
