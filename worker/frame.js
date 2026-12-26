// effexed.com/frame: the family photo slideshow. Nothing is sent without the family password.
// Needs two secrets in Cloudflare (never in this code, which is public):
//   FRAME_PASSWORD  the family password
//   FRAME_FOLDER    link of the Google Drive folder, shared as "Anyone with the link" (Viewer).
//                   Each folder inside it is an album.
// And one more to let family add photos (without it, there is no Add photos button):
//   FRAME_UPLOADER  the address of the folder owner's Google script, a space, and its key
import page from "./frame.html";
import loginPage from "./frame-login.html";

const DAYS = 180; // how long a device stays signed in
const FRESH = 300; // seconds before the albums are looked up again
const STORE = "https://hearth-frame.internal/"; // cache names only; never fetched
const NOT_PICTURES = /\.(mp4|mov|m4v|avi|mkv|webm|3gp|mp3|m4a|wav|pdf|docx?|xlsx?|pptx?|txt|zip|json|csv)$/i;

export async function frame(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const folder = folderId(env.FRAME_FOLDER);
  if (!env.FRAME_PASSWORD || !folder) return html(loginPage, 503, "This page is not set up yet.");

  if (path === "/frame/login") return login(request, env, url);
  if (path === "/frame/logout" && request.method === "POST" && sameSite(request, url)) {
    return new Response(null, { status: 303, headers: { Location: "/frame", "Set-Cookie": cookie("", 0) } });
  }
  const inside = await signedIn(request, env);
  if (path === "/frame") {
    return inside ? html(page, 200) : html(loginPage, 200, url.searchParams.has("wrong") ? "That password isn't right." : "");
  }
  if (!inside) return json({ error: "Please sign in again." }, 401);
  if (path === "/frame/add" && request.method === "POST") return add(request, env, url);
  if (request.method !== "GET") return json({ error: "Not found" }, 404);

  try {
    if (path === "/frame/albums") {
      const found = await albums(folder, ctx);
      // The script only adds to the folders inside the main one.
      return json({ ...found, add: uploader(env) ? found.albums.map((a) => a.id).filter((id) => id !== folder) : [] }, 200);
    }
    const id = path.match(/^\/frame\/photo\/([-\w]{20,100})$/)?.[1];
    if (id) return await photo(id, url, folder, ctx);
  } catch (e) {
    console.log("frame:", e.message);
    return json({ error: "Google Drive isn't answering right now." }, 502);
  }
  return json({ error: "Not found" }, 404);
}

// ---- signing in

async function login(request, env, url) {
  if (request.method !== "POST" || !sameSite(request, url)) return new Response(null, { status: 303, headers: { Location: "/frame" } });
  if (env.FRAME_LIMIT) {
    const { success } = await env.FRAME_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
    if (!success) return html(loginPage, 429, "Too many tries. Wait a minute, then try again.");
  }
  const typed = new URLSearchParams((await request.text()).slice(0, 2000)).get("password") || "";
  // Compare scrambled forms, so the time taken says nothing about the password.
  if (!same(await sign(env, "try:" + typed.trim()), await sign(env, "try:" + env.FRAME_PASSWORD.trim()))) {
    return new Response(null, { status: 303, headers: { Location: "/frame?wrong" } });
  }
  const until = Math.floor(Date.now() / 1000) + DAYS * 86400;
  return new Response(null, { status: 303, headers: { Location: "/frame", "Set-Cookie": cookie(`${until}.${await sign(env, "until:" + until)}`, DAYS * 86400) } });
}

function sameSite(request, url) {
  return request.headers.get("Origin") === url.origin;
}

async function sign(env, text) {
  // Changing the password changes the key, which signs every device out.
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("hearth-frame:" + env.FRAME_PASSWORD),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mark = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(mark)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signedIn(request, env) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)hearth=(\d{1,12})\.([0-9a-f]{64})(?:;|$)/);
  return !!m && Number(m[1]) > Date.now() / 1000 && same(m[2], await sign(env, "until:" + m[1]));
}

function cookie(value, age) {
  return `hearth=${value}; Path=/frame; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
}

// ---- Google Drive

export function folderId(link) {
  const text = (link || "").trim();
  return text.match(/drive\.google\.com\/.*?(?:folders\/|[?&]id=)([-\w]{20,100})/)?.[1] || text.match(/^[-\w]{20,100}$/)?.[0] || "";
}

function plain(text) {
  return text.replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi, (_, d, x, n) =>
      n ? { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[n.toLowerCase()] : String.fromCodePoint(d ? +d : parseInt(x, 16)))
    .replace(/\s+/g, " ").trim();
}

export function readListing(text) {
  const title = plain(text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const files = new Map(), folders = new Map();
  for (const [, kind, id, name] of text.matchAll(
    /<a\b[^>]*?href="https:\/\/drive\.google\.com\/(file\/d|drive\/(?:u\/\d+\/)?folders)\/([-\w]{20,})[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)) {
    (kind.startsWith("file") ? files : folders).set(id, plain(name));
  }
  return { title, files, folders };
}

async function look(id) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`, { headers: { "User-Agent": "Mozilla/5.0 (HearthFrame)" } });
  if (!r.ok || (r.url && new URL(r.url).hostname !== "drive.google.com")) throw new Error(`folder answered ${r.status}`);
  const found = readListing(await r.text());
  if (!found.title) throw new Error("unexpected page");
  return found;
}

