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

/** Whose copy this is: saved replies are never shown to a different account on a shared PC. */
function owner(req) {
  const token = (req.headers.get("authorization") || "").split(" ")[1] || "";
  try { const p = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()); return String(p.sub || p.user_id || "signed-in"); } catch { return token ? "signed-in" : "anyone"; }
}

function makeHandler({ cacheDir, network }) {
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
    const site = url.hostname === APP_HOST && !url.pathname.startsWith("/api/");
    // the web push worker is left out: it would keep the screens a second time and the PC app has no web push
    if (site && url.pathname === "/firebase-messaging-sw.js") return new Response("", { status: 404 });
    const api = API_HOSTS.includes(url.hostname), library = LIBRARY_HOSTS.includes(url.hostname);
    // with no internet the browser's permission check must still pass, or saved replies can never be asked for
    if (api && req.method === "OPTIONS") {
      return network(req).catch(() => new Response(null, { status: 204, headers: { "access-control-allow-origin": req.headers.get("origin") || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": req.headers.get("access-control-request-headers") || "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE" } }));
    }
    const keepable = req.method === "GET" && (site || library || (api && !NEVER.test(url.pathname))) && !req.headers.get("range") && !(req.headers.get("accept") || "").includes("text/event-stream");
    if (!keepable) return network(req);
    const p = paths(req);
    // a book is downloaded once, as on the phone; the website's scripts and pictures carry a new name whenever they change
    if (library || BOOK_FILE.test(url.pathname) || (site && /^\/(_expo|assets)\//.test(url.pathname))) { const have = await saved(p); if (have) return have; }
    let res;
    try { res = await network(req); } catch (e) {
      // with no internet, any screen opens from the last copy of the app's one page
      const have = (await saved(p)) || (site && !path.extname(url.pathname) && (await saved(paths(new Request(`https://${APP_HOST}/app`)))));
      if (have) return have;
      throw e;
    }
    if (res.status === 200) void keep(p, res.clone()).catch((e) => console.error("[offline] not kept", e.message));
    else if ([401, 402, 403, 404].includes(res.status)) void fs.rm(p.meta, { force: true }).catch(() => {});
    else if (res.status >= 500) { const have = await saved(p); if (have) return have; }
    return res;
  };
}

module.exports = { makeHandler, APP_HOST };
