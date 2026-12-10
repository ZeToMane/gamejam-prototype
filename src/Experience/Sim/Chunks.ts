import config from "../config";
import type Level from "./Level";
import type Collision from "./Collision";

// Charge / libère les chunks autour du bateau (dans les deux sens).
// Les rochers d'un chunk chargé vivent dans le pool de Collision.
export default class Chunks {
    level: Level;
    collision: Collision;
    readonly loaded: Uint8Array; // 1 si le chunk est chargé
    loadedCount = 0;

    private lastCenter = -1;
    private lastBehind = -1;
    private lastAhead = -1;

    constructor(level: Level, collision: Collision) {
        this.level = level;
        this.collision = collision;
        this.loaded = new Uint8Array(level.chunkCount);
    }

    // Appelé à chaque pas avec la position z du bateau ; ne fait rien tant que la fenêtre ne bouge pas
    update(boatZ: number) {
        const { chunkLength, chunksBehind, chunksAhead } = config.level;
        const last = this.level.chunkCount - 1;
        const center = Math.min(last, Math.max(0, Math.floor(boatZ / chunkLength)));
        if (center === this.lastCenter && chunksBehind === this.lastBehind && chunksAhead === this.lastAhead) return;
        this.lastCenter = center;
        this.lastBehind = chunksBehind;
        this.lastAhead = chunksAhead;

        const from = Math.max(0, center - chunksBehind);
        const to = Math.min(last, center + chunksAhead);

        for (let c = 0; c <= last; c++) {
            const wanted = c >= from && c <= to;
            if (this.loaded[c] && !wanted) this.unload(c);
            else if (!this.loaded[c] && wanted) this.load(c);
        }
    }

    // Décharge tout et recharge autour de boatZ (après un changement de seed ou de réglages du niveau)
    reload(boatZ: number) {
        for (let c = 0; c < this.level.chunkCount; c++) if (this.loaded[c]) this.unload(c);
        this.lastCenter = -1;
        this.update(boatZ);
    }

    private load(chunk: number) {
        const level = this.level;
        const count = level.generateRocks(chunk);
        for (let i = 0; i < count; i++) {
            this.collision.addRock(level.rockX[i], level.rockZ[i], level.rockSize[i], level.rockRotation[i], chunk);
        }
        this.loaded[chunk] = 1;
        this.loadedCount++;
    }

    private unload(chunk: number) {
        this.collision.removeChunkRocks(chunk);
        this.loaded[chunk] = 0;
        this.loadedCount--;
    }
}
