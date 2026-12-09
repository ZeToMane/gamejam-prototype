import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";

// Un seul InstancedMesh de cubes, un par rocher actif de la simulation (lecture seule).
export default class RocksView {
    experience: Experience;
    scene: THREE.Scene;
    mesh!: THREE.InstancedMesh;
    version = -1;

    private dummy = new THREE.Object3D();

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.setMesh();
        this.setDebug();
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const folder = debug.gui.addFolder("Rochers");
        const material = this.mesh.material as THREE.MeshStandardMaterial;
        folder.addColor(config.rocks, "color").name("couleur").onChange(() => material.color.set(config.rocks.color));
        folder.add(config.rocks, "roughness", 0, 1, 0.01).name("rugosité").onChange(() => (material.roughness = config.rocks.roughness));
        folder.add(config.rocks, "sink", 0, 2, 0.05).name("enfoncement (m)").onChange(() => (this.version = -1));
    }

    setMesh() {
        this.mesh = new THREE.InstancedMesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial({ color: config.rocks.color, roughness: config.rocks.roughness }),
            config.rocks.maxActive,
        );
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = true; // utile seulement si config.lamp.shadows
        this.mesh.receiveShadow = true;
        this.scene.add(this.mesh);
    }

    update() {
        const collision = this.experience.collision;
        if (collision.rocksVersion === this.version) return;
        this.version = collision.rocksVersion;

        const d = this.dummy;
        for (let i = 0; i < collision.rockCount; i++) {
            const size = collision.rockSize[i];
            d.position.set(collision.rockX[i], size / 2 - config.rocks.sink, collision.rockZ[i]);
            d.rotation.set(0, collision.rockRotation[i], 0);
            d.scale.set(size, size, size);
            d.updateMatrix();
            this.mesh.setMatrixAt(i, d.matrix);
        }
        this.mesh.count = collision.rockCount;
        this.mesh.instanceMatrix.needsUpdate = true;
    }
}
