import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../quality';

export interface DecorState {
  form: number;
  time: number;
  scatterWidth: number;
  burst: number;
  intro: number;
  visible: boolean;
  pixelRatio: number;
  camera: THREE.Camera;
}

export interface DecorHandle {
  group: THREE.Group;
  world: THREE.Group;
  update(state: DecorState): void;
  dispose(): void;
}

const ornamentVertex = /* glsl */ `
attribute float aPart;
attribute vec3 aHome;
attribute vec3 aScatter;
attribute float aPhase;
attribute float aScale;
attribute float aYaw;
attribute vec3 aColor;
uniform float uForm;
uniform float uTime;
uniform float uScatterWidth;
uniform float uBurst;
uniform float uIntro;
varying float vPart;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vView;

mat2 spin(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  float spread = 1.0 - uForm;
  float stagger = 0.03 + aPhase * 0.46;
  float release = smoothstep(stagger, min(0.98, stagger + 0.42), spread);
  float flight = sin(release * 3.14159);
  vec3 dest = aScatter;
  dest.xz *= uScatterWidth * (1.0 + uBurst * 0.42);
  dest.y += flight * (0.32 + aPhase * 0.38) + uBurst * 0.28;
  float yaw = aYaw + flight * (1.5 + aPhase * 2.4) + release * sin(uTime * 0.32 + aPhase * 6.28318) * 0.5;
  float tumble = flight * (0.7 + aPhase) + release * sin(uTime * 0.48 + aPhase * 4.0) * 0.32;
  vec3 center = mix(aHome, dest, release);
  center.y += sin(uTime * 0.65 + aPhase * 6.28318) * 0.04 * release;
  if (uIntro < 0.999) {
    float delay = (1.0 - clamp(aHome.y / 2.7, 0.0, 1.0)) * 0.42 + aPhase * 0.16;
    float arrival = smoothstep(delay, min(0.99, delay + 0.34), uIntro);
    vec3 orbit = dest;
    orbit.xz = spin((1.0 - uIntro) * 2.6) * orbit.xz;
    center = mix(orbit, center, arrival);
    yaw += (1.0 - arrival) * 1.4;
  }
  vec3 p = position * aScale;
  vec3 n = normal;
  p.xz = spin(yaw) * p.xz;
  n.xz = spin(yaw) * n.xz;
  p.yz = spin(tumble) * p.yz;
  n.yz = spin(tumble) * n.yz;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(center + p, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * n);
  vView = mv.xyz;
  vColor = aColor;
  vPart = aPart;
}
`;

const ornamentFragment = /* glsl */ `
uniform float uGloss;
varying float vPart;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vView;

void main() {
  vec3 n = normalize(vNormal);
  vec3 key = normalize(vec3(-0.32, 0.78, 0.48));
  vec3 fill = normalize(vec3(0.45, 0.2, 0.72));
  float wrap = clamp(dot(n, key) * 0.58 + 0.52, 0.0, 1.0);
  float bounce = clamp(dot(n, fill) * 0.35 + 0.4, 0.0, 1.0);
  vec3 viewDir = normalize(-vView);
  float spec = pow(max(dot(n, normalize(key + viewDir)), 0.0), mix(16.0, 46.0, uGloss));
  vec3 ribbon = vec3(0.86, 0.62, 0.22);
  vec3 bow = vec3(0.98, 0.86, 0.58);
  vec3 albedo = vPart > 1.5 ? bow : vPart > 0.5 ? ribbon : vColor;
  vec3 color = albedo * (0.22 + wrap * 0.92 + bounce * 0.18);
  color += spec * mix(0.16, 0.9, uGloss) * vec3(1.0, 0.95, 0.82);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`;

