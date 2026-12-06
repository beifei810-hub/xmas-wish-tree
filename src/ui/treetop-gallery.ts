import { assetUrl } from '../config';
import { button, el } from '../dom';
import './treetop-gallery.css';

interface WallPhoto {
  src: string;
  alt?: string;
  width?: number;
  height?: number;
}

const orbPositions = [
  [13, 15, 8.6, 13, 14, 18], [36, 12, 6.0, 37, 11, 16],
  [61, 17, 9.5, 62, 15, 22], [86, 13, 6.8, 87, 12, 16],
  [20, 37, 7.6, 14, 39, 18], [43, 38, 10.4, 40, 37, 22],
  [68, 37, 6.0, 64, 40, 15], [90, 38, 8.1, 86, 37, 20],
  [11, 61, 6.6, 13, 63, 16], [33, 62, 8.9, 36, 61, 19],
  [58, 60, 8.1, 61, 64, 21], [81, 61, 7.2, 86, 61, 17],
  [19, 86, 8.6, 15, 86, 20], [44, 85, 6.7, 39, 84, 15],
  [66, 84, 9.4, 63, 88, 21], [89, 83, 6.5, 87, 84, 17],
];

interface StarActions {
  rotate(radians: number): void;
  reveal(origin: { x: number; y: number }, complete: () => void): void;
  restore(): void;
}

interface OrbMotion {
  tile: HTMLButtonElement;
  ampX: number;
  ampY: number;
  speedX: number;
  speedY: number;
  speedZ: number;
  phaseX: number;
  phaseY: number;
  phaseZ: number;
  depthBias: number;
  delaySec: number;
}

