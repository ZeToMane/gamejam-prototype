import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type BoatView from "./BoatView";
import BeamMaterial from "./BeamMaterial";
import type NoisyFog from "./NoisyFog";

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

// Ramène un angle dans [-π, π]
function wrapAngle(a: number) {
    return a - TWO_PI * Math.round(a / TWO_PI);
}

// Lampe du bateau, orientée par l'éclaireur. Purement visuelle : la simulation ne la connaît
// pas, elle lit seulement la charge de la dynamo.
// Visée à la souris : rayon caméra → curseur, intersecté avec le plan y = 0. Visée aux flèches :
// angle par rapport au cap (←→) et distance (↑↓) qui avancent à vitesse fixe. La dernière
// entrée utilisée l'emporte. La cible est ensuite limitée en angle par rapport au cap et en
// distance, puis la direction réelle rattrape la direction visée avec une vitesse de rotation
// max (angles mesurés comme le cap : 0 = +Z, croissant vers +X).
// Mise au point : plus la cible est loin, plus le cône est étroit.
export default class Lamp {
    experience: Experience;
    scene: THREE.Scene;
    boatView: BoatView;
    noisyFog: NoisyFog;
    light!: THREE.SpotLight;
    target!: THREE.Object3D;
    beam!: THREE.Mesh;
    beamMaterial!: BeamMaterial;

    // Visée (réutilisés à chaque frame)
    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    hit = new THREE.Vector3();
    mount = new THREE.Vector3(); // pivot du projecteur, en coordonnées monde

    // Source de la visée : dernière entrée utilisée
    mode: "mouse" | "keyboard" = "mouse";
    lastMoveCount = 0;
    keyRelative = 0; // visée aux flèches : angle par rapport au cap (rad)
    keyDistance = 0; // visée aux flèches : distance (m)

    // Puissance (dynamo × vacillement) et couleur de la vitre, réutilisées
    power = 1;
    lensColor = new THREE.Color();
    flickerTime = 0;

    // Direction réelle de la lampe, en coordonnées monde
    angle = 0; // rad, même convention que le cap
    distance = 0; // m, distance horizontale entre la lampe et la cible
    ready = false; // premier calcul : pas d'inertie

    // Lecture debug
    aimAngleFromHeading = 0; // degrés
    aimDistance = 0;
    coneAngle = 0; // demi-angle courant (degrés)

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
        const apply = () => this.applySettings();
        const folder = debug.gui.addFolder("Lampe");
        folder.add(this, "aimAngleFromHeading").name("angle / cap (°)").listen().disable();
        folder.add(this, "aimDistance").name("distance visée").listen().disable();
        folder.add(this, "coneAngle").name("demi-angle courant (°)").listen().disable();
        folder.add(this, "mode").name("visée").listen().disable();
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

    reset() {
        this.ready = false;
        this.mode = "mouse";
    }

    update() {
        const { boat, alpha, mouse, inputState, dynamo } = this.experience;
        const c = config.lamp;
        const dt = Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);

        // Visée depuis le pivot du projecteur sur le toit (suit la flottaison)
        const heading = boat.lerpHeading(alpha);
        const trawler = this.boatView.trawler;
        trawler.pivot.getWorldPosition(this.mount);
        const lampX = this.mount.x;
        const lampZ = this.mount.z;
        const maxRelative = c.maxAngleFromHeading * DEG;

        // Source de la visée : la dernière entrée utilisée l'emporte
        if (mouse.moveCount !== this.lastMoveCount) {
            this.lastMoveCount = mouse.moveCount;
            this.mode = "mouse";
        }
        if (inputState.lampTurn !== 0 || inputState.lampFocus !== 0) {
            if (this.mode !== "keyboard") {
                // On repart de la direction actuelle de la lampe
                this.keyRelative = this.ready ? wrapAngle(this.angle - heading) : 0;
                this.keyDistance = this.ready ? this.distance : c.range * 0.5;
            }
            this.mode = "keyboard";
        }

