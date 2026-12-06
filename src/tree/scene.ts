import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { treeNight, type TreeTheme } from '../config';
import type { Quality } from '../quality';
import { createAuroraSky, createAuroraStar } from './aurora';
import { buildDust, buildFoliage, buildLights, buildTop, buildTrunkAndGifts, photoAnchor, type Cloud } from './layout';
import { createPhotoHalo, type AlbumChapter } from './halo';
import { buildOrnaments } from './ornaments';
import { dustFragment, dustVertex, pointFragment, pointVertex } from './shaders';

export interface TreeOptions {
  quality: Quality;
  form: number;
  idleSpin: boolean;
  reducedMotion?: boolean;
  radius?: number;
  lookY?: number;
  theme?: TreeTheme;
  onTopPosition?: (x: number, y: number) => void;
}

export interface TreeHandle {
  setFormTarget(value: number): void;
  burst(): void;
  playIntro(): void;
  getForm(): number;
  spin(deltaYaw: number): void;
  spinTop(deltaYaw: number): void;
  tilt(deltaPitch: number): void;
  zoom(multiplier: number): void;
  addPhoto(id: string, texture: THREE.Texture | null, chapter?: AlbumChapter): void;
  removePhoto(id: string): void;
  pickPhoto(clientX: number, clientY: number): string | null;
  setPhotoFocus(active: boolean): string | null;
  setTheme(variant: TreeTheme): void;
  setAlbumChapter(chapter: AlbumChapter | null): void;
  resize(): void;
  dispose(): void;
}

interface PhotoNode {
  id: string;
  mesh: THREE.Mesh;
  texture: THREE.Texture | null;
  chapter?: AlbumChapter;
  home: THREE.Vector3;
  scatter: THREE.Vector3;
  slot: number;
  phase: number;
  width: number;
  height: number;
  appearance: number;
  focus: number;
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
      uScatterWidth: { value: 1 },
      uGold: { value: 0 },
      uAurora: { value: 0 },
      uIntro: { value: 1 },
      uBurst: { value: 0 },
      uStarYaw: { value: 0 },
      uCenter: { value: new THREE.Vector3(0, 2.62, 0) },
    },
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    transparent: true,
    depthWrite: false,
    blending,
  });
}

