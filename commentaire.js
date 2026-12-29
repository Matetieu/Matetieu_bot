// Une courte phrase après chaque coup : on compare l'évaluation de la position d'avant et de celle d'après,
// à la même profondeur, et on nomme le critère qui a le plus baissé
const PROFONDEUR_AVIS = 8; // Profondeur minimale pour juger un coup
const PROFONDEUR_RELECTURE = 11; // Pour une position d'avant que le site n'a pas eu le temps d'analyser
const FAUTES = [[0.3, "gaffe"], [0.2, "erreur"], [0.1, "imprécision"], [0.04, "coup correct"]]; // Perte de chances de gain, de -1 à 1
// [le camp qui joue y perd, l'adversaire y gagne]
const RAISONS_COUP = [
    ["perd du matériel", "perd du matériel"],
    ["pièces moins actives", "libère les pièces adverses"],
    ["affaiblit son roi", "relâche l’attaque sur le roi"],
    ["abîme ses pions", "renforce les pions adverses"]
];

const fiches = new Map(); // Position → analyses par profondeur
let relecteur = null;

function fiche(n) { // Position après n coups de la partie affichée
    const cle = partie.fen + "|" + partie.coups.slice(0, n).join(";");
    if (!fiches.has(cle)) {
        if (fiches.size > 1500) fiches.clear();
        fiches.set(cle, { analyses: [], fin: null, seul: false });
    }
    return fiches.get(cle);
}

function noterAnalyse(n, a) {
    fiche(n).analyses[a.profondeur] = a;
    afficherCommentaire();
}

function noterPosition() {
    const f = fiche(partie.coups.length);
    if (etat.etat !== 0) f.fin = etat.etat === 1 ? "nulle" : "mat";
    if (etat.etat === 0 && etat.coups.length === 1) f.seul = true;
    afficherCommentaire();
    relire();
}

// Analyse rapidement, dans un second Worker, les positions d'avant qui manquent
function relire() {
    if (!$("opt-phrases").checked || relecteur?.occupe) return;
    const n = partie.coups.length;
    const k = [n - 1, n - 2].find(k => k >= 0 && !fiche(k).seul && !fiche(k).relue && atteinte(fiche(k)) <= PROFONDEUR_AVIS);
    if (k === undefined) return;
    if (!relecteur) {
        relecteur = new Worker("worker.js");
        relecteur.onmessage = ({ data }) => {
            if (data.type === "analyse") return noterAnalyse(relecteur.k, data.analyse);
            const f = fiche(relecteur.k);
            f.relue = true; // Même en cas d'erreur : on n'insiste pas
            f.seul = !!data.seul;
            relecteur.occupe = false;
            afficherCommentaire();
            relire();
        };
        relecteur.onerror = () => arreterRelecture();
    }
    relecteur.occupe = true;
    relecteur.k = k;
    relecteur.postMessage({ ...partie, coups: partie.coups.slice(0, k), deux: true, analyser: true, profondeur: PROFONDEUR_RELECTURE });
}

function arreterRelecture() {
    if (!relecteur?.occupe) return;
    relecteur.terminate();
    relecteur = null;
}

const estMat = (a) => Math.abs(a.score) > 900;
const coupsAvantMat = (a) => Math.max(1, Math.ceil((1000 - Math.abs(a.score)) / 2));

// Un mat trouvé ne changera plus : il vaut pour toutes les profondeurs
function atteinte(f) {
    const max = f.analyses.length - 1;
    return max >= 0 && estMat(f.analyses[max]) ? 99 : max;
}

function analyseA(f, profondeur) {
    for (let p = Math.min(profondeur, f.analyses.length - 1); p >= 0; p--) if (f.analyses[p]) return f.analyses[p];
    return null;
}

// Chances de gain des blancs, de -1 à 1 (formule publique de Lichess) : perdre un pion compte moins
// quand la partie est déjà gagnée
const chances = (a) => estMat(a) ? Math.sign(a.score) : 2 / (1 + Math.exp(-0.368 * a.score)) - 1;

