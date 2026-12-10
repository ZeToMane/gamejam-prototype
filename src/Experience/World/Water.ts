import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type Waves from "./Waves";

// Plan d'eau subdivisé qui suit le bateau. Les vagues sont calculées dans le vertex
// shader en coordonnées monde (MeshStandardMaterial + onBeforeCompile) : déplacer le
// plan ne fait pas bouger les vagues. Le plan avance par pas d'une cellule de la
// grille pour que les sommets ne « glissent » pas sur la surface.
export default class Water {
    experience: Experience;
    scene: THREE.Scene;
    waves: Waves;
    geometry!: THREE.PlaneGeometry;
    material!: THREE.MeshStandardMaterial;
    mesh!: THREE.Mesh;

    constructor(waves: Waves) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.waves = waves;

        this.setGeometry();
        this.setMaterial();
        this.setMesh();
        this.setDebug();
    }

    setGeometry() {
        this.geometry?.dispose();
        const { size, segments } = config.water;
        this.geometry = new THREE.PlaneGeometry(size, size, segments, segments);
        this.geometry.rotateX(-Math.PI / 2); // à plat : espace objet = orientation monde
        if (this.mesh) this.mesh.geometry = this.geometry;
    }

    setMaterial() {
        const c = config.water;
        this.material = new THREE.MeshStandardMaterial({
            color: c.color,
            roughness: c.roughness,
            metalness: c.metalness,
        });

        this.material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, this.waves.uniforms);

            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>\n${this.waves.glslHeader}`)
                // Les normales sont calculées avant la position dans le shader :
                // on évalue la vague ici et on réutilise waveHeight dans begin_vertex.
                .replace(
                    "#include <beginnormal_vertex>",
                    /* glsl */ `#include <beginnormal_vertex>
vec3 waveWorld = (modelMatrix * vec4(position, 1.0)).xyz;
${this.waves.glslEvaluate}
objectNormal = normalize(vec3(-waveSlope.x, 1.0, -waveSlope.y));`,
                )
                .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += waveHeight;");
        };
    }

    setMesh() {
        this.mesh = new THREE.Mesh(this.geometry, this.material);
        this.mesh.frustumCulled = false; // les sommets sont déplacés dans le shader
        this.mesh.receiveShadow = true; // utile seulement si config.lamp.shadows
        this.scene.add(this.mesh);
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.water;
        const folder = debug.gui.addFolder("Eau");
        folder.addColor(c, "color").name("couleur").onChange(() => this.material.color.set(c.color));
        folder.add(c, "roughness", 0, 1, 0.01).name("rugosité").onChange(() => (this.material.roughness = c.roughness));
        folder.add(c, "metalness", 0, 1, 0.01).name("métal").onChange(() => (this.material.metalness = c.metalness));
        folder.add(this.material, "wireframe").name("fil de fer");
        folder.add(c, "size", 50, 400, 10).name("taille (m)").onFinishChange(() => this.setGeometry());
        folder.add(c, "segments", 10, 300, 1).name("segments").onFinishChange(() => this.setGeometry());
    }

    update() {
        const { boat, alpha } = this.experience;
        const cell = config.water.size / config.water.segments;
        this.mesh.position.set(
            Math.round(boat.lerpX(alpha) / cell) * cell,
            0,
            Math.round(boat.lerpZ(alpha) / cell) * cell,
        );
    }
}
