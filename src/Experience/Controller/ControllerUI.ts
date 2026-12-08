import Experience from "../Experience";
import SerialConnection from "./SerialConnection";

/**
 * Debug toolbar: connect button, recenter button (or "C" key), live values.
 */
export default class ControllerUI {
    experience: Experience;
    controller: Experience["controller"];
    connectButton: HTMLButtonElement;
    recenterButton: HTMLButtonElement;
    status: HTMLSpanElement;
    isCalibrating = false;

    constructor() {
        this.experience = Experience.instance;
        this.controller = this.experience.controller;

        this.connectButton = document.getElementById("controller-connect") as HTMLButtonElement;
        this.recenterButton = document.getElementById("controller-recenter") as HTMLButtonElement;
        this.status = document.getElementById("controller-status") as HTMLSpanElement;

        if (!SerialConnection.isSupported()) {
            this.connectButton.disabled = true;
            this.status.textContent = "Web Serial unsupported (use Chrome or Edge)";
            return;
        }

        this.connectButton.addEventListener("click", () => this.connect());
        this.recenterButton.addEventListener("click", () => this.controller.recenter());
        window.addEventListener("keydown", (event) => {
            if (event.key.toLowerCase() === "c" && this.controller.isConnected) {
                this.controller.recenter();
            }
        });

        this.controller.on("connected", () => this.setConnected(true));
        this.controller.on("disconnected", () => this.setConnected(false));
        this.controller.on("calibrating", () => {
            this.isCalibrating = true;
            this.status.textContent = "calibrating…";
        });
        this.controller.on("calibrated", () => (this.isCalibrating = false));
    }

    async connect() {
        try {
            await this.controller.connect();
        } catch (error) {
            console.error(error);
        }
    }

    setConnected(connected: boolean) {
        this.connectButton.disabled = connected;
        this.recenterButton.disabled = !connected;
        if (!connected) this.status.textContent = "disconnected";
    }

    update() {
        if (!this.controller.isConnected || this.isCalibrating) return;
        const { moveAmount, raw } = this.controller.dynamo;
        this.status.textContent = `moveAmount: ${moveAmount.toFixed(2)} (raw: ${raw.toFixed(1)})`;
    }
}
