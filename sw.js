const CACHE = "echecs-v21";
const ASSETS = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./materiel.js",
    "./verdict.js",
    "./detail.js",
    "./commentaire.js",
    "./local.js",
    "./direct.js",
    "./sons.js",
    "./sons/coup.mp3",
    "./sons/prise.mp3",
    "./sons/echec.mp3",
    "./sons/debut.mp3",
    "./sons/gagne.mp3",
    "./sons/perdu.mp3",
    "./sons/nulle.mp3",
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
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" })))));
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
    if (new URL(e.request.url).origin !== location.origin) return; // Lichess : jamais par le cache
    // Le réseau d’abord : une mise à jour est prise en compte ; le cache sert hors ligne
    e.respondWith(fetch(e.request, { cache: "no-cache" }).catch(() => caches.match(e.request)));
});