import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";

// Fonction de vague partagée entre le shader de l'eau et le CPU (flottaison, étape 7).
// Somme de sinus directionnels en coordonnées monde :
//   h(x, z, t) = Σ amplitude · sin(k · (dir · (x, z)) − ω · t)
// avec k = 2π / longueur d'onde et ω = k · vitesse.
// Les paramètres viennent de config.water.waves et sont recopiés à chaque frame
// dans `uniforms`, que le matériau de l'eau partage (mêmes objets).
// Purement visuel : la simulation 2D (Sim/) ignore les vagues.
export default class Waves {
    experience: Experience;
    count: number;
    seconds = 0; // temps commun au shader et au CPU

    // Paramètres dérivés, par vague (préalloués)
    dirX: Float32Array;
    dirZ: Float32Array;
    amplitude: Float32Array;
    k: Float32Array;
    omega: Float32Array;

    uniforms: {
        uWaveTime: { value: number };
        uWaves: { value: THREE.Vector4[] }; // xy = direction, z = amplitude, w = k
        uWaveOmega: { value: number[] };
    };

    constructor() {
        this.experience = Experience.instance;
        this.count = config.water.waves.length;

        this.dirX = new Float32Array(this.count);
        this.dirZ = new Float32Array(this.count);
        this.amplitude = new Float32Array(this.count);
        this.k = new Float32Array(this.count);
        this.omega = new Float32Array(this.count);

        const vectors: THREE.Vector4[] = [];
        const omegas: number[] = [];
        for (let i = 0; i < this.count; i++) {
            vectors.push(new THREE.Vector4());
            omegas.push(0);
        }
        this.uniforms = {
            uWaveTime: { value: 0 },
            uWaves: { value: vectors },
            uWaveOmega: { value: omegas },
        };

        this.update();
        this.setDebug();
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const folder = debug.gui.addFolder("Vagues");
        for (let i = 0; i < this.count; i++) {
            const wave = config.water.waves[i];
            const sub = folder.addFolder(`Vague ${i + 1}`);
            sub.add(wave, "direction", -180, 180, 1).name("direction (°)");
            sub.add(wave, "amplitude", 0, 1.5, 0.01).name("amplitude (m)");
            sub.add(wave, "wavelength", 1, 60, 0.5).name("longueur d'onde (m)");
            sub.add(wave, "speed", 0, 15, 0.1).name("vitesse (m/s)");
        }
    }

    // Recopie config → paramètres dérivés → uniforms. Sans allocation.
    update() {
        this.seconds = this.experience.time.elapsed / 1000;
        this.uniforms.uWaveTime.value = this.seconds;

        for (let i = 0; i < this.count; i++) {
            const wave = config.water.waves[i];
            const angle = THREE.MathUtils.degToRad(wave.direction);
            this.dirX[i] = Math.sin(angle);
            this.dirZ[i] = Math.cos(angle);
            this.amplitude[i] = wave.amplitude;
            this.k[i] = (Math.PI * 2) / wave.wavelength;
            this.omega[i] = this.k[i] * wave.speed;

            this.uniforms.uWaves.value[i].set(this.dirX[i], this.dirZ[i], this.amplitude[i], this.k[i]);
            this.uniforms.uWaveOmega.value[i] = this.omega[i];
        }
    }

    // Jumeau CPU du shader : hauteur de l'eau en (x, z) au temps courant
    heightAt(x: number, z: number) {
        let h = 0;
        for (let i = 0; i < this.count; i++) {
            const phase = this.k[i] * (this.dirX[i] * x + this.dirZ[i] * z) - this.omega[i] * this.seconds;
            h += this.amplitude[i] * Math.sin(phase);
        }
        return h;
    }

    // Code GLSL injecté dans le vertex shader (même formule que heightAt)
    get glslHeader() {
        return /* glsl */ `
#define WAVE_COUNT ${this.count}
uniform float uWaveTime;
uniform vec4 uWaves[WAVE_COUNT];
uniform float uWaveOmega[WAVE_COUNT];
`;
    }

    // Calcule waveHeight et waveSlope (dérivées dh/dx, dh/dz) à partir de waveWorld (vec3)
    get glslEvaluate() {
        return /* glsl */ `
float waveHeight = 0.0;
vec2 waveSlope = vec2(0.0);
for (int i = 0; i < WAVE_COUNT; i++) {
    vec4 w = uWaves[i];
    float phase = w.w * dot(w.xy, waveWorld.xz) - uWaveOmega[i] * uWaveTime;
    waveHeight += w.z * sin(phase);
    waveSlope += w.z * w.w * cos(phase) * w.xy;
}
`;
    }
}
