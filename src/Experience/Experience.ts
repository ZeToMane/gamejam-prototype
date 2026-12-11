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
import Dynamo from "./Sim/Dynamo";
import Collision from "./Sim/Collision";
import Level from "./Sim/Level";
import Chunks from "./Sim/Chunks";
import Searchlight from "./Sim/Searchlight";
import Zones from "./Sim/Zones";
import Tentacles from "./Sim/Tentacles";
import FogBanks from "./Sim/FogBanks";
import Horn from "./Sim/Horn";
import Swells from "./Sim/Swells";
import Storm from "./Sim/Storm";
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
    dynamo!: Dynamo;
    collision!: Collision;
    level!: Level;
    chunks!: Chunks;
    searchlight!: Searchlight;
    zones!: Zones;
    tentacles!: Tentacles;
    fogBanks!: FogBanks;
    horn!: Horn;
    swells!: Swells;
    storm!: Storm;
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
        this.dynamo = new Dynamo();
        this.collision = new Collision();
        this.level = new Level(this.seed);
        this.chunks = new Chunks(this.level, this.collision);
        this.chunks.update(this.boat.z);
        this.searchlight = new Searchlight();
        this.zones = new Zones();
        this.zones.reset(this.boat.z);
        this.tentacles = new Tentacles();
        this.tentacles.generate(this.seed);
        this.fogBanks = new FogBanks();
        this.fogBanks.generate(this.seed);
        this.horn = new Horn();
        this.swells = new Swells();
        this.swells.reset(this.seed);
        this.storm = new Storm();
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
        const first = new Float64Array(4 * 96);
        const counts = new Int32Array(check.chunkCount);
        const window = config.level.chunksBehind + 1 + config.level.chunksAhead;
        const seeds = 300;
        let corridorOk = true;
        let exitsOk = true;
        let deterministic = true;
        let maxLoaded = 0; // pire nombre de rochers sur une fenêtre de chunks chargés

        for (let seed = 0; seed < seeds; seed++) {
            check.generate(seed);
            for (let chunk = 0; chunk < check.chunkCount; chunk++) {
                const count = check.generateRocks(chunk);
                counts[chunk] = count;
                for (let i = 0; i < count; i++) {
                    const reach = check.rockSize[i] * Math.SQRT1_2;
                    const clear = config.level.corridorWidth / 2 + reach;
                    if (check.distanceToRoutes(chunk, check.rockX[i], check.rockZ[i], clear) < clear) {
                        corridorOk = false;
                    }
                    const radius = (check.rockSize[i] / 2) * config.rocks.hitboxFactor;
                    if (check.blocksExit(chunk, check.rockX[i], check.rockZ[i], radius - 1e-6)) exitsOk = false;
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
            for (let start = 0; start + window <= check.chunkCount; start++) {
                let sum = 0;
                for (let c = start; c < start + window; c++) sum += counts[c];
                maxLoaded = Math.max(maxLoaded, sum);
            }
        }
        console.assert(corridorOk, "Level : un rocher empiète sur le couloir protégé");
        console.assert(exitsOk, "Level : un rocher bouche la sortie d'un cul-de-sac");
        console.assert(deterministic, "Level : même seed, rochers différents");
        console.assert(
            maxLoaded <= config.rocks.maxActive,
            `Level : le pool de rochers est trop petit pour les chunks chargés (${maxLoaded})`,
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
        folder.add(this.inputState, "lampTurn").name("lampe : pivot").listen().disable();
        folder.add(this.inputState, "lampFocus").name("lampe : loin / près").listen().disable();
        folder.add(config.loop, "maxSteps", 1, 10, 1).name("pas max / frame");

        const d = config.dynamo;
        const dynamo = this.debug.gui.addFolder("Dynamo");
        dynamo.add(this.dynamo, "charge", 0, 1, 0.01).name("charge").listen();
        dynamo.add(d, "infinite").name("charge infinie");
        dynamo.add(d, "drain", 0, 0.2, 0.005).name("perte (/s)");
        dynamo.add(d, "crankCharge", 0, 0.2, 0.005).name("gain par tour");
        dynamo.add(d, "lowCharge", 0, 1, 0.01).name("seuil de faiblesse");
        dynamo.add(d, "wheelPerCrank", 10, 500, 10).name("molette par tour (px)");
        dynamo.add(d, "maxCranksPerStep", 1, 10, 1).name("tours max / pas");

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
        level.add(config.level, "corridorWidth", 1.5, 20, 0.5).name("largeur du couloir");
        level.add(config.level, "pathMaxSlope", 0, 10, 0.5).name("chemin : décalage max");
        level.add(config.level, "pathTurn", 0, 6, 0.1).name("chemin : virages");
        const branch = config.level.branch;
        level.add(branch, "chance", 0, 1, 0.05).name("routes : chance");
        level.add(branch, "minLength", 20, 100, 1).name("routes : long. min");
        level.add(branch, "maxLength", 20, 100, 1).name("routes : long. max");
        level.add(branch, "minAmplitude", 2, 25, 0.5).name("routes : écart min");
        level.add(branch, "maxAmplitude", 2, 25, 0.5).name("routes : écart max");
        const deadEnd = config.level.deadEnd;
        level.add(deadEnd, "chance", 0, 1, 0.05).name("culs-de-sac : chance");
        level.add(deadEnd, "minLength", 10, 50, 1).name("culs-de-sac : long. min");
        level.add(deadEnd, "maxLength", 10, 50, 1).name("culs-de-sac : long. max");
        level.add(deadEnd, "spread", 0.2, 1.5, 0.05).name("culs-de-sac : écart");
        level.add(config.rocks, "perChunk", 0, 20, 1).name("rochers / chunk");
        level.add(config.rocks, "minGap", 0, 5, 0.5).name("espace min rochers");
        level.add(config.level, "chunksBehind", 0, 3, 1).name("chunks derrière");
        level.add(config.level, "chunksAhead", 1, 5, 1).name("chunks devant");
        level.add({ regenerate: () => this.regenerateLevel() }, "regenerate").name("régénérer le niveau");

        const zones = this.debug.gui.addFolder("Zones").close();
        zones.add(this.zones, "current").name("zone actuelle").listen().disable();
        for (const zone of config.zones) {
            const sub = zones.addFolder(zone.name).close();
            sub.add(zone, "start", 0, config.level.length, 5).name("début (m)");
            sub.add(zone, "rocksFactor", 0, 1.5, 0.05).name("densité de rochers");
        }
        zones.add({ regenerate: () => this.regenerateLevel() }, "regenerate").name("régénérer le niveau");

        const f = config.fogBanks;
        const fog = this.debug.gui.addFolder("Mur de brume").close();
        fog.add(this.fogBanks, "density").name("brume au bateau").listen().disable();
        fog.add(this.boat, "speedFactor").name("facteur de vitesse").listen().disable();
        fog.add(this.searchlight, "range").name("portée de la lampe").listen().disable();
        fog.add(f, "count", 0, f.max, 1).name("bandes").onFinishChange(() => this.regenerateLevel());
        fog.add(f, "minLength", 5, 60, 1).name("épaisseur min (m)").onFinishChange(() => this.regenerateLevel());
        fog.add(f, "maxLength", 5, 60, 1).name("épaisseur max (m)").onFinishChange(() => this.regenerateLevel());
        fog.add(f, "fade", 0, 20, 0.5).name("entrée progressive (m)");
        fog.add(f, "speedFactor", 0.1, 1, 0.05).name("vitesse au cœur");
        fog.add(f, "lampRange", 0.1, 1, 0.05).name("portée lampe au cœur");
        fog.add(f, "near", 0, 50, 1).name("affichage : net en deçà (m)");
        fog.add(f, "boost", 0, 10, 0.1).name("affichage : épaississement");
        fog.add(f, "tint", 0, 1, 0.01).name("affichage : part de teinte");
        fog.add(f, "edgeNoise", 0, 30, 0.5).name("affichage : bords ondulés (m)");
        fog.addColor(f, "color").name("affichage : teinte");

        const h = config.horn;
        const horn = this.debug.gui.addFolder("Corne").close();
        horn.add(this.horn, "cooldown").name("recharge restante").listen().disable();
        horn.add(h, "cooldown", 0, 20, 0.5).name("recharge (s)");
        horn.add(h, "radius", 5, 100, 1).name("portée (m)");
        horn.add(h, "speed", 5, 150, 1).name("vitesse de l'onde (m/s)");
        horn.add(h, "glowDuration", 0.2, 8, 0.1).name("durée de la lueur (s)");
        horn.add(h, "intensity", 0, 4, 0.05).name("intensité");
        horn.add(h, "front", 0, 6, 0.1).name("éclat de l'onde");
        horn.add(h, "rim", 0.5, 6, 0.1).name("finesse des arêtes");
        horn.add(h, "fill", 0, 1, 0.01).name("lueur des faces");
        horn.addColor(h, "color").name("couleur");

        const sw = config.swells;
        const swells = this.debug.gui.addFolder("Houle").close();
        swells.add(this.swells, "count").name("rouleaux actifs").listen().disable();
        swells.add(this.swells, "lastImpactAngle").name("dernier écart (°)").listen().disable();
        swells.add(sw, "minInterval", 0.5, 15, 0.5).name("intervalle min (s)");
        swells.add(sw, "maxInterval", 0.5, 15, 0.5).name("intervalle max (s)");
        swells.add(sw, "spawnDistance", 20, 150, 1).name("apparition devant (m)");
        swells.add(sw, "maxAngle", 0, 70, 1).name("angle max (°)");
        swells.add(sw, "minSpeed", 1, 20, 0.5).name("vitesse min (m/s)");
        swells.add(sw, "maxSpeed", 1, 20, 0.5).name("vitesse max (m/s)");
        swells.add(sw, "amplitude", 0, 4, 0.05).name("hauteur (m)");
        swells.add(sw, "width", 0.5, 15, 0.1).name("largeur du profil (m)");
        swells.add(sw, "grow", 0, 5, 0.1).name("montée (s)");
        swells.add(sw, "headOnAngle", 5, 90, 1).name("tolérance de face (°)");
        swells.add(sw, "headOnSpeedKept", 0, 1, 0.05).name("de face : vitesse gardée");
        swells.add(sw, "push", 0, 15, 0.5).name("de travers : poussée (m/s)");
        swells.addColor(sw, "crestColor").name("écume : couleur");
        swells.add(sw, "crestIntensity", 0, 2, 0.01).name("écume : intensité");
        swells.add(sw, "crestSharpness", 0.5, 20, 0.1).name("écume : finesse");

        const st = config.storm;
        const storm = this.debug.gui.addFolder("Tempête").close();
        storm.add(this.storm, "remaining", 0, st.duration, 1).name("chrono restant (s)").listen();
        storm.add(this.storm, "intensity").name("intensité").listen().disable();
        storm.add(st, "duration", 10, 400, 5).name("durée (s, à la relance)");
        storm.add(st, "warning", 0, 120, 1).name("alerte sous (s)");
        storm.add(st, "startIntensity", 0, 1, 0.01).name("intensité au départ");
        storm.add(st, "zoneIntensity", 0, 1, 0.01).name("intensité dans la houle");
        const rain = storm.addFolder("Pluie");
        rain.add(st.rain, "box", 5, 80, 1).name("boîte (m)");
        rain.add(st.rain, "height", 4, 40, 1).name("hauteur (m)");
        rain.add(st.rain, "speed", 2, 60, 1).name("vitesse (m/s)");
        rain.add(st.rain, "length", 0.1, 4, 0.05).name("longueur (m)");
        rain.add(st.rain, "wind", -1, 1, 0.01).name("vent");
        rain.addColor(st.rain, "color").name("couleur");
        rain.add(st.rain, "opacity", 0, 1, 0.01).name("opacité");
        rain.add(st.rain, "beamBoost", 0, 20, 0.1).name("dans le faisceau");
        const lightning = storm.addFolder("Éclairs");
        lightning.add(st.lightning, "start", 0, 1, 0.01).name("à partir de l'intensité");
        lightning.add(st.lightning, "minInterval", 0.5, 30, 0.5).name("intervalle min (s)");
        lightning.add(st.lightning, "maxInterval", 0.5, 60, 0.5).name("intervalle max (s)");
        lightning.add(st.lightning, "duration", 0.1, 2, 0.05).name("durée (s)");
        lightning.addColor(st.lightning, "color").name("couleur");
        lightning.add(st.lightning, "hemisphere", 0, 10, 0.1).name("lumière ambiante");
        lightning.add(st.lightning, "fog", 0, 1, 0.01).name("brouillard");
        lightning.add(st.lightning, "sky", 0, 2, 0.01).name("ciel");
        lightning.add({ strike: () => this.world.lightning.strike() }, "strike").name("éclair !");
    }

    // Applique les réglages du niveau (couloir, densité...) : nouveau chemin, chunks rechargés
    regenerateLevel() {
        this.level.generate(this.seed);
        this.chunks.reload(this.boat.z);
        this.tentacles.generate(this.seed);
        this.fogBanks.generate(this.seed);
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
        this.dynamo.reset();
        this.chunks.reload(this.boat.z);
        this.searchlight.reset();
        this.zones.reset(this.boat.z);
        this.tentacles.generate(this.seed);
        this.fogBanks.generate(this.seed);
        this.horn.reset();
        this.swells.reset(this.seed);
        this.storm.reset();
        this.boat.speedFactor = 1;
        this.accumulator = 0;
        this.alpha = 0;
        this.world.reset();
        this.camera.reset();
        this.hud.reset();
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
        // La charge ne baisse qu'une fois la course partie
        const racing = this.game.state === "playing" && this.game.started;
        this.dynamo.step(config.loop.step, this.inputState, racing);
        this.horn.step(config.loop.step, this.inputState, this.boat, this.game.state === "playing");
        // Mur de brume : le bateau ralentit et la lampe porte moins loin
        const f = config.fogBanks;
        this.fogBanks.step(this.boat.z);
        this.boat.speedFactor = 1 - (1 - f.speedFactor) * this.fogBanks.density;
        this.searchlight.rangeFactor = 1 - (1 - f.lampRange) * this.fogBanks.density;
        // Immobile jusqu'au premier input, arrêt net à la victoire comme à la défaite
        if (racing) this.boat.step(config.loop.step, this.inputState);
        else this.boat.stop();
        this.swells.step(config.loop.step, this.boat, this.game, racing);
        this.storm.step(config.loop.step, this.game, this.boat.z, racing);
        this.chunks.update(this.boat.z);
        this.collision.step(this.boat, this.game, this.level);
        this.searchlight.step(config.loop.step, this.inputState, this.boat, this.dynamo);
        this.zones.step(this.boat.z);
        if (racing) this.tentacles.step(config.loop.step, this.boat, this.game, this.searchlight);
        this.stepCount++;
    }

    update() {
        this.debug.begin();
        this.controller.update();
        this.controllerUI.update();

        // Titre : Espace ou Entrée pour partir. En jeu : Espace relance avec la même seed,
        // N avec une nouvelle seed, Échap met en pause.
        const keyboard = this.keyboard;
        if (this.game.state === "title") {
            if (keyboard.restartRequested || keyboard.confirmRequested) this.game.begin();
        } else if (keyboard.newSeedRequested) this.restart(this.newSeed());
        else if (keyboard.restartRequested) this.restart(this.seed);
        else if (keyboard.pauseRequested) this.game.togglePause();
        keyboard.restartRequested = false;
        keyboard.confirmRequested = false;
        keyboard.newSeedRequested = false;
        keyboard.pauseRequested = false;

        // Pas fixe : on injecte le temps écoulé, puis on consomme par pas de config.loop.step.
        // Simulation figée sur l'écran titre et en pause (le rendu continue).
        const { step, maxFrameTime, maxSteps } = config.loop;
        const running = this.game.state !== "title" && !this.game.paused;
        if (running) this.accumulator += Math.min(this.time.delta / 1000, maxFrameTime);
        let steps = 0;
        while (running && this.accumulator >= step && steps < maxSteps) {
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
