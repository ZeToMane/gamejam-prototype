import * as THREE from "three";
import Experience from "./Experience";
import config from "./config";

// Post-traitement en une seule passe plein écran (pas d'EffectComposer : une passe suffit).
// La scène est rendue dans une cible (couleur + profondeur), puis un shader applique dans l'ordre :
// flou du premier plan (d'après la profondeur, réglage pour le couper), exposition, écrêtage qui
// garde la teinte, passage en sRGB,
// noir et blanc sauf le rouge, contraste, vignette et grain.
export default class PostProcessing {
    experience: Experience;
    sizes: Experience["sizes"];
    renderer: THREE.WebGLRenderer;
    target!: THREE.WebGLRenderTarget;
    scene!: THREE.Scene;
    camera!: THREE.OrthographicCamera;
    material!: THREE.ShaderMaterial;

    constructor(renderer: THREE.WebGLRenderer) {
        this.experience = Experience.instance;
        this.sizes = this.experience.sizes;
        this.renderer = renderer;

        this.setTarget();
        this.setPass();
        this.setDebug();
    }

    // Résolution de la scène : celle de l'écran × resolutionScale (le grain reste à pleine résolution)
    get targetScale() {
        return this.sizes.pixelRatio * config.post.resolutionScale;
    }

    setTarget() {
        const width = Math.floor(this.sizes.width * this.targetScale);
        const height = Math.floor(this.sizes.height * this.targetScale);
        this.target = new THREE.WebGLRenderTarget(width, height, {
            // Demi-flottants : moins de bandes dans les dégradés sombres, mais plus lourd
            type: config.post.halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
            samples: config.post.samples, // MSAA : remplace l'antialias du canvas
            depthTexture: new THREE.DepthTexture(width, height),
        });
    }

    // Recrée la cible (type, MSAA ou échelle modifiés dans lil-gui)
    rebuildTarget() {
        this.target.depthTexture?.dispose();
        this.target.dispose();
        this.setTarget();
        this.material.uniforms.tColor.value = this.target.texture;
        this.material.uniforms.tDepth.value = this.target.depthTexture;
        this.material.uniforms.resolution.value.set(this.target.width, this.target.height);
        this.applySettings();
    }

    setPass() {
        // Un seul triangle qui couvre l'écran
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tColor: { value: this.target.texture },
                tDepth: { value: this.target.depthTexture },
                resolution: { value: new THREE.Vector2(this.target.width, this.target.height) },
                time: { value: 0 },
                cameraNear: { value: 0.1 },
                cameraFar: { value: 1 },
                exposure: { value: 1 },
                saturation: { value: 0 },
                redThreshold: { value: 0 },
                redSoftness: { value: 0 },
                redSaturation: { value: 1 },
                contrast: { value: 1 },
                contrastPivot: { value: 0.5 },
                vignetteStrength: { value: 0 },
                vignetteRadius: { value: 0 },
                vignetteSoftness: { value: 0 },
                grain: { value: 0 },
                grainSize: { value: 1 },
                dofStart: { value: 0 },
                dofEnd: { value: 0 },
                dofRadius: { value: 0 },
            },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                void main() {
                    vUv = position.xy * 0.5 + 0.5;
                    gl_Position = vec4(position.xy, 0.0, 1.0);
                }
            `,
            fragmentShader: /* glsl */ `
                #include <packing>

                uniform sampler2D tColor;
                uniform sampler2D tDepth;
                uniform vec2 resolution;
                uniform float time;
                uniform float cameraNear;
                uniform float cameraFar;
                uniform float exposure;
                uniform float saturation;
                uniform float redThreshold;
                uniform float redSoftness;
                uniform float redSaturation;
                uniform float contrast;
                uniform float contrastPivot;
                uniform float vignetteStrength;
                uniform float vignetteRadius;
                uniform float vignetteSoftness;
                uniform float grain;
                uniform float grainSize;
                uniform float dofStart;
                uniform float dofEnd;
                uniform float dofRadius;

                varying vec2 vUv;

