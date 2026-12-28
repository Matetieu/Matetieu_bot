// Mode « En direct » : suit les parties du bot sur Lichess et les fait analyser par le moteur du site.
// API publique, sans jeton. Contre la triche, Lichess envoie les coups avec 3 demi-coups de retard.
const LICHESS = "https://lichess.org";
const COMPTE = "Matetieu_bot";
const RETARD = 3;

let suivi = null; // Mode en direct : ce qui est affiché, ou null dans les autres modes
let avantDirect = null; // Partie à retrouver en quittant le mode

const attendre = (ms, signal) => new Promise((ok) => {
    const t = setTimeout(ok, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); ok(); }, { once: true });
});

async function lichess(chemin, signal, accept = "application/json") {
    const r = await fetch(LICHESS + chemin, { signal, cache: "no-store", headers: { Accept: accept } });
    if (r.ok) return r;
    const e = new Error("HTTP " + r.status);
    e.pause = r.status === 429 ? 60000 : 0; // Lichess demande une minute de pause
    throw e;
}

function entrerDirect() {
    interrompre();
    avantDirect = edition ? { ...avantEdition, deux: partie.deux } : partie;
    if (edition) montrerEditeur(false);
    suivi = { arret: new AbortController(), flux: null, id: null, positions: [], vue: null, fin: null, joueurs: null, enCours: [], erreur: "",
        compte: null, actuelle: null };
    partie = { fen: DEPART, coups: [], deux: true, humain: "W" };
    montrerDirect();
    actualiser();
    surveiller(suivi);
}

function quitterDirect() {
    suivi.arret.abort();
    suivi.flux?.abort();
    suivi = null;
    partie = avantDirect;
    montrerDirect();
}

// Cherche la partie à suivre, puis la suivante quand elle est finie
async function surveiller(s) {
    const signal = s.arret.signal;
    while (!signal.aborted) {
        let pause = 5000;
        try {
            const [compte] = await (await lichess(`/api/users/status?ids=${COMPTE}&withGameIds=true`, signal)).json();
            s.compte = compte;
            const id = await partieEnCours(s, signal);
            // On ne quitte pas une partie finie que l'on est en train de relire
            if (id && id !== s.id && (!s.id || (s.fin && s.vue === null && Date.now() - s.finVue > 6000))) ouvrirPartie(s, id);
            else if (!id && !s.id) {
                const derniere = await dernierePartie(signal);
                if (!s.id) ouvrirPartie(s, derniere.id);
            }
            await suivreAutres(s, id, signal);
            if (s.erreur) s.connexion?.abort(); // Le réseau est revenu : le flux d’avant est sans doute mort
            s.erreur = "";
        } catch (e) {
            if (signal.aborted) return;
            if (e.message !== "HTTP 404") s.compte = null; // On ne sait plus si le bot joue
            s.erreur = e.message === "HTTP 404" ? "Aucune partie trouvée" : "Lichess ne répond pas, nouvel essai…";
            pause = e.pause || 10000;
        }
        if (signal.aborted) return;
        montrerJoueurs();
        if (etat) message(texteEtat());
        await attendre(pause, signal);
    }
}

// En cours s'il y en a une, sinon la dernière jouée
const dernierePartie = async (signal) =>
    (await lichess(`/api/user/${COMPTE}/current-game?moves=false&evals=false&clocks=false`, signal)).json();

// Lichess dit parfois que le bot joue sans dire à quelle partie : on la demande, au plus toutes les 15 s
async function partieEnCours(s, signal) {
    if (s.compte?.playingId) return s.compte.playingId;
    if (!s.compte?.playing) return s.actuelle = null;
    if (!s.actuelle || Date.now() - s.actuelle.vue > 15000) {
        const jeu = await dernierePartie(signal);
        s.actuelle = { vue: Date.now(), id: ["created", "started"].includes(jeu.status) ? jeu.id : null };
    }
    return s.actuelle.id;
}

// Le bot peut jouer plusieurs parties à la fois : Lichess annonce celle du dernier coup joué,
// on retient donc toutes celles qui passent, tant qu'elles ne sont pas finies
async function suivreAutres(s, id, signal) {
    if (!id) s.enCours = [];
    else if (!s.enCours.some(p => p.id === id)) s.enCours.push({ id, vue: 0 });
    for (const p of [...s.enCours]) {
        if (p.id === s.id || Date.now() - p.vue < 30000) continue;
        try {
            const jeu = await (await lichess(`/game/export/${p.id}?moves=false&evals=false&clocks=false`, signal)).json();
            Object.assign(p, { vue: Date.now(), players: jeu.players });
            if (!["created", "started"].includes(jeu.status)) s.enCours = s.enCours.filter(x => x !== p);
        } catch (e) {
            p.vue = Date.now(); // Un plus seulement : on réessaiera, sans gêner la partie suivie
        }
    }
}

