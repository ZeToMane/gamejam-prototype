import config from "../config";
import Rng, { deriveSeed } from "./Rng";
import Zones from "./Zones";

const MAX_ROCKS_PER_CHUNK = 96; // taille des tampons de sortie
const ROCK_SEED_OFFSET = 1000; // sépare les seeds des rochers de celles du chemin
const DEAD_END_SEED_OFFSET = 2000; // et celles des culs-de-sac
const DEAD_END_CHECKS = 8; // points testés le long d'un cul-de-sac pour qu'il tienne entre les murs
const BRANCH_SEED_OFFSET = 3000; // et celles des routes secondaires
const BRANCH_SAMPLE = 4; // pas (m) de la ligne brisée qui approche l'axe d'une route secondaire
const BRANCH_CHECKS = 12; // points testés le long d'une route secondaire pour qu'elle tienne entre les murs

// Niveau procédural en 2D : chemin garanti (marche aléatoire le long de Z) et rochers par chunk.
// Routes secondaires : elles quittent le chemin, s'en écartent puis le rejoignent plus loin. Chacune a
// son couloir protégé : plusieurs façons d'aller au phare.
// Fausses routes : un couloir muré part du chemin dans certains chunks et finit sur un bouchon de rochers,
// percé d'une sortie étroite d'où un passage dégagé ramène en biais vers le chemin.
// Tout est déterministe : même seed → même chemin, mêmes culs-de-sac, mêmes rochers.
export default class Level {
    seed = 0;
    version = 0; // incrémenté à chaque génération, pour les vues de debug
    readonly chunkCount: number;
    readonly pointsPerChunk: number;
    readonly pointCount: number;
    readonly pathXs: Float64Array; // x du chemin, un point tous les `pathPointSpacing` mètres

    // Un cul-de-sac au plus par chunk : côté (-1, 1, ou 0 = aucun), départ et longueur en z.
    // Son axe suit le chemin, décalé de (z - départ) × spread du côté choisi.
    readonly deadEndSide: Int8Array;
    readonly deadEndStart: Float64Array;
    readonly deadEndLength: Float64Array;
    // Sortie : segment dégagé (largeur exitWidth) du bout du couloir jusqu'au chemin
    readonly exitX0: Float64Array;
    readonly exitZ0: Float64Array;
    readonly exitX1: Float64Array;
    readonly exitZ1: Float64Array;

