import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type Waves from "./Waves";

// Pavé clair qui suit le bateau de la simulation (lecture seule).
// Flottaison purement visuelle : la hauteur de l'eau est lue en 4 points sous la coque
// (proue, poupe, bâbord, tribord) avec le jumeau CPU de la fonction de vague.
export default class BoatView {
    experience: Experience;
    scene: THREE.Scene;
    waves: Waves;
    group!: THREE.Group; // position + cap + inclinaison
    mesh!: THREE.Mesh; // coque, mise à l'échelle
    hullMaterial!: THREE.MeshStandardMaterial;
    portLight!: THREE.Mesh;
    starboardLight!: THREE.Mesh;
    sternLight!: THREE.Mesh;
    glow!: THREE.PointLight;
    roll = 0; // inclinaison due aux virages

    // Flottaison, lissée
    floatY = 0;
    floatPitch = 0;
    floatRoll = 0;
    floatReady = false; // premier calcul : pas de lissage

    constructor(waves: Waves) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.waves = waves;

        this.setMesh();
        this.setLights();
        this.setDebug();
    }

    setMesh() {
        this.group = new THREE.Group();
        this.group.rotation.order = "YXZ"; // cap d'abord, puis inclinaison dans le repère du bateau
        this.scene.add(this.group);

        this.hullMaterial = new THREE.MeshStandardMaterial({
            color: "#d8dde6",
            roughness: 0.6,
            emissive: config.boat.lights.hullEmissive,
        });
        this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.hullMaterial); // mis à l'échelle dans update()
        this.mesh.castShadow = true; // utile seulement si config.lamp.shadows
        this.group.add(this.mesh);
    }

    // Feux de navigation : rouge à bâbord (+X local), vert à tribord, blanc à la poupe
    setLights() {
        const c = config.boat.lights;
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const light = (color: string) => {
            const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, fog: false }));
            this.group.add(mesh);
            return mesh;
        };
        this.portLight = light(c.port);
        this.starboardLight = light(c.starboard);
        this.sternLight = light(c.stern);

        this.glow = new THREE.PointLight();
        this.group.add(this.glow);
        this.applyGlow();
    }

    applyGlow() {
        const c = config.boat.lights;
        this.glow.color.set(c.glowColor);
        this.glow.intensity = c.glowIntensity;
        this.glow.distance = c.glowDistance;
        this.glow.decay = c.glowDecay;
        this.glow.position.y = c.glowHeight;
    }

    // Taille de la coque et position des feux (suivent les réglages de taille)
    placeParts() {
        const c = config.boat;
        const l = c.lights;
        const y = c.size.y + l.height; // le groupe est posé au bas de la coque
        this.mesh.scale.set(c.size.x, c.size.y, c.size.z);
        this.mesh.position.y = c.size.y / 2;
        this.portLight.position.set(c.size.x / 2, y, c.size.z * 0.2);
        this.starboardLight.position.set(-c.size.x / 2, y, c.size.z * 0.2);
        this.sternLight.position.set(0, y, -c.size.z / 2);
        this.portLight.scale.setScalar(l.size);
        this.starboardLight.scale.setScalar(l.size);
        this.sternLight.scale.setScalar(l.size);
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.boat;
        const folder = debug.gui.addFolder("Bateau");
        const state = folder.addFolder("État (lecture)");
        const boat = this.experience.boat;
        state.add(boat, "speed").name("vitesse cap").listen().disable();
        state.add(boat, "angularVelocity").name("vitesse angulaire").listen().disable();
        state.add(boat, "x").listen().disable();
        state.add(boat, "z").listen().disable();

        folder.add(c, "maxSpeedForward", 1, 30, 0.5).name("vitesse max avant");
        folder.add(c, "cruiseSpeed", 0.5, 10, 0.1).name("vitesse croisière");
        folder.add(c, "minSpeed", 0.1, 5, 0.1).name("vitesse mini (frein)");
        folder.add(c, "maxHeadingAngle", 20, 120, 1).name("cap max (°)");
        folder.add(c, "acceleration", 0.5, 20, 0.5).name("accélération");
        folder.add(c, "brakeAcceleration", 0.5, 30, 0.5).name("freinage");
        folder.add(c, "coastDeceleration", 0.1, 10, 0.1).name("retour croisière");
        folder.add(c, "turnRate", 10, 180, 1).name("rotation max (°/s)");
        folder.add(c, "turnSpeedRef", 0.5, 10, 0.5).name("vitesse barre pleine");
        folder.add(c, "turnResponse", 0.5, 20, 0.5).name("réactivité barre");
        folder.add(c, "driftGrip", 0.2, 10, 0.1).name("adhérence (dérive)");
        folder.add(c, "rollPerAngularSpeed", -0.5, 0.5, 0.01).name("roulis");
        folder.add(c, "rollResponse", 1, 30, 0.5).name("lissage roulis");
        folder.add(c.size, "x", 0.2, 4, 0.1).name("largeur");
        folder.add(c.size, "y", 0.2, 3, 0.1).name("hauteur");
        folder.add(c.size, "z", 0.5, 8, 0.1).name("longueur");

        const lights = folder.addFolder("Feux");
        lights.add(c.lights, "size", 0.02, 0.5, 0.01).name("taille");
        lights.add(c.lights, "height", 0, 1, 0.01).name("hauteur");
        const glow = () => this.applyGlow();
        lights.addColor(c.lights, "glowColor").name("lumière : couleur").onChange(glow);
        lights.add(c.lights, "glowIntensity", 0, 30, 0.1).name("lumière : intensité").onChange(glow);
        lights.add(c.lights, "glowDistance", 1, 30, 0.5).name("lumière : portée").onChange(glow);
        lights.add(c.lights, "glowDecay", 0, 2, 0.05).name("lumière : atténuation").onChange(glow);
        lights.add(c.lights, "glowHeight", 0, 4, 0.05).name("lumière : hauteur").onChange(glow);
        lights.addColor(c.lights, "hullEmissive").name("lueur coque").onChange(() => this.hullMaterial.emissive.set(c.lights.hullEmissive));

        const f = c.float;
        const float = debug.gui.addFolder("Flottaison");
        float.add(f, "draft", 0, 1, 0.01).name("tirant d'eau (m)");
        float.add(f, "sampleSpread", 0.1, 1.5, 0.05).name("écart des points");
        float.add(f, "tiltFactor", 0, 2, 0.05).name("part de la pente");
        float.add(f, "heightResponse", 1, 40, 0.5).name("suivi hauteur");
        float.add(f, "tiltResponse", 1, 40, 0.5).name("suivi inclinaison");
    }

    update() {
        const { boat, alpha } = this.experience;
        const c = config.boat;
        const dt = Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);

        // Inclinaison latérale (vers l'extérieur du virage), lissée
        const targetRoll = -boat.angularVelocity * c.rollPerAngularSpeed;
        this.roll += (targetRoll - this.roll) * (1 - Math.exp(-c.rollResponse * dt));

        const x = boat.lerpX(alpha);
        const z = boat.lerpZ(alpha);
        const heading = boat.lerpHeading(alpha);
        this.updateFloat(x, z, heading, dt);

        this.placeParts();
        this.group.position.set(x, this.floatY - c.float.draft, z);
        this.group.rotation.set(this.floatPitch, heading, this.roll + this.floatRoll);
    }

    reset() {
        this.roll = 0;
        this.floatReady = false;
    }

    // Hauteur, tangage et roulis à partir de l'eau sous la coque, avec amorti
    updateFloat(x: number, z: number, heading: number, dt: number) {
        const c = config.boat;
        const f = c.float;
        const halfLength = (c.size.z / 2) * f.sampleSpread;
        const halfWidth = (c.size.x / 2) * f.sampleSpread;

        // Cap 0 = +Z ; l'axe local +X du pavé pointe vers bâbord (gauche)
        const forwardX = Math.sin(heading);
        const forwardZ = Math.cos(heading);
        const leftX = forwardZ;
        const leftZ = -forwardX;

        const bow = this.waves.heightAt(x + forwardX * halfLength, z + forwardZ * halfLength);
        const stern = this.waves.heightAt(x - forwardX * halfLength, z - forwardZ * halfLength);
        const left = this.waves.heightAt(x + leftX * halfWidth, z + leftZ * halfWidth);
        const right = this.waves.heightAt(x - leftX * halfWidth, z - leftZ * halfWidth);

        const targetY = (bow + stern + left + right) / 4;
        // Rotation positive autour de X : la proue plonge, d'où le signe moins
        const targetPitch = -Math.atan2(bow - stern, 2 * halfLength) * f.tiltFactor;
        // Rotation positive autour de Z : le côté gauche monte
        const targetRoll = Math.atan2(left - right, 2 * halfWidth) * f.tiltFactor;

        if (!this.floatReady) {
            this.floatY = targetY;
            this.floatPitch = targetPitch;
            this.floatRoll = targetRoll;
            this.floatReady = true;
            return;
        }
        const kHeight = 1 - Math.exp(-f.heightResponse * dt);
        const kTilt = 1 - Math.exp(-f.tiltResponse * dt);
        this.floatY += (targetY - this.floatY) * kHeight;
        this.floatPitch += (targetPitch - this.floatPitch) * kTilt;
        this.floatRoll += (targetRoll - this.floatRoll) * kTilt;
    }
}
