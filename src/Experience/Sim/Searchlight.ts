import config from "../config";
import type Boat from "./Boat";
import type Dynamo from "./Dynamo";
import type InputState from "./InputState";

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

// Ramène un angle dans [-π, π]
export function wrapAngle(a: number) {
    return a - TWO_PI * Math.round(a / TWO_PI);
}

export type AimMode = "mouse" | "keyboard";

// Projecteur du bateau, orienté par l'éclaireur, simulé au pas fixe : la simulation sait ce qui
// est éclairé (les tentacules fuient la lumière). La vue (World/Lamp) l'affiche en interpolant.
// Visée à la souris : point visé sur l'eau (Input/Mouse). Visée aux flèches : angle par rapport
// au cap (←→) et distance (↑↓) qui avancent à vitesse fixe. La dernière entrée utilisée l'emporte.
// La cible est limitée en angle par rapport au cap et en distance, puis la direction réelle
// rattrape la direction visée avec une vitesse de rotation max (angles mesurés comme le cap :
// 0 = +Z, croissant vers +X). Mise au point : plus la cible est loin, plus le cône est étroit.
export default class Searchlight {
    // Pivot du projecteur sur le toit (2D, sans la flottaison)
    x = 0;
    z = 0;

    // Direction réelle, en coordonnées monde
    angle = 0; // rad, même convention que le cap
    distance = 0; // m, distance horizontale entre le pivot et la cible
    prevAngle = 0;
    prevDistance = 0;
    power = 1; // puissance (0 à 1), d'après la charge de la dynamo
    rangeFactor = 1; // part de la portée (mur de brume), écrite avant chaque pas
    range = config.lamp.range; // portée courante (m) : config.lamp.range × rangeFactor

    // Source de la visée
    mode: AimMode = "mouse";
    keyRelative = 0; // visée aux flèches : angle par rapport au cap (rad)
    keyDistance = 0; // visée aux flèches : distance (m)
    ready = false; // premier pas : pas d'inertie

    // Lecture debug
    aimAngleFromHeading = 0; // degrés
    aimDistance = 0;
    coneAngle = 0; // demi-angle courant (degrés)

    // Un pas de simulation de durée dt (s)
    step(dt: number, input: InputState, boat: Boat, dynamo: Dynamo) {
        const c = config.lamp;
        this.prevAngle = this.angle;
        this.prevDistance = this.distance;

        const heading = boat.heading;
        const m = config.boat.model;
        const forward = m.cabin.offset + m.searchlight.offset;
        this.x = boat.x + Math.sin(heading) * forward;
        this.z = boat.z + Math.cos(heading) * forward;
        const maxRelative = c.maxAngleFromHeading * DEG;
        const range = c.range * this.rangeFactor;
        const minDistance = Math.min(c.minTargetDistance, range);
        this.range = range;

        // Source de la visée : la dernière entrée utilisée l'emporte
        if (input.aimMoved) this.mode = "mouse";
        if (input.lampTurn !== 0 || input.lampFocus !== 0) {
            if (this.mode !== "keyboard") {
                // On repart de la direction actuelle de la lampe
                this.keyRelative = this.ready ? wrapAngle(this.angle - heading) : 0;
                this.keyDistance = this.ready ? this.distance : range * 0.5;
            }
            this.mode = "keyboard";
        }

        let aimAngle: number;
        let aimDistance: number;
        if (this.mode === "keyboard") {
            const k = c.keyboard;
            this.keyRelative += input.lampTurn * k.turnSpeed * DEG * dt;
            this.keyRelative = Math.min(maxRelative, Math.max(-maxRelative, this.keyRelative));
            this.keyDistance += input.lampFocus * k.focusSpeed * dt;
            this.keyDistance = Math.min(range, Math.max(minDistance, this.keyDistance));
            aimAngle = heading + this.keyRelative;
            aimDistance = this.keyDistance;
        } else {
            const dx = input.aimX - this.x;
            const dz = input.aimZ - this.z;
            aimAngle = Math.atan2(dx, dz);
            aimDistance = Math.sqrt(dx * dx + dz * dz);
        }

        // Limites : angle par rapport au cap, puis distance
        const relative = Math.min(maxRelative, Math.max(-maxRelative, wrapAngle(aimAngle - heading)));
        aimAngle = heading + relative;
        aimDistance = Math.min(range, Math.max(minDistance, aimDistance));
        this.aimAngleFromHeading = relative / DEG;
        this.aimDistance = aimDistance;

        // Inertie : rotation à vitesse max vers la direction visée, distance amortie
        if (!this.ready) {
            this.angle = this.prevAngle = aimAngle;
            this.distance = this.prevDistance = aimDistance;
            this.ready = true;
        } else {
            const maxTurn = c.turnRate * DEG * dt;
            const delta = wrapAngle(aimAngle - this.angle);
            this.angle += Math.min(maxTurn, Math.max(-maxTurn, delta));
            this.distance += (aimDistance - this.distance) * (1 - Math.exp(-c.distanceResponse * dt));
        }

        // Le bateau peut tourner plus vite que la lampe : on la garde dans le débattement
        const current = Math.min(maxRelative, Math.max(-maxRelative, wrapAngle(this.angle - heading)));
        this.angle = heading + current;

        this.coneAngle = this.coneAngleAt(this.distance);
        this.power = dynamo.power();
    }

    // Demi-angle du cône (degrés) pour une distance de cible : loin → étroit, près → large
    coneAngleAt(distance: number) {
        const c = config.lamp;
        const span = c.range - c.minTargetDistance;
        const focus = span > 0 ? Math.min(1, Math.max(0, (distance - c.minTargetDistance) / span)) : 1;
        return c.angleWide + (c.angleNarrow - c.angleWide) * focus;
    }

    // Un cercle (x, z, rayon) est-il dans le faisceau ? (vu de dessus, jusqu'à la portée)
    isLit(x: number, z: number, radius: number) {
        const c = config.lamp;
        if (this.power < c.litMinPower) return false;
        const dx = x - this.x;
        const dz = z - this.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > this.range + radius) return false;
        if (d <= radius) return true;
        const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.angle));
        return off < this.coneAngle * DEG + Math.asin(radius / d);
    }

    // Interpolation pour le rendu
    lerpAngle(alpha: number) {
        return this.prevAngle + (this.angle - this.prevAngle) * alpha;
    }

    lerpDistance(alpha: number) {
        return this.prevDistance + (this.distance - this.prevDistance) * alpha;
    }

    reset() {
        this.ready = false;
        this.mode = "mouse";
        this.rangeFactor = 1;
        this.range = config.lamp.range;
        this.power = 1;
    }
}
