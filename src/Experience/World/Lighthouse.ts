import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import BeamMaterial from "./BeamMaterial";

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const HALO_TEXTURE_SIZE = 128;

// Phare au bout du chemin garanti. Purement visuel : la hitbox est dans Sim/Collision.
// - tour légèrement conique, soumise au brouillard : n'apparaît qu'en approchant ;
// - lanterne et halo sans brouillard : visibles dès le départ ;
// - deux faisceaux opposés qui tournent autour de l'axe vertical ;
// - flash : le halo s'intensifie quand un faisceau pointe vers la caméra.
export default class Lighthouse {
    experience: Experience;
    scene: THREE.Scene;
    group!: THREE.Group;
    tower!: THREE.Mesh;
    towerMaterial!: THREE.MeshStandardMaterial;
    lantern!: THREE.Mesh;
    lanternMaterial!: THREE.MeshBasicMaterial;
    halo!: THREE.Sprite;
    haloMaterial!: THREE.SpriteMaterial;
    haloColor = new THREE.Color();
    pivot!: THREE.Group;
    beamMaterial!: BeamMaterial;
    beams: THREE.Mesh[] = [];

    levelVersion = -1;
    flash = 0; // lecture debug

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;

        this.group = new THREE.Group();
        this.scene.add(this.group);
        this.setTower();
        this.setLantern();
        this.setHalo();
        this.setBeams();
        this.applySettings();
        this.setDebug();
    }

    setTower() {
        this.towerMaterial = new THREE.MeshStandardMaterial();
        this.tower = new THREE.Mesh(this.createTowerGeometry(), this.towerMaterial);
        this.group.add(this.tower);
    }

    // Cylindre légèrement conique, base enfoncée sous l'eau, sommet à towerHeight
    createTowerGeometry() {
        const c = config.lighthouse;
        const height = c.towerHeight + c.towerSink;
        const geometry = new THREE.CylinderGeometry(c.towerRadius * c.towerTopRatio, c.towerRadius, height, c.towerSegments);
        geometry.translate(0, height / 2 - c.towerSink, 0);
        return geometry;
    }

    setLantern() {
        this.lanternMaterial = new THREE.MeshBasicMaterial({ fog: false });
        this.lantern = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16), this.lanternMaterial);
        this.group.add(this.lantern);
    }

    // Sprite additif, taille fixe à l'écran. Texture : dégradé radial dessiné une fois.
    setHalo() {
        const canvas = document.createElement("canvas");
        canvas.width = HALO_TEXTURE_SIZE;
        canvas.height = HALO_TEXTURE_SIZE;
        const context = canvas.getContext("2d")!;
        const r = HALO_TEXTURE_SIZE / 2;
        const gradient = context.createRadialGradient(r, r, 0, r, r, r);
        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.2, "rgba(255,255,255,0.6)");
        gradient.addColorStop(0.5, "rgba(255,255,255,0.15)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, HALO_TEXTURE_SIZE, HALO_TEXTURE_SIZE);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;

        this.haloMaterial = new THREE.SpriteMaterial({
            map: texture,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            transparent: true,
            fog: false,
            sizeAttenuation: false,
        });
        this.halo = new THREE.Sprite(this.haloMaterial);
        this.halo.renderOrder = 1; // après la lanterne
        this.group.add(this.halo);
    }

    // Deux cônes opposés sur un pivot qui tourne autour de y. Ordre YXZ : l'inclinaison (x)
    // s'applique avant le demi-tour (y), les deux faisceaux penchent donc vers la mer.
    setBeams() {
        const c = config.lighthouse.beam;
        this.pivot = new THREE.Group();
        this.group.add(this.pivot);
        this.beamMaterial = new BeamMaterial(c);
        const geometry = BeamMaterial.createGeometry(c.radialSegments);
        for (let i = 0; i < 2; i++) {
            const beam = new THREE.Mesh(geometry, this.beamMaterial);
            beam.rotation.order = "YXZ";
            beam.rotation.y = i * Math.PI;
            this.pivot.add(beam);
            this.beams.push(beam);
        }
    }

    applySettings() {
        const c = config.lighthouse;
        this.towerMaterial.color.set(c.towerColor);
        this.towerMaterial.roughness = c.towerRoughness;

        const lanternY = c.towerHeight + c.lanternHeight / 2;
        this.lantern.position.y = lanternY;
        this.lantern.scale.set(c.lanternRadius, c.lanternHeight, c.lanternRadius);
        this.lanternMaterial.color.set(c.lanternColor);

        this.halo.position.y = lanternY;
        this.haloColor.set(c.halo.color);

        this.pivot.position.y = lanternY;
        this.beamMaterial.apply(c.beam);
        const radius = Math.tan(c.beam.angle * DEG) * c.beam.length;
        for (const beam of this.beams) {
            beam.scale.set(radius, radius, c.beam.length);
            beam.rotation.x = c.beam.tilt * DEG;
        }
    }

    rebuildTower() {
        this.tower.geometry.dispose();
        this.tower.geometry = this.createTowerGeometry();
        this.applySettings();
    }

    setDebug() {
        const debug = this.experience.debug;
        if (!debug.active) return;

        const c = config.lighthouse;
        const apply = () => this.applySettings();
        const rebuild = () => this.rebuildTower();
        const folder = debug.gui.addFolder("Phare");
        folder.add(this, "flash").name("flash").listen().disable();
        folder.add(c, "turnPeriod", 1, 30, 0.5).name("période (s / tour)");
        folder.add(c, "towerRadius", 1, 10, 0.1).name("rayon tour").onChange(rebuild);
        folder.add(c, "towerHeight", 5, 60, 0.5).name("hauteur tour").onChange(rebuild);
        folder.add(c, "towerTopRatio", 0.3, 1, 0.01).name("conicité").onChange(rebuild);
        folder.addColor(c, "towerColor").name("couleur tour").onChange(apply);
        folder.add(c, "hitboxFactor", 0.8, 2, 0.05).name("facteur hitbox");
        folder.add(c, "lanternRadius", 0.5, 5, 0.1).name("rayon lanterne").onChange(apply);
        folder.add(c, "lanternHeight", 0.5, 6, 0.1).name("hauteur lanterne").onChange(apply);
        folder.addColor(c, "lanternColor").name("couleur lanterne").onChange(apply);

        const halo = folder.addFolder("Halo");
        halo.addColor(c.halo, "color").name("couleur").onChange(apply);
        halo.add(c.halo, "size", 0.005, 0.4, 0.005).name("taille");
        halo.add(c.halo, "intensity", 0, 2, 0.01).name("intensité");
        halo.add(c.halo, "flashIntensity", 0, 5, 0.05).name("flash : intensité");
        halo.add(c.halo, "flashSize", 0, 5, 0.05).name("flash : taille");
        halo.add(c.halo, "flashAngle", 1, 45, 0.5).name("flash : angle (°)");

        const beam = folder.addFolder("Faisceaux");
        beam.addColor(c.beam, "color").name("couleur").onChange(apply);
        beam.add(c.beam, "intensity", 0, 2, 0.01).name("intensité").onChange(apply);
        beam.add(c.beam, "lengthFalloff", 0.1, 6, 0.05).name("baisse longueur").onChange(apply);
        beam.add(c.beam, "edgeFalloff", 0.1, 8, 0.05).name("baisse bords").onChange(apply);
        beam.add(c.beam, "fog").name("brouillard").onChange(apply);
        beam.add(c.beam, "length", 20, 600, 5).name("longueur").onChange(apply);
        beam.add(c.beam, "angle", 1, 20, 0.5).name("demi-angle (°)").onChange(apply);
        beam.add(c.beam, "tilt", -10, 20, 0.5).name("inclinaison (°)").onChange(apply);
    }

    update() {
        const { level, time } = this.experience;
        const c = config.lighthouse;

        // Au bout du chemin garanti, replacé si le niveau est régénéré
        if (this.levelVersion !== level.version) {
            this.group.position.set(level.endX, 0, level.endZ);
            this.levelVersion = level.version;
        }

        // Rotation des faisceaux (angle mesuré comme le cap : 0 = +Z)
        const angle = ((time.elapsed / 1000 / c.turnPeriod) % 1) * TWO_PI;
        this.pivot.rotation.y = angle;

        // Flash : écart horizontal entre le faisceau le plus proche et la direction de la caméra
        const camera = this.experience.camera.instance.position;
        const dx = camera.x - this.group.position.x;
        const dz = camera.z - this.group.position.z;
        const length = Math.sqrt(dx * dx + dz * dz);
        let flash = 0;
        if (length > 1e-6) {
            // |cos| : les deux faisceaux sont opposés
            const cos = Math.abs((Math.sin(angle) * dx + Math.cos(angle) * dz) / length);
            const gap = Math.acos(Math.min(1, cos));
            const t = Math.max(0, 1 - gap / (c.halo.flashAngle * DEG));
            flash = t * t;
        }
        this.flash = flash;

        // Victoire : halo et faisceaux montent en éclat
        const game = this.experience.game;
        const g = config.game;
        const glow = game.state === "won" ? 1 + (g.winGlow - 1) * Math.min(1, game.stateTime / g.winGlowDuration) : 1;
        this.beamMaterial.uniforms.uIntensity.value = c.beam.intensity * glow;

        this.haloMaterial.color
            .copy(this.haloColor)
            .multiplyScalar((c.halo.intensity + flash * c.halo.flashIntensity) * glow);
        this.halo.scale.setScalar(c.halo.size * (1 + flash * c.halo.flashSize));
    }
}
