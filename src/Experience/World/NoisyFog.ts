import * as THREE from "three";
import config from "../config";
import type FogBanks from "../Sim/FogBanks";

// Bruit 3D (valeur + fBm à 4 octaves), partagé avec le ciel
const GLSL_NOISE = /* glsl */ `
float fogHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float fogValue(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(fogHash(i), fogHash(i + vec3(1, 0, 0)), f.x), mix(fogHash(i + vec3(0, 1, 0)), fogHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(fogHash(i + vec3(0, 0, 1)), fogHash(i + vec3(1, 0, 1)), f.x), mix(fogHash(i + vec3(0, 1, 1)), fogHash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
}
float fogFbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
        v += a * fogValue(p);
        p = p * 2.03 + vec3(1.7, 9.2, 3.1);
        a *= 0.5;
    }
    return v;
}
`;

// Brouillard bruité, injecté dans les matériaux three existants (onBeforeCompile) :
// - la densité varie avec un bruit 3D en coordonnées monde qui dérive avec le temps ;
// - un voile s'ajoute au ras de l'eau ;
// - dans le faisceau de la lampe (vu de dessus), le brouillard est moins épais :
//   la lumière « creuse » la brume. Lamp écrit la position et la direction du faisceau.
// - mur de brume : la part du trajet caméra → point passée dans une bande de brume (Sim/FogBanks,
//   bandes en z sur toute la largeur, bords ondulés par le bruit) épaissit le brouillard au-delà
//   de config.fogBanks.near et le teinte d'un gris plus clair.
// Reste compatible avec le FogExp2 de la scène (densité et couleur) : sans brouillard
// (touche L en debug), USE_FOG n'est pas défini et rien ne change.
export default class NoisyFog {
    static glslNoise = GLSL_NOISE;

    uniforms = {
        uFogTime: { value: 0 },
        uFogCameraMatrix: { value: new THREE.Matrix4() }, // vue → monde (matrixWorld de la caméra)
        uFogNoiseScale: { value: new THREE.Vector3() },
        uFogDrift: { value: new THREE.Vector3() },
        uFogNoiseStrength: { value: 0 },
        uFogColorNoise: { value: 0 },
        uFogHaze: { value: 0 },
        uFogHazeFalloff: { value: 0 },
        // Faisceau de la lampe (écrit par Lamp)
        uFogBeamPos: { value: new THREE.Vector2() },
        uFogBeamDir: { value: new THREE.Vector2(0, 1) },
        uFogBeamCos: { value: 1 },
        uFogBeamLength: { value: 0 },
        uFogBeamPower: { value: 0 },
        uFogBeamClear: { value: 0 },
        // Mur de brume (copié depuis Sim/FogBanks à chaque frame)
        uFogWalls: { value: Array.from({ length: config.fogBanks.max }, () => new THREE.Vector2()) },
        uFogWallCount: { value: 0 },
        uFogWallNear: { value: 0 },
        uFogWallBoost: { value: 0 },
        uFogWallTint: { value: 0 },
        uFogWallEdge: { value: 0 },
        uFogWallColor: { value: new THREE.Color() },
    };

    constructor() {
        this.applySettings();
    }

    applySettings() {
        const n = config.atmosphere.noise;
        const u = this.uniforms;
        u.uFogNoiseScale.value.set(n.scale, n.scale * n.verticalScale, n.scale);
        u.uFogDrift.value.set(n.drift.x, n.drift.y, n.drift.z);
        u.uFogNoiseStrength.value = n.strength;
        u.uFogColorNoise.value = n.colorVariation;
        u.uFogHaze.value = n.haze;
        u.uFogHazeFalloff.value = n.hazeFalloff;
        u.uFogBeamClear.value = config.atmosphere.beamClear.amount;
    }

    // Bandes du mur de brume et réglages d'affichage (sans allocation)
    updateWalls(fogBanks: FogBanks) {
        const f = config.fogBanks;
        const u = this.uniforms;
        const walls = u.uFogWalls.value;
        const count = Math.min(fogBanks.count, walls.length);
        for (let i = 0; i < count; i++) walls[i].set(fogBanks.start[i], fogBanks.end[i]);
        u.uFogWallCount.value = count;
        u.uFogWallNear.value = f.near;
        u.uFogWallBoost.value = f.boost;
        u.uFogWallTint.value = f.tint;
        u.uFogWallEdge.value = f.edgeNoise;
        u.uFogWallColor.value.set(f.color);
    }

