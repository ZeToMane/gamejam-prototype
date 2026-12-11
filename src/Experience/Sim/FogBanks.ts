import config from "../config";
import Rng, { deriveSeed } from "./Rng";
import Zones from "./Zones";

const FOG_SEED_OFFSET = 5000; // sépare la seed des nappes de celles du niveau

// Mur de brume : bandes de brume épaisse en travers de tout le niveau (de start à end, en z),
// réparties dans leur zone avec la seed du niveau. `density` vaut 0 hors des bandes et 1 au cœur,
// avec une entrée progressive (config.fogBanks.fade) : le bateau ralentit et la lampe porte
// moins loin. La vue (NoisyFog) lit les bandes pour épaissir le brouillard.
export default class FogBanks {
    readonly start: Float64Array;
    readonly end: Float64Array;
    count = 0;
    density = 0; // au bateau (0 à 1)

    private rng = new Rng(0);

    constructor() {
        const max = config.fogBanks.max;
        this.start = new Float64Array(max);
        this.end = new Float64Array(max);
    }

    // Une bande par tranche égale de la zone, placée au hasard dans sa tranche
    generate(seed: number) {
        const c = config.fogBanks;
        this.rng.reset(deriveSeed(seed, FOG_SEED_OFFSET));
        this.count = Math.min(c.count, c.max);
        const zone = Math.min(c.zone, config.zones.length - 1);
        const z0 = Zones.start(zone);
        const slot = (Zones.end(zone) - z0) / Math.max(1, this.count);
        for (let i = 0; i < this.count; i++) {
            const length = Math.min(slot, this.rng.range(c.minLength, c.maxLength));
            const start = z0 + slot * i + this.rng.range(0, slot - length);
            this.start[i] = start;
            this.end[i] = start + length;
        }
        this.density = 0;
    }

    // Épaisseur de la brume à la profondeur z (0 à 1), bords adoucis sur fade mètres
    densityAt(z: number) {
        const fade = Math.max(1e-6, config.fogBanks.fade);
        let density = 0;
        for (let i = 0; i < this.count; i++) {
            const outside = Math.max(0, this.start[i] - z, z - this.end[i]);
            const s = Math.max(0, 1 - outside / fade);
            density = Math.max(density, s * s * (3 - 2 * s));
        }
        return density;
    }

    step(boatZ: number) {
        this.density = this.densityAt(boatZ);
    }
}
