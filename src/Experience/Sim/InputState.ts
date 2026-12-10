// État des entrées lu par la simulation, une fois par pas.
export default class InputState {
    // Pilote : axes entre -1 et 1
    throttle = 0; // +1 = avant, -1 = arrière
    steer = 0; // +1 = droite, -1 = gauche

    // Éclaireur : position du curseur normalisée, -1 à 1 (x vers la droite, y vers le haut)
    targetX = 0;
    targetY = 0;
}
