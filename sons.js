// Sons de l'échiquier : thème « sfx » de Lichess, par Enigmahack, AGPLv3+ (voir sons/LICENCE.txt)
const FICHIERS_SONS = ["coup", "prise", "echec", "debut", "gagne", "perdu", "nulle"];
const VOLUME = 0.7;
// Ce que l'on entend : [fichier, départ en secondes]
const SONS = {
    debut: [["debut", 0]],
    coup: [["coup", 0]],
    prise: [["prise", 0]],
    roque: [["coup", 0], ["coup", 0.13]], // Le roi, puis la tour
    echec: [["coup", 0], ["echec", 0.05]],
    priseEchec: [["prise", 0], ["echec", 0.05]],
    gagne: [["gagne", 0]],
    perdu: [["perdu", 0]],
    nulle: [["nulle", 0]]
};

let audio = null, sortie = null;
const chargements = {}; // Fichiers téléchargés dès l'ouverture, décodés au premier geste
const tampons = {};
let sonVu = { partie: null, n: 0 }; // Dernière position entendue

// Les navigateurs n'autorisent le son qu'après un premier geste
function debloquerAudio() {
    const Contexte = window.AudioContext || window.webkitAudioContext;
    if (!Contexte) return;
    if (!audio) {
        audio = new Contexte();
        sortie = audio.createGain();
        sortie.gain.value = VOLUME;
        sortie.connect(audio.destination);
        for (const nom of FICHIERS_SONS)
            tampons[nom] = chargements[nom].then(octets => octets && audio.decodeAudioData(octets)).catch(() => null);
    }
    if (audio.state !== "running") audio.resume().catch(() => { });
}

async function jouerSon(nom, delai = 0) {
    if (!audio || !$("opt-sons").checked) return;
    const demande = Date.now();
    const [sons] = await Promise.all([Promise.all(SONS[nom].map(([fichier]) => tampons[fichier])), audio.resume()]);
    if (Date.now() - demande > 400) return; // Trop tard, le son est abandonné
    sons.forEach((tampon, i) => {
        if (!tampon) return;
        const source = audio.createBufferSource();
        source.buffer = tampon;
        source.connect(sortie);
        source.start(audio.currentTime + delai + SONS[nom][i][1]);
    });
}

const compterPieces = (plateau) => plateau.flat().filter(Boolean).length;

// Appelée à chaque nouvelle position : un son seulement si la partie a avancé
function sonPosition(avant) {
    const n = partie.coups.length, suite = partie === sonVu.partie, avance = suite && n > sonVu.n, saut = n - sonVu.n;
    sonVu = { partie, n };
    if (suivi) {
        if (!suivi.positions.length) return;
        if (!suivi.entendue) { // Partie qui vient de s'ouvrir : pas de son pour les coups déjà joués
            suivi.entendue = Date.now();
            if (!suivi.fin) jouerSon("debut");
            return;
        }
        if (saut > 2 || Date.now() - suivi.entendue < 800) return; // Rattrapage, pas un coup joué
    }
    if (!avance || !avant) return;
    const [origine, destination] = partie.coups[n - 1];
    const ancien = suivi ? grille(lirePlan(suivi.positions[n - 1].fen)) : avant.plateau;
    const piece = ancien[7 - Math.floor(origine / 8)][origine % 8];
    const fini = !suivi && etat.etat !== 0;

    const prise = compterPieces(etat.plateau) < compterPieces(ancien);
    if (etat.echec) jouerSon(prise ? "priseEchec" : "echec");
    else if (prise) jouerSon("prise");
    else if (piece.toLowerCase() === "k" && Math.abs(origine - destination) === 2) jouerSon("roque");
    else jouerSon("coup");
    // En direct, c'est Lichess qui annonce la fin
    if (fini) jouerSon(etat.etat === 1 ? "nulle" : etat.deux || (etat.etat === 2) === (partie.humain === "W") ? "gagne" : "perdu", 0.3);
}

function sonFinDirect() {
    if (!suivi.fin || suivi.finEntendue) return;
    suivi.finEntendue = true;
    if (!suivi.entendue || ["aborted", "noStart"].includes(suivi.fin.statut)) return; // Déjà finie à l'ouverture
    const camp = partie.humain === "B" ? "black" : "white"; // Celui du bot
    jouerSon(!suivi.fin.gagnant ? "nulle" : suivi.fin.gagnant === camp ? "gagne" : "perdu", 0.3);
}

function initSons() {
    for (const nom of FICHIERS_SONS)
        chargements[nom] = fetch(`sons/${nom}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
    for (const geste of ["pointerup", "click", "keydown"]) document.addEventListener(geste, debloquerAudio, { capture: true, passive: true });
}
