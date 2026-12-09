import * as THREE from "three";
import Experience from "./Experience";
import config from "./config";

export default class Camera {
    experience: Experience;
    sizes: Experience["sizes"];
    scene: THREE.Scene;
    instance!: THREE.PerspectiveCamera;

    constructor() {
        this.experience = Experience.instance;
        this.sizes = this.experience.sizes;
        this.scene = this.experience.scene;

        this.setInstance();
        this.setDebug();
    }

    setInstance() {
        this.instance = new THREE.PerspectiveCamera(
            35,
            this.sizes.width / this.sizes.height,
            0.1,
            config.camera.far,
        );
        this.instance.position.set(0, 0, 6);
        this.scene.add(this.instance);
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const folder = debug.gui.addFolder("Camera");
        folder
            .add(config.camera, "far", 100, 3000, 10)
            .onChange(() => {
                this.instance.far = config.camera.far;
                this.instance.updateProjectionMatrix();
            });
    }

    resize() {
        this.instance.aspect = this.sizes.width / this.sizes.height;
        this.instance.updateProjectionMatrix();
    }
}