                float hash(vec2 p) {
                    p = fract(p * vec2(123.34, 456.21));
                    p += dot(p, p + 45.32);
                    return fract(p.x * p.y);
                }

                #ifdef USE_DOF
                    // Distance à la caméra (m) lue dans la profondeur
                    float viewDistance(vec2 uv) {
                        float depth = texture2D(tDepth, uv).x;
                        return -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
                    }

                    // Flou du premier plan : net au-delà de dofStart, flou maximal en deçà de dofEnd
                    vec3 sampleColor() {
                        float dist = viewDistance(vUv);
                        float blur = clamp((dofStart - dist) / max(dofStart - dofEnd, 0.001), 0.0, 1.0);
                        vec3 center = texture2D(tColor, vUv).rgb;
                        if (blur <= 0.0) return center;

                        // Disque en spirale (angle d'or), tourné par pixel pour casser le motif
                        vec2 radius = blur * dofRadius / resolution;
                        float rotation = hash(gl_FragCoord.xy) * 6.2832;
                        vec3 sum = center;
                        for (int i = 0; i < DOF_SAMPLES; i++) {
                            float fi = float(i);
                            float angle = fi * 2.39996 + rotation;
                            float r = sqrt((fi + 0.5) / float(DOF_SAMPLES));
                            sum += texture2D(tColor, vUv + vec2(cos(angle), sin(angle)) * r * radius).rgb;
                        }
                        return sum / float(DOF_SAMPLES + 1);
                    }
                #else
                    vec3 sampleColor() {
                        return texture2D(tColor, vUv).rgb;
                    }
                #endif

