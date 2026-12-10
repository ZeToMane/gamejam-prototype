import config from "../config";
import Rng, { deriveSeed } from "./Rng";
import Zones from "./Zones";
import type Boat from "./Boat";
import type Game from "./Game";

const SWELL_SEED_OFFSET = 6000; // sépare la seed des rouleaux de celles du niveau
const DEG = Math.PI / 180;

// Rouleaux de houle (pool préalloué). Un rouleau est une crête droite sur toute la largeur qui
// avance dans la direction (dirX, dirZ) : la crête est l'ensemble des points où
// dirX·x + dirZ·z = offset, et offset augmente avec la vitesse. Ils naissent devant le bateau tant
// qu'il est dans leur zone ; chaque tirage dépend de la seed et du numéro du rouleau.
// Quand la crête passe sous le bateau : de face (cap opposé à la houle, à headOnAngle près), il
// ralentit un peu ; de travers, il perd un point de coque et la houle le pousse.
export default class Swells {
    readonly dirX: Float64Array;
    readonly dirZ: Float64Array;
    readonly offset: Float64Array;
    readonly prevOffset: Float64Array;
    readonly speed: Float64Array;
    readonly age: Float64Array; // depuis l'apparition (s), pour la montée en hauteur
    readonly active: Uint8Array;
    readonly passed: Uint8Array; // la crête est déjà passée sous le bateau

    seed = 0;
    spawned = 0; // rouleaux nés depuis le départ (index de tirage)
    nextSpawn = 0; // avant le prochain (s)
    count = 0; // rouleaux actifs (debug)
    lastImpactAngle = 0; // écart cap / face du dernier rouleau (°, debug)

    private rng = new Rng(0);

    constructor() {
        const max = config.swells.max;
        this.dirX = new Float64Array(max);
        this.dirZ = new Float64Array(max);
        this.offset = new Float64Array(max);
        this.prevOffset = new Float64Array(max);
        this.speed = new Float64Array(max);
        this.age = new Float64Array(max);
        this.active = new Uint8Array(max);
        this.passed = new Uint8Array(max);
    }

    reset(seed: number) {
        this.seed = seed;
        this.spawned = 0;
        this.nextSpawn = 0;
        this.count = 0;
        this.active.fill(0);
    }

    // Distance signée entre la crête i et un point : > 0 tant qu'elle n'est pas passée
    distanceTo(i: number, x: number, z: number) {
        return this.dirX[i] * x + this.dirZ[i] * z - this.offset[i];
    }

    // Un pas de simulation. Les rouleaux continuent d'avancer après la fin de la course ;
    // racing : impacts et naissances seulement pendant la course
    step(dt: number, boat: Boat, game: Game, racing: boolean) {
        const c = config.swells;
        this.count = 0;
        for (let i = 0; i < this.active.length; i++) {
            this.prevOffset[i] = this.offset[i];
            if (!this.active[i]) continue;
            this.offset[i] += this.speed[i] * dt;
            this.age[i] += dt;
            const d = this.distanceTo(i, boat.x, boat.z);
            if (!this.passed[i] && d <= 0) {
                this.passed[i] = 1;
                if (racing) this.impact(i, boat, game);
            }
            if (d < -c.despawnDistance) this.active[i] = 0;
            else this.count++;
        }

        // Naissances, seulement dans la zone de la houle
        const zone = Math.min(c.zone, config.zones.length - 1);
        if (!racing || Zones.indexAt(boat.z) !== zone) return;
        this.nextSpawn -= dt;
        if (this.nextSpawn <= 0) this.spawn(boat);
    }

    private spawn(boat: Boat) {
        const c = config.swells;
        this.rng.reset(deriveSeed(this.seed, SWELL_SEED_OFFSET + this.spawned));
        this.spawned++;
        this.nextSpawn = this.rng.range(c.minInterval, c.maxInterval);
        const angle = this.rng.range(-c.maxAngle, c.maxAngle) * DEG;
        const speed = this.rng.range(c.minSpeed, c.maxSpeed);

        const i = this.active.indexOf(0);
        if (i < 0) return; // pool plein : rouleau sauté

        // Avance vers -Z, tournée de angle ; la crête passe par un point devant le bateau
        this.dirX[i] = -Math.sin(angle);
        this.dirZ[i] = -Math.cos(angle);
        const x = boat.x;
        const z = boat.z + c.spawnDistance;
        this.offset[i] = this.prevOffset[i] = this.dirX[i] * x + this.dirZ[i] * z;
        this.speed[i] = speed;
        this.age[i] = 0;
        this.passed[i] = 0;
        this.active[i] = 1;
    }

    // La crête passe sous le bateau
    private impact(i: number, boat: Boat, game: Game) {
        const c = config.swells;
        // Face du rouleau : direction opposée à son avance
        const facing = Math.sin(boat.heading) * -this.dirX[i] + Math.cos(boat.heading) * -this.dirZ[i];
        const angle = Math.acos(Math.min(1, Math.max(-1, facing))) / DEG;
        this.lastImpactAngle = angle;
        if (angle <= c.headOnAngle) {
            boat.slowDown(c.headOnSpeedKept);
            return;
        }
        if (game.hit()) boat.slowDown(config.hull.speedKept);
        boat.vx += this.dirX[i] * c.push;
        boat.vz += this.dirZ[i] * c.push;
    }

    // Interpolation pour le rendu
    lerpOffset(i: number, alpha: number) {
        return this.prevOffset[i] + (this.offset[i] - this.prevOffset[i]) * alpha;
    }
}
