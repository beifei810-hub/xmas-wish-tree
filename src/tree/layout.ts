import { auroraTreeTheme, goldTreeTheme, theme, type TreeTheme } from '../config';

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

function writeScatter(target: Float32Array, index: number, seed: number, layer: 'foliage' | 'lights' | 'top'): void {
  const sample = index + seed;
  const angle = unit(sample) * Math.PI * 2;
  const thickness = (unit(sample + 619) + unit(sample + 1433) - 1);
  const spread = unit(sample + 1361);
  const drift = unit(sample + 251) - 0.5;
  const strand = unit(sample + 811) < 0.47 ? -1 : 1;
  const outer = unit(sample + 311) < (layer === 'foliage' ? 0.20 : 0.39);
  const radius = outer ? 0.9 + spread * 1.14 : 0.52 + spread ** 0.72 * 1.24;
  const slope = Math.cos(angle - 0.48) * 0.37;
  const ripple = Math.sin(angle * 2 - strand * 0.75) * 0.13;
  const height = strand * (0.32 + 0.24 * Math.sin(angle + strand * 0.6));
  target.set([
    Math.cos(angle) * radius,
    1.02 + slope * radius + ripple + height + thickness * (outer ? 1.05 : 0.43) + drift * 0.12,
    Math.sin(angle) * radius * 0.72,
  ], index * 3);
}

