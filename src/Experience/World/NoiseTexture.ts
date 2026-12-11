import * as THREE from "three";

export type NoiseTextureKind = "streaks" | "puff";

// Textures de bruit dessinées une fois sur un canvas au démarrage (purement visuel, hors Sim/) :
// - "streaks" : traînées grises répétables, étirées en x (surface de l'eau) ;
// - "puff" : tache blanche aux bords effilochés, alpha seulement (brume, écume).
export default class NoiseTexture {
    static create(kind: NoiseTextureKind, size: number, scale: number) {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d")!;
        const image = context.createImageData(size, size);

        // Bruit de valeur sur une grille de GRID × GRID qui se répète (texture sans couture)
        const GRID = 8;
        const grid = new Float32Array(GRID * GRID);
        for (let i = 0; i < grid.length; i++) grid[i] = Math.random();
        const at = (x: number, y: number) => grid[(((x % GRID) + GRID) % GRID) + (((y % GRID) + GRID) % GRID) * GRID];
        const value = (x: number, y: number) => {
            const xi = Math.floor(x);
            const yi = Math.floor(y);
            const fx = x - xi;
            const fy = y - yi;
            const sx = fx * fx * (3 - 2 * fx);
            const sy = fy * fy * (3 - 2 * fy);
            const top = at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx;
            const bottom = at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx;
            return top * (1 - sy) + bottom * sy;
        };

        // Traînées : fréquence plus forte en y qu'en x (entier, pour rester répétable)
        const stretchY = kind === "streaks" ? 3 : 1;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                // 5 octaves ; avec scale multiple de GRID, chaque octave reste répétable
                let v = 0;
                let amplitude = 0.5;
                let frequency = 1;
                for (let o = 0; o < 5; o++) {
                    v += amplitude * value((x / size) * scale * frequency, (y / size) * scale * frequency * stretchY);
                    amplitude *= 0.5;
                    frequency *= 2;
                }

                const i = (y * size + x) * 4;
                if (kind === "puff") {
                    const dx = x / size - 0.5;
                    const dy = y / size - 0.5;
                    const d = Math.sqrt(dx * dx + dy * dy) * 2;
                    const alpha = Math.max(0, 1 - d * d) * Math.min(1, Math.max(0, v * 1.8 - 0.35));
                    image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
                    image.data[i + 3] = alpha * 255;
                } else {
                    const k = Math.pow(v, 2.2) * 1.9;
                    image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.min(255, 90 + k * 165);
                    image.data[i + 3] = 255;
                }
            }
        }
        context.putImageData(image, 0, 0);

        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        if (kind === "streaks") texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        return texture;
    }
}
