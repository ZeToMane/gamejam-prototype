import config from "../config";

// Zones à la suite le long du niveau (config.zones, triées par début croissant).
// `entered` compte les entrées dans une nouvelle zone pendant la partie, pour le bandeau du HUD.
export default class Zones {
    current = 0;
    entered = 0;

    // Index de la zone qui contient la profondeur z
    static indexAt(z: number) {
        const zones = config.zones;
        let index = 0;
        for (let i = 1; i < zones.length; i++) if (z >= zones[i].start) index = i;
        return index;
    }

    // Début et fin (m, en z) d'une zone ; la dernière finit au bout du niveau
    static start(index: number) {
        return config.zones[index].start;
    }

    static end(index: number) {
        const zones = config.zones;
        return index + 1 < zones.length ? zones[index + 1].start : config.level.length;
    }

    step(boatZ: number) {
        const index = Zones.indexAt(boatZ);
        if (index === this.current) return;
        this.current = index;
        this.entered++;
    }

    // Relance : zone du départ, sans bandeau
    reset(boatZ: number) {
        this.current = Zones.indexAt(boatZ);
    }
}
