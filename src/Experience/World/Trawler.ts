import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import config from "../config";

// Petit chalutier, purement visuel, construit au démarrage (et reconstruit en debug quand un
// réglage de forme change). Repère local du bateau : +Z vers l'avant, +X à bâbord, y = 0 au
// bas de la coque. Les matériaux sont créés une seule fois (le brouillard bruité les patche au
// démarrage) ; seules les géométries sont refaites.
// Le projecteur sur le toit : `pivot` tourne autour de Y (lacet), `head` vise la cible
// (Lamp l'oriente à chaque frame), `lens` donne l'origine de la lumière.
export default class Trawler {
    parent: THREE.Object3D;
    model!: THREE.Group;
    pivot!: THREE.Group;
    head!: THREE.Group;
    lens!: THREE.Mesh;

    hullMaterial!: THREE.MeshStandardMaterial;
    deckMaterial!: THREE.MeshStandardMaterial;
    cabinMaterial!: THREE.MeshStandardMaterial;
    trimMaterial!: THREE.MeshStandardMaterial;
    windowMaterial!: THREE.MeshBasicMaterial;
    lensMaterial!: THREE.MeshBasicMaterial;
    portMaterial!: THREE.MeshBasicMaterial;
    starboardMaterial!: THREE.MeshBasicMaterial;
    sternMaterial!: THREE.MeshBasicMaterial;

    constructor(parent: THREE.Object3D) {
        this.parent = parent;
        this.setMaterials();
        this.build();
    }

