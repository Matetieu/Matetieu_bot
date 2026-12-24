importScripts("moteur.js");

let module = null;
const pret = MoteurEchecs().then((m) => {
    module = m;
    module._wasm_init();
});

self.onmessage = async (e) => {
    const { id, action, payload } = e.data;
    try {
        await pret;
        let ptr;
        if (action === "etat") {
            ptr = module._wasm_etat();
        } else if (action === "nouvelle") {
            ptr = module._wasm_nouvelle(payload.humain === "W" ? 1 : 0);
        } else if (action === "coup") {
            ptr = module._wasm_coup(payload.o, payload.d, payload.p);
            if (!module.UTF8ToString(ptr)) {
                ptr = module._wasm_etat(); // Coup désynchronisé : on renvoie l'état réel
            }
        } else if (action === "ia") {
            ptr = module._wasm_ia(payload.temps);
        } else {
            throw new Error("Action inconnue : " + action);
        }

        const data = JSON.parse(module.UTF8ToString(ptr));
        self.postMessage({ type: "reponse", id, ok: true, data });
    } catch (err) {
        self.postMessage({ type: "reponse", id, ok: false, erreur: err.message });
    }
};