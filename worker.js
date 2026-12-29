importScripts("moteur.js");

const pret = MoteurEchecs().then((m) => { m._wasm_init(); return m; });

self.onmessage = async ({ data }) => {
    const { n, fen, coups, deux, humain, temps, analyser, profondeur } = data;
    try {
        const m = await pret;
        if (!m._wasm_charger) return postMessage({ n, erreur: "moteur.js et moteur.wasm ne sont pas à jour" });
        [...fen, "\0"].forEach((c, i) => m._wasm_fen(i, c.charCodeAt(0)));
        if (!m._wasm_charger()) return postMessage({ n, erreur: "position impossible" });
        for (const coup of coups) {
            m._wasm_humain(0);
            m._wasm_coup(...coup);
        }
        const couleur = () => m._wasm_humain(deux ? 0 : humain === "W" ? 1 : -1);
        couleur();
        if (analyser) {
            m._wasm_analyser(3600, profondeur || 0);
            return postMessage({ n, seul: JSON.parse(m.UTF8ToString(m._wasm_etat())).coups.length === 1 });
        }
        const etat = JSON.parse(m.UTF8ToString(m._wasm_etat()));
        postMessage({ n, etat });
        if (deux || etat.trait === humain || etat.etat !== 0) return;
        m._wasm_ia(temps);
        const v = m._wasm_dernier();
        couleur();
        postMessage({ n, etat: JSON.parse(m.UTF8ToString(m._wasm_etat())), joue: [v & 255, v >> 8 & 255, v >> 16] });
    } catch (err) {
        postMessage({ n, erreur: err.message });
    }
};