    // Ajoute le brouillard bruité à un matériau three standard (pas aux ShaderMaterial,
    // qui gèrent leur brouillard eux-mêmes). Conserve un onBeforeCompile déjà présent (eau).
    patch(material: THREE.Material) {
        const fog = (material as THREE.MeshStandardMaterial).fog; // absent des types de Material
        if (!fog || (material as THREE.ShaderMaterial).isShaderMaterial) return;
        // Déjà patché, ou exclu (grandes surfaces transparentes superposées : trop coûteux)
        if (material.userData.noisyFog || material.userData.plainFog) return;
        material.userData.noisyFog = true;

        const previous = material.onBeforeCompile;
        const previousKey = material.customProgramCacheKey();
        const uniforms = this.uniforms;

        material.onBeforeCompile = (shader, renderer) => {
            previous.call(material, shader, renderer);
            Object.assign(shader.uniforms, uniforms);

            shader.vertexShader = shader.vertexShader
                .replace(
                    "#include <fog_pars_vertex>",
                    "#include <fog_pars_vertex>\nvarying vec3 vFogWorld;\nuniform mat4 uFogCameraMatrix;",
                )
                .replace(
                    "#include <fog_vertex>",
                    "#include <fog_vertex>\nvFogWorld = (uFogCameraMatrix * mvPosition).xyz;",
                );

            shader.fragmentShader = shader.fragmentShader
                .replace(
                    "#include <fog_pars_fragment>",
                    /* glsl */ `#include <fog_pars_fragment>
varying vec3 vFogWorld;
uniform float uFogTime;
uniform vec3 uFogNoiseScale;
uniform vec3 uFogDrift;
uniform float uFogNoiseStrength;
uniform float uFogColorNoise;
uniform float uFogHaze;
uniform float uFogHazeFalloff;
uniform vec2 uFogBeamPos;
uniform vec2 uFogBeamDir;
uniform float uFogBeamCos;
uniform float uFogBeamLength;
uniform float uFogBeamPower;
uniform float uFogBeamClear;
#define FOG_WALLS_MAX ${config.fogBanks.max}
uniform vec2 uFogWalls[FOG_WALLS_MAX];
uniform int uFogWallCount;
uniform float uFogWallNear;
uniform float uFogWallBoost;
uniform float uFogWallTint;
uniform float uFogWallEdge;
uniform vec3 uFogWallColor;
${GLSL_NOISE}
// Part du trajet caméra → point (en z) passée dans les bandes de brume, bords décalés de wobble
float fogWallShare(float cameraZ, float pointZ, float wobble) {
    float z0 = min(cameraZ, pointZ);
    float z1 = max(cameraZ, pointZ) + 0.01;
    float inside = 0.0;
    for (int i = 0; i < FOG_WALLS_MAX; i++) {
        if (i >= uFogWallCount) break;
        vec2 wall = uFogWalls[i] + wobble;
        inside += max(0.0, min(z1, wall.y) - max(z0, wall.x));
    }
    return min(1.0, inside / (z1 - z0));
}`,
                )
                .replace(
                    "#include <fog_fragment>",
                    /* glsl */ `#ifdef USE_FOG
float fogNoise = fogFbm(vFogWorld * uFogNoiseScale + uFogDrift * uFogTime);

// Faisceau de la lampe vu de dessus : dans l'angle du cône et avant la fin de sa portée
vec2 toBeam = vFogWorld.xz - uFogBeamPos;
float beamDistance = length(toBeam);
float beamAlign = dot(toBeam / max(beamDistance, 0.001), uFogBeamDir);
float inBeam = uFogBeamPower
    * smoothstep(uFogBeamCos - 0.06, uFogBeamCos + 0.02, beamAlign)
    * (1.0 - smoothstep(uFogBeamLength * 0.55, uFogBeamLength, beamDistance));

float fogDepth = vFogDepth * (1.0 + uFogNoiseStrength * (fogNoise - 0.5));

// Mur de brume : chaque mètre de brume au-delà de near ajoute de la profondeur de brouillard
float wallShare = fogWallShare(cameraPosition.z, vFogWorld.z, (fogNoise - 0.5) * uFogWallEdge);
fogDepth += max(0.0, wallShare * vFogDepth - uFogWallNear) * uFogWallBoost;
// Le faisceau creuse aussi la brume épaisse (sur sa portée, raccourcie dans le mur)
fogDepth *= 1.0 - uFogBeamClear * inBeam;
vec3 fogTarget = mix(fogColor, uFogWallColor, wallShare * uFogWallTint);
#ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);
#else
    float fogFactor = smoothstep(fogNear, fogFar, fogDepth);
#endif
float fogHaze = exp(-max(vFogWorld.y, 0.0) * uFogHazeFalloff);
fogFactor = clamp(fogFactor + fogHaze * fogNoise * uFogHaze, 0.0, 1.0);
// La variation de couleur s'efface dans le brouillard complet : au loin, tout se fond dans
// la couleur unie du fond (sinon les rochers lointains ressortent en silhouettes bruitées)
float fogTint = 1.0 + uFogColorNoise * (fogNoise - 0.5) * (1.0 - fogFactor);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTarget * fogTint, fogFactor);
#endif`,
                );
        };
        // Deux matériaux de même type mais d'onBeforeCompile différents ne doivent pas partager un programme
        material.customProgramCacheKey = () => `${previousKey}|noisyFog`;
        material.needsUpdate = true;
    }

    // Patche tous les matériaux déjà dans la scène
    patchScene(scene: THREE.Scene) {
        scene.traverse((object) => {
            const material = (object as THREE.Mesh).material;
            if (!material) return;
            if (Array.isArray(material)) material.forEach((m) => this.patch(m));
            else this.patch(material);
        });
    }

    update(seconds: number, camera: THREE.Camera) {
        this.uniforms.uFogTime.value = seconds;
        // Même objet que la caméra : three le met à jour juste avant le rendu (pas de décalage d'une frame)
        this.uniforms.uFogCameraMatrix.value = camera.matrixWorld;
    }
}
