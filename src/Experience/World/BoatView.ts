import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type Waves from "./Waves";
import Trawler from "./Trawler";

// Chalutier (World/Trawler) qui suit le bateau de la simulation (lecture seule).
// Flottaison purement visuelle : la hauteur de l'eau est lue en 4 points sous la coque
// (proue, poupe, bâbord, tribord) avec le jumeau CPU de la fonction de vague.
export default class BoatView {
    experience: Experience;
    scene: THREE.Scene;
    waves: Waves;
    group!: THREE.Group; // position + cap + inclinaison
    trawler!: Trawler; // modèle, projecteur compris (orienté par Lamp)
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

        this.trawler = new Trawler(this.group);
    }

    // Petite lumière de pont (les feux de navigation sont dans Trawler)
    setLights() {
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
        const rebuild = () => this.trawler.build();
        const colors = () => this.trawler.applyMaterials();
        folder.add(c.size, "x", 0.2, 4, 0.1).name("largeur").onFinishChange(rebuild);
        folder.add(c.size, "y", 0.2, 3, 0.1).name("hauteur").onFinishChange(rebuild);
        folder.add(c.size, "z", 0.5, 8, 0.1).name("longueur").onFinishChange(rebuild);

        const m = c.model;
        const model = folder.addFolder("Chalutier").close();
        model.addColor(m, "hullColor").name("coque").onChange(colors);
        model.addColor(m, "deckColor").name("pont").onChange(colors);
        model.addColor(m, "cabinColor").name("cabine").onChange(colors);
        model.addColor(m, "trimColor").name("métal").onChange(colors);
        model.addColor(m, "windowColor").name("fenêtres").onChange(colors);
        model.add(m.hull, "bowLength", 0.1, 0.6, 0.01).name("coque : proue").onFinishChange(rebuild);
        model.add(m.hull, "sternWidth", 0.3, 1, 0.01).name("coque : poupe").onFinishChange(rebuild);
        model.add(m.hull, "bottomWidth", 0.1, 1, 0.01).name("coque : largeur fond").onFinishChange(rebuild);
        model.add(m.hull, "bottomLength", 0.5, 1, 0.01).name("coque : longueur fond").onFinishChange(rebuild);
        model.add(m.hull, "sheer", 0, 0.6, 0.01).name("coque : tonture").onFinishChange(rebuild);
        model.add(m.cabin, "width", 0.2, 1.2, 0.01).name("cabine : largeur").onFinishChange(rebuild);
        model.add(m.cabin, "length", 0.2, 2, 0.01).name("cabine : longueur").onFinishChange(rebuild);
        model.add(m.cabin, "height", 0.2, 1.2, 0.01).name("cabine : hauteur").onFinishChange(rebuild);
        model.add(m.cabin, "offset", -1, 1, 0.01).name("cabine : position").onFinishChange(rebuild);
        model.add(m.chimney, "height", 0.1, 1, 0.01).name("cheminée : hauteur").onFinishChange(rebuild);
        model.add(m.chimney, "offset", -0.6, 0.6, 0.01).name("cheminée : position").onFinishChange(rebuild);
        model.add(m.mast, "height", 0.5, 3, 0.05).name("mât : hauteur").onFinishChange(rebuild);
        model.add(m.mast, "offset", -1.5, 1.5, 0.01).name("mât : position").onFinishChange(rebuild);
        model.add(m.searchlight, "offset", -0.5, 0.5, 0.01).name("projecteur : position").onFinishChange(rebuild);
        model.add(m.searchlight, "baseHeight", 0, 0.5, 0.01).name("projecteur : socle").onFinishChange(rebuild);
        model.add(m.searchlight, "radius", 0.05, 0.3, 0.01).name("projecteur : rayon").onFinishChange(rebuild);
        model.add(m.searchlight, "length", 0.1, 0.6, 0.01).name("projecteur : longueur").onFinishChange(rebuild);

        const lights = folder.addFolder("Feux");
        lights.add(c.lights, "size", 0.02, 0.5, 0.01).name("taille").onFinishChange(rebuild);
        lights.add(c.lights, "height", 0, 1, 0.01).name("hauteur (poupe)").onFinishChange(rebuild);
        const glow = () => this.applyGlow();
        lights.addColor(c.lights, "glowColor").name("lumière : couleur").onChange(glow);
        lights.add(c.lights, "glowIntensity", 0, 30, 0.1).name("lumière : intensité").onChange(glow);
        lights.add(c.lights, "glowDistance", 1, 30, 0.5).name("lumière : portée").onChange(glow);
        lights.add(c.lights, "glowDecay", 0, 2, 0.05).name("lumière : atténuation").onChange(glow);
        lights.add(c.lights, "glowHeight", 0, 4, 0.05).name("lumière : hauteur").onChange(glow);
        lights.addColor(c.lights, "hullEmissive").name("lueur coque").onChange(colors);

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

        this.group.position.set(x, this.floatY - c.float.draft, z);
        this.group.rotation.set(this.floatPitch, heading, this.roll + this.floatRoll);

        // Invincibilité après un choc : le modèle clignote (les lumières restent, pas de recompilation)
        const invincible = this.experience.game.invincible;
        this.trawler.model.visible =
            invincible <= 0 || Math.sin(invincible * config.hull.blinkFrequency * Math.PI * 2) >= 0;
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
