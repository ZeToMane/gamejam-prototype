import * as THREE from "three";
import Sizes from "./Utils/Sizes";
import Time from "./Utils/Time";
import Resources from "./Utils/Resources";
import SoundManager, { type SoundManifest } from "./Utils/SoundManager";
import Debug from "./Debug/Debug";
import Controller from "./Controller/Controller";
import ControllerUI from "./Controller/ControllerUI";
import Camera from "./Camera";
import Renderer from "./Renderer";
import World from "./World/World";
import sources from "./sources";
import config from "./config";
import InputState from "./Sim/InputState";
import Rng, { deriveSeed } from "./Sim/Rng";
import Keyboard from "./Input/Keyboard";
import Mouse from "./Input/Mouse";
import Boat from "./Sim/Boat";
import Game from "./Sim/Game";
import Collision from "./Sim/Collision";
import Level from "./Sim/Level";
import Chunks from "./Sim/Chunks";
import Hud from "./Hud/Hud";

export default class Experience {
    static instance: Experience;

    canvas!: HTMLCanvasElement;
    sizes!: Sizes;
    time!: Time;
    debug!: Debug;
    scene!: THREE.Scene;
    resources!: Resources;
    soundManager!: SoundManager;
    controller!: Controller;
    controllerUI!: ControllerUI;
    camera!: Camera;
    renderer!: Renderer;
    world!: World;
    inputState!: InputState;
    keyboard!: Keyboard;
    mouse!: Mouse;
    boat!: Boat;
    game!: Game;
    collision!: Collision;
    level!: Level;
    chunks!: Chunks;
    hud!: Hud;

    seed!: number;
    accumulator = 0;
    stepCount = 0;
    alpha = 0; // fraction de pas restante, pour l'interpolation du rendu

    constructor(canvas: HTMLCanvasElement) {
        if (Experience.instance) return Experience.instance;
        Experience.instance = this;

        this.canvas = canvas;
        this.sizes = new Sizes();
        this.time = new Time();
        this.debug = new Debug();
        this.scene = new THREE.Scene();
        this.resources = new Resources(sources);

        this.soundManager = new SoundManager();
        const manifest: SoundManifest = {
            music: {}, // e.g. background: "/assets/sounds/background.wav"
            sfx: {},
        };
        this.soundManager.preload(manifest);

        this.setSeed();
        this.inputState = new InputState();
        this.keyboard = new Keyboard();
        this.mouse = new Mouse();
        this.boat = new Boat();
        this.game = new Game();
        this.collision = new Collision();
        this.level = new Level(this.seed);
        this.chunks = new Chunks(this.level, this.collision);
        this.chunks.update(this.boat.z);
        if (this.debug.active) this.checkLevel();
        this.setDebug();

        this.controller = new Controller();
        this.controllerUI = new ControllerUI();

        this.camera = new Camera();
        this.renderer = new Renderer();
        this.world = new World();
        this.hud = new Hud();

        this.sizes.on("resize", () => this.resize());
        this.time.on("tick", () => this.update());
    }

    setSeed() {
        const param = new URLSearchParams(window.location.search).get("seed");
        const value = param === null ? NaN : Number(param);
        this.seed = Number.isFinite(value) ? value : config.seed;

        if (import.meta.env.DEV) this.checkRng();
    }

    // Vérification en dev : même seed → même suite de nombres
    checkRng() {
        const a = new Rng(this.seed);
        const b = new Rng(this.seed);
        let same = true;
        for (let i = 0; i < 100; i++) if (a.next() !== b.next()) same = false;
        console.assert(same, "Rng : même seed, suites différentes");
        console.assert(
            deriveSeed(this.seed, 3) === deriveSeed(this.seed, 3),
            "deriveSeed : résultat non déterministe",
        );
        console.assert(
            deriveSeed(this.seed, 3) !== deriveSeed(this.seed, 4),
            "deriveSeed : deux index donnent la même seed",
        );
    }

    // Vérification en mode debug : même seed → mêmes rochers, aucun rocher dans le couloir
    checkLevel() {
        const check = new Level(0);
        const first = new Float64Array(4 * 64);
        const seeds = 300;
        let corridorOk = true;
        let deterministic = true;
        let maxCount = 0;

        for (let seed = 0; seed < seeds; seed++) {
            check.generate(seed);
            for (let chunk = 0; chunk < check.chunkCount; chunk++) {
                const count = check.generateRocks(chunk);
                maxCount = Math.max(maxCount, count);
                for (let i = 0; i < count; i++) {
                    const reach = check.rockSize[i] * Math.SQRT1_2;
                    if (check.distanceToPath(check.rockX[i], check.rockZ[i]) < config.level.corridorWidth / 2 + reach) {
                        corridorOk = false;
                    }
                    first[i * 4] = check.rockX[i];
                    first[i * 4 + 1] = check.rockZ[i];
                    first[i * 4 + 2] = check.rockSize[i];
                    first[i * 4 + 3] = check.rockRotation[i];
                }
                // Deuxième génération du même chunk : doit être identique
                if (check.generateRocks(chunk) !== count) deterministic = false;
                for (let i = 0; i < count; i++) {
                    if (
                        first[i * 4] !== check.rockX[i] ||
                        first[i * 4 + 1] !== check.rockZ[i] ||
                        first[i * 4 + 2] !== check.rockSize[i] ||
                        first[i * 4 + 3] !== check.rockRotation[i]
                    ) {
                        deterministic = false;
                    }
                }
            }
        }
        console.assert(corridorOk, "Level : un rocher empiète sur le couloir protégé");
        console.assert(deterministic, "Level : même seed, rochers différents");
        console.assert(
            maxCount * (config.level.chunksBehind + 1 + config.level.chunksAhead) <= config.rocks.maxActive,
            "Level : le pool de rochers est trop petit pour les chunks chargés",
        );
    }

