// Serves the website, plus one small endpoint that fetches ESV verse text.
// The ESV API key is stored as a secret named ESV_API_KEY in Cloudflare (never in this code).
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/verse") return verse(url, env, ctx);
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
