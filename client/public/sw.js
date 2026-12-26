
const CACHE = "krikbuzz-shell-v1";

// Install and cache app shell
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(["/", "/index.html"])
    )
  );
  self.skipWaiting();
});

// Activate service worker
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Offline caching
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (
          response.ok &&
          new URL(event.request.url).origin === location.origin
        ) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) =>
            cache.put(event.request, copy)
          );
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request).then(
          (response) => response || caches.match("/")
        )
      )
  );
});

// RECEIVE PUSH NOTIFICATIONS

self.addEventListener("push", (event) => {
  console.log("🏏 PUSH EVENT RECEIVED");

  event.waitUntil((async () => {
    try {
      let data = {};

      try {
        data = event.data ? event.data.json() : {};
      } catch {
        data = {
          body: event.data ? event.data.text() : "A wicket has fallen!"
        };
      }

      console.log("Push payload:", data);

      await self.registration.showNotification(
        data.title || "Krikbuzz Live 🏏",
        {
          body: data.body || data.message || "A wicket has fallen!",
          tag: "krikbuzz-wicket",
          renotify: true,
          data: { url: data.url || "/" }
        }
      );

      console.log("✅ Notification displayed successfully");
    } catch (error) {
      console.error("❌ Notification display failed:", error);
    }
  })());
});

// OPEN APP WHEN NOTIFICATION IS CLICKED
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          return client.focus();
        }
      }

      return self.clients.openWindow(targetUrl);
    })
  );
});
