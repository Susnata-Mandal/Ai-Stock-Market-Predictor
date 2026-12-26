import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { PredictedDay } from "@/lib/prediction";
import { PALETTE, type Theme } from "@/lib/theme";

/**
 * The 3D scene behind the home page. Everything in it is a function of the scroll position:
 * KEYS lists camera positions along the page, and the scene moves between them.
 * It only draws while something is changing, so an idle page costs nothing.
 */

export type Road = { dates: string[]; open: number[]; high: number[]; low: number[]; close: number[] };
export type Slab = { symbol: string; ticker: string; name: string; price: string; change: number | null; changeText: string };
export type Cover = { closes: number[]; predicted: PredictedDay[]; line1: string; line2: string };
type LabelName = "high" | "low" | "now" | "f1" | "f5" | "f21" | "f63";

type Pose = {
  px: number; py: number; pz: number; tx: number; ty: number; tz: number;
  /** Moves the picture sideways and up, as a share of the screen, to leave room for the text. */
  sx: number; sy: number;
  /** How many of the latest days are standing. */
  days: number;
  road: number; bend: number; fan: number; rack: number; coins: number; lit: number; show: number; chartLabels: number; fanLabels: number;
};

const OFF = { days: 80, road: 0, bend: 1, fan: 0, rack: 0, coins: 0, lit: 0, show: 1, chartLabels: 0, fanLabels: 0 };
const pose = (p: Partial<Pose> & Pick<Pose, "px" | "py" | "pz" | "tx" | "ty" | "tz">): Pose => ({ ...OFF, sx: 0, sy: 0, ...p });

type View = "wide" | "tall";
const POSES: Record<string, Record<View, Pose>> = {
  now: {
    wide: pose({ px: 21, py: 12, pz: 26, tx: -4, ty: 8.4, tz: -3, sx: 0.2, sy: -0.03, road: 1, fan: 1, days: 27 }),
    tall: pose({ px: 24, py: 16, pz: 40, tx: -4, ty: 8, tz: -2, sy: -0.2, road: 1, fan: 1 }),
  },
  past: {
    wide: pose({ px: -52, py: 9, pz: 4, tx: -28, ty: 7, tz: -5, sx: 0.12, road: 1 }),
    tall: pose({ px: -58, py: 11, pz: 8, tx: -28, ty: 7, tz: -5, sy: -0.16, road: 1 }),
  },
  chart: {
    wide: pose({ px: -21, py: 9, pz: 52, tx: -21, ty: 7.5, tz: 0, sy: -0.13, road: 1, bend: 0, chartLabels: 1 }),
    tall: pose({ px: -21, py: 12, pz: 166, tx: -21, ty: 7, tz: 0, sy: -0.06, road: 1, bend: 0, chartLabels: 1 }),
  },
  edge: {
    wide: pose({ px: -9, py: 11, pz: 27, tx: 3, ty: 8, tz: 0, sx: 0.17, road: 1, bend: 0.3, days: 9 }),
    tall: pose({ px: -14, py: 12, pz: 60, tx: 6, ty: 8, tz: 0, sy: -0.3, road: 1, bend: 0.3, days: 12 }),
  },
  fan: {
    wide: pose({ px: -30, py: 13, pz: 40, tx: 16, ty: 8.5, tz: 0, sx: 0.17, road: 1, bend: 0.3, fan: 1, fanLabels: 1, days: 9 }),
    tall: pose({ px: -62, py: 20, pz: 92, tx: 16, ty: 9, tz: 0, sy: -0.33, road: 1, bend: 0.3, fan: 1, fanLabels: 1, days: 9 }),
  },
  rack: {
    wide: pose({ px: 5, py: 5.4, pz: 17, tx: 0.4, ty: 3, tz: 0, sx: 0.12, sy: -0.02, rack: 1 }),
    tall: pose({ px: 6, py: 7, pz: 35, tx: 0.2, ty: 3, tz: 0, sy: 0.005, rack: 1 }),
  },
  coins: {
    wide: pose({ px: -5, py: 8, pz: 26, tx: 0, ty: 6.3, tz: 0, sx: 0.2, sy: -0.03, coins: 1 }),
    tall: pose({ px: -7, py: 9, pz: 56, tx: 0, ty: 6.3, tz: 0, sy: -0.3, coins: 1 }),
  },
  over: {
    wide: pose({ px: 26, py: 26, pz: 34, tx: -6, ty: 5, tz: -3, sy: -0.24, road: 1, fan: 1 }),
    tall: pose({ px: 34, py: 32, pz: 54, tx: -2, ty: 5, tz: -2, sy: -0.24, road: 1, fan: 1 }),
  },
};