export function mountTreetopGallery(stage: HTMLElement, reducedMotion: boolean, actions: StarActions) {
  const trigger = button('treetop-trigger', '');
  trigger.dataset.action = 'treetop';
  trigger.setAttribute('aria-label', '打开照片星空');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'treetop-gallery');

  const dialog = el('dialog', 'treetop-gallery');
  dialog.id = 'treetop-gallery';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '照片星空');
  const panel = el('div', 'treetop-panel');
  const header = el('header', 'treetop-header');
  const close = button('treetop-button treetop-close', '×');
  close.setAttribute('aria-label', '关闭照片星空');
  header.append(close);

  const field = el('div', 'treetop-field');
  const wall = el('div', 'treetop-wall');
  const status = el('p', 'treetop-status');
  status.setAttribute('role', 'status');
  field.append(wall, status);
  panel.append(header, field);

  const canvas = el('canvas', 'treetop-particles');
  canvas.setAttribute('aria-hidden', 'true');

  const detail = el('div', 'treetop-detail');
  detail.hidden = true;
  const picture = el('img', 'treetop-picture');
  const back = button('treetop-button treetop-back', '×');
  back.setAttribute('aria-label', '返回照片星空');
  detail.append(picture, back);
  dialog.append(panel, canvas, detail);
  stage.append(trigger, dialog);

  const particles = createParticles(canvas, reducedMotion);
  const nativeDialog = typeof dialog.showModal === 'function';
  let loaded = false;
  let revealing = false;
  let pending: AbortController | null = null;
  let selectedTile: HTMLButtonElement | null = null;
  let orbMotions: OrbMotion[] = [];
  let orbFrame = 0;
  let orbStartTime = 0;
  let orbRunning = false;
  let parallaxTargetX = 0;
  let parallaxTargetY = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let pointerId = -1;
  let pointerStart = 0;
  let lastPointerX = 0;
  let dragged = false;

  function tickOrbs(now: number): void {
    if (!orbRunning) return;
    const elapsed = (now - orbStartTime) / 1000;
    parallaxX += (parallaxTargetX - parallaxX) * 0.055;
    parallaxY += (parallaxTargetY - parallaxY) * 0.055;
    const fieldW = field.clientWidth || window.innerWidth;
    const fieldH = field.clientHeight || window.innerHeight;
    const compact = fieldW <= 650;
    const spanX = Math.max(20, Math.min(54, fieldW * (compact ? 0.052 : 0.04)));
    const spanY = Math.max(14, Math.min(34, fieldH * (compact ? 0.034 : 0.032)));
    const parallaxSpan = compact ? 8 : 18;
    for (const orb of orbMotions) {
      const t = Math.max(0, elapsed - orb.delaySec);
      const ramp = Math.min(1, t / 0.9);
      const ease = ramp * ramp * (3 - 2 * ramp);
      const depthWave = Math.sin(orb.phaseZ + t * orb.speedZ) * 0.75 + Math.cos(orb.phaseX * 0.7 + t * (orb.speedZ * 0.56)) * 0.25;
      const depth = Math.max(-1, Math.min(1, (depthWave * 0.82 + orb.depthBias * 0.24) * ease));
      const layerFactor = 0.65 + (depth + 1) * 0.35;
      const driftX = (Math.sin(orb.phaseX + t * orb.speedX) * orb.ampX + Math.cos(orb.phaseY + t * orb.speedX * 0.53) * (orb.ampX * 0.28)) * spanX * ease;
      const driftY = (Math.cos(orb.phaseY + t * orb.speedY) * orb.ampY + Math.sin(orb.phaseZ + t * orb.speedY * 0.61) * (orb.ampY * 0.24)) * spanY * ease;
      const x = driftX + parallaxX * parallaxSpan * layerFactor * ease;
      const y = driftY + parallaxY * (parallaxSpan * 0.68) * layerFactor * ease;
      const scale = 1 + depth * 0.13;
      const zIndex = Math.round(25 + depth * 14);
      const opacity = 0.78 + (depth + 1) * 0.11;
      const bright = 0.85 + (depth + 1) * 0.11;
      const style = orb.tile.style;
      style.setProperty('--float-x', `${x.toFixed(2)}px`);
      style.setProperty('--float-y', `${y.toFixed(2)}px`);
      style.setProperty('--float-scale', scale.toFixed(4));
      style.setProperty('--float-z', String(zIndex));
      style.setProperty('--float-opacity', opacity.toFixed(3));
      style.setProperty('--float-bright', bright.toFixed(3));
    }
    orbFrame = requestAnimationFrame(tickOrbs);
  }

  function startOrbMotion(): void {
    if (reducedMotion || orbRunning || !orbMotions.length) return;
    orbRunning = true;
    orbStartTime = performance.now();
    orbFrame = requestAnimationFrame(tickOrbs);
  }

  function stopOrbMotion(): void {
    orbRunning = false;
    cancelAnimationFrame(orbFrame);
    parallaxTargetX = 0;
    parallaxTargetY = 0;
  }

  function showPhoto(photo: WallPhoto, label: string, tile: HTMLButtonElement): void {
    selectedTile = tile;
    picture.alt = label;
    picture.src = assetUrl(`treetop/${photo.src}`);
    panel.inert = true;
    detail.hidden = false;
    back.focus();
  }

  function closePhoto(): void {
    detail.hidden = true;
    panel.inert = false;
    picture.removeAttribute('src');
    selectedTile?.focus({ preventScroll: true });
    selectedTile = null;
  }

  function render(entries: WallPhoto[]): void {
    status.textContent = entries.length ? '' : '这里等着新的照片。';
    const extended = entries.length > orbPositions.length;
    wall.classList.toggle('treetop-wall--extended', extended);
    orbMotions = [];
    const tiles = entries.map((photo, index) => {
      const label = photo.alt || `照片 ${index + 1}`;
      const tile = button('treetop-tile', '');
      tile.setAttribute('aria-label', `查看照片，${label}`);
      const position = orbPositions[index];
      const delayMs = Math.min(420, index * 27);
      tile.style.setProperty('--photo-delay', `${delayMs}ms`);
      tile.style.setProperty('--orb-flare', ['#c7efff', '#e8d2ff', '#a7ffde', '#ffe9b7'][index % 4]);
      if (position) {
        const [x, y, size, mobileX, mobileY, mobileSize] = position;
        tile.style.setProperty('--orb-x', `${x}%`);
        tile.style.setProperty('--orb-y', `${y}%`);
        tile.style.setProperty('--orb-size', `${size}vw`);
        tile.style.setProperty('--orb-mobile-x', `${mobileX}%`);
        tile.style.setProperty('--orb-mobile-y', `${mobileY}%`);
        tile.style.setProperty('--orb-mobile-size', `${mobileSize}vw`);
        if (!extended) {
          const dir = index % 2 === 0 ? 1 : -1;
          const depthBias = ((index * 5) % 7) / 3 - 1;
          orbMotions.push({
            tile,
            ampX: (0.72 + ((index * 3) % 5) * 0.11) * dir,
            ampY: 0.68 + ((index * 2) % 5) * 0.1,
            speedX: 0.42 + (index % 5) * 0.055,
            speedY: 0.38 + ((index + 2) % 4) * 0.055,
            speedZ: 0.36 + ((index + 1) % 6) * 0.048,
            phaseX: index * 1.47,
            phaseY: index * 2.13 + 0.8,
            phaseZ: index * 1.91 + 0.4,
            depthBias,
            delaySec: (delayMs + 650) / 1000,
          });
        }
      }
      if (photo.height && photo.width && photo.height / photo.width > 1.9) tile.classList.add('treetop-tile--tall');
      const image = el('img');
      image.alt = '';
      image.decoding = 'async';
      image.loading = index < orbPositions.length ? 'eager' : 'lazy';
      image.src = assetUrl(`treetop/${photo.src}`);
      image.addEventListener('error', () => {
        tile.disabled = true;
        tile.classList.add('treetop-tile--missing');
        image.hidden = true;
        tile.append('照片暂时打不开');
      });
      tile.append(image);
      tile.addEventListener('click', () => showPhoto(photo, label, tile));
      return tile;
    });
    wall.append(...tiles);
    if (dialog.open) startOrbMotion();
  }

  async function loadPhotos(): Promise<void> {
    status.textContent = '照片载入中…';
    const request = new AbortController();
    pending = request;
    try {
      const response = await fetch(assetUrl('treetop/album.json'), { signal: request.signal, cache: 'no-cache' });
      if (!response.ok) throw new Error('Photo wall missing');
      const entries: unknown = await response.json();
      if (!Array.isArray(entries) || !entries.every(isWallPhoto)) throw new Error('Invalid photo wall');
      if (pending !== request) return;
      render(entries);
      loaded = true;
    } catch {
      if (pending === request) status.textContent = '照片暂时打不开。关闭后可以再试一次。';
    } finally {
      if (pending === request) pending = null;
    }
  }

  function openWall(): void {
    revealing = false;
    if (dialog.open) return;
    if (nativeDialog) dialog.showModal();
    else dialog.setAttribute('open', '');
    stage.dataset.photoOrbs = '1';
    close.focus();
    particles.start();
    startOrbMotion();
    if (!loaded && !pending) void loadPhotos();
  }

  function stop(): void {
    pending?.abort();
    pending = null;
    particles.stop();
    stopOrbMotion();
  }

  function closeWall(): void {
    if (!detail.hidden) closePhoto();
    if (nativeDialog) dialog.close();
    else dialog.removeAttribute('open');
    delete stage.dataset.photoOrbs;
    stop();
    actions.restore();
    trigger.focus();
  }

  trigger.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    pointerId = event.pointerId;
    lastPointerX = pointerStart = event.clientX;
    dragged = false;
    trigger.setPointerCapture(event.pointerId);
  });
  trigger.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    if (Math.abs(event.clientX - pointerStart) > 5) dragged = true;
    if (!dragged) return;
    actions.rotate((event.clientX - lastPointerX) * Math.PI / 92);
    lastPointerX = event.clientX;
  });
  trigger.addEventListener('lostpointercapture', () => { pointerId = -1; });
  trigger.addEventListener('click', (event) => {
    if ((event.detail === 0 || !dragged) && !revealing && !dialog.open) {
      revealing = true;
      if (!loaded && !pending) void loadPhotos();
      const b = trigger.getBoundingClientRect();
      const p = stage.getBoundingClientRect();
      actions.reveal({ x: b.left + b.width / 2 - p.left, y: b.top + b.height / 2 - p.top }, openWall);
    }
    dragged = false;
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    actions.rotate(event.key === 'ArrowLeft' ? -Math.PI / 8 : Math.PI / 8);
  });
  close.addEventListener('click', closeWall);
  back.addEventListener('click', closePhoto);
  detail.addEventListener('click', (event) => {
    if (event.target === detail) closePhoto();
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (detail.hidden) closeWall();
    else closePhoto();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeWall();
  });
  panel.addEventListener('pointermove', (event) => {
    if (reducedMotion || !detail.hidden) return;
    const rect = panel.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    parallaxTargetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    parallaxTargetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  });
  panel.addEventListener('pointerleave', () => {
    parallaxTargetX = 0;
    parallaxTargetY = 0;
  });
  dialog.addEventListener('keydown', (event) => {
    if (nativeDialog) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (detail.hidden) closeWall();
      else closePhoto();
    } else if (event.key === 'Tab') {
      const region = detail.hidden ? panel : detail;
      const focusable = Array.from(region.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
  });

  return {
    setPosition(x: number, y: number): void {
      trigger.dataset.projected = '1';
      trigger.style.setProperty('--treetop-x', `${x}px`);
      trigger.style.setProperty('--treetop-y', `${y}px`);
    },
    isOpen: () => dialog.open,
    dispose(): void {
      stop();
      dialog.remove();
      trigger.remove();
    },
  };
}

