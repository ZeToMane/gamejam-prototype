export interface Source {
    name: string;
    type: "gltfModel" | "texture";
    path: string;
}

// Add assets here (files live in /public/assets)
// e.g. { name: "level", type: "gltfModel", path: "/assets/level.glb" }
export default [] as Source[];
