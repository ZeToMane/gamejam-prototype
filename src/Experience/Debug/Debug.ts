import GUI from "lil-gui";
import Stats from "stats.js";

// Actif seulement si l'URL contient #debug.
// Les autres classes ajoutent leurs réglages avec `this.experience.debug.gui`
// (uniquement si `debug.active`).
export default class Debug {
    active: boolean;
    gui!: GUI;
    stats!: Stats;

    constructor() {
        this.active = window.location.hash.includes("debug");
        if (!this.active) return;

        this.setGui();
        this.setStats();
    }

    setGui() {
        this.gui = new GUI({ title: "Le Phare" });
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
}
