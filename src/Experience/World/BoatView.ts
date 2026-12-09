import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";

// Pavé clair qui suit le bateau de la simulation (lecture seule).
export default class BoatView {
    experience: Experience;
    scene: THREE.Scene;
    mesh!: THREE.Mesh;
    roll = 0;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;

        this.setMesh();
        this.setDebug();
    }

    setMesh() {
        this.mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1), // mis à l'échelle dans update()
            new THREE.MeshStandardMaterial({ color: "#d8dde6", roughness: 0.6 }),
        );
        this.mesh.rotation.order = "YXZ"; // cap d'abord, puis inclinaison dans le repère du bateau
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
    }

    update() {
        const { boat, alpha } = this.experience;
        const c = config.boat;
        const dt = Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);

        // Inclinaison latérale (vers l'extérieur du virage), lissée
        const targetRoll = -boat.angularVelocity * c.rollPerAngularSpeed;
        this.roll += (targetRoll - this.roll) * (1 - Math.exp(-c.rollResponse * dt));

        this.mesh.scale.set(c.size.x, c.size.y, c.size.z);
        this.mesh.position.set(boat.lerpX(alpha), c.size.y / 2, boat.lerpZ(alpha));
        this.mesh.rotation.set(0, boat.lerpHeading(alpha), this.roll);
    }
}
