import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type Waves from "./Waves";
import NoiseTexture from "./NoiseTexture";

// Anneaux d'écume au pied des rochers et des falaises : un InstancedMesh d'anneaux plats.
// Le vertex shader pose chaque sommet sur la vague (même fonction que l'eau), le fragment
// shader découpe l'écume avec une texture de bruit qui dérive et des vagues d'écume qui
// s'éloignent de la roche. Matériau éclairé : sans lueur propre (config.rocks.foam.emissive),
// l'écume n'est visible que dans la lumière, comme les rochers.
export default class Foam {
    experience: Experience;
    scene: THREE.Scene;
    waves: Waves;
    geometry!: THREE.RingGeometry;
    material!: THREE.MeshStandardMaterial;
    mesh!: THREE.InstancedMesh;

    // Partagés par toutes les instances de Foam (réglages lil-gui)
    static uniforms = {
        uFoamLift: { value: 0 },
        uFoamNoiseScale: { value: 0 },
        uFoamThreshold: { value: 0 },
        uFoamPulseSpeed: { value: 0 },
        uFoamPulseCount: { value: 0 },
        uFoamPulseStrength: { value: 0 },
        uFoamNoise: { value: null as THREE.Texture | null },
    };
    static materials: THREE.MeshStandardMaterial[] = [];

    private dummy = new THREE.Object3D();

    constructor(waves: Waves, capacity: number) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.waves = waves;

        if (!Foam.uniforms.uFoamNoise.value) {
            Foam.uniforms.uFoamNoise.value = NoiseTexture.create("streaks", 256, 8);
            Foam.applySettings();
        }
        this.setGeometry();
        this.setMaterial();
        this.setMesh(capacity);
    }

    // Recopie config.rocks.foam dans les uniforms et les matériaux
    static applySettings() {
        const f = config.rocks.foam;
        const u = Foam.uniforms;
        u.uFoamLift.value = f.lift;
        u.uFoamNoiseScale.value = f.noiseScale;
        u.uFoamThreshold.value = f.threshold;
        u.uFoamPulseSpeed.value = f.pulseSpeed;
        u.uFoamPulseCount.value = f.pulseCount;
        u.uFoamPulseStrength.value = f.pulseStrength;
        for (const material of Foam.materials) {
            material.color.set(f.color);
            material.emissive.set(f.color).multiplyScalar(f.emissive);
            material.opacity = f.opacity;
        }
    }

    // Anneau à plat, rayons en part du rayon du rocher (1 = bord de la hitbox)
    setGeometry() {
        const f = config.rocks.foam;
        this.geometry = new THREE.RingGeometry(f.inner, f.outer, f.radialSegments, 3);
        this.geometry.rotateX(-Math.PI / 2);
    }

    setMaterial() {
        const f = config.rocks.foam;
        this.material = new THREE.MeshStandardMaterial({
            color: f.color,
            roughness: 1,
            transparent: true,
            depthWrite: false,
            // max(écume, eau) : l'écume peut éclaircir l'eau, jamais l'assombrir. Sans ça, dans le noir,
            // elle dessine des anneaux sombres sur l'eau (plus claire par ses reflets) et trahit les rochers.
            // L'alpha est appliqué à la couleur (prémultiplié) puisque l'équation max l'ignore.
            blending: THREE.CustomBlending,
            blendEquation: THREE.MaxEquation,
            premultipliedAlpha: true,
        });
        Foam.materials.push(this.material);
        Foam.applySettings();

        const inner = f.inner.toFixed(3);
        const outer = f.outer.toFixed(3);
        this.material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, this.waves.uniforms, Foam.uniforms);

            shader.vertexShader = shader.vertexShader
                .replace(
                    "#include <common>",
                    `#include <common>\n${this.waves.glslHeader}\nuniform float uFoamLift;\nvarying vec2 vFoamWorld;\nvarying float vFoamRadius;`,
                )
                .replace(
                    "#include <begin_vertex>",
                    /* glsl */ `#include <begin_vertex>
vec3 waveWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
${this.waves.glslEvaluate}
transformed.y += waveHeight + uFoamLift; // l'instance n'est pas mise à l'échelle en y
vFoamWorld = waveWorld.xz;
vFoamRadius = length(position.xz);`,
                );

            shader.fragmentShader = shader.fragmentShader
                .replace(
                    "#include <common>",
                    /* glsl */ `#include <common>
uniform float uWaveTime;
uniform float uFoamNoiseScale;
uniform float uFoamThreshold;
uniform float uFoamPulseSpeed;
uniform float uFoamPulseCount;
uniform float uFoamPulseStrength;
uniform sampler2D uFoamNoise;
varying vec2 vFoamWorld;
varying float vFoamRadius;`,
                )
                .replace(
                    "#include <alphamap_fragment>",
                    /* glsl */ `#include <alphamap_fragment>
// 0 contre la roche, 1 au bord extérieur
float foamT = clamp((vFoamRadius - ${inner}) / (${outer} - ${inner}), 0.0, 1.0);
vec2 foamUv = vFoamWorld * uFoamNoiseScale;
float foamNoise = texture2D(uFoamNoise, foamUv + vec2(0.03, 0.05) * uWaveTime).r
    * texture2D(uFoamNoise, foamUv * 1.7 - vec2(0.04, -0.02) * uWaveTime).r;
// Vagues d'écume qui partent de la roche
float foamPulse = 0.5 + 0.5 * sin(foamT * uFoamPulseCount * 6.2832 - uWaveTime * uFoamPulseSpeed);
float foamValue = foamNoise + uFoamPulseStrength * (foamPulse - 0.5) - uFoamThreshold * (0.4 + foamT);
diffuseColor.a *= smoothstep(0.0, 0.12, foamValue) * (1.0 - foamT) * (1.0 - foamT);`,
                );
        };
        // Programme distinct de celui des autres MeshStandardMaterial
        this.material.customProgramCacheKey = () => "foam";
    }

    setMesh(capacity: number) {
        this.mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
        this.mesh.count = 0;
        this.mesh.frustumCulled = false; // sommets déplacés dans le shader
        this.mesh.renderOrder = 1; // après les autres transparents posés sur l'eau
        this.scene.add(this.mesh);
    }

    // Pose l'anneau i autour d'un rocher de rayon donné (aucune allocation)
    setRing(i: number, x: number, z: number, radius: number) {
        const d = this.dummy;
        d.position.set(x, 0, z);
        d.scale.set(radius, 1, radius);
        d.updateMatrix();
        this.mesh.setMatrixAt(i, d.matrix);
    }

    setCount(count: number) {
        this.mesh.count = count;
        this.mesh.instanceMatrix.needsUpdate = true;
    }
}
