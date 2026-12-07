/*
 * Mirsal (مِرسال) v1.0.2 — Network-First Offline Service Worker
 * Copyright (c) 2026 Eng. Mohamed Ahmed Ashor — All Rights Reserved.
 *
 * Security & Freshness Guarantee:
 * - Caches ONLY static shell files (index.html, encrypted me.html, manifests, icons).
 * - Never stores decrypted plaintext; AES-256-GCM unlock always runs locally via Web Crypto.
 * - Network-First (3s timeout) ensures GitHub Pages updates appear immediately online,
 *   with instant offline fallback on iPhone (Airplane Mode / no internet).
 */
"use strict";

const CACHE_NAME = "mirsal-offline-v1.0.2";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./me.html",
  "./manifest.json",
  "./manifest-me.json",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((url) =>
            fetch(new Request(url, { cache: "reload", credentials: "same-origin" }))
              .then((res) => (res && res.ok ? cache.put(url, res) : null))
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(urlStr, ms) {
  return new Promise((resolve, reject) => {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error("network-timeout"));
    }, ms);
    const req = new Request(urlStr, {
      method: "GET",
      cache: "no-cache",
      credentials: "same-origin"
    });
    const opts = controller ? { signal: controller.signal } : undefined;
    fetch(req, opts)
      .then((res) => { clearTimeout(timer); resolve(res); })
      .catch((err) => { clearTimeout(timer); reject(err); });
  });
}

async function networkFirst(request, fallbackKey) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetchWithTimeout(request.url, 3000);
    if (fresh && fresh.ok && fresh.type === "basic") {
      if (fallbackKey) cache.put(fallbackKey, fresh.clone()).catch(() => {});
      cache.put(request.url, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (err) {
    const exact = await cache.match(request.url, { ignoreSearch: true });
    if (exact) return exact;
    if (fallbackKey) {
      const fb = await cache.match(fallbackKey, { ignoreSearch: true });
      if (fb) return fb;
    }
    throw err;
  }
}

async function cacheFirstIcon(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request.url, { ignoreSearch: true });
  if (cached) return cached;
  const fresh = await fetch(new Request(request.url, { method: "GET", credentials: "same-origin" }));
  if (fresh && fresh.ok && fresh.type === "basic") {
    cache.put(request.url, fresh.clone()).catch(() => {});
  }
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/sw.js")) return;

  if (url.pathname.endsWith(".png")) {
    event.respondWith(cacheFirstIcon(req));
    return;
  }

  let fallbackKey = null;
  if (url.pathname.endsWith("/me.html")) fallbackKey = "./me.html";
  else if (url.pathname.endsWith("/index.html") || url.pathname.endsWith("/")) fallbackKey = "./index.html";
  else if (url.pathname.endsWith("/manifest-me.json")) fallbackKey = "./manifest-me.json";
  else if (url.pathname.endsWith("/manifest.json")) fallbackKey = "./manifest.json";

  if (req.mode === "navigate" || fallbackKey) {
    event.respondWith(networkFirst(req, fallbackKey));
  }
});
