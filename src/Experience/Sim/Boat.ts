import config from "../config";
import type InputState from "./InputState";

const DEG = Math.PI / 180;

// Bateau en 2D (plan XZ). Cap 0 = vers +Z, cap croissant = vers +X (donc virage à gauche).
export default class Boat {
    x = 0;
    z = 0;
    heading = 0; // rad, jamais ramené dans [-π, π]
    speed = 0; // vitesse le long du cap (m/s), jamais négative
    vx = 0; // vitesse réelle (dérive)
    vz = 0;
    angularVelocity = 0; // rad/s, positif = vers la gauche
    speedFactor = 1; // multiplie les vitesses visées (mur de brume), écrit avant chaque pas

    // État précédent, pour l'interpolation du rendu
    prevX = 0;
    prevZ = 0;
    prevHeading = 0;

    // Hitbox : 3 cercles alignés sur le cap (proue, milieu, poupe), recalculés à chaque pas
    readonly circleX = new Float64Array(3);
    readonly circleZ = new Float64Array(3);

    constructor(x = 0, z = 0, heading = 0) {
        this.reset(x, z, heading);
    }

    // Replace le bateau à l'arrêt (relance de partie)
    reset(x: number, z: number, heading: number) {
        this.x = this.prevX = x;
        this.z = this.prevZ = z;
        this.heading = this.prevHeading = heading;
        this.stop();
    }

    // Arrêt net : plus aucune vitesse, l'état précédent rejoint l'état courant
    stop() {
        this.prevX = this.x;
        this.prevZ = this.z;
        this.prevHeading = this.heading;
        this.speed = this.vx = this.vz = this.angularVelocity = 0;
        this.updateCircles();
    }

    // Un pas de simulation de durée dt (s)
    step(dt: number, input: InputState) {
        const c = config.boat;

        this.prevX = this.x;
        this.prevZ = this.z;
        this.prevHeading = this.heading;

        // Gaz : le bateau avance toujours. Repos = croisière, gaz = vitesse max,
        // frein = vitesse mini (jamais d'arrêt ni de marche arrière).
        const f = this.speedFactor;
        let target = c.cruiseSpeed * f;
        let rate = this.speed > target ? c.coastDeceleration : c.acceleration;
        if (input.throttle > 0) {
            target = c.maxSpeedForward * f;
            rate = this.speed > target ? c.coastDeceleration : c.acceleration;
        } else if (input.throttle < 0) {
            target = c.minSpeed * f;
            rate = this.speed > target ? c.brakeAcceleration : c.acceleration;
        }
        const change = rate * dt;
        this.speed += Math.min(change, Math.max(-change, target - this.speed));

        // Barre : quasi nulle à l'arrêt. Droite = cap qui diminue.
        const speedFactor = Math.min(1, Math.max(0, this.speed / c.turnSpeedRef));
        const targetTurn = -input.steer * c.turnRate * DEG * speedFactor;
        this.angularVelocity += (targetTurn - this.angularVelocity) * (1 - Math.exp(-c.turnResponse * dt));
        this.heading += this.angularVelocity * dt;

        // Toujours vers l'avant : cap borné autour de +Z, la rotation s'annule contre la limite
        const maxHeading = c.maxHeadingAngle * DEG;
        if (this.heading > maxHeading || this.heading < -maxHeading) {
            this.heading = Math.min(maxHeading, Math.max(-maxHeading, this.heading));
            this.angularVelocity = 0;
        }

        // Dérive : la vitesse réelle rattrape la direction du cap
        const wantedX = Math.sin(this.heading) * this.speed;
        const wantedZ = Math.cos(this.heading) * this.speed;
        const grip = 1 - Math.exp(-c.driftGrip * dt);
        this.vx += (wantedX - this.vx) * grip;
        this.vz += (wantedZ - this.vz) * grip;

        this.x += this.vx * dt;
        this.z += this.vz * dt;
        this.updateCircles();
    }

    // Sort le bateau d'un obstacle (normale vers le bateau, profondeur en m) et renvoie
    // la vitesse qui entre dans l'obstacle avec un rebond amorti (0 = aucun, 1 = parfait)
    bounce(nx: number, nz: number, depth: number, restitution: number) {
        this.x += nx * depth;
        this.z += nz * depth;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
            this.vx -= (1 + restitution) * vn * nx;
            this.vz -= (1 + restitution) * vn * nz;
        }
        this.updateCircles();
    }

    // Choc : ne garde qu'une part de la vitesse (le gaz la fera remonter)
    slowDown(kept: number) {
        this.speed *= kept;
        this.vx *= kept;
        this.vz *= kept;
    }

    updateCircles() {
        const spacing = config.boat.hitboxSpacing;
        const dx = Math.sin(this.heading) * spacing;
        const dz = Math.cos(this.heading) * spacing;
        for (let i = 0; i < 3; i++) {
            this.circleX[i] = this.x + dx * (1 - i); // 0 = proue, 2 = poupe
            this.circleZ[i] = this.z + dz * (1 - i);
        }
    }

    // Valeurs interpolées pour le rendu (alpha entre 0 et 1)
    lerpX(alpha: number) {
        return this.prevX + (this.x - this.prevX) * alpha;
    }

    lerpZ(alpha: number) {
        return this.prevZ + (this.z - this.prevZ) * alpha;
    }

    lerpHeading(alpha: number) {
        return this.prevHeading + (this.heading - this.prevHeading) * alpha;
    }
}
