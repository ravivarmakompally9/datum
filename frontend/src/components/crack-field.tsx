"use client";

import { useEffect, useRef } from "react";

/*
 * A wireframe wall surface laid back in perspective, filling its parent and running off every edge.
 * One crack runs across it and slowly opens and closes; the surface ripples a little. Lines fade where
 * an element marked [data-mesh-quiet] sits, so text on top stays readable. A click shakes the surface.
 * Plain 2D canvas, no libraries.
 */

const U = 120; // vertices along the wall
const V = 72; // vertices up the wall
const XR = 2.7; // half-width of the surface, in surface units
const YR = 2.1; // half-height
const SHADES = 10;

const crackLine = (x: number) =>
  0.34 * Math.sin(x * 0.9 + 0.5) +
  0.13 * Math.sin(x * 2.4 + 1.1) +
  0.05 * Math.sin(x * 6.3) +
  0.03 * Math.sin(x * 11.7 + 2) +
  0.016 * Math.sin(x * 21.3 + 0.7); // fine jaggedness, so it reads as a crack, not a wave

function surface(x: number, y: number, t: number, out: Float32Array, k: number) {
  const open = 1 + 0.18 * Math.sin(t * 0.55); // the crack breathes
  const d = (y - crackLine(x)) / (0.085 * open);
  const depth = 0.17 * open * (0.55 + 0.45 * Math.cos(x * 0.45));
  out[k] = x;
  out[k + 1] = y;
  out[k + 2] =
    -depth * Math.exp(-d * d) +
    0.05 * Math.sin(x * 1.3 + t * 0.5) * Math.cos(y * 1.1 - t * 0.35) +
    0.025 * Math.sin((x + y) * 2.1 - t * 0.8);
}