function isWallPhoto(entry: unknown): entry is WallPhoto {
  if (typeof entry !== 'object' || entry === null || !('src' in entry)) return false;
  const { src, alt, width, height } = entry as Partial<WallPhoto>;
  return typeof src === 'string' && /^[\w-]+\.(?:jpe?g|png|webp|avif)$/i.test(src) &&
    (alt === undefined || typeof alt === 'string') &&
    (width === undefined || Number.isFinite(width) && width > 0) &&
    (height === undefined || Number.isFinite(height) && height > 0);
}

function createParticles(canvas: HTMLCanvasElement, reducedMotion: boolean) {
  const context = canvas.getContext('2d', { alpha: true });
  const grains = Array.from({ length: 520 }, (_, i) => {
    const angle = i * 2.399963;
    const distance = Math.sqrt(Math.random());
    const orbit = i < 140;
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      delay: Math.random() * 0.26,
      slope: orbit ? -0.53 : -0.20,
      squash: orbit ? 0.34 : 0.92,
      size: i % 17 === 0 ? 2.05 : Math.random() * 1.08 + 0.35,
      phase: Math.random() * Math.PI * 2,
      opacity: Math.random() * 0.62 + 0.20,
      color: ['#ffe6b1', '#d0eaff', '#a2efd6', '#fef9e7'][i % 4],
    };
  });
  let width = 0;
  let height = 0;
  let frame = 0;
  let startTime = 0;
  let running = false;

  function draw(now: number): void {
    if (!context || !running) return;
    const seconds = reducedMotion ? 2 : (now - startTime) / 1000;
    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = 'lighter';
    for (const grain of grains) {
      const progress = Math.min(1, Math.max(0, (seconds - grain.delay) / 0.96));
      const spread = 1 - (1 - progress) ** 3;
      if (spread === 0) continue;
      const wave = Math.sin(grain.phase + seconds * 1.15);
      const drift = Math.cos(grain.phase + seconds * 0.82) * 9;
      const x = width * (0.5 + grain.x * 0.55 * spread) + drift * spread;
      const y = height * (0.42 + (grain.y * grain.squash + grain.x * grain.slope) * 0.50 * spread) + wave * 8;
      const opacity = grain.opacity * spread * (0.76 + wave * 0.24);
      context.fillStyle = grain.color;
      if (grain.size > 2) {
        context.globalAlpha = opacity * 0.55;
        context.fillRect(x - 4.2, y - 0.5, 8.4, 1);
        context.fillRect(x - 0.5, y - 4.2, 1, 8.4);
      }
      context.globalAlpha = opacity;
      context.fillRect(x - grain.size * 0.5, y - grain.size * 0.5, grain.size, grain.size);
    }
    if (!reducedMotion) frame = requestAnimationFrame(draw);
  }

  function resize(): void {
    if (!context) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(1.65, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (running && reducedMotion) draw(performance.now());
  }

  const observer = new ResizeObserver(resize);
  return {
    start(): void {
      running = true;
      startTime = performance.now();
      observer.observe(canvas);
      resize();
      if (!reducedMotion) frame = requestAnimationFrame(draw);
    },
    stop(): void {
      running = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
