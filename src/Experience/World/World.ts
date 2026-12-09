import * as THREE from "three";
import Experience from "../Experience";
import Waves from "./Waves";
import Water from "./Water";
import BoatView from "./BoatView";
import RocksView from "./RocksView";
import DebugOverlay from "../Debug/DebugOverlay";

export default class World {
    experience: Experience;
    scene: THREE.Scene;
    resources: Experience["resources"];
    waves!: Waves;
    water!: Water;
    boatView!: BoatView;
    rocksView!: RocksView;
    debugOverlay?: DebugOverlay;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;

        this.setLights();
        this.waves = new Waves();
        this.water = new Water(this.waves);
        this.boatView = new BoatView(this.waves);
        this.rocksView = new RocksView();
        if (this.experience.debug.active) this.debugOverlay = new DebugOverlay();

        this.resources.on("ready", () => {
            // Everything in sources.ts is loaded: build the level here
        });
    }

    // Temporaire : lumière de travail, retirée à l'étape 8
    setLights() {
        this.scene.add(new THREE.HemisphereLight("#9fb4d8", "#1b2638", 1.2));
        const sun = new THREE.DirectionalLight("#ffffff", 2);
        sun.position.set(5, 10, 3);
        this.scene.add(sun);
    }

    update() {
        this.waves.update();
        this.water.update();
        this.boatView.update();
        this.rocksView.update();
        this.debugOverlay?.update();
    }
}
