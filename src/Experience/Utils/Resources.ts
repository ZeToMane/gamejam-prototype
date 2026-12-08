import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import EventEmitter from "./EventEmitter";
import type { Source } from "../sources";

export default class Resources extends EventEmitter {
    sources: Source[];
    items: Record<string, any> = {};
    toLoad: number;
    loaded = 0;
    loaders: { gltfLoader: GLTFLoader; textureLoader: THREE.TextureLoader };

    constructor(sources: Source[]) {
        super();
        this.sources = sources;
        this.toLoad = sources.length;

        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath(
            "https://www.gstatic.com/draco/versioned/decoders/1.5.6/",
        );

        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);

        this.loaders = { gltfLoader, textureLoader: new THREE.TextureLoader() };

        // Defer so listeners registered right after construction still fire
        queueMicrotask(() => this.startLoading());
    }

    startLoading() {
        if (this.toLoad === 0) {
            this.trigger("ready");
            return;
        }

        for (const source of this.sources) {
            if (source.type === "gltfModel") {
                this.loaders.gltfLoader.load(source.path, (file) =>
                    this.sourceLoaded(source, file),
                );
            } else if (source.type === "texture") {
                this.loaders.textureLoader.load(source.path, (file) =>
                    this.sourceLoaded(source, file),
                );
            }
        }
    }

    sourceLoaded(source: Source, file: any) {
        this.items[source.name] = file;
        this.loaded++;
        if (this.loaded === this.toLoad) this.trigger("ready");
    }
}