                void main() {
                    vec4 color = vec4(sampleColor() * exposure, 1.0);
                    // Écrêtage qui garde la teinte : une couleur trop forte est ramenée à 1 sur son canal
                    // le plus fort, sans toucher aux proportions. Sinon le rouge très intense du phare,
                    // dont le vert et le bleu finissent aussi par dépasser 1, ressort rose puis blanc.
                    float peak = max(color.r, max(color.g, color.b));
                    if (peak > 1.0) color.rgb /= peak;
                    // Le reste du réglage se fait en sRGB, plus intuitif
                    color = linearToOutputTexel(color);
                    vec3 c = color.rgb;

                    // Noir et blanc sauf le rouge : part du rouge dans la couleur, indépendante de la luminosité
                    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
                    float redness = (c.r - max(c.g, c.b)) / max(c.r, 0.0001);
                    float redMask = smoothstep(redThreshold, redThreshold + redSoftness, redness);
                    c = mix(vec3(lum), c, mix(saturation, redSaturation, redMask));

                    // Contraste autour d'un pivot (scène sombre : pivot bas)
                    c = max((c - contrastPivot) * contrast + contrastPivot, 0.0);

                    // Vignette : 0 au centre, 1 dans les coins
                    float d = length(vUv - 0.5) * 1.41421;
                    c *= 1.0 - vignetteStrength * smoothstep(vignetteRadius, vignetteRadius + vignetteSoftness, d);

                    // Grain animé, en blocs de grainSize pixels
                    vec2 cell = floor(gl_FragCoord.xy / grainSize);
                    float n = hash(cell + fract(time * 7.13) * 431.7) - 0.5;
                    c += n * grain;

                    gl_FragColor = vec4(c, 1.0);
                }
            `,
            defines: {},
            depthTest: false,
            depthWrite: false,
        });
        this.applySettings();

        const mesh = new THREE.Mesh(geometry, this.material);
        mesh.frustumCulled = false;
        this.scene = new THREE.Scene();
        this.scene.add(mesh);
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }

    // Recopie config.post dans les uniforms (et le define du flou)
    applySettings() {
        const p = config.post;
        const u = this.material.uniforms;
        u.exposure.value = p.exposure;
        u.saturation.value = p.saturation;
        u.redThreshold.value = p.red.threshold;
        u.redSoftness.value = p.red.softness;
        u.redSaturation.value = p.red.saturation;
        u.contrast.value = p.contrast;
        u.contrastPivot.value = p.contrastPivot;
        u.vignetteStrength.value = p.vignette.strength;
        u.vignetteRadius.value = p.vignette.radius;
        u.vignetteSoftness.value = p.vignette.softness;
        u.grain.value = p.grain.amount;
        u.grainSize.value = p.grain.size * this.sizes.pixelRatio;
        u.dofStart.value = p.dof.start;
        u.dofEnd.value = p.dof.end;
        u.dofRadius.value = p.dof.radius * this.targetScale;

        // Defines : changer le flou recompile le shader (seulement depuis lil-gui)
        const defines = this.material.defines;
        const hasDof = "USE_DOF" in defines;
        if (hasDof !== p.dof.enabled || defines.DOF_SAMPLES !== p.dof.samples) {
            if (p.dof.enabled) defines.USE_DOF = "";
            else delete defines.USE_DOF;
            defines.DOF_SAMPLES = p.dof.samples;
            this.material.needsUpdate = true;
        }
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const p = config.post;
        const apply = () => this.applySettings();
        const folder = debug.gui.addFolder("Post-traitement");
        folder.add(p, "enabled").name("actif");
        const rebuild = () => this.rebuildTarget();
        folder.add(p, "resolutionScale", 0.5, 1, 0.05).name("résolution de la scène").onFinishChange(rebuild);
        folder.add(p, "samples", [0, 2, 4]).name("MSAA").onChange(rebuild);
        folder.add(p, "halfFloat").name("demi-flottants").onChange(rebuild);
        folder.add(p, "exposure", 0, 4, 0.05).name("exposition").onChange(apply);
        folder.add(p, "saturation", 0, 1, 0.01).name("saturation (hors rouge)").onChange(apply);
        folder.add(p.red, "threshold", 0, 1, 0.01).name("rouge : seuil").onChange(apply);
        folder.add(p.red, "softness", 0.01, 1, 0.01).name("rouge : douceur").onChange(apply);
        folder.add(p.red, "saturation", 0, 2, 0.01).name("rouge : saturation").onChange(apply);
        folder.add(p, "contrast", 0.5, 2.5, 0.01).name("contraste").onChange(apply);
        folder.add(p, "contrastPivot", 0, 1, 0.01).name("contraste : pivot").onChange(apply);
        folder.add(p.vignette, "strength", 0, 1, 0.01).name("vignette : force").onChange(apply);
        folder.add(p.vignette, "radius", 0, 1, 0.01).name("vignette : rayon").onChange(apply);
        folder.add(p.vignette, "softness", 0.01, 1, 0.01).name("vignette : douceur").onChange(apply);
        folder.add(p.grain, "amount", 0, 0.3, 0.005).name("grain : force").onChange(apply);
        folder.add(p.grain, "size", 1, 4, 0.5).name("grain : taille (px)").onChange(apply);
        folder.add(p.dof, "enabled").name("flou premier plan").onChange(apply);
        folder.add(p.dof, "start", 0, 60, 0.5).name("flou : net au-delà de (m)").onChange(apply);
        folder.add(p.dof, "end", 0, 60, 0.5).name("flou : max en deçà de (m)").onChange(apply);
        folder.add(p.dof, "radius", 0, 20, 0.5).name("flou : rayon (px)").onChange(apply);
        folder.add(p.dof, "samples", [4, 6, 8, 12, 16]).name("flou : échantillons").onChange(apply);
    }

    resize() {
        const width = Math.floor(this.sizes.width * this.targetScale);
        const height = Math.floor(this.sizes.height * this.targetScale);
        this.target.setSize(width, height);
        this.material.uniforms.resolution.value.set(width, height);
        this.applySettings(); // le pixelRatio a pu changer
    }

    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
        const u = this.material.uniforms;
        u.time.value = this.experience.time.elapsed / 1000;
        u.cameraNear.value = camera.near;
        u.cameraFar.value = camera.far;

        this.renderer.setRenderTarget(this.target);
        this.renderer.render(scene, camera);
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.camera);
    }
}
