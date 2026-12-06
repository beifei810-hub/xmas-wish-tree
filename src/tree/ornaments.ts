import { Color, MathUtils } from 'three';
import type { Cloud } from './layout';

type Shape = 'bell' | 'gift' | 'snowman';
type Point = { x: number; y: number; z: number; color: Color };
type Ornament = { shape: Shape; angle: number; y: number; scale: number };

const ornaments: Ornament[] = [
  { shape: 'bell', angle: 1.15, y: 2.15, scale: .91 },
  { shape: 'gift', angle: 2.51, y: 1.78, scale: .90 },
  { shape: 'snowman', angle: .72, y: 1.65, scale: .94 },
  { shape: 'bell', angle: 2.65, y: 1.39, scale: 1.10 },
  { shape: 'gift', angle: 1.52, y: 1.19, scale: 1.03 },
  { shape: 'snowman', angle: .62, y: .77, scale: 1.10 },
  { shape: 'bell', angle: 2.18, y: .56, scale: 1.02 },
  { shape: 'gift', angle: .12, y: .43, scale: .91 },
  { shape: 'snowman', angle: 3.67, y: 1.91, scale: .97 },
  { shape: 'bell', angle: 4.81, y: 1.54, scale: 1.08 },
  { shape: 'gift', angle: 4.21, y: 1.21, scale: 1.01 },
  { shape: 'snowman', angle: 5.61, y: 1.00, scale: 1.11 },
  { shape: 'bell', angle: 3.58, y: .67, scale: 1.04 },
  { shape: 'gift', angle: 4.91, y: .47, scale: 1.07 },
];

const gold = new Color(0xffc969).multiplyScalar(1.34);
const ivory = new Color(0xffebad).multiplyScalar(1.39);
const ribbon = new Color(0xff4156).multiplyScalar(1.50);
const berry = new Color(0xff4468).multiplyScalar(1.48);
const frost = new Color(0xbbefff).multiplyScalar(1.28);
const ice = new Color(0x73c9ff).multiplyScalar(1.36);

function sample(index: number): number {
  const value = Math.sin(index * 83.155 + 9.885) * 43758.5453;
  return value - Math.floor(value);
}

function sphere(angle: number, offset: number, radius: number, y: number, color: Color): Point {
  const side = Math.sqrt(1 - offset * offset) * radius;
  return { x: Math.cos(angle) * side, y: y + offset * radius, z: Math.sin(angle) * side, color };
}

function ornamentPoint(shape: Shape, portion: number, n: number): Point {
  const u = sample(n + 10);
  const v = sample(n + 23);
  const angle = v * Math.PI * 2;
  if (portion < .065) return { x: (u - .5) * .007, y: .146 + v * .068, z: -v * .10, color: ivory };
  if (shape === 'bell') {
    if (portion > .91) return sphere(angle, u * 2 - 1, .023, -.101, ivory);
    if (portion > .82) return { x: Math.cos(angle) * .026, y: .111 + Math.sin(angle) * .024, z: 0, color: ribbon };
    const lip = portion < .19;
    const height = lip ? 0 : u;
    const r = .038 + (1 - height) ** 3.3 * .065 + (lip ? u * .008 : 0);
    if (portion > .61) return { x: (v < .5 ? -1 : 1) * r, y: -.078 + height * .173, z: .017, color: ivory };
    return { x: Math.cos(angle) * r, y: -.076 + height * .173, z: Math.sin(angle) * r, color: lip ? ivory : gold };
  }
  if (shape === 'gift') {
    if (portion > .86) {
      const sign = u < .5 ? -1 : 1;
      return { x: sign * .027 + Math.cos(angle) * .034, y: .092 + Math.sin(angle) * .026, z: (u - .5) * .058, color: ivory };
    }
    const x = (u - .5) * .172;
    const y = (v - .5) * .156;
    const side = sample(n + 36);
    if (portion < .26) {
      const edge = (v < .5 ? -1 : 1);
      return { x: side < .5 ? x : edge * .086, y: side < .5 ? edge * .078 : x * .91, z: .079, color: ribbon };
    }
    if (portion < .43) {
      return { x: side < .5 ? x : (v - .5) * .026, y: side < .5 ? (v - .5) * .026 : x * .91, z: .080, color: ivory };
    }
    if (side < .58) {
      return { x, y, z: side < .29 ? .078 : -.078, color: Math.abs(x) < .016 || Math.abs(y) < .014 ? ivory : berry };
    }
    if (side < .90) {
      return { x: side < .74 ? .086 : -.086, y, z: x * .90, color: Math.abs(x) < .018 || Math.abs(y) < .014 ? ivory : ribbon };
    }
    return { x, y: .078, z: y, color: Math.abs(x) < .016 || Math.abs(y) < .016 ? ivory : berry };
  }
  if (portion > .88) {
    const r = portion > .97 ? .057 : .039;
    return { x: Math.cos(angle) * r, y: .111 + (portion > .97 ? 0 : u * .040), z: Math.sin(angle) * r, color: ice };
  }
  if (portion > .77) return { x: Math.cos(angle) * .053, y: .014 + u * .024, z: Math.sin(angle) * .053, color: ribbon };
  if (portion > .65) return { x: Math.cos(angle) * .075, y: -.054 + Math.sin(angle) * .076, z: .022, color: frost };
  if (portion > .55) return { x: Math.cos(angle) * .055, y: .067 + Math.sin(angle) * .051, z: .022, color: frost };
  return portion > .51 ? sphere(angle, u * 2 - 1, .056, .067, frost) : sphere(angle, u * 2 - 1, .078, -.053, frost);
}

export function buildOrnaments(pointsPerOrnament: number): Cloud {
  const count = ornaments.length * pointsPerOrnament;
  const home = new Float32Array(count * 3);
  const scatter = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  ornaments.forEach(({ shape, angle, y, scale }, ornamentIndex) => {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const radius = .105 + 1.03 * (1 - (y - .21) / 2.32) ** .86;
    for (let pointIndex = 0; pointIndex < pointsPerOrnament; pointIndex += 1) {
      const index = ornamentIndex * pointsPerOrnament + pointIndex;
      const seed = index + 2401;
      const point = ornamentPoint(shape, pointIndex / pointsPerOrnament, seed);
      home.set([
        radius * cos + (point.x * sin + point.z * cos) * scale,
        y + point.y * scale,
        radius * sin + (-point.x * cos + point.z * sin) * scale,
      ], index * 3);
      const direction = angle + (sample(seed + 42) - .5) * 2.1;
      const reach = 1 + sample(seed + 71) * 1.34;
      scatter.set([
        Math.cos(direction) * reach, 1.13 + (sample(seed + 76) - .5) * 1.75,
        Math.sin(direction) * reach * .73,
      ], index * 3);
      color.set([point.color.r, point.color.g, point.color.b], index * 3);
      phase[index] = sample(seed + 89);
      size[index] = MathUtils.lerp(.066, .122, sample(seed + 94) ** 1.35);
    }
  });
  return { home, scatter, color, phase, size };
}
