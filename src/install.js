import { useSyncExternalStore } from "react";

// ---- tiny store ----
const subs = new Set();
const state = { deferred: null, installed: false, update: null };
let snap = { ...state };
const emit = () => { snap = { ...state }; subs.forEach((f) => f()); };
export const useInstallState = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap);

// ---- device checks ----
const ua = navigator.userAgent || "";
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isIOSSafari = isIOS && /safari/i.test(ua) && !/crios|fxios|edgios|opios|gsa|fban|fbav|instagram|line|whatsapp/i.test(ua);
export const isAndroid = /android/i.test(ua);

// ---- install prompt (Chrome, Edge, Samsung Internet on Android) ----
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); state.deferred = e; emit(); });
window.addEventListener("appinstalled", () => { state.deferred = null; state.installed = true; emit(); });

export async function promptInstall() {
  const d = state.deferred; if (!d) return "unavailable";
  d.prompt();
  const { outcome } = await d.userChoice;
  state.deferred = null; if (outcome === "accepted") state.installed = true; emit();
  return outcome;
}

// ---- dismissal memory: ask again after 7 days ----
const KEY = "fc27-install-dismissed", WEEK = 7 * 864e5;
export const installDismissed = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < WEEK; } catch { return false; } };
export const dismissInstall = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} };

// ---- service worker + "new version" detection ----
let reg = null;
export function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloading) return; reloading = true; location.reload(); });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then((r) => {
      reg = r;
      const watch = (w) => w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) { state.update = w; emit(); } });
      if (r.waiting && navigator.serviceWorker.controller) { state.update = r.waiting; emit(); }
      r.addEventListener("updatefound", () => watch(r.installing));
    }).catch(() => {});
  });
}
export const applyUpdate = () => state.update && state.update.postMessage({ type: "SKIP_WAITING" });
export const checkForUpdate = () => reg && reg.update().catch(() => {});
