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
// S'y ajoutent les rouleaux de houle de Sim/Swells (position interpolée) : profil en cloche
//   h += amplitude · exp(-(q / largeur)²), q = distance signée à la crête.
// Ils ne changent pas les collisions ; la simulation gère seulement leur passage sous le bateau.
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

    // Rouleaux (Sim/Swells), recopiés à chaque frame
    rollerCount: number;
    rollerDirX: Float32Array;
    rollerDirZ: Float32Array;
    rollerOffset: Float32Array;
    rollerAmplitude: Float32Array; // 0 = inactif
    rollerWidth = 1;

    uniforms: {
        uWaveTime: { value: number };
        uWaves: { value: THREE.Vector4[] }; // xy = direction, z = amplitude, w = k
        uWaveOmega: { value: number[] };
        uRollers: { value: THREE.Vector4[] }; // xy = direction, z = position de la crête, w = amplitude
        uRollerWidth: { value: number };
        uRollerSharpness: { value: number };
        uRollerInvAmplitude: { value: number };
        uRollerCrestColor: { value: THREE.Color };
        uRollerCrestIntensity: { value: number };
    };

    constructor() {
        this.experience = Experience.instance;
        this.count = config.water.waves.length;

        this.dirX = new Float32Array(this.count);
        this.dirZ = new Float32Array(this.count);
        this.amplitude = new Float32Array(this.count);
        this.k = new Float32Array(this.count);
        this.omega = new Float32Array(this.count);
        this.rollerCount = config.swells.max;
        this.rollerDirX = new Float32Array(this.rollerCount);
        this.rollerDirZ = new Float32Array(this.rollerCount);
        this.rollerOffset = new Float32Array(this.rollerCount);
        this.rollerAmplitude = new Float32Array(this.rollerCount);
        const rollers: THREE.Vector4[] = [];
        for (let i = 0; i < this.rollerCount; i++) rollers.push(new THREE.Vector4());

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
            uRollers: { value: rollers },
            uRollerWidth: { value: 1 },
            uRollerSharpness: { value: 1 },
            uRollerInvAmplitude: { value: 1 },
            uRollerCrestColor: { value: new THREE.Color() },
            uRollerCrestIntensity: { value: 0 },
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
        this.updateRollers();
    }

    // Rouleaux : position interpolée, montée en hauteur à l'apparition
    updateRollers() {
        const { swells, alpha } = this.experience;
        const c = config.swells;
        this.rollerWidth = Math.max(0.1, c.width);
        const u = this.uniforms;
        u.uRollerWidth.value = this.rollerWidth;
        u.uRollerSharpness.value = c.crestSharpness;
        u.uRollerInvAmplitude.value = c.amplitude > 0 ? 1 / c.amplitude : 0;
        u.uRollerCrestColor.value.set(c.crestColor);
        u.uRollerCrestIntensity.value = c.crestIntensity;
        for (let i = 0; i < this.rollerCount; i++) {
            let amplitude = 0;
            if (swells.active[i]) {
                const age = swells.age[i] + alpha * config.loop.step;
                amplitude = c.amplitude * (c.grow > 0 ? Math.min(1, age / c.grow) : 1);
            }
            this.rollerDirX[i] = swells.dirX[i];
            this.rollerDirZ[i] = swells.dirZ[i];
            this.rollerOffset[i] = swells.lerpOffset(i, alpha);
            this.rollerAmplitude[i] = amplitude;
            this.uniforms.uRollers.value[i].set(
                this.rollerDirX[i], this.rollerDirZ[i], this.rollerOffset[i], amplitude,
            );
        }
    }

    // Jumeau CPU du shader : hauteur de l'eau en (x, z) au temps courant
    heightAt(x: number, z: number) {
        let h = 0;
        for (let i = 0; i < this.count; i++) {
            const phase = this.k[i] * (this.dirX[i] * x + this.dirZ[i] * z) - this.omega[i] * this.seconds;
            h += this.amplitude[i] * Math.sin(phase);
        }
        for (let i = 0; i < this.rollerCount; i++) {
            if (this.rollerAmplitude[i] === 0) continue;
            const q = (this.rollerDirX[i] * x + this.rollerDirZ[i] * z - this.rollerOffset[i]) / this.rollerWidth;
            h += this.rollerAmplitude[i] * Math.exp(-q * q);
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
#define ROLLER_COUNT ${this.rollerCount}
uniform vec4 uRollers[ROLLER_COUNT];
uniform float uRollerWidth;
uniform float uRollerSharpness;
uniform float uRollerInvAmplitude;
`;
    }

    // Calcule waveHeight et waveSlope (dérivées dh/dx, dh/dz) à partir de waveWorld (vec3)
    get glslEvaluate() {
        return /* glsl */ `
float waveHeight = 0.0;
vec2 waveSlope = vec2(0.0);
float rollerCrest = 0.0; // 1 sur la crête d'un rouleau à pleine hauteur (écume de l'eau)
for (int i = 0; i < WAVE_COUNT; i++) {
    vec4 w = uWaves[i];
    float phase = w.w * dot(w.xy, waveWorld.xz) - uWaveOmega[i] * uWaveTime;
    waveHeight += w.z * sin(phase);
    waveSlope += w.z * w.w * cos(phase) * w.xy;
}
for (int i = 0; i < ROLLER_COUNT; i++) {
    vec4 r = uRollers[i];
    float q = (dot(r.xy, waveWorld.xz) - r.z) / uRollerWidth;
    float bump = r.w * exp(-q * q);
    waveHeight += bump;
    waveSlope += bump * (-2.0 * q / uRollerWidth) * r.xy;
    rollerCrest = max(rollerCrest, exp(-q * q * uRollerSharpness) * r.w * uRollerInvAmplitude);
}
`;
    }
}
