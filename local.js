// Déroulement de la partie, éditeur de position, paramètres, flèche
let edition = false, outil = "", avantEdition = null;
const $ = (id) => document.getElementById(id);
const DEPART = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";
let partie = { fen: DEPART, coups: [], deux: false, humain: "B" };
let bot = null, analyseur = null, num = 0;

function creer(recevoir) {
    const w = new Worker("worker.js");
    w.onmessage = (e) => recevoir(e.data);
    w.onerror = (e) => message("Erreur moteur : " + e.message);
    return w;
}
const demande = (analyser) => ({ ...partie, n: num, analyser, temps: Number($("temps").value) });

// Arrête l'analyse, et la réflexion du bot s'il est en train de jouer
function interrompre() {
    num++;
    analyseur?.terminate();
    analyseur = null;
    if (occupe) { bot?.terminate(); bot = null; occupe = false; }
    arreterRelecture();
    fermerPromotion();
}
function actualiser() {
    interrompre();
    occupe = true;
    bot ||= creer(recevoir);
    bot.postMessage(demande(false));
    montrerMode();
}
function montrerMode() {
    [...$("mode").children].forEach((b, i) => {
        const actif = i === (suivi ? 2 : Number(partie.deux));
        b.classList.toggle("actif", actif);
        b.setAttribute("aria-pressed", actif);
    });
    $("choix-camp").hidden = partie.deux; // À deux, personne n’affronte le bot
    $("titre-nouvelle").textContent = partie.deux ? "Camp en bas" : "Votre camp";
}
function montrerEditeur(ouvert) {
    edition = ouvert;
    $("editeur").hidden = !ouvert;
    $("actions").hidden = ouvert;
    appliquerOptions();
}
const orienter = () => etat.humain = partie.deux && !suivi && $("opt-tourner").checked ? etat.trait : partie.humain;

function recevoir(msg) {
    if (msg.type === "analyse") {
        noterAnalyse(partie.coups.length, msg.analyse);
        return afficherAnalyse(msg.analyse);
    }
    if (msg.n !== num) return;
    if (msg.erreur) {
        occupe = false;
        if (!suivi) montrerEditeur(true);
        return message("Erreur : " + msg.erreur);
    }
    if (msg.joue) partie.coups.push(msg.joue);
    const avant = etat;
    etat = msg.etat;
    etat.deux = partie.deux;
    orienter();
    occupe = !etat.deux && etat.trait !== partie.humain && etat.etat === 0;
    selection = null;
    if (etat.deux || (!occupe && etat.etat === 0)) etat.analyse = null;
    afficher();
    sonPosition(avant);
    noterPosition();
    if (!occupe) analyser();
}

// Meilleur coup du camp au trait, jusqu'à ce que le joueur joue
function analyser() {
    analyseur?.terminate();
    analyseur = null;
    if (etat.etat !== 0 || !["opt-barre", "opt-detail", "opt-stats", "opt-fleche", "opt-phrases"].some(id => $(id).checked)) return;
    analyseur = creer(d => {
        if (d.erreur) return message("Erreur d’analyse : " + d.erreur);
        if (d.type !== "analyse") return;
        etat.analyse = { ...d.analyse, direct: true };
        noterAnalyse(partie.coups.length, d.analyse);
        afficherAnalyse(etat.analyse);
    });
    analyseur.postMessage(demande(true));
}

function commencer(fen, humain) {
    interrompre();
    bot?.terminate();
    bot = null;
    montrerEditeur(false);
    partie = { fen, coups: [], deux: partie.deux, humain };
    actualiser();
    jouerSon("debut");
}
const nouvellePartie = (couleur) => commencer(DEPART, couleur);
function jouer(origine, destination, promotion) {
    partie.coups.push([origine, destination, promotion || 0]);
    actualiser();
}
function changerMode(deux) {
    if (suivi) { // La partie d’avant reprend où elle en était
        quitterDirect();
        partie.deux = deux;
        return actualiser();
    }
    if (deux === partie.deux) return;
    partie.deux = deux;
    // Contre le bot, on garde le camp qui a le trait
    if (!deux && etat) partie.humain = etat.trait;
    if (edition) montrerMode();
    else actualiser();
}

const grille = (b) => [7, 6, 5, 4, 3, 2, 1, 0].map(y => b.slice(y * 8, y * 8 + 8));
const lirePlan = (fen) => fen.split(" ")[0].split("/").reverse().flatMap(r => [...r].flatMap(c => /\d/.test(c) ? Array(+c).fill("") : [c]));
const texteLocal = () => etat.etat === 2 ? "Échec et mat : les blancs gagnent" : etat.etat === 3 ? "Échec et mat : les noirs gagnent"
    : etat.etat === 1 ? "Match nul" : "Aux " + (etat.trait === "W" ? "blancs" : "noirs") + " de jouer" + (etat.echec ? " (échec)" : "");

