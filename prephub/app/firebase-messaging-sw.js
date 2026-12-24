// firebase-messaging-sw.js
// ──────────────────────────────────────────────────────────────────────────────
// This file is intentionally a placeholder for local development.
// During the Vercel production build, vercel-build.sh overwrites it with the
// real Firebase config baked in from EXPO_PUBLIC_* environment variables.
//
// Without config this SW is a no-op — background push notifications are
// silently skipped, which is fine for local dev / Replit preview.
//
// iOS PWA (16.4+) compatibility notes:
//   - badge, requireInteraction, vibrate, and actions are NOT supported on iOS.
//     Passing them causes the notification to be silently dropped on some iOS
//     versions — they are intentionally omitted below.
//   - icon must be an absolute URL or omitted. We use a root-relative path that
//     modern iOS PWA treats as same-origin.
// ──────────────────────────────────────────────────────────────────────────────

var PWA_CACHE_NAME = "prep-hub-pwa-v2";
var PWA_APP_SHELL = [
  "/",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/nsmqtone.mp3",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(PWA_CACHE_NAME)
      .then(function (cache) { return cache.addAll(PWA_APP_SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys
        .filter(function (key) {
          return key.indexOf("nsmq-prep-hub-pwa-") === 0 && key !== PWA_CACHE_NAME;
        })
        .map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(self.location.origin)) return;

  event.respondWith(
    fetch(request).then(function (response) {
      if (response.ok && request.destination !== "document") {
        var copy = response.clone();
        caches.open(PWA_CACHE_NAME).then(function (cache) {
          return cache.put(request, copy);
        }).catch(function () {});
      }
      return response;
    }).catch(function () {
      return caches.match(request).then(function (cached) {
        return cached || caches.match("/");
      });
    })
  );
});

importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js");

// Config is injected by the build script. In local dev this object is empty
// and Firebase is not initialised.
var FIREBASE_CONFIG = self.__FIREBASE_CONFIG_PLACEHOLDER__ || null;

if (FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey) {
  firebase.initializeApp(FIREBASE_CONFIG);
  var messaging = firebase.messaging();

  messaging.onBackgroundMessage(function (payload) {
    var notification = payload.notification || {};
    var data = payload.data || {};
    var title = notification.title || "Prep Hub";
    var body = notification.body || "";
    var url = _resolveUrl(data);

    // iOS-compatible notification options.
    // badge, requireInteraction, vibrate, and actions are omitted — they
    // cause silent failures on iOS PWA and are safe to skip everywhere.
    var options = {
      body: body,
      icon: "/icon-transparent.svg",
      image: data.imageUrl || notification.image || undefined,
      data: Object.assign({ url: url }, data),
      tag: data.type || "nsmq",
      // Browsers do not expose a custom sound option for Web Notifications;
      // the browser/PWA notification sound is controlled by the OS.
    };

    self.registration.showNotification(title, options);
  });
}

function _resolveUrl(data) {
  if (data.url) return data.url;
  // If the server already provided a deep-link path, use it directly (e.g. /news/:id).
  if (data.link) return data.link;
  switch (data.type) {
    case "chat_dm":
      return data.conversationId ? "/community/" + data.conversationId : "/notifications";
    case "group_chat":
      return data.roomId ? "/community/room/" + data.roomId : "/notifications";
    case "news":
    case "breaking_news":
    case "nsmq_live":
    case "nsmq_score":
    case "announcement":
      return "/(tabs)/news";
    case "media_new":
    case "media_live":
      return "/media-gallery";
    case "tournament":
    case "match_result":
    case "results_published":
      return "/tournament";
    case "study_reminder":
      return "/(tabs)/mastery";
    case "friend_request":
    case "friend_follow":
    case "team_request":
      return "/(tabs)/community";
    case "payment":
    case "subscription_expiry":
      return "/subscribe";
    default:
      return "/notifications";
  }
}

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var rawUrl = (event.notification.data || {}).url || "/";
  // client.navigate() and openWindow() require absolute URLs.
  // _resolveUrl() returns relative paths like "/(tabs)/news".
  var url = rawUrl.startsWith("http") ? rawUrl : self.location.origin + rawUrl;

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(function (clientList) {
        // Find an existing window for this origin, focus it, then navigate.
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            return client.focus().then(function (focused) {
              if (focused && "navigate" in focused) return focused.navigate(url);
            });
          }
        }
        // No existing window — open a new one at the target URL.
        if (clients.openWindow) return clients.openWindow(url);
      })
  );
});
