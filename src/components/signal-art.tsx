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

const tools = {
  radar: "M47 10A26 26 0 1 0 56 21L51 24A20 20 0 1 1 43 15Z M39 18A15 15 0 1 0 46 27L41 29A9 9 0 1 1 36 23Z M28 31Q28 28 33 27L53 6L58 11L37 32Q35 37 31 35Q28 34 28 31Z",
  replay: "M14 13A25 25 0 1 1 8 36H16A17 17 0 1 0 20 19L27 26H7V6Z M28 21L44 31L28 41Z",
  performance: "M7 42H17V56H7Z M27 33H37V56H27Z M47 24H57V56H47Z M4 31L22 14L31 21L43 10H36V4H56V23H50V14L32 30L22 23L9 36Z",
  token: "M28 5a22 22 0 1 0 0 44a22 22 0 1 0 0-44 M28 12a15 15 0 1 0 0 30a15 15 0 1 0 0-30 M22 18h17l-4 4H18Z M18 25h17l4 4H22Z M22 32h17l-4 4H18Z M43 46l5-6 12 12-6 6Z",
  cleanup: "M31 26L49 5q4-4 7 0l-1 4-19 21Z M10 30Q22 19 32 29L43 40Q40 51 31 56H7L17 44 4 53Q13 41 10 30Z M10 6l3 7 7 3-7 3-3 7-3-7-6-3 6-3Z M51 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z",
  alerts: "M27 11a5 5 0 0 1 10 0q13 4 13 19v5l6 8v4H8v-4l6-8v-5q0-15 13-19M24 50a8 8 0 0 0 16 0Z M3 25q0-11 9-18l3 4q-7 6-7 14Z M61 25q0-11-9-18l-3 4q7 6 7 14Z",
  activity: "M1 29H13L22 6H28L38 43L45 21H51L55 29H63V36H51L49 32L41 56H35L24 19L18 36H1Z",
  exit: "M7 6H34V13H14V49H34V56H7Z M21 27H47L37 17L42 12L61 31L42 50L37 45L47 35H21Z",
};

type Artwork = "terrain" | "wordmark" | number | keyof typeof tools;
function isTool(art: Artwork): art is keyof typeof tools {
  return typeof art === "string" && art in tools;
}

function createMask(art: Artwork, cols: number, rows: number) {
  const mask = document.createElement("canvas");
  mask.width = cols;
  mask.height = rows;
  const ctx = mask.getContext("2d", { willReadFrequently: true })!;
  const shape = isTool(art) ? new Path2D(tools[art]) : typeof art === "number" ? new Path2D(shapes[art]) : null;

  return (angle: number, source?: HTMLImageElement) => {
    ctx.clearRect(0, 0, cols, rows);
    ctx.save();
    if (source && art === "wordmark") {
      // Sample just the lettering from the shared Outpost logo.
      ctx.drawImage(source, 382, 66, 979, 246, 2, 1, cols - 4, rows - 2);
    } else if (source) {
      ctx.drawImage(source, 0, 0, cols, rows);
    } else if (shape) {
      // Project the front and the thickness of the glyph into the sample grid.
      const depth = Math.sin(angle) * 8;
      const width = Math.cos(angle);
      const scale = rows / (isTool(art) ? 74 : 62);
      for (let layer = 0; layer <= 12; layer++) {
        ctx.setTransform(scale * width, 0, 0, scale,
          cols / 2 + scale * (depth * (layer / 12 - .5) - 32 * width), (rows - scale * 62) / 2);
        ctx.fillStyle = layer === 12 ? "#161616" : "#555";
        ctx.fill(shape, "evenodd");
      }
    }
    ctx.restore();
    return ctx.getImageData(0, 0, cols, rows).data;
  };
}

// Blend in seconds so that a high-refresh screen and a slower phone agree.
function ease(current: number, target: number, dt: number) {
  const rate = target > current ? 30 : 6;
  const next = target + (current - target) * Math.exp(-rate * dt);
  return Math.abs(next - target) < .02 ? target : next;
}

