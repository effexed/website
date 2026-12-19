// Book by Book — certificates.
// Paste into a fourth Apps Script file named "Certificates".
// One-time setup: pick "setupYearEndCertificates" in the function menu and click Run.
// To preview: pick "sendTestCertificateToMe" and click Run (emails YOU a sample PDF certificate).
// The reading plan runs January 1 – December 31. Certificates:
//   • Completion: sent after a reader checks off all 66 books AND answers the reflection questions (once a year).
//   • Year-end: sent December 31 to every reader with an email, showing how many books they read.

function setupYearEndCertificates() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "sendYearEndCertificates")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  // Runs on the 31st of each month at about 9 am, but only sends in December.
  ScriptApp.newTrigger("sendYearEndCertificates").timeBased().onMonthDay(31).atHour(9).create();
  Logger.log("Year-end certificates are set for December 31 around 9 am.");
}

function sendYearEndCertificates() {
  if (new Date().getMonth() !== 11) return;
  readersWithEmail().forEach((r) => {
    try { sendCertificate(r, r.email, false); } catch (e) { Logger.log("Could not send to " + r.name + ": " + e); }
  });
}

function sendTestCertificateToMe() {
  const r = readersWithEmail()[0] || { name: "Sample Reader", done: Array.from({ length: 66 }, (_, i) => i) };
  sendCertificate(r, Session.getEffectiveUser().getEmail(), true);
  Logger.log("Sent a test certificate for " + r.name + " to you.");
}

// Called from Progress after a reader checks off books.
// The first time a reader reaches 66/66: records it and emails you (ADMIN_EMAIL).
// Their certificate comes after they answer the reflection questions (see sendAfterReflection below).
const ADMIN_EMAIL = "bookbybook@effexed.com"; // forwards to effexed@gmail.com

function maybeSendCompletionCertificate(s, r, t) {
  try {
    const n = t.getRange(2, 3, 66, 1).getValues().filter((x) => x[0]).length;
    if (n < 66 || r.v[7]) return; // not finished, or already handled
    const name = String(r.v[0]);
    const email = String(r.v[5] || "").trim();
    s.getRange(r.row, 8).setValue(new Date());
    if (!s.getRange(1, 8).getValue()) s.getRange(1, 8).setValue("Finished all 66").setFontWeight("bold");
    // Running record across years (columns I and J are never cleared by "Start the new year")
    if (!s.getRange(1, 9).getValue()) s.getRange(1, 9, 1, 2).setValues([["Years completed", "Times completed"]]).setFontWeight("bold");
    const year = String(new Date().getFullYear());
    const years = String(s.getRange(r.row, 9).getValue() || "").split(",").map((y) => y.trim()).filter(Boolean);
    if (!years.includes(year)) years.push(year);
    s.getRange(r.row, 9, 1, 2).setValues([["'" + years.join(", "), years.length]]);
    sendMail({
      to: ADMIN_EMAIL,
      subject: "🎉 " + name + " finished all 66 books!",
      htmlBody: '<p style="font-family:Arial,sans-serif;font-size:16px"><b>' + certEsc(name) + '</b> just checked off all 66 books on the Book by Book website.</p>' +
        '<p style="font-family:Arial,sans-serif;font-size:15px">They\'ll get their certificate after answering the four reflection questions on the My reading page. You\'ll get their answers by email, and they\'re saved on the Reflections tab.</p>' +
        (years.length > 1 ? '<p style="font-family:Arial,sans-serif;font-size:15px">That makes ' + years.length + ' times through the Bible (' + years.join(", ") + ').</p>' : ""),
    });
  } catch (e) { Logger.log(e); }
}

