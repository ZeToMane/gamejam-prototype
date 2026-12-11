import * as THREE from "three";
import Experience from "./Experience";
import config from "./config";
import PostProcessing from "./PostProcessing";

export default class Renderer {
    experience: Experience;
    canvas: HTMLCanvasElement;
    sizes: Experience["sizes"];
    scene: THREE.Scene;
    camera: Experience["camera"];
    instance!: THREE.WebGLRenderer;
    postProcessing!: PostProcessing;

    constructor() {
        this.experience = Experience.instance;
        this.canvas = this.experience.canvas;
        this.sizes = this.experience.sizes;
        this.scene = this.experience.scene;
        this.camera = this.experience.camera;

        this.setInstance();
        this.postProcessing = new PostProcessing(this.instance);
    }

    setInstance() {
        this.instance = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
        });
        this.instance.setClearColor(config.atmosphere.color); // tenu à jour par World/Atmosphere
        this.instance.setSize(this.sizes.width, this.sizes.height);
        this.instance.setPixelRatio(this.sizes.pixelRatio);
        // Seule la lampe du bateau projette des ombres, et seulement si le réglage est actif
        this.instance.shadowMap.enabled = config.lamp.shadows;
        this.instance.shadowMap.type = THREE.PCFShadowMap;
    }

    resize() {
        this.instance.setSize(this.sizes.width, this.sizes.height);
        this.instance.setPixelRatio(this.sizes.pixelRatio);
        this.postProcessing.resize();
    }

    update() {
        if (config.post.enabled) this.postProcessing.render(this.scene, this.camera.instance);
        else this.instance.render(this.scene, this.camera.instance);
    }
}
