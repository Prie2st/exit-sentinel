"use client";

import { useEffect, useRef } from "react";
import history from "@/app/replay/history.json";

export type Scene =
  | "radar"
  | "exit"
  | "replay"
  | "forensics"
  | "policy"
  | "performance"
  | "report";
const closes = history[0].days.map((day) => day.close);
const peak = Math.max(...closes);
const orange = "#ff621b",
  cream = "#fff6ea";

// Draw at one pixel per dot. The alpha of each sample sets its target radius.
function paint(
  c: CanvasRenderingContext2D,
  scene: Scene,
  t: number,
  pointer: number | null,
) {
  c.clearRect(0, 0, 96, 60);
  c.lineJoin = "round";
  c.lineCap = "round";
  function line(color: string, width: number, ...points: number[]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }
  function circle(x: number, y: number, r: number, color: string, width = 0) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    if (width) {
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    } else {
      c.fillStyle = color;
      c.fill();
    }
  }
  function bar(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  switch (scene) {
    case "radar": {
      const angle = t * 1.15 - 0.85;
      for (const r of [8, 16, 24]) circle(48, 30, r, orange, 1.45);
      line("#ff621b88", 1, 18, 30, 78, 30);
      line("#ff621b88", 1, 48, 3, 48, 57);
      for (let i = 0; i < 25; i++) {
        c.globalAlpha = (i + 1) / 30;
        const a = angle + (i - 24) * 0.05;
        line(orange, 1.4, 48, 30, 48 + 24 * Math.cos(a), 30 + 24 * Math.sin(a));
      }
      c.globalAlpha = 1;
      line(
        cream,
        1.7,
        48,
        30,
        48 + 24 * Math.cos(angle),
        30 + 24 * Math.sin(angle),
      );
      for (const [x, y] of [
        [34, 22],
        [54, 41],
        [64, 19],
        [48, 30],
      ]) {
        circle(x, y, 2.6 + 0.6 * Math.sin(t * 3 + x), cream);
      }
      break;
    }
    case "exit": {
      const shift = 3 * Math.sin(t * 2);
      circle(35, 30, 20, orange, 4);
      for (let i = -1; i <= 1; i++) {
        const y = 30 + i * 6;
        line(cream, 3.8, 27, y + 1, 43, y + 1);
      }
      c.clearRect(48, 19, 12, 22);
      line(cream, 4, 49 + shift, 30, 79 + shift, 30);
      line(orange, 5, 69 + shift, 20, 79 + shift, 30, 69 + shift, 40);
      break;
    }
    case "replay": {
      const cursor = 9 + 78 * (pointer ?? 0.5 + 0.48 * Math.sin(t * 0.8));
      const path: number[] = [];
      closes.forEach((v, i) => {
        const x = 9 + (i * 78) / (closes.length - 1),
          y = 49 - (40 * v) / peak;
        bar(x - 1, y, 2, 53 - y, x <= cursor ? "#ff621ba0" : "#ffffff4a");
        path.push(x, y);
      });
      line(orange, 2, ...path);
      line(cream, 1.2, cursor, 6, cursor, 54);
      const k = Math.round(((cursor - 9) / 78) * (closes.length - 1));
      circle(path[2 * k], path[2 * k + 1], 3, cream);
      break;
    }
    case "forensics": {
      const nodes = [
        [17, 26],
        [31, 11],
        [72, 13],
        [81, 37],
        [56, 50],
        [25, 46],
      ];
      nodes.forEach(([x, y], i) => {
        const u = (t * 0.33 + i * 0.23) % 1;
        line(orange, 1.25, 48, 28, x, y);
        circle(48 + (x - 48) * u, 28 + (y - 28) * u, 1.6, cream);
        circle(x, y, 4.2 + 0.7 * Math.sin(t * 2 + i), cream);
      });
      circle(48, 28, 8, orange);
      circle(48, 28, 3, cream);
      break;
    }
    case "policy":
      for (let i = 0; i < 3; i++) {
        const y = 14 + i * 16,
          x = 48 + 20 * Math.sin(t * 1.3 + 2 * i);
        line(cream, 2.7, 18, y, 78, y);
        line(orange, 2.7, 18, y, x, y);
        circle(x, y, 6, orange);
        circle(x, y, 2.6, cream);
      }
      break;
    case "performance":
      for (let i = 0; i < 9; i++) {
        const h =
          [9, 16, 13, 25, 19, 32, 29, 40, 44][i] + 3 * Math.sin(t * 2 - i);
        bar(13 + i * 8, 53 - h, 6, h, i < 6 ? orange : cream);
      }
      break;
    case "report": {
      line(cream, 3, 39, 54, 29, 54, 29, 6, 56, 6, 67, 17, 67, 28);
      line(cream, 2, 55, 7, 55, 18, 66, 18);
      for (let i = 0; i < 3; i++)
        bar(36, 22 + i * 7, 18 + 4 * Math.sin(t * 2 - i), 3, orange);
      const x = 55 + 2 * Math.sin(t * 2);
      line(orange, 4, x - 8, 51, x + 16, 32);
      line(orange, 4, x + 4, 32, x + 16, 32, x + 16, 44);
    }
  }
}

