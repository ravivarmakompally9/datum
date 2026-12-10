// Home-page hero: the sample wall as a 3D slab, swept by a scanning beam that lights up the marker
// and the cracks it finds. Loaded on demand (three.js is large).
import * as THREE from "three";

export interface HeroCrack { polygon: number[][]; widest: [number, number] }
export interface HeroInput {
  imageUrl: string;
  width: number; // px
  height: number; // px
  pxPerMm: number;
  marker: number[][]; // 4 corners, px
  cracks: HeroCrack[];
}
export interface Pin { x: number; y: number; shown: boolean }
export type PinName = "marker" | "crack";

const BRAND = new THREE.Color("#6d3df2");
const BEAM = new THREE.Color("#9b7bff");
const CYCLE_MS = 8000;
const SWEEP = { start: 900, end: 4300 }; // ms into a cycle
const FADE = { start: 7300, end: 8000 };
const INTRO_MS = 1800;
const SLAB_MM = 9;

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export class HeroScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  private slab = new THREE.Group();
  private overlay: THREE.ShaderMaterial;
  private beam: THREE.Mesh;
  private beamMat: THREE.ShaderMaterial;
  private pinLine: THREE.Line;
  private W: number;
  private H: number;
  private markerPx: [number, number];
  private crackPx: [number, number];
  private t0 = performance.now();
  private raf = 0;
  private visible = true;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private resize: ResizeObserver;
  private io: IntersectionObserver;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    private input: HeroInput,
    private opts: { reducedMotion: boolean; onFrame: (pins: Record<PinName, Pin>, progress: number) => void },
  ) {
    const { width, height, pxPerMm } = input;
    this.W = width / pxPerMm;
    this.H = height / pxPerMm;
    const mx = input.marker.reduce((a, p) => a + p[0], 0) / 4;
    const my = Math.min(...input.marker.map((p) => p[1]));
    this.markerPx = [mx, my];
    this.crackPx = input.cracks[0]?.widest ?? [width / 2, height / 2];

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = "block";
    container.appendChild(this.renderer.domElement);

    // Light: soft sky plus a low raking light from the left, which shows the crack grooves.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd9ccff, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-260, 120, -40);
    this.scene.add(sun);

    // Slab body
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(this.W, SLAB_MM, this.H),
      new THREE.MeshStandardMaterial({ color: 0xe3dcf5, roughness: 0.95 }),
    );
    body.position.y = -SLAB_MM / 2 - 0.01;
    this.slab.add(body);

    // Top face: the real photo, with the crack shapes as a bump map so they read as grooves.
    const tex = new THREE.TextureLoader().load(input.imageUrl, () => this.kick());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(this.W, this.H).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: tex, bumpMap: this.bumpTexture(), bumpScale: 2.2, roughness: 0.9 }),
    );
    this.slab.add(top);

    // Overlay: what the scan reveals behind the beam.
    this.overlay = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMask: { value: this.maskTexture() },
        uSweep: { value: -0.1 },
        uFade: { value: 1 },
        uColor: { value: BRAND },
        uBeam: { value: BEAM },
        uW: { value: this.W },
        uH: { value: this.H },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform sampler2D uMask; uniform float uSweep; uniform float uFade; uniform vec3 uColor; uniform vec3 uBeam;
        uniform float uW; uniform float uH; varying vec2 vUv;
        void main(){
          vec4 m = texture2D(uMask, vUv);
          float dmm = (vUv.x - uSweep) * uW;              // mm ahead (+) or behind (-) the beam
          float scanned = 1.0 - smoothstep(-4.0, 0.0, dmm);
          float band = exp(-pow(dmm / 2.2, 2.0));
          float near = exp(-abs(dmm) / 22.0) * step(dmm, 0.0) * step(-0.5, uSweep);
          vec2 g = abs(fract(vec2(vUv.x * uW, vUv.y * uH) / 10.0 + 0.5) - 0.5) * 10.0;
          float grid = (1.0 - smoothstep(0.0, 0.35, min(g.x, g.y))) * near;
          float crack = m.r * scanned;
          float mark = m.g * scanned;
          vec3 col = mix(uBeam, uColor, clamp(crack + mark, 0.0, 1.0));
          float a = max(max(crack * 0.85, mark * 0.95), max(band * 0.55, grid * 0.35));
          col = mix(col, vec3(1.0), band * 0.35);
          gl_FragColor = vec4(col, a * uFade);
          #include <colorspace_fragment>
        }`,
    });
    const over = new THREE.Mesh(new THREE.PlaneGeometry(this.W, this.H).rotateX(-Math.PI / 2), this.overlay);
    over.position.y = 0.06;
    this.slab.add(over);

    // The beam: a thin sheet of light standing on the wall.
    const BEAM_H = 34;
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: BEAM }, uAlpha: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv;
        void main(){ float a = pow(1.0 - vUv.y, 2.2) * (1.0 - pow(abs(vUv.x - 0.5) * 2.0, 6.0)); gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.25), a * uAlpha * 0.55);
        #include <colorspace_fragment>
        }`,
    });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(this.H * 1.04, BEAM_H).rotateY(Math.PI / 2), this.beamMat);
    this.beam.position.y = BEAM_H / 2;
    this.slab.add(this.beam);

    // Pin stem from the crack's widest point up to its label.
    const [cx, cz] = this.world(this.crackPx);
    this.pinLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(cx, 0.1, cz), new THREE.Vector3(cx, 22, cz)]),
      new THREE.LineBasicMaterial({ color: BRAND, transparent: true, opacity: 0 }),
    );
    this.slab.add(this.pinLine);

    // Soft contact shadow under the slab.
    const sh = document.createElement("canvas");
    sh.width = sh.height = 128;
    const sg = sh.getContext("2d")!;
    const grad = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, "rgba(70,35,160,0.30)");
    grad.addColorStop(1, "rgba(70,35,160,0)");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(this.W * 1.35, this.H * 2.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }),
    );
    shadow.position.y = -SLAB_MM - 6;
    this.slab.add(shadow);

    this.scene.add(this.slab);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) this.kick();
    });
    this.io.observe(container);
    container.addEventListener("pointermove", this.onPointer);
    container.addEventListener("pointerleave", this.onLeave);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.fit();
    this.kick();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.io.disconnect();
    this.container.removeEventListener("pointermove", this.onPointer);
    this.container.removeEventListener("pointerleave", this.onLeave);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    for (const u of Object.values(this.overlay.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private onPointer = (e: PointerEvent) => {
    const r = this.container.getBoundingClientRect();
    this.pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
  };
  private onVisibility = () => {
    if (!document.hidden) this.kick();
  };
  private onLeave = () => {
    this.pointer.tx = 0;
    this.pointer.ty = 0;
  };

  private world([x, y]: [number, number] | number[]): [number, number] {
    const s = this.input.pxPerMm;
    return [x / s - this.W / 2, y / s - this.H / 2];
  }

  /** Canvas in photo pixels, scaled down: crack shapes (red), marker outline and corner ticks (green). */
  private maskTexture(): THREE.CanvasTexture {
    const { width, height, marker, cracks } = this.input;
    const k = Math.min(1, 1600 / width);
    const c = document.createElement("canvas");
    c.width = Math.round(width * k);
    c.height = Math.round(height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "lighter";
    g.fillStyle = "#ff0000";
    g.strokeStyle = "#ff0000";
    g.lineJoin = "round";
    g.lineWidth = 3 * k;
    for (const cr of cracks) {
      g.beginPath();
      cr.polygon.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
      g.closePath();
      g.fill();
      g.stroke();
    }
    // Marker: a dashed outline a little outside its edge, with solid corner brackets.
    const pad = 10;
    const xs = marker.map((p) => p[0]);
    const ys = marker.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad].map((v) => v * k);
    g.strokeStyle = "#00ff00";
    g.lineWidth = 4 * k;
    g.setLineDash([16 * k, 12 * k]);
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.setLineDash([]);
    g.lineWidth = 9 * k;
    const L = 46 * k;
    for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      g.beginPath();
      g.moveTo(cx + dx * L, cy);
      g.lineTo(cx, cy);
      g.lineTo(cx, cy + dy * L);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  private bumpTexture(): THREE.CanvasTexture {
    const { width, height, cracks } = this.input;
    const k = Math.min(1, 1600 / width);
    const c = document.createElement("canvas");
    c.width = Math.round(width * k);
    c.height = Math.round(height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.filter = `blur(${Math.max(1, 2 * k)}px)`;
    g.fillStyle = "#000";
    for (const cr of cracks) {
      g.beginPath();
      cr.polygon.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
      g.closePath();
      g.fill();
    }
    return new THREE.CanvasTexture(c);
  }

  private fit() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.kick();
  }

  private kick() {
    if (this.disposed || this.raf) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    const reduced = this.opts.reducedMotion;
    const t = now - this.t0;

    // Camera: tilt in from a top-down view of the photo, then drift gently and follow the pointer.
    const intro = reduced ? 1 : ease(t / INTRO_MS);
    this.pointer.x += (this.pointer.tx - this.pointer.x) * 0.06;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * 0.06;
    const drift = reduced ? 0 : Math.sin(t / 4200) * 0.12;
    const az = THREE.MathUtils.lerp(0, -0.42 + drift + this.pointer.x * 0.16, intro);
    const el = THREE.MathUtils.lerp(Math.PI / 2 - 0.001, 0.62 - this.pointer.y * 0.08, intro);
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const span = this.W * 1.3; // the near end looks larger in perspective
    const dist = Math.max(span / 2 / Math.tan(hfov / 2), (this.H * 1.9) / 2 / Math.tan(vfov / 2)) * THREE.MathUtils.lerp(1.12, 1, intro);
    this.camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
    this.camera.lookAt(0, -2, this.H * 0.18 * intro);

    // Scan cycle
    const ct = reduced ? SWEEP.end + 1 : (t - INTRO_MS * 0.4) % CYCLE_MS;
    const sweep = (ct - SWEEP.start) / (SWEEP.end - SWEEP.start); // 0..1 while the beam crosses
    const s = ct < SWEEP.start ? -0.1 : Math.min(1.1, sweep * 1.08);
    const fade = reduced ? 1 : 1 - Math.min(1, Math.max(0, (ct - FADE.start) / (FADE.end - FADE.start)));
    this.overlay.uniforms.uSweep.value = s;
    this.overlay.uniforms.uFade.value = fade;
    const beamOn = !reduced && s > -0.05 && s < 1.05;
    this.beamMat.uniforms.uAlpha.value = beamOn ? Math.min(1, Math.min(s + 0.05, 1.05 - s) * 12) * 0.9 : 0;
    this.beam.position.x = (s - 0.5) * this.W;

    const crackU = this.crackPx[0] / this.input.width;
    const markerU = this.markerPx[0] / this.input.width;
    const crackShown = s >= crackU && fade > 0.5;
    const markerShown = s >= markerU && fade > 0.5;
    (this.pinLine.material as THREE.LineBasicMaterial).opacity = crackShown ? 1 : 0;

    this.renderer.render(this.scene, this.camera);

    const project = (px: [number, number], lift: number): Pin => {
      const [x, z] = this.world(px);
      const v = new THREE.Vector3(x, lift, z).project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * 100, y: (-v.y * 0.5 + 0.5) * 100, shown: true };
    };
    this.opts.onFrame(
      {
        crack: { ...project(this.crackPx, 22), shown: crackShown },
        marker: { ...project([this.markerPx[0], this.markerPx[1] - 20], 1), shown: markerShown },
      },
      Math.max(0, Math.min(1, s)),
    );

    // Keep animating only while on screen; the observers restart it.
    if (this.visible && !document.hidden && (!reduced || intro < 1)) this.kick();
  };
}
