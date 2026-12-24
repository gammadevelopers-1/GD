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

// Takes away everything that was read on another device.
async function clearRead({ unread, at }) {
  if (!Array.isArray(unread) || !at) return;
  for (const shown of await self.registration.getNotifications()) {
    const { at: made, href } = shown.data || {};
    if (unread.includes(shown.tag) || unread.includes(href)) continue;
    if (!made || Date.parse(made) < Date.parse(at)) shown.close();
  }
}

// One notification per chat: a new message goes under the ones not read yet.
async function linesWith(news) {
  const body = news.body || "";
  if (!news.tag || news.tag === news.id) return [body];
  const [shown] = await self.registration.getNotifications({ tag: news.tag });
  const before = (shown && shown.data && shown.data.lines) || [];
  return [...before, body].slice(-5);
}

async function showNews(news) {
  await clearRead(news);
  if (news.quiet) return tellOpenPages();
  const href = news.href || "/sales";
  if (!(await lookingAt(href))) {
    const lines = await linesWith(news);
    const tag = news.tag || news.id || undefined;
    await self.registration.showNotification(news.title || "Gamma Developers", {
      body: lines.join("\n"),
      icon: "/pwa/icon-192.png",
      badge: "/pwa/badge-96.png",
      tag,
      renotify: Boolean(tag),
      data: { id: news.id || null, href, lines, at: news.at || null },
    });
  }
  await tellOpenPages();
}

// Pushes run one after another, so two messages at once do not lose a line.
let last = Promise.resolve();

self.addEventListener("push", (event) => {
  let news = {};
  try {
    news = event.data.json();
  } catch {
    news = {};
  }
  last = last.catch(() => null).then(() => showNews(news));
  event.waitUntil(last);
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