/** [section, how far through it, pose, changes]. Sections are the elements with a data-scene attribute. */
type Key = [string, number, keyof typeof POSES, Partial<Pose>?];
const KEYS: Key[] = [
  ["hero", 0, "now"],
  ["history", 0, "past"], ["history", 0.62, "chart"], ["history", 1, "chart"],
  ["forecast", 0, "edge"], ["forecast", 0.6, "fan"], ["forecast", 1, "fan"],
  ["choose", 0, "rack"], ["choose", 1, "rack"],
  ["score", 0, "coins"], ["score", 0.24, "coins", { lit: 50 }], ["score", 0.36, "coins", { lit: 50 }],
  ["score", 0.5, "coins", { lit: -1 }], ["score", 0.64, "coins", { lit: -1 }],
  ["score", 0.8, "coins", { lit: -2 }], ["score", 1, "coins", { lit: -2 }],
  ["flat", 0, "coins", { lit: -2, show: 0 }], ["flat", 1, "over", { show: 0, road: 0, fan: 0 }],
  ["end", 0, "over"], ["end", 1, "over"],
];

const STEP = 0.62; // distance between two trading days
const HEIGHT = 13, BASE = 1.6; // the real prices fill this height above the floor
const BODY = 0.44;
const ROWS = 10;

const ease = (x: number) => x * x * (3 - 2 * x);
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lets each copy of a rounded box have its own height without squashing its corners. */
function stretchy<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (s) => {
    s.vertexShader = "attribute float tall;\n" + s.vertexShader.replace("#include <begin_vertex>",
      "vec3 transformed = position; transformed.y += sign(position.y) * (tall - 1.0) * 0.5;");
  };
  return m;
}

export class MarketScene {
  onDay: (i: number | null, x: number, y: number) => void = () => {};
  onLost: () => void = () => {};

  private picks: (symbol: string) => void = () => {};
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(34, 1, 0.5, 260);
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private glow = new THREE.PointLight(0xffb320, 0, 40, 1.6);
  private sky = new THREE.HemisphereLight(0xffffff, 0x888888, 0.6);
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private theme: Theme = "dark";
  private dayMix = 0;

  private roadGroup = new THREE.Group();
  private bodies?: THREE.InstancedMesh;
  private wicks?: THREE.InstancedMesh;
  private tall?: THREE.InstancedBufferAttribute;
  private wickTall?: THREE.InstancedBufferAttribute;
  private road?: Road;
  private priceY = (p: number) => p;
  private future: PredictedDay[] = [];
  private fan?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private mid?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private gates: { mesh: THREE.Group; day: number }[] = [];
  private rise = 0;
  private hovered = -1;

  private rackGroup = new THREE.Group();
  private slabs: { data: Slab; group: THREE.Group; box: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; spine: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; cover: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; open: number; peek: number; x: number; cover3?: Cover }[] = [];
  private picked = "";
  private peeked = -1;
  private rackX = 0;

  private coinMesh: THREE.InstancedMesh;
  private litAt: [number, number] = [51, 55];

  private keys: { y: number; pose: Pose }[] = [];
  private now: Pose = { ...POSES.now.wide };
  private view: View = "wide";
  private size = { w: 1, h: 1 };
  private scrollY = 0;
  private pointer = { x: 0, y: 0, dx: 0, dy: 0 };
  private raf = 0;
  private last = 0;
  private slow = 0;
  private dpr: number;
  private calm = matchMedia("(prefers-reduced-motion: reduce)");
  private stop = new AbortController();
  private resizer: ResizeObserver;
  private labels?: HTMLElement;
  private v = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  private ray = new THREE.Raycaster();

  constructor(private canvas: HTMLCanvasElement, private root: HTMLElement, theme: Theme) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.r.toneMapping = THREE.NeutralToneMapping;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.dpr = Math.min(devicePixelRatio, 1.75);

    const pm = new THREE.PMREMGenerator(this.r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.fog = new THREE.Fog(0x000000, 40, 130);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.002;
    this.sun.shadow.normalBias = 0.04;
    Object.assign(this.sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, near: 1, far: 110 });
    this.scene.add(this.sun, this.sun.target, this.sky, this.glow);

