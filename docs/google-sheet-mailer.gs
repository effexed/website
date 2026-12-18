// Book by Book — sends email through Resend as "Book by Book <bookbybook@effexed.com>".
// Paste into an Apps Script file named "Mailer".
// The Resend key lives in Project Settings → Script Properties as RESEND_API_KEY (never in code).
// If no key is set, it falls back to Gmail (MailApp) so nothing breaks.

const MAIL_FROM = "Book by Book <bookbybook@effexed.com>";

function sendMail(o) {
  const key = PropertiesService.getScriptProperties().getProperty("RESEND_API_KEY");
  if (!key) return MailApp.sendEmail(o);
  const payload = {
    from: MAIL_FROM,
    to: [o.to],
    subject: o.subject,
    html: o.htmlBody,
    reply_to: o.replyTo || "bookbybook@effexed.com",
  };
  if (o.attachments && o.attachments.length) {
    payload.attachments = o.attachments.map((b) => ({ filename: b.getName(), content: Utilities.base64Encode(b.getBytes()) }));
  }
  const res = UrlFetchApp.fetch("https://api.resend.com/emails", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + key },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) throw new Error("Resend error " + res.getResponseCode() + ": " + res.getContentText());
}
