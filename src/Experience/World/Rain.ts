import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type NoisyFog from "./NoisyFog";

// Pluie : traits qui tombent dans une boîte autour de la caméra, entièrement animés dans le
// vertex shader (aucune mise à jour des sommets). Chaque goutte a une position fixe dans le
// monde, ramenée dans la boîte par un modulo : la pluie ne suit pas la caméra en glissant.
// L'intensité de la tempête (Sim/Storm) règle le nombre de gouttes dessinées (drawRange).
// Les gouttes dans le faisceau de la lampe brillent davantage (mêmes uniforms que NoisyFog).
export default class Rain {
    experience: Experience;
    scene: THREE.Scene;
    geometry!: THREE.BufferGeometry;
    material!: THREE.ShaderMaterial;
    mesh!: THREE.LineSegments;

    uniforms: {
        uTime: { value: number };
        uCamera: { value: THREE.Vector3 };
        uBox: { value: number };
        uHeight: { value: number };
        uSpeed: { value: number };
        uLength: { value: number };
        uWind: { value: number };
        uColor: { value: THREE.Color };
        uOpacity: { value: number };
        uBeamBoost: { value: number };
        uFogBeamPos: { value: THREE.Vector2 };
        uFogBeamDir: { value: THREE.Vector2 };
        uFogBeamCos: { value: number };
        uFogBeamLength: { value: number };
        uFogBeamPower: { value: number };
    };

    constructor(noisyFog: NoisyFog) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        const fog = noisyFog.uniforms;
        this.uniforms = {
            uTime: { value: 0 },
            uCamera: { value: new THREE.Vector3() },
            uBox: { value: 1 },
            uHeight: { value: 1 },
            uSpeed: { value: 0 },
            uLength: { value: 0 },
            uWind: { value: 0 },
            uColor: { value: new THREE.Color() },
            uOpacity: { value: 0 },
            uBeamBoost: { value: 0 },
            // Faisceau de la lampe : mêmes objets que le brouillard (écrits par Lamp)
            uFogBeamPos: fog.uFogBeamPos,
            uFogBeamDir: fog.uFogBeamDir,
            uFogBeamCos: fog.uFogBeamCos,
            uFogBeamLength: fog.uFogBeamLength,
            uFogBeamPower: fog.uFogBeamPower,
        };

        this.setGeometry();
        this.setMesh();
    }

    // Deux sommets par goutte : position = (graine x, graine z, phase), aEnd = 0 (bas) ou 1 (haut)
    setGeometry() {
        const count = config.storm.rain.count;
        const seeds = new Float32Array(count * 2 * 3);
        const ends = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
            const x = Math.random();
            const z = Math.random();
            const phase = Math.random();
            for (let k = 0; k < 2; k++) {
                const v = i * 2 + k;
                seeds[v * 3] = x;
                seeds[v * 3 + 1] = z;
                seeds[v * 3 + 2] = phase;
                ends[v] = k;
            }
        }
        this.geometry = new THREE.BufferGeometry();
        this.geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
        this.geometry.setAttribute("aEnd", new THREE.BufferAttribute(ends, 1));
        this.geometry.setDrawRange(0, 0);
    }

    setMesh() {
        this.material = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
            vertexShader: /* glsl */ `
                uniform float uTime;
                uniform vec3 uCamera;
                uniform float uBox;
                uniform float uHeight;
                uniform float uSpeed;
                uniform float uLength;
                uniform float uWind;
                attribute float aEnd;
                varying vec3 vWorld;
                varying float vEdge;
                void main() {
                    // Position fixe dans le monde (avec la dérive du vent), ramenée autour de la caméra
                    vec2 base = position.xy * uBox + vec2(uTime * uSpeed * uWind, 0.0);
                    vec2 offset = mod(base - uCamera.xz, uBox) - uBox * 0.5;
                    float fall = mod(position.z * uHeight + uTime * uSpeed, uHeight);
                    vec3 p = vec3(uCamera.x + offset.x, uCamera.y + uHeight * 0.5 - fall, uCamera.z + offset.y);
                    // Trait incliné par le vent : le haut est en arrière de la chute
                    p += aEnd * vec3(-uWind, 1.0, 0.0) * uLength;
                    vWorld = p;
                    // Disparaît vers les bords de la boîte (pas de bord net quand les gouttes bouclent)
                    vEdge = 1.0 - smoothstep(0.3, 0.5, max(abs(offset.x), abs(offset.y)) / uBox);
                    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uCamera;
                uniform vec3 uColor;
                uniform float uOpacity;
                uniform float uBeamBoost;
                uniform vec2 uFogBeamPos;
                uniform vec2 uFogBeamDir;
                uniform float uFogBeamCos;
                uniform float uFogBeamLength;
                uniform float uFogBeamPower;
                varying vec3 vWorld;
                varying float vEdge;
                void main() {
                    vec2 toBeam = vWorld.xz - uFogBeamPos;
                    float d = length(toBeam);
                    float inBeam = uFogBeamPower
                        * smoothstep(uFogBeamCos - 0.04, uFogBeamCos + 0.02, dot(toBeam / max(d, 0.001), uFogBeamDir))
                        * (1.0 - smoothstep(uFogBeamLength * 0.5, uFogBeamLength, d));
                    // Trop près de la caméra : de grands traits flous, on les efface
                    float near = smoothstep(1.0, 3.0, distance(vWorld, uCamera));
                    float alpha = uOpacity * vEdge * near * (1.0 + uBeamBoost * inBeam);
                    gl_FragColor = vec4(uColor * alpha, 1.0);
                }
            `,
        });
        this.mesh = new THREE.LineSegments(this.geometry, this.material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2; // après l'eau et les cônes
        this.scene.add(this.mesh);
    }

    update() {
        const { storm, time } = this.experience;
        const c = config.storm.rain;
        const u = this.uniforms;
        u.uTime.value = time.elapsed / 1000;
        u.uCamera.value.copy(this.experience.camera.instance.position);
        u.uBox.value = c.box;
        u.uHeight.value = c.height;
        u.uSpeed.value = c.speed;
        u.uLength.value = c.length;
        u.uWind.value = c.wind;
        u.uColor.value.set(c.color);
        u.uOpacity.value = c.opacity;
        u.uBeamBoost.value = c.beamBoost;

        const drops = Math.floor(c.count * Math.min(1, Math.max(0, storm.intensity)));
        this.geometry.setDrawRange(0, drops * 2);
    }
}