export function FeatureArt({
  scene,
  paused,
}: {
  scene: Scene;
  paused: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ scene, paused });
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    state.current = { scene, paused };
    wake.current();
  }, [scene, paused]);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const mask = document.createElement("canvas");
    mask.width = 96;
    mask.height = 60;
    const source = mask.getContext("2d", { willReadFrequently: true })!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const sizes = new Float32Array(96 * 60);
    const white = new Uint8Array(sizes.length);
    let x = -100,
      y = -100,
      time = 0,
      last = 0,
      frame = 0,
      visible = false;
    function schedule() {
      if (visible && !frame) frame = requestAnimationFrame(draw);
    }
    function draw(now: number) {
      frame = 0;
      const { scene, paused } = state.current;
      const moving = !paused && !reduced.matches;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (moving) time += dt;
      const hover = moving && x >= 0;
      paint(
        source,
        scene,
        time,
        hover ? Math.max(0, Math.min(1, (x - 9) / 78)) : null,
      );
      const pixels = source.getImageData(0, 0, 96, 60).data;
      ctx.setTransform(canvas.width / 96, 0, 0, canvas.height / 60, 0, 0);
      ctx.clearRect(0, 0, 96, 60);
      const paths = [new Path2D(), new Path2D()];
      for (let i = 0; i < sizes.length; i++) {
        const a = pixels[i * 4 + 3] / 255,
          px = (i % 96) + 0.5,
          py = Math.floor(i / 96) + 0.5;
        const near = hover
          ? Math.max(0, 1 - ((px - x) ** 2 + (py - y) ** 2) / 110)
          : 0;
        const target = 0.105 + 0.36 * a + 0.33 * near;
        const rate = target > sizes[i] ? 32 : 10;
        const radius = moving
          ? target + (sizes[i] - target) * Math.exp(-rate * dt)
          : target;
        sizes[i] = radius;
        if (a > 0.05) white[i] = Number(pixels[i * 4 + 1] > 165);
        if (radius < 0.137) continue;
        const path = paths[white[i]];
        path.moveTo(px + radius, py);
        path.arc(px, py, radius, 0, 2 * Math.PI);
      }
      paths.forEach((path, i) => {
        ctx.fillStyle = [orange, cream][i];
        ctx.fill(path);
      });
      if (moving) schedule();
      else last = 0;
    }
    const resize = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      schedule();
    });
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
      if (visible) schedule();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    function point(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      x = ((e.clientX - rect.left) * 96) / rect.width;
      y = ((e.clientY - rect.top) * 60) / rect.height;
    }
    function leave() {
      x = y = -100;
    }
    wake.current = schedule;
    viewport.observe(canvas);
    resize.observe(canvas);
    reduced.addEventListener("change", schedule);
    canvas.addEventListener("pointermove", point);
    canvas.addEventListener("pointerdown", point);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("pointercancel", leave);
    return () => {
      cancelAnimationFrame(frame);
      viewport.disconnect();
      resize.disconnect();
      reduced.removeEventListener("change", schedule);
      canvas.removeEventListener("pointermove", point);
      canvas.removeEventListener("pointerdown", point);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointercancel", leave);
    };
  }, []);
  return <canvas className="feature-art" ref={ref} aria-hidden />;
}
