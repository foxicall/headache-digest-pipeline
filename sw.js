"use strict";
// Version the schema validator in both the reader and worker so HTTP caches
// cannot combine the previous validator with the new JSON schema.
importScripts("./assets/guidelines.js?v=14", "./assets/clinical-library.js", "./assets/drug-info.js");

// Scope-specific cache names keep different GitHub Pages project sites isolated.
const PREFIX = `headache-digest:${self.registration.scope}:`;
const CACHE = `${PREFIX}v19`;
const SHELL = [
  "./",
  "./index.html",
  "./guidelines.html",
  "./assets/evidence.js",
  "./assets/drug-info.js",
  "./assets/clinical-library.js",
  "./assets/styles.css",
  "./assets/app.js?v=19",
  "./assets/paper-filters.js",
  "./assets/reading-library.js?v=15",
  "./assets/guidelines.js?v=14",
  "./assets/guidelines.css?v=14",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./manifest.webmanifest",
];
const DATA_URL = new URL("./data/headache_papers.json", self.registration.scope)
  .href;
const METRICS_URL = new URL("./data/journal_metrics.json", self.registration.scope).href;
const SYNDROMES_URL = new URL("./data/headache_syndromes.json", self.registration.scope).href;
const GUIDELINES_URL = new URL("./data/headache_guidelines.json", self.registration.scope).href;
const CLINICAL_URL = new URL("./data/clinical_library.json", self.registration.scope).href;
const DRUG_MOA_URL = new URL("./data/drug_mechanisms.json", self.registration.scope).href;
const DRUG_ALIASES_URL = new URL("./data/drug_name_aliases.json", self.registration.scope).href;
const SHELL_URLS = new Set(
  SHELL.map((path) => new URL(path, self.registration.scope).href),
);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  // Fragment links share the cached document for their path.
  url.hash = "";
  const isData = [DATA_URL, METRICS_URL, SYNDROMES_URL, GUIDELINES_URL, CLINICAL_URL, DRUG_MOA_URL, DRUG_ALIASES_URL].includes(url.href);
  if (!isData && !SHELL_URLS.has(url.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        // Network-first keeps the repository's daily JSON and UI fresh.
        const response = await fetch(event.request);
        if (!response.ok) throw new Error("Network response failed");
        if (isData) {
          const payload = await response.clone().json();
          if (url.href === GUIDELINES_URL) self.DigestGuidelines.validate(payload);
          if (url.href === CLINICAL_URL) self.DigestClinicalLibrary.validate(payload);
          if (url.href === DRUG_MOA_URL) self.DigestDrugInfo.validate(payload);
          if (url.href === DRUG_ALIASES_URL) self.DigestDrugInfo.validateAliases(payload);
          if (url.href === DATA_URL ? !Array.isArray(payload)
              : url.href === METRICS_URL ? payload?.metric !== "Journal Impact Factor"
              : url.href === GUIDELINES_URL ? payload?.schema_version !== 2 || !Array.isArray(payload?.comparisons) || !Array.isArray(payload?.sources)
              : url.href === SYNDROMES_URL && (!Array.isArray(payload?.entries) || !Array.isArray(payload?.groups)))
            throw new Error("Invalid data response");
        }
        await cache.put(url.href, response.clone());
        return response;
      } catch {
        const cached = await cache.match(url.href);
        if (!cached)
          return new Response("Offline and no cached copy is available", {
            status: 503,
          });
        if (!isData) return cached;
        const headers = new Headers(cached.headers);
        headers.set("X-Digest-Cache", "offline");
        return new Response(await cached.blob(), { status: 200, headers });
      }
    })(),
  );
});