export function CrackField({ className = "" }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const burst = useRef(0);

  useEffect(() => {
    const el = canvas.current;
    const wrap = el?.parentElement;
    if (!el || !wrap) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const n = U * V;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const tgt = new Float32Array(n * 3);
    const scr = new Float32Array(n * 3); // screen x, y and depth
    const quiet = new Float32Array(n); // 1 = full strength, lower near text
    const crack = new Float32Array(U * 3); // the crack centre line, on screen
    const cpt = new Float32Array(3);
    const buckets: number[][] = Array.from({ length: SHADES }, () => []);
    const gx = (i: number) => (i / (U - 1)) * 2 * XR - XR;
    const gy = (j: number) => (j / (V - 1)) * 2 * YR - YR;

    // Starts as a flat wall; the crack opens up on load.
    for (let j = 0; j < V; j++)
      for (let i = 0; i < U; i++) {
        const k = (j * U + i) * 3;
        surface(gx(i), gy(j), 0, pos, k);
        if (!reduced) pos[k + 2] = 0;
      }

    let w = 0, h = 0, dpr = 1;
    let rects: DOMRect[] = [];
    const measure = () => {
      const box = el.getBoundingClientRect();
      rects = [...document.querySelectorAll("[data-mesh-quiet]")].map((q) => {
        const r = q.getBoundingClientRect();
        return new DOMRect(r.left - box.left, r.top - box.top, r.width, r.height);
      });
    };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      measure();
      kick();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const late = setTimeout(measure, 600); // after web fonts settle the text block

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) kick();
    });
    io.observe(wrap);

    let raf = 0;
    let lastBurst = 0;
    const t0 = performance.now();
    function kick() {
      if (!raf) raf = requestAnimationFrame(frame);
    }

    function frame(now: number) {
      raf = 0;
      const t = reduced ? 0 : (now - t0) / 1000;
      if (burst.current !== lastBurst) {
        lastBurst = burst.current;
        for (let k = 2; k < n * 3; k += 3) vel[k] += (Math.random() - 0.5) * 0.22; // a shake, in depth only
      }
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;

      const phone = w < 640;
      const ry = (reduced ? 0 : Math.sin(t * 0.12) * 0.07) + pointer.x * 0.06;
      const rx = (phone ? -0.78 : -0.96) + pointer.y * 0.04;
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      const scale = Math.max(w * 0.34, h * 0.5);
      const ox = w / 2, oy = h * (phone ? 0.3 : 0.5); // on phones the crack sits above the text
      const cam = 4.6;
      const project = (x: number, y: number, z: number, out: Float32Array, k: number) => {
        const x1 = x * cy - z * sy;
        const z1 = x * sy + z * cy;
        const y1 = y * cx - z1 * sx;
        const z2 = y * sx + z1 * cx;
        const f = cam / (cam + z2);
        out[k] = ox + x1 * scale * f;
        out[k + 1] = oy + y1 * scale * f;
        out[k + 2] = z2;
      };
      const calm = (px: number, py: number) => {
        let q = 1;
        for (const r of rects) {
          const dx = Math.max(r.left - px, 0, px - r.right);
          const dy = Math.max(r.top - py, 0, py - r.bottom);
          const d = Math.min(1, Math.hypot(dx, dy) / 110);
          q = Math.min(q, 0.16 + 0.84 * d * d * (3 - 2 * d));
        }
        return q;
      };

      for (let j = 0; j < V; j++)
        for (let i = 0; i < U; i++) {
          const v = j * U + i, k = v * 3;
          surface(gx(i), gy(j), t, tgt, k);
          for (let a = 0; a < 3; a++) {
            if (reduced) pos[k + a] = tgt[k + a];
            else {
              vel[k + a] = (vel[k + a] + (tgt[k + a] - pos[k + a]) * 0.04) * 0.88;
              pos[k + a] += vel[k + a];
            }
          }
          project(pos[k], pos[k + 1], pos[k + 2], scr, k);
          quiet[v] = calm(scr[k], scr[k + 1]);
        }

      // The crack's centre line: the true groove bottom, moved with the nearest vertex when scattered.
      for (let i = 0; i < U; i++) {
        const x = gx(i), y = crackLine(x);
        surface(x, y, t, cpt, 0);
        const j = Math.max(0, Math.min(V - 1, Math.round(((y + YR) / (2 * YR)) * (V - 1))));
        const k = (j * U + i) * 3;
        project(x + pos[k] - tgt[k], y + pos[k + 1] - tgt[k + 1], cpt[2] + pos[k + 2] - tgt[k + 2], crack, i * 3);
      }

      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      for (const b of buckets) b.length = 0;
      const off = (k: number, s: Float32Array = scr) => s[k] < -40 || s[k] > w + 40 || s[k + 1] < -40 || s[k + 1] > h + 40;
      const seg = (va: number, vb: number) => {
        const a = va * 3, b = vb * 3;
        if (off(a) && off(b)) return;
        const q = Math.min(quiet[va], quiet[vb]);
        const depthA = Math.max(0.06, Math.min(0.42, 0.3 - ((scr[a + 2] + scr[b + 2]) / 2) * 0.1));
        const alpha = depthA * q;
        buckets[Math.min(SHADES - 1, Math.floor((alpha / 0.42) * SHADES))].push(a, b);
      };
      for (let j = 0; j < V; j++) for (let i = 0; i < U - 1; i++) seg(j * U + i, j * U + i + 1);
      for (let i = 0; i < U; i++) for (let j = 0; j < V - 1; j++) seg(j * U + i, (j + 1) * U + i);

      ctx!.lineWidth = 1;
      buckets.forEach((list, s) => {
        if (!list.length) return;
        ctx!.strokeStyle = `rgba(109, 61, 242, ${(((s + 0.5) / SHADES) * 0.42).toFixed(3)})`;
        ctx!.beginPath();
        for (let m = 0; m < list.length; m += 2) {
          ctx!.moveTo(scr[list[m]], scr[list[m] + 1]);
          ctx!.lineTo(scr[list[m + 1]], scr[list[m + 1] + 1]);
        }
        ctx!.stroke();
      });
      ctx!.lineWidth = 2.2;
      ctx!.lineCap = "round";
      for (let i = 0; i < U - 1; i++) {
        const a = i * 3, b = a + 3;
        if (off(a, crack) && off(b, crack)) continue;
        const q = Math.min(calm(crack[a], crack[a + 1]), calm(crack[b], crack[b + 1]));
        ctx!.strokeStyle = `rgba(84, 38, 217, ${(0.9 * q).toFixed(3)})`;
        ctx!.beginPath();
        ctx!.moveTo(crack[a], crack[a + 1]);
        ctx!.lineTo(crack[b], crack[b + 1]);
        ctx!.stroke();
      }

      if (visible && !document.hidden && !reduced) kick();
    }
    const onVis = () => {
      if (!document.hidden) kick();
    };
    document.addEventListener("visibilitychange", onVis);
    kick();

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(late);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      className={`absolute inset-0 touch-pan-y ${className}`}
      onClick={() => (burst.current += 1)}
      aria-hidden="true"
    />
  );
}
