import * as THREE from "three";
import Experience from "../Experience";
import config from "../config";
import type InputState from "../Sim/InputState";

const FAR_AIM = 10000; // m, au-delà de toute portée de lampe

// Éclaireur : position du curseur en coordonnées normalisées (-1 à 1, y vers le haut), et point
// visé sur le plan de l'eau (rayon caméra → curseur, intersection directe avec y = 0), que la
// simulation de la lampe lit. La molette tourne la manivelle de la dynamo.
export default class Mouse {
    experience: Experience;
    x = 0;
    y = 0;
    moveCount = 0; // incrémenté à chaque mouvement : la lampe repasse en visée souris
    private wheel = 0; // défilement accumulé (px), converti en tours de manivelle
    private lastMoveCount = 0;

    // Visée (réutilisés à chaque pas)
    private raycaster = new THREE.Raycaster();
    private pointer = new THREE.Vector2();
    private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    private hit = new THREE.Vector3();

    constructor() {
        this.experience = Experience.instance;
        const canvas = this.experience.canvas;

        canvas.addEventListener("pointermove", (e) => {
            this.x = (e.clientX / this.experience.sizes.width) * 2 - 1;
            this.y = -(e.clientY / this.experience.sizes.height) * 2 + 1;
            this.moveCount++;
        });
        // Molette sur toute la fenêtre (le HUD est par-dessus le canvas)
        window.addEventListener(
            "wheel",
            (e) => {
                // Le panneau lil-gui garde son défilement
                if ((e.target as Element).closest?.(".lil-gui")) return;
                // deltaMode 1 = lignes : environ 40 px par ligne
                this.wheel += Math.abs(e.deltaY) * (e.deltaMode === 1 ? 40 : 1);
                e.preventDefault();
            },
            { passive: false },
        );
        canvas.addEventListener("contextmenu", (e) => e.preventDefault());
        canvas.addEventListener("selectstart", (e) => e.preventDefault());
        canvas.style.userSelect = "none";
    }

    // Appelé une fois par pas de simulation, après Keyboard
    update(input: InputState) {
        input.targetX = this.x;
        input.targetY = this.y;
        input.aimMoved = this.moveCount !== this.lastMoveCount;
        this.lastMoveCount = this.moveCount;

        // Point visé sur l'eau ; curseur au-dessus de l'horizon : très loin dans la direction du rayon
        this.pointer.set(this.x, this.y);
        this.raycaster.setFromCamera(this.pointer, this.experience.camera.instance);
        const ray = this.raycaster.ray;
        if (ray.intersectPlane(this.plane, this.hit)) {
            input.aimX = this.hit.x;
            input.aimZ = this.hit.z;
        } else {
            input.aimX = ray.origin.x + ray.direction.x * FAR_AIM;
            input.aimZ = ray.origin.z + ray.direction.z * FAR_AIM;
        }
        const perCrank = config.dynamo.wheelPerCrank;
        if (this.wheel >= perCrank) {
            const cranks = Math.floor(this.wheel / perCrank);
            input.crank += cranks;
            this.wheel -= cranks * perCrank;
        }
    }
}
