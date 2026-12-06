import type { TreeHandle } from './scene';

export function bindPointer(
  target: HTMLElement,
  tree: TreeHandle,
  onPick: (id: string) => void,
  onDoubleTap?: () => void,
): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let moved = 0;
  let lastTapAt = 0;
  let singleTimer = 0;

  const down = (event: PointerEvent): void => {
    target.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      moved = 0;
      pinch = 0;
    } else if (pointers.size === 2) {
      pinch = distance();
      window.clearTimeout(singleTimer);
      lastTapAt = 0;
    }
  };

  const distance = (): number => {
    const points = [...pointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  };

  const move = (event: PointerEvent): void => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    prev.x = event.clientX;
    prev.y = event.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 10) {
      window.clearTimeout(singleTimer);
      lastTapAt = 0;
    }
    if (pointers.size === 1) {
      tree.spin((dx / Math.max(1, target.clientWidth)) * 2.4);
      tree.tilt((dy / Math.max(1, target.clientHeight)) * 0.85);
      return;
    }
    const dist = distance();
    if (pinch > 0 && dist > 0) tree.zoom(dist / pinch);
    pinch = dist;
  };

  const up = (event: PointerEvent): void => {
    const wasTap = pointers.size === 1 && moved < 8;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (!wasTap) return;
    const id = tree.pickPhoto(event.clientX, event.clientY);
    if (!onDoubleTap) {
      if (id) onPick(id);
      return;
    }
    const now = performance.now();
    if (now - lastTapAt < 320) {
      window.clearTimeout(singleTimer);
      lastTapAt = 0;
      onDoubleTap();
      return;
    }
    lastTapAt = now;
    singleTimer = window.setTimeout(() => {
      lastTapAt = 0;
      if (id) onPick(id);
    }, 280);
  };

  const wheel = (event: WheelEvent): void => {
    event.preventDefault();
    tree.zoom(Math.exp(event.deltaY * 0.0011));
  };

  const blockGesture = (event: Event): void => event.preventDefault();
  target.addEventListener('pointerdown', down);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
  target.addEventListener('wheel', wheel, { passive: false });
  target.addEventListener('contextmenu', blockGesture);
  target.addEventListener('gesturestart', blockGesture);

  return () => {
    window.clearTimeout(singleTimer);
    target.removeEventListener('pointerdown', down);
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', up);
    target.removeEventListener('wheel', wheel);
    target.removeEventListener('contextmenu', blockGesture);
    target.removeEventListener('gesturestart', blockGesture);
  };
}