// Suit une partie jusqu'à la fin, en se reconnectant après une coupure
async function ouvrirPartie(s, id) {
    s.flux?.abort();
    const flux = s.flux = new AbortController();
    Object.assign(s, { id, positions: [], vue: null, fin: null, joueurs: null, refus: "", entendue: false, finEntendue: false });
    partie = { fen: DEPART, coups: [], deux: true, humain: "W" };
    let essais = 0;
    while (!flux.signal.aborted && !s.fin && !s.refus) {
        try {
            await lireFlux(s, id, flux.signal, () => { essais = 0; });
        } catch (e) {
            if (flux.signal.aborted) return;
            if (e.message === "HTTP 404") s.refus = "Partie introuvable";
            else await attendre(e.pause || Math.min(30000, 2000 * 2 ** essais++), flux.signal);
            continue;
        }
        if (!s.fin && !s.refus) await attendre(Math.min(30000, 2000 * 2 ** essais++), flux.signal);
    }
    if (!flux.signal.aborted) montrerPosition();
}

async function lireFlux(s, id, signal, recu) {
    const connexion = s.connexion = new AbortController(); // Coupée aussi au retour sur la page
    const couper = () => connexion.abort();
    signal.addEventListener("abort", couper, { once: true });
    let minuterie = 0, silence = 0;
    try {
        const r = await lichess("/api/stream/game/" + id, connexion.signal, "application/x-ndjson");
        const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader();
        const positions = []; // Lichess renvoie toute la partie à chaque connexion
        let reste = "";
        for (;;) {
            silence = setTimeout(couper, 60000); // Connexion morte sans erreur
            const { value, done } = await lecteur.read();
            clearTimeout(silence);
            if (signal.aborted) return;
            const lignes = (reste + (value || "")).split("\n");
            reste = done ? "" : lignes.pop();
            for (const ligne of lignes) if (ligne.trim()) lireLigne(s, JSON.parse(ligne), positions);
            if (positions.length) recu();
            // Les coups déjà joués arrivent d'un bloc : on n'affiche que le dernier
            clearTimeout(minuterie);
            if (positions.length >= s.positions.length) s.positions = positions;
            if (done || s.fin || s.refus) return;
            minuterie = setTimeout(montrerPosition, 60);
        }
    } finally {
        clearTimeout(minuterie);
        clearTimeout(silence);
        signal.removeEventListener("abort", couper);
        connexion.abort();
    }
}

function lireLigne(s, m, positions) {
    if (m.players) {
        s.joueurs = m.players;
        partie.humain = m.players.black.user?.id === COMPTE.toLowerCase() ? "B" : "W"; // Le bot en bas
        const variante = m.variant?.key || m.variant;
        if (!["standard", "fromPosition"].includes(variante)) s.refus = "Variante non prise en charge";
        const statut = m.status?.name || m.status;
        if (statut && !["created", "started"].includes(statut)) {
            s.fin = { statut, gagnant: m.winner };
            s.finVue = Date.now();
        }
    } else if (m.fen) {
        const avant = positions.at(-1);
        positions.push({ fen: m.fen, coup: avant ? lireCoup(avant.fen, m.fen, m.lm) : null, w: m.wc, b: m.bc });
    }
}

// "e7e8" → [origine, destination, code de promotion du moteur]
function lireCoup(fenAvant, fenApres, uci) {
    const numero = (c) => c.charCodeAt(0) - 97 + 8 * (Number(c[1]) - 1);
    const origine = numero(uci.slice(0, 2));
    let destination = numero(uci.slice(2, 4));
    const avant = lirePlan(fenAvant), piece = avant[origine];
    // Roque noté « le roi prend sa tour »
    if (piece === "K" && avant[destination] === "R" || piece === "k" && avant[destination] === "r")
        destination = origine + (destination > origine ? 2 : -2);
    const promu = piece?.toLowerCase() === "p" && (destination < 8 || destination > 55);
    const code = promu ? promotions.find(p => p[1] === lirePlan(fenApres)[destination].toLowerCase())[0] : 0;
    return [origine, destination, code];
}

const vueActuelle = () => suivi.vue ?? Math.max(0, suivi.positions.length - 1);

// Affiche la position choisie et relance l'analyse, sauf si rien n'a changé
function montrerPosition() {
    if (!suivi) return;
    const n = vueActuelle(), cle = [suivi.id, n, partie.humain].join();
    montrerJoueurs();
    sonFinDirect();
    if (cle === suivi.affichee) {
        if (etat) message(texteEtat());
        return;
    }
    suivi.affichee = cle;
    partie.fen = suivi.positions[0]?.fen || DEPART;
    partie.coups = suivi.positions.slice(1, n + 1).map(p => p.coup);
    actualiser();
}

function allerA(n) {
    if (!suivi?.positions.length) return;
    const dernier = suivi.positions.length - 1;
    suivi.vue = n >= dernier ? null : Math.max(0, n);
    montrerPosition();
}

function montrerDirect() {
    for (const id of ["nouvelle", "editer"]) $(id).hidden = !!suivi;
    for (const id of ["joueurs", "precedent", "suivant", "revenir"]) $(id).hidden = !suivi;
    montrerJoueurs();
}

