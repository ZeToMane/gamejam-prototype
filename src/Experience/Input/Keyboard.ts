import type InputState from "../Sim/InputState";

// Pilote : ZQSD + flèches. La touche C est réservée au recentrage de la manette.
export default class Keyboard {
    private forward = false;
    private backward = false;
    private left = false;
    private right = false;

    // Demandes ponctuelles (Espace : relance même seed ou départ depuis le titre,
    // Entrée : départ depuis le titre, N : nouvelle seed, Échap : pause), lues et remises
    // à false par Experience une fois par frame
    restartRequested = false;
    confirmRequested = false;
    newSeedRequested = false;
    pauseRequested = false;

    constructor() {
        window.addEventListener("keydown", (e) => this.onKey(e, true));
        window.addEventListener("keyup", (e) => this.onKey(e, false));
        window.addEventListener("blur", () => this.reset());
    }

    private onKey(e: KeyboardEvent, down: boolean) {
        if (down && !e.repeat) {
            if (e.code === "Space") {
                this.restartRequested = true;
                e.preventDefault();
                return;
            }
            if (e.code === "Enter" || e.code === "NumpadEnter") {
                this.confirmRequested = true;
                return;
            }
            if (e.code === "Escape") {
                this.pauseRequested = true;
                return;
            }
            if (e.key.toLowerCase() === "n") {
                this.newSeedRequested = true;
                return;
            }
        }
        switch (e.key.toLowerCase()) {
            case "z":
            case "arrowup":
                this.forward = down;
                break;
            case "s":
            case "arrowdown":
                this.backward = down;
                break;
            case "q":
            case "arrowleft":
                this.left = down;
                break;
            case "d":
            case "arrowright":
                this.right = down;
                break;
            default:
                return;
        }
        if (e.key.startsWith("Arrow")) e.preventDefault();
    }

    private reset() {
        this.forward = this.backward = this.left = this.right = false;
    }

    // Appelé une fois par pas de simulation
    update(input: InputState) {
        input.throttle = (this.forward ? 1 : 0) - (this.backward ? 1 : 0);
        input.steer = (this.right ? 1 : 0) - (this.left ? 1 : 0);
    }
}
