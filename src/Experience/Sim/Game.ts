export type GameState = "playing" | "won" | "lost";

// État de partie. Les étapes suivantes ajoutent le démarrage, la victoire et la relance.
export default class Game {
    state: GameState = "playing";

    lose() {
        if (this.state !== "playing") return;
        this.state = "lost";
        console.log("Partie : lost");
    }

    win() {
        if (this.state !== "playing") return;
        this.state = "won";
        console.log("Partie : won");
    }
}
