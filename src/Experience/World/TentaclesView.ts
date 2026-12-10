import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import { TentacleState } from "../Sim/Tentacles";
import type Waves from "./Waves";

const DEG = Math.PI / 180;
const MAX_ARMS = 6; // bornes des réglages, pour préallouer les instances
const MAX_SEGMENTS = 32;

// Tentacules de la simulation (lecture seule) : chaque bras est un chapelet de sphères
// (un seul InstancedMesh pour tout le pool) qui se dresse en arc vers le bateau et ondule.
// Gris sombre, sans lueur : visibles seulement dans la lumière, comme les rochers.
// Un anneau additif sans brouillard frémit sur l'eau pendant l'approche : on le devine dans le noir.
export default class TentaclesView {
    experience: Experience;
    scene: THREE.Scene;
    waves: Waves;
    material!: THREE.MeshStandardMaterial;
    beads!: THREE.InstancedMesh;
    rippleMaterial!: THREE.MeshBasicMaterial;
    ripples!: THREE.InstancedMesh;

    private dummy = new THREE.Object3D();
    private color = new THREE.Color();

    constructor(waves: Waves) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.waves = waves;

        this.setBeads();
        this.setRipples();
        this.setDebug();
    }

    setBeads() {
        const v = config.tentacles.view;
        this.material = new THREE.MeshStandardMaterial({
            color: v.color,
            roughness: v.roughness,
            metalness: v.metalness,
        });
        const count = config.tentacles.max * MAX_ARMS * MAX_SEGMENTS;
        this.beads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.material, count);
        this.beads.count = 0;
        this.beads.frustumCulled = false;
        this.scene.add(this.beads);
    }

    setRipples() {
        this.rippleMaterial = new THREE.MeshBasicMaterial({
            color: "#ffffff", // multiplié par la couleur de chaque instance (noir = invisible)
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
        });
        const geometry = new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2);
        this.ripples = new THREE.InstancedMesh(geometry, this.rippleMaterial, config.tentacles.max);
        this.ripples.count = 0;
        this.ripples.frustumCulled = false;
        this.ripples.setColorAt(0, this.color.set(0, 0, 0)); // crée instanceColor
        this.scene.add(this.ripples);
    }

    applySettings() {
        const v = config.tentacles.view;
        this.material.color.set(v.color);
        this.material.roughness = v.roughness;
        this.material.metalness = v.metalness;
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.tentacles;
        const regenerate = () => this.experience.tentacles.generate(this.experience.seed);
        const folder = debug.gui.addFolder("Tentacules").close();
        folder.add(this.experience.tentacles, "active").name("dressés").listen().disable();
        folder.add(c, "zone", 0, config.zones.length - 1, 1).name("zone").onFinishChange(regenerate);
        folder.add(c, "count", 0, c.max, 1).name("nombre").onFinishChange(regenerate);
        folder.add(c, "edgeMargin", 0, 20, 0.5).name("marge aux murs").onFinishChange(regenerate);
        folder.add(c, "jitter", 0, 1, 0.05).name("variation espacement").onFinishChange(regenerate);
        folder.add(c, "triggerDistance", 5, 80, 1).name("réveil (m)");
        folder.add(c, "riseSpeed", 0.1, 3, 0.05).name("sortie (1/s)");
        folder.add(c, "approachSpeed", 0, 10, 0.1).name("approche (m/s)");
        folder.add(c, "reach", 0.3, 5, 0.1).name("portée (m)");
        folder.add(c, "hitRise", 0, 1, 0.05).name("dangereux dès");
        folder.add(c, "litRadius", 0, 5, 0.1).name("rayon éclairé (m)");
        folder.add(c, "litTime", 0, 5, 0.05).name("lumière avant fuite (s)");
        folder.add(c, "litDecay", 0, 3, 0.05).name("oubli de la lumière");
        folder.add(c, "sinkSpeed", 0.1, 5, 0.05).name("replonge (1/s)");
        folder.add(c, "fleeSpeed", 0, 15, 0.5).name("fuite (m/s)");
        folder.add(c, "giveUpDistance", 5, 80, 1).name("abandon (m)");
        folder.add(c, "speedKept", 0, 1, 0.05).name("vitesse gardée");
        folder.add({ regenerate }, "regenerate").name("replacer les tentacules");

        const v = c.view;
        const apply = () => this.applySettings();
        const view = folder.addFolder("Affichage");
        view.add(v, "arms", 1, MAX_ARMS, 1).name("bras");
        view.add(v, "segments", 2, MAX_SEGMENTS, 1).name("sphères par bras");
        view.add(v, "length", 1, 20, 0.5).name("longueur (m)");
        view.add(v, "spread", 0, 120, 1).name("écart des bras (°)");
        view.add(v, "thickness", 0.05, 2, 0.05).name("rayon base (m)");
        view.add(v, "tip", 0.01, 1, 0.01).name("rayon bout (m)");
        view.add(v, "sway", 0, 15, 0.1).name("ondulation");
        view.add(v, "swayFlee", 0, 30, 0.5).name("ondulation en fuite");
        view.add(v, "swayAmount", 0, 1.5, 0.01).name("amplitude ondulation");
        view.add(v, "sink", 0, 2, 0.05).name("base sous l'eau (m)");
        view.addColor(v, "color").name("couleur").onChange(apply);
        view.add(v, "roughness", 0, 1, 0.01).name("rugosité").onChange(apply);
        view.add(v, "metalness", 0, 1, 0.01).name("métal").onChange(apply);
        view.addColor(v, "rippleColor").name("anneau : couleur");
        view.add(v, "rippleIntensity", 0, 1, 0.01).name("anneau : intensité");
        view.add(v, "rippleSpeed", 0, 3, 0.05).name("anneau : rythme");
        view.add(v, "rippleMin", 0.1, 10, 0.1).name("anneau : rayon min");
        view.add(v, "rippleMax", 0.1, 20, 0.1).name("anneau : rayon max");
    }

    update() {
        const { tentacles, boat, alpha } = this.experience;
        const v = config.tentacles.view;
        const arms = Math.min(MAX_ARMS, v.arms);
        const segments = Math.min(MAX_SEGMENTS, v.segments);
        const time = this.experience.time.elapsed / 1000;
        const boatX = boat.lerpX(alpha);
        const boatZ = boat.lerpZ(alpha);
        const d = this.dummy;

        let beads = 0;
        let ripples = 0;
        for (let i = 0; i < tentacles.count; i++) {
            const state = tentacles.state[i];
            if (state === TentacleState.dormant || state === TentacleState.gone) continue;
            const x = tentacles.lerpX(i, alpha);
            const z = tentacles.lerpZ(i, alpha);
            const rise = tentacles.lerpRise(i, alpha);
            const water = this.waves.heightAt(x, z);
            const phase = tentacles.phase[i];

            // Anneau d'eau pendant l'approche
            if (state === TentacleState.rising) {
                const q = (time * v.rippleSpeed + phase) % 1;
                d.position.set(x, water + 0.05, z);
                d.rotation.set(0, 0, 0);
                d.scale.setScalar(v.rippleMin + (v.rippleMax - v.rippleMin) * q);
                d.updateMatrix();
                this.ripples.setMatrixAt(ripples, d.matrix);
                this.color.set(v.rippleColor).multiplyScalar(v.rippleIntensity * (1 - q));
                this.ripples.setColorAt(ripples, this.color);
                ripples++;
            }

            if (rise <= 0) continue;
            // Bras en arc, en éventail vers le bateau
            const toBoat = Math.atan2(boatX - x, boatZ - z);
            const sway = state === TentacleState.fleeing ? v.swayFlee : v.sway;
            const length = v.length * rise;
            for (let j = 0; j < arms; j++) {
                const fan = (j - (arms - 1) / 2) * v.spread * DEG;
                for (let k = 0; k < segments; k++) {
                    const u = segments > 1 ? k / (segments - 1) : 0;
                    const angle = toBoat + fan + Math.sin(time * sway + phase + j + k * 0.32) * v.swayAmount * u;
                    const r = u * length * 0.75;
                    d.position.set(
                        x + Math.sin(angle) * r,
                        water - v.sink + length * (1.25 * u - 0.9 * u * u),
                        z + Math.cos(angle) * r,
                    );
                    d.scale.setScalar((v.tip + (1 - u) * (v.thickness - v.tip)) * rise);
                    d.updateMatrix();
                    this.beads.setMatrixAt(beads++, d.matrix);
                }
            }
        }

        this.beads.count = beads;
        this.beads.instanceMatrix.needsUpdate = true;
        this.ripples.count = ripples;
        this.ripples.instanceMatrix.needsUpdate = true;
        if (this.ripples.instanceColor) this.ripples.instanceColor.needsUpdate = true;
    }
}
