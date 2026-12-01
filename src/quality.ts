export interface Quality {
  mobile: boolean;
  low: boolean;
  dpr: number;
  foliage: number;
  lights: number;
  heart: number;
  dust: number;
  bloom: boolean;
  /** 相对整屏的辉光分辨率。UnrealBloom 还会再减半。 */
  bloomScale: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  radius: number;
  fov: number;
  lookX: number;
  lookY: number;
}

export function detectQuality(): Quality {
  const narrow = Math.min(window.innerWidth, window.innerHeight) < 820;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const mobile = narrow || coarse;
  const cores = navigator.hardwareConcurrency || 4;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const low = Boolean(connection?.saveData) || cores <= 2;
  const dpr = Math.min(window.devicePixelRatio || 1, low ? 1.1 : mobile ? 1.35 : 1.6);
  return {
    mobile,
    low,
    dpr,
    foliage: low ? 2600 : mobile ? 4600 : 11000,
    lights: low ? 280 : mobile ? 520 : 1000,
    heart: low ? 160 : mobile ? 260 : 460,
    dust: low ? 80 : mobile ? 160 : 320,
    bloom: !mobile && !low,
    bloomScale: mobile ? 0.62 : 1,
    bloomStrength: mobile ? 0.28 : 0.36,
    bloomRadius: mobile ? 0.28 : 0.34,
    bloomThreshold: 0.72,
    radius: mobile ? 6.15 : 4.65,
    fov: mobile ? 46 : 36,
    lookX: mobile ? 0 : -0.22,
    lookY: mobile ? 0.82 : 1.08,
  };
}

export function desktopGestureAvailable(): boolean {
  return window.matchMedia('(pointer: fine)').matches && window.innerWidth >= 900;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function hasWebGL2(): boolean {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}
