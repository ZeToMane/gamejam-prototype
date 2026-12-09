// Tous les paramètres réglables du jeu. Valeurs de départ (voir CLAUDE.md, section 5).
// Les distances sont en mètres, les angles en degrés, les durées en secondes.

const config = {
    seed: 1, // seed par défaut, remplacée par ?seed=42 dans l'URL
    loop: {
        step: 1 / 60, // pas de simulation fixe (s)
        maxFrameTime: 0.25, // plafond du temps injecté dans l'accumulateur (s)
        maxSteps: 5, // pas maximum par frame
    },
    level: {
        length: 700,
        chunkLength: 50,
        chunksBehind: 1,
        chunksAhead: 3,
        width: 60, // murs invisibles
        corridorWidth: 7, // couloir protégé autour du chemin
    },
    boat: {
        maxSpeedForward: 9,
        maxSpeedBackwardRatio: 0.3, // part de la vitesse avant
        size: { x: 1.2, y: 0.6, z: 3 },
    },
    rocks: {
        minSize: 1.5,
        maxSize: 4,
        hitboxFactor: 1.0, // 1 = cercle inscrit
    },
    lamp: {
        angle: 22,
        penumbra: 0.4,
        range: 50,
        maxAngleFromHeading: 100, // débattement de part et d'autre du cap
        minTargetDistance: 5, // la distance max est la portée
    },
    atmosphere: {
        color: "#03060d", // fond + brouillard, bleu nuit presque noir
        fogDensity: 0.04,
    },
    water: {
        segments: 150,
        size: 200,
    },
    lighthouse: {
        turnPeriod: 7, // secondes par tour
        towerRadius: 4,
        towerHeight: 25,
    },
    camera: {
        far: 1500,
    },
};

export type Config = typeof config;
export default config;
