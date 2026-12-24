// What the app has already fetched is kept on this PC, so it can be read again without internet.
const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");

const APP_HOST = "prephub.froxlyn.com";
const API_HOSTS = ["go.prephub.froxlyn.com", "xwvntee2g3stjooewtg8jgfw.169.58.244.175.sslip.io"];
const LIBRARY_HOSTS = ["cdnjs.cloudflare.com", "fonts.googleapis.com", "fonts.gstatic.com"];
const NEVER = /\/(admin|payments?|socket\.io)(\/|$)|stream/i;
const BOOK_FILE = /\/reader\/.+\/file(\/|$)|\/public\/books\//;
const MAX_BYTES = 200 * 1024 * 1024;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff": "font/woff", ".woff2": "font/woff2", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webp": "image/webp", ".gif": "image/gif" };

/** Whose copy this is: saved replies are never shown to a different account on a shared PC. */
function owner(req) {
  const token = (req.headers.get("authorization") || "").split(" ")[1] || "";
  try { const p = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()); return String(p.sub || p.user_id || "signed-in"); } catch { return token ? "signed-in" : "anyone"; }
}

/** A screen or file of the app itself, taken from the installer; null when it is not part of it. */
async function appFile(appDir, url) {
  const name = decodeURIComponent(url.pathname);
  if (name.startsWith("/api/")) return null;
  // the web push worker is left out: it would cache the screens a second time and the PC app has no web push
  if (name === "/firebase-messaging-sw.js") return new Response("", { status: 404 });
  let file = path.join(appDir, name);
  if (file !== appDir && !file.startsWith(appDir + path.sep)) return new Response("", { status: 404 });
  let body = await fs.readFile(file).catch(() => null);
  if (!body && !path.extname(name)) { file = path.join(appDir, "index.html"); body = await fs.readFile(file).catch(() => null); }
  return body ? new Response(body, { headers: { "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" } }) : null;
}

function makeHandler({ appDir, cacheDir, network }) {
  const paths = (req) => { const key = crypto.createHash("sha256").update(`${owner(req)} ${req.url}`).digest("hex"); return { body: path.join(cacheDir, key), meta: path.join(cacheDir, `${key}.json`) }; };
  const saved = async (p) => {
    try { const meta = JSON.parse(await fs.readFile(p.meta, "utf8")); return new Response(await fs.readFile(p.body), { status: 200, headers: meta.headers }); } catch { return null; }
  };
  const keep = async (p, res) => {
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_BYTES) return;
    const headers = Object.fromEntries(res.headers);
    delete headers["content-encoding"]; delete headers["content-length"]; delete headers["set-cookie"];
    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(`${p.body}.part`, body);
    await fs.rename(`${p.body}.part`, p.body);
    await fs.writeFile(p.meta, JSON.stringify({ headers }));
  };

  return async function handle(req) {
    const url = new URL(req.url);
    if (url.hostname === APP_HOST && (req.method === "GET" || req.method === "HEAD")) {
      const own = await appFile(appDir, url);
      if (own) return own;
    }
    const api = API_HOSTS.includes(url.hostname), library = LIBRARY_HOSTS.includes(url.hostname);
    // with no internet the browser's permission check must still pass, or saved replies can never be asked for
    if (api && req.method === "OPTIONS") {
      return network(req).catch(() => new Response(null, { status: 204, headers: { "access-control-allow-origin": req.headers.get("origin") || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": req.headers.get("access-control-request-headers") || "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE" } }));
    }
    const keepable = req.method === "GET" && (library || (api && !NEVER.test(url.pathname))) && !req.headers.get("range") && !(req.headers.get("accept") || "").includes("text/event-stream");
    if (!keepable) return network(req);
    const p = paths(req);
    // a book is downloaded once, as on the phone
    if (library || BOOK_FILE.test(url.pathname)) { const have = await saved(p); if (have) return have; }
    let res;
    try { res = await network(req); } catch (e) { const have = await saved(p); if (have) return have; throw e; }
    if (res.status === 200) void keep(p, res.clone()).catch((e) => console.error("[offline] not kept", e.message));
    else if ([401, 402, 403, 404].includes(res.status)) void fs.rm(p.meta, { force: true }).catch(() => {});
    else if (res.status >= 500) { const have = await saved(p); if (have) return have; }
    return res;
  };
}

module.exports = { makeHandler, APP_HOST };
