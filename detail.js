// Barre d'évaluation détaillée : la barre classique, dont chaque part est découpée en quatre critères.
// Le moteur les mesure pour chaque camp sur la position finale de sa variante principale.
const CRITERES = [ // Même ordre que T_Analyse.criteres
    { nom: "Matériel", couleur: "#3f8cf0", icone: "M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z" },
    { nom: "Activité", couleur: "#f4b400", icone: "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" },
    { nom: "Sécurité du roi", couleur: "#e0507a", icone: "M12 2v6M9.5 4.5h5M12 11c1-4 9-4 9 1 0 3-3 4-3 6H6c0-2-3-3-3-6 0-5 8-5 9-1zM6 22h12" },
    { nom: "Pions", couleur: "#7fd6b0", icone: "M12 3a4 4 0 0 1 2.5 7c.5 4 1.5 6 4.5 8v3H5v-3c3-2 4-4 4.5-8A4 4 0 0 1 12 3zM8 10h8" }
];
// Les critères sont figés à cette profondeur : plus loin, les avantages se transforment en matériel.
// Le score et la séparation des barres continuent, eux, de suivre toute la recherche.
const PROFONDEUR_DETAIL = 6;
const EXAGERATION = 3; // Puissance appliquée aux poids quand la position est gagnante (1 = aucune)
const SEGMENT_MIN = 1.6; // En % de la barre : un critère très faible reste visible

let criteres = null; // Centipions : blancs (0 à 3) puis noirs (4 à 7)
let scoreCriteres = 0; // Score à la profondeur des critères
let scoreRecherche = 0; // Score de la recherche en cours, plus profonde
let segments = [];
let pointe = null; // Hauteur du pointeur sur la barre quand l'infobulle est ouverte

const icone = (i) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CRITERES[i].icone}"/></svg>`;

function initDetail() {
    const barre = document.getElementById("detail");
    segments = Array.from({ length: 8 }, (_, n) => {
        const segment = document.createElement("div");
        segment.className = n < 4 ? "segment" : "segment noirs";
        segment.style.setProperty("--critere", CRITERES[n % 4].couleur);
        segment.innerHTML = `<div>${icone(n % 4)}</div>`;
        barre.appendChild(segment);
        return segment;
    });
    document.querySelector("#criteres tbody").innerHTML = CRITERES.map((c, i) =>
        `<tr><th scope="row"><span class="pastille" style="background:${c.couleur}">${icone(i)}</span>${c.nom}</th><td>–</td><td>–</td><td>–</td></tr>`).join("");

    const montrer = (e) => { pointe = e.clientY; afficherBulle(); };
    barre.addEventListener("pointermove", montrer);
    barre.addEventListener("pointerdown", montrer);
    // Au doigt, l'infobulle reste ouverte jusqu'au prochain appui ailleurs
    barre.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") cacherBulle(); });
    document.addEventListener("pointerdown", (e) => { if (!barre.contains(e.target)) cacherBulle(); });
    addEventListener("scroll", cacherBulle, { passive: true });
}

// Poids d'un critère pour un camp : son avance sur l'adversaire. Toujours positif :
// un retard donne un petit segment, une égalité un segment moyen.
// Plus la position du camp est gagnante, plus la puissance creuse l'écart :
// le critère qui fait gagner prend presque toute la place.
function poids(valeurs, n) {
    const base = Math.log1p(Math.exp((valeurs[n] - valeurs[(n + 4) % 8]) / 100));
    const force = Math.min(1, avanceCamp(n < 4) / SCORE_GAGNANT);
    return Math.pow(base, 1 + (EXAGERATION - 1) * force);
}

// Appelée à chaque profondeur terminée ; criteres vaut null pour un mat
function suivreCriteres(a) {
    scoreRecherche = a.score;
    if (!a.criteres) donnerCriteres(null, 0, 0);
    else if (a.profondeur <= PROFONDEUR_DETAIL) donnerCriteres(a.criteres, a.score, a.profondeur);
    else document.getElementById("reduction").textContent = remarque(a.score);
}

