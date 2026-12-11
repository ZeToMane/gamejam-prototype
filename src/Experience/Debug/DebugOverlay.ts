import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import { TentacleState } from "../Sim/Tentacles";

const SEGMENTS = 24;
const DEAD_END_SEGMENTS = 10; // segments pour tracer l'axe d'un cul-de-sac (+ 1 pour sa sortie)
const BRANCH_SEGMENTS = 20; // segments pour tracer une route secondaire (axe + 2 bords)

// Touche H : dessine les cercles de collision (bateau, rochers, phare, tentacules) et les murs.
export default class DebugOverlay {
    experience: Experience;
    scene: THREE.Scene;
    lines!: THREE.LineSegments;
    positions!: Float32Array;
    maxCircles = 3 + config.rocks.maxActive + 1 + config.tentacles.max; // bateau, rochers, phare, tentacules
    pathLines!: THREE.LineSegments;
    pathPositions!: Float32Array;
    probe!: THREE.Mesh;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;

        this.setLines();
        this.setPathLines();
        this.setProbe();
        window.addEventListener("keydown", (e) => {
            const key = e.key.toLowerCase();
            if (key === "h") this.lines.visible = !this.lines.visible;
            if (key === "p") this.pathLines.visible = !this.pathLines.visible;
        });
    }

    // Petit cube posé à la hauteur de l'eau calculée sur le CPU : il doit coller à la surface du shader
    setProbe() {
        const c = config.debug;
        this.probe = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshBasicMaterial({ color: "#3bff9d", fog: false }),
        );
        this.scene.add(this.probe);

        const folder = this.experience.debug.gui.addFolder("Sonde de vague");
        folder.add(c, "waveProbe").name("afficher");
        folder.add(c, "probeForward", -20, 20, 0.5).name("devant (m)");
        folder.add(c, "probeSide", -20, 20, 0.5).name("côté (m)");
        folder.add(c, "probeSize", 0.05, 2, 0.05).name("taille (m)");
    }

    updateProbe() {
        const c = config.debug;
        this.probe.visible = c.waveProbe;
        if (!c.waveProbe) return;

        const { boat, alpha, world } = this.experience;
        const h = boat.lerpHeading(alpha);
        const x = boat.lerpX(alpha) + Math.sin(h) * c.probeForward + Math.cos(h) * c.probeSide;
        const z = boat.lerpZ(alpha) + Math.cos(h) * c.probeForward - Math.sin(h) * c.probeSide;
        // Centre du cube sur la surface : à moitié immergé
        this.probe.position.set(x, world.waves.heightAt(x, z), z);
        this.probe.scale.setScalar(c.probeSize);
    }

    // Touche P : chemin garanti (jaune), bords du couloir protégé et axe des culs-de-sac.
    // Recalculé seulement quand le niveau change.
    setPathLines() {
        const { level } = this.experience;
        // 3 lignes (axe, bord gauche, bord droit) × (points - 1) segments × 2 sommets,
        // puis l'axe de chaque cul-de-sac possible
        const segments = 3 * (level.pointCount - 1) + level.chunkCount * (DEAD_END_SEGMENTS + 1 + 3 * BRANCH_SEGMENTS);
        this.pathPositions = new Float32Array(segments * 2 * 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(this.pathPositions, 3).setUsage(THREE.DynamicDrawUsage));
        const material = new THREE.LineBasicMaterial({ color: "#ffd23b", depthTest: false, fog: false });
        this.pathLines = new THREE.LineSegments(geometry, material);
        this.pathLines.frustumCulled = false;
        this.pathLines.renderOrder = 998;
        this.pathLines.visible = false;
        this.scene.add(this.pathLines);
        this.updatePathLines();
    }

    // Recalculé quand le niveau change (seed, couloir, chemin)
    private pathVersion = -1;
    private pathCorridor = -1;

    updatePathLines() {
        const { level } = this.experience;
        const half = config.level.corridorWidth / 2;
        const p = this.pathPositions;
        let o = 0;
        for (let k = 0; k < level.pointCount - 1; k++) {
            const ax = level.pathXs[k];
            const az = level.pointZ(k);
            const bx = level.pathXs[k + 1];
            const bz = level.pointZ(k + 1);
            // Normale du segment (dans le plan XZ), pour décaler les bords du couloir
            const len = Math.hypot(bx - ax, bz - az);
            const nx = (bz - az) / len;
            const nz = -(bx - ax) / len;
            for (let side = -1; side <= 1; side++) {
                p[o++] = ax + nx * half * side;
                p[o++] = 0.2;
                p[o++] = az + nz * half * side;
                p[o++] = bx + nx * half * side;
                p[o++] = 0.2;
                p[o++] = bz + nz * half * side;
            }
        }
        // Routes secondaires : axe et bords du couloir (décalés en x, approximation suffisante pour le debug)
        for (let chunk = 0; chunk < level.chunkCount; chunk++) {
            if (level.branchSide[chunk] === 0) continue;
            const start = level.branchStart[chunk];
            const length = level.branchLength[chunk];
            for (let i = 0; i < BRANCH_SEGMENTS; i++) {
                const za = start + (length * i) / BRANCH_SEGMENTS;
                const zb = start + (length * (i + 1)) / BRANCH_SEGMENTS;
                const xa = level.branchX(chunk, za);
                const xb = level.branchX(chunk, zb);
                for (let side = -1; side <= 1; side++) {
                    p[o++] = xa + side * half;
                    p[o++] = 0.2;
                    p[o++] = za;
                    p[o++] = xb + side * half;
                    p[o++] = 0.2;
                    p[o++] = zb;
                }
            }
        }

        for (let chunk = 0; chunk < level.chunkCount; chunk++) {
            if (level.deadEndSide[chunk] === 0) continue;
            const start = level.deadEndStart[chunk];
            const length = level.deadEndLength[chunk];
            for (let i = 0; i < DEAD_END_SEGMENTS; i++) {
                const za = start + (length * i) / DEAD_END_SEGMENTS;
                const zb = start + (length * (i + 1)) / DEAD_END_SEGMENTS;
                p[o++] = level.deadEndX(chunk, za);
                p[o++] = 0.2;
                p[o++] = za;
                p[o++] = level.deadEndX(chunk, zb);
                p[o++] = 0.2;
                p[o++] = zb;
            }
            p[o++] = level.exitX0[chunk];
            p[o++] = 0.2;
            p[o++] = level.exitZ0[chunk];
            p[o++] = level.exitX1[chunk];
            p[o++] = 0.2;
            p[o++] = level.exitZ1[chunk];
        }
        p.fill(0, o);
        const attr = this.pathLines.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.needsUpdate = true;
        this.pathVersion = level.version;
        this.pathCorridor = config.level.corridorWidth;
    }

    setLines() {
        // Cercles + 2 murs, préalloués
        const vertexCount = this.maxCircles * SEGMENTS * 2 + 4;
        this.positions = new Float32Array(vertexCount * 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
        const material = new THREE.LineBasicMaterial({ color: "#ff3b6b", depthTest: false, fog: false });
        this.lines = new THREE.LineSegments(geometry, material);
        this.lines.frustumCulled = false;
        this.lines.renderOrder = 999;
        this.lines.visible = false;
        this.scene.add(this.lines);
    }

    private offset = 0;

    private addCircle(x: number, z: number, r: number) {
        const p = this.positions;
        for (let i = 0; i < SEGMENTS; i++) {
            const a0 = (i / SEGMENTS) * Math.PI * 2;
            const a1 = ((i + 1) / SEGMENTS) * Math.PI * 2;
            p[this.offset++] = x + Math.cos(a0) * r;
            p[this.offset++] = 0.15;
            p[this.offset++] = z + Math.sin(a0) * r;
            p[this.offset++] = x + Math.cos(a1) * r;
            p[this.offset++] = 0.15;
            p[this.offset++] = z + Math.sin(a1) * r;
        }
    }

    private addLine(x: number, z0: number, z1: number) {
        const p = this.positions;
        p[this.offset++] = x;
        p[this.offset++] = 0.15;
        p[this.offset++] = z0;
        p[this.offset++] = x;
        p[this.offset++] = 0.15;
        p[this.offset++] = z1;
    }

    update() {
        const { level } = this.experience;
        if (
            this.pathLines.visible &&
            (this.pathVersion !== level.version || this.pathCorridor !== config.level.corridorWidth)
        ) {
            this.updatePathLines();
        }
        this.updateProbe();

        if (!this.lines.visible) return;
        const { boat, alpha, collision } = this.experience;

        this.offset = 0;
        const x = boat.lerpX(alpha);
        const z = boat.lerpZ(alpha);
        const h = boat.lerpHeading(alpha);
        const spacing = config.boat.hitboxSpacing;
        for (let i = 0; i < 3; i++) {
            this.addCircle(x + Math.sin(h) * spacing * (1 - i), z + Math.cos(h) * spacing * (1 - i), config.boat.hitboxRadius);
        }
        for (let j = 0; j < collision.rockCount; j++) {
            this.addCircle(collision.rockX[j], collision.rockZ[j], collision.rockRadius(j));
        }
        this.addCircle(level.endX, level.endZ, collision.lighthouseRadius());
        // Tentacules : portée pour ceux qui ne sont pas partis, petit cercle pour ceux qui dorment
        const { tentacles } = this.experience;
        for (let i = 0; i < tentacles.count; i++) {
            const state = tentacles.state[i];
            if (state === TentacleState.gone) continue;
            const r = state === TentacleState.dormant ? 0.5 : config.tentacles.reach;
            this.addCircle(tentacles.lerpX(i, alpha), tentacles.lerpZ(i, alpha), r);
        }
        const half = config.level.width / 2;
        this.addLine(-half, z - 100, z + 100);
        this.addLine(half, z - 100, z + 100);

        // Le reste du tampon est dégénéré (0,0,0 → 0,0,0)
        this.positions.fill(0, this.offset);
        const attr = this.lines.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.needsUpdate = true;
    }
}
