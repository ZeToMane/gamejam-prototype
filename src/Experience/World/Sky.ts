import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import NoisyFog from "./NoisyFog";
import type Atmosphere from "./Atmosphere";

// Dôme de ciel centré sur la caméra : sous l'horizon, exactement la couleur du brouillard
// (rien ne se détache au loin) ; au-dessus, bande grise un peu lumineuse puis haut presque
// noir, nuages bruités qui dérivent et lueur rouge dans la direction du phare.
// Dessiné en premier, sans brouillard ni écriture de profondeur.
export default class Sky {
    experience: Experience;
    scene: THREE.Scene;
    mesh!: THREE.Mesh;
    material!: THREE.ShaderMaterial;

    uniforms: {
        uFog: { value: THREE.Color };
        uTop: { value: THREE.Color };
        uHorizon: { value: THREE.Color };
        uHorizonHeight: { value: number };
        uGlowColor: { value: THREE.Color };
        uGlowDir: { value: THREE.Vector3 };
        uGlowStrength: { value: number };
        uGlowSharpness: { value: number };
        uTime: { value: number };
        uFlashColor: { value: THREE.Color };
        uFlashLow: { value: number };
        uFlashHigh: { value: number };
    };

    constructor(atmosphere: Atmosphere) {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;
        this.uniforms = {
            uFog: { value: atmosphere.color }, // même objet que la couleur du brouillard
            uTop: { value: new THREE.Color() },
            uHorizon: { value: new THREE.Color() },
            uHorizonHeight: { value: 0 },
            uGlowColor: { value: new THREE.Color() },
            uGlowDir: { value: new THREE.Vector3(0, 0, 1) },
            uGlowStrength: { value: 0 },
            uGlowSharpness: { value: 1 },
            uTime: { value: 0 },
            uFlashColor: { value: new THREE.Color() },
            uFlashLow: { value: 0 },
            uFlashHigh: { value: 0 },
        };

        this.setMesh();
        this.applySettings();
        this.setDebug();
    }

    setMesh() {
        this.material = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            vertexShader: /* glsl */ `
                varying vec3 vDirection;
                void main() {
                    vDirection = normalize(position);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uFog;
                uniform vec3 uTop;
                uniform vec3 uHorizon;
                uniform float uHorizonHeight;
                uniform vec3 uGlowColor;
                uniform vec3 uGlowDir;
                uniform float uGlowStrength;
                uniform float uGlowSharpness;
                uniform float uTime;
                uniform vec3 uFlashColor;
                uniform float uFlashLow;
                uniform float uFlashHigh;
                varying vec3 vDirection;
                ${NoisyFog.glslNoise}
                void main() {
                    vec3 d = normalize(vDirection);
                    float n = fogFbm(vec3(d.xz * 3.0 / (0.25 + abs(d.y)), 0.0) + vec3(uTime * 0.04, 0.0, 0.0));
                    vec3 sky = mix(uHorizon * (0.8 + 0.5 * n), uTop, smoothstep(0.0, uHorizonHeight, d.y));
                    float above = smoothstep(-0.01, 0.04, d.y);
                    vec3 color = mix(uFog, sky, above);
                    // Éclair : sous l'horizon, autant que le brouillard ; au-dessus, plus fort et nuageux
                    color += uFlashColor * mix(uFlashLow, uFlashHigh * (0.5 + n), above);
                    color += uGlowColor * uGlowStrength * pow(max(dot(d, uGlowDir), 0.0), uGlowSharpness) * (0.4 + 0.6 * n) * above;
                    gl_FragColor = vec4(color, 1.0);
                    #include <colorspace_fragment>
                }
            `,
        });
        // Sphère unité mise à l'échelle (rayon < camera.far)
        this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.material);
        this.mesh.renderOrder = -1;
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
    }

    applySettings() {
        const c = config.sky;
        const u = this.uniforms;
        u.uTop.value.set(c.top);
        u.uHorizon.value.set(c.horizon);
        u.uHorizonHeight.value = c.horizonHeight;
        u.uGlowColor.value.set(c.glowColor);
        u.uGlowStrength.value = c.glowStrength;
        u.uGlowSharpness.value = c.glowSharpness;
        this.mesh.scale.setScalar(c.radius);
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.sky;
        const apply = () => this.applySettings();
        const folder = debug.gui.addFolder("Ciel");
        folder.add(this.mesh, "visible").name("visible");
        folder.addColor(c, "top").name("haut").onChange(apply);
        folder.addColor(c, "horizon").name("horizon").onChange(apply);
        folder.add(c, "horizonHeight", 0.01, 1, 0.01).name("hauteur horizon").onChange(apply);
        folder.addColor(c, "glowColor").name("lueur du phare").onChange(apply);
        folder.add(c, "glowStrength", 0, 2, 0.01).name("lueur : force").onChange(apply);
        folder.add(c, "glowSharpness", 1, 200, 1).name("lueur : finesse").onChange(apply);
        folder.add(c, "glowHeight", -50, 100, 1).name("lueur : hauteur (m)");
    }

    // Lueur du phare : suit ses extinctions (power de 0 à 1)
    setGlow(power: number) {
        this.uniforms.uGlowStrength.value = config.sky.glowStrength * power;
    }

    // Éclair (World/Lightning)
    setFlash(flash: number) {
        const c = config.storm.lightning;
        this.uniforms.uFlashColor.value.set(c.color);
        this.uniforms.uFlashLow.value = flash * c.fog;
        this.uniforms.uFlashHigh.value = flash * c.sky;
    }

    update() {
        const { level, time } = this.experience;
        const camera = this.experience.camera.instance.position;
        this.mesh.position.copy(camera);
        this.uniforms.uTime.value = time.elapsed / 1000;
        this.uniforms.uGlowDir.value
            .set(level.endX - camera.x, config.sky.glowHeight, level.endZ - camera.z)
            .normalize();
    }
}
