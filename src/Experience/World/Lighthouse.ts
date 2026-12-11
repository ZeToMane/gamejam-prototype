import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import BeamMaterial from "./BeamMaterial";

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const HALO_TEXTURE_SIZE = 128;

// Phare au bout du chemin garanti. Purement visuel : la hitbox est dans Sim/Collision.
// - tour légèrement conique, soumise au brouillard et effacée avec la distance : n'apparaît
//   qu'en approchant (towerHideDistance → towerShowDistance) ;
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
    lanternColor = new THREE.Color();
    baseColor = new THREE.Color();
    pivot!: THREE.Group;
    beamMaterial!: BeamMaterial;
    beams: THREE.Mesh[] = [];
    baseLight!: THREE.PointLight;
    baseLamp!: THREE.Mesh;
    baseLampMaterial!: THREE.MeshBasicMaterial;
    sweepHolders: THREE.Object3D[] = []; // un par faisceau : porte la SpotLight et sa cible
    sweepLights: THREE.SpotLight[] = [];

    levelVersion = -1;
    flash = 0; // lecture debug
    power = 1; // 0 = éteint (blackout), 1 = allumé ; lu par le ciel

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;

        this.group = new THREE.Group();
        this.scene.add(this.group);
        this.setTower();
        this.setLantern();
        this.setHalo();
        this.setBeams();
        this.setBaseLight();
        this.setSweepLights();
        this.applySettings();
        this.setDebug();
    }

    setTower() {
        this.towerMaterial = new THREE.MeshStandardMaterial({ transparent: true });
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

    // Lumière au pied de la tour + petite lanterne visible au même endroit
    setBaseLight() {
        this.baseLight = new THREE.PointLight();
        this.baseLampMaterial = new THREE.MeshBasicMaterial({ fog: false }); // repère visible de loin
        this.baseLamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), this.baseLampMaterial);
        this.group.add(this.baseLight, this.baseLamp);
    }

    // Une SpotLight par faisceau, sur le même pivot tournant. Ordre YXZ comme les faisceaux :
    // le support est incliné (x) puis tourné d'un demi-tour (y) pour le second.
    setSweepLights() {
        for (let i = 0; i < 2; i++) {
            const holder = new THREE.Object3D();
            holder.rotation.order = "YXZ";
            holder.rotation.y = i * Math.PI;
            const light = new THREE.SpotLight();
            const target = new THREE.Object3D();
            target.position.set(0, 0, 100); // le long de +Z local : la direction du faisceau
            light.target = target;
            holder.add(light, target);
            this.pivot.add(holder);
            this.sweepHolders.push(holder);
            this.sweepLights.push(light);
        }
    }

    applySettings() {
        const c = config.lighthouse;
        this.towerMaterial.color.set(c.towerColor);
        this.towerMaterial.roughness = c.towerRoughness;

        const lanternY = c.towerHeight + c.lanternHeight / 2;
        this.lantern.position.y = lanternY;
        this.lantern.scale.set(c.lanternRadius, c.lanternHeight, c.lanternRadius);
        this.lanternColor.set(c.lanternColor);

        this.halo.position.y = lanternY;
        this.haloColor.set(c.halo.color);

        this.pivot.position.y = lanternY;
        this.beamMaterial.apply(c.beam);
        const radius = Math.tan(c.beam.angle * DEG) * c.beam.length;
        for (const beam of this.beams) {
            beam.scale.set(radius, radius, c.beam.length);
            beam.rotation.x = c.beam.tilt * DEG;
        }

        const b = c.base;
        this.baseLight.color.set(b.color);
        this.baseLight.intensity = b.intensity;
        this.baseLight.distance = b.distance;
        this.baseLight.decay = b.decay;
        this.baseLight.position.set(0, b.height, -(c.towerRadius + b.offset));
        this.baseColor.set(b.color);
        this.baseLamp.position.copy(this.baseLight.position);
        this.baseLamp.scale.setScalar(b.lampSize / 0.5);

        const s = c.sweep;
        for (let i = 0; i < 2; i++) {
            const light = this.sweepLights[i];
            light.color.set(s.color);
            light.distance = c.beam.length * 1.5; // un peu au-delà du cône : la tache sur l'eau reste entière
            light.decay = s.decay;
            light.angle = c.beam.angle * DEG;
            light.penumbra = s.penumbra;
            this.sweepHolders[i].rotation.x = c.beam.tilt * DEG;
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
        folder.add(this, "power").name("allumé").listen().disable();
        folder.add(c, "turnPeriod", 1, 30, 0.5).name("période (s / tour)");
        folder.add(c, "towerRadius", 1, 10, 0.1).name("rayon tour").onChange(rebuild);
        folder.add(c, "towerHeight", 5, 60, 0.5).name("hauteur tour").onChange(rebuild);
        folder.add(c, "towerTopRatio", 0.3, 1, 0.01).name("conicité").onChange(rebuild);
        folder.addColor(c, "towerColor").name("couleur tour").onChange(apply);
        folder.add(c, "towerHideDistance", 20, 700, 5).name("tour : invisible au-delà (m)");
        folder.add(c, "towerShowDistance", 0, 700, 5).name("tour : entière en deçà (m)");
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
        beam.add(c.beam, "angle", 1, 30, 0.5).name("demi-angle (°)").onChange(apply);
        beam.add(c.beam, "tilt", -10, 60, 0.5).name("inclinaison (°)").onChange(apply);

        const base = folder.addFolder("Lumière du pied");
        base.addColor(c.base, "color").name("couleur").onChange(apply);
        base.add(c.base, "intensity", 0, 1000, 1).name("intensité").onChange(apply);
        base.add(c.base, "distance", 5, 100, 1).name("portée").onChange(apply);
        base.add(c.base, "decay", 0, 2, 0.05).name("atténuation").onChange(apply);
        base.add(c.base, "height", 0, 20, 0.1).name("hauteur").onChange(apply);
        base.add(c.base, "offset", 0, 10, 0.1).name("écart au mur").onChange(apply);
        base.add(c.base, "lampSize", 0, 2, 0.05).name("taille lanterne").onChange(apply);

        const blackout = folder.addFolder("Extinctions");
        blackout.add(c.blackout, "enabled").name("actives");
        blackout.add(c.blackout, "period", 2, 60, 0.5).name("période (s)");
        blackout.add(c.blackout, "duration", 0.5, 20, 0.1).name("durée éteint (s)");
        blackout.add(c.blackout, "fadeOut", 0, 3, 0.05).name("extinction (s)");
        blackout.add(c.blackout, "fadeIn", 0, 3, 0.05).name("rallumage (s)");
        blackout.add(c.blackout, "ember", 0, 1, 0.01).name("lanterne éteinte");

        const sweep = folder.addFolder("Lumière des projecteurs");
        sweep.addColor(c.sweep, "color").name("couleur").onChange(apply);
        sweep.add(c.sweep, "intensity", 0, 20000, 10).name("intensité");
        sweep.add(c.sweep, "decay", 0, 2, 0.05).name("atténuation").onChange(apply);
        sweep.add(c.sweep, "penumbra", 0, 1, 0.01).name("pénombre").onChange(apply);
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

        // Tour : apparaît en approchant
        const span = c.towerHideDistance - c.towerShowDistance;
        const s = span > 0 ? Math.min(1, Math.max(0, (c.towerHideDistance - length) / span)) : length < c.towerHideDistance ? 1 : 0;
        const opacity = s * s * (3 - 2 * s);
        this.towerMaterial.opacity = opacity;
        this.tower.visible = opacity > 0.001;

        let flash = 0;
        if (length > 1e-6) {
            // |cos| : les deux faisceaux sont opposés
            const cos = Math.abs((Math.sin(angle) * dx + Math.cos(angle) * dz) / length);
            const gap = Math.acos(Math.min(1, cos));
            const t = Math.max(0, 1 - gap / (c.halo.flashAngle * DEG));
            flash = t * t;
        }
        this.flash = flash;

        // Victoire : halo et faisceaux montent en éclat, et le phare reste allumé
        const game = this.experience.game;
        const g = config.game;
        const won = game.state === "won";
        this.power = won ? 1 : this.blackoutPower(time.elapsed / 1000);
        const glow = (won ? 1 + (g.winGlow - 1) * Math.min(1, game.stateTime / g.winGlowDuration) : 1) * this.power;
        this.beamMaterial.uniforms.uIntensity.value = c.beam.intensity * glow;
        this.sweepLights[0].intensity = c.sweep.intensity * glow;
        this.sweepLights[1].intensity = c.sweep.intensity * glow;
        this.baseLight.intensity = c.base.intensity * this.power;
        const lit = c.blackout.ember + (1 - c.blackout.ember) * this.power;
        this.lanternMaterial.color.copy(this.lanternColor).multiplyScalar(lit);
        this.baseLampMaterial.color.copy(this.baseColor).multiplyScalar(lit);

        this.haloMaterial.color
            .copy(this.haloColor)
            .multiplyScalar((c.halo.intensity + flash * c.halo.flashIntensity) * glow);
        this.halo.scale.setScalar(c.halo.size * (1 + flash * c.halo.flashSize));
    }

    // Puissance de la lumière à l'instant t (s) : 1 allumé, 0 éteint, fondus aux bords.
    // L'extinction occupe la fin de chaque période.
    blackoutPower(t: number) {
        const b = config.lighthouse.blackout;
        if (!b.enabled || b.period <= 0) return 1;
        const duration = Math.min(b.duration, b.period);
        const off = (t % b.period) - (b.period - duration); // temps depuis le début de l'extinction
        if (off < 0) return 1;
        const fadeOut = Math.min(b.fadeOut, duration);
        if (off < fadeOut) return 1 - off / fadeOut;
        const back = duration - off; // temps avant la fin de l'extinction
        const fadeIn = Math.min(b.fadeIn, duration - fadeOut);
        if (back < fadeIn) return 1 - back / fadeIn;
        return 0;
    }
}
