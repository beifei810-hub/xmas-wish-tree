import { theme } from '../config';

export interface Cloud {
  home: Float32Array;
  scatter: Float32Array;
  color: Float32Array;
  phase: Float32Array;
  size: Float32Array;
}

function hexToLinear(hex: number, gain: number): [number, number, number] {
  const channels = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  return channels.map((channel) => {
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return linear * gain;
  }) as [number, number, number];
}

function unit(index: number): number {
  const value = Math.sin(index * 127.1 + 19.2) * 43758.5453;
  return value - Math.floor(value);
}

function cloud(count: number): Cloud {
  return {
    home: new Float32Array(count * 3),
    scatter: new Float32Array(count * 3),
    color: new Float32Array(count * 3),
    phase: new Float32Array(count),
    size: new Float32Array(count),
  };
}

function writeColor(target: Float32Array, index: number, rgb: [number, number, number]): void {
  target[index * 3] = rgb[0];
  target[index * 3 + 1] = rgb[1];
  target[index * 3 + 2] = rgb[2];
}

function writeScatter(target: Float32Array, index: number, yBias: number): void {
  const radius = 0.45 + unit(index + 3) ** 0.6 * 3.15;
  const angle = unit(index + 8) * Math.PI * 2;
  target[index * 3] = Math.cos(angle) * radius;
  target[index * 3 + 1] = (unit(index + 5) - 0.32) * 4.3 + yBias;
  target[index * 3 + 2] = Math.sin(angle) * radius * (0.72 + unit(index + 6) * 0.4);
}

const pinks = theme.particles.pink.map((hex) => hexToLinear(hex, 1.15));
const whites = theme.particles.white.map((hex) => hexToLinear(hex, 1.05));
const blues = theme.particles.blue.map((hex) => hexToLinear(hex, 1.1));
const heartColors = theme.particles.heart.map((hex) => hexToLinear(hex, 0.62));
const greens = [0x8ed4b8, 0x6fbfa8, 0xb7ead4, 0x7ec9c0].map((hex) => hexToLinear(hex, 1.02));
const lightColors = [
  ...theme.particles.pink.map((hex) => hexToLinear(hex, 1.7)),
  ...theme.particles.white.map((hex) => hexToLinear(hex, 1.85)),
  ...theme.particles.blue.map((hex) => hexToLinear(hex, 1.55)),
];

function ribbon(angle: number, y: number, index: number): [number, number, number] {
  const band = Math.sin(angle * 2 + y * 3.1);
  if (band > 0.22) return pinks[index % pinks.length];
  if (band < -0.22) return blues[index % blues.length];
  return whites[index % whites.length];
}

function foliageColor(angle: number, y: number, index: number, shell: number): [number, number, number] {
  const inner = shell < 0.4;
  const sprinkle = unit(index + 19) < 0.18;
  if (inner || sprinkle) return greens[index % greens.length];
  return ribbon(angle, y, index);
}

/** 0 在树底，1 在树尖。底端再收一下，避免铺成一片圆盘。 */
function coneRadius(yNorm: number): number {
  const pinch = yNorm < 0.16 ? 0.38 + (yNorm / 0.16) * 0.62 : 1;
  return (0.1 + 1.18 * (1 - yNorm) ** 0.72) * pinch;
}

