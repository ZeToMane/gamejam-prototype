// État des entrées lu par la simulation, une fois par pas.
export default class InputState {
    // Pilote (ZQSD) : axes entre -1 et 1
    throttle = 0; // +1 = avant, -1 = arrière
    steer = 0; // +1 = droite, -1 = gauche
    horn = false; // E appuyé depuis le pas précédent

    // Éclaireur à la souris : position du curseur normalisée, -1 à 1 (x vers la droite, y vers le haut)
    targetX = 0;
    targetY = 0;
    // Point visé par le curseur sur le plan de l'eau (y = 0), en coordonnées monde (m)
    aimX = 0;
    aimZ = 0;
    aimMoved = false; // la souris a bougé depuis le pas précédent : la lampe repasse en visée souris

    // Éclaireur aux flèches : axes entre -1 et 1
    lampTurn = 0; // +1 = droite, -1 = gauche
    lampFocus = 0; // +1 = loin et étroit, -1 = près et large

    // Dynamo : tours de manivelle depuis le pas précédent (K/L en alternance, molette)
    crank = 0;
}
