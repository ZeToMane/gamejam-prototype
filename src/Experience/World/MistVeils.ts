import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import NoiseTexture from "./NoiseTexture";

const MATERIAL_COUNT = 4; // la rotation d'un sprite est portée par son matériau

// Voiles de brume : sprites translucides qui dérivent au ras de l'eau autour du bateau,
// surtout devant lui. Un voile trop loin ou passé derrière est replacé devant.
// Pool fixe, aucun objet créé pendant la partie. Aléatoire purement visuel (hors Sim/).
export default class MistVeils {
    experience: Experience;
    scene: THREE.Scene;
    texture!: THREE.Texture;
    materials: THREE.SpriteMaterial[] = [];
    sprites: THREE.Sprite[] = [];
    speeds!: Float32Array;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;

        this.setSprites();
        this.applySettings();
        this.setDebug();
    }

    setSprites() {
        const c = config.veils;
        this.texture = NoiseTexture.create("puff", 128, 8);
        for (let i = 0; i < MATERIAL_COUNT; i++) {
            this.materials.push(
                new THREE.SpriteMaterial({
                    map: this.texture,
                    transparent: true,
                    depthWrite: false,
                    rotation: (i / MATERIAL_COUNT) * Math.PI * 2,
                }),
            );
            // Brouillard three simple : le bruit sur ces grands sprites superposés coûtait ~14 ms par image
            this.materials[i].userData.plainFog = true;
        }
        this.speeds = new Float32Array(c.count);
        for (let i = 0; i < c.count; i++) {
            const sprite = new THREE.Sprite(this.materials[i % MATERIAL_COUNT]);
            sprite.position.set(1e5, 0, 0); // hors champ : replacé à la première frame
            this.scene.add(sprite);
            this.sprites.push(sprite);
            this.speeds[i] = 0.3 + Math.random() * 0.8;
        }
    }

    applySettings() {
        const c = config.veils;
        for (const material of this.materials) {
            material.color.set(c.color);
            material.opacity = c.opacity;
        }
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.veils;
        const apply = () => this.applySettings();
        const folder = debug.gui.addFolder("Voiles de brume");
        folder.addColor(c, "color").name("couleur").onChange(apply);
        folder.add(c, "opacity", 0, 1, 0.01).name("opacité").onChange(apply);
        folder.add(c, "minSize", 1, 80, 0.5).name("taille min");
        folder.add(c, "maxSize", 1, 80, 0.5).name("taille max");
        folder.add(c, "ahead", 0, 60, 0.5).name("centre devant (m)");
        folder.add(c, "minRadius", 0, 60, 0.5).name("rayon min");
        folder.add(c, "maxRadius", 1, 100, 0.5).name("rayon max");
        folder.add(c, "recycleDistance", 10, 150, 1).name("distance de recyclage");
        folder.add(c, "behind", 0, 40, 0.5).name("recyclage derrière (m)");
        folder.add(c, "drift", 0, 3, 0.05).name("dérive (m/s)");
    }

    update() {
        const { boat, alpha } = this.experience;
        const c = config.veils;
        const dt = Math.min(this.experience.time.delta / 1000, config.loop.maxFrameTime);
        const x = boat.lerpX(alpha);
        const z = boat.lerpZ(alpha);
        const heading = boat.lerpHeading(alpha);
        const forwardX = Math.sin(heading);
        const forwardZ = Math.cos(heading);

        for (let i = 0; i < this.sprites.length; i++) {
            const sprite = this.sprites[i];
            const dx = sprite.position.x - x;
            const dz = sprite.position.z - z;
            const far = dx * dx + dz * dz > c.recycleDistance * c.recycleDistance;
            const behind = dx * forwardX + dz * forwardZ < -c.behind;
            if (far || behind) {
                const angle = Math.random() * Math.PI * 2;
                const radius = c.minRadius + Math.random() * (c.maxRadius - c.minRadius);
                sprite.position.set(
                    x + forwardX * c.ahead + Math.cos(angle) * radius,
                    c.minHeight + Math.random() * (c.maxHeight - c.minHeight),
                    z + forwardZ * c.ahead + Math.sin(angle) * radius,
                );
                sprite.scale.setScalar(c.minSize + Math.random() * (c.maxSize - c.minSize));
            }
            sprite.position.x += this.speeds[i] * c.drift * dt;
        }
    }
}
