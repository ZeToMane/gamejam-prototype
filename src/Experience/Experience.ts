import * as THREE from "three";
import Sizes from "./Utils/Sizes";
import Time from "./Utils/Time";
import Resources from "./Utils/Resources";
import SoundManager, { type SoundManifest } from "./Utils/SoundManager";
import Debug from "./Debug/Debug";
import Controller from "./Controller/Controller";
import ControllerUI from "./Controller/ControllerUI";
import Camera from "./Camera";
import Renderer from "./Renderer";
import World from "./World/World";
import sources from "./sources";

export default class Experience {
    static instance: Experience;

    canvas!: HTMLCanvasElement;
    sizes!: Sizes;
    time!: Time;
    debug!: Debug;
    scene!: THREE.Scene;
    resources!: Resources;
    soundManager!: SoundManager;
    controller!: Controller;
    controllerUI!: ControllerUI;
    camera!: Camera;
    renderer!: Renderer;
    world!: World;

    constructor(canvas: HTMLCanvasElement) {
        if (Experience.instance) return Experience.instance;
        Experience.instance = this;

        this.canvas = canvas;
        this.sizes = new Sizes();
        this.time = new Time();
        this.debug = new Debug();
        this.scene = new THREE.Scene();
        this.resources = new Resources(sources);

        this.soundManager = new SoundManager();
        const manifest: SoundManifest = {
            music: {}, // e.g. background: "/assets/sounds/background.wav"
            sfx: {},
        };
        this.soundManager.preload(manifest);

        this.controller = new Controller();
        this.controllerUI = new ControllerUI();

        this.camera = new Camera();
        this.renderer = new Renderer();
        this.world = new World();

        this.sizes.on("resize", () => this.resize());
        this.time.on("tick", () => this.update());
    }

    resize() {
        this.camera.resize();
        this.renderer.resize();
    }

    update() {
        this.debug.begin();
        this.controller.update();
        this.controllerUI.update();
        this.world.update();
        this.renderer.update();
        this.debug.end();
    }
}
