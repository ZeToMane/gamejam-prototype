import config from "../config";
import type InputState from "./InputState";

const DEG = Math.PI / 180;

// Bateau en 2D (plan XZ). Cap 0 = vers +Z, cap croissant = vers +X (donc virage à gauche).
export default class Boat {
    x = 0;
    z = 0;
    heading = 0; // rad, jamais ramené dans [-π, π]
    speed = 0; // vitesse le long du cap (m/s), négative en marche arrière
    vx = 0; // vitesse réelle (dérive)
    vz = 0;
    angularVelocity = 0; // rad/s, positif = vers la gauche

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

        // Gaz : accélération, freinage / marche arrière, frottement
        const push = input.throttle > 0 ? c.acceleration : c.brakeAcceleration;
        this.speed += (push * input.throttle - c.drag * this.speed) * dt;
        const maxBackward = c.maxSpeedForward * c.maxSpeedBackwardRatio;
        this.speed = Math.min(c.maxSpeedForward, Math.max(-maxBackward, this.speed));

        // Barre : quasi nulle à l'arrêt, inversée en marche arrière. Droite = cap qui diminue.
        const speedFactor = Math.min(1, Math.max(-1, this.speed / c.turnSpeedRef));
        const targetTurn = -input.steer * c.turnRate * DEG * speedFactor;
        this.angularVelocity += (targetTurn - this.angularVelocity) * (1 - Math.exp(-c.turnResponse * dt));
        this.heading += this.angularVelocity * dt;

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
