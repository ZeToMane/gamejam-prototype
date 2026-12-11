import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import config from "../config";
import Rng from "../Sim/Rng";

// Groupes de colonnes de basalte (prismes à 5-7 faces, sommets en biais), construits au démarrage.
// Un groupe tient dans un cercle de rayon 0,5 (= cercle inscrit d'un rocher de côté 1, donc sa
// hitbox) et va de y = 0 à y = 1 : l'instance le met à l'échelle (côté, hauteur, côté).
// Teinte par colonne dans l'attribut color (matériau en vertexColors), facettes par flatShading.
export default class BasaltGeometry {
    static createVariants(): THREE.BufferGeometry[] {
        const c = config.rocks.columns;
        const rng = new Rng(c.seed);
        const variants: THREE.BufferGeometry[] = [];
        for (let i = 0; i < c.variants; i++) variants.push(BasaltGeometry.createCluster(rng));
        return variants;
    }

    static createCluster(rng: Rng) {
        const c = config.rocks.columns;
        const count = Math.floor(rng.range(c.minCount, c.maxCount + 1));
        const parts: THREE.BufferGeometry[] = [];

        // Colonne centrale la plus large et la plus haute, les autres autour
        for (let i = 0; i < count; i++) {
            const central = i === 0;
            const radius = central ? c.maxRadius : rng.range(c.minRadius, c.maxRadius);
            const reach = 0.5 - radius; // le prisme reste dans le cercle de rayon 0,5
            const angle = rng.range(0, Math.PI * 2);
            const distance = central ? rng.range(0, reach * 0.3) : rng.range(reach * 0.4, reach);
            const x = Math.cos(angle) * distance;
            const z = Math.sin(angle) * distance;
            // Plus on s'éloigne du centre, plus la colonne est basse
            const height = central ? 1 : rng.range(c.minHeight, 1) * (1 - 0.35 * (distance / 0.5));
            const sides = Math.floor(rng.range(c.minSides, c.maxSides + 1));

            const geometry = new THREE.CylinderGeometry(radius, radius * 1.04, height, sides, 1);
            geometry.rotateY(rng.range(0, Math.PI * 2));
            geometry.translate(0, height / 2, 0);

            // Sommet cassé en biais, sans dépasser la hauteur 1
            const tiltAngle = rng.range(0, Math.PI * 2);
            const tiltX = Math.cos(tiltAngle) * c.topTilt;
            const tiltZ = Math.sin(tiltAngle) * c.topTilt;
            const position = geometry.attributes.position;
            for (let v = 0; v < position.count; v++) {
                if (position.getY(v) < height - 1e-4) continue;
                const y = height + position.getX(v) * tiltX + position.getZ(v) * tiltZ - radius * c.topTilt;
                position.setY(v, Math.min(1, y));
            }
            geometry.translate(x, 0, z);

            const shade = 1 - rng.range(0, c.shade);
            const colors = new Float32Array(position.count * 3).fill(shade);
            geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
            parts.push(geometry);
        }

        const merged = mergeGeometries(parts)!;
        for (const part of parts) part.dispose();
        merged.computeVertexNormals();
        merged.computeBoundingSphere();
        return merged;
    }
}
