"use client";

import { useSyncExternalStore } from "react";

import {
  removePushDevice,
  savePushDevice,
  sendTestPush,
} from "@/app/(admin)/notifications/actions";

export type PushState =
  | "loading"
  | "unavailable"
  | "unsupported"
  | "install"
  | "blocked"
  | "off"
  | "on";

type Snapshot = {
  state: PushState;
  canInstall: boolean;
  installed: boolean;
  hidden: boolean;
};

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type DeviceKind = "apple" | "android" | "computer";

const OFF = "gd-push-off";
const HIDDEN = "gd-push-hidden";
const SAVED = "gd-push-saved";
const START: Snapshot = {
  state: "loading",
  canInstall: false,
  installed: false,
  hidden: true,
};

let snapshot = START;
let serverKey: string | null = null;
let installEvent: InstallEvent | null = null;
let watching = false;
let connecting: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function update(change: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...change };
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event as InstallEvent;
    update({ canInstall: true });
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    update({ canInstall: false, installed: true });
  });
}

function onApplePhone() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function inApp() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function deviceKind(): DeviceKind {
  if (onApplePhone()) return "apple";
  if (/Android/i.test(navigator.userAgent)) return "android";
  return "computer";
}

function bytes(key: string) {
  const text = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
}

function sameKey(subscription: PushSubscription, key: Uint8Array) {
  const used = subscription.options.applicationServerKey;
  if (!used) return false;
  const current = new Uint8Array(used);
  return (
    current.length === key.length &&
    current.every((byte, index) => byte === key[index])
  );
}

async function current() {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

function connect() {
  connecting ??= saveDevice().finally(() => {
    connecting = null;
  });
  return connecting;
}

async function saveDevice() {
  if (!serverKey) return false;
  const key = bytes(serverKey);
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  const subscribe = () =>
    registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  subscription ??= await subscribe();
  const savedBefore = localStorage.getItem(SAVED) === subscription.endpoint;
  let result = await savePushDevice({
    ...JSON.parse(JSON.stringify(subscription)),
    savedBefore,
  });
  if (result === "gone") {
    await subscription.unsubscribe();
    subscription = await subscribe();
    result = await savePushDevice(JSON.parse(JSON.stringify(subscription)));
  }
  if (result !== "saved") return false;
  localStorage.setItem(SAVED, subscription.endpoint);
  return true;
}

async function refresh() {
  if (!serverKey) return update({ state: "unavailable" });
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return update({ state: onApplePhone() ? "install" : "unsupported" });

  try {
    await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    if (Notification.permission === "denied")
      return update({ state: "blocked" });
    if (Notification.permission === "default" || localStorage.getItem(OFF))
      return update({ state: "off" });
    update({ state: (await connect()) ? "on" : "off" });
  } catch {
    update({ state: "off" });
  }
}

export function startPush(key: string | null) {
  serverKey = key;
  update({
    hidden: Boolean(localStorage.getItem(HIDDEN)),
    installed: snapshot.installed || inApp(),
  });
  void refresh();
  if (watching) return;
  watching = true;
  navigator.serviceWorker?.addEventListener("message", (event) => {
    if (event.data?.type === "where")
      event.ports[0]?.postMessage({ path: location.pathname });
  });
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((status) => {
      status.onchange = () => void refresh();
    })
    .catch(() => null);
}

export async function turnPushOn(): Promise<PushState> {
  const answer = await Notification.requestPermission();
  if (answer !== "granted") {
    update({ state: answer === "denied" ? "blocked" : "off" });
    return snapshot.state;
  }
  localStorage.removeItem(OFF);
  try {
    update({ state: (await connect()) ? "on" : "off" });
  } catch {
    update({ state: "off" });
  }
  return snapshot.state;
}

export async function turnPushOff() {
  localStorage.setItem(OFF, "1");
  const subscription = await current();
  if (subscription) {
    await removePushDevice(subscription.endpoint);
    await subscription.unsubscribe();
  }
  update({ state: "off" });
}

export async function testPush() {
  const subscription = await current();
  const first = subscription
    ? await sendTestPush(subscription.endpoint)
    : "gone";
  if (first !== "gone") return first === "sent";
  await subscription?.unsubscribe();
  if (!(await connect())) {
    update({ state: "off" });
    return false;
  }
  const renewed = await current();
  return Boolean(renewed && (await sendTestPush(renewed.endpoint)) === "sent");
}

export async function installApp() {
  const event = installEvent;
  if (!event) return false;
  installEvent = null;
  update({ canInstall: false });
  await event.prompt();
  const choice = await event.userChoice;
  return choice.outcome === "accepted";
}

export function hidePushPrompt() {
  localStorage.setItem(HIDDEN, "1");
  update({ hidden: true });
}

export function usePush() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => snapshot,
    () => START,
  );
}