function writeAuroraScatter(target: Float32Array, index: number, sample: number): void {
  const arm = unit(sample + 59) < 0.5 ? -1 : 1;
  const along = unit(sample + 83) ** 0.72;
  const trail = unit(sample + 107) < 0.22;
  const angle = along * 4.75 + (arm === 1 ? Math.PI : 0) + (unit(sample + 157) - 0.5) * (trail ? 1.64 : 0.65);
  const radius = 0.40 + along * (trail ? 2.18 : 1.76) + (unit(sample + 181) - 0.5) * 0.36;
  const thickness = unit(sample + 191) + unit(sample + 197) - 1;
  target.set([
    Math.cos(angle) * radius,
    1.12 + Math.cos(angle - 0.50) * radius * 0.26 + arm * (0.26 - along * 0.11)
      + thickness * (trail ? 0.92 : 0.46),
    Math.sin(angle) * radius * 0.78,
  ], index * 3);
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
const goldShadows = goldTreeTheme.shadows.map((hex) => hexToLinear(hex, 0.92));
const goldFoliage = goldTreeTheme.foliage.map((hex) => hexToLinear(hex, 1.02));
const goldLights = goldTreeTheme.lights.map((hex) => hexToLinear(hex, 1.26));
const redOrnaments = goldTreeTheme.reds.map((hex) => hexToLinear(hex, 1.32));
const goldTop = goldTreeTheme.top.map((hex) => hexToLinear(hex, 0.86));
const goldDust = goldTreeTheme.dust.map((hex) => hexToLinear(hex, 0.30));
const auroraNeedles = auroraTreeTheme.needles.map((hex) => hexToLinear(hex, 1.36));
const auroraLights = auroraTreeTheme.lights.map((hex) => hexToLinear(hex, 1.48));
const auroraBlush = auroraTreeTheme.blush.map((hex) => hexToLinear(hex, 1.32));
const auroraRose = auroraTreeTheme.rose.map((hex) => hexToLinear(hex, 1.26));
const auroraDust = [0x94afd6, 0xc1d2e9, 0xa9afd2].map((hex) => hexToLinear(hex, 0.52));
const auroraDustBlush = hexToLinear(0xf48cb4, 0.72);

function auroraAccent(index: number, rose: boolean): [number, number, number] {
  return rose ? auroraRose[index % auroraRose.length] : auroraBlush[index % auroraBlush.length];
}

function auroraCrownRadius(height: number): number {
  return 0.048 + 1.09 * (1 - height) ** 0.82;
}

function buildAuroraBranches(count: number, lights: boolean): Cloud {
  const data = cloud(count);
  const levels = 10;
  const seed = lights ? 27001 : 703;
  const garlandCount = lights ? Math.round(count * 0.52) : 0;
  for (let i = 0; i < count; i += 1) {
    const n = i + seed;
    const tint = unit(n + 1103);
    const size = unit(n + 1877);
    writeAuroraScatter(data.scatter, i, n);
    data.phase[i] = unit(n + 1217);
    if (i < garlandCount) {
      const height = (i + 0.45 + (unit(n + 7) - 0.5) * 0.8) / garlandCount;
      const turn = height * Math.PI * 8.1;
      const angle = turn + Math.sin(turn * 0.63) * 0.14;
      const radius = auroraCrownRadius(height) * (0.97 + Math.cos(angle * 3) * 0.033);
      const shimmer = (0.5 + 0.5 * Math.sin(turn * 2.4 + 0.32)) ** 2;
      const offset = (unit(n + 41) - 0.5) * 0.025;
      data.home.set([Math.cos(angle) * (radius + offset), 0.22 + height * 2.29 + offset, Math.sin(angle) * radius], i * 3);
      const garlandBlush = Math.sin(turn * 0.55 + 0.6) > 0.18;
      writeColor(data.color, i, garlandBlush ? auroraAccent(i, unit(n + 53) < 0.35) : auroraLights[tint < 0.6 ? 2 : 1]);
      data.size[i] = 0.073 + shimmer * 0.082 + size ** 3 * 0.045;
      continue;
    }
    const interior = !lights && unit(n + 1201) < 0.39;
    if (interior) {
      const height = unit(n + 1069) ** 1.14;
      const angle = unit(n + 179) * Math.PI * 2;
      const shell = Math.sqrt(unit(n + 941));
      const r = auroraCrownRadius(height) * (0.06 + shell * 0.75);
      const y = 0.27 + height * 2.24 - 0.073 * shell;
      data.home.set([Math.cos(angle) * r, y, Math.sin(angle) * r], i * 3);
      const color = tint < 0.10 ? 3 : tint < 0.38 ? 2 : tint < 0.85 ? 1 : 0;
      writeColor(data.color, i, auroraNeedles[color]);
      data.size[i] = 0.058 + size ** 1.55 * 0.096;
      continue;
    }
    const tier = Math.floor(unit(n) ** 1.22 * levels);
    const height = tier / (levels - 1);
    const branchCount = 12 - Math.floor(height * 6);
    const branch = Math.floor(unit(n + 1) * branchCount);
    const branchSeed = tier * 79 + branch * 19;
    const direction = branch / branchCount * Math.PI * 2 + tier * 0.71 + (unit(branchSeed + 29) - 0.5) * 0.35;
    const reach = lights ? 0.55 + unit(n + 641) * 0.44 : 0.20 + unit(n + 641) ** 0.69 * 0.80;
    const needle = unit(n + 937) - 0.5;
    const radius = auroraCrownRadius(height) * (0.85 + unit(branchSeed + 47) * 0.20);
    const branchY = 0.37 + tier * 0.231 + (unit(branchSeed + 83) - 0.5) * 0.115;
    const droop = (0.12 + unit(branchSeed + 101) * 0.062) * (1 - height * 0.63);
    const r = radius * Math.max(0.03, reach + (unit(n + 941) - 0.5) * 0.115);
    const angle = direction + needle * (0.36 + (1 - reach) * 0.56) + reach * 0.15 * Math.sin(branchSeed);
    const y = branchY - droop * reach ** 1.56 + (unit(n + 1033) - 0.5) * (0.25 - height * 0.09);
    data.home.set([Math.cos(angle) * r, y, Math.sin(angle) * r], i * 3);
    const color = tint < 0.05 ? 4 : tint < 0.14 ? 3 : tint < 0.32 + reach * 0.23 ? 2 : tint < 0.75 ? 1 : 0;
    const lightBlush = lights && unit(n + 220) < 0.38;
    const tipBlush = !lights && reach > 0.72 && unit(n + 330) < 0.48;
    writeColor(data.color, i, lightBlush || tipBlush ? auroraAccent(i, unit(n + 221) < 0.42) : (lights ? auroraLights : auroraNeedles)[color]);
    data.size[i] = lights ? 0.10 + size ** 2.2 * 0.19 : 0.055 + size ** 1.6 * 0.113;
  }
  return data;
}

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
export function buildFoliage(count: number, variant: TreeTheme = 'original'): Cloud {
  if (variant === 'aurora') return buildAuroraBranches(count, false);
  const data = cloud(count);
  const gold = variant === 'gold';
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
    const r = Math.max(0.02, radius + jitter) * (gold ? 0.79 : 1);
    data.home[i * 3] = Math.cos(angle) * r;
    data.home[i * 3 + 1] = y;
    data.home[i * 3 + 2] = Math.sin(angle) * r;
    writeScatter(data.scatter, i, 49, 'foliage');
    if (gold) {
      const palette = shell < 0.61 || unit(i + 28) < 0.22 ? goldShadows : goldFoliage;
      writeColor(data.color, i, palette[i % palette.length]);
      data.size[i] = 0.066 + unit(i + 4) ** 1.7 * 0.096;
    } else {
      writeColor(data.color, i, foliageColor(angle, y, i, shell));
      data.size[i] = (shell > 0.82 ? 0.16 : 0.1) + unit(i + 4) * 0.05;
    }
    data.phase[i] = unit(i + 11);
  }
  return data;
}

