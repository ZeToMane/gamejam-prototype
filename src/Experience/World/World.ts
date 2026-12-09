import * as THREE from "three";
import Experience from "../Experience";
import BoatView from "./BoatView";
import RocksView from "./RocksView";
import DebugOverlay from "../Debug/DebugOverlay";

export default class World {
    experience: Experience;
    scene: THREE.Scene;
    resources: Experience["resources"];
    boatView!: BoatView;
    rocksView!: RocksView;
    debugOverlay?: DebugOverlay;
    ground!: THREE.Group; // sol temporaire, remplacé par l'eau à l'étape 6

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;

        this.setGround();
        this.setLights();
        this.boatView = new BoatView();
        this.rocksView = new RocksView();
        if (this.experience.debug.active) this.debugOverlay = new DebugOverlay();

        this.resources.on("ready", () => {
            // Everything in sources.ts is loaded: build the level here
        });
    }

    // Temporaire : plan + grille pour juger du mouvement. La grille suit le bateau
    // par pas de cellule entière, donc elle semble fixe dans le monde.
    setGround() {
        this.ground = new THREE.Group();

        const plane = new THREE.Mesh(
            new THREE.PlaneGeometry(1000, 1000),
            new THREE.MeshStandardMaterial({ color: "#1b2638", roughness: 0.9 }),
        );
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = -0.01;
        this.ground.add(plane);

        this.ground.add(new THREE.GridHelper(200, 100, "#4a5f80", "#2c3b54"));
        this.scene.add(this.ground);
    }

    // Temporaire : lumière de travail, retirée à l'étape 8
    setLights() {
        this.scene.add(new THREE.HemisphereLight("#9fb4d8", "#1b2638", 1.2));
        const sun = new THREE.DirectionalLight("#ffffff", 2);
        sun.position.set(5, 10, 3);
        this.scene.add(sun);
    }

    update() {
        const { boat, alpha } = this.experience;
        const cell = 2; // taille d'une cellule de la grille (200 m / 100)
        this.ground.position.set(
            Math.round(boat.lerpX(alpha) / cell) * cell,
            0,
            Math.round(boat.lerpZ(alpha) / cell) * cell,
        );

        this.boatView.update();
        this.rocksView.update();
        this.debugOverlay?.update();
    }
}
