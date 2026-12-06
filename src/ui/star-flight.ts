export function createStarFlight(stage: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.className = 'star-flight';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  stage.append(canvas);
  const ctx = canvas.getContext('2d');
  const orbitTime = 1740;
  const burstTime = 920;
  const sparks = Array.from({ length: 250 }, (_, index) => ({
    angle: index * 2.399963,
    speed: .22 + Math.random() * .78,
    delay: Math.random() * .24,
    size: .55 + Math.random() ** 2 * 2.1,
    color: ['#b9f9ff', '#a7ffd4', '#bbbeff', '#ffebbb', '#ffffff'][index % 5],
  }));
  const trailSparks = sparks.slice(0, 95);
  let frame = 0;

  function stop(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    canvas.hidden = true;
    delete stage.dataset.starFlight;
  }

  return {
    play(origin: { x: number; y: number }, burst: () => void, complete: () => void): void {
      if (frame) return;
      if (!ctx) {
        burst();
        complete();
        return;
      }
      const surface: CanvasRenderingContext2D = ctx;
      canvas.hidden = false;
      stage.dataset.starFlight = 'orbit';
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      surface.setTransform(ratio, 0, 0, ratio, 0, 0);
      const radius = Math.min(width * .42, height * .36);
      const descent = Math.max(height * .27, Math.min(height * .51, height * .59 - origin.y));
      const point = (t: number, offset = 0) => {
        const turn = t * Math.PI * 3.8;
        const reach = radius * Math.sin(Math.PI * t) * (.54 + .68 * t);
        return {
          x: origin.x + Math.sin(turn + offset) * reach,
          y: origin.y + descent * t + Math.cos(turn + offset) * reach * .26,
          near: .64 + .36 * Math.cos(turn + offset),
        };
      };
      const core = point(1);
      const start = performance.now();
      let triggered = false;

      function glow(x: number, y: number, size: number, alpha: number, color: string): void {
        const gradient = surface.createRadialGradient(x, y, 0, x, y, size);
        gradient.addColorStop(0, '#ffffff');
        gradient.addColorStop(.21, color);
        gradient.addColorStop(1, 'transparent');
        surface.globalAlpha = alpha;
        surface.fillStyle = gradient;
        surface.fillRect(x - size, y - size, size * 2, size * 2);
      }

      function draw(now: number): void {
        const elapsed = now - start;
        surface.clearRect(0, 0, width, height);
        surface.globalCompositeOperation = 'lighter';
        if (elapsed < orbitTime) {
          const progress = elapsed / orbitTime;
          const t = progress * progress * (2 - progress);
          const tail = Math.min(t, .33);
          const hue = ['#697eff', '#76fedf', '#c5fffb', '#e0eaff'];
          for (let ribbon = 0; ribbon < 4; ribbon += 1) {
            for (let step = 0; step < 34; step += 1) {
              const along = step / 34;
              const p = point(t - tail * (1 - along), (ribbon - 1.5) * .047);
              const next = point(t - tail * (1 - (step + 1) / 34), (ribbon - 1.5) * .047);
              const thickness = (ribbon === 0 ? 24 : ribbon === 1 ? 11 : ribbon === 2 ? 5 : 1.6);
              surface.globalAlpha = along ** 1.5 * p.near * (ribbon < 2 ? .23 : .79);
              surface.strokeStyle = hue[ribbon];
              surface.lineWidth = thickness * (.6 + p.near * .4);
              surface.lineCap = 'round';
              surface.beginPath();
              surface.moveTo(p.x, p.y);
              surface.lineTo(next.x, next.y);
              surface.stroke();
            }
          }
          const head = point(t);
          glow(head.x, head.y, 18 + head.near * 23, .86, '#8eeedf');
          for (const spark of trailSparks) {
            const p = point(Math.max(0, t - spark.speed * tail));
            const spread = (15 + spark.delay * 100) * spark.speed;
            surface.fillStyle = spark.color;
            surface.globalAlpha = .62 * p.near * Math.min(1, progress * 5);
            surface.fillRect(p.x + Math.cos(spark.angle) * spread, p.y + Math.sin(spark.angle) * spread, spark.size, spark.size);
          }
        } else {
          if (!triggered) {
            triggered = true;
            stage.dataset.starFlight = 'burst';
            burst();
          }
          const progress = Math.min(1, (elapsed - orbitTime) / burstTime);
          glow(core.x, core.y, 45 + progress * Math.min(width, height) * .42, (1 - progress) ** 3 * .66, '#a8e9f0');
          for (const spark of sparks) {
            const p = Math.max(0, (progress - spark.delay * .55) / (1 - spark.delay * .55));
            const expansion = 1 - (1 - p) ** 2.8;
            const reach = expansion * spark.speed;
            const x = core.x + Math.cos(spark.angle) * width * .59 * reach;
            const y = core.y + Math.sin(spark.angle) * height * .44 * reach;
            surface.globalAlpha = (1 - p) * Math.min(1, p * 14);
            surface.strokeStyle = spark.color;
            surface.lineWidth = spark.size;
            surface.beginPath();
            surface.moveTo(x, y);
            surface.lineTo(x - Math.cos(spark.angle) * spark.size * (2 + 4 * (1 - p)),
              y - Math.sin(spark.angle) * spark.size * (2 + 4 * (1 - p)));
            surface.stroke();
          }
          if (progress === 1) {
            stop();
            complete();
            return;
          }
        }
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    },
    stop,
  };
}
