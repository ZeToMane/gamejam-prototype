import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import Rng from "../Sim/Rng";
import Foam from "./Foam";
import type RocksView from "./RocksView";
import type Waves from "./Waves";

// Falaises de basalte le long des murs invisibles (gauche et droite), du départ jusqu'au-delà
// du phare. Purement visuelles et fixes : posées une fois au démarrage, avec les variantes
// de colonnes et le matériau des rochers, plus de l'écume à leur pied.
// Leur face intérieure est juste derrière le mur : le bateau repoussé semble les frôler.
export default class Cliffs {
    experience: Experience;
    scene: THREE.Scene;
    rocksView: RocksView;
    meshes: THREE.InstancedMesh[] = [];
    foam: Foam;
    count: number;

    private dummy = new THREE.Object3D();

    constructor(waves: Waves, rocksView: RocksView) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.rocksView = rocksView;

        const c = config.cliffs;
        const span = config.level.length + c.before + c.after;
        this.count = 2 * Math.ceil(span / c.spacing);
        this.foam = new Foam(waves, this.count);

        this.setMeshes();
        this.setDebug();
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.cliffs;
        const rebuild = () => this.setMeshes();
        const folder = debug.gui.addFolder("Falaises");
        folder.add(c, "offset", -2, 5, 0.05).name("recul derrière le mur (m)").onFinishChange(rebuild);
        folder.add(c, "minSize", 1, 15, 0.1).name("largeur min (m)").onFinishChange(rebuild);
        folder.add(c, "maxSize", 1, 15, 0.1).name("largeur max (m)").onFinishChange(rebuild);
        folder.add(c, "minHeight", 1, 40, 0.5).name("hauteur min (m)").onFinishChange(rebuild);
        folder.add(c, "maxHeight", 1, 40, 0.5).name("hauteur max (m)").onFinishChange(rebuild);
        folder.add(c, "depthJitter", 0, 6, 0.1).name("recul aléatoire (m)").onFinishChange(rebuild);
        folder.add(c, "seed", 0, 1000, 1).name("seed").onFinishChange(rebuild);
    }

    // (Re)pose les groupes de colonnes. Le nombre de groupes est fixé à la construction.
    setMeshes() {
        for (const mesh of this.meshes) this.scene.remove(mesh);
        this.meshes = [];
        for (const geometry of this.rocksView.geometries) {
            const mesh = new THREE.InstancedMesh(geometry, this.rocksView.material, this.count);
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            this.meshes.push(mesh);
        }

        const c = config.cliffs;
        const rng = new Rng(c.seed);
        const half = config.level.width / 2;
        const perSide = this.count / 2;
        const variants = this.meshes.length;
        const d = this.dummy;

        for (let i = 0; i < this.count; i++) {
            const side = i < perSide ? -1 : 1;
            const size = rng.range(c.minSize, c.maxSize);
            const z = -c.before + (i % perSide) * c.spacing + rng.range(0, c.spacing);
            const x = side * (half + c.offset + size / 2 + rng.range(0, c.depthJitter));
            const height = rng.range(c.minHeight, c.maxHeight);
            const variant = Math.min(variants - 1, Math.floor(rng.next() * variants));

            d.position.set(x, -config.rocks.sink, z);
            d.rotation.set(0, rng.range(0, Math.PI * 2), 0);
            d.scale.set(size, height, size);
            d.updateMatrix();
            const mesh = this.meshes[variant];
            mesh.setMatrixAt(mesh.count++, d.matrix);

            this.foam.setRing(i, x, z, size / 2);
        }
        for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
        this.foam.setCount(this.count);
    }
}
