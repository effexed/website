// Serves the website, plus one small endpoint that fetches ESV verse text.
// The ESV API key is stored as a secret named ESV_API_KEY in Cloudflare (never in this code).
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/verse") return verse(url, env, ctx);
    if (url.pathname === "/api/feedback") return feedback(request, env);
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

  const cache = caches.default;
  const cacheKey = new Request(`https://esv-cache.local/${encodeURIComponent(q.toLowerCase())}`);
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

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
  const res = json({ ref: data.canonical || q, text }, 200, { "Cache-Control": "public, max-age=86400" });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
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