async function albums(folder, ctx) {
  const at = new Request(`${STORE}albums/${folder}`);
  const kept = await caches.default.match(at);
  const old = kept && (await kept.json());
  if (old && Date.now() - old.when < FRESH * 1000) return old;
  try {
    const top = await look(folder);
    const pictures = (files) => [...files].filter(([, name]) => !NOT_PICTURES.test(name)).map(([id]) => id);
    const list = await Promise.all([...top.folders.keys()].slice(0, 9).map(async (id) => {
      const a = await look(id);
      return { id, title: a.title, photos: pictures(a.files) };
    }));
    const loose = pictures(top.files);
    if (loose.length) list.push({ id: folder, title: top.title, photos: loose });
    const now = { when: Date.now(), albums: list };
    ctx.waitUntil(caches.default.put(at, new Response(JSON.stringify(now), { headers: { "Cache-Control": "max-age=86400" } })));
    return now;
  } catch (e) {
    if (old) return old; // an older list beats an error page
    throw e;
  }
}

async function photo(id, url, folder, ctx) {
  // Only pictures that are in the family's albums, so this can't be used to fetch anything else.
  const all = await albums(folder, ctx);
  if (!all.albums.some((a) => a.photos.includes(id))) return json({ error: "Not found" }, 404);
  const wide = ["1280", "1920", "2560"].includes(url.searchParams.get("w")) ? url.searchParams.get("w") : "1920";
  const at = new Request(`${STORE}photo/${id}/${wide}`);
  let r = await caches.default.match(at);
  if (!r) {
    const got = await fetch(`https://drive.google.com/thumbnail?id=${id}&sz=w${wide}`);
    const kind = got.headers.get("Content-Type") || "";
    if (!got.ok || !/^image\/(jpeg|png|webp|gif)/.test(kind)) return json({ error: "That photo can't be shown." }, 415);
    r = new Response(got.body, { headers: { "Content-Type": kind, "Cache-Control": "max-age=604800" } });
    ctx.waitUntil(caches.default.put(at, r.clone()));
  }
  return new Response(r.body, { headers: { ...SAFE, "Content-Type": r.headers.get("Content-Type"), "Cache-Control": "private, max-age=604800" } });
}

// ---- adding photos

const MOST = 41 * 1024 * 1024; // a 30 MB photo, packed as text
const NOT_SAVED = "Google Drive didn't take the photo. Try again in a minute.";

function uploader(env) {
  const [address, key, more] = (env.FRAME_UPLOADER || "").trim().split(/\s+/);
  return !more && key && /^https:\/\/script\.google\.com\/macros\/s\/[-\w]+\/exec$/.test(address) ? { address, key } : null;
}

// The photo arrives already packed as base64 text. It is passed along as it comes in, never held or
// unpacked here, because the site has very little working time for each request.
async function add(request, env, url) {
  const script = uploader(env);
  if (!script) return json({ error: "Adding photos is not set up yet." }, 503);
  if (!sameSite(request, url)) return json({ error: "Not allowed" }, 403);
  const size = Number(request.headers.get("Content-Length"));
  const type = request.headers.get("X-Type") || "", album = request.headers.get("X-Album") || "";
  if (!request.body || !(size > 0)) return json({ error: "That photo was empty." }, 400);
  if (size > MOST) return json({ error: "That photo is too big." }, 413);
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(type) || !/^[-\w]{20,100}$/.test(album)) return json({ error: "That photo can't be added." }, 400);
  if (env.FRAME_ADD_LIMIT) {
    const { success } = await env.FRAME_ADD_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
    if (!success) return json({ error: "slow down" }, 429);
  }
  let name = "photo";
  try { name = decodeURIComponent(request.headers.get("X-Name") || "").replace(/[\u0000-\u001f\\/:*?"<>|]/g, " ").trim().slice(0, 120) || name; } catch {}

  const text = new TextEncoder(), before = text.encode('{"data":"');
  const after = text.encode('",' + JSON.stringify({ key: script.key, album, name, type }).slice(1));
  const { readable, writable } = new FixedLengthStream(before.length + size + after.length);
  const send = async () => {
    const w = writable.getWriter(); await w.write(before); w.releaseLock();
    await request.body.pipeTo(writable, { preventClose: true });
    const end = writable.getWriter(); await end.write(after); await end.close();
  };
  try {
    const sending = send().catch((e) => writable.abort(e).catch(() => {}));
    let r = await fetch(script.address, { method: "POST", body: readable, redirect: "manual", headers: { "Content-Type": "application/json" } });
    await sending;
    if (r.status >= 300 && r.status < 400) { // Google hands the answer over at a second address
      const next = new URL(r.headers.get("Location"));
      if (next.protocol !== "https:" || next.hostname !== "script.googleusercontent.com") throw new Error("sent to " + next.hostname);
      r = await fetch(next);
    }
    const answer = await r.json();
    if (answer.id) return json({ id: answer.id }, 200);
    console.log("frame add:", answer.error);
    return json({ error: answer.error || NOT_SAVED }, 502);
  } catch (e) {
    console.log("frame add:", e.message);
    return json({ error: NOT_SAVED }, 502);
  }
}

// ---- replies

const SAFE = { "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" };

function html(text, status, message = "") {
  const nonce = crypto.randomUUID();
  return new Response(text.replaceAll("{{nonce}}", nonce).replace("{{message}}", message), {
    status,
    headers: {
      ...SAFE,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; img-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; ` +
        "connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com; " +
        "form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

function json(value, status) {
  return new Response(JSON.stringify(value), { status, headers: { ...SAFE, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