function animate(canvas: HTMLCanvasElement, art: Artwork, paused: boolean) {
  const ctx = canvas.getContext("2d")!;
  const landscape = art === "terrain";
  const symbol = typeof art === "number" || isTool(art);
  const surface = landscape ? canvas.parentElement! : canvas;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const source = landscape || art === "wordmark" ? new Image() : undefined;
  let visible = false, disposed = false, ready = false, frame = 0, last = 0;
  let cols = 0, rows = 0, pitch = 0, left = 0, top = 0;
  let sample: ReturnType<typeof createMask>;
  let sizes = new Float32Array(), base = new Float32Array();
  // Repaint only the active trail after the mountains have settled.
  let dirty = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const palette = Array.from({ length: 48 }, (_, i) => {
    const density = i / 32;
    const red = 255 - Math.max(0, density - .85) * 315;
    return `rgb(${red | 0} ${Math.max(22, 222 - density * 162) | 0} ${Math.max(0, 180 - density * 212) | 0})`;
  });
  let tones = new Uint8Array();
  let releaseTimer = 0;
  let pointerX = -Infinity, pointerY = -Infinity;
  let elapsed = 0, rotation = 0, lastAngle = NaN, first = true;

  function schedule() {
    if (visible && ready && !frame && !disposed) frame = requestAnimationFrame(draw);
  }

  function updateSource(angle: number) {
    const pixels = sample(angle, source);
    for (let i = 0; i < base.length; i++) {
      const shade = pixels[4 * i];
      if (landscape) {
        const density = shade / 170;
        base[i] = Math.sqrt(density) * pitch * .56;
        tones[i] = Math.min(palette.length - 1, Math.round(density * 32));
      } else {
        const strength = pixels[4 * i + 3] / 255 * (1 - shade / 255);
        base[i] = pitch * (.05 + strength * .45);
      }
    }
    lastAngle = angle;
  }

  function resize() {
    if (disposed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (source) {
      const url = art === "wordmark" ? "/brand/outpost.svg" : window.innerWidth <= 760 ? "/small-height.png" : "/range-height.png";
      if (source.getAttribute("src") !== url) {
        ready = false;
        source.src = url;
        return;
      }
      if (!source.complete || !source.naturalWidth) return;
    }
    const scale = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    pitch = landscape ? Math.min(8, Math.max(4, w / 200)) : symbol ? Math.min(10, h / 50) : w / 208;
    cols = Math.ceil(w / pitch);
    rows = Math.ceil(h / pitch);
    left = (w - (cols - 1) * pitch) / 2;
    top = (h - (rows - 1) * pitch) / 2;
    sample = createMask(art, cols, rows);
    sizes = new Float32Array(cols * rows);
    base = new Float32Array(cols * rows);
    tones = new Uint8Array(cols * rows);
    updateSource(0);
    first = true;
    ready = true;
    schedule();
  }

  function draw(now: number) {
    frame = 0;
    if (!ready || !visible) return;
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const motion = !paused && !reduced.matches;
    const hovered = Number.isFinite(pointerX);
    elapsed += dt;
    // Finish the turn on exit, leaving the glyph facing forward.
    if (symbol && motion && (hovered || rotation > 0)) {
      rotation = (rotation + dt / 2.5) % 1;
      if (!hovered && (rotation < .05 || rotation > .95)) rotation = 0;
      const progress = Math.max(0, Math.min(1, (rotation - .04) / .91));
      const angle = Math.PI * (1 - Math.cos(progress * Math.PI));
      if (Math.abs(angle - lastAngle) > .001) updateSource(angle);
    } else if (!motion && lastAngle) updateSource(0);

    const reveal = motion && (landscape ? elapsed < 1.65 : isTool(art) && elapsed < .7);
    let changing = false;
    const paths: Path2D[] = [];
    let x0 = 0, y0 = 0, x1 = cols, y1 = rows;
    if (landscape && !first && !reveal) {
      const margin = pitch * 2;
      const minX = Math.floor(Math.min(dirty.x0, hovered ? pointerX - 50 : Infinity) - margin);
      const minY = Math.floor(Math.min(dirty.y0, hovered ? pointerY - 50 : Infinity) - margin);
      const maxX = Math.ceil(Math.max(dirty.x1, pointerX + 50) + margin);
      const maxY = Math.ceil(Math.max(dirty.y1, pointerY + 50) + margin);
      if (maxX < 0 || maxY < 0 || minX >= cols * pitch || minY >= rows * pitch) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(minX, minY, maxX - minX, maxY - minY);
      ctx.clip();
      x0 = Math.max(0, Math.floor(minX / pitch) - 2);
      y0 = Math.max(0, Math.floor(minY / pitch) - 2);
      x1 = Math.min(cols, Math.ceil(maxX / pitch) + 2);
      y1 = Math.min(rows, Math.ceil(maxY / pitch) + 2);
    }
    dirty = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!landscape) {
      ctx.fillStyle = isTool(art) ? "#ff621b" : art === "wordmark" || (typeof art === "number" && art % 2) ? "#ffa600" : "#fff";
      ctx.beginPath();
    }
    for (let row = y0; row < y1; row++) {
      const y = top + row * pitch;
      const dy = y - pointerY;
      for (let col = x0, i = row * cols + x0; col < x1; col++, i++) {
        if (!base[i]) continue;
        const x = left + col * pitch;
        const dx = x - pointerX;
        const proximity = Math.max(0, 1 - (dx * dx + dy * dy) / 2500);
        let target = base[i] * (1 + 1.2 * proximity);
        if (reveal && !landscape) {
          const distance = Math.hypot(col - cols / 2, row - rows / 2);
          target *= Math.min(1, Math.max(0, (elapsed - distance / rows * .55) / .25));
        } else if (reveal) {
          const phase = elapsed - .85 * (1 - row / rows) - .15 * Math.cos(col * .055);
          target *= Math.min(1, Math.max(0, phase / .6));
        }
        const radius = first || !motion ? target : ease(sizes[i], target, dt);
        changing ||= radius !== target;
        sizes[i] = radius;
        if (landscape && radius !== base[i]) {
          dirty.x0 = Math.min(dirty.x0, x);
          dirty.y0 = Math.min(dirty.y0, y);
          dirty.x1 = Math.max(dirty.x1, x);
          dirty.y1 = Math.max(dirty.y1, y);
        }
        if (radius < .35) continue;
        const path = landscape ? (paths[tones[i]] ??= new Path2D()) : ctx;
        path.moveTo(x + radius, y);
        path.arc(x, y, radius, 0, Math.PI * 2);
      }
    }
    if (landscape) {
      paths.forEach((path, tone) => {
        ctx.fillStyle = palette[tone];
        ctx.fill(path);
      });
      if (!first && !reveal) ctx.restore();
    } else ctx.fill();
    const firstFrame = first;
    first = false;
    if (canvas.dataset.fallback) delete canvas.dataset.fallback;
    if (motion && (changing || reveal || (symbol && (hovered || rotation > 0)))) schedule();
    else if (landscape && !firstFrame && !hovered) {
      // Restore the full grid once after clipped redraws to clear edge antialiasing.
      first = true;
      schedule();
    } else last = 0;
  }

  function point(event: PointerEvent) {
    if (paused || reduced.matches) return;
    window.clearTimeout(releaseTimer);
    const bounds = canvas.getBoundingClientRect();
    pointerX = event.clientX - bounds.left;
    pointerY = event.clientY - bounds.top;
    schedule();
  }
  function leave() {
    pointerX = pointerY = -Infinity;
    schedule();
  }
  function release(event: PointerEvent) {
    // A tap may begin and end between frames. Give its dots time to expand.
    if (event.pointerType === "touch") releaseTimer = window.setTimeout(leave, 180);
    else leave();
  }
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) last = 0;
    schedule();
  });
  const size = new ResizeObserver(resize);
  if (source) {
    source.onload = resize;
    source.onerror = () => { canvas.dataset.fallback = "true"; };
  }
  size.observe(canvas);
  viewport.observe(canvas);
  surface.addEventListener("pointermove", point);
  surface.addEventListener("pointerdown", point);
  surface.addEventListener("pointerleave", release);
  surface.addEventListener("pointercancel", leave);
  reduced.addEventListener("change", leave);
  window.addEventListener("scroll", leave, { passive: true });
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    window.clearTimeout(releaseTimer);
    viewport.disconnect();
    size.disconnect();
    surface.removeEventListener("pointermove", point);
    surface.removeEventListener("pointerdown", point);
    surface.removeEventListener("pointerleave", release);
    surface.removeEventListener("pointercancel", leave);
    reduced.removeEventListener("change", leave);
    window.removeEventListener("scroll", leave);
  };
}

export function SignalArt({ index, paused = false }: { index?: Artwork; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const art = index ?? "wordmark";
  useEffect(() => animate(ref.current!, art, paused), [art, paused]);
  const name = isTool(art) ? "tool-art" : art === "terrain" ? "mountain-art" : art === "wordmark" ? "footer-wordmark" : "signal-art";
  return <canvas ref={ref} className={name} aria-hidden />;
}
