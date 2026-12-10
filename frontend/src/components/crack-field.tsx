"use client";

import { useEffect, useRef } from "react";

/*
 * A wireframe wall surface laid back in perspective, filling its parent and running off every edge.
 * It moves through four effects on its own: a crack that opens and closes, a rolling wave, a slow
 * twist, and a fluted column. Everything moves slowly: the view tilts gently toward the cursor and
 * a soft dip in the surface drifts after it, both eased so fast mouse movement never jolts the
 * grid. A click glides to the next effect. Lines fade where an element marked [data-mesh-quiet]
 * sits, so text stays readable. Plain 2D canvas, no libraries.
 */

const U = 120; // vertices along the wall
const V = 92; // vertices up the wall
const XR = 2.7; // half-width of the surface, in surface units
const YR = 2.75; // half-height: tall enough that the far edge stays off screen
const SHADES = 12;
const MAX_ALPHA = 0.62;
const HOLD_MS = 9000; // time on each effect
const MORPH_MS = 3200; // time to blend into the next
const SPEED = 0.55; // slows every effect's own motion

type Effect = (x: number, y: number, t: number, out: Float32Array, k: number) => void;

const crackLine = (x: number) =>
  0.34 * Math.sin(x * 0.9 + 0.5) +
  0.13 * Math.sin(x * 2.4 + 1.1) +
  0.05 * Math.sin(x * 6.3) +
  0.03 * Math.sin(x * 11.7 + 2) +
  0.008 * Math.sin(x * 21.3 + 0.7); // a little jaggedness, so it reads as a crack, not a wave

const EFFECTS: Effect[] = [
  // Crack: a groove across the wall that slowly opens and closes
  (x, y, t, out, k) => {
    const open = 1 + 0.18 * Math.sin(t * 0.55);
    const d = (y - crackLine(x)) / (0.3 * open);
    const depth = 0.14 * open * (0.55 + 0.45 * Math.cos(x * 0.45));
    out[k] = x;
    out[k + 1] = y;
    out[k + 2] =
      -depth * Math.exp(-d * d) +
      0.05 * Math.sin(x * 1.3 + t * 0.5) * Math.cos(y * 1.1 - t * 0.35) +
      0.025 * Math.sin((x + y) * 2.1 - t * 0.8);
  },
  // Wave: the whole wall rolls, like ground settling under it
  (x, y, t, out, k) => {
    out[k] = x;
    out[k + 1] = y;
    out[k + 2] = 0.28 * Math.sin(x * 1.7 - t * 1.2) * (0.7 + 0.3 * Math.cos(y * 0.9)) + 0.08 * Math.sin(y * 2.3 + x * 0.6 + t * 0.8);
  },
  // Twist: the wall turns along its length, a Möbius-like band
  (x, y, t, out, k) => {
    const a = 1.05 * Math.sin(x * 0.75 - t * 0.3);
    out[k] = x;
    out[k + 1] = y;
    out[k + 2] = y * Math.sin(a) * 0.4 + 0.03 * Math.sin(x * 2 + t);
  },
  // Column: the wall bulges out like a column face, with flutes running up it
  (x, y, t, out, k) => {
    out[k] = x;
    out[k + 1] = y;
    out[k + 2] = (-0.55 - 0.06 * Math.abs(Math.sin(x * 3.4 - t * 0.25))) * Math.exp(-y * y * 0.4) + 0.05 * Math.sin(x * 1.2 - t * 0.6);
  },
];

const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

