// Générateur pseudo-aléatoire mulberry32 : même seed → même suite de nombres.
// Tout l'aléatoire de Sim/ passe par ici (jamais Math.random()).
export default class Rng {
    private state: number;

    constructor(seed: number) {
        this.state = seed >>> 0;
    }

    // Nombre dans [0, 1[
    next(): number {
        this.state = (this.state + 0x6d2b79f5) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // Nombre dans [min, max[
    range(min: number, max: number): number {
        return min + (max - min) * this.next();
    }

    reset(seed: number) {
        this.state = seed >>> 0;
    }
}

// Seed dérivée de la seed globale et d'un index (ex : un index de chunk).
// Le résultat ne dépend que de ces deux nombres, pas de l'ordre des appels.
export function deriveSeed(globalSeed: number, index: number): number {
    let h = (globalSeed ^ Math.imul(index | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
}