    // Une route secondaire au plus par chunk (celui où elle part) : côté (0 = aucune), départ,
    // longueur et écart max. Axe : chemin + côté × écart × sin(π t), t de 0 à 1 le long de la route.
    readonly branchSide: Int8Array;
    readonly branchStart: Float64Array;
    readonly branchLength: Float64Array;
    readonly branchAmplitude: Float64Array;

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
        this.deadEndSide = new Int8Array(this.chunkCount);
        this.deadEndStart = new Float64Array(this.chunkCount);
        this.deadEndLength = new Float64Array(this.chunkCount);
        this.exitX0 = new Float64Array(this.chunkCount);
        this.exitZ0 = new Float64Array(this.chunkCount);
        this.exitX1 = new Float64Array(this.chunkCount);
        this.exitZ1 = new Float64Array(this.chunkCount);
        this.branchSide = new Int8Array(this.chunkCount);
        this.branchStart = new Float64Array(this.chunkCount);
        this.branchLength = new Float64Array(this.chunkCount);
        this.branchAmplitude = new Float64Array(this.chunkCount);
        this.generate(seed);
    }

    // (Re)génère le chemin. Chaque chunk reprend la sortie du précédent,
    // mais son tirage ne dépend que de la seed globale et de son index.
    generate(seed: number) {
        this.seed = seed;
        this.version++;
        const { width, corridorWidth, pathMaxSlope, pathTurn, pathEdgeMargin } = config.level;
        const limit = Math.max(0, width / 2 - corridorWidth / 2 - pathEdgeMargin);

        // La pente change peu à peu : le chemin fait de vrais virages, et rebondit sur les bords
        this.pathXs[0] = 0; // le bateau part au centre
        let x = 0;
        let slope = 0;
        for (let chunk = 0; chunk < this.chunkCount; chunk++) {
            this.rng.reset(deriveSeed(seed, chunk));
            for (let j = 1; j <= this.pointsPerChunk; j++) {
                slope += this.rng.range(-pathTurn, pathTurn);
                slope = Math.min(pathMaxSlope, Math.max(-pathMaxSlope, slope));
                x += slope;
                if (x > limit || x < -limit) {
                    x = Math.min(limit, Math.max(-limit, x));
                    slope = -slope * 0.5;
                }
                this.pathXs[chunk * this.pointsPerChunk + j] = x;
            }
        }

        // Routes secondaires et culs-de-sac, une fois tout le chemin connu (ils débordent sur les chunks suivants)
        for (let chunk = 0; chunk < this.chunkCount; chunk++) this.generateBranch(chunk);
        for (let chunk = 0; chunk < this.chunkCount; chunk++) this.generateDeadEnd(chunk);
    }

    private generateBranch(chunk: number) {
        const { chunkLength, startClearLength } = config.level;
        const b = config.level.branch;
        this.branchSide[chunk] = 0;
        this.rng.reset(deriveSeed(this.seed, chunk + BRANCH_SEED_OFFSET));
        if (this.rng.next() >= b.chance) return;

        // Au plus deux chunks de long ; elle doit avoir rejoint le chemin avant le dernier chunk
        const maxLength = Math.min(b.maxLength, 2 * chunkLength);
        const start = Math.max(startClearLength, chunk * chunkLength + this.rng.range(0, chunkLength));
        const length = this.rng.range(Math.min(b.minLength, maxLength), maxLength);
        if (start + length > (this.chunkCount - 1) * chunkLength) return;
        const amplitude = this.rng.range(b.minAmplitude, b.maxAmplitude);
        const side = this.rng.next() < 0.5 ? -1 : 1;

        this.branchStart[chunk] = start;
        this.branchLength[chunk] = length;
        this.branchAmplitude[chunk] = amplitude;
        // Le côté tiré d'abord, l'autre s'il n'y a pas la place entre les murs
        for (let attempt = 0; attempt < 2; attempt++) {
            this.branchSide[chunk] = attempt === 0 ? side : -side;
            if (this.branchFits(chunk)) return;
        }
        this.branchSide[chunk] = 0;
    }

    private branchFits(chunk: number) {
        const { width, corridorWidth, pathEdgeMargin } = config.level;
        const limit = width / 2 - corridorWidth / 2 - pathEdgeMargin;
        const start = this.branchStart[chunk];
        const length = this.branchLength[chunk];
        for (let i = 1; i < BRANCH_CHECKS; i++) {
            if (Math.abs(this.branchX(chunk, start + (length * i) / BRANCH_CHECKS)) > limit) return false;
        }
        return true;
    }

    // x de l'axe de la route secondaire d'un chunk à la profondeur z
    branchX(chunk: number, z: number) {
        const t = Math.min(1, Math.max(0, (z - this.branchStart[chunk]) / this.branchLength[chunk]));
        return this.pathX(z) + this.branchSide[chunk] * this.branchAmplitude[chunk] * Math.sin(Math.PI * t);
    }

    // Distance du point (x, z) à l'axe de la route secondaire d'un chunk (ligne brisée, pas de BRANCH_SAMPLE m).
    // Seuls les segments à moins de `range` en z sont testés ; Infinity si aucun.
    distanceToBranch(chunk: number, x: number, z: number, range: number) {
        if (chunk < 0 || chunk >= this.chunkCount || this.branchSide[chunk] === 0) return Infinity;
        const start = this.branchStart[chunk];
        const end = start + this.branchLength[chunk];
        const from = Math.max(start, z - range);
        const to = Math.min(end, z + range);
        if (from > to) return Infinity;

        // Points sur une grille fixe depuis le départ : même ligne brisée quel que soit `range`
        let best = Infinity;
        let az = start + Math.floor((from - start) / BRANCH_SAMPLE) * BRANCH_SAMPLE;
        let ax = this.branchX(chunk, az);
        while (az < to) {
            const bz = Math.min(end, az + BRANCH_SAMPLE);
            const bx = this.branchX(chunk, bz);
            const abx = bx - ax;
            const abz = bz - az;
            const t = Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
            const dx = x - (ax + abx * t);
            const dz = z - (az + abz * t);
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d < best) best = d;
            az = bz;
            ax = bx;
        }
        return best;
    }

    // Distance au plus proche couloir protégé (chemin ou routes secondaires qui passent dans ce chunk).
    // `range` : distance au-delà de laquelle la valeur exacte n'importe plus.
    distanceToRoutes(chunk: number, x: number, z: number, range: number) {
        let best = this.distanceToPath(x, z);
        for (let b = chunk - 2; b <= chunk; b++) {
            const d = this.distanceToBranch(b, x, z, range);
            if (d < best) best = d;
        }
        return best;
    }

    private generateDeadEnd(chunk: number) {
        const { chunkLength } = config.level;
        const d = config.level.deadEnd;
        this.deadEndSide[chunk] = 0;
        // Ni au départ, ni dans les deux derniers chunks (le dernier n'a pas de rochers)
        if (chunk < 1 || chunk > this.chunkCount - 3) return;

        this.rng.reset(deriveSeed(this.seed, chunk + DEAD_END_SEED_OFFSET));
        if (this.rng.next() >= d.chance) return;
        const maxLength = Math.min(d.maxLength, chunkLength);
        const start = chunk * chunkLength + this.rng.range(0, chunkLength / 2);
        const length = this.rng.range(Math.min(d.minLength, maxLength), maxLength);
        const side = this.rng.next() < 0.5 ? -1 : 1;

        this.deadEndStart[chunk] = start;
        this.deadEndLength[chunk] = length;
        // Le côté tiré d'abord, l'autre s'il n'y a pas la place entre les murs
        for (let attempt = 0; attempt < 2; attempt++) {
            this.deadEndSide[chunk] = attempt === 0 ? side : -side;
            if (this.deadEndFits(chunk)) {
                this.setExit(chunk);
                return;
            }
        }
        this.deadEndSide[chunk] = 0;
    }

    // Sortie : part du bout du couloir, collée au mur côté chemin, et rejoint le chemin en biais
    private setExit(chunk: number) {
        const { corridorWidth } = config.level;
        const { exitWidth, exitSlope, exitMinLength } = config.level.deadEnd;
        const end = this.deadEndStart[chunk] + this.deadEndLength[chunk];
        const towardPath = -this.deadEndSide[chunk];
        const x0 = this.deadEndX(chunk, end) + towardPath * Math.max(0, corridorWidth / 2 - exitWidth / 2);
        const z1 = end + Math.max(exitMinLength, Math.abs(x0 - this.pathX(end)) * exitSlope);
        this.exitX0[chunk] = x0;
        this.exitZ0[chunk] = end;
        this.exitX1[chunk] = this.pathX(z1);
        this.exitZ1[chunk] = z1;
    }

    // Distance du point (x, z) au segment de sortie d'un cul-de-sac, Infinity s'il n'y en a pas
    distanceToExit(chunk: number, x: number, z: number) {
        if (chunk < 0 || chunk >= this.chunkCount || this.deadEndSide[chunk] === 0) return Infinity;
        const ax = this.exitX0[chunk];
        const az = this.exitZ0[chunk];
        const abx = this.exitX1[chunk] - ax;
        const abz = this.exitZ1[chunk] - az;
        const t = Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
        const dx = x - (ax + abx * t);
        const dz = z - (az + abz * t);
        return Math.sqrt(dx * dx + dz * dz);
    }

    // Un rocher de hitbox `radius` en (x, z) boucherait-il une sortie qui passe dans ce chunk ?
    // Les sorties peuvent déborder de deux chunks après celui de leur cul-de-sac.
    blocksExit(chunk: number, x: number, z: number, radius: number) {
        const min = config.level.deadEnd.exitWidth / 2 + radius;
        for (let d = chunk - 2; d <= chunk; d++) if (this.distanceToExit(d, x, z) < min) return true;
        return false;
    }

    // Le couloir du cul-de-sac et ses murs restent dans la largeur du niveau
    private deadEndFits(chunk: number) {
        const { width, corridorWidth } = config.level;
        const limit = width / 2 - corridorWidth / 2 - config.level.deadEnd.rockSize;
        const start = this.deadEndStart[chunk];
        const length = this.deadEndLength[chunk];
        for (let i = 1; i <= DEAD_END_CHECKS; i++) {
            if (Math.abs(this.deadEndX(chunk, start + (length * i) / DEAD_END_CHECKS)) > limit) return false;
        }
        return true;
    }

    // x de l'axe du cul-de-sac d'un chunk à la profondeur z
    deadEndX(chunk: number, z: number) {
        const offset = Math.max(0, z - this.deadEndStart[chunk]) * config.level.deadEnd.spread;
        return this.pathX(z) + this.deadEndSide[chunk] * offset;
    }

    // Distance horizontale (en x) à l'axe du cul-de-sac d'un chunk, Infinity hors de sa longueur
    distanceToDeadEnd(chunk: number, x: number, z: number) {
        if (chunk < 0 || this.deadEndSide[chunk] === 0) return Infinity;
        const start = this.deadEndStart[chunk];
        if (z < start || z > start + this.deadEndLength[chunk]) return Infinity;
        return Math.abs(x - this.deadEndX(chunk, z));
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

        // Murs et bouchons des culs-de-sac qui passent dans ce chunk (le sien et ceux d'avant)
        this.rng.reset(deriveSeed(this.seed, chunk + ROCK_SEED_OFFSET));
        let count = 0;
        for (let d = chunk - 2; d <= chunk; d++) count = this.addDeadEndRocks(d, chunk, count);

        const { chunkLength, width, corridorWidth, startClearLength } = config.level;
        const { minSize, maxSize, perChunk, maxAttempts, minGap } = config.rocks;
        const half = width / 2;
        const z0 = chunk * chunkLength;
        const z1 = z0 + chunkLength;
        // Densité propre à la zone du milieu du chunk
        const factor = config.zones[Zones.indexAt(z0 + chunkLength / 2)].rocksFactor;
        const wanted = Math.min(Math.round(perChunk * factor), MAX_ROCKS_PER_CHUNK);
        const zMin = chunk === 0 ? Math.max(z0, startClearLength) : z0;

        const randomEnd = Math.min(MAX_ROCKS_PER_CHUNK, count + wanted);
        for (let attempt = 0; attempt < maxAttempts && count < randomEnd; attempt++) {
            const size = this.rng.range(minSize, maxSize);
            const reach = size * Math.SQRT1_2; // demi-diagonale : le cube tourné y tient entièrement
            const x = this.rng.range(-half + reach, half - reach);
            const z = this.rng.range(zMin + reach, z1 - reach);
            const rotation = this.rng.range(0, Math.PI / 2);

            if (this.distanceToRoutes(chunk, x, z, corridorWidth / 2 + reach) < corridorWidth / 2 + reach) continue;
            // Le couloir des culs-de-sac reste dégagé : il doit ressembler au bon chemin
            if (this.distanceToDeadEnd(chunk - 1, x, z) < corridorWidth / 2 + reach) continue;
            if (this.distanceToDeadEnd(chunk, x, z) < corridorWidth / 2 + reach) continue;
            // La sortie étroite reste praticable (hitbox du rocher)
            if (this.blocksExit(chunk, x, z, (size / 2) * config.rocks.hitboxFactor)) continue;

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

            count = this.pushRock(count, x, z, size, rotation);
        }
        return count;
    }

    private pushRock(count: number, x: number, z: number, size: number, rotation: number) {
        if (count >= MAX_ROCKS_PER_CHUNK) return count;
        this.rockX[count] = x;
        this.rockZ[count] = z;
        this.rockSize[count] = size;
        this.rockRotation[count] = rotation;
        return count + 1;
    }

    // Rochers des murs et du bouchon du cul-de-sac `deadEnd` dont le z tombe dans le chunk `chunk`.
    // Aucun ne mord sur le couloir du vrai chemin : près de l'embranchement, le mur côté chemin s'ouvre.
    private addDeadEndRocks(deadEnd: number, chunk: number, count: number) {
        if (deadEnd < 0 || this.deadEndSide[deadEnd] === 0) return count;
        const { chunkLength, width, corridorWidth } = config.level;
        const { rockSize, rockSpacing } = config.level.deadEnd;
        const z0 = chunk * chunkLength;
        const z1 = z0 + chunkLength;
        const start = this.deadEndStart[deadEnd];
        const end = start + this.deadEndLength[deadEnd];
        const reach = rockSize * Math.SQRT1_2;
        const radius = (rockSize / 2) * config.rocks.hitboxFactor;
        const wallOffset = corridorWidth / 2 + rockSize / 2;
        const limit = width / 2 - reach;

        // Murs : de chaque côté de l'axe, un rocher tous les rockSpacing mètres
        for (let z = start; z <= end; z += rockSpacing) {
            if (z < z0 || z >= z1) continue;
            const axis = this.deadEndX(deadEnd, z);
            for (let side = -1; side <= 1; side += 2) {
                const x = axis + side * wallOffset;
                if (Math.abs(x) > limit) continue;
                if (this.distanceToRoutes(chunk, x, z, corridorWidth / 2 + reach) < corridorWidth / 2 + reach) continue;
                if (this.blocksExit(chunk, x, z, radius)) continue;
                count = this.pushRock(count, x, z, rockSize, this.rng.range(0, Math.PI / 2));
            }
        }

        // Bouchon : une rangée de rochers en travers, juste après la fin du couloir.
        // Les rochers sur la sortie sont retirés : c'est ce qui perce la passe étroite.
        const plugZ = end + rockSize / 2;
        if (plugZ >= z0 && plugZ < z1) {
            const axis = this.deadEndX(deadEnd, end);
            const n = Math.ceil((2 * wallOffset) / rockSpacing);
            for (let i = 0; i <= n; i++) {
                const x = axis - wallOffset + (2 * wallOffset * i) / n;
                if (Math.abs(x) > limit) continue;
                if (this.distanceToRoutes(chunk, x, plugZ, corridorWidth / 2 + reach) < corridorWidth / 2 + reach) continue;
                if (this.blocksExit(chunk, x, plugZ, radius)) continue;
                count = this.pushRock(count, x, plugZ, rockSize, this.rng.range(0, Math.PI / 2));
            }
        }
        return count;
    }
}
