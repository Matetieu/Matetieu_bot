// Traduit la barre détaillée en mots : ce que vaut un critère pour un camp face à l'adversaire
const SCORE_GAGNANT = 2; // En pions : au-delà, la position est considérée comme gagnante
const PART_DECISIVE = 0.4; // Part minimale de l'avantage pour qu'un critère soit décisif
const NUANCES = [ // [écart minimal en pions, en avance, en retard]
    [2.5, "Écrasant", "Très en retard"],
    [1.2, "Nettement mieux", "Nettement moins bien"],
    [0.5, "Mieux", "Moins bien"],
    [0.15, "Légèrement mieux", "Légèrement moins bien"]
];

// Somme des critères en pions, du point de vue des blancs
const sommeCriteres = () => criteres.reduce((s, v, n) => s + (n < 4 ? v : -v), 0) / 100;

// Avance d'un camp en pions, 0 s'il ne mène pas. La plus prudente des deux mesures :
// si le score contredit les critères, ils n'expliquent plus la position.
function avanceCamp(blancs) {
    if (!criteres) return 0;
    const s = blancs ? 1 : -1;
    return Math.max(0, Math.min(s * sommeCriteres(), s * analyseDetail.score));
}

// Critère (0 à 3) qui fait gagner le camp, ou -1
function critereDecisif(blancs) {
    if (!criteres || avanceCamp(blancs) < SCORE_GAGNANT) return -1;
    const avances = [0, 1, 2, 3].map(i => Math.max(0, (criteres[i] - criteres[i + 4]) * (blancs ? 1 : -1)));
    const total = avances.reduce((a, b) => a + b), max = Math.max(...avances);
    return total > 0 && max / total >= PART_DECISIVE ? avances.indexOf(max) : -1;
}

// n : segment de la barre, blancs (0 à 3) puis noirs (4 à 7)
function verdict(n) {
    const i = n % 4, blancs = n < 4;
    if (critereDecisif(blancs) === i) return "Critère décisif";
    if (critereDecisif(!blancs) === i) return `Décisif pour les ${blancs ? "Noirs" : "Blancs"}`;
    const ecart = (criteres[n] - criteres[(n + 4) % 8]) / 100;
    const nuance = NUANCES.find(([seuil]) => Math.abs(ecart) >= seuil);
    return !nuance ? "À égalité" : nuance[ecart > 0 ? 1 : 2];
}
