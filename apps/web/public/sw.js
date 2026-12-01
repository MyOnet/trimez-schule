// RESCOOL Service Worker: nur Push-Benachrichtigungen. Keine Zwischenspeicherung von Seiten (immer die aktuelle Version vom Server).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titel: "RESCOOL", text: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titel || "RESCOOL", {
    body: d.text || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "/icon-192.png", badge: "/icon-192.png", lang: "de-CH",
    data: { url: d.url || "/" },
  }));
});

// Antippen: ein offenes RESCOOL-Fenster nach vorne holen und dorthin wechseln, sonst ein neues öffnen
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const ziel = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const fenster = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const f of fenster) {
      if (new URL(f.url).origin === self.location.origin && "focus" in f) { await f.focus(); if ("navigate" in f) return f.navigate(ziel).catch(() => self.clients.openWindow(ziel)); return; }
    }
    return self.clients.openWindow(ziel);
  })());
});

// Abo vom Browser erneuert: neu beim Server anmelden (Cookie wird mitgeschickt)
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    const alt = e.oldSubscription;
    const neu = e.newSubscription || (alt && await self.registration.pushManager.subscribe(alt.options));
    if (!neu) return;
    await fetch("/api/push/abo", { method: "POST", credentials: "include", headers: { "content-type": "application/json", "x-schule": "1" }, body: JSON.stringify({ abo: neu.toJSON(), geraet: "erneuert" }) });
  })());
});