const horloge = (s) => s === undefined ? "" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const nomJoueur = (j) => j?.user?.name || j?.name || (j?.aiLevel ? "Stockfish niveau " + j.aiLevel : "Anonyme");

// Le bot ne joue pas : ni selon son compte, ni selon la partie suivie
const auRepos = () => !!suivi?.compte && !suivi.compte.playing && !suivi.compte.playingId && (!suivi.id || !!suivi.fin || !!suivi.refus);

function montrerStatut() {
    const repos = auRepos();
    $("statut").hidden = !repos;
    if (!repos) return;
    $("statut").classList.toggle("connecte", !!suivi.compte.online);
    const texte = suivi.compte.online ? "Le bot ne joue pas en ce moment" : "Le bot est hors ligne et ne joue pas";
    if ($("statut").textContent !== texte) $("statut").textContent = texte;
}

function montrerJoueurs() {
    montrerStatut();
    if (!suivi) return;
    const n = vueActuelle(), position = suivi.positions[n];
    const camps = partie.humain === "B" ? ["white", "black"] : ["black", "white"];
    camps.forEach((camp, i) => {
        const ligne = $("joueurs").children[i], j = suivi.joueurs?.[camp];
        ligne.className = "joueur " + camp;
        ligne.children[0].textContent = j ? nomJoueur(j) + (j.rating ? ` (${j.rating})` : "") : "–";
        ligne.children[1].textContent = horloge(position?.[camp === "white" ? "w" : "b"]);
    });
    $("lien-lichess").hidden = !suivi.id;
    if (suivi.id) $("lien-lichess").href = LICHESS + "/" + suivi.id + (partie.humain === "B" ? "/black" : "");
    $("retard").hidden = !suivi.id || !!suivi.fin;

    // Choix de la partie, seulement s'il y en a une autre
    const autres = suivi.enCours.filter(p => p.id !== suivi.id && p.players), liste = $("parties");
    liste.hidden = !autres.length;
    const cle = suivi.id + autres.map(p => p.id);
    if (liste.dataset.cle !== cle) {
        liste.dataset.cle = cle;
        const adversaire = (joueurs) => {
            const j = joueurs && (joueurs.white.user?.id === COMPTE.toLowerCase() ? joueurs.black : joueurs.white);
            return j ? "Contre " + nomJoueur(j) : "Partie affichée";
        };
        liste.replaceChildren(new Option(adversaire(suivi.joueurs), suivi.id),
            ...autres.map(p => new Option(adversaire(p.players), p.id)));
    }
    $("precedent").disabled = n === 0;
    $("suivant").disabled = $("revenir").disabled = suivi.vue === null;
}

const RAISONS = { mate: "mat", resign: "abandon", outoftime: "temps", timeout: "adversaire parti", stalemate: "pat", cheat: "triche",
    insufficientMaterialClaim: "matériel insuffisant" };

function texteDirect() {
    if (suivi.refus) return suivi.refus;
    if (suivi.erreur) return suivi.erreur;
    if (!suivi.id) return "Recherche d’une partie…";
    const total = suivi.positions.length - 1;
    if (suivi.vue !== null) return `Demi-coup ${suivi.vue} sur ${total}`;
    if (suivi.fin) {
        const { statut, gagnant } = suivi.fin;
        if (statut === "aborted" || statut === "noStart") return "Partie annulée";
        const raison = RAISONS[statut] ? ` (${RAISONS[statut]})` : "";
        if (auRepos()) {
            const gagne = gagnant === (partie.humain === "B" ? "black" : "white");
            return "Dernière partie : " + (!gagnant ? "nulle" : gagne ? "victoire" : "défaite") + raison;
        }
        if (!gagnant) return "Partie nulle" + raison;
        return (gagnant === (partie.humain === "B" ? "black" : "white") ? "Matetieu_bot a gagné" : "Matetieu_bot a perdu") + raison;
    }
    if (total < 0) return "La partie commence…";
    return "En direct : aux " + (etat.trait === "W" ? "blancs" : "noirs") + " de jouer";
}

function initDirect() {
    $("precedent").onclick = () => allerA(vueActuelle() - 1);
    $("suivant").onclick = () => allerA(vueActuelle() + 1);
    $("revenir").onclick = () => allerA(Infinity);
    $("parties").onchange = () => ouvrirPartie(suivi, $("parties").value);
    $("retard").textContent = `${RETARD} demi-coups de retard (règle de Lichess)`;
    document.addEventListener("keydown", (e) => {
        if (!suivi || e.target.closest("select, input, dialog")) return;
        if (e.key === "ArrowLeft") allerA(vueActuelle() - 1);
        if (e.key === "ArrowRight") allerA(vueActuelle() + 1);
    });
    // Un téléphone coupe la connexion en veille sans le dire : on la refait au retour
    let cachee = 0;
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) cachee = Date.now();
        else if (suivi && !suivi.fin && Date.now() - cachee > 10000) suivi.connexion?.abort();
    });
}
