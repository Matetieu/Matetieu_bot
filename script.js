async function demarrer() {
    document.querySelector("#echiquier table").addEventListener("click", clicCase);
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

    initOptions();
    actualiser();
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

function clicCase(evenement) {
    const cellule = evenement.target.closest("td[data-case]");
    if (!cellule || occupe || !etat || suivi) return;
    if (edition) return poser(Number(cellule.dataset.case));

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
        const piece = etat.trait === "W" ? lettre.toUpperCase() : lettre;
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
    afficherMateriel();
    message(texteEtat());
    afficherAnalyse(etat.analyse);
    if (barreMontree) dessinerBarre(); // L'échiquier a pu être retourné
    afficherFinDePartie();
}

function nomCase(numero) {
    return files[numero % 8].toLowerCase() + (Math.floor(numero / 8) + 1);
}

function afficherAnalyse(a) {
    const ecrire = (id, texte) => { document.getElementById(id).textContent = texte; };
    fleche(a && (a.direct || etat.trait !== etat.humain) ? a.coup : null);

    if (!a) {
        ["profondeur", "score", "coup", "noeuds", "table", "temps"].forEach(n => ecrire("stat-" + n, "–"));
        if (!etat.dernier) { // Nouvelle partie
            oublierBarre();
        }
        return;
    }

    const valeur = Math.abs(a.score);
    const blancsDevant = a.score >= 0;
    let part, court, long;

    if (valeur > 900) { // Mat trouvé
        let demiCoups = Math.round(1000 - valeur);
        if (etat.trait === etat.humain && !a.direct) demiCoups--; // L'IA a déjà joué le premier
        const coups = Math.max(1, Math.ceil(demiCoups / 2));
        part = blancsDevant ? 100 : 0;
        court = "#" + coups;
        long = "mat en " + coups + (blancsDevant ? " (blancs)" : " (noirs)");
    } else {
        // Courbe en S : un pion d'avance donne environ 60 % de la barre
        part = Math.min(92, Math.max(8, 100 / (1 + Math.exp(-a.score / 2.5))));
        court = signe(a.score, valeur < 9.95 ? 1 : 0);
        long = signe(a.score, 2);
    }
    proposerBarre({ a, part, court, blancsDevant });
    ecrire("total-score", a.criteres ? signe(a.score, 2) : "–");

    const lettres = { 2: "F", 3: "C", 4: "T", 5: "D" };
    const [origine, destination, promotion] = a.coup;
    ecrire("stat-profondeur", a.profondeur);
    ecrire("stat-score", long);
    ecrire("stat-coup", nomCase(origine) + " → " + nomCase(destination) + (promotion ? "=" + lettres[promotion] : ""));
    ecrire("stat-noeuds", a.noeuds.toLocaleString("fr-FR"));
    ecrire("stat-table", a.table.toLocaleString("fr-FR"));
    ecrire("stat-temps", (a.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " s");
}

// "+1.8", "-0.4" ou "0.0" : jamais de signe devant un score arrondi à zéro
function signe(score, decimales) {
    const texte = score.toFixed(decimales);
    return Number(texte) === 0 ? texte.replace("-", "") : (score > 0 ? "+" : "") + texte;
}

// À chaque nouvelle position, les deux barres attendent la profondeur 12 ou 2 s de réflexion, au premier des deux.
// Ensuite, elles suivent chaque profondeur. Les critères de la barre détaillée ne changent que si l'évaluation
// change vraiment : ils bougeraient sans arrêt.
const PROFONDEUR_BARRE = 12;
const ATTENTE_BARRE = 2000; // En ms
const CHANGEMENT_NET = 0.1; // En chances de gain, de -1 à 1 : environ un demi-pion à égalité
let barreMontree = null, barreProchaine = null; // { a, part, court, blancsDevant }
let positionBarre = null, minuterieBarre = 0, barrePrete = false, heureBarre = 0;

function proposerBarre(v) {
    const position = partie.fen + "|" + partie.coups.join(";");
    if (position !== positionBarre) {
        // Coups joués très vite : on montre au moins la dernière évaluation connue
        if (barreProchaine && !barrePrete && Date.now() - heureBarre >= ATTENTE_BARRE) montrerBarre();
        positionBarre = position;
        barrePrete = false;
        clearTimeout(minuterieBarre);
        minuterieBarre = setTimeout(debloquerBarre, ATTENTE_BARRE);
    }
    barreProchaine = v;
    if (barrePrete) {
        // Une option cochée relance l'analyse du début : on garde le résultat le plus profond
        if (v.a.profondeur >= barreMontree.a.profondeur) montrerBarre(changementNet(v.a, analyseDetail));
    } else if (v.a.profondeur >= PROFONDEUR_BARRE) debloquerBarre();
}

function debloquerBarre() {
    clearTimeout(minuterieBarre);
    barrePrete = true;
    montrerBarre();
}

const changementNet = (a, b) => estMat(a) || estMat(b) ? a.score !== b.score : Math.abs(chances(a) - chances(b)) >= CHANGEMENT_NET;

function montrerBarre(avecCriteres = true) {
    barreMontree = barreProchaine;
    heureBarre = Date.now();
    if (avecCriteres) donnerCriteres(barreMontree.a);
    dessinerBarre();
}

function dessinerBarre() {
    afficherBarre(barreMontree.part, barreMontree.court, barreMontree.blancsDevant);
}

function oublierBarre() {
    clearTimeout(minuterieBarre);
    barreMontree = barreProchaine = positionBarre = null;
    barrePrete = false;
    heureBarre = 0;
    donnerCriteres(null);
    document.getElementById("total-score").textContent = "–";
    afficherBarre(50, "0.0", true);
}

// partBlancs : hauteur blanche en % ; le texte se place du côté du camp en tête
function afficherBarre(partBlancs, texte, blancsDevant) {
    afficherDetail(partBlancs); // Même séparation ; disparaît à 0 et 100 % (mat)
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
    if (etat.etat !== 0) clearTimeout(minuterieBarre);
    if (etat.etat === 1) afficherBarre(50, "½", true);
    else if (etat.etat === 2) afficherBarre(100, "1-0", true);
    else if (etat.etat === 3) afficherBarre(0, "0-1", false);
}

function afficherReperes() {
    const retourne = etat.humain === "B";
    // Écrits par la feuille de style dans la colonne de gauche et la rangée du bas
    document.querySelectorAll("#echiquier td.A").forEach((td, i) => { td.dataset.rangee = retourne ? i + 1 : 8 - i; });
    document.querySelectorAll("#echiquier td.r1").forEach((td, i) => { td.dataset.colonne = files[retourne ? 7 - i : i].toLowerCase(); });
}

function texteEtat() {
    if (suivi) return texteDirect();
    if (etat.deux) return texteLocal();
    if (etat.etat === 2 || etat.etat === 3) {
        const gagnant = etat.etat === 2 ? "W" : "B";
        return "Échec et mat : " + (gagnant === etat.humain ? "vous avez gagné !" : "Matetieu_bot a gagné.");
    }
    if (etat.etat === 1) {
        if (etat.motif === "pat") return "Match nul par pat.";
        if (etat.motif === "50 coups") return "Match nul : règle des 50 coups.";
        return "Match nul (répétition ou matériel insuffisant).";
    }
    if (etat.trait !== etat.humain) return "Matetieu_bot réfléchit…";
    return etat.echec ? "Vous êtes en échec !" : "À vous de jouer !";
}

function message(texte) {
    document.getElementById("infos").textContent = texte;
}

