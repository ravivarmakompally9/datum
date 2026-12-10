"use client";

import { useEffect, useRef } from "react";

/*
 * A wireframe wall surface laid back in perspective, filling its parent and running off every edge.
 * It moves through four effects on its own: a crack that opens and closes, a rolling wave, a slow
 * twist, and a fluted column. The cursor presses into the grid, lights it and leaves ripples; a click moves to the next
 * effect with a shake. Lines fade where an element marked [data-mesh-quiet] sits, so text stays
 * readable. Plain 2D canvas, no libraries.
 */

const U = 120; // vertices along the wall
const V = 92; // vertices up the wall
const XR = 2.7; // half-width of the surface, in surface units
const YR = 2.75; // half-height: tall enough that the far edge stays off screen
const SHADES = 12;
const MAX_ALPHA = 0.62;
const HOLD_MS = 6500; // time on each effect
const MORPH_MS = 1700; // time to blend into the next

type Effect = (x: number, y: number, t: number, out: Float32Array, k: number) => void;

const crackLine = (x: number) =>
  0.34 * Math.sin(x * 0.9 + 0.5) +
  0.13 * Math.sin(x * 2.4 + 1.1) +
  0.05 * Math.sin(x * 6.3) +
  0.03 * Math.sin(x * 11.7 + 2) +
  0.016 * Math.sin(x * 21.3 + 0.7); // fine jaggedness, so it reads as a crack, not a wave

const EFFECTS: Effect[] = [
  // Crack: a groove across the wall that slowly opens and closes
  (x, y, t, out, k) => {
    const open = 1 + 0.18 * Math.sin(t * 0.55);
    const d = (y - crackLine(x)) / (0.085 * open);
    const depth = 0.17 * open * (0.55 + 0.45 * Math.cos(x * 0.45));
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
    out[k + 2] = 0.3 * Math.sin(x * 1.7 - t * 1.2) * (0.7 + 0.3 * Math.cos(y * 0.9)) + 0.08 * Math.sin(y * 2.3 + x * 0.6 + t * 0.8);
  },
  // Twist: the wall turns along its length, a Möbius-like band
  (x, y, t, out, k) => {
    const a = 1.05 * Math.sin(x * 0.75 - t * 0.3);
    out[k] = x;
    out[k + 1] = y;
    out[k + 2] = y * Math.sin(a) * 0.5 + 0.03 * Math.sin(x * 2 + t);
  },
  // Column: the wall bulges out like a column face, with flutes running up it
  (x, y, t, out, k) => {
    out[k] = x;
    out[k + 1] = y;
    out[k + 2] = (-0.62 - 0.1 * Math.abs(Math.sin(x * 3.4 - t * 0.25))) * Math.exp(-y * y * 0.4) + 0.05 * Math.sin(x * 1.2 - t * 0.6);
  },
];

