import Experience from "../Experience";
import type InputState from "../Sim/InputState";

// Éclaireur : position du curseur en coordonnées normalisées (-1 à 1, y vers le haut).
export default class Mouse {
    experience: Experience;
    x = 0;
    y = 0;

    constructor() {
        this.experience = Experience.instance;
        const canvas = this.experience.canvas;

        canvas.addEventListener("pointermove", (e) => {
            this.x = (e.clientX / this.experience.sizes.width) * 2 - 1;
            this.y = -(e.clientY / this.experience.sizes.height) * 2 + 1;
        });
        canvas.addEventListener("contextmenu", (e) => e.preventDefault());
        canvas.addEventListener("selectstart", (e) => e.preventDefault());
        canvas.style.userSelect = "none";
    }

    // Appelé une fois par pas de simulation
    update(input: InputState) {
        input.targetX = this.x;
        input.targetY = this.y;
    }
}
