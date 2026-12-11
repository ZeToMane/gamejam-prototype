import config from "../config";
import type Boat from "./Boat";
import type InputState from "./InputState";

// Corne de brume (E). Un coup de corne part du bateau, puis il faut attendre la recharge.
// Effet purement visuel : la simulation garde seulement l'origine et l'âge du dernier coup,
// les vues font briller les rochers que l'onde atteint (RocksView).
export default class Horn {
    cooldown = 0; // recharge restante (s)
    x = 0; // origine du dernier coup
    z = 0;
    time = Infinity; // temps depuis le dernier coup (s)
    blasts = 0; // nombre de coups depuis le chargement (lecture des vues)

    // Un pas de simulation ; `allowed` : la partie est en cours
    step(dt: number, input: InputState, boat: Boat, allowed: boolean) {
        this.time += dt;
        this.cooldown = Math.max(0, this.cooldown - dt);
        if (!input.horn || !allowed || this.cooldown > 0) return;
        this.x = boat.x;
        this.z = boat.z;
        this.time = 0;
        this.cooldown = config.horn.cooldown;
        this.blasts++;
    }

    // Part de la recharge faite (1 = prête)
    readiness() {
        const total = config.horn.cooldown;
        return total > 0 ? 1 - this.cooldown / total : 1;
    }

    reset() {
        this.cooldown = 0;
        this.time = Infinity;
    }
}