const sparkleVertex = /* glsl */ `
attribute vec3 aScatter;
attribute vec3 aColor;
attribute float aPhase;
attribute float aSize;
uniform float uForm;
uniform float uTime;
uniform float uScatterWidth;
uniform float uBurst;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vTwinkle;
varying float vRelease;

mat2 spin(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  float spread = 1.0 - uForm;
  float stagger = 0.02 + aPhase * 0.4;
  float release = smoothstep(stagger, min(0.98, stagger + 0.45), spread);
  vec3 dest = aScatter;
  dest.xz *= uScatterWidth * (1.0 + uBurst * 0.5);
  dest.y += sin(release * 3.14159) * (0.2 + aPhase * 0.35);
  vec3 pos = mix(position, dest, release);
  pos.y += sin(uTime * 0.8 + aPhase * 6.28318) * 0.05 * release;
  pos.xz = spin(release * 0.3 * sin(uTime * 0.2 + aPhase)) * pos.xz;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.65 + 0.35 * sin(uTime * (1.4 + aPhase) + aPhase * 12.0);
  float size = aSize * mix(0.5, 1.15, release) * tw;
  gl_PointSize = clamp(size * uPixelRatio * (280.0 / max(0.2, -mv.z)), 1.0, 54.0);
  vColor = aColor;
  vTwinkle = tw;
  vRelease = release;
}
`;

const sparkleFragment = /* glsl */ `
varying vec3 vColor;
varying float vTwinkle;
varying float vRelease;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r2 = dot(p, p);
  if (r2 > 0.25) discard;
  float d = r2 * 4.0;
  float core = exp(-d * 7.0);
  float aura = exp(-d * 1.6);
  float rays = (exp(-abs(p.x) * 28.0) + exp(-abs(p.y) * 28.0)) * exp(-d * 1.2);
  float alpha = (core * 0.9 + aura * 0.28 + rays * 0.45) * (0.28 + 0.72 * vRelease) * vTwinkle;
  gl_FragColor = vec4(vColor * (0.35 + core * 0.65 + rays * 0.4), alpha * 0.72);
  #include <colorspace_fragment>
}
`;

const ribbonVertex = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  float wave = sin(uv.x * 8.0 + uTime * 0.55);
  p.x += wave * 0.14;
  p.z += cos(uv.x * 6.5 - uTime * 0.42) * 0.12;
  p.y += sin(uv.x * 5.0 + uTime * 0.33) * 0.08;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const ribbonFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
