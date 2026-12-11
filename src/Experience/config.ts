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
        corridorWidth: 3, // couloir protégé autour du chemin et des routes secondaires
        pathPointSpacing: 10, // distance en z entre deux points du chemin garanti
        // Chemin sinueux : la pente (décalage latéral par point) varie peu à peu → vrais virages
        pathMaxSlope: 6, // décalage latéral max entre deux points (m)
        pathTurn: 2.5, // variation max de ce décalage d'un point au suivant (m)
        pathEdgeMargin: 3, // le chemin reste à cette distance (m) des murs, couloir compris
        startClearLength: 15, // zone sans rocher au départ (m)
        // Routes secondaires : quittent le chemin, s'en écartent puis le rejoignent (couloir protégé aussi)
        branch: {
            chance: 0.8, // probabilité par chunk de départ
            minLength: 60, // m, au plus deux chunks
            maxLength: 100,
            minAmplitude: 8, // écart max avec le chemin (m)
            maxAmplitude: 18,
        },
        // Culs-de-sac : couloir muré qui part du chemin et finit sur un bouchon de rochers
        deadEnd: {
            chance: 0.5, // probabilité par chunk (ni le premier, ni les deux derniers)
            minLength: 30, // m, au plus la longueur d'un chunk
            maxLength: 45,
            spread: 0.6, // écart latéral avec le chemin par mètre parcouru
            rockSize: 3, // côté des rochers des murs et du bouchon (m)
            rockSpacing: 2.6, // distance entre deux rochers d'un mur (< rockSize : pas de trou)
            // Sortie étroite au bout, puis passage dégagé en biais jusqu'au chemin
            exitWidth: 2.2, // largeur libre entre les hitbox (le bateau fait 1,2 m)
            exitSlope: 1.3, // longueur du passage de retour par mètre d'écart avec le chemin
            exitMinLength: 15, // m
        },
    },
    // 4 zones à la suite le long du niveau. start : début de la zone (m, en z).
    // rocksFactor : multiplie rocks.perChunk dans les chunks dont le milieu est dans la zone.
    zones: [
        {
            name: "Les Écueils",
            message: "Des rochers affleurent. Éclairez la route.",
            start: 0,
            rocksFactor: 1,
        },
        {
            name: "Les Profondeurs",
            message: "Quelque chose remue sous la coque… Gardez les tentacules dans la lumière.",
            start: 175,
            rocksFactor: 0.35,
        },
        {
            name: "Le Mur de brume",
            message: "La brume s'épaissit. Sonnez la corne (E) : l'écho révèle les rochers.",
            start: 350,
            rocksFactor: 1,
        },
        {
            name: "La Houle",
            message: "La mer se creuse. Prenez les rouleaux de face.",
            start: 525,
            rocksFactor: 1,
        },
    ],
    // Tentacules (Sim/Tentacles, World/TentaclesView) : dorment sous l'eau dans leur zone, se
    // dressent et approchent quand le bateau passe, fuient s'ils restent dans la lumière.
    tentacles: {
        zone: 1, // index de la zone où ils apparaissent
        count: 7, // par partie (au plus max)
        max: 16, // taille du pool
        edgeMargin: 5, // distance aux murs à l'apparition (m)
        jitter: 0.6, // variation de leur espacement en z (part de l'espacement)
        triggerDistance: 30, // le bateau passe à moins de cette distance : il se réveille (m)
        riseSpeed: 0.7, // sortie de l'eau (1/s, 1 = sorti)
        approachSpeed: 3.5, // vitesse vers le bateau (m/s)
        reach: 1.8, // rayon de la hitbox une fois sorti (m)
        hitRise: 0.5, // dangereux au-delà de cette part de sortie
        litRadius: 1.5, // rayon du cercle testé dans le faisceau (m)
        litTime: 0.9, // temps cumulé dans la lumière avant qu'il fuie (s)
        litDecay: 0.4, // perte de ce temps hors du faisceau (s par s)
        sinkSpeed: 1.2, // replonge (1/s)
        fleeSpeed: 4, // recul en fuyant (m/s)
        giveUpDistance: 25, // le bateau est passé de plus de cette distance : il replonge (m)
        speedKept: 0.3, // part de la vitesse gardée après une attaque
        // Affichage : bras en chapelets de sphères, anneau d'eau qui frémit à l'approche
        view: {
            arms: 3,
            segments: 18, // sphères par bras
            length: 6, // longueur d'un bras (m)
            spread: 45, // écart entre deux bras (°)
            thickness: 0.55, // rayon à la base (m)
            tip: 0.08, // rayon au bout (m)
            sway: 3, // ondulation (rad/s)
            swayFlee: 9, // ondulation en fuyant (rad/s)
            swayAmount: 0.35, // amplitude de l'ondulation (rad)
            sink: 0.4, // base sous la surface (m)
            color: "#2b2b2b",
            roughness: 0.35,
            metalness: 0.2,
            rippleColor: "#9a9a9a", // anneau additif sans brouillard : visible dans le noir
            rippleIntensity: 0.35,
            rippleSpeed: 0.8, // anneaux par seconde
            rippleMin: 1.5, // rayon (m)
            rippleMax: 7,
        },
    },
    // Mur de brume (Sim/FogBanks, World/NoisyFog) : bandes de brume épaisse en travers du niveau,
    // tirées avec la seed dans leur zone. Au cœur d'une bande, le bateau ralentit et la lampe ne
    // porte plus ; à l'écran, le brouillard se referme au-delà de quelques mètres.
    fogBanks: {
        zone: 2, // index de la zone où elles apparaissent
        count: 3, // par partie (au plus max)
        max: 6, // taille du tableau (fixe aussi la taille du tableau d'uniforms)
        minLength: 42, // épaisseur d'une bande en z (m), au plus la longueur de zone / count
        maxLength: 56,
        fade: 8, // entrée et sortie progressives pour le bateau et la lampe (m)
        speedFactor: 0.5, // vitesses du bateau multipliées par ce facteur au cœur
        lampRange: 0.25, // portée de la lampe au cœur, en part de la portée normale
        // Affichage (NoisyFog) : la part du trajet caméra → point passée dans la brume épaissit le
        // brouillard, au-delà de near (le bateau, à ~18 m de la caméra, reste lisible)
        near: 18, // m
        boost: 6, // profondeur de brouillard ajoutée par mètre de brume au-delà de near
        color: "#2a2a2a", // teinte de la brume épaisse (un peu plus claire que le fond)
        tint: 1, // part de cette teinte quand tout le trajet est dans la brume
        edgeNoise: 8, // les bords des bandes ondulent avec le bruit du brouillard (m)
    },
    // Corne (Sim/Horn, RocksView) : E, avec une recharge. Une onde part du bateau ; les rochers et
    // les falaises qu'elle atteint font briller leurs arêtes à travers la brume, puis s'éteignent.
    horn: {
        cooldown: 6, // recharge (s)
        radius: 40, // portée de l'écho (m)
        speed: 35, // vitesse de l'onde (m/s)
        glowDuration: 2.5, // lueur après le passage de l'onde (s)
        color: "#e8e8e8",
        intensity: 0.9, // force de la lueur des arêtes
        front: 2, // éclat en plus au passage de l'onde
        rim: 2.2, // finesse du liseré (grand = arêtes plus fines)
        fill: 0.12, // lueur des faces vues de face (0 = arêtes seules)
    },
    // Houle (Sim/Swells) : rouleaux qui avancent vers le bateau dans leur zone. Chacun est une crête
    // droite sur toute la largeur ; quand elle passe sous le bateau, il doit la prendre de face.
    // La vue (Waves) ajoute leur hauteur à l'eau : même fonction dans le shader et sur le CPU.
    swells: {
        zone: 3, // index de la zone où ils arrivent
        max: 6, // taille du pool (fixe aussi la taille du tableau d'uniforms)
        minInterval: 3.5, // entre deux rouleaux (s)
        maxInterval: 6,
        spawnDistance: 75, // la crête apparaît à cette distance devant le bateau (m)
        maxAngle: 35, // direction de la houle : ±cet angle autour de -Z (°)
        minSpeed: 5, // vitesse de la crête (m/s)
        maxSpeed: 8,
        amplitude: 1.3, // hauteur de la crête (m)
        width: 3.5, // demi-largeur du profil de la crête (m)
        grow: 1.5, // montée en hauteur à l'apparition (s)
        despawnDistance: 40, // passée derrière le bateau de plus de cette distance : libérée (m)
        headOnAngle: 30, // écart toléré entre le cap et la face du rouleau (°)
        headOnSpeedKept: 0.85, // pris de face : part de la vitesse gardée
        push: 5, // pris de travers : vitesse ajoutée dans le sens du rouleau (m/s)
        // Écume de crête sans brouillard : on voit arriver la houle et son angle dans le noir
        crestColor: "#b0b0b0",
        crestIntensity: 0.22,
        crestSharpness: 4, // grand = ligne plus fine
    },
    // Tempête (Sim/Storm, World/Rain, World/Lightning) : chrono sur toute la course, défaite à 0.
    // L'intensité monte avec le temps écoulé (et d'un coup dans la zone de la houle).
    storm: {
        duration: 150, // s
        warning: 30, // en dessous, le chrono passe au rouge (s)
        startIntensity: 0.1, // intensité au départ (0 à 1)
        zoneIntensity: 0.8, // intensité minimale dans la zone de la houle
        rain: {
            count: 4000, // gouttes (taille fixe ; l'intensité règle combien sont dessinées)
            box: 30, // côté de la boîte de pluie autour de la caméra (m)
            height: 16, // hauteur de la boîte (m)
            speed: 22, // vitesse de chute (m/s)
            length: 0.9, // longueur d'un trait (m)
            wind: 0.25, // inclinaison (m de côté par m de chute)
            color: "#c8c8c8",
            opacity: 0.22,
            beamBoost: 4, // gouttes dans le faisceau de la lampe : plus lumineuses
        },
        lightning: {
            start: 0.35, // intensité à partir de laquelle les éclairs commencent
            minInterval: 3, // entre deux éclairs à l'intensité max (s)
            maxInterval: 14, // à l'intensité de départ (s)
            duration: 0.45, // durée d'un éclair, deux éclats compris (s)
            color: "#d6dbe6",
            hemisphere: 1.6, // intensité ajoutée à la lumière ambiante au pic
            fog: 0.12, // éclaircit le brouillard au pic (part de color)
            sky: 0.35, // éclaircit le ciel au pic
        },
    },
    boat: {
        maxSpeedForward: 9,
        cruiseSpeed: 5, // vitesse au repos, sans toucher aux gaz (m/s)
        minSpeed: 2.5, // vitesse mini en freinant : jamais d'arrêt ni de marche arrière (m/s)
        maxHeadingAngle: 80, // le cap reste dans ±cet angle autour de +Z : toujours vers l'avant (°)
        size: { x: 1.2, y: 0.6, z: 3 },
        acceleration: 5, // gaz à fond (m/s²)
        brakeAcceleration: 6, // freinage jusqu'à minSpeed (m/s²)
        coastDeceleration: 1.5, // retour à la croisière quand on lâche les gaz (m/s²)
        turnRate: 70, // vitesse de rotation max de la barre (°/s)
        turnSpeedRef: 3, // vitesse (m/s) à partir de laquelle la barre est à plein effet
        turnResponse: 4, // rapidité avec laquelle la rotation rattrape la consigne (1/s)
        driftGrip: 2.5, // rapidité avec laquelle la vitesse rattrape le cap (1/s), petit = glisse plus
        rollPerAngularSpeed: 0.15, // inclinaison visuelle (rad) par rad/s de rotation, négatif = inverse
        rollResponse: 8, // lissage de l'inclinaison (1/s)
        hitboxRadius: 0.6, // rayon des 3 cercles (proue, milieu, poupe)
        hitboxSpacing: 0.9, // distance entre deux cercles voisins le long du cap
        // Feux de navigation (visuels, sans brouillard) : le bateau reste visible dans le noir
        lights: {
            size: 0.14, // côté des feux (m)
            port: "#ff2a2a", // bâbord (gauche), rouge
            starboard: "#2aff6a", // tribord (droite), vert
            stern: "#fff4dc", // poupe, blanc
            height: 0.12, // au-dessus du pont (m)
            hullEmissive: "#1a1a1a", // lueur très faible de la coque
            // Petite lumière de pont : éclaire le bateau et l'eau juste autour
            glowColor: "#e6e6e6",
            glowIntensity: 3, // candelas
            glowDistance: 7, // portée (m)
            glowDecay: 1.5,
            glowHeight: 1.4, // au-dessus du bas de la coque (m)
        },
        // Chalutier (World/Trawler), purement visuel ; la coque prend size. Mesures en m, +Z vers l'avant
        model: {
            hullColor: "#3a3c40",
            deckColor: "#4a4642",
            cabinColor: "#c9c9c6",
            trimColor: "#262626",
            windowColor: "#ffd59a", // fenêtres éclairées, sans brouillard
            hull: {
                bowLength: 0.38, // part de la longueur où la coque se resserre vers la proue
                sternWidth: 0.82, // largeur de la poupe, en part de la largeur
                bottomWidth: 0.55, // largeur du fond, en part de celle du pont
                bottomLength: 0.9, // longueur du fond, en part de celle du pont
                sheer: 0.22, // remontée du pont à la proue (m)
            },
            cabin: {
                width: 0.8,
                length: 0.95,
                height: 0.62,
                offset: 0.3, // centre devant le milieu du bateau (pont de travail à l'arrière)
                roofThickness: 0.05,
                roofOverhang: 0.06,
            },
            windows: {
                size: 0.15,
                height: 0.68, // hauteur du centre, en part de la hauteur de la cabine
                thickness: 0.02,
            },
            chimney: {
                radius: 0.07,
                height: 0.4,
                offset: -0.28, // par rapport au centre de la cabine
                tilt: 0.15, // vers l'arrière (rad)
            },
            mast: {
                radius: 0.03,
                height: 1.6,
                offset: -0.55, // sur le pont arrière
                sparWidth: 0.6, // barre de flèche
            },
            // Projecteur sur le toit : la lampe part de sa vitre
            searchlight: {
                offset: 0.22, // par rapport au centre de la cabine
                baseHeight: 0.1, // socle
                radius: 0.11,
                length: 0.3,
            },
        },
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
        maxActive: 320, // taille du pool de rochers (chunks chargés × perChunk doit y tenir)
        perChunk: 26, // rochers visés par chunk (hors murs des culs-de-sac)
        maxAttempts: 150, // tirages max par chunk (avec rejet)
        minGap: 1, // espace minimal entre deux rochers (m)
        sink: 0.6, // base enfoncée sous le niveau moyen de l'eau (m)
        color: "#2c2c2c", // gris foncé, sans emissive (multiplié par la teinte de chaque colonne)
        roughness: 0.95,
        // Colonnes de basalte (World/BasaltGeometry) : quelques variantes de groupes de prismes,
        // tirées au démarrage. Un groupe tient dans le cercle de la hitbox (rayon 0,5 × côté).
        columns: {
            variants: 6,
            seed: 7, // tirage des variantes (visuel, indépendant de la seed du niveau)
            minCount: 3, // colonnes par groupe
            maxCount: 7,
            minSides: 5, // faces d'une colonne
            maxSides: 7,
            minRadius: 0.11, // rayon d'une colonne, en part du côté du rocher
            maxRadius: 0.24, // (la colonne centrale prend le max)
            minHeight: 0.45, // hauteur d'une colonne, en part de la plus haute
            topTilt: 0.35, // pente du sommet cassé
            shade: 0.35, // variation de teinte entre colonnes (0 = toutes pareilles)
            heightMin: 1.1, // hauteur du rocher, en part de son côté
            heightMax: 2.4,
        },
        // Anneau d'écume au pied des rochers et des falaises (World/Foam), posé sur les vagues
        foam: {
            color: "#e6e6e6",
            opacity: 0.8,
            emissive: 0, // lueur propre (0 = visible seulement dans la lumière, comme les rochers)
            inner: 0.75, // rayon intérieur, en part du rayon de la hitbox (caché sous la roche)
            outer: 1.6, // rayon extérieur
            radialSegments: 24,
            lift: 0.05, // au-dessus de la surface (m)
            noiseScale: 0.18, // fréquence de la texture (1/m)
            threshold: 0.3, // grand = écume plus déchirée, surtout vers l'extérieur
            pulseSpeed: 2, // vagues d'écume qui s'éloignent de la roche (rad/s)
            pulseCount: 1.5, // vagues visibles en même temps sur la largeur de l'anneau
            pulseStrength: 0.35,
        },
    },
    // Falaises de basalte le long des murs (World/Cliffs), purement visuelles, posées au démarrage
    cliffs: {
        seed: 11,
        offset: 0.3, // face intérieure derrière le mur (m)
        spacing: 2.6, // entre deux groupes de colonnes le long d'un mur (m)
        minSize: 4, // largeur d'un groupe (m)
        maxSize: 7,
        minHeight: 5, // m
        maxHeight: 12,
        depthJitter: 1.5, // recul aléatoire d'un groupe (m)
        before: 60, // prolongement avant le départ (m)
        after: 120, // prolongement après le bout du niveau (m)
    },
    lamp: {
        // Demi-angle du cône (SpotLight.angle) : large quand la cible est près, étroit quand elle est loin
        angleWide: 32,
        angleNarrow: 14,
        penumbra: 0.4,
        range: 50, // portée de la lumière, et distance max de la cible
        maxAngleFromHeading: 100, // débattement de part et d'autre du cap
        minTargetDistance: 5, // la distance max est la portée
        color: "#f4f4f4", // blanc (palette grise)
        intensity: 500, // candelas (lumières physiques de three)
        decay: 1, // atténuation avec la distance (2 = physique, plus sombre au loin)
        turnRate: 120, // vitesse de rotation max de la lampe (°/s)
        distanceResponse: 6, // rapidité du suivi de la distance visée (1/s)
        litMinPower: 0.25, // en dessous de cette puissance, la lampe n'éclaire plus assez (tentacules)
        // Visée au clavier (flèches de l'éclaireur) : ←→ pivot, ↑ loin et étroit, ↓ près et large
        keyboard: {
            turnSpeed: 110, // rotation de la visée (°/s)
            focusSpeed: 30, // avance / recul de la cible (m/s)
        },
        // Lampe qui faiblit avec la charge de la dynamo (Sim/Dynamo)
        flicker: {
            speed: 23, // vitesse du vacillement quand la charge est basse
            amount: 0.5, // part de la lumière perdue au pire du vacillement
        },
        // Cône visible (World/BeamMaterial) : même angle et même longueur que la lumière
        beam: {
            color: "#f4f4f4",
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
        color: "#121212", // fond + brouillard : gris sombre (palette grise, seul le phare est rouge)
        fogDensity: 0.04,
        // Brouillard bruité (World/NoisyFog) : la densité varie dans l'espace et dérive
        noise: {
            scale: 0.1, // fréquence du bruit (1/m), grand = bancs plus petits
            verticalScale: 2.4, // fréquence verticale relative, grand = couches plus fines
            drift: { x: 0.06, y: -0.02, z: 0.035 }, // dérive du bruit (en unités du bruit par seconde)
            strength: 0.9, // variation de la densité (0 = brouillard uniforme)
            colorVariation: 0.6, // variation de la couleur du brouillard
            haze: 0.22, // voile ajouté au ras de l'eau
            hazeFalloff: 0.2, // disparition du voile avec la hauteur (1/m)
        },
        // Le faisceau de la lampe creuse le brouillard (vu de dessus)
        beamClear: {
            amount: 0.88, // part du brouillard retirée dans le faisceau (0 à 1)
            lengthFactor: 1.3, // longueur de la zone creusée, en part de la portée de la lampe
        },
        // Seule lumière permanente : très faible, aucune lumière directionnelle
        hemisphere: {
            skyColor: "#b0b0b0",
            groundColor: "#080808",
            intensity: 0.1,
        },
        // Touche L en #debug : lumière globale (et brouillard coupé) pour voir tout le niveau
        debugLight: { hemisphereIntensity: 1.2, directionalIntensity: 2 },
    },
    water: {
        segments: 150,
        size: 200, // le plan suit le bateau, aligné sur sa grille de sommets
        color: "#4a4a4a", // multiplié par la texture de traînées (gris 90 à 255)
        roughness: 0.24,
        metalness: 0,
        textureRepeat: 16, // répétitions de la texture sur le plan
        textureDrift: 0.05, // glissement de la texture (m/s)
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
        towerColor: "#8a8a8a", // soumise au brouillard : n'apparaît qu'en approchant
        towerRoughness: 0.9,
        // Le brouillard seul laisse une silhouette sombre devant le ciel plus clair : la tour s'efface
        // aussi avec la distance (lanterne, halo et faisceaux restent visibles de partout)
        towerHideDistance: 170, // invisible au-delà (m, entre la caméra et le phare)
        towerShowDistance: 70, // entière en deçà (m)
        hitboxFactor: 1.15, // rayon de la hitbox / rayon de la base
        lanternRadius: 1.8,
        lanternHeight: 2.5,
        lanternColor: "#ff3020", // MeshBasicMaterial, sans brouillard : le seul rouge de la scène
        // Halo : sprite additif de taille fixe à l'écran
        halo: {
            color: "#ff2414",
            size: 0.08, // taille à l'écran (sizeAttenuation: false)
            intensity: 0.5, // force hors flash
            flashIntensity: 2, // force ajoutée quand un faisceau pointe vers la caméra
            flashSize: 1.5, // taille ajoutée (en part de size) pendant le flash
            flashAngle: 12, // écart (°) entre faisceau et caméra sous lequel le flash commence
        },
        // Deux projecteurs opposés, comme la lampe du bateau : cône visible (BeamMaterial, sans brouillard)
        // et SpotLight alignés, penchés vers la mer. La tache de lumière tourne autour du phare.
        beam: {
            color: "#ff1f14",
            intensity: 0.5,
            lengthFalloff: 1.2,
            edgeFalloff: 1.5,
            fog: false,
            radialSegments: 24,
            length: 100, // m, le cône finit sous l'eau
            angle: 8, // demi-angle du cône visible et de la lumière (°)
            tilt: 16, // inclinaison vers la mer (°) : l'axe touche l'eau à ~90 m du phare
        },
        // Lumière au pied de la tour, côté arrivée (-Z) : éclaire la tour et la mer autour quand on approche
        base: {
            color: "#ff3a28",
            intensity: 120, // candelas
            distance: 35, // portée (m)
            decay: 1,
            height: 3, // au-dessus de l'eau (m)
            offset: 1.2, // distance au mur de la tour (m)
            lampSize: 0.5, // petite lanterne visible (m)
        },
        // Lumière des projecteurs (même angle, inclinaison et longueur que le cône visible)
        sweep: {
            color: "#ff2a1a",
            intensity: 3000, // candelas
            decay: 1,
            penumbra: 0.4,
        },
        // Extinctions périodiques : toute la lumière du phare (lanterne, halo, faisceaux, lumières,
        // lueur du ciel) s'éteint pendant duration secondes, toutes les period secondes.
        // Purement visuel, sur l'horloge de la page comme la rotation.
        blackout: {
            enabled: true,
            period: 18, // s, cycle complet (allumé + éteint)
            duration: 4, // s, temps éteint (fondus compris)
            fadeOut: 0.6, // s, extinction
            fadeIn: 0.3, // s, rallumage
            ember: 0.05, // part de couleur gardée par la lanterne éteinte
        },
    },
    // Dôme de ciel (World/Sky), centré sur la caméra
    sky: {
        radius: 1000, // < camera.far
        top: "#101010",
        horizon: "#2c2c2c", // un peu plus clair que le brouillard : lueur à l'horizon
        horizonHeight: 0.38, // hauteur (sinus de l'angle) où le ciel atteint la couleur du haut
        glowColor: "#ff1408", // lueur dans la direction du phare
        glowStrength: 0.3,
        glowSharpness: 40, // grand = lueur plus serrée
        glowHeight: 30, // hauteur visée au-dessus du phare (m), relève la lueur au-dessus de l'horizon
    },
    // Voiles de brume (World/MistVeils) : sprites qui dérivent autour du bateau
    veils: {
        count: 64, // taille du pool (fixe)
        color: "#6a6a6a",
        opacity: 0.12,
        minSize: 15, // m
        maxSize: 37,
        ahead: 22, // centre de la zone d'apparition, devant le bateau (m)
        minRadius: 9, // autour de ce centre
        maxRadius: 55,
        minHeight: 0.5,
        maxHeight: 4,
        recycleDistance: 62, // au-delà, le voile est replacé devant
        behind: 11, // passé derrière le bateau de plus de cette distance : replacé
        drift: 0.5, // dérive latérale (m/s)
    },
    // Post-traitement (PostProcessing.ts) : une seule passe plein écran
    post: {
        enabled: true,
        resolutionScale: 1, // résolution de la scène / résolution de l'écran (le grain reste net)
        samples: 2, // MSAA de la cible de rendu (0, 2 ou 4) : 4 coûte ~15 % de plus pour peu de différence
        halfFloat: true, // demi-flottants : sans eux, bandes visibles dans le brouillard (le contraste les accentue)
        exposure: 1.15, // multiplie la couleur linéaire avant le reste
        saturation: 0, // saturation hors rouge (0 = noir et blanc)
        // Le rouge garde sa couleur : part du rouge dans la couleur ((r - max(g, b)) / r)
        red: {
            threshold: 0.35, // en dessous : gris
            softness: 0.3, // transition vers la couleur
            saturation: 1.1, // saturation des zones rouges
        },
        contrast: 1.25,
        contrastPivot: 0.12, // valeur (sRGB) qui ne bouge pas : scène sombre, pivot bas
        vignette: {
            strength: 0.6,
            radius: 0.45, // 0 = centre, 1 = coin
            softness: 0.6,
        },
        grain: {
            amount: 0.06,
            size: 1.5, // taille des grains (px CSS)
        },
        // Flou du premier plan, d'après la profondeur (coûteux : se coupe ici)
        dof: {
            enabled: true,
            start: 16, // net au-delà (m)
            end: 9, // flou maximal en deçà (m)
            radius: 6, // rayon du flou maximal (px CSS)
            samples: 8, // échantillons du flou (moins = plus rapide, plus de bruit, masqué par le grain)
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
    hull: {
        points: 5, // points de vie de la coque
        invincibility: 1.5, // après un choc, les rochers repoussent sans abîmer la coque (s)
        blinkFrequency: 8, // clignotement du bateau pendant l'invincibilité (Hz)
        bounce: 0.4, // part de la vitesse renvoyée par le rocher (0 à 1)
        speedKept: 0.5, // part de la vitesse gardée après un choc
        shakeDuration: 0.25, // petit tremblement de caméra au choc (s)
        shakeAmplitude: 0.15, // m
        flashDuration: 0.6, // voile rouge sur les bords de l'écran (s)
        flashOpacity: 0.45,
    },
    // Dynamo de la lampe : la charge baisse avec le temps, on la remonte en tournant la manivelle
    // (K puis L en alternance, ou molette). Sous lowCharge, la lampe faiblit ; à 0 elle s'éteint.
    dynamo: {
        drain: 0.025, // charge perdue par seconde (1 = pleine) : ~40 s de pleine à vide
        crankCharge: 0.03, // charge gagnée par tour de manivelle
        lowCharge: 0.3, // en dessous, la lampe faiblit et vacille
        wheelPerCrank: 120, // défilement de la molette (px) qui vaut un tour de manivelle
        maxCranksPerStep: 2, // borne les tours comptés par pas (molettes très rapides)
        infinite: false, // debug : charge bloquée au max
    },
    hud: {
        bannerFadeIn: 0.6, // bandeau de message (départ, zones) : apparition (s)
        bannerHold: 2.2, // durée pleine (s)
        bannerFadeOut: 1.2, // disparition (s)
    },
    debug: {
        waveProbe: false, // petit cube posé sur l'eau à la hauteur calculée sur le CPU
        probeForward: 5, // position du cube par rapport au bateau (m)
        probeSide: 3,
        probeSize: 0.3,
    },
    camera: {
        far: 1500,
        distance: 18, // derrière le bateau (m)
        height: 7, // au-dessus de l'eau (m)
        lookAhead: 30, // point visé devant le bateau (m)
        positionSmoothing: 6, // suivi de la position (1/s), petit = plus mou
        headingSmoothing: 3, // suivi du cap (1/s)
        wallMargin: 1, // la caméra reste à cette distance (m) en deçà de la face des falaises
    },
};

export type Config = typeof config;
export default config;
