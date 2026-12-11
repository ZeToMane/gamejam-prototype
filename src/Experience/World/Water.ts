import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type Waves from "./Waves";
import NoiseTexture from "./NoiseTexture";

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
        // Traînées grises : la texture est calée sur le monde (voir update), pas sur le plan
        const map = NoiseTexture.create("streaks", 256, 8);
        map.repeat.set(c.textureRepeat, c.textureRepeat);
        this.material = new THREE.MeshStandardMaterial({
            color: c.color,
            roughness: c.roughness,
            metalness: c.metalness,
            map,
        });

        this.material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, this.waves.uniforms);

            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>\n${this.waves.glslHeader}\nvarying float vRollerCrest;`)
                // Les normales sont calculées avant la position dans le shader :
                // on évalue la vague ici et on réutilise waveHeight dans begin_vertex.
                .replace(
                    "#include <beginnormal_vertex>",
                    /* glsl */ `#include <beginnormal_vertex>
vec3 waveWorld = (modelMatrix * vec4(position, 1.0)).xyz;
${this.waves.glslEvaluate}
objectNormal = normalize(vec3(-waveSlope.x, 1.0, -waveSlope.y));
vRollerCrest = rollerCrest;`,
                )
                .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += waveHeight;");

            // Écume des crêtes de houle, ajoutée après le brouillard (NoisyFog remplace
            // l'inclusion juste avant ce code) : visible dans le noir, comme un liseré
            shader.fragmentShader = shader.fragmentShader
                .replace(
                    "#include <common>",
                    "#include <common>\nvarying float vRollerCrest;\nuniform vec3 uRollerCrestColor;\nuniform float uRollerCrestIntensity;",
                )
                .replace(
                    "#include <fog_fragment>",
                    "#include <fog_fragment>\ngl_FragColor.rgb += uRollerCrestColor * uRollerCrestIntensity * vRollerCrest;",
                );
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
        folder.add(c, "textureRepeat", 1, 64, 1).name("texture : répétitions")
            .onChange(() => this.material.map!.repeat.set(c.textureRepeat, c.textureRepeat));
        folder.add(c, "textureDrift", 0, 1, 0.01).name("texture : glissement (m/s)");
        folder.add(c, "size", 50, 400, 10).name("taille (m)").onFinishChange(() => this.setGeometry());
        folder.add(c, "segments", 10, 300, 1).name("segments").onFinishChange(() => this.setGeometry());
    }

    update() {
        const { boat, alpha, time } = this.experience;
        const c = config.water;
        const cell = c.size / c.segments;
        this.mesh.position.set(
            Math.round(boat.lerpX(alpha) / cell) * cell,
            0,
            Math.round(boat.lerpZ(alpha) / cell) * cell,
        );

        // Le plan se déplace avec le bateau : on décale la texture d'autant pour qu'elle reste
        // fixe sur le monde (u suit +x, v suit -z après la rotation du plan), plus un léger glissement
        const tiles = c.textureRepeat / c.size;
        const drift = (time.elapsed / 1000) * c.textureDrift;
        this.material.map!.offset.set((this.mesh.position.x + drift) * tiles, -this.mesh.position.z * tiles);
    }
}