void main() {
  float edge = smoothstep(0.0, 0.46, vUv.y) * smoothstep(1.0, 0.54, vUv.y);
  float ends = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
  float pulse = 0.72 + 0.28 * sin(vUv.x * 16.0 + uTime * 0.8);
  gl_FragColor = vec4(uColor * (0.55 + pulse), edge * ends * pulse * uOpacity);
  #include <colorspace_fragment>
}
`;

function unit(index: number): number {
  const value = Math.sin(index * 127.1 + 19.2) * 43758.5453;
  return value - Math.floor(value);
}

function tag(geometry: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const count = geometry.getAttribute('position').count;
  const parts = new Float32Array(count);
  parts.fill(part);
  geometry.setAttribute('aPart', new THREE.BufferAttribute(parts, 1));
  return geometry;
}

function giftGeometry(): THREE.BufferGeometry {
  const body = tag(new THREE.BoxGeometry(0.82, 0.64, 0.82), 0);
  const bandA = tag(new THREE.BoxGeometry(0.13, 0.68, 0.9), 1);
  const bandB = tag(new THREE.BoxGeometry(0.9, 0.68, 0.13), 1);
  const bowA = tag(new THREE.BoxGeometry(0.36, 0.1, 0.14), 2);
  bowA.translate(0, 0.42, 0);
  bowA.rotateY(0.55);
  const bowB = tag(new THREE.BoxGeometry(0.36, 0.1, 0.14), 2);
  bowB.translate(0, 0.45, 0);
  bowB.rotateY(-0.55);
  const knot = tag(new THREE.BoxGeometry(0.12, 0.12, 0.12), 2);
  knot.translate(0, 0.48, 0);
  const merged = mergeGeometries([body, bandA, bandB, bowA, bowB, knot]);
  if (!merged) throw new Error('gift geometry');
  return merged;
}

function baubleGeometry(widthSegments: number): THREE.BufferGeometry {
  const sphere = tag(new THREE.SphereGeometry(0.5, widthSegments, Math.max(8, widthSegments - 4)), 0);
  const cap = tag(new THREE.CylinderGeometry(0.11, 0.18, 0.16, 8), 1);
  cap.translate(0, 0.54, 0);
  const hook = tag(new THREE.BoxGeometry(0.045, 0.14, 0.045), 1);
  hook.translate(0, 0.68, 0);
  const merged = mergeGeometries([sphere, cap, hook]);
  if (!merged) throw new Error('bauble geometry');
  return merged;
}

function writeColor(target: Float32Array, index: number, hex: number): void {
  const color = new THREE.Color(hex);
  target[index * 3] = color.r;
  target[index * 3 + 1] = color.g;
  target[index * 3 + 2] = color.b;
}

function coneRadius(yNorm: number): number {
  return 0.06 + 1.05 * (1 - Math.min(1, Math.max(0, yNorm))) ** 0.84;
}

function scatterPoint(seed: number, target: Float32Array, index: number): void {
  const angle = unit(seed) * Math.PI * 2;
  const radius = 0.45 + unit(seed + 3) ** 0.62 * 2.7;
  const y = 0.12 + unit(seed + 7) * 3.25;
  const squash = 0.55 + unit(seed + 11) * 0.95;
  target[index * 3] = Math.cos(angle) * radius;
  target[index * 3 + 1] = y;
  target[index * 3 + 2] = Math.sin(angle) * radius * squash;
}

const giftPalette = [0xc4232c, 0x1e7a3a, 0xd4a24a, 0x8e1d32, 0xf0d48a, 0x206b4a, 0xb4333a, 0xe8c56b];
const baublePalette = [0xd0122a, 0xf0c14d, 0xf7f1e4, 0x1f7a45, 0xc81e3a, 0xe8b15a, 0xf3e2a0, 0x9e1c38];
const sparklePalette = [0xfff4d2, 0xffd56a, 0xfff8ea, 0xffc14a, 0xd7ecff, 0xffe0a0];

function ornamentMaterial(gloss: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uForm: { value: 1 },
      uTime: { value: 0 },
      uScatterWidth: { value: 1 },
      uBurst: { value: 0 },
      uIntro: { value: 1 },
      uGloss: { value: gloss },
    },
    vertexShader: ornamentVertex,
    fragmentShader: ornamentFragment,
  });
}

function placeOrnaments(
  mesh: THREE.InstancedMesh,
  count: number,
  kind: 'gift' | 'bauble',
  seed: number,
): void {
  const home = new Float32Array(count * 3);
  const scatter = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const scale = new Float32Array(count);
  const yaw = new Float32Array(count);
  const color = new Float32Array(count * 3);
  const palette = kind === 'gift' ? giftPalette : baublePalette;
  for (let i = 0; i < count; i += 1) {
    const n = seed + i * 17;
    const pile = kind === 'gift' && unit(n) < 0.78;
    if (pile) {
      const angle = unit(n + 1) * Math.PI * 2;
      const radius = unit(n + 2) ** 0.55 * 1.2;
      home[i * 3] = Math.cos(angle) * radius;
      home[i * 3 + 1] = 0.16 + unit(n + 4) * 0.32;
      home[i * 3 + 2] = Math.sin(angle) * radius * 0.92;
    } else {
      const yNorm = kind === 'gift' ? 0.04 + unit(n + 1) * 0.42 : 0.06 + unit(n + 1) ** 0.9 * 0.9;
      const y = 0.28 + yNorm * 2.25;
      const angle = unit(n + 2) * Math.PI * 2;
      const radius = coneRadius(yNorm) * (0.62 + unit(n + 5) * 0.4);
      home[i * 3] = Math.cos(angle) * radius;
      home[i * 3 + 1] = y;
      home[i * 3 + 2] = Math.sin(angle) * radius;
    }
    scatterPoint(n + 20, scatter, i);
    phase[i] = unit(n + 8);
    yaw[i] = unit(n + 9) * Math.PI * 2;
    scale[i] = kind === 'gift'
      ? 0.2 + unit(n + 6) ** 0.85 * 0.18
      : 0.11 + unit(n + 6) * 0.13;
    writeColor(color, i, palette[i % palette.length]);
  }
  const geometry = mesh.geometry;
  geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3));
  geometry.setAttribute('aScatter', new THREE.InstancedBufferAttribute(scatter, 3));
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  geometry.setAttribute('aScale', new THREE.InstancedBufferAttribute(scale, 1));
  geometry.setAttribute('aYaw', new THREE.InstancedBufferAttribute(yaw, 1));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(color, 3));
}

function helixGeometry(options: {
  segments: number;
  turns: number;
  y0: number;
  y1: number;
  r0: number;
  r1: number;
  width: number;
  phase: number;
}): THREE.BufferGeometry {
  const { segments, turns, y0, y1, r0, r1, width, phase } = options;
  const positions = new Float32Array((segments + 1) * 6);
  const uvs = new Float32Array((segments + 1) * 4);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const angle = phase + t * Math.PI * 2 * turns;
    const y = y0 + (y1 - y0) * t;
    const radius = r0 + (r1 - r0) * t;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const side = width * (0.7 + 0.3 * Math.sin(t * Math.PI));
    const o = i * 2;
    positions.set([cx, y - side, cz, cx, y + side, cz], o * 3);
    uvs.set([t, 0, t, 1], o * 2);
    if (i < segments) {
      const a = o;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function ribbonMaterial(color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: ribbonVertex,
    fragmentShader: ribbonFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function mountainGeometry(seed: number, peaks: number, width: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const heights: number[] = [];
  for (let i = 0; i <= peaks; i += 1) {
    const edge = i === 0 || i === peaks;
    const spike = i % 2 === 0 ? 1 : 0.7;
    const n = (0.2 + unit(seed + i * 3) * 0.8) * spike;
    heights.push(edge ? height * 0.08 : height * n);
  }
  const push = (x: number, y: number, snowy: boolean): void => {
    positions.push(x, y, 0);
    const color = new THREE.Color(snowy ? 0xb7c6d8 : y < height * 0.22 ? 0x070b14 : 0x10182a);
    colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < peaks; i += 1) {
    const x0 = (i / peaks - 0.5) * width;
    const x1 = ((i + 1) / peaks - 0.5) * width;
    const y0 = heights[i];
    const y1 = heights[i + 1];
    const snow0 = y0 > height * 0.78;
    const snow1 = y1 > height * 0.78;
    push(x0, 0, false);
    push(x1, 0, false);
    push(x1, y1, snow1);
    push(x0, 0, false);
    push(x1, y1, snow1);
    push(x0, y0, snow0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function makeCabin(): THREE.Group {
  const cabin = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.72, 0.82),
    new THREE.MeshBasicMaterial({ color: 0x23180f }),
  );
  wall.position.y = 0.36;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(0.92, 0.46, 4),
    new THREE.MeshBasicMaterial({ color: 0x3a2c22 }),
  );
  roof.position.y = 0.92;
  roof.rotation.y = Math.PI / 4;
  const snowCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.48, 0.18, 4),
    new THREE.MeshBasicMaterial({ color: 0xd5e0ec }),
  );
  snowCap.position.y = 1.08;
  snowCap.rotation.y = Math.PI / 4;
  const windowMaterial = new THREE.MeshBasicMaterial({ color: 0xffd18a, toneMapped: false });
  const windowGeometry = new THREE.PlaneGeometry(0.18, 0.22);
  const left = new THREE.Mesh(windowGeometry, windowMaterial);
  left.position.set(-0.24, 0.4, 0.42);
  const right = new THREE.Mesh(windowGeometry, windowMaterial);
  right.position.set(0.24, 0.4, 0.42);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.95), new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float glow = exp(-dot(p, p) * 1.6) * smoothstep(1.05, 0.55, length(p));
        gl_FragColor = vec4(vec3(1.0, 0.62, 0.22), glow * 0.55);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  glow.position.set(0, 0.42, 0.44);
  cabin.add(wall, roof, snowCap, left, right, glow);
  return cabin;
}

function sparkleCloud(count: number): THREE.Points {
  const home = new Float32Array(count * 3);
  const scatter = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const n = 8000 + i * 13;
    const yNorm = unit(n);
    const y = 0.25 + yNorm * 2.35;
    const angle = unit(n + 2) * Math.PI * 2;
    const radius = coneRadius(yNorm) * (0.15 + unit(n + 4) * 0.9);
    home[i * 3] = Math.cos(angle) * radius;
    home[i * 3 + 1] = y;
    home[i * 3 + 2] = Math.sin(angle) * radius;
    scatterPoint(n + 30, scatter, i);
    writeColor(color, i, sparklePalette[i % sparklePalette.length]);
    phase[i] = unit(n + 6);
    const hero = unit(n + 7) > 0.82;
    size[i] = hero ? 0.16 + unit(n + 8) * 0.1 : 0.04 + unit(n + 8) * 0.07;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(home, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uForm: { value: 1 },
      uTime: { value: 0 },
      uScatterWidth: { value: 1 },
      uBurst: { value: 0 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: sparkleVertex,
    fragmentShader: sparkleFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

export function createDecor(quality: Quality): DecorHandle {
  const group = new THREE.Group();
  const world = new THREE.Group();
  const segments = quality.low ? 40 : quality.mobile ? 56 : 80;
  const sphereSegments = quality.mobile || quality.low ? 10 : 16;

  const gifts = new THREE.InstancedMesh(giftGeometry(), ornamentMaterial(0.22), quality.gifts);
  gifts.count = quality.gifts;
  gifts.frustumCulled = false;
  placeOrnaments(gifts, quality.gifts, 'gift', 1200);

  const baubles = new THREE.InstancedMesh(baubleGeometry(sphereSegments), ornamentMaterial(0.82), quality.baubles);
  baubles.count = quality.baubles;
  baubles.frustumCulled = false;
  placeOrnaments(baubles, quality.baubles, 'bauble', 5400);

  const sparkles = sparkleCloud(quality.sparkles);
  const green = ribbonMaterial(0x6dffb0);
  const gold = ribbonMaterial(0xffd27a);
  const aurora = new THREE.Mesh(helixGeometry({
    segments: Math.round(segments * 1.35), turns: 2.35, y0: 0.3, y1: 2.9, r0: 0.7, r1: 2.45, width: 0.18, phase: 0.3,
  }), green);
  const spiral = new THREE.Mesh(helixGeometry({
    segments: segments + 24, turns: 5.6, y0: 0.18, y1: 2.62, r0: 1.12, r1: 0.05, width: 0.02, phase: 0.2,
  }), gold);
  for (const ribbon of [aurora, spiral]) {
    ribbon.frustumCulled = false;
    ribbon.renderOrder = 2;
  }
  group.add(gifts, baubles, sparkles, aurora, spiral);

  const snow = new THREE.Mesh(new THREE.CircleGeometry(7.4, quality.mobile ? 28 : 40), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float radius = length(p);
        float disc = smoothstep(1.0, 0.45, radius);
        float specks = smoothstep(0.42, 0.0, length(fract(vUv * 48.0) - 0.5)) * step(0.97, hash(floor(vUv * 48.0))) * (0.75 + 0.25 * sin(uTime));
        vec3 color = mix(vec3(0.08, 0.1, 0.15), vec3(0.45, 0.52, 0.62), disc * 0.18 + specks * 0.35);
        gl_FragColor = vec4(pow(color, vec3(2.2)), disc * 0.95);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  }));
  snow.rotation.x = -Math.PI / 2;
  snow.position.y = -0.03;

  const farRidge = new THREE.Mesh(
    mountainGeometry(4, 14, 18, 2.55),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  farRidge.position.set(0, -0.02, -7.4);
  const nearRidge = new THREE.Mesh(
    mountainGeometry(19, 16, 16, 1.15),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  nearRidge.position.set(0.2, -0.02, -5.8);

  const leftCabin = makeCabin();
  leftCabin.position.set(-2.55, 0, -3.15);
  leftCabin.scale.setScalar(quality.mobile ? 0.72 : 0.86);
  const rightCabin = makeCabin();
  rightCabin.position.set(2.85, 0, -3.45);
  rightCabin.scale.setScalar(quality.mobile ? 0.62 : 0.74);
  rightCabin.rotation.y = -0.35;

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5), new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0.35 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uOpacity;
      uniform float uTime;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float d = dot(p, p);
        float core = exp(-d * 2.6);
        float halo = exp(-d * 0.8);
        float flicker = 0.92 + 0.08 * sin(uTime * 1.6);
        vec3 color = mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.9, 0.62), core);
        float edge = smoothstep(1.05, 0.62, length(p));
        gl_FragColor = vec4(color, (core * 0.34 + halo * 0.1) * uOpacity * flicker * edge);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  glow.position.set(0, 0.55, 0.2);
  glow.renderOrder = 4;
  world.add(snow, farRidge, nearRidge, leftCabin, rightCabin, glow);

  const ornamentMaterials = [gifts.material, baubles.material] as THREE.ShaderMaterial[];
  const sparkleMaterial = sparkles.material as THREE.ShaderMaterial;
  const ribbons = [green, gold];
  const disposables: THREE.BufferGeometry[] = [
    gifts.geometry, baubles.geometry, sparkles.geometry, aurora.geometry, spiral.geometry, snow.geometry,
    farRidge.geometry, nearRidge.geometry,
  ];

  return {
    group,
    world,
    update(state) {
      group.visible = state.visible;
      world.visible = state.visible;
      if (!state.visible) return;
      const spread = 1 - state.form;
      const reveal = Math.max(spread, 1 - state.intro);
      for (const material of ornamentMaterials) {
        material.uniforms.uForm.value = state.form;
        material.uniforms.uTime.value = state.time;
        material.uniforms.uScatterWidth.value = state.scatterWidth;
        material.uniforms.uBurst.value = state.burst;
        material.uniforms.uIntro.value = state.intro;
      }
      sparkleMaterial.uniforms.uForm.value = state.form;
      sparkleMaterial.uniforms.uTime.value = state.time;
      sparkleMaterial.uniforms.uScatterWidth.value = state.scatterWidth;
      sparkleMaterial.uniforms.uBurst.value = state.burst;
      sparkleMaterial.uniforms.uPixelRatio.value = state.pixelRatio;
      const ribbonOpacity = THREE.MathUtils.smoothstep(reveal, 0.04, 0.55);
      green.uniforms.uOpacity.value = ribbonOpacity * 0.58;
      gold.uniforms.uOpacity.value = ribbonOpacity * 0.26;
      for (const material of ribbons) material.uniforms.uTime.value = state.time;
      (snow.material as THREE.ShaderMaterial).uniforms.uTime.value = state.time;
      const glowMaterial = glow.material as THREE.ShaderMaterial;
      glowMaterial.uniforms.uTime.value = state.time;
      glowMaterial.uniforms.uOpacity.value = 0.08 + spread * 0.34;
      glow.quaternion.copy(state.camera.quaternion);
    },
    dispose() {
      for (const geometry of disposables) geometry.dispose();
      for (const material of [...ornamentMaterials, sparkleMaterial, ...ribbons, snow.material, farRidge.material, nearRidge.material, glow.material]) {
        (material as THREE.Material).dispose();
      }
      world.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) for (const entry of material) entry.dispose();
        else material?.dispose();
      });
    },
  };
}
