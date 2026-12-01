declare module 'three/addons/postprocessing/EffectComposer.js' {
  import type { WebGLRenderer, WebGLRenderTarget } from 'three';

  export class EffectComposer {
    constructor(renderer: WebGLRenderer, renderTarget?: WebGLRenderTarget);
    addPass(pass: { setSize(width: number, height: number): void }): void;
    setSize(width: number, height: number): void;
    setPixelRatio(pixelRatio: number): void;
    render(delta?: number): void;
    dispose(): void;
  }
}

declare module 'three/addons/postprocessing/RenderPass.js' {
  import type { Camera, Scene } from 'three';

  export class RenderPass {
    constructor(scene: Scene, camera: Camera);
    setSize(width: number, height: number): void;
  }
}

declare module 'three/addons/postprocessing/UnrealBloomPass.js' {
  import type { Vector2 } from 'three';

  export class UnrealBloomPass {
    constructor(resolution: Vector2, strength?: number, radius?: number, threshold?: number);
    strength: number;
    radius: number;
    threshold: number;
    resolution: Vector2;
    setSize(width: number, height: number): void;
    dispose(): void;
  }
}

declare module 'three/addons/geometries/RoundedBoxGeometry.js' {
  import { BufferGeometry } from 'three';

  export class RoundedBoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number);
  }
}

declare module 'three/addons/postprocessing/OutputPass.js' {
  export class OutputPass {
    constructor();
    setSize(width: number, height: number): void;
    dispose(): void;
  }
}
