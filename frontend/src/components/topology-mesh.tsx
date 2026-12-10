"use client";

import { useEffect, useRef, useState } from "react";

/*
 * A wireframe mesh that morphs between shapes from the building world: a wall with a crack running
 * through it, a settling ground wave, a Möbius strip and a column. Each vertex springs towards its
 * place in the current shape, bends away from the pointer, and a click scatters the mesh.
 * Plain 2D canvas, no libraries.
 */

const U = 72; // vertices along the mesh
const V = 23; // vertices across it
type Vec = [number, number, number];
type ShapeFn = (u: number, v: number, t: number) => Vec;

const crackLine = (x: number) => 0.28 * Math.sin(x * 2.1 + 0.4) + 0.12 * Math.sin(x * 5.3) + 0.05 * Math.sin(x * 11.7);

const SHAPES: { key: string; label: string; fn: ShapeFn }[] = [
  {
    key: "crack",
    label: "Crack",
    fn: (u, v) => {
      const x = (u - 0.5) * 2.8;
      const y = v * 1.05;
      const d = (y - crackLine(x)) / 0.11;
      const depth = 0.38 * (0.4 + 0.6 * Math.sin(u * Math.PI)); // widest in the middle
      return [x, y, -depth * Math.exp(-d * d)];
    },
  },
  {
    key: "wave",
    label: "Wave",
    fn: (u, v, t) => {
      const x = (u - 0.5) * 2.8;
      const y = v * 1.05;
      return [x, y, 0.28 * Math.sin(x * 2.2 - t * 1.6) * Math.cos(y * 1.2) + 0.12 * Math.sin(y * 3 + t)];
    },
  },
  {
    key: "mobius",
    label: "Möbius",
    fn: (u, v) => {
      const th = u * Math.PI * 2;
      const w = v * 0.42;
      const r = 0.92 + w * Math.cos(th / 2);
      return [r * Math.cos(th), w * Math.sin(th / 2), r * Math.sin(th)];
    },
  },
  {
    key: "column",
    label: "Column",
    fn: (u, v, t) => {
      const th = u * Math.PI * 2;
      const y = v * 1.1;
      const r = 0.72 + 0.06 * Math.sin(y * 4 - t * 2);
      return [r * Math.cos(th), y, r * Math.sin(th)];
    },
  },
];

const AUTO_MS = 5200;