const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/** `children`: a reading pinned to the crack with a width gauge and leader line, shown while the crack effect is on. */
export function CrackField({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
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
    const quiet = new Float32Array(n); // 1 = full strength, lower near text
    const glow = new Float32Array(n); // 0..1, near the cursor
    const crack = new Float32Array(U * 3); // the crack centre line, on screen
    const cpt = new Float32Array(3);
    const tmp = new Float32Array(3);
    const buckets: number[][] = Array.from({ length: SHADES }, () => []);
    const LIT = 10;
    const litBuckets: number[][] = Array.from({ length: LIT }, () => []);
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

    // Pointer: tilt follows it across the window; the press and glow follow it on the canvas.
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, cx: -9999, cy: -9999, on: false, s: 0 };
    const drops: { x: number; y: number; at: number }[] = [];
    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      const box = el.getBoundingClientRect();
      pointer.cx = e.clientX - box.left;
      pointer.cy = e.clientY - box.top;
      pointer.on = e.pointerType === "mouse" || e.pointerType === "pen";
      // Drop a ripple every so often as the cursor travels.
      const now = performance.now();
      const last = drops[drops.length - 1];
      if (pointer.on && (!last || (now - last.at > 90 && Math.hypot(pointer.cx - last.x, pointer.cy - last.y) > 70))) {
        drops.push({ x: pointer.cx, y: pointer.cy, at: now });
        if (drops.length > 8) drops.shift();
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
      const t = reduced ? 0 : (now - t0) / 1000;
      if (!reduced) {
        if (next.current !== lastNext) {
          lastNext = next.current;
          advance(now);
          for (let k = 2; k < n * 3; k += 3) vel[k] += (Math.random() - 0.5) * 0.18; // a shake, in depth only
        } else if (now >= nextAt) advance(now);
      }
      mix = ease(Math.min(1, (now - switchedAt) / MORPH_MS));
      const crackWeight = (cur === 0 ? mix : 0) + (prev === 0 && mix < 1 ? 1 - mix : 0);

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      pointer.s += ((pointer.on && !reduced ? 1 : 0) - pointer.s) * 0.08;

      const phone = w < 640;
      const ry = (reduced ? 0 : Math.sin(t * 0.12) * 0.07) + pointer.x * 0.11;
      const rx = (phone ? -0.78 : -0.96) + pointer.y * 0.07;
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      const scale = Math.max(w * 0.34, h * 0.5);
      const ox = w / 2, oy = h * (phone ? 0.3 : 0.4); // the crack runs above the text
      const cam = 4.6;
      const reach = phone ? 120 : 220; // cursor radius, px
      while (drops.length && now - drops[0].at > 2200) drops.shift();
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
          const d = Math.min(1, Math.hypot(dx, dy) / (phone ? 90 : 190));
          q = Math.min(q, d * d * (3 - 2 * d));
        }
        return q;
      };

      for (let j = 0; j < V; j++)
        for (let i = 0; i < U; i++) {
          const v = j * U + i, k = v * 3;
          shapeAt(gx(i), gy(j), t, tgt, k);
          // Press: vertices near the cursor (where they were last frame) sink into the wall.
          let g = 0;
          if (pointer.s > 0.01) {
            const d = Math.hypot(scr[k] - pointer.cx, scr[k + 1] - pointer.cy);
            if (d < reach) {
              const u = 1 - d / reach;
              g = u * u * (3 - 2 * u) * pointer.s;
              tgt[k + 2] += 0.42 * g;
            }
          }
          // Ripples spreading out from where the cursor has been.
          for (const r of drops) {
            const age = (now - r.at) / 1000;
            const dd = Math.hypot(scr[k] - r.x, scr[k + 1] - r.y) - age * 460;
            if (dd > -90 && dd < 90) {
              const amp = Math.exp(-1.9 * age) * Math.exp(-(dd * dd) / 2600);
              tgt[k + 2] += 0.11 * amp;
              g = Math.max(g, amp * 0.8);
            }
          }
          glow[v] = g;
          for (let a = 0; a < 3; a++) {
            if (reduced) pos[k + a] = tgt[k + a];
            else {
              vel[k + a] = (vel[k + a] + (tgt[k + a] - pos[k + a]) * 0.05) * 0.86;
              pos[k + a] += vel[k + a];
            }
          }
          project(pos[k], pos[k + 1], pos[k + 2], scr, k);
          quiet[v] = calm(scr[k], scr[k + 1]);
        }

      // The crack's centre line: the true groove bottom, moved with the nearest vertex when shaken.
      if (crackWeight > 0.01)
        for (let i = 0; i < U; i++) {
          const x = gx(i), y = crackLine(x);
          shapeAt(x, y, t, cpt, 0);
          const j = Math.max(0, Math.min(V - 1, Math.round(((y + YR) / (2 * YR)) * (V - 1))));
          const k = (j * U + i) * 3;
          project(x + pos[k] - tgt[k], y + pos[k + 1] - tgt[k + 1], cpt[2] + pos[k + 2] - tgt[k + 2], crack, i * 3);
        }

      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      for (const b of buckets) b.length = 0;
      for (const b of litBuckets) b.length = 0;
      const off = (k: number, s: Float32Array = scr) => s[k] < -40 || s[k] > w + 40 || s[k + 1] < -40 || s[k + 1] > h + 40;
      const seg = (va: number, vb: number) => {
        const a = va * 3, b = vb * 3;
        if (off(a) && off(b)) return;
        const q = Math.min(quiet[va], quiet[vb]);
        const depthA = Math.max(0.06, Math.min(0.42, 0.3 - ((scr[a + 2] + scr[b + 2]) / 2) * 0.1));
        const lit = (glow[va] + glow[vb]) * 0.5;
        if (lit > 0.04) {
          const la = Math.min(0.9, depthA + lit * 0.62) * Math.max(q, 0.35);
          litBuckets[Math.min(LIT - 1, Math.floor((la / 0.9) * LIT))].push(a, b);
          return;
        }
        const alpha = Math.min(MAX_ALPHA, depthA * q);
        buckets[Math.min(SHADES - 1, Math.floor((alpha / MAX_ALPHA) * SHADES))].push(a, b);
      };
      for (let j = 0; j < V; j++) for (let i = 0; i < U - 1; i++) seg(j * U + i, j * U + i + 1);
      for (let i = 0; i < U; i++) for (let j = 0; j < V - 1; j++) seg(j * U + i, (j + 1) * U + i);

      ctx!.lineWidth = 1;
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

      ctx!.lineWidth = 1.35;
      litBuckets.forEach((list, s) => {
        if (!list.length) return;
        ctx!.strokeStyle = `rgba(84, 38, 217, ${(((s + 0.5) / LIT) * 0.9).toFixed(3)})`;
        ctx!.beginPath();
        for (let m = 0; m < list.length; m += 2) {
          ctx!.moveTo(scr[list[m]], scr[list[m] + 1]);
          ctx!.lineTo(scr[list[m + 1]], scr[list[m + 1] + 1]);
        }
        ctx!.stroke();
      });

      if (crackWeight > 0.01) {
        ctx!.lineWidth = 2.2;
        ctx!.lineCap = "round";
        for (let i = 0; i < U - 1; i++) {
          const a = i * 3, b = a + 3;
          if (off(a, crack) && off(b, crack)) continue;
          const q = Math.min(calm(crack[a], crack[a + 1]), calm(crack[b], crack[b + 1]));
          ctx!.strokeStyle = `rgba(84, 38, 217, ${(0.9 * q * crackWeight).toFixed(3)})`;
          ctx!.beginPath();
          ctx!.moveTo(crack[a], crack[a + 1]);
          ctx!.lineTo(crack[b], crack[b + 1]);
          ctx!.stroke();
        }
      }

      // The pinned reading: a width gauge across the crack, a leader line, and the tag above (or below).
      const tagEl = tag.current;
      if (tagEl) {
        let best = -1, bestD = Infinity;
        const want = w * (phone ? 0.64 : 0.76);
        if (crackWeight > 0.01)
          for (let i = 2; i < U - 2; i++) {
            const d = Math.abs(crack[i * 3] - want);
            if (d < bestD && crack[i * 3 + 1] > 90 && crack[i * 3 + 1] < h - 60) {
              bestD = d;
              best = i;
            }
          }
        const show = best < 0 ? 0 : crackWeight * calm(crack[best * 3], crack[best * 3 + 1]);
        tagEl.style.opacity = show.toFixed(3);
        if (show > 0.01) {
          const px = crack[best * 3], py = crack[best * 3 + 1];
          const dx = crack[best * 3 + 3] - crack[best * 3 - 3], dy = crack[best * 3 + 4] - crack[best * 3 - 2];
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len, ny = dx / len; // across the crack
          const above = py - 150 > 70;
          const lead = 58;
          ctx!.strokeStyle = `rgba(29, 24, 56, ${(0.75 * show).toFixed(3)})`;
          ctx!.lineWidth = 1.4;
          ctx!.beginPath();
          for (const side of [-1, 1]) {
            const ex = px + nx * 9 * side, ey = py + ny * 9 * side;
            ctx!.moveTo(ex - (dx / len) * 5, ey - (dy / len) * 5);
            ctx!.lineTo(ex + (dx / len) * 5, ey + (dy / len) * 5);
          }
          ctx!.moveTo(px + nx * 9, py + ny * 9);
          ctx!.lineTo(px - nx * 9, py - ny * 9);
          ctx!.stroke();
          ctx!.strokeStyle = `rgba(29, 24, 56, ${(0.35 * show).toFixed(3)})`;
          ctx!.lineWidth = 1;
          ctx!.beginPath();
          ctx!.moveTo(px, py + (above ? -14 : 14));
          ctx!.lineTo(px, py + (above ? -lead : lead));
          ctx!.stroke();
          ctx!.fillStyle = `rgba(109, 61, 242, ${show.toFixed(3)})`;
          ctx!.beginPath();
          ctx!.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx!.fill();
          const tx = Math.max(12, Math.min(w - tagEl.offsetWidth - 12, px - tagEl.offsetWidth / 2));
          const ty = above ? py - lead - tagEl.offsetHeight : py + lead;
          tagEl.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
        }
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
      {children && (
        <div ref={tag} className="pointer-events-none absolute left-0 top-0 z-[5] opacity-0 will-change-transform">
          {children}
        </div>
      )}
    </>
  );
}
