import * as THREE from "three";
import EventEmitter from "../Utils/EventEmitter";
import SerialConnection from "./SerialConnection";

/**
 * Custom Arduino controller (MPU6050 gyro + dynamo), see /arduino/controller.ino.
 *
 * Serial protocol, one message per line, `key:value` pairs joined by `__`:
 *   type:ready__controller:gyro-dynamo
 *   type:alternative__key:gyro__w:1.0000__x:0.0000__y:0.0000__z:0.0000__moveAmount:-3
 *   type:alternative__key:gyro__event:calibrating | calibrated
 *
 * Read in your game loop:
 *   controller.orientation        smoothed rotation, relative to the recentered pose
 *   controller.dynamo.moveAmount  smoothed dynamo value in -1..1
 *
 * Events: "connected", "ready" (controller name), "calibrating", "calibrated",
 * "recentered", "disconnected".
 */

const ORIENTATION_SMOOTHING = 0.25;

const MOVE_DEADZONE = 2;
const MOVE_MAX = 60;
const MOVE_CURVE = 0.65;
const MOVE_SMOOTHING_UP = 0.18;
const MOVE_SMOOTHING_DOWN = 0.08;
const MOVE_STOP_EPSILON = 0.005;

type Message = Record<string, string>;

export default class Controller extends EventEmitter {
    serial = new SerialConnection();
    isConnected = false;
    name: string | null = null;

    /** Raw orientation relative to the reference pose (no smoothing) */
    relativeOrientation = new THREE.Quaternion();
    /** Smoothed orientation: use this to drive objects */
    orientation = new THREE.Quaternion();

    dynamo = { raw: 0, target: 0, moveAmount: 0 };

    private currentOrientation = new THREE.Quaternion();
    private referenceInverse: THREE.Quaternion | null = null;

    async connect() {
        if (this.isConnected) return;
        if (!SerialConnection.isSupported()) {
            throw new Error("Web Serial is not supported in this browser (use Chrome or Edge)");
        }

        await this.serial.open(
            (line) => this.handleLine(line),
            () => this.handleClose(),
        );

        this.isConnected = true;
        this.trigger("connected");
        this.serial.send("type:ping\n"); // board answers with type:ready
    }

    /** Make the current physical pose the new "forward" */
    recenter() {
        this.referenceInverse = null;
        this.relativeOrientation.identity();
        this.orientation.identity();
        this.trigger("recentered");
    }

    update() {
        this.orientation.slerp(this.relativeOrientation, ORIENTATION_SMOOTHING);
        this.updateDynamo();
    }

    private updateDynamo() {
        const d = this.dynamo;
        const sameSign = d.target * d.moveAmount > 0;
        const decelerating =
            d.target === 0 ||
            (sameSign && Math.abs(d.target) < Math.abs(d.moveAmount));
        const smoothing = decelerating ? MOVE_SMOOTHING_DOWN : MOVE_SMOOTHING_UP;

        d.moveAmount += (d.target - d.moveAmount) * smoothing;

        if (d.target === 0 && Math.abs(d.moveAmount) < MOVE_STOP_EPSILON) {
            d.moveAmount = 0;
        }
    }

    private resetDynamo() {
        this.dynamo.raw = 0;
        this.dynamo.target = 0;
        this.dynamo.moveAmount = 0;
    }

    private handleClose() {
        this.isConnected = false;
        this.name = null;
        this.resetDynamo();
        this.trigger("disconnected");
    }

    private handleLine(line: string) {
        const data = parseMessage(line);

        if (data.type === "ready") {
            this.name = data.controller ?? null;
            this.trigger("ready", [this.name]);
            return;
        }

        if (data.type !== "alternative" || data.key !== "gyro") return;

        if (data.event === "calibrating" || data.event === "calibrated") {
            this.recenter();
            this.resetDynamo();
            this.trigger(data.event);
            return;
        }

        const raw = [data.w, data.x, data.y, data.z, data.moveAmount];
        if (raw.some((v) => !v)) return;

        const values = raw.map(Number);
        if (values.some(Number.isNaN)) return;

        const [w, x, y, z, moveAmount] = values;

        // Remap sensor axes to three.js axes (Y up)
        this.currentOrientation.set(x, z, -y, w).normalize();
        if (!this.referenceInverse) {
            this.referenceInverse = this.currentOrientation.clone().invert();
        }
        this.relativeOrientation
            .copy(this.referenceInverse)
            .multiply(this.currentOrientation);

        this.dynamo.raw = moveAmount || 0;
        this.dynamo.target = normalizeMoveAmount(moveAmount);
    }
}

function parseMessage(line: string): Message {
    const data: Message = {};
    for (const part of line.split("__")) {
        const separatorIndex = part.indexOf(":");
        if (separatorIndex === -1) continue;
        data[part.slice(0, separatorIndex)] = part.slice(separatorIndex + 1);
    }
    return data;
}

function normalizeMoveAmount(raw: number) {
    const abs = Math.abs(raw);
    if (abs <= MOVE_DEADZONE) return 0;

    const linear = Math.min(1, (abs - MOVE_DEADZONE) / (MOVE_MAX - MOVE_DEADZONE));
    return Math.sign(raw) * Math.pow(linear, MOVE_CURVE);
}
