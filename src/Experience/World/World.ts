import * as THREE from "three";
import Experience from "../Experience";
import Atmosphere from "./Atmosphere";
import Waves from "./Waves";
import Water from "./Water";
import BoatView from "./BoatView";
import RocksView from "./RocksView";
import DebugOverlay from "../Debug/DebugOverlay";

export default class World {
    experience: Experience;
    scene: THREE.Scene;
    resources: Experience["resources"];
    atmosphere!: Atmosphere;
    waves!: Waves;
    water!: Water;
    boatView!: BoatView;
    rocksView!: RocksView;
    debugOverlay?: DebugOverlay;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;

        this.atmosphere = new Atmosphere();
        this.waves = new Waves();
        this.water = new Water(this.waves);
        this.boatView = new BoatView(this.waves);
        this.rocksView = new RocksView();
        if (this.experience.debug.active) this.debugOverlay = new DebugOverlay();

        this.resources.on("ready", () => {
            // Everything in sources.ts is loaded: build the level here
        });
    }

    update() {
        this.waves.update();
        this.water.update();
        this.boatView.update();
        this.rocksView.update();
        this.debugOverlay?.update();
    }
}
