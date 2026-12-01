export interface HandPoint {
  x: number;
  y: number;
  z: number;
}

export interface GestureReading {
  present: boolean;
  /** 0 是握拳，1 是张开。 */
  openness: number;
  /** 这一帧手掌转过的弧度。 */
  yawDelta: number;
}

function dist(a: HandPoint, b: HandPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function readHand(landmarks: HandPoint[] | undefined, previousRoll: number | null): {
  reading: GestureReading;
  roll: number | null;
} {
  if (!landmarks || landmarks.length < 21) {
    return { reading: { present: false, openness: 0, yawDelta: 0 }, roll: null };
  }
  const wrist = landmarks[0];
  const palm = dist(wrist, landmarks[9]) || 1e-4;
  let reach = 0;
  for (const index of [8, 12, 16, 20]) reach += dist(landmarks[index], wrist);
  reach /= 4 * palm;
  const openness = Math.min(1, Math.max(0, (reach - 1.15) / 1.25));
  const roll = Math.atan2(landmarks[17].y - landmarks[5].y, landmarks[17].x - landmarks[5].x);
  let yawDelta = 0;
  if (previousRoll !== null) {
    const delta = wrap(roll - previousRoll);
    if (Math.abs(delta) < 0.45) yawDelta = -delta * 1.35;
  }
  return { reading: { present: true, openness, yawDelta }, roll };
}

/** 把张开程度收成树的聚拢程度：握拳接近 1，张掌接近 0。 */
export function formFromOpenness(openness: number): number {
  const t = Math.min(1, Math.max(0, (openness - 0.28) / 0.5));
  const smooth = t * t * (3 - 2 * t);
  return 1 - smooth;
}
