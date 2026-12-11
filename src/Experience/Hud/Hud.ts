import Experience from "../Experience";
import config from "../config";

// HUD en HTML par-dessus le canvas (styles dans style.css). Lecture seule de la simulation.
// Le texte et les styles ne sont réécrits que quand la valeur affichée change.
export default class Hud {
    experience: Experience;
    root!: HTMLDivElement;
    fade!: HTMLDivElement;
    flash!: HTMLDivElement;
    hull!: HTMLDivElement;
    hullCells!: HTMLDivElement;
    cells: HTMLSpanElement[] = [];
    charge!: HTMLDivElement;
    chargeFill!: HTMLDivElement;
    horn!: HTMLDivElement;
    hornFill!: HTMLDivElement;
    stats!: HTMLDivElement;
    distance!: HTMLSpanElement;
    timer!: HTMLSpanElement;
    storm!: HTMLSpanElement;
    hint!: HTMLDivElement;
    banner!: HTMLDivElement;
    bannerTitle!: HTMLDivElement;
    bannerDetail!: HTMLDivElement;
    zone!: HTMLDivElement;
    message!: HTMLDivElement;
    title!: HTMLDivElement;
    subtitle!: HTMLDivElement;
    pause!: HTMLDivElement;
    screen!: HTMLDivElement;

    // Dernières valeurs affichées
    shownDistance = -1;
    shownTenths = -1;
    shownState = "";
    shownPaused = false;
    shownStarted = true;
    shownHull = -1;
    shownFade = -1; // en pourcents
    shownFlash = -1;
    shownBanner = -1;
    shownCharge = -1; // en pourcents
    shownLow = false;
    shownHorn = -1; // recharge de la corne, en pourcents
    shownStorm = -1; // secondes restantes avant la tempête
    shownWarning = false;
    shownZone = -1;
    shownEntered = 0;

    bannerTime = Infinity; // temps depuis l'apparition du bandeau (s)

    constructor() {
        this.experience = Experience.instance;

        this.setElements();
        this.setCells();
        // Barre d'outils de la manette visible seulement en mode #debug
        document.body.classList.toggle("debug", this.experience.debug.active);
        this.setDebug();
    }

    setElements() {
        this.root = this.create("div", "hud", document.body);
        this.fade = this.create("div", "hud-fade", this.root);
        this.flash = this.create("div", "hud-flash", this.root);

        this.hull = this.create("div", "hud-hull", this.root);
        this.create("div", "hud-label", this.hull).textContent = "Coque";
        this.hullCells = this.create("div", "hud-hull-cells", this.hull);
        // Charge de la dynamo
        this.create("div", "hud-label", this.hull).textContent = "Lampe";
        this.charge = this.create("div", "hud-charge", this.hull);
        this.chargeFill = this.create("div", "hud-charge-fill", this.charge);
        // Recharge de la corne
        this.create("div", "hud-label", this.hull).textContent = "Corne";
        this.horn = this.create("div", "hud-charge hud-horn", this.hull);
        this.hornFill = this.create("div", "hud-charge-fill", this.horn);

        this.stats = this.create("div", "hud-stats", this.root);
        this.distance = this.create("span", "hud-distance", this.stats);
        this.timer = this.create("span", "hud-timer", this.stats);
        this.storm = this.create("span", "hud-storm", this.stats);

        this.hint = this.create("div", "hud-hint", this.root);
        this.hint.textContent = "Pilote : Z pour avancer";
        this.banner = this.create("div", "hud-banner", this.root);
        this.bannerTitle = this.create("div", "hud-banner-title", this.banner);
        this.bannerDetail = this.create("div", "hud-banner-detail", this.banner);
        this.zone = this.create("div", "hud-zone", this.root);

        this.message = this.create("div", "hud-message", this.root);
        this.title = this.create("div", "hud-title", this.message);
        this.subtitle = this.create("div", "hud-subtitle", this.message);

        this.pause = this.create("div", "hud-pause", this.root);
        this.create("div", "hud-title", this.pause).textContent = "Pause";
        this.create("div", "hud-subtitle", this.pause).textContent =
            "Échap pour reprendre — Espace pour recommencer";

        this.setScreen();
    }

