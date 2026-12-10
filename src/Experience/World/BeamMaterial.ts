import * as THREE from "three";

// Paramètres d'un faisceau (lus dans config.ts par celui qui crée le matériau)
export type BeamSettings = {
    color: string;
    intensity: number; // force à la base du cône
    lengthFalloff: number; // exposant de la baisse le long du cône, grand = s'éteint plus vite
    edgeFalloff: number; // exposant de la baisse vers les bords (Fresnel), grand = bords plus fins
    fog: boolean; // le brouillard estompe le faisceau
};

// Shader additif transparent d'un cône ouvert de lumière.
// La géométrie attendue a son sommet à l'origine et son axe le long de +Z, de longueur 1
// (voir BeamMaterial.createGeometry) : la position locale z donne la distance relative.
// Intensité forte à la base, qui baisse avec la distance et vers les bords du cône (là où la
// surface est vue de biais). Avec le brouillard, on éteint le faisceau au lieu de le mélanger
// à la couleur du brouillard : en additif, cela revient à le fondre dans le fond.
export default class BeamMaterial extends THREE.ShaderMaterial {
    constructor(settings: BeamSettings) {
        super({
            uniforms: THREE.UniformsUtils.merge([
                THREE.UniformsLib.fog,
                {
                    uColor: { value: new THREE.Color() },
                    uIntensity: { value: 1 },
                    uLengthFalloff: { value: 1 },
                    uEdgeFalloff: { value: 1 },
                },
            ]),
            vertexShader: /* glsl */ `
                #include <fog_pars_vertex>

                varying float vAlong;
                varying vec3 vNormal;
                varying vec3 vViewDir;

                void main() {
                    vAlong = position.z;
                    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                    vNormal = normalize(normalMatrix * normal);
                    vViewDir = normalize(-mvPosition.xyz);
                    gl_Position = projectionMatrix * mvPosition;
                    #include <fog_vertex>
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uColor;
                uniform float uIntensity;
                uniform float uLengthFalloff;
                uniform float uEdgeFalloff;

                varying float vAlong;
                varying vec3 vNormal;
                varying vec3 vViewDir;

                #include <fog_pars_fragment>

                void main() {
                    float along = pow(clamp(1.0 - vAlong, 0.0, 1.0), uLengthFalloff);
                    float facing = abs(dot(normalize(vNormal), normalize(vViewDir)));
                    float edge = pow(facing, uEdgeFalloff);
                    float strength = uIntensity * along * edge;

                    #ifdef USE_FOG
                        #ifdef FOG_EXP2
                            float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
                        #else
                            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
                        #endif
                        strength *= 1.0 - fogFactor;
                    #endif

                    gl_FragColor = vec4(uColor * strength, 1.0);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
        });
        this.apply(settings);
    }

    apply(settings: BeamSettings) {
        this.uniforms.uColor.value.set(settings.color);
        this.uniforms.uIntensity.value = settings.intensity;
        this.uniforms.uLengthFalloff.value = settings.lengthFalloff;
        this.uniforms.uEdgeFalloff.value = settings.edgeFalloff;
        if (this.fog !== settings.fog) {
            this.fog = settings.fog;
            this.needsUpdate = true;
        }
    }

    // Cône ouvert de longueur 1 et de rayon 1 à la base, sommet à l'origine, axe le long de +Z.
    // On le met à l'échelle par mesh (rayon en x / y, longueur en z).
    static createGeometry(radialSegments: number) {
        const geometry = new THREE.ConeGeometry(1, 1, radialSegments, 1, true);
        geometry.translate(0, -0.5, 0); // sommet à l'origine, base en y = -1
        geometry.rotateX(-Math.PI / 2); // base en z = +1
        return geometry;
    }
}