// Éditeur : on choisit une pièce, puis on clique sur les cases
function ouvrirEditeur() {
    interrompre();
    avantEdition = partie;
    const b = etat ? etat.plateau.slice().reverse().flat() : lirePlan(DEPART);
    $("fen").value = versFEN(b, etat?.trait || "W");
    $("camp").value = partie.humain;
    montrerEditeur(true);
    montrerEdition(b);
}
// Reprend la partie là où elle en était
function annulerEdition() {
    partie = { ...avantEdition, deux: partie.deux };
    montrerEditeur(false);
    actualiser();
}
function versFEN(b, t) {
    const plan = grille(b).map(r => r.map(c => c || "1").join("").replace(/1+/g, s => s.length)).join("/");
    return plan + " " + t.toLowerCase() + " KQkq -";
}
function montrerEdition(b) {
    $("trait").value = $("fen").value.split(" ")[1] === "b" ? "b" : "w";
    etat = { deux: true, plateau: grille(b), trait: $("fen").value.split(" ")[1] === "b" ? "B" : "W", humain: "W",
        etat: 0, coups: [], dernier: null, analyse: null };
    selection = null;
    afficher();
    message("Composez la position");
}
function poser(n) {
    const b = etat.plateau.slice().reverse().flat();
    b[n] = b[n] === outil ? "" : outil;
    $("fen").value = versFEN(b, etat.trait);
    montrerEdition(b);
}

function fleche(coup) {
    const svg = $("fleche");
    svg.replaceChildren();
    if (!coup && etat?.coups.length === 1) coup = etat.coups[0];
    if (!coup || !$("opt-fleche").checked) return;
    const base = svg.getBoundingClientRect();
    const [a, z] = [coup[0], coup[1]].map(n => {
        const r = cellule(n).getBoundingClientRect();
        return [r.x + r.width / 2 - base.x, r.y + r.height / 2 - base.y, r.width];
    });
    const angle = Math.atan2(z[1] - a[1], z[0] - a[0]), l = Math.hypot(z[0] - a[0], z[1] - a[1]), c = a[2];
    const forme = document.createElementNS("http://www.w3.org/2000/svg", "path");
    forme.setAttribute("d", `M0 ${-c * .09}H${l - c * .38}V${-c * .23}L${l} 0L${l - c * .38} ${c * .23}V${c * .09}H0Z`);
    forme.setAttribute("transform", `translate(${a[0]} ${a[1]}) rotate(${angle * 180 / Math.PI})`);
    svg.appendChild(forme);
}

function appliquerOptions() {
    $("barre").hidden = !$("opt-barre").checked;
    $("detail").hidden = !$("opt-detail").checked;
    document.documentElement.classList.toggle("sans-barres", !$("opt-barre").checked && !$("opt-detail").checked);
    cacherBulle();
    $("stats").hidden = edition || !$("opt-stats").checked;
    afficherCommentaire();
}

function initOptions() {
    for (const id of ["opt-barre", "opt-detail", "opt-stats", "opt-fleche", "opt-tourner", "opt-phrases", "opt-sons"]) {
        const caseOpt = $(id);
        try { const v = localStorage.getItem(id); if (v !== null) caseOpt.checked = v === "1"; } catch (e) { }
        caseOpt.addEventListener("change", () => {
            try { localStorage.setItem(id, caseOpt.checked ? "1" : "0"); } catch (e) { }
            if (id === "opt-sons") return;
            appliquerOptions();
            if (!etat || edition || occupe) return;
            orienter();
            afficher();
            noterPosition();
            analyser();
        });
    }
    for (const p of [..."KQRBNPkqrbnp", ""]) {
        const bouton = document.createElement("button");
        if (p) bouton.innerHTML = `<img src="${pieces[p]}" alt="${p}">`;
        else bouton.textContent = "Effacer";
        bouton.onclick = () => {
            outil = p;
            [...$("palette").children].forEach(x => x.classList.toggle("actif", x === bouton));
        };
        $("palette").appendChild(bouton);
    }
    $("palette").lastChild.click();
    [...$("mode").children].forEach((b, i) => b.onclick = () => i < 2 ? changerMode(i === 1) : suivi ? allerA(Infinity) : entrerDirect());
    initDetail();
    initDirect();
    initSons();
    appliquerOptions();
    $("editer").onclick = ouvrirEditeur;
    $("annuler").onclick = annulerEdition;
    $("nouvelle").onclick = () => $("dialogue-nouvelle").showModal();
    $("regler").onclick = () => $("dialogue-reglages").showModal();
    for (const d of document.querySelectorAll("dialog")) {
        d.addEventListener("click", (e) => { // Un appui en dehors, ou sur un bouton, referme
            if (e.target === d || e.target.closest("button")) d.close();
        });
    }
    try { $("stats").open = localStorage.getItem("stats-ouvertes") === "1"; } catch (e) { }
    $("stats").addEventListener("toggle", () => {
        try { localStorage.setItem("stats-ouvertes", $("stats").open ? "1" : "0"); } catch (e) { }
    });
    $("lancer").onclick = () => commencer($("fen").value, $("camp").value);
    $("vider").onclick = () => { $("fen").value = "4k3/8/8/8/8/8/8/4K3 w - -"; montrerEdition(lirePlan($("fen").value)); };
    $("fen").onchange = () => { const b = lirePlan($("fen").value); if (b.length === 64) montrerEdition(b); else message("FEN illisible"); };
    $("trait").onchange = () => {
        const f = $("fen").value.split(" ");
        f[1] = $("trait").value;
        $("fen").value = f.join(" ");
        $("fen").onchange();
    };
    addEventListener("resize", () => etat && afficher());
}