    // Écran titre : nom, rôles, consigne de départ
    setScreen() {
        this.screen = this.create("div", "hud-screen", this.root);
        this.create("div", "hud-kicker", this.screen).textContent = "Une nuit en mer, à deux";
        const name = this.create("div", "hud-name", this.screen);
        const logo = document.createElement("img");
        logo.className = "hud-logo";
        logo.src = "/assets/logo.webp";
        logo.alt = "Le Dernier Passage";
        name.appendChild(logo);

        const roles = this.create("div", "hud-roles", this.screen);
        this.setRole(roles, "Pilote", ["Z / S", "accélérer, freiner", "Q / D", "barrer", "E", "corne : l'écho révèle les rochers"]);
        this.setRole(roles, "Éclaireur", ["← →", "pivoter la lampe", "↑ / ↓", "loin et étroit, près et large"]);
        this.setRole(roles, "Dynamo", ["K ↔ L", "recharger la lampe", "Molette", "recharger aussi"]);

        this.create("div", "hud-goal", this.screen).textContent =
            "Rejoignez le phare avant la tempête. La coque ne tient que quelques chocs.";
        this.create("div", "hud-start", this.screen).textContent = "Espace pour appareiller";
    }

    // keys : touche, action, touche, action...
    setRole(parent: HTMLElement, name: string, keys: string[]) {
        const role = this.create("div", "hud-role", parent);
        this.create("div", "hud-label", role).textContent = name;
        for (let i = 0; i + 1 < keys.length; i += 2) this.setKey(role, keys[i], keys[i + 1]);
    }

    setKey(parent: HTMLElement, key: string, action: string) {
        const line = this.create("div", "hud-key", parent);
        this.create("span", "hud-key-name", line).textContent = key;
        this.create("span", "hud-key-action", line).textContent = action;
    }

    // Un cran par point de vie (refait seulement si le réglage change)
    setCells() {
        const points = config.hull.points;
        if (this.cells.length === points) return;
        this.hullCells.textContent = "";
        this.cells.length = 0;
        for (let i = 0; i < points; i++) this.cells.push(this.create("span", "hud-cell", this.hullCells));
        this.shownHull = -1;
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

        const h = config.hull;
        const game = this.experience.game;
        const hull = debug.gui.addFolder("Coque");
        hull.add(game, "hull").name("points restants").listen().disable();
        hull.add(game, "invincible").name("invincibilité restante").listen().disable();
        hull.add(h, "points", 1, 10, 1).name("points de vie (à la relance)");
        hull.add(h, "invincibility", 0, 5, 0.1).name("invincibilité (s)");
        hull.add(h, "blinkFrequency", 1, 20, 0.5).name("clignotement (Hz)");
        hull.add(h, "bounce", 0, 1, 0.05).name("rebond");
        hull.add(h, "speedKept", 0, 1, 0.05).name("vitesse gardée");
        hull.add(h, "shakeDuration", 0, 1, 0.05).name("tremblement : durée");
        hull.add(h, "shakeAmplitude", 0, 1, 0.01).name("tremblement : amplitude");
        hull.add(h, "flashDuration", 0, 2, 0.05).name("voile rouge : durée");
        hull.add(h, "flashOpacity", 0, 1, 0.01).name("voile rouge : opacité");

        const b = config.hud;
        const banner = debug.gui.addFolder("HUD").close();
        banner.add(b, "bannerFadeIn", 0, 3, 0.1).name("bandeau : apparition");
        banner.add(b, "bannerHold", 0, 6, 0.1).name("bandeau : durée");
        banner.add(b, "bannerFadeOut", 0, 3, 0.1).name("bandeau : disparition");
        banner.add({ test: () => this.showBanner("Message de zone") }, "test").name("bandeau : tester");
    }

    // Bandeau central qui apparaît puis s'efface (départ, entrée dans une zone)
    showBanner(text: string, detail = "") {
        this.bannerTitle.textContent = text;
        this.bannerDetail.textContent = detail;
        this.bannerTime = 0;
    }

    // Relance de partie : nouveau départ, avec la zone de départ
    reset() {
        const zones = this.experience.zones;
        this.setCells();
        this.shownEntered = zones.entered;
        this.showBanner("Cap sur le phare", config.zones[zones.current].message);
    }

