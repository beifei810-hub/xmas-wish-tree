import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export interface GiftRig {
  group: THREE.Group;
  update(form: number): void;
  dispose(): void;
}

interface PlacedGift {
  object: THREE.Group;
  home: THREE.Vector3;
  rotY: number;
}

type RibbonKind = 'gold' | 'white';

interface GiftSpec {
  x: number;
  z: number;
  rot: number;
  w: number;
  h: number;
  d: number;
  glass: boolean;
  body: number;
  glow: number;
  ribbon: RibbonKind;
}

/** 树底礼物：三只缎面红绿盒，两只磨砂玻璃盒。底面贴地。 */
export function createGiftBoxes(): GiftRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const loopGeo = track(geometries, new THREE.TorusGeometry(1, 0.36, 7, 18));
  const knotGeo = track(geometries, new THREE.SphereGeometry(1, 10, 8));

  const gold = track(materials, new THREE.MeshStandardMaterial({
    color: 0xffd45a,
    roughness: 0.18,
    metalness: 0.86,
  }));
  const whiteRibbon = track(materials, new THREE.MeshStandardMaterial({
    color: 0xfff8f2,
    roughness: 0.32,
    metalness: 0.06,
  }));

  const specs: GiftSpec[] = [
    { x: -0.48, z: 0.56, rot: 0.48, w: 0.22, h: 0.17, d: 0.2, glass: false, body: 0xa10f24, glow: 0, ribbon: 'gold' },
    { x: -0.14, z: 0.72, rot: 0.1, w: 0.42, h: 0.27, d: 0.32, glass: false, body: 0xc8102e, glow: 0, ribbon: 'gold' },
    { x: 0.32, z: 0.8, rot: -0.24, w: 0.32, h: 0.24, d: 0.28, glass: false, body: 0x0e7a42, glow: 0, ribbon: 'gold' },
    { x: 0.06, z: 1.02, rot: 0.06, w: 0.2, h: 0.16, d: 0.18, glass: true, body: 0xffe8f3, glow: 0xffb7d6, ribbon: 'white' },
    { x: 0.6, z: 1.04, rot: -0.12, w: 0.22, h: 0.18, d: 0.2, glass: true, body: 0xeaf6ff, glow: 0xb7e4ff, ribbon: 'gold' },
  ];

  const group = new THREE.Group();
  const placed: PlacedGift[] = [];

  for (const spec of specs) {
    const gift = new THREE.Group();
    const ribbonMat = spec.ribbon === 'gold' ? gold : whiteRibbon;
    const radius = Math.min(spec.w, spec.h, spec.d) * 0.2;
    const bodyGeo = track(geometries, new RoundedBoxGeometry(spec.w, spec.h, spec.d, 2, radius));
    const body = new THREE.Mesh(bodyGeo, bodyMaterial(materials, spec));
    body.position.y = spec.h / 2;
    body.renderOrder = spec.glass ? -1 : 0;
    gift.add(body);

    if (spec.glass) {
      const glow = new THREE.Mesh(bodyGeo, track(materials, new THREE.MeshStandardMaterial({
        color: spec.glow,
        emissive: spec.glow,
        emissiveIntensity: 0.62,
        roughness: 1,
        metalness: 0,
        transparent: true,
        opacity: 0.9,
        depthWrite: true,
      })));
      glow.scale.setScalar(0.68);
      glow.position.y = spec.h / 2;
      glow.renderOrder = -2;
      gift.add(glow);

      const rim = new THREE.Mesh(bodyGeo, track(materials, new THREE.MeshBasicMaterial({
        color: 0xfff8ff,
        transparent: true,
        opacity: 0.5,
        side: THREE.BackSide,
        depthWrite: false,
      })));
      rim.scale.setScalar(1.04);
      rim.position.y = spec.h / 2;
      rim.renderOrder = -2;
      gift.add(rim);
    }

    addRibbons(gift, geometries, spec, ribbonMat);
    addBow(gift, geometries, spec, ribbonMat, loopGeo, knotGeo);
    gift.position.set(spec.x, 0, spec.z);
    gift.rotation.y = spec.rot;
    group.add(gift);
    placed.push({ object: gift, home: gift.position.clone(), rotY: spec.rot });
  }

  const drift = new THREE.Vector3();
  return {
    group,
    update(form: number) {
      const spread = 1 - Math.min(1, Math.max(0, form));
      for (const item of placed) {
        drift.set(item.home.x, 0, item.home.z);
        if (drift.lengthSq() < 1e-6) drift.set(1, 0, 0);
        drift.normalize().multiplyScalar(spread * 0.36);
        item.object.position.set(item.home.x + drift.x, spread * 0.05, item.home.z + drift.z);
        const side = item.home.x < 0 ? -1 : 1;
        item.object.rotation.y = item.rotY + spread * 0.18 * side;
      }
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

/** 一张很小的环境贴图，只为了让金丝带有金属高光。粒子材质不受影响。 */
export function createGiftEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget | null {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new THREE.Scene();
    room.add(new THREE.HemisphereLight(0xfff6e6, 0x1a2230, 1));
    const panels: THREE.Mesh[] = [];
    const addPanel = (color: number, x: number, y: number, z: number, w: number, h: number) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color }),
      );
      mesh.position.set(x, y, z);
      mesh.lookAt(0, 0.4, 0);
      room.add(mesh);
      panels.push(mesh);
    };
    addPanel(0xfff4d2, 1.4, 2.5, 3.4, 5.5, 2.6);
    addPanel(0xffd5e6, -2.6, 1.3, 2.4, 2.4, 2.2);
    addPanel(0xd5ecff, 0.4, 3.2, -2.2, 4.2, 1.8);
    const target = pmrem.fromScene(room, 0.05);
    pmrem.dispose();
    for (const panel of panels) {
      panel.geometry.dispose();
      (panel.material as THREE.Material).dispose();
    }
    return target;
  } catch {
    return null;
  }
}

