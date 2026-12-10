import config from "../config";
import Zones from "./Zones";
import type Game from "./Game";

// Tempête : chrono sur toute la course (défaite à 0). L'intensité (0 à 1) monte avec le temps
// écoulé, et vaut au moins zoneIntensity dans la zone de la houle. Les vues en tirent la pluie
// et les éclairs (purement visuels).
export default class Storm {
    remaining = config.storm.duration; // s
    intensity = config.storm.startIntensity;

    // Un pas de simulation ; racing : la course est partie
    step(dt: number, game: Game, boatZ: number, racing: boolean) {
        const c = config.storm;
        if (racing) {
            this.remaining = Math.max(0, this.remaining - dt);
            if (this.remaining <= 0) game.lose("storm");
        }
        const progress = c.duration > 0 ? 1 - this.remaining / c.duration : 1;
        let intensity = c.startIntensity + (1 - c.startIntensity) * progress;
        if (Zones.indexAt(boatZ) === Math.min(config.swells.zone, config.zones.length - 1)) {
            intensity = Math.max(intensity, c.zoneIntensity);
        }
        this.intensity = intensity;
    }

    reset() {
        this.remaining = config.storm.duration;
        this.intensity = config.storm.startIntensity;
    }
}
