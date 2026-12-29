// Barre d'évaluation détaillée : la barre classique, dont chaque part est découpée en quatre critères.
// Le moteur les mesure le long de sa meilleure ligne (voir Explication.c) : le matériel au bout de
// 6 demi-coups, échanges finis ; l'activité, le roi et les pions en moyenne sur le chemin.
const CRITERES = [ // Même ordre que T_Explication.criteres
    { nom: "Matériel", couleur: "#3f8cf0", icone: "M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z" },
    { nom: "Activité", couleur: "#f4b400", icone: "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" },
    { nom: "Sécurité du roi", couleur: "#e0507a", icone: "M12 2v6M9.5 4.5h5M12 11c1-4 9-4 9 1 0 3-3 4-3 6H6c0-2-3-3-3-6 0-5 8-5 9-1zM6 22h12" },
    { nom: "Pions", couleur: "#7fd6b0", icone: "M12 3a4 4 0 0 1 2.5 7c.5 4 1.5 6 4.5 8v3H5v-3c3-2 4-4 4.5-8A4 4 0 0 1 12 3zM8 10h8" }
];
const EXAGERATION = 3; // Puissance appliquée aux poids quand la position est gagnante (1 = aucune)
const SEGMENT_MIN = 1.6; // En % de la barre : un critère très faible reste visible
const GAIN_VISIBLE = 0.8; // En pions : gain de matériel à venir à partir duquel il est hachuré

let criteres = null; // Centipions : blancs (0 à 3) puis noirs (4 à 7)
let analyseDetail = null; // Analyse dont viennent les critères
let segments = [];
let pointe = null; // Hauteur du pointeur sur la barre quand l'infobulle est ouverte

const icone = (i) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CRITERES[i].icone}"/></svg>`;

function initDetail() {
    const barre = document.getElementById("detail");
    segments = Array.from({ length: 8 }, (_, n) => {
        const segment = document.createElement("div");
        segment.className = n < 4 ? "segment" : "segment noirs";
        segment.style.setProperty("--critere", CRITERES[n % 4].couleur);
        segment.innerHTML = `<div>${n % 4 ? "" : '<i class="a-venir"></i>'}${icone(n % 4)}</div>`;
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

// Écart en pions → poids, toujours positif : un retard donne un petit segment, une égalité un segment moyen
const adoucir = (ecart) => Math.log1p(Math.exp(ecart));

// Poids d'un critère pour un camp : son avance sur l'adversaire.
// Plus la position du camp est gagnante, plus la puissance creuse l'écart :
// le critère qui fait gagner prend presque toute la place.
function poids(valeurs, n) {
    const force = Math.min(1, avanceCamp(n < 4) / SCORE_GAGNANT);
    return Math.pow(adoucir((valeurs[n] - valeurs[(n + 4) % 8]) / 100), 1 + (EXAGERATION - 1) * force);
}

// Matériel que le camp (0 = blancs, 1 = noirs) va gagner sur l'adversaire, en pions
function materielAVenir(a, camp) {
    if (!a?.criteres) return 0;
    const gain = (a.criteres[0] - a.criteres[4] - a.materiel[0] + a.materiel[1]) / 100;
    return camp === 0 ? gain : -gain;
}

// Part hachurée du segment matériel : ce qui n'est pas encore sur l'échiquier
function partAVenir(camp) {
    const gain = materielAVenir(analyseDetail, camp);
    if (gain < GAIN_VISIBLE) return 0;
    const futur = (criteres[4 * camp] - criteres[4 - 4 * camp]) / 100;
    return 1 - adoucir(futur - gain) / adoucir(futur);
}

// Analyse à montrer dans la barre, ou null ; pas de critères pour un mat
function donnerCriteres(a) {
    analyseDetail = a;
    criteres = a?.criteres || null;
    const lignes = document.querySelectorAll("#criteres tbody tr");
    CRITERES.forEach((c, i) => {
        const v = criteres && [criteres[i], criteres[i + 4], criteres[i] - criteres[i + 4]];
        [...lignes[i].cells].slice(1).forEach((td, k) => {
            td.textContent = v ? (k < 2 ? (v[k] / 100).toFixed(2) : signe(v[k] / 100, 2)) : "–";
        });
    });
    document.getElementById("reduction").textContent = remarque();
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
        const total = p.reduce((a, b) => a + b), enBas = (debut === 0) === blancsEnBas;
        let pile = 0;
        for (const i of [3, 2, 1, 0]) { // Du bord vers le centre : le matériel des deux camps se touche
            const hauteur = SEGMENT_MIN + (part - 4 * SEGMENT_MIN) * p[i] / total;
            const style = segments[debut + i].style;
            style.height = hauteur + "%";
            style.bottom = (enBas ? pile : 100 - pile - hauteur) + "%";
            pile += hauteur;
        }
        const hachures = segments[debut].querySelector(".a-venir").style;
        hachures.height = 100 * partAVenir(debut / 4) + "%";
        hachures.top = enBas ? "0" : "auto"; // Contre la séparation des camps
        hachures.bottom = enBas ? "auto" : "0";
    }
    if (pointe !== null) afficherBulle();
}

// La recherche peut contredire les critères : on le dit au lieu de le cacher
function remarque() {
    if (!criteres) return "";
    if (analyseDetail.reduit) return "Nulle ou gain difficile malgré ces critères.";
    const somme = sommeCriteres(), score = analyseDetail.score;
    if (somme * score < 0 && Math.min(Math.abs(somme), Math.abs(score)) >= 0.3)
        return `En cherchant plus loin, l’avantage passe aux ${score > 0 ? "Blancs" : "Noirs"}.`;
    return "";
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
        const gain = i === 0 ? materielAVenir(analyseDetail, n / 4) : 0;
        if (Math.abs(gain) >= GAIN_VISIBLE) bulle.append(ligne(gain > 0 ? "Hachuré : va gagner du matériel" : "Va perdre du matériel", "small"));
        if (analyseDetail.reduit) bulle.append(ligne("Mais la position reste difficile à gagner", "small"));
    }
    bulle.style.left = document.getElementById("detail").getBoundingClientRect().right + 6 + "px";
    bulle.style.top = pointe + "px";
    bulle.hidden = false;
}

function cacherBulle() {
    pointe = null;
    document.getElementById("bulle").hidden = true;
}
