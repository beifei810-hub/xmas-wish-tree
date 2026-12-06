export interface HandPoint {
  x: number;
  y: number;
  z: number;
}

export type HandPose = 'open' | 'fist' | 'pinch';

export interface GestureReading {
  present: boolean;
  pose: HandPose | null;
  pinched: boolean;
  yawDelta: number;
}

interface HandPosition {
  palmX: number;
  palmY: number;
}

const fingers = [5, 9, 13, 17];

function distance(a: HandPoint, b: HandPoint, aspect: number): number {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect);
}

function recognize(points: HandPoint[], aspect: number, wasPinched: boolean): HandPose | null {
  const wrist = points[0];
  const palm = distance(wrist, points[9], aspect);
  if (palm < 1e-4) return null;

  const extension = fingers.map((index) => {
    const [base, middle, distal, tip] = points.slice(index, index + 4);
    const length = distance(base, middle, aspect) + distance(middle, distal, aspect) + distance(distal, tip, aspect);
    return {
      reach: distance(wrist, tip, aspect) / palm,
      straight: distance(base, tip, aspect) / Math.max(1e-4, length),
    };
  });
  const raised = extension.map(({ reach, straight }) => reach > 1.26 && straight > (wasPinched ? 0.67 : 0.77));
  const otherRaised = raised.slice(1).filter(Boolean).length;
  const thumbGap = distance(points[4], points[8], aspect) / palm;
  if (otherRaised >= 2 && thumbGap < (wasPinched ? 0.50 : 0.34)) return 'pinch';
  if (raised.filter(Boolean).length >= 3) return 'open';
  const thumbLength = distance(points[2], points[3], aspect) + distance(points[3], points[4], aspect);
  const thumbRaised = distance(points[2], points[4], aspect) > thumbLength * 0.87 &&
    distance(points[4], points[5], aspect) > palm * 0.54 && distance(points[4], points[17], aspect) > palm * 1.14;
  const curled = extension.filter(({ reach, straight }) => reach < 1.28 || straight < 0.59).length;
  if (!thumbRaised && !raised.some(Boolean) && curled >= 3) return 'fist';
  return null;
}

export function readHand(
  landmarks: HandPoint[] | undefined,
  previous: HandPosition | null,
  wasPinched: boolean,
  worldLandmarks?: HandPoint[],
  aspect = 1,
): { present: boolean; pose: HandPose | null; yawDelta: number; position: HandPosition | null } {
  if (!landmarks || landmarks.length < 21) return { present: false, pose: null, yawDelta: 0, position: null };
  const world = worldLandmarks && worldLandmarks.length >= 21 ? worldLandmarks : undefined;
  const position = {
    palmX: (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[17].x) * 0.25,
    palmY: (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[17].y) * 0.25,
  };
  // The camera preview is mirrored. Ignore landmark jitter and jumps after reacquisition.
  const horizontal = previous ? previous.palmX - position.palmX : 0;
  const jump = previous ? Math.hypot(horizontal, previous.palmY - position.palmY) : 0;
  const yawDelta = jump < 0.17 && Math.abs(horizontal) > 0.0025
    ? Math.sign(horizontal) * Math.min(0.20, (Math.abs(horizontal) - 0.0025) * 3.6)
    : 0;
  return { present: true, pose: recognize(world ?? landmarks, world ? 1 : aspect, wasPinched), yawDelta, position };
}
