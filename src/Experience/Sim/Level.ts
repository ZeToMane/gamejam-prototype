import config from "../config";
import Rng, { deriveSeed } from "./Rng";

const MAX_ROCKS_PER_CHUNK = 32; // taille des tampons de sortie
const ROCK_SEED_OFFSET = 1000; // sépare les seeds des rochers de celles du chemin

// Niveau procédural en 2D : chemin garanti (marche aléatoire le long de Z) et rochers par chunk.
// Tout est déterministe : même seed → même chemin, mêmes rochers.
export default class Level {
    seed = 0;
    version = 0; // incrémenté à chaque génération, pour les vues de debug
    readonly chunkCount: number;
    readonly pointsPerChunk: number;
    readonly pointCount: number;
    readonly pathXs: Float64Array; // x du chemin, un point tous les `pathPointSpacing` mètres

    // Sortie de generateRocks() : tampons réutilisés, valables jusqu'au prochain appel
    readonly rockX = new Float64Array(MAX_ROCKS_PER_CHUNK);
    readonly rockZ = new Float64Array(MAX_ROCKS_PER_CHUNK);
    readonly rockSize = new Float64Array(MAX_ROCKS_PER_CHUNK);
    readonly rockRotation = new Float64Array(MAX_ROCKS_PER_CHUNK);

    private rng = new Rng(0);

    constructor(seed: number) {
        const { length, chunkLength, pathPointSpacing } = config.level;
        this.chunkCount = Math.round(length / chunkLength);
        this.pointsPerChunk = Math.round(chunkLength / pathPointSpacing);
        this.pointCount = this.chunkCount * this.pointsPerChunk + 1;
        this.pathXs = new Float64Array(this.pointCount);
        this.generate(seed);
    }

    // (Re)génère le chemin. Chaque chunk reprend la sortie du précédent,
    // mais son tirage ne dépend que de la seed globale et de son index.
    generate(seed: number) {
        this.seed = seed;
        this.version++;
        const { width, corridorWidth, pathMaxStep, pathEdgeMargin } = config.level;
        const limit = Math.max(0, width / 2 - corridorWidth / 2 - pathEdgeMargin);

        this.pathXs[0] = 0; // le bateau part au centre
        for (let chunk = 0; chunk < this.chunkCount; chunk++) {
            this.rng.reset(deriveSeed(seed, chunk));
            for (let j = 1; j <= this.pointsPerChunk; j++) {
                const k = chunk * this.pointsPerChunk + j;
                const x = this.pathXs[k - 1] + this.rng.range(-pathMaxStep, pathMaxStep);
                this.pathXs[k] = Math.min(limit, Math.max(-limit, x));
            }
        }
    }

    get endX() {
        return this.pathXs[this.pointCount - 1];
    }

    get endZ() {
        return config.level.length;
    }

    pointZ(k: number) {
        return k * config.level.pathPointSpacing;
    }

    // x du chemin à la profondeur z (interpolation linéaire, borné aux extrémités)
    pathX(z: number) {
        const t = z / config.level.pathPointSpacing;
        if (t <= 0) return this.pathXs[0];
        if (t >= this.pointCount - 1) return this.pathXs[this.pointCount - 1];
        const k = Math.floor(t);
        const f = t - k;
        return this.pathXs[k] + (this.pathXs[k + 1] - this.pathXs[k]) * f;
    }

    // Distance du point (x, z) à la ligne brisée du chemin
    distanceToPath(x: number, z: number) {
        const spacing = config.level.pathPointSpacing;
        const centre = Math.floor(z / spacing);
        const first = Math.max(0, centre - 1);
        const last = Math.min(this.pointCount - 2, centre + 1);

        let best = Infinity;
        for (let k = first; k <= last; k++) {
            const ax = this.pathXs[k];
            const az = k * spacing;
            const bx = this.pathXs[k + 1];
            const bz = az + spacing;
            const abx = bx - ax;
            const abz = bz - az;
            const t = Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
            const dx = x - (ax + abx * t);
            const dz = z - (az + abz * t);
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d < best) best = d;
        }
        return best;
    }

    // Place les rochers d'un chunk dans les tampons rockX / rockZ / rockSize / rockRotation.
    // Tirages avec rejet : dans le couloir, ou trop près d'un autre rocher. Retourne le nombre de rochers.
    generateRocks(chunk: number): number {
        // Dernier chunk : zone dégagée pour le phare
        if (chunk < 0 || chunk >= this.chunkCount - 1) return 0;

        const { chunkLength, width, corridorWidth, startClearLength } = config.level;
        const { minSize, maxSize, perChunk, maxAttempts, minGap } = config.rocks;
        const wanted = Math.min(perChunk, MAX_ROCKS_PER_CHUNK);
        const half = width / 2;
        const z0 = chunk * chunkLength;
        const z1 = z0 + chunkLength;
        const zMin = chunk === 0 ? Math.max(z0, startClearLength) : z0;

        this.rng.reset(deriveSeed(this.seed, chunk + ROCK_SEED_OFFSET));
        let count = 0;
        for (let attempt = 0; attempt < maxAttempts && count < wanted; attempt++) {
            const size = this.rng.range(minSize, maxSize);
            const reach = size * Math.SQRT1_2; // demi-diagonale : le cube tourné y tient entièrement
            const x = this.rng.range(-half + reach, half - reach);
            const z = this.rng.range(zMin + reach, z1 - reach);
            const rotation = this.rng.range(0, Math.PI / 2);

            if (this.distanceToPath(x, z) < corridorWidth / 2 + reach) continue;

            let free = true;
            for (let j = 0; j < count; j++) {
                const dx = x - this.rockX[j];
                const dz = z - this.rockZ[j];
                const min = reach + this.rockSize[j] * Math.SQRT1_2 + minGap;
                if (dx * dx + dz * dz < min * min) {
                    free = false;
                    break;
                }
            }
            if (!free) continue;

            this.rockX[count] = x;
            this.rockZ[count] = z;
            this.rockSize[count] = size;
            this.rockRotation[count] = rotation;
            count++;
        }
        return count;
    }
}
