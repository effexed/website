// Serves the website, plus one small endpoint that fetches ESV verse text.
// The ESV API key is stored as a secret named ESV_API_KEY in Cloudflare (never in this code).
import { frame } from "./frame.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/verse") return verse(url, env, ctx);
    if (url.pathname === "/api/feedback") return feedback(request, env);
    if (url.pathname === "/api/progress") return progressApi(request, env);
    if (/^\/frame(\/|$)/.test(url.pathname)) return frame(request, env, ctx);
    // Daily app: effexed.com/daily/12-23-2026 shows the app opened on that day
    const day = url.pathname.match(/^\/daily\/(\d{2}-\d{2}-\d{4})(\/?)$/);
    if (day) {
      if (day[2]) return Response.redirect(new URL(`/daily/${day[1]}`, url), 301);
      return env.ASSETS.fetch(new Request(new URL("/daily/", url), request));
    }
    return env.ASSETS.fetch(request);
  },
};

async function verse(url, env, ctx) {
  const q = (url.searchParams.get("q") || "").trim();
  // Only allow normal Bible references, e.g. "1 Timothy 4:12-13" or "Psalm 23"
  if (!q || q.length > 60 || !/^[1-3]?\s?[A-Za-z][A-Za-z .]*\s[\d:,;\- ]+$/.test(q)) {
    return json({ error: "Invalid reference" }, 400);
  }
  if (!env.ESV_API_KEY) return json({ error: "ESV key not set" }, 503);


  const api = new URL("https://api.esv.org/v3/passage/text/");
  api.search = new URLSearchParams({
    q,
    "include-passage-references": "false",
    "include-verse-numbers": "false",
    "include-first-verse-numbers": "false",
    "include-footnotes": "false",
    "include-headings": "false",
    "include-short-copyright": "false",
    "indent-poetry": "true",
    "indent-paragraphs": "0",
  }).toString();

  const r = await fetch(api, { headers: { Authorization: `Token ${env.ESV_API_KEY}` } });
  if (!r.ok) return json({ error: "ESV request failed" }, 502);
  const data = await r.json();
  const text = (data.passages || []).join("\n").trim();
  // Not stored on the server: the ESV API limits how much text a site may keep.
  return json({ ref: data.canonical || q, text }, 200, { "Cache-Control": "private, max-age=3600" });
}

function json(obj, status, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

// Receives a visitor's verse ranking and adds it as a row in your Google Sheet.
// Needs two secrets in Cloudflare: SHEET_URL (the Apps Script web app URL) and SHEET_TOKEN.
async function feedback(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!env.SHEET_URL || !env.SHEET_TOKEN) return json({ error: "Not set up yet" }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: "Bad data" }, 400); }
  if (b.website) return json({ ok: true }); // hidden field only bots fill in
  if (!(b.elapsed > 3000)) return json({ error: "Too fast" }, 400);
  const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
  const day = Number(b.day);
  if (!Number.isInteger(day) || day < 1 || day > 365) return json({ error: "Bad day" }, 400);
  const ranked = Array.isArray(b.ranked) ? b.ranked.slice(0, 12).map((r) => clip(r, 40)).filter(Boolean) : [];
  const row = {
    token: env.SHEET_TOKEN,
    day,
    date: clip(b.date, 20),
    reading: clip(b.reading, 60),
    verseOfDay: clip(b.verseOfDay, 40),
    ranked: ranked.join("  >  "),
    count: ranked.length,
    why: clip(b.why, 2000),
    other: clip(b.other, 2000),
    name: clip(b.name, 80),
  };
  if (!row.ranked && !row.why && !row.other) return json({ error: "Empty" }, 400);
  const r = await fetch(env.SHEET_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(row),
    redirect: "follow",
  });
  if (!r.ok) return json({ error: "Could not save" }, 502);
  return json({ ok: true });
}

// Reading progress: list readers, view a reader's days, join, check a PIN, mark days.
async function progressApi(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!env.SHEET_URL || !env.SHEET_TOKEN) return json({ error: "Not set up yet" }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: "Bad data" }, 400); }
  const action = String(b.action || "");
  if (!["list", "get", "join", "auth", "set", "emailme", "setemail", "reflect"].includes(action)) return json({ error: "Bad action" }, 400);
  const body = { token: env.SHEET_TOKEN, action };
  if (action !== "list") {
    const name = String(b.name || "").replace(/\s+/g, " ").trim();
    if (!/^[A-Za-z][A-Za-z .'-]{0,29}$/.test(name)) return json({ error: "Please use a name with letters only (up to 30)." }, 400);
    body.name = name;
  }
  if (["join", "auth", "set", "emailme", "setemail", "reflect"].includes(action)) {
    if (!/^\d{4}$/.test(String(b.pin || ""))) return json({ error: "PIN must be 4 digits." }, 400);
    body.pin = String(b.pin);
  }
  if (action === "join") {
    if (b.website) return json({ error: "Bad data" }, 400);
    body.plan = Array.isArray(b.plan) ? b.plan.slice(0, 365).map((x) => String(x).slice(0, 40)) : [];
    const email = String(b.email || "").trim().slice(0, 100);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "That email doesn't look right." }, 400);
    body.email = email;
  }
  if (action === "setemail") {
    const email = String(b.email || "").trim().slice(0, 100);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "That email doesn't look right." }, 400);
    body.email = email;
  }
  if (action === "reflect") {
    const a = Array.isArray(b.answers) ? b.answers.slice(0, 4).map((x) => String(x || "").trim().slice(0, 2000)) : [];
    if (a.length !== 4 || a.some((x) => !x)) return json({ error: "Please answer all four questions." }, 400);
    body.answers = a;
  }
  if (action === "set") {
    const days = (Array.isArray(b.days) ? b.days : [b.day]).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 365).slice(0, 31);
    if (!days.length) return json({ error: "Bad day" }, 400);
    body.days = days;
    body.done = !!b.done;
  }
  const r = await fetch(env.SHEET_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "follow",
  });
  if (!r.ok) return json({ error: "Could not reach the sheet" }, 502);
  let data;
  try { data = await r.json(); } catch { return json({ error: "Sheet script needs updating" }, 502); }
  return json(data, data.error ? 400 : 200);
}
