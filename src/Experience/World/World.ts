import * as THREE from "three";
import Experience from "../Experience";

export default class World {
    experience: Experience;
    scene: THREE.Scene;
    resources: Experience["resources"];
    time: Experience["time"];
    controller: Experience["controller"];
    cube!: THREE.Mesh;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;
        this.time = this.experience.time;
        this.controller = this.experience.controller;

        this.setLights();
        this.setCube();

        this.resources.on("ready", () => {
            // Everything in sources.ts is loaded: build the level here
        });
    }

    setLights() {
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));

        const sun = new THREE.DirectionalLight(0xffffff, 2);
        sun.position.set(3, 4, 5);
        this.scene.add(sun);
    }

    setCube() {
        this.cube = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial({ color: "#ff6b3d" }),
        );
        this.scene.add(this.cube);
    }

    update() {
        // Controller plugged in: the cube mirrors it. Otherwise idle spin.
        if (this.controller.isConnected) {
            this.cube.quaternion.copy(this.controller.orientation);
            this.cube.scale.setScalar(1 + this.controller.dynamo.moveAmount * 0.5);
            return;
        }

        const dt = this.time.delta / 1000;
        this.cube.scale.setScalar(1);
        this.cube.rotation.x += dt * 0.6;
        this.cube.rotation.y += dt * 0.9;
    }
}