function cloudGeometry(data: Cloud): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.home, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(data.scatter, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(data.color, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(data.phase, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(data.size, 1));
  return geometry;
}

function pointsFrom(data: Cloud, material: THREE.ShaderMaterial): THREE.Points {
  const points = new THREE.Points(cloudGeometry(data), material);
  points.frustumCulled = false;
  return points;
}

export function createTree(host: HTMLElement, options: TreeOptions): TreeHandle {
  const { quality } = options;
  let variant = options.theme ?? 'original';
  host.dataset.treeTheme = variant;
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
  renderer.setClearColor(treeNight(variant), 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const background = new THREE.Color(treeNight(variant));
  scene.background = background;
  const sky = createAuroraSky();
  scene.add(sky);
  const camera = new THREE.PerspectiveCamera(quality.fov, 1, 0.1, 40);

  const rig = new THREE.Group();
  scene.add(rig);

  const foliageMat = makePointMaterial(quality, 0.22, 0, THREE.NormalBlending);
  const lightMat = makePointMaterial(quality, 1, 0, THREE.AdditiveBlending);
  const giftMat = makePointMaterial(quality, 0.28, 0, THREE.AdditiveBlending);
  const heartMat = makePointMaterial(quality, 0.2, 0.028, THREE.AdditiveBlending);
  const materials = [foliageMat, lightMat, giftMat, heartMat];
  const foliageCount = (): number => variant === 'aurora' ? Math.round(quality.foliage * 1.74) : quality.foliage;
  const lightCount = (): number => variant === 'aurora' ? Math.round(quality.lights * 1.38) : quality.lights;
  const trunkGiftsCount = (): number => quality.low ? 2200 : quality.mobile ? 3800 : 6200;
  const updatePointTheme = (): void => {
    for (const material of materials) {
      material.uniforms.uGold.value = variant === 'gold' ? 1 : 0;
      material.uniforms.uAurora.value = variant === 'aurora' ? 1 : 0;
    }
    sky.visible = variant === 'aurora';
    heartMat.uniforms.uPulse.value = variant === 'aurora' ? 0 : 0.028;
  };
  updatePointTheme();
  const foliage = pointsFrom(buildFoliage(foliageCount(), variant), foliageMat);
  const lights = pointsFrom(buildLights(lightCount(), variant), lightMat);
  const top = pointsFrom(buildTop(quality.heart, variant), heartMat);
  const trunkAndGifts = pointsFrom(buildTrunkAndGifts(trunkGiftsCount(), variant), giftMat);
  rig.add(foliage, lights, top, trunkAndGifts);
  if (options.onTopPosition) {
    const ornaments = pointsFrom(buildOrnaments(quality.low ? 88 : quality.mobile ? 132 : 184), lightMat);
    ornaments.renderOrder = 1;
    rig.add(ornaments);
  }
  const auroraStar = createAuroraStar();
  scene.add(auroraStar.group);

  const dustGeometry = new THREE.BufferGeometry();
  const updateDust = (): void => {
    const dustData = buildDust(quality.dust, variant);
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustData.position, 3));
    dustGeometry.setAttribute('aColor', new THREE.BufferAttribute(dustData.color, 3));
    dustGeometry.setAttribute('aPhase', new THREE.BufferAttribute(dustData.phase, 1));
    dustGeometry.setAttribute('aSize', new THREE.BufferAttribute(dustData.size, 1));
  };
  updateDust();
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

  const photoWidth = 0.42;
  const photoHeight = 0.49;
  const photoGeo = new THREE.PlaneGeometry(1, 1);
  const photoGroup = new THREE.Group();
  rig.add(photoGroup);
  const photos: PhotoNode[] = [];
  let focusedPhoto: PhotoNode | null = null;
  let albumChapter: AlbumChapter | null = null;

  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  const bloomStrength = (): number => quality.bloomStrength * (variant === 'aurora' ? 0.46 : variant === 'gold' ? 0.63 : 1);
  if (quality.bloom) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(
      new THREE.Vector2(256, 256),
      bloomStrength(),
      quality.bloomRadius,
      quality.bloomThreshold,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  let form = options.form;
  let formTarget = options.form;
  let intro = 1;
  let yaw = 0.35;
  let yawVel = 0;
  let pitch = 0.08;
  let radius = options.radius ?? quality.radius;
  let themeFraming = variant === 'gold' ? 1 : 0;
  let auroraFraming = variant === 'aurora' ? 1 : 0;
  let lastInput = 0;
  let last = performance.now();
  let raf = 0;
  let running = true;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const haloCenter = new THREE.Vector2(0.5, 0.5);
  let scatterWidth = 1;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let lastTopX = -1;
  let lastTopY = -1;
  let starYaw = 0.24;
  let lastStarInput = -Infinity;
  let burstStarted = -Infinity;
  const topProjection = new THREE.Vector3();
  const hasTreeGreeting = host.dataset.screen === 'viewer';
  let compactGreeting = false;
  const look = new THREE.Vector3(quality.lookX, options.lookY ?? quality.lookY, 0);
  const focusPosition = new THREE.Vector3();
  const photoProjection = new THREE.Vector3();
  const settledRotation = new THREE.Quaternion();
  const photoRoll = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);

  const clearPhotoFocus = (): void => {
    focusedPhoto = null;
    delete host.dataset.photoFocus;
  };

  let pixelRatio = quality.dpr;
  let wideFocus = false;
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
    viewportWidth = width;
    viewportHeight = height;
    wideFocus = width >= 900;
    compactGreeting = hasTreeGreeting && width <= 800 && height <= 500;
    const cap = 1600000;
    const maxDpr = Math.sqrt(cap / Math.max(width * height, 1));
    pixelRatio = Math.min(quality.dpr, Math.max(1, maxDpr));
    camera.aspect = width / height;
    sky.material.uniforms.uAspect.value = camera.aspect;
    scatterWidth = THREE.MathUtils.clamp(camera.aspect + 0.13, 0.52, 1);
    for (const material of materials) material.uniforms.uScatterWidth.value = scatterWidth;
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
      bloomStrength(),
      quality.bloomRadius,
      quality.bloomThreshold,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    resizeNow();
  };

  const placeCamera = (): void => {
    const auroraDistance = quality.mobile ? (compactGreeting ? 0.19 : 0.02) : hasTreeGreeting ? 0.28 : 0.17;
    const auroraLookY = quality.mobile ? (compactGreeting ? 0.16 : 0.29) : hasTreeGreeting ? 0.08 : 0.22;
    const distance = radius * (1 + themeFraming * (quality.mobile ? 0.1 : 0.24) + auroraFraming * auroraDistance);
    const lookY = look.y + themeFraming * (quality.mobile ? 0.05 : 0.20) + auroraFraming * auroraLookY;
    camera.position.set(look.x, lookY + Math.sin(pitch) * distance * 0.28, distance);
    camera.lookAt(look.x, lookY, look.z);
    rig.rotation.y = yaw;
    if (options.onTopPosition) {
      camera.updateMatrixWorld();
      topProjection.copy(auroraStar.group.position).project(camera);
      const x = Math.round((1 + topProjection.x) * viewportWidth * 0.5);
      const y = Math.round((1 - topProjection.y) * viewportHeight * 0.5);
      if (x !== lastTopX || y !== lastTopY) {
        lastTopX = x;
        lastTopY = y;
        options.onTopPosition(x, y);
      }
    }
  };

  let frameSamples = 0;
  let frameSum = 0;
  let checkedPace = quality.bloom;

  const frame = (now: number): void => {
    if (!running || lost || paused || document.hidden) return;
    raf = requestAnimationFrame(frame);
    const elapsed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, elapsed);
    last = now;
    if (!checkedPace) {
      frameSamples += 1;
      frameSum += dt;
      if (frameSamples >= 45) {
        checkedPace = true;
        if (frameSum / frameSamples < 0.032) enableBloom();
      }
    }
    const time = options.reducedMotion ? 0 : now / 1000;
    const burstProgress = (now - burstStarted) / 820;
    const bursting = burstProgress >= 0 && burstProgress < 1;
    form = options.reducedMotion ? formTarget : THREE.MathUtils.damp(form, formTarget, bursting ? 10.8 : 3.4, dt);
    if (intro < 1) {
      intro = form < 0.12 && formTarget < 0.55 ? 1 : Math.min(1, intro + Math.min(0.16, elapsed) / 5.4);
      if (intro === 1) delete host.dataset.treeIntro;
    }
    if (options.idleSpin && now - lastInput > 1400) yaw += dt * (variant === 'aurora' ? 0.10 : 0.16);
    yaw += yawVel * dt;
    yawVel *= Math.exp(-2.6 * dt);
    themeFraming = THREE.MathUtils.damp(themeFraming, variant === 'gold' ? 1 : 0, 6, dt);
    auroraFraming = THREE.MathUtils.damp(auroraFraming, variant === 'aurora' ? 1 : 0, 6, dt);
    placeCamera();
    for (const material of materials) {
      material.uniforms.uTime.value = time;
      material.uniforms.uForm.value = form;
      material.uniforms.uIntro.value = intro;
      material.uniforms.uBurst.value = bursting ? Math.sin(Math.PI * burstProgress ** .55) : 0;
    }
    heartMat.uniforms.uStarYaw.value = -yaw;
    const starOpacity = THREE.MathUtils.smoothstep(intro, 0.72, 0.96) * THREE.MathUtils.smoothstep(form, 0.78, 1);
    const hasCrystalStar = variant === 'aurora' || Boolean(options.onTopPosition);
    if (!options.reducedMotion && intro === 1 && starOpacity > 0.99 && now - lastStarInput > 650) {
      starYaw = (starYaw + dt * 0.37) % (Math.PI * 2);
    }
    const starInFlight = host.dataset.starFlight === 'orbit';
    auroraStar.update(hasCrystalStar && !starInFlight ? starOpacity : 0, time, starYaw, camera);
    top.visible = !starInFlight && (!hasCrystalStar || starOpacity < 0.38);
    sky.material.uniforms.uTime.value = time;
    sky.material.uniforms.uReveal.value = Math.max(
      THREE.MathUtils.smoothstep(intro, 0.60, 1),
      formTarget < 0.55 ? THREE.MathUtils.smoothstep(1 - form, 0.25, 0.9) : 0,
    );
    dustMat.uniforms.uTime.value = time;
    if (photos.length) {
      const spread = 1 - THREE.MathUtils.smoothstep(form, 0, 1);
      const reveal = THREE.MathUtils.smoothstep(spread, 0.05, 0.66);
      const focusDistance = 2.2;
      const viewHeight = 2 * focusDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const focusWidth = wideFocus ? 0.34 : 0.72;
      const focusOffset = wideFocus ? (camera.aspect < 1.25 ? 0.16 : 0.12) : 0;
      const focusX = viewHeight * camera.aspect * focusOffset;
      const ornamentScale = (0.64 + reveal * 0.26) * Math.min(1, Math.sqrt(8 / photos.length));
      focusPosition.set(focusX, 0, -focusDistance).applyQuaternion(camera.quaternion).add(camera.position);
      rig.worldToLocal(focusPosition);
      settledRotation.copy(rig.quaternion).invert().multiply(camera.quaternion);
      for (const photo of photos) {
        const { mesh } = photo;
        const themed = photo.chapter !== undefined;
        const active = !themed || albumChapter === photo.chapter;
        if (!active) {
          mesh.visible = false;
          photo.appearance = 0;
          photo.focus = 0;
          continue;
        }
        photo.appearance = Math.min(1, photo.appearance + dt * 3);
        const targetFocus = photo === focusedPhoto ? 1 : 0;
        photo.focus = THREE.MathUtils.damp(photo.focus, targetFocus, 8, dt);
        if (Math.abs(photo.focus - targetFocus) < 0.002) photo.focus = targetFocus;
        const focus = THREE.MathUtils.smoothstep(photo.focus, 0, 1);
        mesh.position.copy(photo.scatter);
        mesh.position.x *= scatterWidth;
        mesh.position.z *= scatterWidth;
        mesh.position.lerp(photo.home, 1 - spread);
        mesh.position.y += Math.sin(time * 0.8 + photo.phase) * 0.075 * spread;
        mesh.position.lerp(focusPosition, focus);
        const roll = Math.sin(photo.phase + time * 0.45) * 0.22 * spread * (1 - focus);
        mesh.quaternion.copy(settledRotation).multiply(photoRoll.setFromAxisAngle(zAxis, roll));
        const focusScale = viewHeight * Math.min(0.52 / photo.height, camera.aspect * focusWidth / photo.width);
        const idleSize = themed ? (0.69 + 0.055 * Math.sin(time * 1.75 + photo.phase)) : ornamentScale;
        const size = THREE.MathUtils.lerp(idleSize, themed ? 1.18 : focusScale, focus);
        mesh.scale.set(photo.width * size, photo.height * size, 1);
        const opacity = THREE.MathUtils.lerp((0.84 + reveal * 0.16) * photo.appearance, 1, focus);
        if (themed) {
          const material = mesh.material as THREE.ShaderMaterial;
          material.uniforms.uOpacity.value = opacity * THREE.MathUtils.smoothstep(spread, 0.38, 0.85);
          mesh.visible = material.uniforms.uOpacity.value > 0.02;
        } else {
          const material = mesh.material as THREE.MeshBasicMaterial;
          material.opacity = opacity;
          material.color.setScalar(THREE.MathUtils.lerp(variant === 'gold' ? 0.72 : 0.88, 0.94, focus));
          mesh.visible = opacity > 0.01;
        }
        (mesh.material as THREE.Material).depthTest = focus < 0.5;
        mesh.renderOrder = focus >= 0.5 ? 10 : 0;
      }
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
      if (formTarget > 0.55) clearPhotoFocus();
    },
    burst() {
      if (!options.reducedMotion) burstStarted = performance.now();
    },
    playIntro() {
      if (variant !== 'aurora' || options.reducedMotion) return;
      clearPhotoFocus();
      form = formTarget = 1;
      intro = 0;
      starYaw = 0.24;
      host.dataset.treeIntro = 'playing';
    },
    getForm: () => form,
    spin(deltaYaw: number) {
      yaw += deltaYaw;
      yawVel = deltaYaw * 18;
      lastInput = performance.now();
    },
    spinTop(deltaYaw: number) {
      starYaw = (starYaw + deltaYaw) % (Math.PI * 2);
      lastStarInput = performance.now();
    },
    tilt(deltaPitch: number) {
      pitch = Math.min(0.42, Math.max(-0.18, pitch + deltaPitch));
      lastInput = performance.now();
    },
    zoom(multiplier: number) {
      radius = Math.min(10.5, Math.max(3.5, radius * multiplier));
      lastInput = performance.now();
    },
    addPhoto(id: string, texture: THREE.Texture | null, chapter?: AlbumChapter) {
      const occupied = new Set(photos.filter((photo) => photo.chapter === chapter).map((photo) => photo.slot));
      let slotIndex = 0;
      while (occupied.has(slotIndex)) slotIndex += 1;
      const slot = photoAnchor(slotIndex);
      const angle = slot.angle;
      const spreadRadius = 1.36 + 0.18 * Math.sin(angle * 2);
      const image = texture?.image;
      const aspect = image instanceof HTMLCanvasElement && image.height ? image.width / image.height : photoWidth / photoHeight;
      const width = chapter === undefined ? Math.min(photoHeight, photoHeight * aspect) : 0.59;
      const height = chapter === undefined ? Math.min(photoHeight, photoHeight / aspect) : 0.59;
      const material = chapter === undefined ? new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }) : createPhotoHalo();
      if (material instanceof THREE.ShaderMaterial) material.uniforms.uColor.value.setHex(chapter === 0 ? 0xffd395 : 0xffb9e1);
      const mesh = new THREE.Mesh(photoGeo, material);
      mesh.position.set(slot.x, slot.y, slot.z);
      mesh.visible = false;
      mesh.userData.id = id;
      photoGroup.add(mesh);
      photos.push({
        id,
        mesh,
        texture,
        chapter,
        home: mesh.position.clone(),
        scatter: new THREE.Vector3(
          Math.cos(angle) * spreadRadius,
          0.4 + (slot.y - 0.55) * 1.42,
          Math.sin(angle) * spreadRadius,
        ),
        slot: slotIndex,
        phase: slot.phase,
        width: Number.isFinite(width) && width > 0 ? width : photoWidth,
        height: Number.isFinite(height) && height > 0 ? height : photoHeight,
        appearance: 0,
        focus: 0,
      });
    },
    removePhoto(id: string) {
      const index = photos.findIndex((photo) => photo.id === id);
      if (index < 0) return;
      const [photo] = photos.splice(index, 1);
      if (focusedPhoto === photo) clearPhotoFocus();
      photo.mesh.removeFromParent();
      photo.texture?.dispose();
      (photo.mesh.material as THREE.Material).dispose();
    },
    pickPhoto(clientX: number, clientY: number) {
      if (photos.length === 0) return null;
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(
        photos.filter((photo) => photo.mesh.visible).map((photo) => photo.mesh),
        false,
      ).find((hit) => !(hit.object instanceof THREE.Mesh && hit.object.material instanceof THREE.ShaderMaterial) ||
        !hit.uv || hit.uv.distanceToSquared(haloCenter) < 0.20);
      const id = hit?.object.userData.id;
      return typeof id === 'string' ? id : null;
    },
    setAlbumChapter(chapter) {
      albumChapter = chapter;
      clearPhotoFocus();
    },
    setPhotoFocus(active: boolean) {
      if (!active) {
        clearPhotoFocus();
        return null;
      }
      if (focusedPhoto || form > 0.62) return focusedPhoto?.id ?? null;
      camera.updateMatrixWorld();
      let best = Infinity;
      for (const photo of photos) {
        if (!photo.mesh.visible) continue;
        photo.mesh.getWorldPosition(photoProjection);
        photoProjection.project(camera);
        const { x, y, z } = photoProjection;
        if (Math.abs(x) > 1 || Math.abs(y) > 1 || z < -1 || z > 1) continue;
        const score = x * x + y * y + 7 * (z + 1);
        if (score >= best) continue;
        best = score;
        focusedPhoto = photo;
      }
      if (focusedPhoto) host.dataset.photoFocus = '1';
      return focusedPhoto?.id ?? null;
    },
    setTheme(next: TreeTheme) {
      if (variant === next) return;
      variant = next;
      host.dataset.treeTheme = next;
      intro = 1;
      delete host.dataset.treeIntro;
      background.set(treeNight(next));
      renderer.setClearColor(background, 1);
      updatePointTheme();
      if (bloom) bloom.strength = bloomStrength();
      const changeCloud = (points: THREE.Points, data: Cloud): void => {
        points.geometry.dispose();
        points.geometry = cloudGeometry(data);
      };
      changeCloud(foliage, buildFoliage(foliageCount(), next));
      changeCloud(lights, buildLights(lightCount(), next));
      changeCloud(top, buildTop(quality.heart, next));
      changeCloud(trunkAndGifts, buildTrunkAndGifts(trunkGiftsCount(), next));
      dustGeometry.dispose();
      updateDust();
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
      clearPhotoFocus();
      for (const photo of photos) {
        photo.texture?.dispose();
        (photo.mesh.material as THREE.Material).dispose();
      }
      photoGeo.dispose();
      foliageMat.dispose();
      lightMat.dispose();
      giftMat.dispose();
      heartMat.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      auroraStar.dispose();
      dustMat.dispose();
      dustGeometry.dispose();
      rig.traverse((obj) => {
        const mesh = obj as THREE.Points;
        mesh.geometry?.dispose?.();
      });
      bloom?.dispose();
      composer?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
