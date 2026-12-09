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
    mesh!: THREE.Mesh;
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
        this.setDebug();
    }

    setMesh() {
        this.mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1), // mis à l'échelle dans update()
            new THREE.MeshStandardMaterial({ color: "#d8dde6", roughness: 0.6 }),
        );
        this.mesh.rotation.order = "YXZ"; // cap d'abord, puis inclinaison dans le repère du bateau
        this.mesh.castShadow = true; // utile seulement si config.lamp.shadows
        this.scene.add(this.mesh);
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
        folder.add(c, "maxSpeedBackwardRatio", 0, 1, 0.05).name("ratio arrière");
        folder.add(c, "acceleration", 0.5, 20, 0.5).name("accélération");
        folder.add(c, "brakeAcceleration", 0.5, 30, 0.5).name("freinage");
        folder.add(c, "drag", 0, 3, 0.05).name("frottement");
        folder.add(c, "turnRate", 10, 180, 1).name("rotation max (°/s)");
        folder.add(c, "turnSpeedRef", 0.5, 10, 0.5).name("vitesse barre pleine");
        folder.add(c, "turnResponse", 0.5, 20, 0.5).name("réactivité barre");
        folder.add(c, "driftGrip", 0.2, 10, 0.1).name("adhérence (dérive)");
        folder.add(c, "rollPerAngularSpeed", -0.5, 0.5, 0.01).name("roulis");
        folder.add(c, "rollResponse", 1, 30, 0.5).name("lissage roulis");
        folder.add(c.size, "x", 0.2, 4, 0.1).name("largeur");
        folder.add(c.size, "y", 0.2, 3, 0.1).name("hauteur");
        folder.add(c.size, "z", 0.5, 8, 0.1).name("longueur");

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

        this.mesh.scale.set(c.size.x, c.size.y, c.size.z);
        this.mesh.position.set(x, this.floatY + c.size.y / 2 - c.float.draft, z);
        this.mesh.rotation.set(this.floatPitch, heading, this.roll + this.floatRoll);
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
