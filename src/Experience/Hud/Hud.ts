import Experience from "../Experience";
import config from "../config";

// HUD en HTML par-dessus le canvas (styles dans style.css). Lecture seule de la simulation.
// Le texte n'est réécrit que quand la valeur affichée change.
export default class Hud {
    experience: Experience;
    root!: HTMLDivElement;
    fade!: HTMLDivElement;
    stats!: HTMLDivElement;
    distance!: HTMLSpanElement;
    timer!: HTMLSpanElement;
    hint!: HTMLDivElement;
    message!: HTMLDivElement;
    title!: HTMLDivElement;
    subtitle!: HTMLDivElement;

    // Dernières valeurs affichées
    shownDistance = -1;
    shownTenths = -1;
    shownState = "";
    shownStarted = true;
    shownFade = -1; // en pourcents

    constructor() {
        this.experience = Experience.instance;

        this.setElements();
        // Barre d'outils de la manette visible seulement en mode #debug
        document.body.classList.toggle("debug", this.experience.debug.active);
        this.setDebug();
    }

    setElements() {
        this.root = this.create("div", "hud", document.body);
        this.fade = this.create("div", "hud-fade", this.root);
        this.stats = this.create("div", "hud-stats", this.root);
        this.distance = this.create("span", "hud-distance", this.stats);
        this.timer = this.create("span", "hud-timer", this.stats);
        this.hint = this.create("div", "hud-hint", this.root);
        this.hint.textContent = "Pilote : ZQSD / flèches — Éclaireur : souris";
        this.message = this.create("div", "hud-message", this.root);
        this.title = this.create("div", "hud-title", this.message);
        this.subtitle = this.create("div", "hud-subtitle", this.message);
    }

    create<K extends "div" | "span">(tag: K, className: string, parent: HTMLElement) {
        const element = document.createElement(tag);
        element.className = className;
        parent.appendChild(element);
        return element;
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.game;
        const folder = debug.gui.addFolder("Fin de partie");
        folder.add(c, "shakeDuration", 0, 2, 0.05).name("tremblement : durée");
        folder.add(c, "shakeAmplitude", 0, 2, 0.05).name("tremblement : amplitude");
        folder.add(c, "shakeFrequency", 1, 60, 1).name("tremblement : fréquence");
        folder.add(c, "fadeDelay", 0, 2, 0.05).name("fondu : délai");
        folder.add(c, "fadeDuration", 0.05, 3, 0.05).name("fondu : durée");
        folder.add(c, "fadeOpacity", 0, 1, 0.01).name("fondu : opacité");
        folder.add(c, "winGlow", 1, 6, 0.1).name("victoire : éclat phare");
        folder.add(c, "winGlowDuration", 0.1, 5, 0.1).name("victoire : montée (s)");
    }

    // Temps en m:ss.d
    formatTime(seconds: number) {
        const tenths = Math.floor(seconds * 10);
        const minutes = Math.floor(tenths / 600);
        const rest = (tenths % 600) / 10;
        return `${minutes}:${rest < 10 ? "0" : ""}${rest.toFixed(1)}`;
    }

    update() {
        const { boat, game, level, alpha } = this.experience;
        const c = config.game;

        // Distance restante jusqu'à la base du phare
        const dx = level.endX - boat.lerpX(alpha);
        const dz = level.endZ - boat.lerpZ(alpha);
        const distance = Math.max(0, Math.round(Math.sqrt(dx * dx + dz * dz) - config.lighthouse.towerRadius));
        if (distance !== this.shownDistance) {
            this.shownDistance = distance;
            this.distance.textContent = `${distance} m`;
        }

        const tenths = Math.floor(game.elapsed * 10);
        if (tenths !== this.shownTenths) {
            this.shownTenths = tenths;
            this.timer.textContent = this.formatTime(game.elapsed);
        }

        if (game.started !== this.shownStarted) {
            this.shownStarted = game.started;
            this.hint.classList.toggle("is-hidden", game.started);
        }

        if (game.state !== this.shownState) {
            this.shownState = game.state;
            this.root.dataset.state = game.state;
            if (game.state === "lost") {
                this.title.textContent = "Échoué";
                this.subtitle.textContent = "Espace pour recommencer — N : nouveau niveau";
            } else if (game.state === "won") {
                this.title.textContent = "Arrivés au phare";
                this.subtitle.textContent = `${this.formatTime(game.elapsed)} — Espace pour rejouer, N : nouveau niveau`;
            }
        }

        // Défaite : fondu au noir après un court délai ; le message apparaît avec le noir
        let fade = 0;
        if (game.state === "lost") {
            fade = Math.min(1, Math.max(0, (game.stateTime - c.fadeDelay) / c.fadeDuration));
        }
        if (game.state === "won") fade = 1; // pas de noir, mais le message est affiché
        const percent = Math.round(fade * 100);
        if (percent !== this.shownFade) {
            this.shownFade = percent;
            const black = game.state === "lost" ? fade * c.fadeOpacity : 0;
            this.fade.style.opacity = black.toFixed(2);
            this.message.style.opacity = fade.toFixed(2);
        }
    }
}
