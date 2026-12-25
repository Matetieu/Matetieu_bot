// Règles côté page : mode deux joueurs, éditeur de position, paramètres, flèche
let edition = false, partie = null, outil = "";
const $ = (id) => document.getElementById(id);
const DEPART = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";
const CAVALIER = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
const DROIT = [[1,0],[-1,0],[0,1],[0,-1]], DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]];
const camp = (p) => !p ? "" : p === p.toUpperCase() ? "W" : "B";
const autre = (c) => c === "W" ? "B" : "W";
const vers = (s, dx, dy) => { const x = s % 8 + dx, y = (s >> 3) + dy; return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x; };

function attaquee(b, s, par) {
    const est = (n, types) => n >= 0 && camp(b[n]) === par && types.includes(b[n].toLowerCase());
    const dy = par === "W" ? -1 : 1;
    if (est(vers(s, 1, dy), "p") || est(vers(s, -1, dy), "p")) return true;
    if (CAVALIER.some(d => est(vers(s, ...d), "n")) || [...DROIT, ...DIAG].some(d => est(vers(s, ...d), "k"))) return true;
    return [[DROIT, "rq"], [DIAG, "bq"]].some(([dirs, types]) => dirs.some(d => {
        let n = vers(s, ...d);
        while (n >= 0 && !b[n]) n = vers(n, ...d);
        return est(n, types);
    }));
}
const enEchec = (b, c) => attaquee(b, b.indexOf(c === "W" ? "K" : "k"), autre(c));

function appliquer(p, [o, d, promo]) {
    const b = [...p.b], piece = b[o], type = piece.toLowerCase(), prise = b[d] !== "";
    b[d] = piece; b[o] = "";
    if (type === "p" && d === p.ep) b[d + (p.t === "W" ? -8 : 8)] = "";
    if (promo) { const l = { 5: "q", 4: "r", 2: "b", 3: "n" }[promo]; b[d] = p.t === "W" ? l.toUpperCase() : l; }
    if (type === "k" && Math.abs(d - o) === 2) {
        const tour = d > o ? o + 3 : o - 4;
        b[(o + d) / 2] = b[tour]; b[tour] = "";
    }
    const perdus = { 0: "Q", 7: "K", 4: "KQ", 56: "q", 63: "k", 60: "kq" };
    const roques = [...p.roques].filter(r => !((perdus[o] || "") + (perdus[d] || "")).includes(r)).join("");
    return { b, t: autre(p.t), roques, ep: type === "p" && Math.abs(d - o) === 16 ? (o + d) / 2 : -1,
        demi: type === "p" || prise ? 0 : p.demi + 1 };
}

function coupsLegaux(p) {
    const liste = [], { b, t } = p, sens = t === "W" ? 1 : -1;
    b.forEach((piece, o) => {
        if (camp(piece) !== t) return;
        const type = piece.toLowerCase();
        const ajouter = (d) => {
            if (enEchec(appliquer(p, [o, d, 0]).b, t)) return;
            if (type === "p" && (d < 8 || d > 55)) [5, 4, 2, 3].forEach(c => liste.push([o, d, c]));
            else liste.push([o, d, 0]);
        };
        if (type === "p") {
            const un = vers(o, 0, sens);
            if (un >= 0 && !b[un]) {
                ajouter(un);
                if ((o >> 3) === (t === "W" ? 1 : 6) && !b[un + 8 * sens]) ajouter(un + 8 * sens);
            }
            for (const dx of [-1, 1]) {
                const d = vers(o, dx, sens);
                if (d >= 0 && (camp(b[d]) === autre(t) || d === p.ep)) ajouter(d);
            }
            return;
        }
        const dirs = { n: CAVALIER, b: DIAG, r: DROIT }[type] || [...DROIT, ...DIAG];
        for (const dir of dirs) {
            let d = vers(o, ...dir);
            while (d >= 0 && camp(b[d]) !== t) {
                ajouter(d);
                if (b[d] || type === "n" || type === "k") break;
                d = vers(d, ...dir);
            }
        }
        if (type === "k" && !enEchec(b, t)) {
            const [petit, grand] = t === "W" ? "KQ" : "kq";
            const libre = (...cases) => cases.every(n => !b[n]);
            if (p.roques.includes(petit) && libre(o + 1, o + 2) && !attaquee(b, o + 1, autre(t))) ajouter(o + 2);
            if (p.roques.includes(grand) && libre(o - 1, o - 2, o - 3) && !attaquee(b, o - 1, autre(t))) ajouter(o - 2);
        }
    });
    return liste;
}

function lireFEN(fen) {
    const [plan, trait = "w", roques = "-", ep = "-"] = fen.trim().split(/\s+/);
    const rangs = plan.split("/").reverse().map(r => [...r].flatMap(c => /\d/.test(c) ? Array(+c).fill("") : [c]));
    const b = rangs.flat();
    if (rangs.length !== 8 || rangs.some(r => r.length !== 8) || b.some(c => c && !/^[pnbrqk]$/i.test(c)))
        throw new Error("FEN illisible");
    const t = trait === "b" ? "B" : "W";
    if (["K", "k"].some(k => b.filter(c => c === k).length !== 1)) throw new Error("il faut un roi de chaque couleur");
    if (b.some((c, i) => /p/i.test(c) && (i < 8 || i > 55))) throw new Error("pas de pion sur la première ou la dernière rangée");
    if (enEchec(b, autre(t))) throw new Error("le camp qui n'a pas le trait est en échec");
    const places = { K: [4, 7], Q: [4, 0], k: [60, 63], q: [60, 56] };
    const droits = [..."KQkq"].filter(r => roques.includes(r) && b[places[r][0]] === (r < "a" ? "K" : "k") && b[places[r][1]] === (r < "a" ? "R" : "r")).join("");
    const caseEp = /^[a-h][36]$/.test(ep) ? ep.charCodeAt(0) - 97 + 8 * (ep[1] - 1) : -1;
    return { b, t, roques: droits, ep: caseEp, demi: 0 };
}

