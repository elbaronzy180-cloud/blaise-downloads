// Windows notifications for the PC app. It has no web push, so it keeps one small connection to the server and reads the student's own notification list.
// Nothing here touches Electron, so it can be tested on its own.

const DAY = 24 * 3600_000;
const MAX_AT_ONCE = 3;
const KEEP_SEEN = 500;
// which switch in the app's notification settings covers each kind (the same pairs the server uses before it sends a push)
const SWITCH = { news: "breaking_news", breaking_news: "breaking_news", announcement: "breaking_news", nsmq_live: "nsmq_live", nsmq_score: "nsmq_score", tournament: "tournament_advancement", tournament_advancement: "tournament_advancement", tournament_win: "tournament_advancement", match_scheduled: "match_scheduled", match_invite: "match_scheduled", match_starting: "match_starting", match_reminder: "match_starting", match_alert: "match_starting", match_result: "match_result", prize_notification: "tournament_advancement", results_published: "tournament_advancement", study_reminder: "study_reminder", daily_challenge: "daily_challenge", subscription_expiry: "subscription_expiry", payment: "system", system: "system", support_reply: "system", friend_follow: "system", friend_request: "system", content: "system", chat_message: "chat_message", chat_dm: "chat_message", group_chat: "chat_message", challenge: "challenge", challenge_invite: "challenge", school_challenge: "challenge", league_live: "league_live", league_registered: "league_live", league_result: "league_live", league_reminder: "league_live" };

/** Whose token this is. */
function accountOf(token) {
  try { const p = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()); return String(p.sub || token.slice(-16)); } catch { return String(token).slice(-16); }
}

/** True inside the quiet hours the student chose, by this computer's clock. */
function quiet(settings, date) {
  if (!settings.quietHoursEnabled) return false;
  const start = settings.quietStart || "22:00", end = settings.quietEnd || "07:00";
  const at = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return start <= end ? at >= start && at < end : at >= start || at < end;
}

/**
 * Decides what to show. `rows` is the list from GET /notifications, `seen` the ids already dealt with (null the first time for this account).
 * Returns what to show and the new list of seen ids. A notification set for later is left unseen until its time.
 */
function decide(rows, seen, settings, now) {
  const first = seen === null;
  const done = new Set(seen || []);
  const fresh = [];
  for (const n of [...rows].reverse()) { // oldest first
    if (!n || !n.id || done.has(n.id)) continue;
    if (n.scheduledFor && Date.parse(n.scheduledFor) > now) continue;
    done.add(n.id);
    if (first) continue; // signing in must not set off a pile of old messages
    if (n.userId && n.isRead) continue; // already read on another device (a message to everyone has one shared read mark, so it says nothing)
    if (now - Date.parse(n.scheduledFor || n.createdAt) > DAY) continue;
    const key = SWITCH[n.category];
    if (settings.pushEnabled === false || (key && settings[key] === false) || quiet(settings, new Date(now))) continue;
    fresh.push({ id: n.id, title: n.title || "Prep Hub", body: n.body || "", link: n.link || "" });
  }
  const show = fresh.length > MAX_AT_ONCE
    ? [...fresh.slice(-(MAX_AT_ONCE - 1)), { id: "more", title: "Prep Hub", body: `${fresh.length - (MAX_AT_ONCE - 1)} more notifications`, link: "/notifications" }]
    : fresh;
  return { show, seen: [...done].slice(-KEEP_SEEN) };
}

/**
 * The background connection. `get(path, token)` resolves to {status, body}; `connect(token, poke)` opens the live line and returns a function that closes it.
 * The list is also read once a minute, so a message still arrives when the live line is blocked or the server sends no signal (a message set for later).
 */
function createNotifier({ get, connect, show, load, save, now = Date.now, every = 60_000, log = () => {} }) {
  let token = null, close = null, timer = null, soon = null, busy = false, again = false;

  async function check() {
    if (!token) return;
    if (busy) { again = true; return; }
    busy = true;
    const mine = token;
    try {
      const list = await get("/notifications", mine);
      if (token !== mine) return;
      if (list.status === 401 || list.status === 403) { stop(); return; } // signed out elsewhere or expired; a new sign-in starts it again
      if (list.status !== 200 || !Array.isArray(list.body?.notifications)) return;
      const prefs = await get("/notifications/settings", mine).catch(() => null);
      if (token !== mine) return;
      const account = accountOf(mine);
      const state = load();
      const out = decide(list.body.notifications, state.account === account ? state.seen : null, prefs?.body?.settings || {}, now());
      save({ account, seen: out.seen });
      out.show.forEach(show);
    } catch (e) {
      log(e.message); // no internet: the next round tries again
    } finally {
      busy = false;
      if (again) { again = false; void check(); }
    }
  }

  function stop() {
    token = null;
    clearInterval(timer); clearTimeout(soon);
    if (close) close();
    close = null;
  }

  function start(next) {
    if (next === token) return;
    stop();
    if (!next) return;
    token = next;
    close = connect(token, () => { clearTimeout(soon); soon = setTimeout(check, 500); });
    timer = setInterval(check, every);
    void check();
  }

  return { start, stop, check, running: () => !!token };
}

module.exports = { createNotifier, decide, accountOf, quiet };
