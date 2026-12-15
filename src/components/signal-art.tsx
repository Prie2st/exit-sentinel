"use client";

import { useEffect, useRef } from "react";

// Shapes use a 64 × 62 coordinate system. Each sampled cell becomes one dot.
const shapes = [
  "M27 7Q27 6 28 6H36Q37 6 37 7V12Q44 13 45 22H36Q35 18 31 18C26 18 25 24 31 26L38 29C52 34 48 48 37 50V55Q37 56 36 56H28Q27 56 27 55V50Q17 49 17 39H27C28 46 40 44 36 38Q35 37 30 35C10 29 15 14 27 12Z",
  "M32 8a9 9 0 1 1 0 18a9 9 0 1 1 0-18 M13 16a6 6 0 1 1 0 12a6 6 0 1 1 0-12 M51 16a6 6 0 1 1 0 12a6 6 0 1 1 0-12 M15 50C15 23 49 23 49 50Q32 58 15 50 M4 44Q4 29 18 32Q12 38 12 46Z M60 44Q60 29 46 32Q52 38 52 46Z",
  "M32 5C28 14 13 24 13 36a19 19 0 0 0 38 0C51 24 36 14 32 5ZM20 34Q19 46 30 48L30 44Q24 42 24 34Z",
  "M30 10A22 22 0 1 0 52 32H30Z M35 6A22 22 0 0 1 57 28H35Z",
  "M6 19L13 12L27 26L35 18L50 33V22H59V49H32V40H43L35 32L27 40Z",
  "M13 27H19V19A14 14 0 0 1 47 19V21H39V19A6 6 0 0 0 27 19V27H51V55H13Z M30 41A5 5 0 1 1 34 41L35 48H29Z",
];

function sample(index: number | undefined, cols: number, rows: number) {
  const mask = document.createElement("canvas");
  mask.width = cols;
  mask.height = rows;
  const ctx = mask.getContext("2d", { willReadFrequently: true })!;
  if (index === undefined) {
    ctx.font = 'bold 50px "Roboto Variable", sans-serif';
    ctx.letterSpacing = "-1.5px";
    const title = "Exit Sentinel";
    const metrics = ctx.measureText(title);
    const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    ctx.scale((cols - 4) / metrics.width, (rows - 6) / height);
    ctx.fillText(title, 1, metrics.actualBoundingBoxAscent + 3);
  } else {
    ctx.translate((cols - 64) / 2, 0);
    ctx.fill(new Path2D(shapes[index]), "evenodd");
  }
  return ctx.getImageData(0, 0, cols, rows).data;
}

export function SignalArt({ index, paused = false }: { index?: number; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const wordmark = index === undefined;
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const cols = wordmark ? 208 : 82;
    const rows = wordmark ? 36 : 62;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let pixels = sample(index, cols, rows);
    let frame = 0, last = 0, visible = false, hover = 0;
    let x = -100, y = -100, inside = false, pulse = -1;
    const amber = index === undefined || index % 2 === 1;

    function draw(now: number) {
      frame = 0;
      if (!visible) return;
      const motion = !paused && !reduce.matches;
      if (motion && last && now - last < 32) return schedule();
      const dt = Math.min((now - last) / 1000, .05);
      last = now;
      if (motion) time.current += dt;
      const t = time.current;
      hover += (Number(inside) - hover) * (motion ? .24 : 1);
      if (pulse >= 0 && motion) pulse = pulse > 70 ? -1 : pulse + 55 * dt;
      ctx.clearRect(0, 0, cols, rows);
      ctx.fillStyle = amber ? "#ffa600" : "#fff";
      // Batch the base field and the contrasting cursor highlight separately.
      const highlight = new Path2D();
      ctx.beginPath();
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const coverage = pixels[(j * cols + i) * 4 + 3] / 255;
          const dx = i - x, dy = j - y;
          const d = hover || pulse >= 0 ? Math.sqrt(dx * dx + dy * dy) : 100;
          const focus = hover * Math.max(0, 1 - d / 18);
          const wave = pulse < 0 ? 0 : Math.max(0, 1 - Math.abs(d - pulse) / 5) * (1 - pulse / 72);
          const shift = motion ? (focus * focus * 4 + wave * 2) / (d + 1) : 0;
          const light = wordmark || !coverage ? 1 : .91 + .065 * Math.sin(j * .17 - t * 2 + i * .06);
          const r = Math.min(.495, .065 + coverage * .43 * light + .24 * (focus + wave));
          const px = i + .5 + dx * shift, py = j + .5 + dy * shift;
          const path = focus + wave > .32 ? highlight : ctx;
          path.moveTo(px + r, py);
          path.arc(px, py, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.fillStyle = amber ? "#fff" : "#ffa600";
      ctx.fill(highlight);
      if (motion && (!wordmark || Math.abs(Number(inside) - hover) > .001 || pulse >= 0)) schedule();
    }

    function schedule() {
      if (visible && !frame) frame = requestAnimationFrame(draw);
    }
    function point(e: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      x = (e.clientX - box.left) / box.width * cols;
      y = (e.clientY - box.top) / box.height * rows;
      inside = true;
      if (e.type === "pointerdown" && !reduce.matches && !paused) pulse = 0;
      schedule();
    }
    function leave() { inside = false; schedule(); }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(canvas);
    const resize = new ResizeObserver(() => {
      const scale = Math.min(3, window.devicePixelRatio);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      ctx.setTransform(canvas.width / cols, 0, 0, canvas.height / rows, 0, 0);
      last = 0;
      schedule();
    });
    resize.observe(canvas);
    if (wordmark) document.fonts.ready.then(() => {
      pixels = sample(index, cols, rows);
      schedule();
    });
    canvas.addEventListener("pointermove", point);
    canvas.addEventListener("pointerdown", point);
    canvas.addEventListener("pointerleave", leave);
    reduce.addEventListener("change", schedule);
    return () => {
      visible = false;
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointermove", point);
      canvas.removeEventListener("pointerdown", point);
      canvas.removeEventListener("pointerleave", leave);
      reduce.removeEventListener("change", schedule);
    };
  }, [index, paused, wordmark]);

  return <canvas ref={ref} className={wordmark ? "footer-wordmark" : "signal-art"} aria-hidden />;
}
