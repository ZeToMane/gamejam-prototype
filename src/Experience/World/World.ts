import * as THREE from "three";
import Experience from "../Experience";

export default class World {
    experience: Experience;
    scene: THREE.Scene;
    resources: Experience["resources"];

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;

        this.resources.on("ready", () => {
            // Everything in sources.ts is loaded: build the level here
        });
    }

    update() {}
}