export function CrackField({ className = "" }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const next = useRef(0); // bumped by a click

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
    const flat = new Float32Array(n * 3); // where each vertex would be on a flat wall, for density
    const quiet = new Float32Array(n); // 1 = full strength, lower near text
    const tmp = new Float32Array(3);
    const buckets: number[][] = Array.from({ length: SHADES }, () => []);
    const gx = (i: number) => (i / (U - 1)) * 2 * XR - XR;
    const gy = (j: number) => (j / (V - 1)) * 2 * YR - YR;

    // Which effect is showing, and how far the blend from the previous one has got.
    let cur = 0, prev = 0, switchedAt = -Infinity, mix = 1;
    const shapeAt = (x: number, y: number, t: number, out: Float32Array, k: number) => {
      EFFECTS[cur](x, y, t, out, k);
      if (mix >= 1) return;
      EFFECTS[prev](x, y, t, tmp, 0);
      for (let a = 0; a < 3; a++) out[k + a] = tmp[a] + (out[k + a] - tmp[a]) * mix;
    };

    // Starts as a flat wall; the crack opens up on load.
    for (let j = 0; j < V; j++)
      for (let i = 0; i < U; i++) {
        const k = (j * U + i) * 3;
        EFFECTS[0](gx(i), gy(j), 0, pos, k);
        if (!reduced) pos[k + 2] = 0;
        scr[k] = scr[k + 1] = -9999;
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

    // Pointer: the tilt follows it across the window, and a soft dip trails it on the canvas.
    // tx/ty and cx/cy are where it is; x/y and px/py are eased copies that glide after it.
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, cx: -9999, cy: -9999, px: -9999, py: -9999, on: false, s: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      const box = el.getBoundingClientRect();
      pointer.cx = e.clientX - box.left;
      pointer.cy = e.clientY - box.top;
      pointer.on = e.pointerType === "mouse" || e.pointerType === "pen";
      if (pointer.px < -9000) {
        pointer.px = pointer.cx;
        pointer.py = pointer.cy;
      }
    };
    const onLeave = (e: MouseEvent) => {
      if (e.relatedTarget) return; // still inside the page
      pointer.on = false;
      pointer.tx = pointer.ty = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseout", onLeave);

    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) kick();
    });
    io.observe(wrap);

    let raf = 0;
    let lastNext = 0;
    const t0 = performance.now();
    let nextAt = t0 + HOLD_MS;
    function kick() {
      if (!raf) raf = requestAnimationFrame(frame);
    }
    const advance = (now: number) => {
      prev = cur;
      cur = (cur + 1) % EFFECTS.length;
      switchedAt = now;
      nextAt = now + HOLD_MS + MORPH_MS;
    };

    function frame(now: number) {
      raf = 0;
      const t = reduced ? 0 : ((now - t0) / 1000) * SPEED;
      if (!reduced && (next.current !== lastNext || now >= nextAt)) {
        lastNext = next.current;
        advance(now);
      }
      mix = ease(Math.min(1, (now - switchedAt) / MORPH_MS));

      pointer.x += (pointer.tx - pointer.x) * 0.018;
      pointer.y += (pointer.ty - pointer.y) * 0.018;
      pointer.px += (pointer.cx - pointer.px) * 0.035;
      pointer.py += (pointer.cy - pointer.py) * 0.035;
      pointer.s += ((pointer.on && !reduced ? 1 : 0) - pointer.s) * 0.02;

      const phone = w < 640;
      const ry = (reduced ? 0 : Math.sin(t * 0.12) * 0.07) + pointer.x * 0.06;
      const rx = (phone ? -0.78 : -0.86) + pointer.y * 0.035;
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      const scale = phone ? Math.max(w * 0.34, h * 0.5) : Math.max(w * 0.5, h * 0.75);
      const ox = w / 2, oy = h * (phone ? 0.3 : 0.3); // the shape sits above the text
      const cam = 4.6;
      const reach = phone ? 160 : 300; // radius of the dip, px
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
          const d = Math.min(1, Math.hypot(dx, dy) / (phone ? 90 : 140));
          q = Math.min(q, d * d * (3 - 2 * d));
        }
        return q;
      };

      for (let j = 0; j < V; j++)
        for (let i = 0; i < U; i++) {
          const v = j * U + i, k = v * 3;
          shapeAt(gx(i), gy(j), t, tgt, k);
          // A wide, shallow dip under the eased cursor position, so it drifts rather than snaps.
          if (pointer.s > 0.01) {
            const d = Math.hypot(scr[k] - pointer.px, scr[k + 1] - pointer.py);
            if (d < reach) {
              const u = 1 - d / reach;
              tgt[k + 2] += 0.1 * u * u * (3 - 2 * u) * pointer.s;
            }
          }
          for (let a = 0; a < 3; a++) {
            if (reduced) pos[k + a] = tgt[k + a];
            else {
              vel[k + a] = (vel[k + a] + (tgt[k + a] - pos[k + a]) * 0.03) * 0.8; // damped: settles without bounce
              pos[k + a] += vel[k + a];
            }
          }
          project(pos[k], pos[k + 1], pos[k + 2], scr, k);
          project(gx(i), gy(j), 0, flat, k);
          quiet[v] = calm(scr[k], scr[k + 1]);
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
        // Where the surface turns away, lines bunch up into a dark band; fade them by how squashed they are.
        const r = Math.hypot(scr[b] - scr[a], scr[b + 1] - scr[a + 1]) / (Math.hypot(flat[b] - flat[a], flat[b + 1] - flat[a + 1]) || 1);
        const dens = Math.min(1, Math.max(0, (r - 0.35) / 0.5));
        const alpha = Math.min(MAX_ALPHA, depthA * q * dens);
        buckets[Math.min(SHADES - 1, Math.floor((alpha / MAX_ALPHA) * SHADES))].push(a, b);
      };
      for (let j = 0; j < V; j++) for (let i = 0; i < U - 1; i++) seg(j * U + i, j * U + i + 1);
      for (let i = 0; i < U; i++) for (let j = 0; j < V - 1; j++) seg(j * U + i, (j + 1) * U + i);

      ctx!.lineWidth = phone ? 1 : 1.15;
      buckets.forEach((list, s) => {
        if (!list.length) return;
        ctx!.strokeStyle = `rgba(109, 61, 242, ${(((s + 0.5) / SHADES) * MAX_ALPHA).toFixed(3)})`;
        ctx!.beginPath();
        for (let m = 0; m < list.length; m += 2) {
          ctx!.moveTo(scr[list[m]], scr[list[m] + 1]);
          ctx!.lineTo(scr[list[m + 1]], scr[list[m + 1] + 1]);
        }
        ctx!.stroke();
      });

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
      document.removeEventListener("mouseout", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvas}
        className={`absolute inset-0 touch-pan-y ${className}`}
        onClick={() => (next.current += 1)}
        aria-hidden="true"
      />
    </>
  );
}
