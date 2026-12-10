import type InputState from "./InputState";

export type GameState = "playing" | "won" | "lost";

// État de partie. La course démarre au premier input du pilote (le chronomètre part à ce moment).
export default class Game {
    state: GameState = "playing";
    started = false; // premier input du pilote reçu
    elapsed = 0; // temps de course (s), figé à la fin de la partie
    stateTime = 0; // temps passé dans l'état courant (s), pour les effets des vues

    // Un pas de simulation de durée dt (s)
    step(dt: number, input: InputState) {
        if (this.state === "playing") {
            if (!this.started && (input.throttle !== 0 || input.steer !== 0)) this.started = true;
            if (this.started) this.elapsed += dt;
        }
        this.stateTime += dt;
    }

    lose() {
        if (this.state !== "playing") return;
        this.state = "lost";
        this.stateTime = 0;
    }

    win() {
        if (this.state !== "playing") return;
        this.state = "won";
        this.stateTime = 0;
    }

    reset() {
        this.state = "playing";
        this.started = false;
        this.elapsed = 0;
        this.stateTime = 0;
    }
}
