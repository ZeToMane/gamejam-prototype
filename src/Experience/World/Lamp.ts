import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type BoatView from "./BoatView";
import BeamMaterial from "./BeamMaterial";
import { wrapAngle } from "../Sim/Searchlight";
import type NoisyFog from "./NoisyFog";

const DEG = Math.PI / 180;

// Lampe du bateau : affichage du projecteur simulé dans Sim/Searchlight (direction, distance,
// mise au point, puissance), interpolé avec alpha. Le vacillement à faible charge est purement visuel.
export default class Lamp {
    experience: Experience;
    scene: THREE.Scene;
    boatView: BoatView;
    noisyFog: NoisyFog;
    light!: THREE.SpotLight;
    target!: THREE.Object3D;
    beam!: THREE.Mesh;
    beamMaterial!: BeamMaterial;

    mount = new THREE.Vector3(); // pivot du projecteur, en coordonnées monde

    // Puissance (dynamo × vacillement) et couleur de la vitre, réutilisées
    power = 1;
    lensColor = new THREE.Color();
    flickerTime = 0;

    constructor(boatView: BoatView, noisyFog: NoisyFog) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.boatView = boatView;
        this.noisyFog = noisyFog;

        this.setLight();
        this.setBeam();
        this.setDebug();
    }

    setLight() {
        const c = config.lamp;
        this.light = new THREE.SpotLight(c.color, c.intensity, c.range, c.angleWide * DEG, c.penumbra, c.decay);
        this.target = new THREE.Object3D();
        this.light.target = this.target;
        this.scene.add(this.light, this.target);
        this.applySettings();
    }

    // Cône visible, aligné sur la SpotLight : sommet sur la lampe, axe vers la cible
    setBeam() {
        this.beamMaterial = new BeamMaterial(config.lamp.beam);
        this.beam = new THREE.Mesh(BeamMaterial.createGeometry(config.lamp.beam.radialSegments), this.beamMaterial);
        this.scene.add(this.beam);
    }

    applySettings() {
        const c = config.lamp;
        this.light.color.set(c.color);
        this.lensColor.set(c.color);
        this.light.distance = c.range;
        this.light.penumbra = c.penumbra;
        this.light.decay = c.decay;
        this.beamMaterial?.apply(c.beam);

        // Ombres : seule cette lumière en projette
        const renderer = this.experience.renderer.instance;
        this.light.castShadow = c.shadows;
        this.light.shadow.mapSize.set(c.shadowMapSize, c.shadowMapSize);
        this.light.shadow.bias = c.shadowBias;
        this.light.shadow.normalBias = c.shadowNormalBias;
        this.light.shadow.camera.near = 0.5;
        this.light.shadow.camera.far = c.range;
        if (renderer.shadowMap.enabled !== c.shadows) {
            renderer.shadowMap.enabled = c.shadows;
            this.scene.traverse(this.markMaterialForUpdate); // recompile les matériaux éclairés
        }
        if (this.light.shadow.map && this.light.shadow.map.width !== c.shadowMapSize) {
            this.light.shadow.map.dispose(); // recréée à la bonne taille au prochain rendu
            this.light.shadow.map = null;
        }
    }

    markMaterialForUpdate = (object: THREE.Object3D) => {
        const material = (object as THREE.Mesh).material;
        if (material && !Array.isArray(material)) material.needsUpdate = true;
    };

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.lamp;
        const searchlight = this.experience.searchlight;
        const apply = () => this.applySettings();
        const folder = debug.gui.addFolder("Lampe");
        folder.add(searchlight, "aimAngleFromHeading").name("angle / cap (°)").listen().disable();
        folder.add(searchlight, "aimDistance").name("distance visée").listen().disable();
        folder.add(searchlight, "coneAngle").name("demi-angle courant (°)").listen().disable();
        folder.add(searchlight, "mode").name("visée").listen().disable();
        folder.add(this, "power").name("puissance").listen().disable();
        folder.addColor(c, "color").name("couleur").onChange(apply);
        folder.add(c, "intensity", 0, 500, 1).name("intensité").onChange(apply);
        folder.add(c, "decay", 0, 2, 0.05).name("atténuation").onChange(apply);
        folder.add(c, "angleWide", 2, 60, 0.5).name("demi-angle près (°)");
        folder.add(c, "angleNarrow", 2, 60, 0.5).name("demi-angle loin (°)");
        folder.add(c, "penumbra", 0, 1, 0.01).name("pénombre").onChange(apply);
        folder.add(c, "range", 10, 150, 1).name("portée").onChange(apply);
        folder.add(c, "maxAngleFromHeading", 10, 180, 1).name("débattement (°)");
        folder.add(c, "minTargetDistance", 0, 20, 0.5).name("distance min");
        folder.add(c, "turnRate", 10, 720, 5).name("rotation max (°/s)");
        folder.add(c, "distanceResponse", 0.5, 30, 0.5).name("suivi distance");
        folder.add(c, "litMinPower", 0, 1, 0.01).name("puissance min « éclairé »");
        folder.add(c.keyboard, "turnSpeed", 10, 360, 5).name("flèches : pivot (°/s)");
        folder.add(c.keyboard, "focusSpeed", 1, 100, 1).name("flèches : distance (m/s)");
        folder.add(c.flicker, "speed", 1, 60, 1).name("vacillement : vitesse");
        folder.add(c.flicker, "amount", 0, 1, 0.05).name("vacillement : force");

        const beam = folder.addFolder("Cône visible");
        beam.addColor(c.beam, "color").name("couleur").onChange(apply);
        beam.add(c.beam, "intensity", 0, 2, 0.01).name("intensité").onChange(apply);
        beam.add(c.beam, "lengthFalloff", 0.1, 6, 0.05).name("baisse longueur").onChange(apply);
        beam.add(c.beam, "edgeFalloff", 0.1, 8, 0.05).name("baisse bords").onChange(apply);
        beam.add(c.beam, "fog").name("brouillard").onChange(apply);
        beam.add(this.beam, "visible").name("visible");

        const shadows = folder.addFolder("Ombres");
        shadows.add(c, "shadows").name("actives").onChange(apply);
        shadows.add(c, "shadowMapSize", [512, 1024, 2048]).name("taille").onChange(apply);
        shadows.add(c, "shadowBias", -0.01, 0.01, 0.0001).name("bias").onChange(apply);
        shadows.add(c, "shadowNormalBias", 0, 0.5, 0.005).name("normal bias").onChange(apply);
    }

    update() {
        const { boat, alpha, searchlight } = this.experience;
        const c = config.lamp;
        const dt = Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);

        // Visée depuis le pivot du projecteur sur le toit (suit la flottaison)
        const heading = boat.lerpHeading(alpha);
        const trawler = this.boatView.trawler;
        trawler.pivot.getWorldPosition(this.mount);
        const lampX = this.mount.x;
        const lampZ = this.mount.z;

        // Avant le premier pas (écran titre, relance) : droit devant, à mi-portée
        const angle = searchlight.ready ? searchlight.lerpAngle(alpha) : heading;
        const distance = searchlight.ready ? searchlight.lerpDistance(alpha) : c.range * 0.5;
        const range = searchlight.range; // raccourcie dans le mur de brume
        const maxRelative = c.maxAngleFromHeading * DEG;
        const current = Math.min(maxRelative, Math.max(-maxRelative, wrapAngle(angle - heading)));

        this.target.position.set(lampX + Math.sin(angle) * distance, 0, lampZ + Math.cos(angle) * distance);

        const coneRad = searchlight.coneAngleAt(distance) * DEG;
        this.light.angle = coneRad;

        // Puissance : charge de la dynamo, qui vacille quand elle devient faible
        this.flickerTime += dt;
        const base = searchlight.power;
        const t = this.flickerTime * c.flicker.speed;
        const wobble = 0.5 + 0.5 * Math.sin(t) * Math.sin(t * 0.37 + 1.3);
        this.power = base * (1 - c.flicker.amount * (1 - base) * wobble);
        this.light.intensity = c.intensity * this.power;
        this.light.distance = range;
        this.beamMaterial.uniforms.uIntensity.value = c.beam.intensity * this.power;
        trawler.lensMaterial.color.copy(this.lensColor).multiplyScalar(0.08 + 0.92 * this.power);

        // Projecteur : la fourche tourne autour de son axe, le corps vise la cible ;
        // la lumière part de la vitre
        trawler.pivot.rotation.y = current;
        trawler.head.lookAt(this.target.position);
        trawler.lens.getWorldPosition(this.light.position);

        // Cône visible : même angle et même portée que la lumière, pointé vers la cible
        const radius = Math.tan(coneRad) * range;
        this.beam.position.copy(this.light.position);
        this.beam.scale.set(radius, radius, range);
        this.beam.lookAt(this.target.position);

        // Le faisceau creuse le brouillard (vu de dessus), d'autant moins qu'il faiblit
        const fog = this.noisyFog.uniforms;
        fog.uFogBeamPos.value.set(lampX, lampZ);
        fog.uFogBeamDir.value.set(Math.sin(angle), Math.cos(angle));
        fog.uFogBeamCos.value = Math.cos(coneRad);
        fog.uFogBeamLength.value = range * config.atmosphere.beamClear.lengthFactor;
        fog.uFogBeamPower.value = this.beam.visible ? this.power : 0;
    }
}
