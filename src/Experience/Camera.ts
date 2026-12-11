import * as THREE from "three";
import Experience from "./Experience";
import config from "./config";

export default class Camera {
    experience: Experience;
    sizes: Experience["sizes"];
    scene: THREE.Scene;
    instance!: THREE.PerspectiveCamera;

    // Position et cap lissés du point suivi
    followX = 0;
    followZ = 0;
    followHeading = 0;

    constructor() {
        this.experience = Experience.instance;
        this.sizes = this.experience.sizes;
        this.scene = this.experience.scene;

        this.setInstance();
        this.setDebug();
    }

    setInstance() {
        this.instance = new THREE.PerspectiveCamera(
            35,
            this.sizes.width / this.sizes.height,
            0.1,
            config.camera.far,
        );
        this.scene.add(this.instance);

        // Départ : caméra directement derrière le bateau, sans transition
        const boat = this.experience.boat;
        this.followX = boat.x;
        this.followZ = boat.z;
        this.followHeading = boat.heading;
        this.place();
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const folder = debug.gui.addFolder("Camera");
        folder.add(config.camera, "distance", 3, 40, 0.5).name("distance");
        folder.add(config.camera, "height", 1, 30, 0.5).name("hauteur");
        folder.add(config.camera, "lookAhead", 0, 30, 0.5).name("regard devant");
        folder.add(config.camera, "positionSmoothing", 0.5, 30, 0.5).name("suivi position");
        folder.add(config.camera, "headingSmoothing", 0.5, 30, 0.5).name("suivi cap");
        folder.add(config.camera, "wallMargin", -5, 10, 0.1).name("marge falaises (m)");
        folder
            .add(config.camera, "far", 100, 3000, 10)
            .onChange(() => {
                this.instance.far = config.camera.far;
                this.instance.updateProjectionMatrix();
            });
    }

    // Relance de partie : caméra replacée derrière le bateau, sans transition
    reset() {
        const boat = this.experience.boat;
        this.followX = boat.x;
        this.followZ = boat.z;
        this.followHeading = boat.heading;
        this.place();
    }

    // Pose la caméra derrière et au-dessus du point suivi
    place() {
        const c = config.camera;
        const fx = Math.sin(this.followHeading);
        const fz = Math.cos(this.followHeading);
        // Bateau le long d'un mur et cap vers l'intérieur : la caméra ne rentre pas dans la falaise
        const limit = config.level.width / 2 + config.cliffs.offset - c.wallMargin;
        const x = THREE.MathUtils.clamp(this.followX - fx * c.distance, -limit, limit);
        this.instance.position.set(x, c.height, this.followZ - fz * c.distance);
        this.instance.lookAt(this.followX + fx * c.lookAhead, 0, this.followZ + fz * c.lookAhead);
    }

    update() {
        const { boat, alpha } = this.experience;
        const c = config.camera;
        const dt = Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);

        const kPosition = 1 - Math.exp(-c.positionSmoothing * dt);
        const kHeading = 1 - Math.exp(-c.headingSmoothing * dt);
        this.followX += (boat.lerpX(alpha) - this.followX) * kPosition;
        this.followZ += (boat.lerpZ(alpha) - this.followZ) * kPosition;
        this.followHeading += (boat.lerpHeading(alpha) - this.followHeading) * kHeading;
        this.place();
        this.shake();
    }

    // Choc et défaite : tremblement court qui s'amortit (somme de sinus, sans aléatoire)
    shake() {
        const { game, alpha } = this.experience;
        const lost = game.state === "lost";
        const duration = lost ? config.game.shakeDuration : config.hull.shakeDuration;
        const amplitude = lost ? config.game.shakeAmplitude : config.hull.shakeAmplitude;
        const t = (lost ? game.stateTime : game.hitTime) + alpha * config.loop.step;
        if (t >= duration) return;

        const c = config.game;
        const fade = 1 - t / duration;
        const a = amplitude * fade * fade;
        const w = c.shakeFrequency * Math.PI * 2 * t;
        this.instance.position.x += a * Math.sin(w);
        this.instance.position.y += a * 0.6 * Math.sin(w * 1.7 + 1.3);
        this.instance.position.z += a * 0.4 * Math.sin(w * 1.3 + 2.1);
    }

    resize() {
        this.instance.aspect = this.sizes.width / this.sizes.height;
        this.instance.updateProjectionMatrix();
    }
}
