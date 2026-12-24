const CACHE = "echecs-v2";
const ASSETS = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./worker.js",
    "./moteur.js",
    "./moteur.wasm",
    "./manifest.json",
    "./icons/icon-180.png",
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./images/PB.png", "./images/RB.png", "./images/NB.png",
    "./images/BB.png", "./images/QB.png", "./images/KB.png",
    "./images/PW.png", "./images/RW.png", "./images/NW.png",
    "./images/BW.png", "./images/QW.png", "./images/KW.png"
];

self.addEventListener("install", (e) => {
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
    self.skipWaiting();
});

self.addEventListener("activate", (e) => {
    e.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", (e) => {
    if (e.request.method !== "GET") return;
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});