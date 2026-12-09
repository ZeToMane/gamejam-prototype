import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";

const SEGMENTS = 24;

// Touche H : dessine les cercles de collision (bateau, rochers) et les murs.
export default class DebugOverlay {
    experience: Experience;
    scene: THREE.Scene;
    lines!: THREE.LineSegments;
    positions!: Float32Array;
    maxCircles = 3 + config.rocks.maxActive;

    constructor() {
        this.experience = Experience.instance;
        this.scene = this.experience.scene;

        this.setLines();
        window.addEventListener("keydown", (e) => {
            if (e.key.toLowerCase() === "h") this.lines.visible = !this.lines.visible;
        });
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
        const half = config.level.width / 2;
        this.addLine(-half, z - 100, z + 100);
        this.addLine(half, z - 100, z + 100);

        // Le reste du tampon est dégénéré (0,0,0 → 0,0,0)
        this.positions.fill(0, this.offset);
        const attr = this.lines.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.needsUpdate = true;
    }
}