// Called from Progress when a reader sends the reflection form.
// Emails their certificate (if they have an email) and sends you their answers. Returns true if the certificate was emailed.
function sendAfterReflection(r, a) {
  const name = String(r.v[0]);
  const email = String(r.v[5] || "").trim();
  let emailed = false;
  try {
    if (email) { sendCertificate({ name: name, done: Array.from({ length: 66 }, (_, i) => i) }, email, false); emailed = true; }
  } catch (e) { Logger.log(e); }
  try {
    const q = ["How has reading through the Bible helped you or changed the way you view God or people?",
      "What would you say to someone about reading through the Bible in a year? Should they do it? Is it worthwhile?",
      "How has reading through the Bible changed the way you spend time with God?",
      "What's your favorite Bible verse?"];
    const p = (x) => '<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">' + x + "</p>";
    sendMail({
      to: ADMIN_EMAIL,
      subject: "📖 " + name + "'s reflection on reading through the Bible",
      htmlBody: p("<b>" + certEsc(name) + "</b> answered the reflection questions" + (emailed ? " and their certificate was emailed to " + certEsc(email) + "." : ". They don't have an email on file, so they can print their certificate from the My reading page.")) +
        q.map((x, i) => p("<b>" + certEsc(x) + "</b><br>" + certEsc(String(a[i] || "").replace(/^'/, "")).replace(/\n/g, "<br>"))).join(""),
    });
  } catch (e) { Logger.log(e); }
  return emailed;
}

function sendCertificate(r, to, isTest) {
  const year = new Date().getFullYear();
  const n = new Set(r.done).size;
  const complete = n === 66;
  const html = certificateHtml(r.name, n, year, complete);
  const pdf = Utilities.newBlob(html, MimeType.HTML).getAs(MimeType.PDF)
    .setName("Book by Book certificate - " + r.name + " " + year + ".pdf");
  const intro = complete
    ? "Congratulations on reading all 66 books of the Bible! Your certificate is attached."
    : "Thank you for reading with Book by Book this year. Your certificate of progress is attached.";
  sendMail({
    to: to,
    subject: (isTest ? "[Test] " : "") + (complete ? "Congratulations! Your Book by Book certificate" : "Your " + year + " Book by Book certificate"),
    htmlBody: (isTest ? "<p style=\"color:#a00\">[Test — this is what " + certEsc(r.name) + " would receive]</p>" : "") +
      "<p style=\"font-family:Arial,sans-serif;font-size:16px\">Hi " + certEsc(r.name) + ",</p>" +
      "<p style=\"font-family:Arial,sans-serif;font-size:16px\">" + intro + "</p>" + html,
    attachments: [pdf],
    name: "Book by Book",
    replyTo: REPLY_TO,
  });
}

function certEsc(x) { return String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function certificateHtml(name, n, year, complete) {
  const title = complete ? "Certificate of Completion" : "Certificate of Progress";
  const line = complete
    ? "has read the entire Bible — all 66 books, Genesis through Revelation —"
    : "read " + n + " of the 66 books of the Bible";
  const pct = Math.round(n / 66 * 100);
  return '<div style="font-family:Georgia,serif;color:#1e2023;max-width:640px;margin:0 auto;border:10px solid #f2c94c;padding:6px">' +
    '<div style="border:2px solid #1e2023;padding:36px 28px;text-align:center">' +
    '<div style="font-size:14px;letter-spacing:3px;color:#555">BOOK BY BOOK</div>' +
    '<div style="font-size:34px;margin:14px 0 6px">' + title + '</div>' +
    '<div style="width:90px;height:4px;background:#f2c94c;margin:0 auto 22px"></div>' +
    '<div style="font-size:16px;color:#444">This certifies that</div>' +
    '<div style="font-size:32px;font-style:italic;margin:10px 0;border-bottom:1px solid #999;display:inline-block;padding:0 24px 6px">' + certEsc(name) + '</div>' +
    '<div style="font-size:17px;margin:12px 0 4px">' + line + '</div>' +
    '<div style="font-size:17px">in the Book by Book reading plan, January 1 – December 31, ' + year + '.</div>' +
    (complete ? '' : '<div style="margin:18px auto 0;width:320px;height:12px;background:#e6e8eb"><div style="height:12px;width:' + pct + '%;background:#f2c94c"></div></div><div style="font-size:14px;color:#555;margin-top:6px">' + pct + '% of the Bible</div>') +
    '<div style="font-size:15px;font-style:italic;color:#444;margin-top:24px">“Your word is a lamp to my feet and a light to my path.” — Psalm 119:105 (ESV)</div>' +
    '<div style="font-size:13px;color:#555;margin-top:26px">Low Tree Publishing · effexed.com</div>' +
    '</div></div>';
}
