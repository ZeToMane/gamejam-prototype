import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import NoisyFog from "./NoisyFog";

// Nuit en mer : fond + brouillard de la même couleur, lumière ambiante très faible,
// aucune lumière directionnelle. Le brouillard est bruité et creusé par le faisceau
// (NoisyFog, appliqué aux matériaux par World une fois la scène construite). En mode #debug, la touche L allume une lumière
// globale pour voir tout le niveau.
export default class Atmosphere {
    experience: Experience;
    scene: THREE.Scene;
    renderer: Experience["renderer"];
    color = new THREE.Color();
    flashColor = new THREE.Color(); // éclair, réutilisée
    fog!: THREE.FogExp2;
    noisyFog!: NoisyFog;
    hemisphere!: THREE.HemisphereLight;
    debugLights?: THREE.Group;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.renderer = this.experience.renderer;

        this.setFog();
        this.setHemisphere();
        if (this.experience.debug.active) {
            this.setDebugLights();
            this.setDebug();
        }
    }

    setFog() {
        this.fog = new THREE.FogExp2(config.atmosphere.color, config.atmosphere.fogDensity);
        this.scene.fog = this.fog;
        this.scene.background = this.color;
        this.noisyFog = new NoisyFog();
        this.applyColor();
    }

    // Fond, brouillard et couleur d'effacement toujours identiques
    applyColor() {
        this.color.set(config.atmosphere.color);
        this.fog.color.copy(this.color);
        this.renderer.instance.setClearColor(this.color);
    }

    setHemisphere() {
        const c = config.atmosphere.hemisphere;
        this.hemisphere = new THREE.HemisphereLight(c.skyColor, c.groundColor, c.intensity);
        this.scene.add(this.hemisphere);
    }

    // Lumière de debug (ancienne lumière de travail), cachée par défaut
    setDebugLights() {
        const c = config.atmosphere.debugLight;
        this.debugLights = new THREE.Group();
        this.debugLights.add(new THREE.HemisphereLight("#9fb4d8", "#1b2638", c.hemisphereIntensity));
        const sun = new THREE.DirectionalLight("#ffffff", c.directionalIntensity);
        sun.position.set(5, 10, 3);
        this.debugLights.add(sun);
        this.debugLights.visible = false;
        this.scene.add(this.debugLights);

        window.addEventListener("keydown", (e) => {
            if (e.key.toLowerCase() === "o") this.toggleDebugLight(); // K / L : dynamo
        });
    }

    // La lumière de debug coupe aussi le brouillard pour voir tout le niveau
    toggleDebugLight() {
        if (!this.debugLights) return;
        this.debugLights.visible = !this.debugLights.visible;
        this.scene.fog = this.debugLights.visible ? null : this.fog;
    }

    // Éclair (World/Lightning) : lumière ambiante plus forte, brouillard éclairci
    setFlash(flash: number) {
        const c = config.storm.lightning;
        this.hemisphere.intensity = config.atmosphere.hemisphere.intensity + flash * c.hemisphere;
        this.flashColor.set(c.color).multiplyScalar(flash * c.fog);
        this.fog.color.copy(this.color).add(this.flashColor);
    }

    update() {
        this.noisyFog.update(this.experience.time.elapsed / 1000, this.experience.camera.instance);
        this.noisyFog.updateWalls(this.experience.fogBanks);
    }

    setDebug() {
        const a = config.atmosphere;
        const folder = this.experience.debug.gui.addFolder("Atmosphère");
        folder.addColor(a, "color").name("fond + brouillard").onChange(() => this.applyColor());
        folder.add(a, "fogDensity", 0, 0.2, 0.001).name("densité brouillard").onChange(() => (this.fog.density = a.fogDensity));
        const noise = folder.addFolder("Brouillard bruité");
        const applyNoise = () => this.noisyFog.applySettings();
        noise.add(a.noise, "scale", 0.005, 0.5, 0.005).name("fréquence").onChange(applyNoise);
        noise.add(a.noise, "verticalScale", 0.1, 10, 0.1).name("fréquence verticale").onChange(applyNoise);
        noise.add(a.noise.drift, "x", -0.3, 0.3, 0.005).name("dérive x").onChange(applyNoise);
        noise.add(a.noise.drift, "y", -0.3, 0.3, 0.005).name("dérive y").onChange(applyNoise);
        noise.add(a.noise.drift, "z", -0.3, 0.3, 0.005).name("dérive z").onChange(applyNoise);
        noise.add(a.noise, "strength", 0, 2, 0.01).name("variation densité").onChange(applyNoise);
        noise.add(a.noise, "colorVariation", 0, 2, 0.01).name("variation couleur").onChange(applyNoise);
        noise.add(a.noise, "haze", 0, 1, 0.01).name("voile au ras de l'eau").onChange(applyNoise);
        noise.add(a.noise, "hazeFalloff", 0.01, 2, 0.01).name("voile : baisse en hauteur").onChange(applyNoise);
        noise.add(a.beamClear, "amount", 0, 1, 0.01).name("faisceau : creuse").onChange(applyNoise);
        noise.add(a.beamClear, "lengthFactor", 0.2, 3, 0.05).name("faisceau : longueur");
        folder.addColor(a.hemisphere, "skyColor").name("ambiance ciel").onChange(() => this.hemisphere.color.set(a.hemisphere.skyColor));
        folder.addColor(a.hemisphere, "groundColor").name("ambiance sol").onChange(() => this.hemisphere.groundColor.set(a.hemisphere.groundColor));
        folder.add(a.hemisphere, "intensity", 0, 2, 0.01).name("ambiance intensité").onChange(() => (this.hemisphere.intensity = a.hemisphere.intensity));
        folder.add(this, "toggleDebugLight").name("lumière de debug (O)");
    }
}
