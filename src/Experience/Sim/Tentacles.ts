import config from "../config";
import Rng, { deriveSeed } from "./Rng";
import Zones from "./Zones";
import { Contact, circleCircle } from "./Collision";
import type Boat from "./Boat";
import type Game from "./Game";
import type Searchlight from "./Searchlight";

const TENTACLE_SEED_OFFSET = 4000; // sépare la seed des tentacules de celles du niveau

// États d'un tentacule
export const TentacleState = {
    dormant: 0, // sous l'eau, attend le bateau
    rising: 1, // se dresse et approche du bateau
    fleeing: 2, // a été éclairé (ou a frappé) : recule et replonge
    gone: 3, // replongé pour de bon
} as const;

// Tentacules de la zone des profondeurs (pool préalloué). Leurs points d'apparition sont tirés
// avec la seed du niveau : même seed → mêmes tentacules. Ils ignorent les rochers.
export default class Tentacles {
    readonly spawnX: Float64Array;
    readonly spawnZ: Float64Array;
    readonly x: Float64Array;
    readonly z: Float64Array;
    readonly prevX: Float64Array;
    readonly prevZ: Float64Array;
    readonly rise: Float64Array; // 0 = sous l'eau, 1 = dressé
    readonly prevRise: Float64Array;
    readonly lit: Float64Array; // temps cumulé dans la lumière (s)
    readonly phase: Float64Array; // décalage visuel de l'ondulation
    readonly state: Uint8Array;
    count = 0;
    active = 0; // tentacules dressés (debug)

    private rng = new Rng(0);
    private contact = new Contact();

    constructor() {
        const max = config.tentacles.max;
        this.spawnX = new Float64Array(max);
        this.spawnZ = new Float64Array(max);
        this.x = new Float64Array(max);
        this.z = new Float64Array(max);
        this.prevX = new Float64Array(max);
        this.prevZ = new Float64Array(max);
        this.rise = new Float64Array(max);
        this.prevRise = new Float64Array(max);
        this.lit = new Float64Array(max);
        this.phase = new Float64Array(max);
        this.state = new Uint8Array(max);
    }

    // Tire les points d'apparition (répartis le long de la zone) et remet tout sous l'eau
    generate(seed: number) {
        const c = config.tentacles;
        this.rng.reset(deriveSeed(seed, TENTACLE_SEED_OFFSET));
        this.count = Math.min(c.count, c.max);
        const zone = Math.min(c.zone, config.zones.length - 1);
        const z0 = Zones.start(zone);
        const spacing = (Zones.end(zone) - z0) / Math.max(1, this.count);
        const half = Math.max(0, config.level.width / 2 - c.edgeMargin);
        for (let i = 0; i < this.count; i++) {
            this.spawnX[i] = this.rng.range(-half, half);
            this.spawnZ[i] = z0 + spacing * (i + 0.5 + this.rng.range(-0.5, 0.5) * c.jitter);
            this.phase[i] = this.rng.range(0, Math.PI * 2);
        }
        this.reset();
    }

    reset() {
        for (let i = 0; i < this.count; i++) {
            this.x[i] = this.prevX[i] = this.spawnX[i];
            this.z[i] = this.prevZ[i] = this.spawnZ[i];
            this.rise[i] = this.prevRise[i] = 0;
            this.lit[i] = 0;
            this.state[i] = TentacleState.dormant;
        }
        this.active = 0;
    }

    // Un pas de simulation (seulement pendant la course)
    step(dt: number, boat: Boat, game: Game, searchlight: Searchlight) {
        const c = config.tentacles;
        const S = TentacleState;
        this.active = 0;
        for (let i = 0; i < this.count; i++) {
            this.prevX[i] = this.x[i];
            this.prevZ[i] = this.z[i];
            this.prevRise[i] = this.rise[i];
            const state = this.state[i];
            if (state === S.gone) continue;

            const dx = boat.x - this.x[i];
            const dz = boat.z - this.z[i];
            const d = Math.sqrt(dx * dx + dz * dz);

            if (state === S.dormant) {
                if (d < c.triggerDistance) this.state[i] = S.rising;
                continue;
            }

            if (state === S.rising) {
                this.active++;
                this.rise[i] = Math.min(1, this.rise[i] + c.riseSpeed * dt);
                // Approche, jusqu'au contact
                if (d > 1e-6) {
                    const move = Math.min(d, c.approachSpeed * dt);
                    this.x[i] += (dx / d) * move;
                    this.z[i] += (dz / d) * move;
                }
                // Dans la lumière assez longtemps : il fuit
                if (searchlight.isLit(this.x[i], this.z[i], c.litRadius)) this.lit[i] += dt;
                else this.lit[i] = Math.max(0, this.lit[i] - c.litDecay * dt);
                if (this.lit[i] >= c.litTime) this.state[i] = S.fleeing;
                // Le bateau est passé loin devant : il replonge
                else if (boat.z - this.z[i] > c.giveUpDistance) this.state[i] = S.fleeing;
                // Frappe : un point de coque, le bateau ralentit, puis il replonge
                else if (this.rise[i] >= c.hitRise && this.touches(i, boat)) {
                    if (game.hit()) boat.slowDown(c.speedKept);
                    this.state[i] = S.fleeing;
                }
                continue;
            }

            // Fuite : recule et replonge
            this.rise[i] = Math.max(0, this.rise[i] - c.sinkSpeed * dt);
            if (d > 1e-6) {
                this.x[i] -= (dx / d) * c.fleeSpeed * dt;
                this.z[i] -= (dz / d) * c.fleeSpeed * dt;
            }
            if (this.rise[i] <= 0) this.state[i] = S.gone;
        }
    }

    private touches(i: number, boat: Boat) {
        const r = config.boat.hitboxRadius;
        const reach = config.tentacles.reach;
        for (let k = 0; k < 3; k++) {
            if (circleCircle(boat.circleX[k], boat.circleZ[k], r, this.x[i], this.z[i], reach, this.contact)) return true;
        }
        return false;
    }

    // Interpolation pour le rendu
    lerpX(i: number, alpha: number) {
        return this.prevX[i] + (this.x[i] - this.prevX[i]) * alpha;
    }

    lerpZ(i: number, alpha: number) {
        return this.prevZ[i] + (this.z[i] - this.prevZ[i]) * alpha;
    }

    lerpRise(i: number, alpha: number) {
        return this.prevRise[i] + (this.rise[i] - this.prevRise[i]) * alpha;
    }
}