        let aimAngle: number;
        let aimDistance: number;
        if (this.mode === "keyboard") {
            // Flèches : pivot et distance à vitesse fixe, par rapport au cap
            const k = c.keyboard;
            this.keyRelative += inputState.lampTurn * k.turnSpeed * DEG * dt;
            this.keyRelative = Math.min(maxRelative, Math.max(-maxRelative, this.keyRelative));
            this.keyDistance += inputState.lampFocus * k.focusSpeed * dt;
            this.keyDistance = Math.min(c.range, Math.max(c.minTargetDistance, this.keyDistance));
            aimAngle = heading + this.keyRelative;
            aimDistance = this.keyDistance;
        } else {
            // Souris : rayon caméra → curseur, intersection directe avec le plan y = 0
            this.pointer.set(mouse.x, mouse.y);
            this.raycaster.setFromCamera(this.pointer, this.experience.camera.instance);
            const ray = this.raycaster.ray;
            if (ray.intersectPlane(this.plane, this.hit)) {
                const dx = this.hit.x - lampX;
                const dz = this.hit.z - lampZ;
                aimAngle = Math.atan2(dx, dz);
                aimDistance = Math.sqrt(dx * dx + dz * dz);
            } else {
                // Curseur au-dessus de l'horizon : on vise au loin dans la direction du rayon
                aimAngle = Math.atan2(ray.direction.x, ray.direction.z);
                aimDistance = c.range;
            }
        }

        // Limites : angle par rapport au cap, puis distance
        const relative = Math.min(maxRelative, Math.max(-maxRelative, wrapAngle(aimAngle - heading)));
        aimAngle = heading + relative;
        aimDistance = Math.min(c.range, Math.max(c.minTargetDistance, aimDistance));
        this.aimAngleFromHeading = relative / DEG;
        this.aimDistance = aimDistance;

        // Inertie : rotation à vitesse max vers la direction visée, distance amortie
        if (!this.ready) {
            this.angle = aimAngle;
            this.distance = aimDistance;
            this.ready = true;
        } else {
            const maxTurn = c.turnRate * DEG * dt;
            const delta = wrapAngle(aimAngle - this.angle);
            this.angle += Math.min(maxTurn, Math.max(-maxTurn, delta));
            this.distance += (aimDistance - this.distance) * (1 - Math.exp(-c.distanceResponse * dt));
        }

        // Le bateau peut tourner plus vite que la lampe : on la garde dans le débattement
        const current = Math.min(maxRelative, Math.max(-maxRelative, wrapAngle(this.angle - heading)));
        this.angle = heading + current;

        this.target.position.set(
            lampX + Math.sin(this.angle) * this.distance,
            0,
            lampZ + Math.cos(this.angle) * this.distance,
        );

        // Mise au point : cible loin → cône étroit, cible près → cône large
        const span = c.range - c.minTargetDistance;
        const focus = span > 0 ? Math.min(1, Math.max(0, (this.distance - c.minTargetDistance) / span)) : 1;
        this.coneAngle = c.angleWide + (c.angleNarrow - c.angleWide) * focus;
        const coneRad = this.coneAngle * DEG;
        this.light.angle = coneRad;

        // Puissance : charge de la dynamo, qui vacille quand elle devient faible
        this.flickerTime += dt;
        const base = dynamo.power();
        const t = this.flickerTime * c.flicker.speed;
        const wobble = 0.5 + 0.5 * Math.sin(t) * Math.sin(t * 0.37 + 1.3);
        this.power = base * (1 - c.flicker.amount * (1 - base) * wobble);
        this.light.intensity = c.intensity * this.power;
        this.beamMaterial.uniforms.uIntensity.value = c.beam.intensity * this.power;
        trawler.lensMaterial.color.copy(this.lensColor).multiplyScalar(0.08 + 0.92 * this.power);

        // Projecteur : la fourche tourne autour de son axe, le corps vise la cible ;
        // la lumière part de la vitre
        trawler.pivot.rotation.y = current;
        trawler.head.lookAt(this.target.position);
        trawler.lens.getWorldPosition(this.light.position);

        // Cône visible : même angle et même portée que la lumière, pointé vers la cible
        const radius = Math.tan(coneRad) * c.range;
        this.beam.position.copy(this.light.position);
        this.beam.scale.set(radius, radius, c.range);
        this.beam.lookAt(this.target.position);

        // Le faisceau creuse le brouillard (vu de dessus), d'autant moins qu'il faiblit
        const fog = this.noisyFog.uniforms;
        fog.uFogBeamPos.value.set(lampX, lampZ);
        fog.uFogBeamDir.value.set(Math.sin(this.angle), Math.cos(this.angle));
        fog.uFogBeamCos.value = Math.cos(coneRad);
        fog.uFogBeamLength.value = c.range * config.atmosphere.beamClear.lengthFactor;
        fog.uFogBeamPower.value = this.beam.visible ? this.power : 0;
    }
}
