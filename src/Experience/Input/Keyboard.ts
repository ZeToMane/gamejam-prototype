import type InputState from "../Sim/InputState";

// Pilote : ZQSD, E pour la corne. Éclaireur : flèches (←→ pivot, ↑ loin et étroit, ↓ près et large).
// Dynamo : K puis L en alternance, un tour de manivelle par changement de touche.
// La touche C est réservée au recentrage de la manette.
export default class Keyboard {
    private forward = false;
    private backward = false;
    private left = false;
    private right = false;

    private lampLeft = false;
    private lampRight = false;
    private lampFar = false;
    private lampNear = false;

    private lastCrankKey = ""; // dernière touche de manivelle comptée ("k" ou "l")
    private cranks = 0; // tours depuis le dernier pas
    private hornPressed = false; // E depuis le dernier pas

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
        const key = e.key.toLowerCase();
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
            if (key === "n") {
                this.newSeedRequested = true;
                return;
            }
            if (key === "e") {
                this.hornPressed = true;
                return;
            }
            if ((key === "k" || key === "l") && key !== this.lastCrankKey) {
                this.lastCrankKey = key;
                this.cranks++;
                return;
            }
        }
        switch (key) {
            case "z":
                this.forward = down;
                break;
            case "s":
                this.backward = down;
                break;
            case "q":
                this.left = down;
                break;
            case "d":
                this.right = down;
                break;
            case "arrowup":
                this.lampFar = down;
                break;
            case "arrowdown":
                this.lampNear = down;
                break;
            case "arrowleft":
                this.lampLeft = down;
                break;
            case "arrowright":
                this.lampRight = down;
                break;
            default:
                return;
        }
        if (e.key.startsWith("Arrow")) e.preventDefault();
    }

    private reset() {
        this.forward = this.backward = this.left = this.right = false;
        this.lampLeft = this.lampRight = this.lampFar = this.lampNear = false;
    }

    // Appelé une fois par pas de simulation (avant Mouse, qui ajoute les tours de molette)
    update(input: InputState) {
        input.throttle = (this.forward ? 1 : 0) - (this.backward ? 1 : 0);
        input.steer = (this.right ? 1 : 0) - (this.left ? 1 : 0);
        input.lampTurn = (this.lampRight ? 1 : 0) - (this.lampLeft ? 1 : 0);
        input.lampFocus = (this.lampFar ? 1 : 0) - (this.lampNear ? 1 : 0);
        input.crank = this.cranks;
        this.cranks = 0;
        input.horn = this.hornPressed;
        this.hornPressed = false;
    }
}
