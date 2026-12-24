let worker = null;
let reqId = 0;
const enAttente = new Map();

function initWorker() {
    worker = new Worker("worker.js");
    worker.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === "analyse") {
            afficherAnalyse(msg.analyse);
            return;
        }
        const req = enAttente.get(msg.id);
        if (!req) return;
        enAttente.delete(msg.id);
        if (msg.ok) req.resolve(msg.data);
        else req.reject(new Error(msg.erreur));
    };
    worker.onerror = (e) => {
        for (const req of enAttente.values())
            req.reject(new Error(e.message || "Erreur Worker"));
        enAttente.clear();
    };
}

async function demarrer() {
    document.querySelector("table").addEventListener("click", clicCase);
    document.getElementById("jouer-blancs").addEventListener("click", () => nouvellePartie("W"));
    document.getElementById("jouer-noirs").addEventListener("click", () => nouvellePartie("B"));

    const temps = document.getElementById("temps");
    try {
        const garde = localStorage.getItem("temps");
        if ([...temps.options].some(o => o.value === garde)) temps.value = garde;
        temps.addEventListener("change", () => localStorage.setItem("temps", temps.value));
    } catch (e) { /* stockage désactivé */ }

    document.getElementById("promotion-overlay").addEventListener("click", (e) => {
        if (e.target.id === "promotion-overlay") fermerPromotion();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") fermerPromotion();
    });

    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => { });
    }

    initWorker();
    if (await echanger("etat")) await tourIA();
}

async function echanger(action, payload = {}) {
    occupe = true;
    majBoutons();
    try {
        etat = await new Promise((resolve, reject) => {
            const id = ++reqId;
            enAttente.set(id, { resolve, reject });
            worker.postMessage({ id, action, payload });
        });
        selection = null;
        occupe = false;
        afficher();
        return true;
    } catch (e) {
        occupe = false;
        message("Erreur moteur : " + e.message);
        return false;
    } finally {
        majBoutons();
    }
}

async function tourIA() {
    if (etat.etat !== 0 || etat.trait === etat.humain) return;
    afficherAnalyse(null);
    await echanger("ia", { temps: Number(document.getElementById("temps").value) });
}

async function nouvellePartie(couleur) {
    if (occupe) return;
    fermerPromotion();
    if (await echanger("nouvelle", { humain: couleur })) await tourIA();
}

async function jouer(origine, destination, promotion) {
    fermerPromotion();
    if (await echanger("coup", { o: origine, d: destination, p: promotion })) await tourIA();
}

const pieces = {
    "p": "images/PB.png",
    "r": "images/RB.png",
    "n": "images/NB.png",
    "b": "images/BB.png",
    "q": "images/QB.png",
    "k": "images/KB.png",

    "P": "images/PW.png",
    "R": "images/RW.png",
    "N": "images/NW.png",
    "B": "images/BW.png",
    "Q": "images/QW.png",
    "K": "images/KW.png"
};

const files = ["A", "B", "C", "D", "E", "F", "G", "H"];
const promotions = [[5, "q"], [4, "r"], [2, "b"], [3, "n"]]; // [code C, lettre]

let etat = null;      // Dernière position reçue du programme
let selection = null; // Case de la pièce choisie (0 = a1, 63 = h8)
let occupe = false;   // Vrai pendant un échange avec le programme

// La réponse arrive ligne par ligne : des analyses, puis la position
async function lireReponse(reponse) {
    const lecteur = reponse.body.getReader();
    const decodeur = new TextDecoder();
    let reste = "", position = null, fini = false;

    while (!fini) {
        const { done, value } = await lecteur.read();
        fini = done;
        reste += decodeur.decode(value, { stream: !done });
        const lignes = reste.split("\n");
        reste = done ? "" : lignes.pop();

        for (const ligne of lignes) {
            if (!ligne) continue;
            const donnees = JSON.parse(ligne);
            if (donnees.plateau) position = donnees;
            else afficherAnalyse(donnees.analyse);
        }
    }
    if (!position) throw new Error("réponse incomplète");
    return position;
}

function clicCase(evenement) {
    const cellule = evenement.target.closest("td[data-case]");
    if (!cellule || occupe || !etat) return;

    const numero = Number(cellule.dataset.case);
    const choix = etat.coups.filter(c => c[0] === selection && c[1] === numero);
    fermerPromotion();

    if (choix.length === 1) {
        jouer(selection, numero, choix[0][2]);
    } else if (choix.length > 1) {
        demanderPromotion(selection, numero);
    } else {
        // Sélection (ou désélection) d'une pièce qui peut bouger
        const jouable = etat.coups.some(c => c[0] === numero);
        selection = jouable && numero !== selection ? numero : null;
        afficher();
    }
}

function demanderPromotion(origine, destination) {
    const overlay = document.getElementById("promotion-overlay");
    const zone = document.getElementById("promotion");
    zone.replaceChildren();

    for (const [code, lettre] of promotions) {
        const bouton = document.createElement("button");
        const img = document.createElement("img");
        const piece = etat.humain === "W" ? lettre.toUpperCase() : lettre;
        img.src = pieces[piece];
        img.alt = { q: "Dame", r: "Tour", b: "Fou", n: "Cavalier" }[lettre];
        bouton.title = img.alt;
        bouton.appendChild(img);
        bouton.addEventListener("click", () => jouer(origine, destination, code));
        zone.appendChild(bouton);
    }

    overlay.hidden = false;
}

function fermerPromotion() {
    document.getElementById("promotion-overlay").hidden = true;
    document.getElementById("promotion").replaceChildren();
}