const grille = (b) => [7, 6, 5, 4, 3, 2, 1, 0].map(y => b.slice(y * 8, y * 8 + 8));
const cle = (p) => p.b.join() + p.t + p.roques + p.ep;

function montrer(dernier) {
    const p = partie.pos, coups = coupsLegaux(p), echec = enEchec(p.b, p.t);
    const reste = p.b.filter(c => c && !/k/i.test(c));
    let fin = 0, motif = "";
    if (!coups.length) { fin = echec ? (p.t === "W" ? 3 : 2) : 1; motif = "pat"; }
    else if (p.demi >= 100) { fin = 1; motif = "50 coups"; }
    else if (partie.vues[cle(p)] >= 3 || !reste.length || (reste.length === 1 && /[nb]/i.test(reste[0]))) fin = 1;
    etat = { deux: true, plateau: grille(p.b), trait: p.t, humain: $("opt-tourner").checked ? p.t : "W",
        etat: fin, motif, echec, dernier, analyse: null, coups: fin ? [] : coups };
    selection = null;
    afficher();
}

function deuxJoueurs(fen) {
    if (occupe) return;
    try { partie = { pos: lireFEN(fen), vues: {} }; }
    catch (e) { return message("Position refusée : " + e.message); }
    partie.vues[cle(partie.pos)] = 1;
    edition = false;
    $("editeur").hidden = true;
    montrer(null);
    appliquerOptions();
}

function jouerLocal(coup) {
    partie.pos = appliquer(partie.pos, coup);
    partie.vues[cle(partie.pos)] = (partie.vues[cle(partie.pos)] || 0) + 1;
    montrer([coup[0], coup[1]]);
}

const texteLocal = () => etat.etat === 2 ? "Échec et mat : les blancs gagnent" : etat.etat === 3 ? "Échec et mat : les noirs gagnent"
    : etat.etat === 1 ? "Match nul" : "Aux " + (etat.trait === "W" ? "blancs" : "noirs") + " de jouer" + (etat.echec ? " (échec)" : "");

// Éditeur : on choisit une pièce, puis on clique sur les cases
function ouvrirEditeur() {
    if (occupe) return;
    const b = etat.plateau.slice().reverse().flat();
    $("fen").value = versFEN(b, etat.trait);
    $("editeur").hidden = false;
    edition = true;
    montrerEdition(b);
    appliquerOptions();
}
function versFEN(b, t) {
    const plan = grille(b).map(r => r.map(c => c || "1").join("").replace(/1+/g, s => s.length)).join("/");
    return plan + " " + t.toLowerCase() + " KQkq -";
}
function montrerEdition(b) {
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
    if (!coup || !$("opt-fleche").checked || etat?.deux) return;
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
    const deux = !!etat?.deux;
    $("barre").hidden = deux || !$("opt-barre").checked;
    $("stats").hidden = deux || !$("opt-stats").checked;
}

function initOptions() {
    for (const id of ["opt-barre", "opt-stats", "opt-fleche", "opt-tourner"]) {
        const caseOpt = $(id);
        try { const v = localStorage.getItem(id); if (v !== null) caseOpt.checked = v === "1"; } catch (e) { }
        caseOpt.addEventListener("change", () => {
            try { localStorage.setItem(id, caseOpt.checked ? "1" : "0"); } catch (e) { }
            appliquerOptions();
            if (!etat) return;
            if (etat.deux && partie && !edition) montrer(etat.dernier);
            else afficher();
        });
    }
    for (const p of [..."KQRBNPkqrbnp", ""]) {
        const bouton = document.createElement("button");
        if (p) bouton.innerHTML = `<img src="${pieces[p]}" alt="${p}">`;
        else bouton.textContent = "Gomme";
        bouton.onclick = () => {
            outil = p;
            [...$("palette").children].forEach(x => x.classList.toggle("actif", x === bouton));
        };
        $("palette").appendChild(bouton);
    }
    $("palette").lastChild.click();
    $("deux").onclick = () => deuxJoueurs(DEPART);
    $("editer").onclick = ouvrirEditeur;
    $("lancer").onclick = () => deuxJoueurs($("fen").value);
    $("vider").onclick = () => { $("fen").value = "4k3/8/8/8/8/8/8/4K3 w - -"; montrerEdition(lireFEN($("fen").value).b); };
    $("fen").onchange = () => { try { montrerEdition(lireFEN($("fen").value).b); } catch (e) { message("Position refusée : " + e.message); } };
    $("trait").onchange = () => {
        const f = $("fen").value.split(" ");
        f[1] = $("trait").value;
        $("fen").value = f.join(" ");
        $("fen").onchange();
    };
    addEventListener("resize", () => etat && afficher());
}
