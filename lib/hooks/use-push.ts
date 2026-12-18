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

type Snapshot = { state: PushState; canInstall: boolean; hidden: boolean };

type InstallEvent = Event & { prompt: () => Promise<void> };

const OFF = "gd-push-off";
const HIDDEN = "gd-push-hidden";
const START: Snapshot = { state: "loading", canInstall: false, hidden: true };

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
    update({ canInstall: false });
  });
}

function onApplePhone() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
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
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  return savePushDevice(JSON.parse(JSON.stringify(subscription)));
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
  update({ hidden: Boolean(localStorage.getItem(HIDDEN)) });
  void refresh();
  if (watching) return;
  watching = true;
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
  return subscription ? sendTestPush(subscription.endpoint) : false;
}

export async function installApp() {
  await installEvent?.prompt();
  installEvent = null;
  update({ canInstall: false });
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
