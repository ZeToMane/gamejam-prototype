import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import BasaltGeometry from "./BasaltGeometry";
import Foam from "./Foam";
import type Waves from "./Waves";

// Hash visuel d'une position : la même roche garde la même variante et la même hauteur
// même quand le pool de la simulation la déplace dans un autre slot.
function positionHash(x: number, z: number, salt: number) {
    const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
    return s - Math.floor(s);
}

// Rochers actifs de la simulation (lecture seule), dessinés en colonnes de basalte :
// un InstancedMesh par variante de groupe de colonnes, slots libres cachés (count),
// plus un anneau d'écume par rocher. Les géométries et le matériau servent aussi aux falaises.
export default class RocksView {
    experience: Experience;
    scene: THREE.Scene;
    geometries: THREE.BufferGeometry[] = [];
    material!: THREE.MeshStandardMaterial;
    meshes: THREE.InstancedMesh[] = [];
    foam: Foam;
    version = -1;

    private counts!: Int32Array; // instances par variante, recalculées à chaque changement
    private dummy = new THREE.Object3D();

    constructor(waves: Waves) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.setMaterial();
        this.setMeshes();
        this.foam = new Foam(waves, config.rocks.maxActive);
        this.setDebug();
    }

    setMaterial() {
        this.material = new THREE.MeshStandardMaterial({
            color: config.rocks.color,
            roughness: config.rocks.roughness,
            flatShading: true, // facettes des prismes
            vertexColors: true, // teinte par colonne
        });
    }

    // (Re)construit les variantes de groupes de colonnes et leurs InstancedMesh
    setMeshes() {
        for (const mesh of this.meshes) this.scene.remove(mesh);
        for (const geometry of this.geometries) geometry.dispose();

        this.geometries = BasaltGeometry.createVariants();
        this.meshes = [];
        for (const geometry of this.geometries) {
            const mesh = new THREE.InstancedMesh(geometry, this.material, config.rocks.maxActive);
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.castShadow = true; // utile seulement si config.lamp.shadows
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            this.meshes.push(mesh);
        }
        this.counts = new Int32Array(this.meshes.length);
        this.version = -1;
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const r = config.rocks;
        const folder = debug.gui.addFolder("Rochers");
        folder.addColor(r, "color").name("couleur").onChange(() => this.material.color.set(r.color));
        folder.add(r, "roughness", 0, 1, 0.01).name("rugosité").onChange(() => (this.material.roughness = r.roughness));
        folder.add(r, "sink", 0, 2, 0.05).name("enfoncement (m)").onChange(() => (this.version = -1));

        // Les falaises réutilisent ces géométries : leur reconstruction passe par World
        const rebuild = () => this.experience.world.rebuildRocks();
        const c = r.columns;
        const columns = folder.addFolder("Colonnes de basalte");
        columns.add(c, "heightMin", 0.3, 4, 0.05).name("hauteur min (× côté)").onChange(() => (this.version = -1));
        columns.add(c, "heightMax", 0.3, 4, 0.05).name("hauteur max (× côté)").onChange(() => (this.version = -1));
        columns.add(c, "variants", 1, 12, 1).name("variantes").onFinishChange(rebuild);
        columns.add(c, "seed", 0, 1000, 1).name("seed des variantes").onFinishChange(rebuild);
        columns.add(c, "minCount", 1, 12, 1).name("colonnes min").onFinishChange(rebuild);
        columns.add(c, "maxCount", 1, 12, 1).name("colonnes max").onFinishChange(rebuild);
        columns.add(c, "minSides", 3, 9, 1).name("faces min").onFinishChange(rebuild);
        columns.add(c, "maxSides", 3, 9, 1).name("faces max").onFinishChange(rebuild);
        columns.add(c, "minRadius", 0.05, 0.5, 0.01).name("rayon min").onFinishChange(rebuild);
        columns.add(c, "maxRadius", 0.05, 0.5, 0.01).name("rayon max").onFinishChange(rebuild);
        columns.add(c, "minHeight", 0.1, 1, 0.01).name("hauteur relative min").onFinishChange(rebuild);
        columns.add(c, "topTilt", 0, 1, 0.01).name("biais du sommet").onFinishChange(rebuild);
        columns.add(c, "shade", 0, 1, 0.01).name("variation de teinte").onFinishChange(rebuild);

        const f = r.foam;
        const apply = () => Foam.applySettings();
        const foam = folder.addFolder("Écume");
        foam.addColor(f, "color").name("couleur").onChange(apply);
        foam.add(f, "opacity", 0, 1, 0.01).name("opacité").onChange(apply);
        foam.add(f, "emissive", 0, 1, 0.01).name("lueur propre").onChange(apply);
        foam.add(f, "lift", 0, 0.3, 0.005).name("au-dessus de l'eau (m)").onChange(apply);
        foam.add(f, "noiseScale", 0.02, 2, 0.01).name("échelle du bruit").onChange(apply);
        foam.add(f, "threshold", 0, 1, 0.01).name("déchirure").onChange(apply);
        foam.add(f, "pulseSpeed", 0, 8, 0.05).name("vitesse des vagues").onChange(apply);
        foam.add(f, "pulseCount", 0, 8, 0.1).name("nombre de vagues").onChange(apply);
        foam.add(f, "pulseStrength", 0, 1, 0.01).name("force des vagues").onChange(apply);
    }

    update() {
        const collision = this.experience.collision;
        if (collision.rocksVersion === this.version) return;
        this.version = collision.rocksVersion;

        const c = config.rocks.columns;
        const variants = this.meshes.length;
        const d = this.dummy;
        this.counts.fill(0);
        for (let i = 0; i < collision.rockCount; i++) {
            const x = collision.rockX[i];
            const z = collision.rockZ[i];
            const size = collision.rockSize[i];
            const variant = Math.min(variants - 1, Math.floor(positionHash(x, z, 1) * variants));
            const height = size * (c.heightMin + (c.heightMax - c.heightMin) * positionHash(x, z, 2));

            d.position.set(x, -config.rocks.sink, z);
            d.rotation.set(0, collision.rockRotation[i], 0);
            d.scale.set(size, height, size);
            d.updateMatrix();
            this.meshes[variant].setMatrixAt(this.counts[variant]++, d.matrix);

            this.foam.setRing(i, x, z, collision.rockRadius(i));
        }
        for (let v = 0; v < variants; v++) {
            this.meshes[v].count = this.counts[v];
            this.meshes[v].instanceMatrix.needsUpdate = true;
        }
        this.foam.setCount(collision.rockCount);
    }
}
