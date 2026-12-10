import config from "../config";
import type InputState from "./InputState";

// Dynamo de la lampe : la charge (0 à 1) baisse avec le temps une fois la course partie,
// chaque tour de manivelle la remonte. La lampe (vue) lit power().
export default class Dynamo {
    charge = 1;

    // Un pas de simulation de durée dt (s) ; drain = false avant le départ et en fin de partie
    step(dt: number, input: InputState, drain: boolean) {
        const c = config.dynamo;
        const cranks = Math.min(input.crank, c.maxCranksPerStep);
        this.charge += cranks * c.crankCharge;
        if (drain) this.charge -= c.drain * dt;
        if (c.infinite) this.charge = 1;
        this.charge = Math.min(1, Math.max(0, this.charge));
    }

    // Puissance de la lampe (0 à 1) : pleine au-dessus de lowCharge, puis baisse jusqu'à 0
    power() {
        const low = config.dynamo.lowCharge;
        if (low <= 0) return this.charge > 0 ? 1 : 0;
        const t = Math.min(1, this.charge / low);
        return t * t * (3 - 2 * t);
    }

    reset() {
        this.charge = 1;
    }
}
