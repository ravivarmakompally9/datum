// Turns each scan (straightened photo + crack mask + width readings) into two textures in one shared
// frame: the latest scan's pixels. Scans are aligned on the printed marker, which stays on the wall.
import type { Crack, Scan } from "@/lib/api";

export interface Frame {
  scan: Scan;
  color: HTMLCanvasElement; // photo, measured width colours, 10 mm grid
  height: HTMLCanvasElement; // white wall, dark groove: the detected crack, softened (shape)
  bump: HTMLCanvasElement; // height plus the photo's own surface grain (shading only)
  tracked: Crack | null; // this scan's reading of the crack being followed
  newCracks: number; // cracks here with no match in the previous scan
}

/** Width colour scale (mm). Breaks follow BRE Digest 251: 1 mm and 5 mm are category boundaries. */
export const WIDTH_STOPS: [number, string][] = [
  [0, "#4fb3e8"],
  [1, "#f2b01e"],
  [3, "#ef6c1a"],
  [5, "#d7263d"],
];

export function widthColor(mm: number): string {
  if (mm <= WIDTH_STOPS[0][0]) return WIDTH_STOPS[0][1];
  for (let i = 1; i < WIDTH_STOPS.length; i++) {
    const [w1, c1] = WIDTH_STOPS[i];
    const [w0, c0] = WIDTH_STOPS[i - 1];
    if (mm <= w1) return mix(c0, c1, (mm - w0) / (w1 - w0));
  }
  return WIDTH_STOPS[WIDTH_STOPS.length - 1][1];
}

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(",")})`;
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Maps a scan's rectified pixels onto the base scan's: same marker corner, same mm scale. */
function placement(scan: Scan, base: Scan) {
  const s = (base.scale.px_per_mm ?? 1) / (scan.scale.px_per_mm ?? 1);
  const [bx, by] = base.scale.reference_polygon?.[0] ?? [0, 0];
  const [mx, my] = scan.scale.reference_polygon?.[0] ?? [0, 0];
  return { s, dx: bx - mx * s, dy: by - my * s };
}

function overlap(a: Crack, pa: ReturnType<typeof placement>, b: Crack, pb: ReturnType<typeof placement>): number {
  const box = (c: Crack, p: typeof pa) => {
    const [x, y, w, h] = c.bbox;
    return [x * p.s + p.dx, y * p.s + p.dy, (x + w) * p.s + p.dx, (y + h) * p.s + p.dy];
  };
  const [ax0, ay0, ax1, ay1] = box(a, pa);
  const [bx0, by0, bx1, by1] = box(b, pb);
  const iw = Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0));
  const ih = Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0));
  const inter = iw * ih;
  return inter / ((ax1 - ax0) * (ay1 - ay0) + (bx1 - bx0) * (by1 - by0) - inter || 1);
}

function bestMatch(target: Crack, pt: ReturnType<typeof placement>, cracks: Crack[], pc: ReturnType<typeof placement>) {
  let best: Crack | null = null;
  let score = 0.15; // below this the boxes are different cracks
  for (const c of cracks) {
    const o = overlap(target, pt, c, pc);
    if (o > score) [best, score] = [c, o];
  }
  return best;
}

export async function buildFrames(scans: Scan[]): Promise<Frame[]> {
  const base = scans[scans.length - 1];
  const W = base.image.width;
  const H = base.image.height;
  const pxmm = base.scale.px_per_mm ?? 1;
  const baseP = placement(base, base);
  const target = base.cracks[0] ?? null;

  const frames: Frame[] = [];
  for (const scan of scans) {
    const p = placement(scan, base);
    const [photo, mask] = await Promise.all([load(scan.image.rectified_url), load(scan.image.mask_url)]);
    const dw = scan.image.width * p.s;
    const dh = scan.image.height * p.s;

    // Mask as alpha: crack pixels opaque black, wall transparent.
    const [ma, mctx] = canvas(scan.image.width, scan.image.height);
    mctx.drawImage(mask, 0, 0);
    const px = mctx.getImageData(0, 0, ma.width, ma.height);
    for (let i = 0; i < px.data.length; i += 4) {
      px.data[i + 3] = px.data[i];
      px.data[i] = px.data[i + 1] = px.data[i + 2] = 0;
    }
    mctx.putImageData(px, 0, 0);

    // Colour: the photo, then each width reading as a disc, kept only where the crack was detected.
    const [color, ctx] = canvas(W, H);
    ctx.fillStyle = "#9a9d98";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(photo, p.dx, p.dy, dw, dh);
    const [paint, pctx] = canvas(W, H);
    for (const c of scan.cracks) {
      const cap = (c.width_max_mm ?? 0) * 1.1;
      for (const [x, y, w] of c.trace ?? []) {
        const mmw = Math.min(w, cap || w);
        pctx.fillStyle = widthColor(mmw);
        pctx.beginPath();
        pctx.arc(x * p.s + p.dx, y * p.s + p.dy, Math.max((mmw * pxmm) / 2 + 3, 7), 0, Math.PI * 2);
        pctx.fill();
      }
    }
    // Keep colour on the crack and its sloping sides: the mask grown by a few pixels.
    const [clip, cctx] = canvas(W, H);
    const grow = Math.max(3, Math.round(pxmm * 0.6)); // colour also rims the groove, so thin cracks show it
    for (let ox = -grow; ox <= grow; ox += grow) {
      for (let oy = -grow; oy <= grow; oy += grow) cctx.drawImage(ma, p.dx + ox, p.dy + oy, dw, dh);
    }
    pctx.globalCompositeOperation = "destination-in";
    pctx.drawImage(clip, 0, 0);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(paint, 0, 0);
    ctx.globalAlpha = 1;

    // True-scale grid: 10 mm lines, stronger every 50 mm.
    ctx.lineWidth = Math.max(1, pxmm * 0.12);
    for (let mmv = 10, x = baseP.dx % (10 * pxmm); x < W; x += 10 * pxmm, mmv += 10) {
      ctx.strokeStyle = `rgba(255,255,255,${mmv % 50 === 0 ? 0.28 : 0.12})`;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let mmv = 10, y = baseP.dy % (10 * pxmm); y < H; y += 10 * pxmm, mmv += 10) {
      ctx.strokeStyle = `rgba(255,255,255,${mmv % 50 === 0 ? 0.28 : 0.12})`;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Height: the detected crack itself as the groove, so its width is the measured width. Drawn small and
    // scaled back up for sides that slope over about half a millimetre (sharper sides alias on the mesh).
    const k = Math.max(3, Math.round(pxmm * 0.5));
    const [small, sctx] = canvas(Math.ceil(W / k), Math.ceil(H / k));
    sctx.fillStyle = "#fff";
    sctx.fillRect(0, 0, small.width, small.height);
    sctx.drawImage(ma, p.dx / k, p.dy / k, dw / k, dh / k);
    const [height, hctx] = canvas(W, H);
    hctx.imageSmoothingQuality = "high";
    hctx.drawImage(small, 0, 0, W, H);

    // Bump: the same groove plus the photo's grain, so a low light picks out the wall's texture.
    const [bump, bctx] = canvas(W, H);
    bctx.drawImage(height, 0, 0);
    bctx.globalCompositeOperation = "multiply";
    bctx.globalAlpha = 0.55;
    bctx.drawImage(photo, p.dx, p.dy, dw, dh);

    const prev = frames[frames.length - 1];
    const prevP = prev ? placement(prev.scan, base) : null;
    const newCracks = prev ? scan.cracks.filter((c) => !bestMatch(c, p, prev.scan.cracks, prevP!)).length : 0;
    const tracked = target ? bestMatch(target, baseP, scan.cracks, p) : null;
    frames.push({ scan, color, height, bump, tracked, newCracks });
  }
  return frames;
}
