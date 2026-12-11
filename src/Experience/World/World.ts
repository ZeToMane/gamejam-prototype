import * as THREE from "three";
import Experience from "../Experience";
import Atmosphere from "./Atmosphere";
import Waves from "./Waves";
import Water from "./Water";
import BoatView from "./BoatView";
import RocksView from "./RocksView";
import Cliffs from "./Cliffs";
import Lamp from "./Lamp";
import Lighthouse from "./Lighthouse";
import Sky from "./Sky";
import MistVeils from "./MistVeils";
import TentaclesView from "./TentaclesView";
import Rain from "./Rain";
import Lightning from "./Lightning";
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
    cliffs!: Cliffs;
    lamp!: Lamp;
    lighthouse!: Lighthouse;
    sky!: Sky;
    mistVeils!: MistVeils;
    tentaclesView!: TentaclesView;
    rain!: Rain;
    lightning!: Lightning;
    debugOverlay?: DebugOverlay;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;

        this.atmosphere = new Atmosphere();
        this.sky = new Sky(this.atmosphere);
        this.waves = new Waves();
        this.water = new Water(this.waves);
        this.boatView = new BoatView(this.waves);
        this.rocksView = new RocksView(this.waves);
        this.cliffs = new Cliffs(this.waves, this.rocksView);
        this.tentaclesView = new TentaclesView(this.waves);
        this.lamp = new Lamp(this.boatView, this.atmosphere.noisyFog);
        this.lighthouse = new Lighthouse();
        this.mistVeils = new MistVeils();
        this.rain = new Rain(this.atmosphere.noisyFog);
        this.lightning = new Lightning();
        if (this.experience.debug.active) this.debugOverlay = new DebugOverlay();

        // Brouillard bruité sur tous les matériaux déjà créés
        this.atmosphere.noisyFog.patchScene(this.scene);

        this.resources.on("ready", () => {
            // Everything in sources.ts is loaded: build the level here
        });
    }

    // Debug : nouvelles variantes de colonnes, pour les rochers et les falaises
    rebuildRocks() {
        this.rocksView.setMeshes();
        this.cliffs.setMeshes();
    }

    // Relance de partie : les vues repartent sans lissage
    reset() {
        this.boatView.reset();
        this.lightning.reset();
    }

    update() {
        this.lightning.update();
        this.atmosphere.setFlash(this.lightning.flash);
        this.sky.setFlash(this.lightning.flash);
        this.atmosphere.update();
        this.waves.update();
        this.water.update();
        this.boatView.update();
        this.rocksView.update();
        this.tentaclesView.update();
        this.lamp.update(); // après boatView : lit la flottaison
        this.lighthouse.update();
        this.sky.setGlow(this.lighthouse.power);
        this.mistVeils.update();
        this.rain.update(); // après lamp : lit le faisceau
        this.sky.update();
        this.debugOverlay?.update();
    }
}
