import * as THREE from "three";
import Experience from "./Experience";
import config from "./config";

export default class Renderer {
    experience: Experience;
    canvas: HTMLCanvasElement;
    sizes: Experience["sizes"];
    scene: THREE.Scene;
    camera: Experience["camera"];
    instance!: THREE.WebGLRenderer;

    constructor() {
        this.experience = Experience.instance;
        this.canvas = this.experience.canvas;
        this.sizes = this.experience.sizes;
        this.scene = this.experience.scene;
        this.camera = this.experience.camera;

        this.setInstance();
        this.setDebug();
    }

    setInstance() {
        this.instance = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
        });
        this.instance.setClearColor(config.atmosphere.color);
        this.instance.setSize(this.sizes.width, this.sizes.height);
        this.instance.setPixelRatio(this.sizes.pixelRatio);
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const folder = debug.gui.addFolder("Atmosphere");
        folder
            .addColor(config.atmosphere, "color")
            .name("background color")
            .onChange(() => this.instance.setClearColor(config.atmosphere.color));
    }

    resize() {
        this.instance.setSize(this.sizes.width, this.sizes.height);
        this.instance.setPixelRatio(this.sizes.pixelRatio);
    }

    update() {
        this.instance.render(this.scene, this.camera.instance);
    }
}
