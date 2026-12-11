# CLAUDE.md — Prototype « Le Phare »

Ce fichier guide Claude pour coder le prototype **étape par étape**, avec le développeur.
Lis-le en entier au début de chaque session.

---

## 1. Le jeu en bref

Jeu coopératif à **deux joueurs sur la même machine**, de nuit, en mer :

- **Le pilote** (clavier, ZQSD ou flèches) conduit un bateau.
- **L'éclaireur** (souris) oriente la lampe du bateau.
- La mer est noire et brumeuse. Les rochers **hors du faisceau sont pratiquement invisibles**.
- Le but : atteindre le **phare** au loin, visible grâce à sa lanterne et ses faisceaux tournants. Toucher sa base = victoire. Toucher un rocher = défaite.

Le prototype doit répondre à une seule question : **est-ce que c'est fun à deux ?**
Tout ce qui ne sert pas à y répondre est hors périmètre.

**Dans le prototype :** bateau (pavé), eau déformée en vertex shader qui fait flotter le bateau, physique 2D en cercles, rochers cubiques posés par des chunks simplifiés, nuit + brouillard, lampe pilotée à la souris, phare visible de loin, victoire / défaite / relance.

**Hors prototype (ne pas implémenter sans qu'on le demande) :** difficulté progressive, patterns faits main, modèles 3D, écume, sillage, sons du jeu, menus, recentrage de l'origine, mobile, réseau.

---

## 2. Le boilerplate existant

Le projet part d'un boilerplate déjà en place. **On construit dessus, on ne le remplace pas.**

### Stack et commandes

- Three.js 0.186, Vite 8, TypeScript 6, Howler (sons), gestionnaire de paquets **pnpm**.
- Pas de lil-gui, pas de stats.js, pas de framework de test installés au départ (on ajoute les deux premiers à l'étape 1).

```bash
pnpm dev                 # serveur de dev
pnpm build               # tsc + vite build : doit passer à la fin de chaque étape
pnpm exec tsc --noEmit   # vérification des types seule
```

### Architecture « Experience » (singleton)

```
index.html                      # canvas.webgl + barre d'outils de la manette
src/main.ts                     # crée new Experience(canvas)
src/style.css
src/Experience/
  Experience.ts                 # singleton : crée tout, branche resize et tick
  Camera.ts                     # PerspectiveCamera (fov 35, far 100 au départ)
  Renderer.ts                   # WebGLRenderer, clearColor #111
  sources.ts                    # liste des assets (gltf, textures) à charger
  World/World.ts                # contenu de la scène (pour l'instant : cube de démo + lumières)
  Utils/
    EventEmitter.ts             # on / trigger
    Sizes.ts                    # taille fenêtre + pixelRatio (plafonné à 2), event "resize"
    Time.ts                     # boucle requestAnimationFrame, delta en ms, event "tick"
    Resources.ts                # chargement GLTF (Draco) + textures, event "ready"
    SoundManager.ts             # Howler, piloté par des CustomEvent playSfx / playMusic / stopMusic
  Controller/
    Controller.ts               # manette Arduino via Web Serial (voir plus bas)
    ControllerUI.ts             # boutons connect / recenter, touche C
    SerialConnection.ts
arduino/controller.ino          # firmware de la manette
```

Conventions du boilerplate, à respecter dans tout le nouveau code :

- Une **classe par fichier**, `export default class`, fichiers et dossiers en **PascalCase**.
- Chaque classe récupère ce dont elle a besoin via `Experience.instance` dans son constructeur (`this.experience = Experience.instance; this.scene = this.experience.scene; ...`).
- Construction en méthodes `setXxx()` appelées depuis le constructeur, puis `update()` et `resize()` appelées par le parent.
- Champs initialisés plus tard déclarés avec `!` (`instance!: THREE.PerspectiveCamera`).
- Indentation 4 espaces.
- `tsconfig` : `verbatimModuleSyntax` (utiliser `import type` pour les types), `erasableSyntaxOnly` (**pas d'`enum`, pas de `namespace`, pas de propriétés de paramètres de constructeur**, utiliser des unions de chaînes et des objets `as const`), `noUnusedLocals` et `noUnusedParameters`. Le mode `strict` n'est pas activé : **ne pas modifier `tsconfig.json` sans demander**.

### La manette Arduino (existante)

Le boilerplate contient une manette maison (gyroscope MPU6050 + dynamo à manivelle) reliée en Web Serial (Chrome / Edge) :

- `controller.isConnected`
- `controller.orientation` : quaternion lissé, relatif à la pose recentrée.
- `controller.dynamo.moveAmount` : valeur lissée entre −1 et 1.
- Événements : `connected`, `ready`, `calibrating`, `calibrated`, `recentered`, `disconnected`.

Règles :
- **Ne pas modifier** `Controller/`, `SerialConnection.ts` ni `arduino/` sans qu'on le demande.
- Le prototype se joue au clavier + souris. La manette n'est branchée sur le gameplay qu'à l'étape bonus (section 6), si on le décide.
- Ne pas casser la barre d'outils de la manette dans `index.html` : elle doit rester utilisable en mode debug.

---

## 3. Architecture cible (règles non négociables)

On ajoute au boilerplate une **simulation 2D pure** et des **vues Three.js** séparées :

```
src/Experience/
  Experience.ts                 # + boucle à pas fixe, Debug, Input, Game
  Camera.ts                     # + suivi du bateau, far augmenté
  Renderer.ts                   # + couleur de fond = brouillard, ombres
  config.ts                     # TOUS les paramètres réglables (un seul objet exporté)
  Sim/                          # logique du jeu en 2D (plan XZ). N'importe JAMAIS three.
    Vec2.ts                     # petites fonctions sur {x, z}, écriture dans un paramètre out
    Rng.ts                      # mulberry32 + deriveSeed
    InputState.ts               # état des entrées (axes du pilote, cible de la lampe)
    Boat.ts
    Collision.ts
    Level.ts                    # chemin garanti, placement des rochers, position du phare
    Chunks.ts                   # chargement / libération des chunks autour du bateau
    Game.ts                     # état de partie : "playing" | "won" | "lost"
  Input/
    Keyboard.ts                 # remplit InputState (pilote)
    Mouse.ts                    # position normalisée du curseur (éclaireur)
  World/
    World.ts                    # orchestre les vues, reçoit alpha pour l'interpolation
    Atmosphere.ts               # fond, brouillard, lumière ambiante
    Waves.ts                    # fonction de vague partagée CPU + paramètres des uniforms
    Water.ts
    BoatView.ts
    RocksView.ts
    Lamp.ts
    BeamMaterial.ts             # shader additif des cônes de lumière
    Lighthouse.ts
  Debug/
    Debug.ts                    # lil-gui + stats.js, actif seulement avec #debug dans l'URL
    DebugOverlay.ts             # cercles, chemin, couloir
  Hud/
    Hud.ts                      # HTML par-dessus le canvas
```

Règles :

1. **`Sim/` n'importe jamais `three`** (ni `Experience`). Il ne connaît que des nombres et des objets simples. Les vues de `World/` lisent `Sim/`, elles ne le modifient jamais.
2. **Boucle à pas fixe** construite sur `Time` sans le casser : dans `Experience.update()`, un accumulateur alimenté par `time.delta` (plafonné, par exemple à 250 ms), des pas de 1/60 s, maximum 5 pas par frame, puis rendu avec `alpha = accumulateur / pas`. `Controller.update()` et `ControllerUI.update()` restent appelés une fois par frame comme aujourd'hui.
3. **Aucune allocation dans la boucle de jeu** : pas de `new`, de littéraux d'objet ou de tableau créés à chaque frame ou pas. Vecteurs temporaires réutilisés (`THREE.Vector3` en champs de classe côté vues), pools préalloués.
4. **Aucun `Math.random()`** dans `Sim/` : tout l'aléatoire passe par `Sim/Rng.ts`.
5. **Aucune valeur de réglage en dur** : tout est dans `config.ts`, exposé dans lil-gui quand le debug est actif.
6. **Les vagues sont purement visuelles** : la simulation 2D et les collisions les ignorent.
7. Code simple et lisible avant tout. Pas d'abstraction « pour plus tard ».

---

## 4. Comment travailler avec moi (workflow)

Le développement suit les **étapes de la section 6, dans l'ordre**. Pour chaque session :

1. Regarde la section **7. Progression** pour trouver l'étape en cours.
2. Avant de coder, **résume en quelques lignes ce que tu vas faire** et les fichiers touchés. Attends mon accord si l'étape a un choix de conception ouvert.
3. Implémente **uniquement l'étape en cours**. Ne commence pas l'étape suivante, même si c'est tentant.
4. Vérifie que `pnpm build` passe.
5. Dis-moi **comment tester l'étape à la main** (quoi lancer, quelle URL, quoi regarder, quelles touches).
6. Une fois que j'ai validé, coche l'étape dans la section 7 et note en une ligne ce qui a été fait ou décidé.

Si une demande contredit les règles des sections 2 ou 3, signale-le avant de coder.
Si une étape révèle un problème dans une étape précédente, propose la correction séparément.
Ne fais pas de commit git sans que je le demande.

### Convention de commit

Quand je demande un commit, utilise les **Conventional Commits**, en anglais, à l'impératif, sans point final :

```
<type>(<scope>): <description courte>
```

- **Types :** `feat` (nouvelle fonctionnalité), `fix` (correction), `refactor`, `perf`, `style`, `docs`, `chore` (dépendances, config, outillage), `build`.
- **Scopes :** `logic` (`Sim/`), `render` (`World/`, `Camera`, `Renderer`), `input` (`Input/`), `debug` (`Debug/`), `hud` (`Hud/`), `config` (`config.ts`), `deps`, `docs` (`CLAUDE.md`). Pour un commit qui touche plusieurs zones, choisir le scope principal ou l'omettre.
- Exemples : `feat(logic): add fixed-timestep loop`, `feat(debug): add lil-gui and stats panel`, `chore(deps): add lil-gui and stats.js`.
- Un commit par étape validée, sauf si je demande autrement. Corps du message facultatif (liste courte de ce qui change).
- **Pas de ligne de co-auteur** (`Co-Authored-By`) dans les messages de commit.

---

## 5. Réglages de départ (`config.ts`)

Valeurs de départ, à régler ensuite dans lil-gui :

| Réglage | Valeur |
| --- | --- |
| Longueur du niveau | 700 m |
| Longueur d'un chunk | 50 m |
| Chunks chargés | 1 derrière, 3 devant |
| Largeur du niveau (murs invisibles) | 60 m |
| Largeur du couloir protégé | 3 m (chemin et routes secondaires) |
| Vitesse max avant | 9 m/s |
| Vitesse de croisière (repos) / mini (frein) | 5 m/s / 2,5 m/s, pas de marche arrière |
| Cap max | ±80° autour de +Z (toujours vers l'avant) |
| Rochers par chunk | 26 (+ murs des culs-de-sac), pool de 320 |
| Routes secondaires | 80 % des chunks, 60 à 100 m, écart 8 à 18 m |
| Culs-de-sac | 50 % des chunks, 30 à 45 m, sortie étroite de 2,2 m |
| Taille du bateau | 1,2 × 0,6 × 3 m |
| Taille des rochers | 1,5 à 4 m de côté |
| Facteur de hitbox des rochers | 1,0 (cercle inscrit) |
| Angle de la lampe | 22° |
| Pénombre de la lampe | 0,4 |
| Portée de la lampe | 50 m |
| Débattement de la lampe / cap | ±100° |
| Distance min / max de la cible | 5 m / portée |
| Densité du brouillard (`FogExp2`) | 0,04 |
| Couleur fond + brouillard | bleu nuit presque noir |
| Maillage de l'eau | 150 × 150 segments sur 200 m |
| Rotation du phare | 1 tour / 7 s |
| Projecteurs du phare | demi-angle 8°, inclinaison 16° (tache à ~90 m), longueur 100 m |
| Tour du phare | rayon 4 m, hauteur 25 m |
| Plan lointain de la caméra (`far`) | 1 500 m |
| Caméra : distance / regard devant | 18 m / 30 m |

---

## 6. Étapes

Chaque étape a un **objectif**, des **tâches** et un **critère de validation**. On ne passe à la suivante qu'une fois le critère vérifié.

### Étape 1 — Prise en main du boilerplate
- `pnpm add lil-gui stats.js` (et `@types/stats.js` en dev si besoin).
- `Debug/Debug.ts` : actif seulement si l'URL contient `#debug`. Crée le panneau lil-gui et le compteur stats.js. Les autres classes y ajoutent leurs réglages via `this.experience.debug` (uniquement si `debug.active`).
- `config.ts` : objet de réglages typé, rempli avec les valeurs de la section 5.
- Retirer le cube de démo et les lumières de `World.ts`. Garder le hook `resources.on("ready")`.
- `Camera.ts` : `far` lu dans `config.ts` (1 500 m), sinon le phare sera coupé.
- `Renderer.ts` : couleur de fond lue dans `config.ts`.
- La barre d'outils de la manette reste fonctionnelle.
- **Validation :** `pnpm dev` affiche un écran vide de la couleur de fond ; avec `#debug`, lil-gui et le FPS apparaissent ; `pnpm build` passe.

### Étape 2 — Boucle à pas fixe, RNG, entrées
- Boucle à pas fixe dans `Experience.update()` (règle 2 de la section 3). Un compteur de pas exposé en debug.
- `Sim/Rng.ts` : mulberry32, fonction `deriveSeed(globalSeed, index)`. Seed lue dans l'URL (`?seed=42`), valeur par défaut sinon.
- `Sim/InputState.ts` + `Input/Keyboard.ts` : ZQSD + flèches → deux axes entre −1 et 1 (`throttle`, `steer`), lus une fois par pas. Ne pas réagir à la touche `C` (réservée au recentrage de la manette).
- `Input/Mouse.ts` : position du curseur en coordonnées normalisées (`pointermove`). Menu contextuel et sélection désactivés sur le canvas.
- Vérification du RNG en dev : même seed → même suite de nombres (simple `console.assert` au démarrage).
- **Validation :** le compteur de pas avance à 60/s, même sur un écran 120 Hz. Les axes s'affichent dans lil-gui quand on appuie sur les touches.

### Étape 3 — Bateau (simulation + affichage)
- `Sim/Boat.ts` : position (x, z), cap, vitesse le long du cap, vitesse angulaire. Garde aussi l'état précédent pour l'interpolation.
- Gaz : accélération, freinage, frottement, vitesses max avant et arrière.
- Barre : taux de rotation qui dépend de la vitesse (quasi nul à l'arrêt).
- Dérive : la direction réelle de la vitesse rattrape le cap avec un amorti.
- `World/BoatView.ts` : pavé clair, position et cap interpolés avec `alpha`, inclinaison latérale proportionnelle à la vitesse angulaire.
- Sol temporaire : un grand plan avec une `GridHelper` et une lumière de travail, pour juger du mouvement.
- `Camera.ts` : caméra derrière et au-dessus du bateau, suivi amorti de la position et du cap.
- **Validation :** on pilote le bateau de façon agréable ; à l'arrêt il ne tourne presque pas ; les virages « glissent » un peu.

### Étape 4 — Physique 2D en cercles
- `Sim/Collision.ts` : test cercle-cercle qui renvoie normale et profondeur.
- Hitbox du bateau : 3 cercles alignés (proue, milieu, poupe), recalculés à chaque pas.
- Murs invisibles gauche / droite : repoussement doux, sans défaite.
- Quelques rochers posés à la main pour tester (cubes + cercle inscrit).
- Contact avec un rocher → `Sim/Game.ts` passe à `"lost"` (simple log pour l'instant).
- `Debug/DebugOverlay.ts` : une touche (`H`) dessine tous les cercles.
- **Validation :** les cercles affichés correspondent aux cubes ; toucher un rocher déclenche `"lost"` ; les murs repoussent.

### Étape 5 — Chunks simplifiés et rochers
- `Sim/Level.ts` : chemin garanti = marche aléatoire de points le long de Z, du départ jusqu'au phare, décalage latéral limité entre deux points. Chaque chunk reprend la sortie du précédent.
- Couloir protégé autour du chemin.
- Placement des rochers par chunk : tirages aléatoires avec rejet (dans le couloir, ou trop près d'un autre rocher), nombre max d'essais, taille et rotation aléatoires.
- Dernier chunk : zone dégagée pour le phare (pas de rochers).
- `Sim/Chunks.ts` : chunks chargés autour du bateau (1 derrière, 3 devant), recalculés à partir de sa position, dans les deux sens.
- Pool de rochers préalloué, aucun `new` pendant la partie.
- `World/RocksView.ts` : un seul `InstancedMesh` de cubes, slots libres cachés.
- Les collisions ne testent que les rochers des chunks chargés.
- Debug : touche (`P`) pour afficher le chemin et le couloir.
- Vérification en dev : même seed → mêmes rochers ; aucun rocher dans le couloir (`console.assert` sur quelques centaines de seeds au démarrage en mode debug).
- **Validation :** on traverse tout le niveau en suivant le couloir ; le nombre de rochers actifs reste borné ; même seed = même niveau.

### Étape 6 — Eau en vertex shader
- `World/Waves.ts` : fonction de vague (2 ou 3 sinus ou Gerstner) en coordonnées monde, paramètres dans un seul objet partagé avec les uniforms.
- `World/Water.ts` : plan subdivisé qui suit le bateau en X et Z, `MeshStandardMaterial` modifié avec `onBeforeCompile` :
  - déplacement injecté dans `begin_vertex` ;
  - normales recalculées à partir des dérivées dans `beginnormal_vertex`.
- Matériau très sombre, rugosité faible.
- Remplace le sol temporaire de l'étape 3.
- **Validation :** les vagues bougent sans « suivre » le bateau ; la lumière de travail montre des reflets qui ondulent.

### Étape 7 — Flottaison du bateau
- Jumeau CPU de la fonction de vague (même code, mêmes paramètres, même temps que le shader).
- Hauteur de l'eau en 4 points sous la coque → hauteur, tangage, roulis, avec amorti.
- Purement visuel : rien ne change dans `Sim/`.
- Rochers fixes, base enfoncée sous le niveau moyen de l'eau.
- Debug : un petit cube posé sur l'eau à la hauteur CPU, pour vérifier la synchronisation.
- **Validation :** le bateau suit les vagues sans décalage visible ; le cube de debug colle à la surface.

### Étape 8 — Nuit et brouillard
- `World/Atmosphere.ts` : fond (`scene.background` + `clearColor`) et `FogExp2` de la même couleur (bleu nuit presque noir).
- `HemisphereLight` très faible, aucune lumière directionnelle. Retirer la lumière de travail.
- Rochers gris foncé, rugueux, sans `emissive` ni environment map.
- Debug : une touche (`L`) allume une lumière globale pour voir tout le niveau.
- **Validation :** sans lumière de debug, on ne distingue plus les rochers ; on devine à peine le bateau.

### Étape 9 — Lampe du bateau
- `World/Lamp.ts` : `SpotLight` à l'avant du bateau, cible = `Object3D` déplacé à chaque frame.
- Visée : rayon caméra → curseur, intersection avec le plan y = 0 (calcul direct, pas de raycast sur le maillage).
- Limites : angle par rapport au cap (±100°) et distance (5 m → portée) ; hors limites, on ramène la cible au point autorisé le plus proche.
- Inertie : la direction réelle rattrape la direction visée avec une vitesse de rotation max.
- **Validation :** l'éclaireur balaie la mer à la souris ; un rocher dans le faisceau saute aux yeux, un rocher hors faisceau reste invisible.

### Étape 10 — Cônes de lumière visibles
- `World/BeamMaterial.ts` : shader additif transparent pour un cône ouvert : intensité forte à la base, qui diminue avec la distance et vers les bords (Fresnel). `depthWrite: false`, `blending: AdditiveBlending`. Option `fog` réglable.
- Cône de la lampe du bateau aligné sur la `SpotLight`.
- Ombres optionnelles sur la seule `SpotLight` (shadow map 512 ou 1024), derrière un réglage. Activer `shadowMap` dans `Renderer.ts` seulement si utilisé.
- **Validation :** on voit le faisceau dans le brouillard ; le pilote voit où regarde l'éclaireur ; le FPS reste à 60.

### Étape 11 — Le phare
- `World/Lighthouse.ts`, placé au bout du chemin garanti :
  - tour (cylindre légèrement conique) soumise au brouillard ;
  - lanterne en `MeshBasicMaterial` chaud, `fog: false` ;
  - halo en sprite additif, `fog: false`, `depthWrite: false`, `sizeAttenuation: false` ;
  - deux faisceaux opposés (même `BeamMaterial`, `fog: false`) qui tournent autour de l'axe vertical ;
  - flash : le halo s'intensifie quand un faisceau pointe vers la caméra.
- Hitbox : cercle à la base, un peu plus large que la tour.
- **Validation :** la lanterne et les faisceaux sont visibles dès le départ ; la tour n'apparaît qu'en approchant ; toucher la base déclenche `"won"`.

### Étape 12 — Boucle de jeu et HUD
- `Sim/Game.ts` : états `"playing"`, `"won"`, `"lost"`. La partie démarre au premier input.
- Défaite : arrêt net, tremblement de caméra court, fondu au noir, texte « Échoué — Espace pour recommencer ».
- Victoire : arrêt, phare plus lumineux, texte « Arrivés au phare » + temps.
- Espace : relance avec la même seed. `N` : nouvelle seed. Les pools sont réinitialisés, rien n'est recréé.
- `Hud/Hud.ts` (HTML par-dessus le canvas, styles dans `style.css`) : distance restante et chronomètre, discrets. Barre d'outils de la manette visible seulement en mode `#debug`.
- **Validation :** une partie complète du départ au phare, défaite et relance instantanée, sans recharger la page.

### Étape 13 — Passe de validation du prototype
- Profilage : 60 FPS sur un portable moyen, aucune allocation récurrente (profileur mémoire Chrome, 60 s de jeu).
- Réglages finaux dans lil-gui, reportés dans `config.ts`.
- Session de test à deux joueurs, notes sur les questions de la section 8.
- **Validation :** tous les critères de la section 8 sont cochés.

### Phase 2 — Refonte d'après le proto « Jusqu'au phare » (décidée le 2026-12-10)

Un proto vibe-codé (artefact claude.ai `be9bb051-aec9-420a-9fe2-176e84bfb2ec`, un seul fichier HTML three.js) sert de référence de style et de mécaniques. On **réécrit** ses idées dans notre architecture (règles de la section 3), on ne copie pas son code (allocations par frame, `Math.random()` partout).
Choix faits : palette **grise, seul le phare est rouge** ; **4 zones à la suite** sur les 700 m ; **coque à points de vie** au lieu de la mort au premier choc ; **pas de son** ; **visuel d'abord**, mécaniques ensuite. L'étape 13 (validation) se fait après cette phase. Ces étapes lèvent les exclusions « écume », « menus » de la section 1.

- **Étape 14 — Ambiance :** palette grise, brouillard bruité qui dérive et s'épaissit au ras de l'eau, **brouillard percé par le faisceau** de la lampe, dôme de ciel (horizon gris, lueur rouge vers le phare), voiles de brume autour du bateau, eau texturée, phare rouge.
- **Étape 15 — Post-traitement :** grain, vignette, noir et blanc sauf le rouge, contraste, flou de profondeur du premier plan (réglage pour le couper, à cause du coût).
- **Étape 16 — Rochers et falaises :** colonnes de basalte à facettes (quelques variantes en `InstancedMesh`), anneau d'écume à la base, falaises le long des murs.
- **Étape 17 — Bateau :** petit chalutier (coque extrudée, cabine aux fenêtres éclairées, cheminée, mât), tête de projecteur qui pivote sur le toit.
- **Étape 18 — Coque et HUD :** points de vie (rebond, invincibilité courte, clignotement), HUD stylé (polices, coque, messages de zone), écran titre et pause (`Échap` ; `P` reste la touche debug du chemin).
- **Étape 19 — Éclaireur et dynamo :** flèches → projecteur (←→ pivot, ↑ loin et étroit, ↓ près et large), souris toujours possible ; le pilote garde ZQSD seulement. Dynamo : `K`/`L` en alternance ou molette, la lampe faiblit puis s'éteint (bonne cible pour la manette Arduino).
- **Étape 20 — Zones, écueils et profondeurs :** 4 zones à la suite avec message d'entrée ; tentacules qui approchent et fuient s'ils restent dans la lumière, **moins de rochers dans leur zone** (réglage par zone).
- **Étape 21 — Mur de brume et corne :** nappes où la lumière ne porte plus et le bateau ralentit ; corne (`E`, recharge) dont l'écho fait briller les arêtes des rochers proches.
- **Étape 22 — Houle et tempête :** rouleaux qui avancent vers le bateau (à prendre de face) — ce sont des objets de `Sim/`, la vue les ajoute à la hauteur de l'eau ; chrono de tempête (défaite à 0), pluie, éclairs.

### Étape bonus (seulement si on le décide) — Manette Arduino
- Brancher la manette dans `Input/` sans toucher à `Controller/` : par exemple dynamo (`moveAmount`) → gaz du pilote, ou gyroscope (`orientation`) → visée de la lampe à la place de la souris.
- Le clavier et la souris restent utilisables quand la manette n'est pas connectée.

---

## 7. Progression

Mettre à jour après chaque étape validée (une ligne : ce qui a été fait ou décidé).

- [x] Étape 1 — Prise en main du boilerplate : `config.ts` (valeurs section 5), `Debug/Debug.ts` (`#debug` → lil-gui + stats.js), cube et lumières retirés de `World.ts`, `far` et couleur de fond lus dans `config.ts`.
- [x] Étape 2 — Boucle à pas fixe, RNG, entrées : pas fixe 60 Hz dans `Experience.update()` (réglages dans `config.loop`, surplus abandonné si trop en retard), `Sim/Rng.ts` (mulberry32 + `deriveSeed`, seed via `?seed=`), `InputState`, `Keyboard` (ZQSD + flèches), `Mouse`, section debug « Boucle et entrées ».
- [x] Étape 3 — Bateau : `Sim/Boat.ts` (gaz, barre dépendant de la vitesse, dérive, état précédent), `World/BoatView.ts` (pavé interpolé, roulis), sol temporaire + grille, caméra de suivi amortie ; cap 0 = +Z, droite = cap qui diminue ; réglages dans `config.boat` / `config.camera` et lil-gui.
- [x] Étape 4 — Physique 2D en cercles : `Sim/Collision.ts` (cercle-cercle, pool de rochers, murs doux), `Sim/Game.ts` (`playing`/`won`/`lost`), hitbox bateau en 3 cercles, 5 rochers de test dans `config.rocks.test`, `World/RocksView.ts`, `Debug/DebugOverlay.ts` (touche `H`).
- [x] Étape 5 — Chunks simplifiés et rochers : `Sim/Level.ts` (chemin garanti précalculé, chaîné de chunk en chunk, rochers par chunk avec rejet couloir / chevauchement, dernier chunk et départ dégagés), `Sim/Chunks.ts` (1 derrière, 3 devant), pool de rochers libéré par chunk, touche `P` (chemin + couloir), asserts sur 300 seeds en `#debug`.
- [x] Étape 6 — Eau en vertex shader : `World/Waves.ts` (somme de 3 sinus directionnels, hauteur seule pour un jumeau CPU direct, `heightAt` déjà prêt), `World/Water.ts` (plan 200 m / 150 segments qui suit le bateau par cellule, `onBeforeCompile` : vague + normales analytiques), sol temporaire retiré, réglages dans `config.water` et lil-gui (« Eau », « Vagues »).
- [x] Étape 7 — Flottaison du bateau : `BoatView` lit la hauteur de l'eau en 4 points (proue, poupe, bâbord, tribord) via `Waves.heightAt` → hauteur, tangage, roulis amortis (`config.boat.float`), rochers enfoncés de `config.rocks.sink`, cube sonde de vague en `#debug`.
- [x] Étape 8 — Nuit et brouillard : `World/Atmosphere.ts` (fond + `FogExp2` + `clearColor` de même couleur, `HemisphereLight` très faible, réglages « Atmosphère »), lumière de travail retirée, rochers gris foncé rugueux (`config.rocks.color` / `roughness`), touche `L` en `#debug` : lumière globale + brouillard coupé.
- [x] Étape 9 — Lampe du bateau : `World/Lamp.ts` (`SpotLight` à l'avant, suit la flottaison ; visée rayon caméra → plan y = 0, limites ±100° / 5 m → portée, rotation max + distance amortie), `config.lamp.angle` = demi-angle du cône, intensité 300, réglages « Lampe » dans lil-gui.
- [x] Étape 10 — Cônes de lumière visibles : `World/BeamMaterial.ts` (cône ouvert additif, baisse le long de l'axe et vers les bords, le brouillard éteint le faisceau au lieu de le teinter, géométrie unité mise à l'échelle), cône aligné sur la `SpotLight` dans `Lamp`, ombres optionnelles de la seule lampe (`config.lamp.shadows`, off par défaut), réglages « Cône visible » et « Ombres » dans lil-gui.
- [x] Étape 11 — Le phare : `World/Lighthouse.ts` au bout du chemin (tour conique sous brouillard, lanterne + halo sprite sans brouillard, 2 faisceaux `BeamMaterial` inclinés tournant en 7 s, flash du halo face à la caméra), hitbox à la base dans `Collision` → `"won"`, cercle affiché avec `H`, réglages `config.lighthouse` / lil-gui « Phare » ; cadrage caméra (`lookAhead` 8) laisse le phare hors champ au départ, non corrigé.
- [x] Étape 12 — Boucle de jeu et HUD : `Game` (départ au premier input du pilote, chrono `elapsed`, `stateTime`), arrêt net du bateau en fin de partie, relance Espace (même seed) / N (nouvelle seed, écrite dans l'URL) en pleine partie aussi, sans rien recréer ; tremblement + fondu au noir à la défaite, phare plus lumineux à la victoire (`config.game`, lil-gui « Fin de partie ») ; `Hud/Hud.ts` (distance, chrono, aide de départ, messages), barre manette visible seulement en `#debug`.
- [ ] Étape 13 — Passe de validation (en cours : réglages de jouabilité, voir « Décisions prises » ; reste le profilage et la session à deux)
- [x] Étape 14 — Ambiance : palette grise (brouillard `#121212`, phare rouge), `World/NoisyFog.ts` (brouillard bruité qui dérive, voile au ras de l'eau, creusé par le faisceau de la lampe, injecté dans tous les matériaux), `World/Sky.ts` (couleur du brouillard sous l'horizon, lueur rouge vers le phare), `World/MistVeils.ts` (64 voiles en brouillard three simple : le bruit dessus coûtait ~14 ms par image), eau texturée calée sur le monde (`World/NoiseTexture.ts`).
- [x] Étape 15 — Post-traitement : `PostProcessing.ts` (une seule passe plein écran, sans `EffectComposer`, possédée par `Renderer`) : flou du premier plan d'après la profondeur (se coupe), exposition, noir et blanc sauf le rouge (part du rouge dans la couleur), contraste à pivot bas, vignette, grain ; cible en demi-flottants (le 8 bits fait des bandes dans le brouillard), MSAA 2× et 8 échantillons de flou (~0,2 ms en plus) ; réglages `config.post` et lil-gui « Post-traitement ».
- [x] Étape 16 — Rochers et falaises : `World/BasaltGeometry.ts` (6 variantes de groupes de prismes à facettes, tenant dans le cercle de la hitbox, hauteur 1,1 à 2,4 × côté), un `InstancedMesh` par variante dans `RocksView` (variante et hauteur tirées de la position), `World/Foam.ts` (anneaux posés sur les vagues dans le shader, bruit + pulsations, mélange `max` : l'écume n'assombrit jamais l'eau et reste invisible hors de la lumière), `World/Cliffs.ts` (colonnes fixes derrière les murs, avec écume), caméra gardée en deçà des falaises (`camera.wallMargin`) ; réglages `config.rocks.columns` / `foam`, `config.cliffs`.
- [x] Étape 17 — Bateau : `World/Trawler.ts` (coque extrudée vue de dessus, fond resserré, tonture ; cabine à l'avant aux fenêtres éclairées sans brouillard ; cheminée, mât, barre de flèche, bôme ; feux sur les flancs de la cabine ; projecteur socle + fourche qui pivote + corps qui vise), géométries reconstruites en debug, matériaux créés une fois ; `Lamp` vise depuis le pivot et place la lumière sur la vitre (`lamp.mountForward` / `mountHeight` retirés) ; réglages `config.boat.model`, lil-gui « Bateau → Chalutier ».
- [x] Étape 18 — Coque et HUD : `Game` (état `"title"` au chargement, pause `Échap`, `hull` / `invincible` / `hitTime`, `hit()`), rochers qui repoussent et font rebondir (`Boat.bounce` / `slowDown`), un point perdu par choc hors invincibilité ; clignotement du modèle, petit tremblement au choc ; `Hud` restylé (Cormorant Garamond + IBM Plex Mono, crans de coque, voile rouge, bandeau de message prêt pour les zones, écran titre, pause) ; la relance saute le titre ; réglages `config.hull` / `config.hud`, lil-gui « Coque » et « HUD ».
- [x] Étape 19 — Éclaireur et dynamo : pilote sur ZQSD seul ; flèches → lampe (←→ pivot par rapport au cap, ↑↓ distance), souris toujours possible (la dernière entrée utilisée commande) ; mise au point sur un seul axe, souris comprise (cône de `lamp.angleWide` 32° près à `angleNarrow` 14° loin) ; `Sim/Dynamo.ts` (charge qui baisse une fois la course partie, K/L en alternance ou molette pour recharger, lampe qui faiblit et vacille sous `lowCharge`, éteinte à 0) ; jauge « Lampe » dans le HUD ; lumière de debug déplacée de `L` à `O` ; réglages `config.dynamo`, `lamp.keyboard` / `flicker`, lil-gui « Dynamo ».
- [x] Étape 20 — Zones, écueils et profondeurs : visée de la lampe déplacée dans `Sim/Searchlight.ts` (pas fixe, `isLit`, `lamp.litMinPower`), `Mouse` donne le point visé sur l'eau, `Lamp` n'affiche plus que l'état interpolé ; `config.zones` (4 zones de 175 m, message, `rocksFactor`, 0,35 aux Profondeurs), `Sim/Zones.ts`, nom de zone + bandeau d'entrée dans le HUD ; `Sim/Tentacles.ts` (pool, seed du niveau : dorment, se dressent et approchent, fuient après `litTime` dans la lumière, frappent la coque sinon), `World/TentaclesView.ts` (bras en chapelets de sphères, anneau d'eau sans brouillard), cercles avec `H`, lil-gui « Tentacules » et « Zones ».
- [x] Étape 21 — Mur de brume et corne : `Sim/FogBanks.ts` (3 bandes de 42 à 56 m en travers du niveau dans leur zone, seed du niveau, entrée progressive : bateau à 50 %, lampe à 25 % de sa portée via `Boat.speedFactor` / `Searchlight.rangeFactor`) ; `NoisyFog` épaissit le brouillard selon la part du trajet caméra → point dans les bandes (au-delà de `near` 18 m, bords ondulés, teinte plus claire), le faisceau creuse aussi la brume épaisse ; `Sim/Horn.ts` (E, recharge 6 s) + écho dans le matériau des rochers et falaises (onde, arêtes qui brillent après le brouillard) ; jauge « Corne » dans le HUD ; réglages `config.fogBanks` / `config.horn`, lil-gui « Mur de brume » et « Corne ».
- [x] Étape 22 — Houle et tempête : `Sim/Swells.ts` (pool, rouleaux tirés avec la seed dans la zone de la houle, crêtes droites qui avancent vers le bateau à ±35° ; au passage, de face à 30° près : léger ralentissement, de travers : un point de coque + poussée), ajoutés à la fonction de vague de `Waves` (shader + CPU : eau, écume, flottaison) avec un liseré d'écume sans brouillard sur les crêtes ; `Sim/Storm.ts` (chrono de 150 s sur toute la course, défaite « Pris par la tempête », `game.lossCause`, intensité qui monte, au moins 0,8 dans la houle) ; `World/Rain.ts` (traits animés dans le shader, plus brillants dans le faisceau), `World/Lightning.ts` (double éclat : lumière ambiante, brouillard, ciel) ; chrono « tempête » dans le HUD ; réglages `config.swells` / `config.storm`, lil-gui « Houle » et « Tempête ».
- [ ] Bonus — Manette Arduino

**Décisions prises :**
- Visibilité du bateau : feux de navigation (rouge bâbord, vert tribord, blanc poupe, sans brouillard), coque très légèrement émissive, petite `PointLight` de pont (`config.boat.lights`).
- Conduite : le bateau avance toujours après le premier input (croisière au repos, Z accélère, S freine jusqu'à une vitesse mini) ; plus de marche arrière ni de demi-tour (cap borné à ±80°). `maxSpeedBackwardRatio` et `drag` retirés de `config.boat`.
- Niveau : chemin sinueux (la pente varie peu à peu : `pathMaxSlope`, `pathTurn`) + routes secondaires qui quittent le chemin et le rejoignent, chacune avec son couloir protégé (`config.level.branch`).
- Culs-de-sac (`config.level.deadEnd`) : couloir muré qui finit sur un bouchon de rochers, percé d'une sortie étroite d'où un passage dégagé ramène au chemin. Pas de mort automatique : se tromper coûte une passe serrée.
- Difficulté : mer dense (26 rochers / chunk), couloir de 3 m, bateau plus rapide. Asserts `#debug` sur 300 seeds : aucun rocher dans un couloir ni sur une sortie, pool suffisant sur la fenêtre de chunks chargés.
- Phare : lumière au pied côté arrivée + petite lanterne sans brouillard ; les deux faisceaux sont de vrais projecteurs (cône visible + `SpotLight` alignés) penchés vers la mer, la tache de lumière tourne autour du phare (`config.lighthouse.base` / `sweep`).
- Phare vu de loin : seule sa lumière (lanterne, halo, faisceaux) se voit dès le départ ; la tour s'efface avec la distance (`lighthouse.towerHideDistance` 170 m → `towerShowDistance` 70 m), car le brouillard seul laissait une silhouette sombre devant le ciel plus clair. Le post-traitement écrête les couleurs trop fortes en gardant leur teinte (sinon le rouge intense des projecteurs virait au blanc). Reste à comprendre : une capture du départ montrait encore halo et faisceaux blancs, non reproduit dans le navigateur de Claude.
- Caméra : distance 18 m, regard devant 30 m (le phare est dans le champ dès le départ). Sonde de vague (cube vert) cachée par défaut.
- Export de la config pour les designers (`Debug/Debug.ts`, dossier lil-gui « Config », `#debug` seulement) : copier / télécharger `config.json`, importer un fichier (recharge la page), revenir à `config.ts`. Les réglages modifiés sont sauvegardés dans le `localStorage` et réappliqués au démarrage, avant la construction du jeu ; l'import ignore les clés inconnues ou de mauvais type. Les valeurs retenues sont reportées à la main dans `config.ts` (garder les commentaires).

---

## 8. Critères de fin du prototype

- [ ] Une partie complète se joue du départ au phare, avec défaite sur un rocher et relance immédiate.
- [ ] Le phare est visible dès le départ ; les rochers hors de la lampe sont réellement invisibles.
- [ ] Le bateau monte et descend avec les vagues sans décalage visible.
- [ ] 60 FPS sur un portable moyen, lampe et faisceaux compris.

**Questions auxquelles le prototype doit répondre :**
- Le duo pilote + éclaireur fait-il parler les joueurs entre eux (« à gauche ! », « éclaire devant ! ») ?
- Le noir est-il trop punitif ? (Pistes : lampe plus large, un peu de lune, écume lumineuse autour des rochers.)
- L'éclaireur s'ennuie-t-il ? (Pistes : batterie qui se vide, rochers visibles seulement en lumière directe.)
