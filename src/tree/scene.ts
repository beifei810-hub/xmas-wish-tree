import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { theme } from '../config';
import type { Quality } from '../quality';
import { buildDust, buildFoliage, buildHeart, buildLights, photoAnchors, type Cloud } from './layout';
import { createGiftBoxes, createGiftEnvironment, type GiftRig } from './gifts';
import { dustFragment, dustVertex, pointFragment, pointVertex } from './shaders';

export interface TreeOptions {
  quality: Quality;
  form: number;
  idleSpin: boolean;
  radius?: number;
  lookY?: number;
}

export interface TreeHandle {
  setFormTarget(value: number): void;
  getForm(): number;
  spin(deltaYaw: number): void;
  tilt(deltaPitch: number): void;
  zoom(multiplier: number): void;
  addPhoto(id: string, texture: THREE.Texture): void;
  removePhoto(id: string): void;
  pickPhoto(clientX: number, clientY: number): string | null;
  resize(): void;
  dispose(): void;
}

interface PhotoNode {
  id: string;
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
}

function makePointMaterial(
  quality: Quality,
  twinkle: number,
  pulse: number,
  blending: THREE.Blending,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uForm: { value: 0 },
      uPixelRatio: { value: quality.dpr },
      uTwinkle: { value: twinkle },
      uPulse: { value: pulse },
      uCenter: { value: new THREE.Vector3(0, 2.62, 0) },
    },
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    transparent: true,
    depthWrite: false,
    blending,
  });
}