/** `fill`: the mesh covers its (positioned) parent, sits right of centre on wide screens and low on phones. */
export function TopologyMesh({ className = "", fill = false }: { className?: string; fill?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState(0);
  const [auto, setAuto] = useState(true);
  const shapeRef = useRef(0);
  const burstRef = useRef(0);

  useEffect(() => {
    shapeRef.current = shape;
  }, [shape]);

  // Cycle shapes until someone picks one.
  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => setShape((s) => (s + 1) % SHAPES.length), AUTO_MS);
    return () => clearTimeout(id);
  }, [auto, shape]);

  useEffect(() => {
    const el = canvas.current;
    const wrap = box.current;
    if (!el || !wrap) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const n = U * V;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const scr = new Float32Array(n * 3); // x, y on screen and depth
    const deep = new Uint8Array(n); // vertices at the bottom of the crack groove
    const bold: number[] = [];
    const SHADES = 8;
    const buckets: number[][] = Array.from({ length: SHADES }, () => []);
    const place = (fn: ShapeFn, t: number) => {
      for (let j = 0; j < V; j++)
        for (let i = 0; i < U; i++) {
          const k = (j * U + i) * 3;
          const p = fn(i / (U - 1), (j / (V - 1)) * 2 - 1, t);
          pos[k] = p[0];
          pos[k + 1] = p[1];
          pos[k + 2] = p[2];
        }
    };
    place(SHAPES[shapeRef.current].fn, 0);

    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const pointer = { x: 0, y: 0, sx: -9999, sy: -9999, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.sx = e.clientX - r.left;
      pointer.sy = e.clientY - r.top;
      pointer.tx = (pointer.sx / r.width) * 2 - 1;
      pointer.ty = (pointer.sy / r.height) * 2 - 1;
    };
    const onLeave = () => {
      pointer.sx = pointer.sy = -9999;
      pointer.tx = pointer.ty = 0;
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);

    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) kick();
    });
    io.observe(wrap);

    let raf = 0;
    let lastBurst = burstRef.current;
    const t0 = performance.now();
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    function frame(now: number) {
      raf = 0;
      const t = (now - t0) / 1000;
      const fn = SHAPES[shapeRef.current].fn;

      if (burstRef.current !== lastBurst) {
        lastBurst = burstRef.current;
        for (let k = 0; k < n * 3; k++) vel[k] += (Math.random() - 0.5) * 0.5;
      }

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      const ry = -0.22 + (reduced ? 0 : Math.sin(t * 0.32) * 0.38) + pointer.x * 0.3; // rocks, never edge-on
      const rx = -0.82 + (reduced ? 0 : Math.sin(t * 0.21) * 0.08) + pointer.y * 0.12; // looking down onto the mesh
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      const wide = w >= 768;
      const scale = fill
        ? wide
          ? Math.min(w * (w >= 1024 ? 0.17 : 0.155), h * 0.3)
          : Math.min(w * 0.3, h * 0.17)
        : w < 520
          ? Math.min(w * 0.3, h * 0.4)
          : Math.min(w * 0.24, h * 0.31); // larger on phones
      const ox = fill && wide ? w * (w >= 1024 ? 0.72 : 0.745) : w / 2;
      const oy = fill && !wide ? h * 0.66 : h / 2;
      const cam = 4.6;

      // Springs towards the shape, plus a push away from the pointer (in screen space).
      for (let j = 0; j < V; j++)
        for (let i = 0; i < U; i++) {
          const k = (j * U + i) * 3;
          const target = fn(i / (U - 1), (j / (V - 1)) * 2 - 1, t);
          deep[j * U + i] = SHAPES[shapeRef.current].key === "crack" && target[2] < -0.17 ? 1 : 0;
          for (let a = 0; a < 3; a++) {
            vel[k + a] = (vel[k + a] + (target[a] - pos[k + a]) * 0.045) * 0.87;
            pos[k + a] += vel[k + a];
          }
          if (reduced) {
            pos[k] = target[0];
            pos[k + 1] = target[1];
            pos[k + 2] = target[2];
          }
          // rotate: around Y, then X
          const x1 = pos[k] * cy - pos[k + 2] * sy;
          const z1 = pos[k] * sy + pos[k + 2] * cy;
          const y1 = pos[k + 1] * cx - z1 * sx;
          const z2 = pos[k + 1] * sx + z1 * cx;
          const f = cam / (cam + z2);
          let px = ox + x1 * scale * f;
          let py = oy + y1 * scale * f;
          const dx = px - pointer.sx, dy = py - pointer.sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 110 * 110) {
            const push = (1 - Math.sqrt(d2) / 110) * 26;
            const d = Math.sqrt(d2) || 1;
            px += (dx / d) * push;
            py += (dy / d) * push;
          }
          scr[k] = px;
          scr[k + 1] = py;
          scr[k + 2] = z2;
        }

      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      ctx!.lineWidth = 1;
      ctx!.lineJoin = "round";
      const alpha = (z: number) => Math.max(0.12, Math.min(0.85, 0.55 - z * 0.28));

      // Lines along the mesh, then across it. Segments are sorted into a few depth shades so each
      // shade is one stroke call (nearer is darker).
      for (const b of buckets) b.length = 0;
      bold.length = 0;
      const seg = (a: number, b: number, along: boolean) => {
        if (along && deep[a / 3] && deep[b / 3]) {
          bold.push(a, b);
          return;
        }
        const q = Math.round(((alpha((scr[a + 2] + scr[b + 2]) / 2) - 0.12) / 0.73) * (SHADES - 1));
        buckets[q].push(a, b);
      };
      for (let j = 0; j < V; j++) for (let i = 0; i < U - 1; i++) seg((j * U + i) * 3, (j * U + i + 1) * 3, true);
      for (let i = 0; i < U; i += 2) for (let j = 0; j < V - 1; j++) seg((j * U + i) * 3, ((j + 1) * U + i) * 3, false);
      buckets.forEach((list, q) => {
        if (!list.length) return;
        ctx!.strokeStyle = `rgba(109, 61, 242, ${(0.12 + (q / (SHADES - 1)) * 0.73).toFixed(3)})`;
        ctx!.beginPath();
        for (let m = 0; m < list.length; m += 2) {
          ctx!.moveTo(scr[list[m]], scr[list[m] + 1]);
          ctx!.lineTo(scr[list[m + 1]], scr[list[m + 1] + 1]);
        }
        ctx!.stroke();
      });
      if (bold.length) {
        ctx!.lineWidth = 2.2;
        ctx!.strokeStyle = "rgba(84, 38, 217, 0.95)";
        ctx!.beginPath();
        for (let m = 0; m < bold.length; m += 2) {
          ctx!.moveTo(scr[bold[m]], scr[bold[m] + 1]);
          ctx!.lineTo(scr[bold[m + 1]], scr[bold[m + 1] + 1]);
        }
        ctx!.stroke();
      }

      if (visible && !document.hidden && !reduced) kick();
    }
    const onVis = () => {
      if (!document.hidden) kick();
    };
    document.addEventListener("visibilitychange", onVis);
    kick();
    // With reduced motion, redraw only when the shape changes.
    const redraw = reduced ? setInterval(kick, 400) : null;

    return () => {
      cancelAnimationFrame(raf);
      if (redraw) clearInterval(redraw);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fill]);

  return (
    <div className={className}>
      <div ref={box} className={fill ? "absolute inset-0" : "relative aspect-[5/4] w-full sm:aspect-[4/3]"}>
        <canvas
          ref={canvas}
          className="absolute inset-0 cursor-pointer touch-pan-y"
          onClick={() => (burstRef.current += 1)}
          role="img"
          aria-label={`A violet wireframe mesh shaped as a ${SHAPES[shape].label.toLowerCase()}, slowly turning`}
        />
      </div>
      <div
        className={
          fill
            ? "absolute inset-x-0 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-10 flex justify-center sm:bottom-8"
            : "mt-2 flex justify-center"
        }
      >
        <div className="glass inline-flex gap-1 rounded-full p-1" role="group" aria-label="Mesh shape">
          {SHAPES.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={i === shape}
              onClick={() => {
                setShape(i);
                setAuto(false);
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                i === shape ? "bg-survey text-white shadow-[0_6px_14px_-6px_rgba(109,61,242,0.8)]" : "text-steel hover:text-graphite"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
