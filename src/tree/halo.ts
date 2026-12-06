import * as THREE from 'three';

export type AlbumChapter = 0 | 1;

export function createPhotoHalo(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color() },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        vec2 position = (vUv - 0.5) * 2.0;
        float radius = length(position);
        float veil = exp(-radius * radius * 6.8);
        float core = exp(-radius * radius * 69.0);
        vec2 streak = exp(-abs(position) * vec2(28.0, 36.0));
        float glint = (streak.x + streak.y) * exp(-radius * 4.5);
        float glow = (veil * 0.39 + core * 0.72 + glint * 0.29) * (1.0 - smoothstep(0.74, 1.0, radius));
        gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.97, 0.91), min(1.0, core * 0.94 + glint * 0.28)), glow * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