function bodyMaterial(materials: THREE.Material[], spec: GiftSpec): THREE.Material {
  if (spec.glass) {
    return track(materials, new THREE.MeshStandardMaterial({
      color: spec.body,
      roughness: 0.12,
      metalness: 0.02,
      emissive: spec.glow,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.34,
      depthWrite: true,
    }));
  }
  return track(materials, new THREE.MeshStandardMaterial({
    color: spec.body,
    roughness: 0.5,
    metalness: 0.02,
  }));
}

function addRibbons(
  gift: THREE.Group,
  geometries: THREE.BufferGeometry[],
  spec: GiftSpec,
  material: THREE.Material,
): void {
  const band = Math.max(0.032, Math.min(spec.w, spec.d) * 0.16);
  const bevel = band * 0.28;
  const across = track(geometries, new RoundedBoxGeometry(band, spec.h * 1.025, spec.d * 1.04, 2, bevel));
  const around = track(geometries, new RoundedBoxGeometry(spec.w * 1.04, spec.h * 1.025, band, 2, bevel));
  for (const geometry of [across, around]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = spec.h / 2;
    gift.add(mesh);
  }
}

function addBow(
  gift: THREE.Group,
  geometries: THREE.BufferGeometry[],
  spec: GiftSpec,
  material: THREE.Material,
  loopGeo: THREE.BufferGeometry,
  knotGeo: THREE.BufferGeometry,
): void {
  const bow = new THREE.Group();
  bow.position.set(0, spec.h, spec.d * 0.06);
  const loopSize = Math.min(spec.w, spec.d) * 0.34;
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, material);
    loop.scale.set(loopSize * 0.9, loopSize * 0.72, loopSize * 0.42);
    loop.position.set(side * loopSize * 0.62, loopSize * 0.38, 0);
    loop.rotation.z = side * 0.62;
    loop.rotation.y = side * 0.18;
    loop.renderOrder = spec.glass ? -1 : 0;
    bow.add(loop);
  }

  const knot = new THREE.Mesh(knotGeo, material);
  knot.scale.setScalar(Math.min(spec.w, spec.d) * 0.09);
  knot.position.set(0, loopSize * 0.12, spec.d * 0.04);
  bow.add(knot);

  const tailLen = Math.max(0.11, spec.h * 0.92);
  const tailW = Math.max(0.032, spec.w * 0.15);
  const tailGeo = track(
    geometries,
    new RoundedBoxGeometry(tailW, tailLen, Math.max(0.014, tailW * 0.22), 2, tailW * 0.16),
  );
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(tailGeo, material);
    tail.position.set(side * spec.w * 0.1, -tailLen * 0.4, spec.d * 0.5);
    tail.rotation.z = side * -0.18;
    tail.rotation.x = -0.22;
    bow.add(tail);
  }
  gift.add(bow);
}

function track<T>(list: T[], item: T): T {
  list.push(item);
  return item;
}