function donnerCriteres(valeurs, score, profondeur) {
    criteres = valeurs;
    scoreCriteres = score;
    const lignes = document.querySelectorAll("#criteres tbody tr");
    CRITERES.forEach((c, i) => {
        const v = valeurs && [valeurs[i], valeurs[i + 4], valeurs[i] - valeurs[i + 4]];
        [...lignes[i].cells].slice(1).forEach((td, k) => {
            td.textContent = v ? (k < 2 ? (v[k] / 100).toFixed(2) : signe(v[k] / 100, 2)) : "–";
        });
    });
    document.getElementById("total-nom").textContent = "Total" + (valeurs ? ` (prof. ${profondeur})` : "");
    document.getElementById("total-score").textContent = valeurs ? signe(score, 2) : "–";
    document.getElementById("reduction").textContent = remarque(score);
}

// partBlancs : la même que celle de la barre classique
function afficherDetail(partBlancs) {
    const barre = document.getElementById("detail");
    const mat = partBlancs <= 0 || partBlancs >= 100;
    barre.classList.toggle("mat", mat);
    if (mat) return cacherBulle();

    const valeurs = criteres || Array(8).fill(0);
    const blancsEnBas = etat.humain !== "B";
    for (const debut of [0, 4]) {
        const part = debut === 0 ? partBlancs : 100 - partBlancs;
        const p = [0, 1, 2, 3].map(i => poids(valeurs, debut + i));
        const total = p.reduce((a, b) => a + b);
        let pile = 0;
        p.forEach((x, i) => {
            const hauteur = SEGMENT_MIN + (part - 4 * SEGMENT_MIN) * x / total;
            const style = segments[debut + i].style;
            style.height = hauteur + "%";
            style.bottom = ((debut === 0) === blancsEnBas ? pile : 100 - pile - hauteur) + "%";
            pile += hauteur;
        });
    }
    if (pointe !== null) afficherBulle();
}

// Le moteur réduit le score quand l'avantage ne suffit pas pour gagner
function texteReduction() {
    if (!criteres) return "";
    const somme = criteres.reduce((s, v, n) => s + (n < 4 ? v : -v), 0);
    if (Math.abs(somme - Math.round(scoreCriteres * 100)) < 1) return "";
    return `Nulle ou gain difficile : ${signe(somme / 100, 2)} ramené à ${signe(scoreCriteres, 2)}`;
}

// La recherche profonde peut contredire les critères : on le dit au lieu de le cacher
function remarque(scoreActuel) {
    if (criteres && scoreActuel * scoreCriteres < 0 && Math.min(Math.abs(scoreActuel), Math.abs(scoreCriteres)) >= 0.3)
        return `En cherchant plus loin, l’avantage passe aux ${scoreActuel > 0 ? "Blancs" : "Noirs"}.`;
    return texteReduction();
}

function afficherBulle() {
    const bulle = document.getElementById("bulle");
    const n = segments.findIndex(s => {
        const r = s.getBoundingClientRect();
        return pointe >= r.top && pointe <= r.bottom;
    });
    if (n < 0) return;

    const i = n % 4, camp = n < 4 ? "Blancs" : "Noirs";
    const ligne = (texte, balise) => {
        const e = document.createElement(balise);
        e.textContent = texte;
        return e;
    };
    const carre = document.createElement("i");
    carre.style.background = CRITERES[i].couleur;
    bulle.replaceChildren(carre);
    if (!criteres) {
        bulle.append(CRITERES[i].nom, ligne("Pas encore d’analyse", "small"));
    } else {
        bulle.append(`${CRITERES[i].nom} (${camp})`, ligne(verdict(n), "strong"));
        if (texteReduction()) bulle.append(ligne("Mais la position reste difficile à gagner", "small"));
    }
    bulle.style.left = document.getElementById("detail").getBoundingClientRect().right + 6 + "px";
    bulle.style.top = pointe + "px";
    bulle.hidden = false;
}

function cacherBulle() {
    pointe = null;
    document.getElementById("bulle").hidden = true;
}