/** 连续螺旋加上径向厚度，读成一个有体积的圆锥，而不是一叠圆环。 */
export function buildFoliage(count: number): Cloud {
  const data = cloud(count);
  const y0 = 0.16;
  const y1 = 2.48;
  for (let i = 0; i < count; i += 1) {
    const yNorm = unit(i + 2) ** 0.92;
    const shell = unit(i + 5) ** 0.45;
    const radius = coneRadius(yNorm) * (0.12 + 0.88 * shell);
    const jitter = (unit(i + 9) - 0.5) * 0.09;
    const angle =
      yNorm * 8.2 * Math.PI * 2 +
      shell * 2.1 +
      (unit(i + 3) - 0.5) * 1.15;
    const y = y0 + yNorm * (y1 - y0) + (unit(i + 4) - 0.5) * 0.07 - shell * shell * 0.09;
    const r = Math.max(0.02, radius + jitter);
    data.home[i * 3] = Math.cos(angle) * r;
    data.home[i * 3 + 1] = y;
    data.home[i * 3 + 2] = Math.sin(angle) * r;
    writeScatter(data.scatter, i, 0);
    writeColor(data.color, i, foliageColor(angle, y, i, shell));
    data.phase[i] = unit(i + 11);
    data.size[i] = (shell > 0.82 ? 0.16 : 0.1) + unit(i + 4) * 0.05;
  }
  return data;
}

export function buildLights(count: number): Cloud {
  const data = cloud(count);
  for (let i = 0; i < count; i += 1) {
    const yNorm = (i + unit(i + 2) * 0.35) / count;
    const y = 0.28 + yNorm * 2.15;
    const angle = yNorm * 6.8 * Math.PI * 2 + (i % 2) * Math.PI + (unit(i) - 0.5) * 0.35;
    const radius = coneRadius(Math.min(0.98, yNorm)) * (0.84 + unit(i + 6) * 0.14);
    data.home[i * 3] = Math.cos(angle) * radius;
    data.home[i * 3 + 1] = y + (unit(i + 4) - 0.5) * 0.04;
    data.home[i * 3 + 2] = Math.sin(angle) * radius;
    writeScatter(data.scatter, i, 0.2);
    writeColor(data.color, i, lightColors[i % lightColors.length]);
    data.phase[i] = unit(i + 7);
    data.size[i] = 0.18 + unit(i + 3) * 0.08;
  }
  return data;
}

export function buildHeart(count: number): Cloud {
  const data = cloud(count);
  for (let i = 0; i < count; i += 1) {
    const t = unit(i + 1) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const fill = unit(i + 6) < 0.22 ? 0.42 + unit(i + 8) * 0.28 : 0.9 + unit(i + 8) * 0.1;
    const scale = 0.012 * fill;
    data.home[i * 3] = x * scale;
    data.home[i * 3 + 1] = y * scale * 0.92 + 2.62;
    data.home[i * 3 + 2] = (unit(i + 4) - 0.5) * 0.045;
    writeScatter(data.scatter, i, 1.1);
    writeColor(data.color, i, heartColors[i % heartColors.length]);
    data.phase[i] = unit(i + 13);
    data.size[i] = 0.07 + unit(i + 9) * 0.035;
  }
  return data;
}

export function buildDust(count: number): { position: Float32Array; color: Float32Array; phase: Float32Array; size: Float32Array } {
  const position = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  const palette = [
    ...theme.particles.pink.map((hex) => hexToLinear(hex, 0.45)),
    ...theme.particles.blue.map((hex) => hexToLinear(hex, 0.4)),
    ...theme.particles.white.map((hex) => hexToLinear(hex, 0.35)),
  ];
  for (let i = 0; i < count; i += 1) {
    position[i * 3] = (unit(i) - 0.5) * 8;
    position[i * 3 + 1] = (unit(i + 2) - 0.5) * 6;
    position[i * 3 + 2] = (unit(i + 4) - 0.5) * 6;
    writeColor(color, i, palette[i % palette.length]);
    phase[i] = unit(i + 6);
    size[i] = 0.05 + unit(i + 8) * 0.05;
  }
  return { position, color, phase, size };
}


export const photoAnchors = Array.from({ length: 8 }, (_, index) => {
  const tier = index % 5;
    const yNorm = 0.22 + tier * 0.14;
    const y = 0.28 + yNorm * 2.05;
    const angle = index * 2.399 + 0.5;
    const radius = coneRadius(Math.min(0.92, yNorm)) * 0.96;
  return {
    x: Math.cos(angle) * radius,
    y,
    z: Math.sin(angle) * radius,
    phase: index * 0.7,
  };
});