    setMaterials() {
        this.hullMaterial = new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true });
        this.deckMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 });
        this.cabinMaterial = new THREE.MeshStandardMaterial({ roughness: 0.6 });
        this.trimMaterial = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 });
        // Fenêtres et feux : sans brouillard, restent visibles dans le noir
        this.windowMaterial = new THREE.MeshBasicMaterial({ fog: false });
        this.lensMaterial = new THREE.MeshBasicMaterial({ fog: false });
        this.portMaterial = new THREE.MeshBasicMaterial({ fog: false });
        this.starboardMaterial = new THREE.MeshBasicMaterial({ fog: false });
        this.sternMaterial = new THREE.MeshBasicMaterial({ fog: false });
        this.applyMaterials();
    }

    applyMaterials() {
        const m = config.boat.model;
        const l = config.boat.lights;
        this.hullMaterial.color.set(m.hullColor);
        this.deckMaterial.color.set(m.deckColor);
        this.cabinMaterial.color.set(m.cabinColor);
        this.trimMaterial.color.set(m.trimColor);
        this.windowMaterial.color.set(m.windowColor);
        this.lensMaterial.color.set(config.lamp.color);
        this.portMaterial.color.set(l.port);
        this.starboardMaterial.color.set(l.starboard);
        this.sternMaterial.color.set(l.stern);
        this.hullMaterial.emissive.set(l.hullEmissive);
        this.deckMaterial.emissive.set(l.hullEmissive);
        this.cabinMaterial.emissive.set(l.hullEmissive);
    }

    // (Re)construit toutes les pièces à partir de config.boat.size et config.boat.model
    build() {
        if (this.model) {
            this.parent.remove(this.model);
            this.model.traverse((object) => (object as THREE.Mesh).geometry?.dispose());
        }
        this.model = new THREE.Group();
        this.parent.add(this.model);

        const size = config.boat.size;
        const m = config.boat.model;
        const deckY = size.y;

        // Coque
        this.add(this.createHullGeometry(), [this.deckMaterial, this.hullMaterial], true);

        // Cabine (timonerie), un peu enfoncée dans le pont pour cacher la jonction
        const cab = m.cabin;
        const cabinBottom = deckY - 0.05;
        const cabinTop = deckY + cab.height;
        const cabin = new THREE.BoxGeometry(cab.width, cab.height + 0.05, cab.length);
        cabin.translate(0, (cabinBottom + cabinTop) / 2, cab.offset);
        this.add(cabin, this.cabinMaterial, true);

        // Toit qui déborde un peu
        const roofTop = cabinTop + cab.roofThickness;
        const roof = new THREE.BoxGeometry(cab.width + cab.roofOverhang * 2, cab.roofThickness, cab.length + cab.roofOverhang * 2);
        roof.translate(0, cabinTop + cab.roofThickness / 2, cab.offset);
        this.add(roof, this.trimMaterial, true);

        this.add(this.createWindowsGeometry(cabinBottom), this.windowMaterial, false);

        // Cheminée sur le toit, penchée vers l'arrière
        const ch = m.chimney;
        const chimney = new THREE.CylinderGeometry(ch.radius * 0.85, ch.radius, ch.height, 10);
        chimney.translate(0, ch.height / 2, 0);
        chimney.rotateX(-ch.tilt);
        chimney.translate(0, roofTop - 0.02, cab.offset + ch.offset);
        this.add(chimney, this.trimMaterial, true);

        this.add(this.createRiggingGeometry(deckY), this.trimMaterial, true);
        this.setNavLights(deckY, cabinTop);
        this.setSearchlight(roofTop);
    }

    add(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], castShadow: boolean) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = castShadow; // utile seulement si config.lamp.shadows
        this.model.add(mesh);
        return mesh;
    }

    // Contour vu de dessus (poupe carrée, proue en pointe arrondie) extrudé vers le haut, puis
    // déformé : fond plus étroit que le pont, pont qui remonte vers la proue (tonture)
    createHullGeometry() {
        const size = config.boat.size;
        const m = config.boat.model.hull;
        const halfWidth = size.x / 2;
        const halfLength = size.z / 2;
        const sternHalf = halfWidth * m.sternWidth;
        const bowStart = halfLength - size.z * m.bowLength;

        const shape = new THREE.Shape();
        shape.moveTo(-sternHalf, -halfLength);
        shape.lineTo(sternHalf, -halfLength);
        shape.lineTo(halfWidth, bowStart);
        shape.quadraticCurveTo(halfWidth, halfLength * 0.8, 0, halfLength);
        shape.quadraticCurveTo(-halfWidth, halfLength * 0.8, -halfWidth, bowStart);
        shape.closePath();

        const geometry = new THREE.ExtrudeGeometry(shape, { depth: size.y, bevelEnabled: false, curveSegments: 8 });
        // Forme dans le plan XY, extrusion le long de Z → contour dans XZ, extrusion de y = 0 à size.y
        geometry.rotateX(Math.PI / 2);
        geometry.translate(0, size.y, 0);

        const position = geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
            const y = position.getY(i);
            const z = position.getZ(i);
            const t = y / size.y; // 0 au fond, 1 au pont
            const bow = Math.max(0, z / halfLength);
            position.setX(i, position.getX(i) * (m.bottomWidth + (1 - m.bottomWidth) * t));
            position.setZ(i, z * (m.bottomLength + (1 - m.bottomLength) * t));
            position.setY(i, y + m.sheer * t * bow * bow);
        }
        geometry.computeVertexNormals();
        return geometry;
    }

    // Bandeau à l'avant de la cabine, deux fenêtres de chaque côté, une à l'arrière
    createWindowsGeometry(cabinBottom: number) {
        const cab = config.boat.model.cabin;
        const w = config.boat.model.windows;
        const y = cabinBottom + 0.05 + cab.height * w.height;
        const front = cab.offset + cab.length / 2;
        const back = cab.offset - cab.length / 2;
        const side = cab.width / 2;
        const t = w.thickness;
        const parts: THREE.BufferGeometry[] = [];

        const pane = (sx: number, sy: number, sz: number, x: number, z: number) => {
            const geometry = new THREE.BoxGeometry(sx, sy, sz);
            geometry.translate(x, y, z);
            parts.push(geometry);
        };
        pane(cab.width * 0.8, w.size, t, 0, front);
        pane(cab.width * 0.5, w.size, t, 0, back);
        for (const s of [-1, 1]) {
            for (const k of [-0.22, 0.22]) pane(t, w.size, w.size * 1.3, s * side, cab.offset + k * cab.length);
        }
        const geometry = mergeGeometries(parts);
        parts.forEach((part) => part.dispose());
        return geometry;
    }

    // Mât sur le pont arrière, barre de flèche, et une bôme qui descend vers la poupe
    createRiggingGeometry(deckY: number) {
        const mast = config.boat.model.mast;
        const halfLength = config.boat.size.z / 2;
        const parts: THREE.BufferGeometry[] = [];

        const pole = new THREE.CylinderGeometry(mast.radius * 0.7, mast.radius, mast.height, 6);
        pole.translate(0, deckY + mast.height / 2, mast.offset);
        parts.push(pole);

        const spar = new THREE.CylinderGeometry(mast.radius * 0.6, mast.radius * 0.6, mast.sparWidth, 6);
        spar.rotateZ(Math.PI / 2);
        spar.translate(0, deckY + mast.height * 0.82, mast.offset);
        parts.push(spar);

        // Bôme : du milieu du mât jusqu'au-dessus de la poupe
        const start = new THREE.Vector3(0, deckY + mast.height * 0.5, mast.offset);
        const end = new THREE.Vector3(0, deckY + 0.25, -halfLength + 0.15);
        const direction = end.clone().sub(start);
        const boom = new THREE.CylinderGeometry(mast.radius * 0.6, mast.radius * 0.6, direction.length(), 6);
        boom.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
        boom.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
        parts.push(boom);

        const geometry = mergeGeometries(parts);
        parts.forEach((part) => part.dispose());
        return geometry;
    }

    // Feux de navigation : rouge à bâbord (+X), vert à tribord, sur les flancs de la cabine ;
    // blanc à la poupe
    setNavLights(deckY: number, cabinTop: number) {
        const l = config.boat.lights;
        const cab = config.boat.model.cabin;
        const y = cabinTop - l.size;
        const z = cab.offset + cab.length * 0.3;
        const x = cab.width / 2 + l.size / 2;
        const light = (material: THREE.Material, px: number, py: number, pz: number) => {
            const geometry = new THREE.BoxGeometry(l.size, l.size, l.size);
            geometry.translate(px, py, pz);
            this.add(geometry, material, false);
        };
        light(this.portMaterial, x, y, z);
        light(this.starboardMaterial, -x, y, z);
        light(this.sternMaterial, 0, deckY + l.height, -config.boat.size.z / 2 + l.size);
    }

    // Socle fixe sur le toit, fourche qui tourne avec le pivot, corps cylindrique et vitre
    setSearchlight(roofTop: number) {
        const s = config.boat.model.searchlight;
        const z = config.boat.model.cabin.offset + s.offset;
        const pivotY = roofTop + s.baseHeight + s.radius;

        const base = new THREE.CylinderGeometry(s.radius * 0.5, s.radius * 0.7, s.baseHeight, 8);
        base.translate(0, roofTop + s.baseHeight / 2, z);
        this.add(base, this.trimMaterial, false);

        this.pivot = new THREE.Group();
        this.pivot.position.set(0, pivotY, z);
        this.model.add(this.pivot);

        // Fourche : deux bras de part et d'autre du corps
        const arms: THREE.BufferGeometry[] = [];
        for (const side of [-1, 1]) {
            const arm = new THREE.BoxGeometry(0.03, s.radius * 1.6, 0.06);
            arm.translate(side * (s.radius + 0.025), -s.radius * 0.2, 0);
            arms.push(arm);
        }
        const yoke = new THREE.Mesh(mergeGeometries(arms), this.trimMaterial);
        arms.forEach((arm) => arm.dispose());
        this.pivot.add(yoke);

        this.head = new THREE.Group();
        this.pivot.add(this.head);

        const body = new THREE.CylinderGeometry(s.radius, s.radius * 0.8, s.length, 12);
        body.rotateX(Math.PI / 2); // axe le long de +Z
        this.head.add(new THREE.Mesh(body, this.trimMaterial));

        this.lens = new THREE.Mesh(new THREE.CircleGeometry(s.radius * 0.88, 16), this.lensMaterial);
        this.lens.position.z = s.length / 2 + 0.005;
        this.head.add(this.lens);
    }
}