    // Secondes entières en m:ss
    formatClock(seconds: number) {
        const minutes = Math.floor(seconds / 60);
        const rest = seconds % 60;
        return `${minutes}:${rest < 10 ? "0" : ""}${rest}`;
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

        // Coque : les crans perdus passent au rouge puis s'éteignent (animation CSS)
        if (game.hull !== this.shownHull) {
            this.shownHull = game.hull;
            for (let i = 0; i < this.cells.length; i++) {
                this.cells[i].classList.toggle("is-lost", i >= game.hull);
            }
        }

        if (game.paused !== this.shownPaused) {
            this.shownPaused = game.paused;
            this.root.classList.toggle("is-paused", game.paused);
        }

        if (game.state !== this.shownState) {
            if (this.shownState === "title" && game.state === "playing") this.reset();
            this.shownState = game.state;
            this.root.dataset.state = game.state;
            if (game.state === "lost") {
                this.title.textContent = game.lossCause === "storm" ? "Pris par la tempête" : "Échoué";
                this.subtitle.textContent = "Espace pour recommencer — N : nouveau niveau";
            } else if (game.state === "won") {
                this.title.textContent = "Arrivés au phare";
                this.subtitle.textContent = `${this.formatTime(game.elapsed)} — Espace pour rejouer, N : nouveau niveau`;
            }
        }

        // Dynamo : jauge, qui rougit quand la lampe faiblit
        const charge = Math.round(this.experience.dynamo.charge * 100);
        if (charge !== this.shownCharge) {
            this.shownCharge = charge;
            this.chargeFill.style.transform = `scaleX(${(charge / 100).toFixed(2)})`;
            const low = charge / 100 < config.dynamo.lowCharge;
            if (low !== this.shownLow) {
                this.shownLow = low;
                this.charge.classList.toggle("is-low", low);
            }
        }

        // Tempête : chrono qui passe au rouge sous config.storm.warning
        const remaining = Math.ceil(this.experience.storm.remaining);
        if (remaining !== this.shownStorm) {
            this.shownStorm = remaining;
            this.storm.textContent = `tempête ${this.formatClock(remaining)}`;
            const warning = remaining <= config.storm.warning;
            if (warning !== this.shownWarning) {
                this.shownWarning = warning;
                this.storm.classList.toggle("is-warning", warning);
            }
        }

        // Corne : la jauge se remplit pendant la recharge, pleine = prête
        const horn = Math.round(this.experience.horn.readiness() * 100);
        if (horn !== this.shownHorn) {
            this.shownHorn = horn;
            this.hornFill.style.transform = `scaleX(${(horn / 100).toFixed(2)})`;
            this.horn.classList.toggle("is-charging", horn < 100);
        }

        // Zone : nom discret en haut, bandeau à l'entrée d'une nouvelle zone
        const zones = this.experience.zones;
        if (zones.current !== this.shownZone) {
            this.shownZone = zones.current;
            this.zone.textContent = config.zones[zones.current].name;
        }
        if (zones.entered !== this.shownEntered) {
            this.shownEntered = zones.entered;
            const zone = config.zones[zones.current];
            this.showBanner(zone.name, zone.message);
        }

        this.updateBanner(game.paused);
        this.updateFlash();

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

    updateBanner(paused: boolean) {
        const b = config.hud;
        if (!paused) this.bannerTime += Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);
        const t = this.bannerTime;
        let opacity = 0;
        if (t < b.bannerFadeIn) opacity = t / b.bannerFadeIn;
        else if (t < b.bannerFadeIn + b.bannerHold) opacity = 1;
        else if (t < b.bannerFadeIn + b.bannerHold + b.bannerFadeOut) {
            opacity = 1 - (t - b.bannerFadeIn - b.bannerHold) / b.bannerFadeOut;
        }
        const percent = Math.round(opacity * 100);
        if (percent !== this.shownBanner) {
            this.shownBanner = percent;
            this.banner.style.opacity = (percent / 100).toFixed(2);
        }
    }

    // Choc : voile rouge sur les bords de l'écran qui s'efface
    updateFlash() {
        const { game, alpha } = this.experience;
        const h = config.hull;
        const t = game.hitTime + alpha * config.loop.step;
        const opacity = t < h.flashDuration ? h.flashOpacity * (1 - t / h.flashDuration) : 0;
        const percent = Math.round(opacity * 100);
        if (percent !== this.shownFlash) {
            this.shownFlash = percent;
            this.flash.style.opacity = (percent / 100).toFixed(2);
        }
    }
}
