// Différence de matériel, au-dessus et au-dessous de l'échiquier : les pièces d'avance de chaque camp,
// et l'écart en points du côté du camp qui mène (« +1 » pour un pion)
const VALEURS = { q: 9, r: 5, b: 3, n: 3, p: 1 };

// Pour chaque type de pièce, combien les blancs en ont de plus que les noirs
function ecartsMateriel(plateau) {
    const toutes = plateau.flat();
    const compter = (piece) => toutes.filter(p => p === piece).length;
    return Object.keys(VALEURS).map(p => [p, compter(p.toUpperCase()) - compter(p)]);
}

// signeCamp : 1 pour les blancs, -1 pour les noirs
function remplirMateriel(ligne, ecarts, signeCamp) {
    const enPlus = ecarts.filter(([, n]) => n * signeCamp > 0);
    const points = signeCamp * ecarts.reduce((somme, [p, n]) => somme + n * VALEURS[p], 0);
    // L'image montre la pièce que l'adversaire n'a plus
    const images = enPlus.flatMap(([p, n]) => Array.from({ length: Math.abs(n) }, () => {
        const img = document.createElement("img");
        img.src = pieces[signeCamp > 0 ? p : p.toUpperCase()];
        img.alt = "";
        return img;
    }));
    ligne.replaceChildren(...images);
    if (points > 0) {
        const total = document.createElement("b");
        total.textContent = "+" + points;
        ligne.append(total);
    }
}

function afficherMateriel() {
    const ecarts = ecartsMateriel(etat.plateau);
    const campBas = etat.humain === "B" ? -1 : 1;
    remplirMateriel(document.getElementById("materiel-haut"), ecarts, -campBas);
    remplirMateriel(document.getElementById("materiel-bas"), ecarts, campBas);
}
