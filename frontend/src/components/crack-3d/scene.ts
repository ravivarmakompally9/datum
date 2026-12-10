// The 3D wall. Loaded only when the 3D page opens (three.js is large).
// The wall lies flat like a sample on a bench: looking straight down is the photo itself.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Frame } from "./frames";

const DEPTH_MM = 3; // illustrative groove depth; a single photo cannot measure depth
const SLAB_MM = 14;
const LIGHT_ELEVATION = THREE.MathUtils.degToRad(11); // a torch held almost flat against the wall

export interface ScreenPoint { x: number; y: number; visible: boolean }

export class CrackScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private light: THREE.DirectionalLight;
  private torch: THREE.Mesh;
  private colorCanvas: HTMLCanvasElement;
  private heightCanvas: HTMLCanvasElement;
  private bumpCanvas: HTMLCanvasElement;
  private bumpTex: THREE.CanvasTexture;
  private colorTex: THREE.CanvasTexture;
  private heightTex: THREE.CanvasTexture;
  private pinHead: THREE.Vector3 | null = null;
  private dirty = true;
  private raf = 0;
  private tween: { from: number; to: number; start: number; ms: number } | null = null;
  private intro: { start: number; ms: number } | null = null;
  private current = 0;
  private resize: ResizeObserver;
  private readonly W: number;
  private readonly H: number;
  private readonly pxmm: number;

  constructor(
    private container: HTMLElement,
    private frames: Frame[],
    opts: {
      start: number;
      pin: [number, number] | null;
      focus: [number, number, number, number] | null; // px box the intro ends on: the crack
      reducedMotion: boolean;
      onPin: (p: ScreenPoint) => void;
    },
  ) {
    const base = frames[frames.length - 1].scan;
    this.pxmm = base.scale.px_per_mm ?? 1;
    this.W = base.image.width / this.pxmm;
    this.H = base.image.height / this.pxmm;
    this.onPin = opts.onPin;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color("#05080e");

    // Working canvases: the shown month, crossfaded when the month changes.
    const first = frames[opts.start];
    this.colorCanvas = copy(first.color);
    this.heightCanvas = copy(first.height);
    this.bumpCanvas = copy(first.bump);
    this.current = opts.start;
    this.colorTex = new THREE.CanvasTexture(this.colorCanvas);
    this.colorTex.colorSpace = THREE.SRGBColorSpace;
    this.colorTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.heightTex = new THREE.CanvasTexture(this.heightCanvas);
    this.bumpTex = new THREE.CanvasTexture(this.bumpCanvas);

    const segX = Math.min(700, Math.round(this.W * 2.4));
    const segY = Math.max(2, Math.round((segX * this.H) / this.W));
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(this.W, this.H, segX, segY).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        map: this.colorTex,
        bumpMap: this.bumpTex,
        bumpScale: 5,
        displacementMap: this.heightTex,
        displacementScale: DEPTH_MM,
        displacementBias: -DEPTH_MM,
        roughness: 0.92,
        metalness: 0,
      }),
    );
    this.scene.add(wall);

    // Slab sides, open on top so they never cover the groove.
    const side = new THREE.MeshStandardMaterial({ color: "#6d716d", roughness: 1 });
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(this.W, SLAB_MM, this.H), [side, side, hidden, side, side, side]);
    slab.position.y = -SLAB_MM / 2;
    this.scene.add(slab);

    this.scene.add(new THREE.HemisphereLight("#e6ecf2", "#2a2e33", 0.55));
    this.light = new THREE.DirectionalLight("#fff3df", 2.8);
    this.scene.add(this.light, this.light.target);
    this.torch = new THREE.Mesh(new THREE.SphereGeometry(Math.max(this.W, this.H) * 0.012, 16, 12), new THREE.MeshBasicMaterial({ color: "#ffe2a8" }));
    this.scene.add(this.torch);

    if (opts.pin) {
      const x = opts.pin[0] / this.pxmm - this.W / 2;
      const z = opts.pin[1] / this.pxmm - this.H / 2;
      const len = Math.max(this.W, this.H) * 0.09;
      const mat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, len, 8), mat);
      stem.position.set(x, len / 2, z);
      const head = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 12), mat);
      head.position.set(x, len, z);
      this.scene.add(stem, head);
      this.pinHead = head.position.clone();
    }

    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(78);
    this.controls.minDistance = Math.max(this.W, this.H) * 0.12;
    this.controls.maxDistance = Math.max(this.W, this.H) * 3;
    this.controls.addEventListener("change", () => (this.dirty = true));
    this.controls.addEventListener("start", () => (this.intro = null));

    this.setLight(220);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.fit();
    if (opts.focus) {
      const [fx, fy, fw, fh] = opts.focus;
      const w = Math.max(fw / this.pxmm, 40) * 2.1;
      const h = Math.max(fh / this.pxmm, 25) * 2.1;
      this.focus = { x: (fx + fw / 2) / this.pxmm - this.W / 2, z: (fy + fh / 2) / this.pxmm - this.H / 2, w, h };
    }
    this.placeCamera(0.0001, 0, 0); // straight down at the whole wall: exactly the photo
    if (!opts.reducedMotion) this.intro = { start: performance.now() + 350, ms: 2000 };
    else this.placeCamera(0.9, 0.35, 1);
    this.loop();
  }

  private onPin: (p: ScreenPoint) => void;
  private focus = { x: 0, z: 0, w: 0, h: 0 };

  /** Light from compass direction `deg`, held low over the wall. */
  setLight(deg: number) {
    const a = THREE.MathUtils.degToRad(deg);
    const r = Math.max(this.W, this.H) * 0.62;
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(LIGHT_ELEVATION), Math.sin(LIGHT_ELEVATION), Math.cos(a) * Math.cos(LIGHT_ELEVATION));
    this.light.position.copy(dir).multiplyScalar(r);
    this.torch.position.copy(dir).multiplyScalar(r);
    this.dirty = true;
  }

  /** Show month `i`, crossfading from the current one. */
  show(i: number, animate: boolean) {
    if (i === this.current && !this.tween) return;
    if (!animate) {
      this.tween = null;
      this.current = i;
      this.blend(i, i, 1);
      return;
    }
    this.tween = { from: this.current, to: i, start: performance.now(), ms: 550 };
    this.current = i;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      }
    });
    this.colorTex.dispose();
    this.heightTex.dispose();
    this.bumpTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private blend(from: number, to: number, t: number) {
    for (const [canvas, key] of [[this.colorCanvas, "color"], [this.heightCanvas, "height"], [this.bumpCanvas, "bump"]] as const) {
      const ctx = canvas.getContext("2d")!;
      ctx.globalAlpha = 1;
      ctx.drawImage(this.frames[from][key], 0, 0);
      if (t > 0 && from !== to) {
        ctx.globalAlpha = t;
        ctx.drawImage(this.frames[to][key], 0, 0);
        ctx.globalAlpha = 1;
      } else if (from === to) {
        ctx.drawImage(this.frames[to][key], 0, 0);
      }
    }
    this.colorTex.needsUpdate = true;
    this.heightTex.needsUpdate = true;
    this.bumpTex.needsUpdate = true;
    this.dirty = true;
  }

  /** k = 0: whole wall, centred; k = 1: the crack, close up. */
  private placeCamera(polar: number, azimuth: number, k: number) {
    const f = this.focus.w ? this.focus : { x: 0, z: 0, w: this.W, h: this.H };
    const d = this.viewDistance(this.W, this.H) * (1 - k) + this.viewDistance(f.w, f.h) * k;
    const tx = f.x * k;
    const tz = f.z * k;
    this.camera.position.set(
      tx + d * Math.sin(polar) * Math.sin(azimuth),
      d * Math.cos(polar),
      tz + d * Math.sin(polar) * Math.cos(azimuth),
    );
    this.controls.target.set(tx, 0, tz);
    this.controls.update();
    this.dirty = true;
  }

  private viewDistance(w: number, h: number) {
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    return Math.max(w / 2 / Math.tan(hfov / 2), h / 2 / Math.tan(vfov / 2)) * 1.12;
  }

  private fit() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    if (this.intro && now >= this.intro.start) {
      const t = Math.min(1, (now - this.intro.start) / this.intro.ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.placeCamera(0.0001 + e * 0.9, e * 0.35, e);
      if (t >= 1) this.intro = null;
    }
    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.ms);
      this.blend(this.tween.from, this.tween.to, t);
      if (t >= 1) {
        this.blend(this.tween.to, this.tween.to, 1);
        this.tween = null;
      }
    }
    this.controls.update();
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    if (this.pinHead) {
      const p = this.pinHead.clone().project(this.camera);
      this.onPin({
        x: ((p.x + 1) / 2) * this.container.clientWidth,
        y: ((1 - p.y) / 2) * this.container.clientHeight,
        visible: p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05,
      });
    }
  };
}

function copy(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  c.getContext("2d")!.drawImage(src, 0, 0);
  return c;
}
