import config from "../config";
import type Boat from "./Boat";
import type Game from "./Game";
import type Level from "./Level";

// Résultat d'un test cercle-cercle, réutilisé pour éviter les allocations.
// La normale pointe du cercle B vers le cercle A.
export class Contact {
    nx = 0;
    nz = 0;
    depth = 0;
}

export function circleCircle(
    ax: number, az: number, ar: number,
    bx: number, bz: number, br: number,
    out: Contact,
): boolean {
    const dx = ax - bx;
    const dz = az - bz;
    const radii = ar + br;
    const distSq = dx * dx + dz * dz;
    if (distSq >= radii * radii) return false;

    const dist = Math.sqrt(distSq);
    if (dist > 1e-6) {
        out.nx = dx / dist;
        out.nz = dz / dist;
    } else {
        out.nx = 1; // cercles confondus : direction arbitraire
        out.nz = 0;
    }
    out.depth = radii - dist;
    return true;
}

// Rochers actifs (pool préalloué) + collisions du bateau avec eux et avec les murs.
export default class Collision {
    readonly rockX: Float64Array;
    readonly rockZ: Float64Array;
    readonly rockSize: Float64Array; // côté du cube
    readonly rockRotation: Float64Array;
    readonly rockChunk: Int32Array; // chunk auquel appartient chaque rocher
    rockCount = 0;
    rocksVersion = 0; // incrémenté quand les rochers changent, pour les vues

    private contact = new Contact();

    constructor() {
        const max = config.rocks.maxActive;
        this.rockX = new Float64Array(max);
        this.rockZ = new Float64Array(max);
        this.rockSize = new Float64Array(max);
        this.rockRotation = new Float64Array(max);
        this.rockChunk = new Int32Array(max);
    }

    // Ajoute un rocher au pool (ignoré si le pool est plein)
    addRock(x: number, z: number, size: number, rotation: number, chunk: number) {
        if (this.rockCount >= this.rockX.length) return;
        const i = this.rockCount++;
        this.rockX[i] = x;
        this.rockZ[i] = z;
        this.rockSize[i] = size;
        this.rockRotation[i] = rotation;
        this.rockChunk[i] = chunk;
        this.rocksVersion++;
    }

    // Libère les rochers d'un chunk : le dernier du pool prend la place de chaque rocher retiré
    removeChunkRocks(chunk: number) {
        let i = 0;
        while (i < this.rockCount) {
            if (this.rockChunk[i] !== chunk) {
                i++;
                continue;
            }
            const last = --this.rockCount;
            this.rockX[i] = this.rockX[last];
            this.rockZ[i] = this.rockZ[last];
            this.rockSize[i] = this.rockSize[last];
            this.rockRotation[i] = this.rockRotation[last];
            this.rockChunk[i] = this.rockChunk[last];
            this.rocksVersion++;
        }
    }

    // Rayon de la hitbox d'un rocher (cercle inscrit × facteur)
    rockRadius(i: number) {
        return (this.rockSize[i] / 2) * config.rocks.hitboxFactor;
    }

    // Rayon de la hitbox du phare (cercle à la base, un peu plus large que la tour)
    lighthouseRadius() {
        return config.lighthouse.towerRadius * config.lighthouse.hitboxFactor;
    }

    step(boat: Boat, game: Game, level: Level) {
        this.collideWalls(boat);
        if (game.state === "playing") this.collideRocks(boat, game);
        if (game.state === "playing") this.collideLighthouse(boat, game, level);
    }

    // Toucher la base du phare = victoire
    private collideLighthouse(boat: Boat, game: Game, level: Level) {
        const r = config.boat.hitboxRadius;
        const lr = this.lighthouseRadius();
        for (let i = 0; i < 3; i++) {
            if (circleCircle(boat.circleX[i], boat.circleZ[i], r, level.endX, level.endZ, lr, this.contact)) {
                game.win();
                return;
            }
        }
    }

    // Murs invisibles : repoussement doux, sans défaite
    private collideWalls(boat: Boat) {
        const { push, bounce } = config.walls;
        const half = config.level.width / 2;
        const r = config.boat.hitboxRadius;

        let correction = 0; // décalage en x à appliquer (le plus fort des trois cercles)
        for (let i = 0; i < 3; i++) {
            const left = -half - (boat.circleX[i] - r); // > 0 si dépasse le mur gauche
            const right = boat.circleX[i] + r - half; // > 0 si dépasse le mur droit
            if (left > 0 && left > correction) correction = left;
            if (right > 0 && -right < correction) correction = -right;
        }
        if (correction === 0) return;

        boat.x += correction * push;
        // Vitesse latérale vers l'extérieur : annulée, avec un léger rebond
        if (correction > 0 && boat.vx < 0) boat.vx *= -bounce;
        if (correction < 0 && boat.vx > 0) boat.vx *= -bounce;
        boat.updateCircles();
    }

    // Rochers : le bateau est sorti du rocher et rebondit ; un choc retire un point de coque
    // (sauf pendant l'invincibilité, où les rochers repoussent quand même)
    private collideRocks(boat: Boat, game: Game) {
        const r = config.boat.hitboxRadius;
        const c = config.hull;
        let touched = false;
        for (let j = 0; j < this.rockCount; j++) {
            const rr = this.rockRadius(j);
            for (let i = 0; i < 3; i++) {
                if (circleCircle(boat.circleX[i], boat.circleZ[i], r, this.rockX[j], this.rockZ[j], rr, this.contact)) {
                    boat.bounce(this.contact.nx, this.contact.nz, this.contact.depth, c.bounce);
                    touched = true;
                    break; // cercles recalculés : rocher suivant
                }
            }
        }
        if (touched && game.hit()) boat.slowDown(c.speedKept);
    }
}