// Avis sur le coup numéro k : { texte, faute }, ou null tant que l'analyse manque
function avis(k, camp) {
    const avant = fiche(k), apres = fiche(k + 1);
    if (apres.fin === "mat") return { texte: "échec et mat" };
    if (avant.seul) return { texte: "seul coup possible" };
    const p = Math.min(apres.fin ? 98 : atteinte(apres), atteinte(avant) - 1);
    if (p < PROFONDEUR_AVIS) return null;
    const a = analyseA(avant, p + 1), b = apres.fin ? { score: 0 } : analyseA(apres, p);
    if (!a || !b) return null;

    if (apres.fin) {
        const c = camp * chances(a);
        return c > 0.2 ? { texte: "gaffe, la partie est nulle", faute: true } : { texte: c < -0.2 ? "sauve la nulle" : "partie nulle" };
    }
    if (estMat(b)) {
        if (camp * b.score > 0) return { texte: "mène au mat en " + coupsAvantMat(b) };
        if (estMat(a) && camp * a.score < 0) return { texte: "le mat est inévitable" };
        const perdu = camp * chances(a) < -0.85; // La partie était déjà perdue
        return { texte: (perdu ? "" : "gaffe, ") + "permet un mat en " + coupsAvantMat(b), faute: !perdu };
    }
    const perte = camp * (chances(a) - chances(b));
    if (estMat(a) && camp * a.score > 0) return { texte: "manque un mat en " + coupsAvantMat(a), faute: perte >= 0.2 };

    const memeCoup = a.coup.join() === partie.coups[k].join();
    const faute = !memeCoup && FAUTES.find(([seuil]) => perte >= seuil);
    if (!faute) {
        const gain = materielAVenir(b, camp > 0 ? 0 : 1) >= GAIN_VISIBLE;
        return { texte: (memeCoup ? "meilleur coup" : "bon coup") + (gain ? ", va gagner du matériel" : "") };
    }
    const raison = faute[0] >= 0.1 && raisonBaisse(a, b, camp);
    return { texte: faute[1] + (raison ? ", " + raison : ""), faute: faute[0] >= 0.2 };
}

function raisonBaisse(a, b, camp) {
    if (!a.criteres || !b.criteres) return "";
    const moi = camp > 0 ? 0 : 4, lui = 4 - moi;
    const pertes = [0, 1, 2, 3].map(i => [a.criteres[moi + i] - b.criteres[moi + i], b.criteres[lui + i] - a.criteres[lui + i]]);
    const totaux = pertes.map(([x, y]) => Math.max(0, x + y));
    const max = Math.max(...totaux), i = totaux.indexOf(max);
    if (max < 25 || max < 0.4 * totaux.reduce((x, y) => x + y)) return ""; // Pas de cause nette
    if (i === 0 && materielAVenir(a, camp > 0 ? 0 : 1) >= GAIN_VISIBLE && materielAVenir(b, camp > 0 ? 1 : 0) < GAIN_VISIBLE)
        return "laisse passer un gain de matériel";
    return RAISONS_COUP[i][pertes[i][0] >= pertes[i][1] ? 0 : 1];
}

// "Cf3", "exd5", "O-O", "e8=D"
function notation(k) {
    const b = lirePlan(partie.fen);
    for (const [o, d, promotion] of partie.coups.slice(0, k)) deplacer(b, o, d, promotion);
    const [o, d, promotion] = partie.coups[k], piece = b[o].toLowerCase();
    if (piece === "k" && Math.abs(o - d) === 2) return { blancs: b[o] === "K", texte: d > o ? "O-O" : "O-O-O" };
    const prise = b[d] !== "" || (piece === "p" && o % 8 !== d % 8);
    const lettre = piece === "p" ? (prise ? nomCase(o)[0] : "") : { n: "C", b: "F", r: "T", q: "D", k: "R" }[piece];
    return { blancs: b[o] === b[o].toUpperCase(),
        texte: lettre + (prise ? "x" : "") + nomCase(d) + (promotion ? "=" + { 2: "F", 3: "C", 4: "T", 5: "D" }[promotion] : "") };
}

function deplacer(b, o, d, promotion) {
    const piece = b[o], blancs = piece === piece.toUpperCase(), type = piece.toLowerCase();
    if (type === "p" && o % 8 !== d % 8 && !b[d]) b[d + (blancs ? -8 : 8)] = ""; // En passant
    if (type === "k" && Math.abs(o - d) === 2) {
        const tour = d > o ? d + 1 : d - 2;
        b[(o + d) / 2] = b[tour];
        b[tour] = "";
    }
    const promue = promotion && promotions.find(p => p[0] === promotion)[1];
    b[d] = promue ? (blancs ? promue.toUpperCase() : promue) : piece;
    b[o] = "";
}

// Le dernier coup de chaque camp, dans le même ordre que sur l'échiquier
function afficherCommentaire() {
    const zone = $("commentaire"), n = partie.coups.length;
    zone.hidden = edition || !n || !etat || !$("opt-phrases").checked;
    if (zone.hidden) return;
    const lignes = [n - 1, n - 2].filter(k => k >= 0).map(k => {
        const { blancs, texte } = notation(k), a = avis(k, blancs ? 1 : -1);
        const p = document.createElement("p");
        p.className = "avis " + (blancs ? "white" : "black") + (k < n - 1 ? " ancien" : "") + (a?.faute ? " faute" : "");
        p.textContent = texte + " : " + (a ? a.texte : "…");
        return { p, enBas: blancs === (etat.humain !== "B") };
    });
    zone.replaceChildren(...lignes.sort((x, y) => x.enBas - y.enBas).map(l => l.p));
}
