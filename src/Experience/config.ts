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
        pathPointSpacing: 10, // distance en z entre deux points du chemin garanti
        pathMaxStep: 4, // décalage latéral max entre deux points (m)
        pathEdgeMargin: 3, // le chemin reste à cette distance (m) des murs, couloir compris
        startClearLength: 15, // zone sans rocher au départ (m)
    },
    boat: {
        maxSpeedForward: 9,
        maxSpeedBackwardRatio: 0.3, // part de la vitesse avant
        size: { x: 1.2, y: 0.6, z: 3 },
        acceleration: 5, // gaz à fond (m/s²)
        brakeAcceleration: 8, // freinage / marche arrière (m/s²)
        drag: 0.5, // frottement de l'eau, proportionnel à la vitesse (1/s)
        turnRate: 70, // vitesse de rotation max de la barre (°/s)
        turnSpeedRef: 3, // vitesse (m/s) à partir de laquelle la barre est à plein effet
        turnResponse: 4, // rapidité avec laquelle la rotation rattrape la consigne (1/s)
        driftGrip: 2.5, // rapidité avec laquelle la vitesse rattrape le cap (1/s), petit = glisse plus
        rollPerAngularSpeed: 0.15, // inclinaison visuelle (rad) par rad/s de rotation, négatif = inverse
        rollResponse: 8, // lissage de l'inclinaison (1/s)
        hitboxRadius: 0.6, // rayon des 3 cercles (proue, milieu, poupe)
        hitboxSpacing: 0.9, // distance entre deux cercles voisins le long du cap
        // Flottaison (purement visuelle) : hauteur de l'eau en 4 points sous la coque
        float: {
            draft: 0.25, // tirant d'eau : partie de la coque sous la surface (m)
            sampleSpread: 0.8, // position des 4 points, en part de la demi-longueur / demi-largeur
            tiltFactor: 1, // part de la pente de l'eau reprise en tangage / roulis
            heightResponse: 14, // rapidité du suivi de la hauteur (1/s), grand = colle aux vagues
            tiltResponse: 10, // rapidité du suivi du tangage et du roulis (1/s)
        },
    },
    walls: {
        push: 0.3, // part de la pénétration corrigée à chaque pas (0 à 1), petit = plus doux
        bounce: 0.2, // part de la vitesse latérale renvoyée vers l'intérieur
    },
    rocks: {
        minSize: 1.5,
        maxSize: 4,
        hitboxFactor: 1.0, // 1 = cercle inscrit
        maxActive: 80, // taille du pool de rochers (chunks chargés × perChunk doit y tenir)
        perChunk: 12, // rochers visés par chunk
        maxAttempts: 40, // tirages max par chunk (avec rejet)
        minGap: 1, // espace minimal entre deux rochers (m)
        sink: 0.6, // base enfoncée sous le niveau moyen de l'eau (m)
        color: "#2b2e33", // gris foncé, sans emissive
        roughness: 1,
    },
    lamp: {
        angle: 22, // demi-angle du cône (SpotLight.angle)
        penumbra: 0.4,
        range: 50, // portée de la lumière, et distance max de la cible
        maxAngleFromHeading: 100, // débattement de part et d'autre du cap
        minTargetDistance: 5, // la distance max est la portée
        color: "#fff1d6", // blanc chaud
        intensity: 300, // candelas (lumières physiques de three)
        decay: 1, // atténuation avec la distance (2 = physique, plus sombre au loin)
        mountForward: 1.2, // position de la lampe devant le centre du bateau (m)
        mountHeight: 0.8, // hauteur de la lampe au-dessus de l'eau (m)
        turnRate: 120, // vitesse de rotation max de la lampe (°/s)
        distanceResponse: 6, // rapidité du suivi de la distance visée (1/s)
        // Cône visible (World/BeamMaterial) : même angle et même longueur que la lumière
        beam: {
            color: "#fff1d6",
            intensity: 0.35, // force à la base
            lengthFalloff: 1.6, // baisse le long du cône
            edgeFalloff: 2, // baisse vers les bords
            fog: true,
            radialSegments: 32,
        },
        // Ombres de la seule SpotLight (shadowMap activée dans Renderer.ts seulement si true)
        shadows: false,
        shadowMapSize: 1024, // 512 ou 1024
        shadowBias: -0.0005,
        shadowNormalBias: 0.05,
    },
    atmosphere: {
        color: "#03060d", // fond + brouillard, bleu nuit presque noir
        fogDensity: 0.04,
        // Seule lumière permanente : très faible, aucune lumière directionnelle
        hemisphere: { skyColor: "#2a3a5c", groundColor: "#05080f", intensity: 0.08 },
        // Touche L en #debug : lumière globale (et brouillard coupé) pour voir tout le niveau
        debugLight: { hemisphereIntensity: 1.2, directionalIntensity: 2 },
    },
    water: {
        segments: 150,
        size: 200, // le plan suit le bateau, aligné sur sa grille de sommets
        color: "#0a1420",
        roughness: 0.25,
        metalness: 0,
        // Somme de sinus directionnels (hauteur seule, pas de déplacement horizontal) :
        // la même fonction tourne dans le shader et sur le CPU (flottaison, étape 7).
        // direction en degrés (0 = +Z, comme le cap), longueur d'onde en m, vitesse en m/s.
        waves: [
            { direction: 20, amplitude: 0.25, wavelength: 18, speed: 4 },
            { direction: -35, amplitude: 0.14, wavelength: 9, speed: 3 },
            { direction: 80, amplitude: 0.06, wavelength: 4.5, speed: 2 },
        ],
    },
    // Phare, placé au bout du chemin garanti (Level.endX, Level.endZ)
    lighthouse: {
        turnPeriod: 7, // secondes par tour
        towerRadius: 4, // rayon à la base
        towerHeight: 25, // au-dessus du niveau moyen de l'eau
        towerTopRatio: 0.7, // rayon du sommet / rayon de la base (tour légèrement conique)
        towerSink: 1, // base enfoncée sous l'eau (m)
        towerSegments: 24,
        towerColor: "#8f8c86", // soumise au brouillard : n'apparaît qu'en approchant
        towerRoughness: 0.9,
        hitboxFactor: 1.15, // rayon de la hitbox / rayon de la base
        lanternRadius: 1.8,
        lanternHeight: 2.5,
        lanternColor: "#ffd79a", // MeshBasicMaterial, sans brouillard
        // Halo : sprite additif de taille fixe à l'écran
        halo: {
            color: "#ffd79a",
            size: 0.08, // taille à l'écran (sizeAttenuation: false)
            intensity: 0.5, // force hors flash
            flashIntensity: 2, // force ajoutée quand un faisceau pointe vers la caméra
            flashSize: 1.5, // taille ajoutée (en part de size) pendant le flash
            flashAngle: 12, // écart (°) entre faisceau et caméra sous lequel le flash commence
        },
        // Deux faisceaux opposés (même BeamMaterial que la lampe, sans brouillard)
        beam: {
            color: "#ffe2a8",
            intensity: 0.5,
            lengthFalloff: 1.2,
            edgeFalloff: 1.5,
            fog: false,
            radialSegments: 24,
            length: 200, // m
            angle: 5, // demi-angle du cône (°)
            tilt: 2, // inclinaison vers la mer (°)
        },
    },
    // Fin de partie (effets purement visuels)
    game: {
        shakeDuration: 0.4, // tremblement de caméra à la défaite (s)
        shakeAmplitude: 0.35, // m
        shakeFrequency: 22, // Hz
        fadeDelay: 0.25, // attente avant le fondu au noir (s)
        fadeDuration: 0.8, // s
        fadeOpacity: 0.85, // opacité finale du noir
        winGlow: 2.5, // multiplicateur du halo et des faisceaux du phare à la victoire
        winGlowDuration: 1.5, // montée de l'éclat (s)
    },
    debug: {
        waveProbe: true, // petit cube posé sur l'eau à la hauteur calculée sur le CPU
        probeForward: 5, // position du cube par rapport au bateau (m)
        probeSide: 3,
        probeSize: 0.3,
    },
    camera: {
        far: 1500,
        distance: 14, // derrière le bateau (m)
        height: 7, // au-dessus de l'eau (m)
        lookAhead: 8, // point visé devant le bateau (m)
        positionSmoothing: 6, // suivi de la position (1/s), petit = plus mou
        headingSmoothing: 3, // suivi du cap (1/s)
    },
};

export type Config = typeof config;
export default config;