    const plane = new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2);
    this.shade = new THREE.Mesh(plane, new THREE.ShadowMaterial({ opacity: 0.3 }));
    this.shade.receiveShadow = true;
    this.floor = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, fog: false, toneMapped: false }));
    this.floor.position.y = -0.02;
    this.shade.renderOrder = 2;
    this.floor.renderOrder = 1;
    this.scene.add(this.floor, this.shade, this.roadGroup, this.rackGroup);

    this.coinMesh = this.makeCoins();
    this.scene.add(this.coinMesh);

    const on = { signal: this.stop.signal, passive: true };
    addEventListener("scroll", () => this.wake(), on);
    addEventListener("pointermove", (e) => this.move(e), on);
    addEventListener("click", (e) => this.click(e), on);
    document.addEventListener("visibilitychange", () => this.wake(), on);
    canvas.addEventListener("webglcontextlost", () => { cancelAnimationFrame(this.raf); this.stop.abort(); this.onLost(); }, on);
    this.resizer = new ResizeObserver(() => this.measure());
    this.resizer.observe(root);
    this.resizer.observe(canvas);
    this.setTheme(theme, true);
    this.measure();
    this.now = { ...this.goal() };
  }

  dispose() {
    this.stop.abort();
    this.resizer.disconnect();
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) { m?.map?.dispose(); m?.dispose(); }
    });
    this.scene.environment?.dispose();
    this.r.dispose();
  }

  // ---------- data ----------

  /** The element that holds the labels, each marked with data-tag. */
  setLabels(labels: HTMLElement) { this.labels = labels; this.wake(); }
  setScore(simple: number, model: number) { this.litAt = [simple, model]; this.measure(); }

  setRoad(road: Road) {
    this.road = road;
    const n = road.dates.length;
    this.scale();
    const box = new RoundedBoxGeometry(BODY, 1, BODY, 2, 0.07);
    this.tall = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(0.2), 1);
    box.setAttribute("tall", this.tall);
    this.bodies = new THREE.InstancedMesh(box, stretchy(new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.08 })), n);
    this.bodies.customDepthMaterial = stretchy(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    const pin = new THREE.BoxGeometry(0.07, 1, 0.07);
    this.wickTall = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(0.2), 1);
    pin.setAttribute("tall", this.wickTall);
    this.wicks = new THREE.InstancedMesh(pin, stretchy(new THREE.MeshStandardMaterial({ roughness: 0.5 })), n);
    for (const mesh of [this.bodies, this.wicks]) {
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.roadGroup.add(mesh);
      // The same bars upside down under a nearly solid floor look like a reflection, for almost no work.
      const mirror = new THREE.InstancedMesh(mesh.geometry, mesh.material as THREE.Material, n);
      mirror.instanceMatrix = mesh.instanceMatrix;
      mirror.frustumCulled = false;
      mirror.scale.y = -1;
      mirror.name = "mirror";
      this.roadGroup.add(mirror);
    }
    this.buildFan();
    this.colourRoad();
    this.rise = this.calm.matches ? 1 : 0;
    this.wake();
  }

  setForecast(days: PredictedDay[]) {
    this.future = days;
    this.scale();
    this.buildFan();
    this.wake();
  }

  setStocks(stocks: Slab[]) {
    const old = new Map(this.slabs.map((s) => [s.data.symbol, s]));
    const box = new RoundedBoxGeometry(0.86, 5.6, 4, 3, 0.05);
    const spine = new THREE.PlaneGeometry(0.76, 5.5), cover = new THREE.PlaneGeometry(3.9, 5.5);
    this.slabs.forEach((s) => this.rackGroup.remove(s.group));
    this.slabs = stocks.map((data) => {
      const was = old.get(data.symbol);
      if (was) { was.data = data; this.rackGroup.add(was.group); return was; }
      const group = new THREE.Group();
      const b = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 }));
      b.castShadow = b.receiveShadow = true;
      const flat = () => new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, fog: false, side: THREE.FrontSide });
      const s = new THREE.Mesh(spine, flat());
      s.position.z = 2.006;
      const c = new THREE.Mesh(cover, flat());
      c.rotation.y = Math.PI / 2;
      c.position.x = 0.436;
      c.visible = false;
      group.add(b, s, c);
      group.userData.symbol = data.symbol;
      this.rackGroup.add(group);
      return { data, group, box: b, spine: s, cover: c, open: 0, peek: 0, x: 0 };
    });
    this.colourRack();
    this.wake();
  }

  whenPicked(tell: (symbol: string) => void) { this.picks = tell; }

  pick(symbol: string) { this.picked = symbol; this.colourRack(); this.wake(); }

  setCover(symbol: string, cover: Cover) {
    const s = this.slabs.find((x) => x.data.symbol === symbol);
    if (!s) return;
    s.cover3 = cover;
    this.drawCover(s);
    this.wake();
  }

  setTheme(theme: Theme, atOnce = false) {
    this.theme = theme;
    if (atOnce || document.startViewTransition !== undefined || this.calm.matches) this.dayMix = theme === "light" ? 1 : 0;
    const p = PALETTE[theme];
    (this.scene.fog as THREE.Fog).color.set(p.page);
    this.floor.material.color.set(p.page);
    this.colourRoad();
    this.colourRack();
    this.slabs.forEach((s) => s.cover3 && this.drawCover(s));
    this.colourCoins();
    this.colourFan();
    this.wake();
  }

  // ---------- building ----------

  private scale() {
    if (!this.road) return;
    const lo = Math.min(...this.road.low), hi = Math.max(...this.road.high);
    this.priceY = (p) => BASE + ((p - lo) / (hi - lo || 1)) * HEIGHT;
  }

  private colourRoad() {
    if (!this.bodies || !this.wicks || !this.road) return;
    const p = PALETTE[this.theme];
    this.road.close.forEach((close, i) => {
      this.c.set(i === this.hovered ? p.ink : close >= this.road!.open[i] ? p.up : p.down);
      this.bodies!.setColorAt(i, this.c);
      this.wicks!.setColorAt(i, this.c);
    });
    for (const mesh of [this.bodies, this.wicks]) mesh.instanceColor!.needsUpdate = true;
    const [a, b] = this.roadGroup.children.filter((o) => o.name === "mirror") as THREE.InstancedMesh[];
    if (a) a.instanceColor = this.bodies.instanceColor;
    if (b) b.instanceColor = this.wicks.instanceColor;
  }

  private buildFan() {
    this.fan?.removeFromParent(); this.mid?.removeFromParent(); this.gates.forEach((g) => g.mesh.removeFromParent());
    this.fan?.geometry.dispose(); this.mid?.geometry.dispose();
    this.gates = [];
    if (this.future.length < 2) return;
    // A solid wedge: for every day, four corners (lowest and highest likely price, back and front).
    const at: number[] = [], idx: number[] = [], line: number[] = [], lineIdx: number[] = [];
    const D = 1.1, T = 0.09;
    this.future.forEach((f, k) => {
      const x = k * STEP, lo = this.priceY(f.low), hi = this.priceY(f.high), m = this.priceY(f.mid);
      at.push(x, lo, -D, x, hi, -D, x, hi, D, x, lo, D);
      line.push(x, m - T, D + 0.12, x, m + T, D + 0.12, x, m + T, D + 0.3, x, m - T, D + 0.3);
      if (!k) return;
      const a = (k - 1) * 4, b = k * 4;
      for (let s = 0; s < 4; s++) {
        const q = [a + s, a + ((s + 1) % 4), b + ((s + 1) % 4), a + s, b + ((s + 1) % 4), b + s];
        idx.push(...q); lineIdx.push(...q);
      }
    });
    const make = (pos: number[], ix: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(ix);
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      g.dispose();
      return flat;
    };
    this.fan = new THREE.Mesh(make(at, idx), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
    this.fan.renderOrder = 4;
    this.fan.frustumCulled = false;
    this.mid = new THREE.Mesh(make(line, lineIdx), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4 }));
    this.mid.castShadow = true;
    this.mid.frustumCulled = false;
    this.roadGroup.add(this.fan, this.mid);
    this.future.forEach((f, k) => {
      if (!f.mark) return;
      const g = new THREE.Group(), lo = this.priceY(f.low), hi = this.priceY(f.high);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.35 });
      const bar = (w: number, h: number, d: number, y: number, z: number) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(0, y, z);
        g.add(mesh);
      };
      bar(0.09, hi - lo, 0.09, (hi + lo) / 2, D); bar(0.09, hi - lo, 0.09, (hi + lo) / 2, -D);
      bar(0.09, 0.09, 2 * D, hi, 0); bar(0.09, 0.09, 2 * D, lo, 0);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), mat);
      dot.position.set(0, this.priceY(f.mid), D + 0.2);
      g.add(dot);
      g.position.x = k * STEP;
      this.gates.push({ mesh: g, day: k });
      this.roadGroup.add(g);
    });
    this.colourFan();
  }

  private colourFan() {
    const amber = "#ffab1a";
    for (const m of [this.fan?.material, this.mid?.material, ...this.gates.map((g) => (g.mesh.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial)]) {
      if (!m) continue;
      m.color.set(amber);
      m.emissive.set(amber);
      m.emissiveIntensity = this.theme === "dark" ? (m === this.fan?.material ? 0.25 : 0.45) : 0.12;
    }
  }

  private font(px: number, weight = 650, stretch: CanvasFontStretch = "normal") {
    return { font: `${weight} ${px}px ${getComputedStyle(document.body).fontFamily}`, stretch };
  }

  private paint(mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    draw(ctx);
    mesh.material.map?.dispose();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    mesh.material.map = map;
    mesh.material.needsUpdate = true;
  }

  /** Green for a rise and red for a fall on the last trading day. A bigger move gives a stronger colour. */
  private slabColour(change: number | null) {
    const p = PALETTE[this.theme], c = new THREE.Color(p.raised);
    if (change) c.lerp(new THREE.Color(change > 0 ? p.up : p.down), mix(0.3, 0.92, clamp(Math.abs(change) / 0.025)));
    return c;
  }

  private colourRack() {
    for (const s of this.slabs) {
      const back = this.slabColour(s.data.change);
      s.box.material.color.copy(back);
      const light = back.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
      const lum = 0.2126 * back.r + 0.7152 * back.g + 0.0722 * back.b;
      const ink = lum > 0.2 || (this.theme === "light" && light > 0.55) ? "#1e1329" : "#ffffff";
      this.paint(s.spine, 144, 1040, (c) => {
        c.fillStyle = ink;
        c.translate(72, 0);
        c.rotate(Math.PI / 2);
        c.textBaseline = "middle";
        const f = this.font(82, 750, "condensed");
        c.font = f.font; c.fontStretch = f.stretch;
        c.fillText(s.data.ticker, 44, 6, 660);
        const g = this.font(56, 600, "condensed");
        c.font = g.font; c.fontStretch = g.stretch;
        c.textAlign = "right";
        c.fillText(s.data.changeText, 1000, 4);
      });
    }
  }

  private drawCover(s: (typeof this.slabs)[number]) {
    const p = PALETTE[this.theme], cover = s.cover3!;
    this.paint(s.cover, 936, 1320, (c) => {
      c.fillStyle = p.surface;
      c.fillRect(0, 0, 936, 1320);
      const put = (text: string, x: number, y: number, size: number, colour: string, weight = 650, stretch: CanvasFontStretch = "normal") => {
        const f = this.font(size, weight, stretch);
        c.font = f.font; c.fontStretch = f.stretch; c.fillStyle = colour;
        c.fillText(text, x, y, 936 - x - 50);
      };
      put(s.data.ticker, 56, 170, 128, p.ink, 720, "semi-condensed");
      put(s.data.name, 60, 236, 42, p.muted, 500);
      put(s.data.price, 56, 370, 84, p.ink, 640);
      put(`${s.data.changeText} on the last day`, 60, 430, 40, (s.data.change ?? 0) < 0 ? p.down : p.up, 600);

      const all = [...cover.closes, ...cover.predicted.flatMap((d) => [d.low, d.high])];
      const lo = Math.min(...all), hi = Math.max(...all), n = cover.closes.length + cover.predicted.length - 1;
      const X = (i: number) => 56 + (i / Math.max(1, n - 1)) * 824, Y = (v: number) => 1010 - ((v - lo) / (hi - lo || 1)) * 500;
      const start = cover.closes.length - 1;
      c.lineJoin = c.lineCap = "round";
      if (cover.predicted.length > 1) {
        c.beginPath();
        cover.predicted.forEach((d, i) => c.lineTo(X(start + i), Y(d.high)));
        [...cover.predicted].reverse().forEach((d, i) => c.lineTo(X(start + cover.predicted.length - 1 - i), Y(d.low)));
        c.closePath();
        c.fillStyle = "rgba(255,171,26,0.32)";
        c.fill();
        c.beginPath();
        cover.predicted.forEach((d, i) => c.lineTo(X(start + i), Y(d.mid)));
        c.strokeStyle = p.predict; c.lineWidth = 9;
        c.stroke();
      }
      c.beginPath();
      cover.closes.forEach((v, i) => c.lineTo(X(i), Y(v)));
      c.strokeStyle = p.ink; c.lineWidth = 7;
      c.stroke();
      put(cover.line1, 60, 1150, 44, p.predict, 650);
      put(cover.line2, 60, 1216, 40, p.muted, 500);
    });
  }

  private makeCoins() {
    // A coin with a raised rim: orange on one side, plain on the other.
    const R = 0.5, H = 0.075;
    const half = [[0, H * 0.6], [R * 0.76, H * 0.6], [R * 0.8, H], [R * 0.95, H], [R, H * 0.6]];
    const g = new THREE.LatheGeometry([...half, ...half.slice().reverse().map(([x, y]) => [x, -y])].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 40);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.dispose();
    flat.rotateX(Math.PI / 2);
    flat.setAttribute("color", new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 3), 3));
    const mesh = new THREE.InstancedMesh(flat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25 }), 100);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    return mesh;
  }

  private colourCoins() {
    const pos = this.coinMesh.geometry.attributes.position, col = this.coinMesh.geometry.attributes.color;
    const front = new THREE.Color("#ffab1a"), back = new THREE.Color(this.theme === "dark" ? "#4a3a58" : "#c9bfd5");
    for (let i = 0; i < pos.count; i += 3) {
      const z = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2);
      for (let j = i; j < i + 3; j++) { const c = z > 0.001 ? front : back; col.setXYZ(j, c.r, c.g, c.b); }
    }
    col.needsUpdate = true;
  }

  // ---------- where we are on the page ----------

  private measure() {
    const w = innerWidth, h = this.canvas.clientHeight || innerHeight;
    if (w !== this.size.w || h !== this.size.h) {
      this.size = { w, h };
      this.r.setPixelRatio(this.dpr);
      this.r.setSize(w, h, false);
      this.cam.aspect = w / h;
      this.view = w / h < 0.95 ? "tall" : "wide";
    }
    this.keys = [];
    for (const [name, part, which, change] of KEYS) {
      const el = this.root.querySelector<HTMLElement>(`[data-scene="${name}"]`);
      if (!el) continue;
      const top = el.getBoundingClientRect().top + scrollY;
      const p = { ...POSES[which][this.view], ...change };
      if (p.lit < 0) p.lit = this.litAt[-p.lit - 1];
      this.keys.push({ y: top + Math.max(0, el.offsetHeight - h) * part, pose: p });
    }
    this.wake();
  }

  private goal(): Pose {
    const y = this.scrollY = scrollY, k = this.keys;
    if (!k.length) return this.now;
    const i = k.findIndex((q) => q.y > y);
    if (i === 0) return k[0].pose;
    if (i < 0) return k[k.length - 1].pose;
    const a = k[i - 1], b = k[i], t = ease(clamp((y - a.y) / (b.y - a.y || 1)));
    const out = { ...a.pose };
    for (const key in out) out[key as keyof Pose] = mix(a.pose[key as keyof Pose], b.pose[key as keyof Pose], t);
    // One picture leaves before the next one arrives, so they never stand inside each other.
    for (const key of ["road", "rack", "coins"] as const) out[key] = clamp((out[key] - 0.5) * 2);
    return out;
  }

  private wake() { if (!this.raf && !document.hidden && !this.stop.signal.aborted) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }

  private tick = (time: number) => {
    this.raf = 0;
    const gap = this.last ? time - this.last : 16;
    const dt = Math.min(gap, 100) / 1000;
    const goal = this.goal();
    const pull = this.calm.matches ? 1 : 1 - Math.exp(-dt * 7);
    let moving = 0;
    for (const key in goal) {
      const k = key as keyof Pose, d = goal[k] - this.now[k];
      this.now[k] += d * pull;
      if (Math.abs(d) < 0.002) this.now[k] = goal[k]; else moving = 1;
    }
    const near = (value: number, target: number, speed = 8) => {
      const d = target - value;
      if (Math.abs(d) < 0.002) return target;
      moving = 1;
      return value + d * (this.calm.matches ? 1 : 1 - Math.exp(-dt * speed));
    };
    const pt = this.pointer;
    pt.dx = near(pt.dx, this.calm.matches ? 0 : pt.x, 4);
    pt.dy = near(pt.dy, this.calm.matches ? 0 : pt.y, 4);
    this.dayMix = near(this.dayMix, this.theme === "light" ? 1 : 0, 5);
    if (this.road && this.rise < 1) { this.rise = Math.min(1, this.rise + dt / 2.2); moving = 1; }
    this.slabs.forEach((s, i) => {
      s.open = near(s.open, s.data.symbol === this.picked ? 1 : 0, 6);
      s.peek = near(s.peek, i === this.peeked ? 1 : 0, 12);
    });
    const chosen = Math.max(0, this.slabs.findIndex((s) => s.data.symbol === this.picked));
    // The shelf is a loop, so go the short way round.
    const n = this.slabs.length || 1, turn = ((((chosen - this.rackX) % n) + n * 1.5) % n) - n / 2;
    this.rackX = near(this.rackX, this.rackX + turn, 5);

    this.draw();
    // If this computer cannot keep up, draw fewer pixels instead of dropping frames.
    if (gap > 30 && gap < 200) this.slow++; else if (this.slow > 0) this.slow -= 0.5;
    if (this.slow > 24 && this.dpr > 0.8) { this.slow = 0; this.dpr = Math.max(0.8, this.dpr * 0.8); this.r.setPixelRatio(this.dpr); this.r.setSize(this.size.w, this.size.h, false); }
    if (moving && !document.hidden) { this.last = time; this.raf = requestAnimationFrame(this.tick); }
  };

  private draw() {
    const p = this.now, light = this.dayMix;
    this.canvas.style.opacity = String(p.show);
    this.canvas.style.visibility = p.show < 0.01 ? "hidden" : "visible";
    if (p.show < 0.01) { this.placeLabels(true); return; }

    this.r.toneMappingExposure = mix(1.05, 1.12, light);
    this.scene.environmentIntensity = mix(0.4, 0.75, light);
    this.sun.intensity = mix(1.5, 2.3, light);
    this.sky.intensity = mix(0.35, 0.8, light);
    this.glow.intensity = mix(16, 0, light) * p.fan * p.road;
    this.glow.position.set(3, this.future.length ? this.priceY(this.future[0].mid) + 1 : 6, 5);
    this.shade.material.opacity = mix(0.5, 0.26, light);
    this.floor.material.opacity = mix(0.86, 0.9, light);
    this.sun.target.position.set(p.tx, 0, p.tz);
    this.sun.position.set(p.tx - 14, 34, p.tz + 20);
    this.sun.target.updateMatrixWorld();

    this.cam.position.set(p.px + this.pointer.dx * 1.2, Math.max(1, p.py - this.pointer.dy * 0.7), p.pz);
    this.cam.lookAt(p.tx, p.ty, p.tz);
    this.cam.fov = 34;
    const { w, h } = this.size;
    this.cam.setViewOffset(w, h, -p.sx * w, p.sy * h, w, h);
    this.cam.updateMatrixWorld();
    const fog = this.scene.fog as THREE.Fog;
    const away = Math.hypot(p.px - p.tx, p.pz - p.tz);
    fog.near = 30 + away; fog.far = 95 + away * 1.6;

    this.roadGroup.visible = p.road > 0.001;
    if (this.roadGroup.visible) this.placeRoad(p);
    this.rackGroup.visible = p.rack > 0.001;
    if (this.rackGroup.visible) this.placeRack(p);
    this.coinMesh.visible = p.coins > 0.001;
    if (this.coinMesh.visible) this.placeCoins(p);
    this.r.render(this.scene, this.cam);
    this.placeLabels(false);
  }

  private bendZ(x: number) { return x < 0 ? -0.0042 * x * x * this.now.bend : 0; }

  private placeRoad(p: Pose) {
    const road = this.road;
    if (road && this.bodies && this.wicks && this.tall && this.wickTall) {
      const n = road.dates.length;
      for (let i = 0; i < n; i++) {
        // The bars rise one after another, oldest first.
        const up = ease(clamp(this.rise * 1.9 - (i / n) * 0.9)) * ease(clamp(p.road * 1.6 - ((n - 1 - i) / n) * 0.6)) * ease(clamp(p.days - (n - 1 - i)));
        const x = (i - n + 1) * STEP, z = this.bendZ(x);
        const set = (mesh: THREE.InstancedMesh, tall: THREE.InstancedBufferAttribute, a: number, b: number, least: number) => {
          const h = Math.max(least, (b - a) * up), y = mix(0.1, (a + b) / 2, up);
          tall.setX(i, h);
          mesh.setMatrixAt(i, this.m.makeTranslation(x, up < 0.02 ? -50 : y, z));
        };
        const o = this.priceY(road.open[i]), c = this.priceY(road.close[i]);
        set(this.bodies, this.tall, Math.min(o, c), Math.max(o, c), 0.15);
        set(this.wicks, this.wickTall, this.priceY(road.low[i]), this.priceY(road.high[i]), 0.02);
      }
      this.bodies.instanceMatrix.needsUpdate = this.wicks.instanceMatrix.needsUpdate = true;
      this.tall.needsUpdate = this.wickTall.needsUpdate = true;
    }
    const shown = p.fan * clamp(this.rise * 2 - 1) * p.road;
    const days = Math.floor(shown * (this.future.length - 1) + 0.001);
    this.fan?.geometry.setDrawRange(0, days * 24);
    this.mid?.geometry.setDrawRange(0, days * 24);
    if (this.fan) this.fan.visible = this.mid!.visible = days > 0;
    this.gates.forEach((g) => { g.mesh.visible = g.day <= days; });
  }

  private placeRack(p: Pose) {
    const gap = 1.02, n = this.slabs.length, LEFT = this.view === "wide" ? 2.6 : n / 2;
    this.slabs.forEach((s, i) => {
      let away = (((i - this.rackX + LEFT) % n) + n) % n - LEFT;
      if (away > n - LEFT - 0.001) away = -LEFT;
      // The neighbours step aside to leave room for the one that was pulled out.
      const aside = clamp(away * 1.4, -1, 1) * (away > 0 ? 2.2 : 1.6);
      s.x = away * gap + aside;
      // Blocks sink away where the loop starts and ends.
      const edge = clamp(Math.min(away + LEFT, n - LEFT - away) / 0.8);
      const arrive = ease(clamp(p.rack * 1.7 - Math.min(Math.abs(away) / 12, 1) * 0.7)) * ease(edge);
      const o = ease(s.open);
      s.group.position.set(s.x + o * 0.25, 2.82 + s.peek * 0.35 * (1 - o) + o * 0.25 - (1 - arrive) * 9, -Math.abs(away) * 0.1 + s.peek * 0.7 * (1 - o) + o * 3.2);
      s.group.rotation.y = -o * (Math.PI / 2 - 0.3) + (1 - o) * 0.06;
      s.cover.visible = !!s.cover3 && o > 0.02;
    });
  }

  private placeCoins(p: Pose) {
    const gap = 1.16;
    for (let i = 0; i < 100; i++) {
      const row = Math.floor(i / ROWS), col = i % ROWS;
      const flip = ease(clamp(p.lit - i)) * Math.PI;
      const arrive = ease(clamp(p.coins * 1.7 - (row / ROWS) * 0.7));
      const hop = Math.sin(flip) * 0.9;
      this.m.makeRotationX(Math.PI - flip);
      this.m.setPosition((col - 4.5) * gap, 0.85 + row * gap + (1 - arrive) * 16, hop);
      this.coinMesh.setMatrixAt(i, this.m);
    }
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  private placeLabels(hide: boolean) {
    const road = this.road, p = this.now;
    const place = (name: LabelName, x: number, y: number, z: number, show: number) => {
      const el = this.labels?.querySelector<HTMLElement>(`[data-tag="${name}"]`);
      if (!el) return;
      this.v.set(x, y, z).project(this.cam);
      const sx = (this.v.x * 0.5 + 0.5) * this.size.w, sy = (-this.v.y * 0.5 + 0.5) * this.size.h;
      const half = el.offsetWidth / 2 + 8;
      el.style.opacity = hide || this.v.z > 1 ? "0" : String(clamp((show - 0.6) * 2.5));
      el.style.transform = `translate(${clamp(sx, half, this.size.w - half)}px, ${sy}px)`;
    };
    if (!road) return;
    const n = road.dates.length, X = (i: number) => (i - n + 1) * STEP;
    const hi = road.high.indexOf(Math.max(...road.high)), lo = road.low.indexOf(Math.min(...road.low));
    place("high", X(hi), this.priceY(road.high[hi]) + 0.4, this.bendZ(X(hi)), p.chartLabels * p.road);
    place("low", X(lo), this.priceY(road.low[lo]) - 0.4, this.bendZ(X(lo)), p.chartLabels * p.road);
    for (const day of [1, 5, 21, 63]) {
      const f = this.future[day];
      const above = day === 1 ? -1 : 1;
      if (f) place(`f${day}` as LabelName, day * STEP, this.priceY(above > 0 ? f.high : f.low) + above * 0.5, 1.1, p.fanLabels * clamp((p.fan * 63 - day) / 2 + 1));
    }
  }

  // ---------- pointer ----------

  private overPage(e: Event) { return (e.target as Element | null)?.closest?.("a,button,input,[data-solid]") != null; }

  private move(e: PointerEvent) {
    this.pointer.x = (e.clientX / this.size.w) * 2 - 1;
    this.pointer.y = (e.clientY / this.size.h) * 2 - 1;
    const peek = this.now.rack > 0.6 && !this.overPage(e) ? this.slabAt(e) : -1;
    if (peek !== this.peeked) { this.peeked = peek; document.documentElement.toggleAttribute("data-over-3d", peek >= 0); }
    const day = this.now.road > 0.9 && this.now.show > 0.9 && e.pointerType === "mouse" && !this.overPage(e) ? this.dayAt(e) : -1;
    if (day !== this.hovered) { this.hovered = day; this.colourRoad(); }
    this.onDay(day < 0 ? null : day, e.clientX, e.clientY);
    if (this.now.show > 0.01) this.wake();
  }

  /** The bar nearest to the pointer, if one is close. */
  private dayAt(e: PointerEvent) {
    const road = this.road;
    if (!road) return -1;
    const n = road.dates.length;
    let best = -1, least = 1;
    for (let i = 0; i < n; i++) {
      const x = (i - n + 1) * STEP, z = this.bendZ(x);
      this.v.set(x, this.priceY(road.high[i]), z).project(this.cam);
      if (this.v.z > 1) continue;
      const sx = (this.v.x * 0.5 + 0.5) * this.size.w, top = (-this.v.y * 0.5 + 0.5) * this.size.h, depth = this.v.z;
      this.v.set(x + BODY / 2 + 0.05, this.priceY(road.low[i]), z).project(this.cam);
      const wide = Math.max(5, Math.abs((this.v.x * 0.5 + 0.5) * this.size.w - sx)), low = (-this.v.y * 0.5 + 0.5) * this.size.h;
      if (Math.abs(e.clientX - sx) <= wide && e.clientY > top - 14 && e.clientY < low + 14 && depth < least) { best = i; least = depth; }
    }
    return best;
  }

  private slabAt(e: PointerEvent | MouseEvent) {
    this.ray.setFromCamera(new THREE.Vector2((e.clientX / this.size.w) * 2 - 1, -(e.clientY / this.size.h) * 2 + 1), this.cam);
    const hit = this.ray.intersectObjects(this.slabs.map((s) => s.box), false)[0];
    return hit ? this.slabs.findIndex((s) => s.box === hit.object) : -1;
  }

  private click(e: MouseEvent) {
    if (this.now.rack < 0.6 || this.overPage(e)) return;
    const i = this.slabAt(e);
    if (i >= 0) this.picks(this.slabs[i].data.symbol);
  }
}
