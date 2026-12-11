import Experience from "../Experience";
import config from "../config";

// Éclairs, purement visuels : au-dessus d'une certaine intensité de tempête (Sim/Storm), un éclair
// éclate de temps en temps, d'autant plus souvent que la tempête est forte. `flash` (0 à 1) est
// lu par Atmosphere (lumière ambiante, brouillard) et Sky. Hasard visuel : Math.random suffit.
export default class Lightning {
    experience: Experience;
    flash = 0; // force courante (0 à 1)
    age = Infinity; // depuis le dernier éclair (s)
    next = 0; // avant le prochain (s)

    constructor() {
        this.experience = Experience.instance;
    }

    strike() {
        this.age = 0;
    }

    // Deux éclats : un bref et fort, puis un second plus faible
    envelope(t: number) {
        const d = config.storm.lightning.duration;
        if (t >= d) return 0;
        const s = t / d; // 0 → 1 sur la durée
        const first = Math.exp(-s * 18);
        const second = s > 0.4 ? 0.75 * Math.exp(-(s - 0.4) * 14) : 0;
        return Math.min(1, first + second) * (1 - s);
    }

    update() {
        const { storm, game } = this.experience;
        const c = config.storm.lightning;
        // Figé avec la simulation (écran titre, pause)
        const dt = game.state === "title" || game.paused
            ? 0
            : Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);

        this.age += dt;
        if (storm.intensity >= c.start) {
            this.next -= dt;
            if (this.next <= 0) {
                const strength = c.start < 1 ? (storm.intensity - c.start) / (1 - c.start) : 1;
                const interval = c.maxInterval + (c.minInterval - c.maxInterval) * strength;
                this.next = interval * (0.6 + 0.8 * Math.random());
                this.strike();
            }
        } else {
            this.next = c.minInterval; // premier éclair peu après le seuil
        }
        this.flash = this.envelope(this.age);
    }

    reset() {
        this.age = Infinity;
        this.next = config.storm.lightning.minInterval;
        this.flash = 0;
    }
}