    setDebug() {
        if (!this.debug.active) return;

        const folder = this.debug.gui.addFolder("Boucle et entrées");
        folder.add(this, "stepCount").name("pas de simulation").listen().disable();
        folder.add(this, "seed").name("seed").listen().disable();
        folder.add(this.inputState, "throttle").name("throttle").listen().disable();
        folder.add(this.inputState, "steer").name("steer").listen().disable();
        folder.add(this.inputState, "targetX").name("cible x").listen().disable();
        folder.add(this.inputState, "targetY").name("cible y").listen().disable();
        folder.add(config.loop, "maxSteps", 1, 10, 1).name("pas max / frame");

        const physics = this.debug.gui.addFolder("Physique 2D");
        physics.add(this.game, "state").name("état de la partie").listen().disable();
        physics.add(this.game, "started").name("partie démarrée").listen().disable();
        physics.add(config.boat, "hitboxRadius", 0.2, 1.5, 0.05).name("rayon hitbox bateau");
        physics.add(config.boat, "hitboxSpacing", 0.2, 1.5, 0.05).name("espacement cercles");
        physics.add(config.rocks, "hitboxFactor", 0.5, 1.5, 0.05).name("facteur hitbox rochers");
        physics.add(config.walls, "push", 0, 1, 0.05).name("murs : repoussement");
        physics.add(config.walls, "bounce", 0, 1, 0.05).name("murs : rebond");
        physics.add(config.level, "width", 10, 120, 1).name("largeur du niveau");

        const level = this.debug.gui.addFolder("Niveau et chunks");
        level.add(this.collision, "rockCount").name("rochers actifs").listen().disable();
        level.add(this.chunks, "loadedCount").name("chunks chargés").listen().disable();
        level.add(config.level, "corridorWidth", 3, 20, 0.5).name("largeur du couloir");
        level.add(config.level, "pathMaxStep", 0, 8, 0.5).name("chemin : décalage max");
        level.add(config.rocks, "perChunk", 0, 20, 1).name("rochers / chunk");
        level.add(config.rocks, "minGap", 0, 5, 0.5).name("espace min rochers");
        level.add(config.level, "chunksBehind", 0, 3, 1).name("chunks derrière");
        level.add(config.level, "chunksAhead", 1, 5, 1).name("chunks devant");
        level.add({ regenerate: () => this.regenerateLevel() }, "regenerate").name("régénérer le niveau");
    }

    // Applique les réglages du niveau (couloir, densité...) : nouveau chemin, chunks rechargés
    regenerateLevel() {
        this.level.generate(this.seed);
        this.chunks.reload(this.boat.z);
    }

    // Relance instantanée : pools réinitialisés, rien n'est recréé
    restart(seed: number) {
        if (seed !== this.seed) {
            this.seed = seed;
            this.level.generate(seed);
            this.writeSeedInUrl();
        }
        this.boat.reset(0, 0, 0);
        this.game.reset();
        this.chunks.reload(this.boat.z);
        this.accumulator = 0;
        this.alpha = 0;
        this.world.reset();
        this.camera.reset();
    }

    // Garde la seed dans l'URL : recharger la page redonne le même niveau
    writeSeedInUrl() {
        const url = new URL(window.location.href);
        url.searchParams.set("seed", String(this.seed));
        window.history.replaceState(null, "", url);
    }

    newSeed() {
        return Math.floor(Math.random() * 0x7fffffff);
    }

    resize() {
        this.camera.resize();
        this.renderer.resize();
    }

    // Un pas de simulation (60 Hz)
    fixedUpdate() {
        this.keyboard.update(this.inputState);
        this.mouse.update(this.inputState);
        this.game.step(config.loop.step, this.inputState);
        if (this.game.state === "playing") this.boat.step(config.loop.step, this.inputState);
        else this.boat.stop(); // arrêt net à la victoire comme à la défaite
        this.chunks.update(this.boat.z);
        this.collision.step(this.boat, this.game, this.level);
        this.stepCount++;
    }

    update() {
        this.debug.begin();
        this.controller.update();
        this.controllerUI.update();

        // Espace : relance avec la même seed, N : nouvelle seed
        if (this.keyboard.newSeedRequested) this.restart(this.newSeed());
        else if (this.keyboard.restartRequested) this.restart(this.seed);
        this.keyboard.restartRequested = false;
        this.keyboard.newSeedRequested = false;

        // Pas fixe : on injecte le temps écoulé, puis on consomme par pas de config.loop.step
        const { step, maxFrameTime, maxSteps } = config.loop;
        this.accumulator += Math.min(this.time.delta / 1000, maxFrameTime);
        let steps = 0;
        while (this.accumulator >= step && steps < maxSteps) {
            this.fixedUpdate();
            this.accumulator -= step;
            steps++;
        }
        // Si on est trop en retard, on abandonne le surplus plutôt que de rattraper
        if (steps === maxSteps && this.accumulator >= step) this.accumulator = 0;
        this.alpha = this.accumulator / step;

        this.world.update();
        this.camera.update();
        this.hud.update();
        this.renderer.update();
        this.debug.end();
    }
}
