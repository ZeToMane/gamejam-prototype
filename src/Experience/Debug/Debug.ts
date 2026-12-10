import GUI from "lil-gui";
import Stats from "stats.js";
import config from "../config";

// Clé de sauvegarde des réglages modifiés dans lil-gui (localStorage).
const STORAGE_KEY = "le-phare-config";

// Actif seulement si l'URL contient #debug.
// Les autres classes ajoutent leurs réglages avec `this.experience.debug.gui`
// (uniquement si `debug.active`).
//
// Les réglages modifiés sont sauvegardés dans le navigateur et rechargés au démarrage
// (avant la construction du reste), pour que les designers ne perdent rien en rechargeant.
// Dossier « Config » : copier / télécharger / importer / réinitialiser.
export default class Debug {
    active: boolean;
    gui!: GUI;
    stats!: Stats;
    configFolder!: GUI;

    constructor() {
        this.active = window.location.hash.includes("debug");
        if (!this.active) return;

        const hasSaved = this.loadSaved();
        this.setGui();
        this.setConfigFolder(hasSaved);
        this.setStats();
    }

    setGui() {
        this.gui = new GUI({ title: "Le Phare" });
        // Les changements des sous-dossiers remontent jusqu'ici
        this.gui.onFinishChange(() => this.save());
    }

    setConfigFolder(hasSaved: boolean) {
        this.configFolder = this.gui.addFolder("Config");
        this.updateConfigTitle(hasSaved);

        const actions = {
            copy: () => this.copy(),
            download: () => this.download(),
            import: () => this.pickFile(),
            reset: () => this.reset(),
        };
        this.configFolder.add(actions, "copy").name("Copier (JSON)");
        this.configFolder.add(actions, "download").name("Télécharger config.json");
        this.configFolder.add(actions, "import").name("Importer un fichier…");
        this.configFolder.add(actions, "reset").name("Revenir à config.ts");
    }

    setStats() {
        this.stats = new Stats();
        this.stats.showPanel(0); // FPS
        document.body.appendChild(this.stats.dom);
    }

    begin() {
        if (this.active) this.stats.begin();
    }

    end() {
        if (this.active) this.stats.end();
    }

    // --- Export / import -------------------------------------------------

    toJson() {
        return JSON.stringify(config, null, 4);
    }

    save() {
        localStorage.setItem(STORAGE_KEY, this.toJson());
        this.updateConfigTitle(true);
    }

    updateConfigTitle(modified: boolean) {
        this.configFolder.title(modified ? "Config (modifiée, sauvegardée)" : "Config");
    }

    // Applique la sauvegarde du navigateur sur config. Renvoie true si une sauvegarde existe.
    loadSaved() {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return false;
        try {
            merge(config, JSON.parse(saved));
            return true;
        } catch {
            console.warn("[Debug] Sauvegarde de config illisible, ignorée.");
            localStorage.removeItem(STORAGE_KEY);
            return false;
        }
    }

    async copy() {
        try {
            await navigator.clipboard.writeText(this.toJson());
            console.info("[Debug] Config copiée dans le presse-papiers.");
        } catch {
            console.warn("[Debug] Copie impossible, utilise « Télécharger ».");
        }
    }

    download() {
        const blob = new Blob([this.toJson()], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "config.json";
        link.click();
        URL.revokeObjectURL(url);
    }

    pickFile() {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
        input.addEventListener("change", async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const data = JSON.parse(await file.text());
                // Valide en appliquant sur une copie, puis sauvegarde et recharge :
                // beaucoup de réglages (niveau, géométries) ne sont lus qu'à la construction.
                const next = structuredClone(config);
                merge(next, data);
                localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
                window.location.reload();
            } catch {
                window.alert("Fichier de config illisible (JSON attendu).");
            }
        });
        input.click();
    }

    reset() {
        if (!window.confirm("Oublier les réglages modifiés et revenir à config.ts ?")) return;
        localStorage.removeItem(STORAGE_KEY);
        window.location.reload();
    }
}

// Recopie dans target les valeurs de source dont la clé existe déjà dans target avec le même type.
// Les clés inconnues ou de mauvais type sont ignorées (config.json ancien ou modifié à la main).
function merge(target: Record<string, unknown>, source: unknown) {
    if (typeof source !== "object" || source === null) return;
    const src = source as Record<string, unknown>;
    for (const key of Object.keys(target)) {
        if (!(key in src)) continue;
        const current = target[key];
        const value = src[key];
        if (Array.isArray(current)) {
            if (!Array.isArray(value)) continue;
            // Même nombre d'éléments que dans config.ts (ex. les vagues)
            for (let i = 0; i < current.length && i < value.length; i++) {
                if (typeof current[i] === "object") merge(current[i], value[i]);
                else if (typeof current[i] === typeof value[i]) current[i] = value[i];
            }
        } else if (typeof current === "object" && current !== null) {
            merge(current as Record<string, unknown>, value);
        } else if (typeof current === typeof value) {
            target[key] = value;
        }
    }
}