export function buildLights(count: number, variant: TreeTheme = 'original'): Cloud {
  if (variant === 'aurora') return buildAuroraBranches(count, true);
  const data = cloud(count);
  const gold = variant === 'gold';
  for (let i = 0; i < count; i += 1) {
    const yNorm = (i + unit(i + 2) * 0.35) / count;
    const y = 0.28 + yNorm * 2.15;
    const angle = yNorm * 6.8 * Math.PI * 2 + (i % 2) * Math.PI + (unit(i) - 0.5) * 0.35;
    const radius = coneRadius(Math.min(0.98, yNorm)) * (0.84 + unit(i + 6) * 0.14) * (gold ? 0.79 : 1);
    data.home[i * 3] = Math.cos(angle) * radius;
    data.home[i * 3 + 1] = y + (unit(i + 4) - 0.5) * 0.04;
    data.home[i * 3 + 2] = Math.sin(angle) * radius;
    writeScatter(data.scatter, i, 25571, 'lights');
    if (gold) {
      const red = unit(i + 21) < 0.16;
      const palette = red ? redOrnaments : goldLights;
      writeColor(data.color, i, palette[i % palette.length]);
      data.size[i] = red ? 0.25 + unit(i + 3) * 0.07 : 0.18 + unit(i + 3) ** 3 * 0.12;
    } else {
      writeColor(data.color, i, lightColors[i % lightColors.length]);
      data.size[i] = 0.18 + unit(i + 3) * 0.08;
    }
    data.phase[i] = unit(i + 7);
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
    writeScatter(data.scatter, i, 40317, 'top');
    writeColor(data.color, i, heartColors[i % heartColors.length]);
    data.phase[i] = unit(i + 13);
    data.size[i] = 0.07 + unit(i + 9) * 0.035;
  }
  return data;
}

export function buildTop(count: number, variant: TreeTheme = 'original'): Cloud {
  if (variant === 'original') return buildHeart(count);
  const data = cloud(count);
  if (variant === 'aurora') {
    const { y: center, outer, inner } = auroraTreeTheme.star;
    for (let i = 0; i < count; i += 1) {
      const along = (i + unit(i + 41) * 0.65) / count * 10;
      const edge = Math.floor(along);
      const t = along % 1;
      const from = Math.PI / 2 + edge * Math.PI / 5;
      const to = from + Math.PI / 5;
      const r1 = edge % 2 ? inner : outer;
      const r2 = edge % 2 ? outer : inner;
      const haze = (unit(i + 73) - 0.5) * (i % 4 === 0 ? 0.045 : 0.009);
      const x = Math.cos(from) * r1 * (1 - t) + Math.cos(to) * r2 * t;
      const y = Math.sin(from) * r1 * (1 - t) + Math.sin(to) * r2 * t;
      data.home.set([x + haze, center + y + haze, (unit(i + 79) - 0.5) * 0.017], i * 3);
      writeAuroraScatter(data.scatter, i, i + 9257);
      writeColor(data.color, i, auroraLights[i % 7 === 0 ? 1 : 2]);
      data.phase[i] = unit(i + 71);
      data.size[i] = 0.034 + unit(i + 51) * 0.028;
    }
    return data;
  }
  for (let i = 0; i < count; i += 1) {
    const face = i % 8;
    const a = Math.sqrt(unit(i + 31));
    const b = unit(i + 55);
    const x = a * (1 - b) * (face & 1 ? 1 : -1);
    const y = (1 - a) * (face & 2 ? 1 : -1);
    const z = a * b * (face & 4 ? 1 : -1);
    data.home.set([x * 0.135, 2.66 + y * 0.175, z * 0.135], i * 3);
    writeScatter(data.scatter, i, 40317, 'top');
    writeColor(data.color, i, goldTop[(face ^ (face >> 2)) % goldTop.length]);
    data.phase[i] = unit(i + 13);
    data.size[i] = 0.102 + unit(i + 9) * 0.025;
  }
  return data;
}

export function buildDust(count: number, variant: TreeTheme = 'original'): { position: Float32Array; color: Float32Array; phase: Float32Array; size: Float32Array } {
  const position = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  const palette = variant === 'aurora' ? auroraDust : variant === 'gold' ? goldDust : [
    ...theme.particles.pink.map((hex) => hexToLinear(hex, 0.45)),
    ...theme.particles.blue.map((hex) => hexToLinear(hex, 0.4)),
    ...theme.particles.white.map((hex) => hexToLinear(hex, 0.35)),
  ];
  for (let i = 0; i < count; i += 1) {
    position[i * 3] = (unit(i) - 0.5) * 8;
    position[i * 3 + 1] = (unit(i + 2) - 0.5) * 6;
    position[i * 3 + 2] = (unit(i + 4) - 0.5) * 6;
    const dustBlush = variant === 'aurora' && unit(i + 12) < 0.22;
    writeColor(color, i, dustBlush ? auroraDustBlush : palette[i % palette.length]);
    phase[i] = unit(i + 6);
    size[i] = 0.05 + unit(i + 8) * 0.05;
  }
  return { position, color, phase, size };
}


export function photoAnchor(index: number) {
  const tier = index % 5;
  const yNorm = 0.22 + tier * 0.14 + (index >= 25 ? 0.07 : 0);
  const y = 0.28 + yNorm * 2.05;
  const angle = index * 2.399 + 0.5;
  const radius = coneRadius(Math.min(0.92, yNorm)) * 0.96;
  return {
    x: Math.cos(angle) * radius,
    y,
    z: Math.sin(angle) * radius,
    phase: index * 0.7,
    angle,
  };
}