function pointsFrom(data: Cloud, material: THREE.ShaderMaterial): THREE.Points {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.home, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(data.scatter, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(data.color, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(data.phase, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(data.size, 1));
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

export function createTree(host: HTMLElement, options: TreeOptions): TreeHandle {
  const { quality } = options;
  const canvas = document.createElement('canvas');
  host.prepend(canvas);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(quality.dpr);
  renderer.setClearColor(theme.night, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.night);
  const camera = new THREE.PerspectiveCamera(quality.fov, 1, 0.1, 40);

  const rig = new THREE.Group();
  scene.add(rig);

  const foliageMat = makePointMaterial(quality, 0.22, 0, THREE.NormalBlending);
  const lightMat = makePointMaterial(quality, 1, 0, THREE.AdditiveBlending);
  const heartMat = makePointMaterial(quality, 0.2, 0.028, THREE.AdditiveBlending);
  const materials = [foliageMat, lightMat, heartMat];
  rig.add(pointsFrom(buildFoliage(quality.foliage), foliageMat));
  rig.add(pointsFrom(buildLights(quality.lights), lightMat));
  rig.add(pointsFrom(buildHeart(quality.heart), heartMat));

  const gifts: GiftRig = createGiftBoxes();
  rig.add(gifts.group);
  const giftEnv = createGiftEnvironment(renderer);
  if (giftEnv) scene.environment = giftEnv.texture;
  scene.add(new THREE.AmbientLight(0xfff4ea, 0.62));
  const key = new THREE.DirectionalLight(0xfff7ee, 1.05);
  key.position.set(2.4, 4.8, 3.4);
  scene.add(key);
  const rim = new THREE.PointLight(0xffb0cf, 0.55, 7.5);
  rim.position.set(0.1, 1.5, 1.1);
  scene.add(rim);

  const dustData = buildDust(quality.dust);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustData.position, 3));
  dustGeometry.setAttribute('aColor', new THREE.BufferAttribute(dustData.color, 3));
  dustGeometry.setAttribute('aPhase', new THREE.BufferAttribute(dustData.phase, 1));
  dustGeometry.setAttribute('aSize', new THREE.BufferAttribute(dustData.size, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: quality.dpr },
    },
    vertexShader: dustVertex,
    fragmentShader: dustFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeometry, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  const photoGeo = new THREE.PlaneGeometry(0.42, 0.54);
  const photoGroup = new THREE.Group();
  rig.add(photoGroup);
  const photos: PhotoNode[] = [];

  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  if (quality.bloom) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(
      new THREE.Vector2(256, 256),
      quality.bloomStrength,
      quality.bloomRadius,
      quality.bloomThreshold,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  let form = options.form;
  let formTarget = options.form;
  let yaw = 0.35;
  let yawVel = 0;
  let pitch = 0.08;
  let radius = options.radius ?? quality.radius;
  let lastInput = 0;
  let last = performance.now();
  let raf = 0;
  let running = true;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const look = new THREE.Vector3(quality.lookX, options.lookY ?? quality.lookY, 0);

  let pixelRatio = quality.dpr;
  let resizeTimer = 0;
  let lost = false;
  let paused = false;
  const glNote = document.createElement('p');
  glNote.className = 'fallback';
  glNote.textContent = '光点暂停了，祝福还在。';
  glNote.hidden = true;
  host.appendChild(glNote);

  const resizeNow = (): void => {
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    if (width < 2 || height < 2) return;
    const cap = 1600000;
    const maxDpr = Math.sqrt(cap / Math.max(width * height, 1));
    pixelRatio = Math.min(quality.dpr, Math.max(1, maxDpr));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer?.setPixelRatio(pixelRatio);
    composer?.setSize(width, height);
    if (bloom) {
      bloom.setSize(
        Math.max(2, Math.floor(width * pixelRatio * quality.bloomScale)),
        Math.max(2, Math.floor(height * pixelRatio * quality.bloomScale)),
      );
    }
  };
  const resize = (): void => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resizeNow, 150);
  };

  const enableBloom = (): void => {
    if (composer || lost) return;
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(
      new THREE.Vector2(256, 256),
      quality.bloomStrength,
      quality.bloomRadius,
      quality.bloomThreshold,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    resizeNow();
  };

  const placeCamera = (): void => {
    camera.position.set(look.x, look.y + Math.sin(pitch) * radius * 0.28, radius);
    camera.lookAt(look);
    rig.rotation.y = yaw;
  };

  let frameSamples = 0;
  let frameSum = 0;
  let checkedPace = quality.bloom;

  const frame = (now: number): void => {
    if (!running || lost || paused || document.hidden) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!checkedPace) {
      frameSamples += 1;
      frameSum += dt;
      if (frameSamples >= 45) {
        checkedPace = true;
        if (frameSum / frameSamples < 0.032) enableBloom();
      }
    }
    const time = now / 1000;
    form += (formTarget - form) * (1 - Math.exp(-3.4 * dt));
    if (options.idleSpin && now - lastInput > 1400) yaw += dt * 0.16;
    yaw += yawVel * dt;
    yawVel *= Math.exp(-2.6 * dt);
    placeCamera();
    gifts.update(form);
    for (const material of materials) {
      material.uniforms.uTime.value = time;
      material.uniforms.uForm.value = form;
    }
    dustMat.uniforms.uTime.value = time;
    for (const photo of photos) {
      const shown = form > 0.78 ? 1 : 0.0001;
      const scale = photo.mesh.scale.x + (shown - photo.mesh.scale.x) * 0.12;
      photo.mesh.scale.setScalar(Math.max(scale, 0.0001));
      photo.mesh.position.y = photo.baseY + Math.sin(time * 0.8 + photo.phase) * 0.04;
      photo.mesh.lookAt(camera.position.x, photo.mesh.position.y, camera.position.z);
    }
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
  };

  const onHide = (): void => {
    paused = true;
    cancelAnimationFrame(raf);
  };
  const onShow = (): void => {
    if (!running || lost || document.hidden) return;
    paused = false;
    last = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  };
  const onVisibility = (): void => {
    if (document.hidden) onHide();
    else onShow();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('pageshow', onShow);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    glNote.hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    glNote.hidden = true;
    onShow();
  });

  const observer = new ResizeObserver(() => resize());
  observer.observe(host);
  resizeNow();
  placeCamera();
  raf = requestAnimationFrame(frame);

  return {
    setFormTarget(value: number) {
      formTarget = Math.min(1, Math.max(0, value));
    },
    getForm: () => form,
    spin(deltaYaw: number) {
      yaw += deltaYaw;
      yawVel = deltaYaw * 18;
      lastInput = performance.now();
    },
    tilt(deltaPitch: number) {
      pitch = Math.min(0.42, Math.max(-0.18, pitch + deltaPitch));
      lastInput = performance.now();
    },
    zoom(multiplier: number) {
      radius = Math.min(10.5, Math.max(3.5, radius * multiplier));
      lastInput = performance.now();
    },
    addPhoto(id: string, texture: THREE.Texture) {
      const slot = photoAnchors[photos.length % photoAnchors.length];
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(photoGeo, material);
      mesh.position.set(slot.x, slot.y, slot.z);
      mesh.scale.setScalar(0.0001);
      mesh.userData.id = id;
      photoGroup.add(mesh);
      photos.push({ id, mesh, baseY: slot.y, phase: slot.phase + photos.length });
    },
    removePhoto(id: string) {
      const index = photos.findIndex((photo) => photo.id === id);
      if (index < 0) return;
      const [photo] = photos.splice(index, 1);
      photo.mesh.removeFromParent();
      const material = photo.mesh.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    },
    pickPhoto(clientX: number, clientY: number) {
      if (form < 0.75 || photos.length === 0) return null;
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(photos.map((photo) => photo.mesh), false)[0];
      const id = hit?.object.userData.id;
      return typeof id === 'string' ? id : null;
    },
    resize,
    dispose() {
      running = false;
      paused = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      observer.disconnect();
      for (const photo of photos) {
        const material = photo.mesh.material as THREE.MeshBasicMaterial;
        material.map?.dispose();
        material.dispose();
      }
      photoGeo.dispose();
      foliageMat.dispose();
      lightMat.dispose();
      heartMat.dispose();
      dustMat.dispose();
      dustGeometry.dispose();
      rig.traverse((obj) => {
        const mesh = obj as THREE.Points;
        mesh.geometry?.dispose?.();
      });
      bloom?.dispose();
      composer?.dispose();
      gifts.dispose();
      giftEnv?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