function cellule(numero) {
    // Le plateau est retourné quand on joue les noirs
    const n = etat.humain === "B" ? 63 - numero : numero;
    return document.querySelector("." + files[n % 8] + ".r" + (Math.floor(n / 8) + 1));
}

function afficher() {
    for (let numero = 0; numero < 64; numero++) {
        const td = cellule(numero);
        const piece = etat.plateau[7 - Math.floor(numero / 8)][numero % 8];
        td.dataset.case = numero;
        td.classList.remove("dernier", "selection", "possible", "prise");

        // On ne recrée l'image que si la pièce a changé (évite le clignotement)
        if (td.dataset.piece !== piece) {
            td.dataset.piece = piece;
            td.replaceChildren();
            if (piece !== "") {
                const img = document.createElement("img");
                img.src = pieces[piece];
                img.style.width = "100%";
                img.style.height = "100%";
                td.appendChild(img);
            }
        }
    }

    if (etat.dernier) etat.dernier.forEach(n => cellule(n).classList.add("dernier"));
    if (selection !== null) {
        cellule(selection).classList.add("selection");
        for (const [o, d] of etat.coups) {
            if (o === selection) {
                cellule(d).classList.add(cellule(d).dataset.piece ? "prise" : "possible");
            }
        }
    }

    afficherReperes();
    message(texteEtat());
    afficherAnalyse(etat.analyse);
    afficherFinDePartie();
}

function nomCase(numero) {
    return files[numero % 8].toLowerCase() + (Math.floor(numero / 8) + 1);
}

function afficherAnalyse(a) {
    const ecrire = (id, texte) => { document.getElementById(id).textContent = texte; };

    if (!a) {
        ["profondeur", "score", "coup", "noeuds", "table", "temps"].forEach(n => ecrire("stat-" + n, "–"));
        if (!etat.dernier) afficherBarre(50, "0.0", true); // Nouvelle partie
        return;
    }

    const valeur = Math.abs(a.score);
    const blancsDevant = a.score >= 0;
    let part, court, long;

    if (valeur > 900) { // Mat trouvé
        let demiCoups = Math.round(1000 - valeur);
        if (etat.trait === etat.humain) demiCoups--; // L'IA a déjà joué le premier
        const coups = Math.max(1, Math.ceil(demiCoups / 2));
        part = blancsDevant ? 100 : 0;
        court = "M" + coups;
        long = "mat en " + coups + (blancsDevant ? " (blancs)" : " (noirs)");
    } else {
        // Courbe en S : un pion d'avance donne environ 60 % de la barre
        part = Math.min(96, Math.max(4, 100 / (1 + Math.exp(-a.score / 2.5))));
        court = valeur.toFixed(1);
        long = (a.score > 0 ? "+" : "") + a.score.toFixed(2);
    }
    afficherBarre(part, court, blancsDevant);

    const lettres = { 2: "F", 3: "C", 4: "T", 5: "D" };
    const [origine, destination, promotion] = a.coup;
    ecrire("stat-profondeur", a.profondeur);
    ecrire("stat-score", long);
    ecrire("stat-coup", nomCase(origine) + " → " + nomCase(destination) + (promotion ? "=" + lettres[promotion] : ""));
    ecrire("stat-noeuds", a.noeuds.toLocaleString("fr-FR"));
    ecrire("stat-table", a.table.toLocaleString("fr-FR"));
    ecrire("stat-temps", (a.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " s");
}

// partBlancs : hauteur blanche en % ; le texte se place du côté du camp en tête
function afficherBarre(partBlancs, texte, blancsDevant) {
    const retourne = etat.humain === "B";
    const blanc = document.getElementById("barre-blancs");
    const score = document.getElementById("barre-score");

    blanc.style.height = partBlancs + "%";
    blanc.style.top = retourne ? "0" : "auto";
    blanc.style.bottom = retourne ? "auto" : "0";

    const enHaut = blancsDevant === retourne;
    score.textContent = texte;
    score.style.top = enHaut ? "0.6vmin" : "auto";
    score.style.bottom = enHaut ? "auto" : "0.6vmin";
    score.style.color = blancsDevant ? "black" : "white";
}

function afficherFinDePartie() {
    if (etat.etat === 1) afficherBarre(50, "½", true);
    else if (etat.etat === 2) afficherBarre(100, "1-0", true);
    else if (etat.etat === 3) afficherBarre(0, "0-1", false);
}

function afficherReperes() {
    const retourne = etat.humain === "B";
    document.querySelectorAll("td.numero").forEach((td, i) => {
        td.textContent = retourne ? i + 1 : 8 - i;
    });
    // La première cellule de la ligne des lettres est le coin vide
    [...document.querySelectorAll("td.lettre")].slice(1).forEach((td, i) => {
        td.textContent = files[retourne ? 7 - i : i];
    });
}

function texteEtat() {
    if (etat.etat === 2 || etat.etat === 3) {
        const gagnant = etat.etat === 2 ? "W" : "B";
        return "Échec et mat : " + (gagnant === etat.humain ? "vous avez gagné !" : "l'IA a gagné.");
    }
    if (etat.etat === 1) {
        if (etat.motif === "pat") return "Match nul par pat.";
        if (etat.motif === "50 coups") return "Match nul : règle des 50 coups.";
        return "Match nul (répétition ou matériel insuffisant).";
    }
    if (etat.trait !== etat.humain) return "L'IA réfléchit…";
    return etat.echec ? "Vous êtes en échec !" : "À vous de jouer !";
}

function message(texte) {
    document.getElementById("infos").textContent = texte;
}

function majBoutons() {
    document.querySelectorAll("#boutons button").forEach(b => b.disabled = occupe);
}
