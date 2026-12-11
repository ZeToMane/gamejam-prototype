import config from "../config";
import type InputState from "./InputState";

export type GameState = "title" | "playing" | "won" | "lost";
export type LossCause = "hull" | "storm";

// État de partie. Écran titre au chargement, puis la course démarre au premier input du pilote
// (le chronomètre part à ce moment). La coque a des points de vie : un choc en retire un,
// suivi d'une courte invincibilité ; à 0 c'est la défaite.
export default class Game {
    state: GameState = "title";
    paused = false; // pause (Échap), seulement en "playing"
    started = false; // premier input du pilote reçu
    elapsed = 0; // temps de course (s), figé à la fin de la partie
    stateTime = 0; // temps passé dans l'état courant (s), pour les effets des vues

    hull = config.hull.points; // points de vie restants
    invincible = 0; // invincibilité restante (s)
    hitTime = Infinity; // temps depuis le dernier choc (s), pour les effets des vues
    lossCause: LossCause = "hull";

    // Un pas de simulation de durée dt (s)
    step(dt: number, input: InputState) {
        if (this.state === "playing") {
            if (!this.started && (input.throttle !== 0 || input.steer !== 0)) this.started = true;
            if (this.started) this.elapsed += dt;
        }
        this.stateTime += dt;
        this.hitTime += dt;
        this.invincible = Math.max(0, this.invincible - dt);
    }

    // Écran titre → partie
    begin() {
        if (this.state !== "title") return;
        this.state = "playing";
        this.stateTime = 0;
    }

    togglePause() {
        if (this.state !== "playing") return;
        this.paused = !this.paused;
    }

    // Choc contre un rocher : renvoie true si un point de vie a été retiré
    hit() {
        if (this.state !== "playing" || this.invincible > 0) return false;
        this.hull--;
        this.hitTime = 0;
        this.invincible = config.hull.invincibility;
        if (this.hull <= 0) this.lose("hull");
        return true;
    }

    lose(cause: LossCause) {
        if (this.state !== "playing") return;
        this.lossCause = cause;
        if (cause === "hull") this.hull = 0;
        this.state = "lost";
        this.stateTime = 0;
    }

    win() {
        if (this.state !== "playing") return;
        this.state = "won";
        this.stateTime = 0;
    }

    // Relance : directement en partie, sans repasser par l'écran titre
    reset() {
        this.state = "playing";
        this.paused = false;
        this.started = false;
        this.elapsed = 0;
        this.stateTime = 0;
        this.hull = config.hull.points;
        this.invincible = 0;
        this.hitTime = Infinity;
    }
}
