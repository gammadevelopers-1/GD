self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

async function tellOpenPages() {
  const pages = await self.clients.matchAll({ type: "window" });
  for (const page of pages) page.postMessage({ type: "news" });
}

function pathOf(page) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 500);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data?.path ?? null);
    };
    page.postMessage({ type: "where" }, [channel.port2]);
  });
}

async function lookingAt(href) {
  const path = new URL(href, self.location.origin).pathname;
  const pages = await self.clients.matchAll({ type: "window" });
  for (const page of pages) {
    if (!page.focused || page.visibilityState !== "visible") continue;
    if ((await pathOf(page)) === path) return true;
  }
  return false;
}

async function showNews(news) {
  const href = news.href || "/sales";
  if (!(await lookingAt(href)))
    await self.registration.showNotification(news.title || "Gamma Developers", {
      body: news.body || "",
      icon: "/pwa/icon-192.png",
      badge: "/pwa/badge-96.png",
      tag: news.id || undefined,
      data: { id: news.id || null, href },
    });
  await tellOpenPages();
}

self.addEventListener("push", (event) => {
  let news = {};
  try {
    news = event.data.json();
  } catch {
    news = {};
  }
  event.waitUntil(showNews(news));
});

async function openNews({ id, href }) {
  const target = new URL(href, self.location.origin);
  const url =
    target.origin === self.location.origin
      ? target.href
      : `${self.location.origin}/sales`;

  const pages = await self.clients.matchAll({ type: "window" });
  const open = pages.find((page) => page.focused) ?? pages[0];
  if (open) {
    await open.focus().catch(() => null);
    const moved = await open.navigate(url).catch(() => null);
    if (!moved) await self.clients.openWindow(url);
  } else await self.clients.openWindow(url);

  if (id)
    await fetch("/api/push/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null);
  await tellOpenPages();
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openNews(event.notification.data));
});
