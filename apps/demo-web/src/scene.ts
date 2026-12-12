import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  RARITY_COLORS,
  formatUsd,
  type CardState,
  type PlayerState,
  type SimEvent,
  type WorldSnapshot,
} from "./types";

const V = T.Vector3;
const tau = Math.PI * 2;
const cyan = "#54ddff",
  mint = "#49ffbd",
  amber = "#ffae3b",
  gold = "#ffda70",
  red = "#ff385c";
const server = new V(-1.72, 2.35, -0.5);
const chain = new V(1.72, 2.05, -0.5);
const up = new V(0, 1, 0);
type Context = CanvasRenderingContext2D;

function texture(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, ctx: canvas.getContext("2d")! };
}

function rect(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function label(
  ctx: Context,
  text: string,
  x: number,
  y: number,
  size: number,
  color = "#f4faff",
  align: CanvasTextAlign = "left",
  maxWidth = 640,
) {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px -apple-system, BlinkMacSystemFont, Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y, maxWidth);
}

// The same pixel identicon appears on the phone and in the inspector.
export function avatar(handle: string) {
  let bits = 73;
  for (const char of handle)
    bits = Math.imul(bits ^ char.charCodeAt(0), 16777619);
  const pixels: [number, number][] = [];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const col = Math.min(x, 6 - x);
      const on = (bits >> (y * 4 + col)) & 1;
      if (
        y === 3
          ? col === 1 || col === 3
          : y === 2 || y === 4
            ? col >= 1 || on
            : on && (col || y === 5)
      ) {
        pixels.push([x, y]);
      }
    }
  }
  return pixels;
}

function screen(ctx: Context, p: PlayerState, cards: CardState[]) {
  const color = p.color;
  const grad = ctx.createLinearGradient(0, 0, 0, 740);
  grad.addColorStop(0, color);
  grad.addColorStop(0.55, "#172035");
  grad.addColorStop(1, "#101727");
  ctx.clearRect(0, 0, 380, 740);
  rect(ctx, 0, 0, 380, 740, 46, grad);
  rect(ctx, 0, 0, 380, 740, 46, "#040819a0");
  rect(ctx, 131, 15, 118, 28, 15, "#020408");
  rect(ctx, 217, 22, 14, 14, 7, "#1c2943");
  ctx.fillStyle = color;
  for (const [x, y] of avatar(p.handle))
    ctx.fillRect(127 + x * 18, 75 + y * 18, 18, 18);
  label(ctx, "@" + p.handle, 190, 257, 53, "#ffffff", "center", 335);
  label(ctx, formatUsd(p.usdcMinor), 190, 354, 65, color, "center", 336);
  label(ctx, "USDC", 190, 411, 31, "#c2cfdf", "center");
  const count = cards.filter((c) => c.status === "minted").length;
  label(
    ctx,
    `${cards.length} cards · ${count} minted`,
    190,
    485,
    35,
    "#e1ecff",
    "center",
    344,
  );
  const top = cards.slice(0, 6);
  const width = 310 / top.length;
  top.forEach((card, i) => {
    rect(
      ctx,
      39 + i * width,
      532,
      width - 8,
      24,
      7,
      RARITY_COLORS[card.rarity],
    );
  });
  const badge = p.sleeping ? "#99baff" : p.controlledByHuman ? mint : color;
  rect(ctx, 59, 598, 262, 74, 37, badge + "28", badge + "90");
  label(
    ctx,
    p.sleeping ? "SLEEPING" : p.controlledByHuman ? "YOU" : "ACTIVE",
    190,
    637,
    37,
    badge,
    "center",
  );
  rect(ctx, 127, 710, 126, 8, 4, "#ffffff80");
  if (p.sleeping) rect(ctx, 0, 0, 380, 740, 46, "#06194bb0");
}

function panel(ctx: Context, color: string, title: string, height: number) {
  ctx.clearRect(0, 0, 720, height);
  const tint = ctx.createLinearGradient(0, 0, 700, height);
  tint.addColorStop(0, "#0a1025f5");
  tint.addColorStop(1, "#111b31eb");
  rect(ctx, 3, 3, 714, height - 6, 32, tint, color + "b0");
  rect(ctx, 36, 35, 14, 40, 7, color);
  label(ctx, title, 72, 56, 49, color);
}

function readout(ctx: Context, rows: [string, string][]) {
  rows.forEach(([key, value], i) => {
    label(ctx, key, 36, 130 + i * 49, 39, "#bdcde8");
    label(ctx, value, 682, 130 + i * 49, 42, "#ffffff", "right", 320);
  });
}

function marketChart(ctx: Context, snapshot: WorldSnapshot) {
  const m = snapshot.metrics;
  panel(ctx, "#b8a0ff", "Market cap", 330);
  label(
    ctx,
    formatUsd(m.totalMarketCapMinor),
    682,
    60,
    55,
    "#fff",
    "right",
    365,
  );
  const values = m.valueHistory.map((pt) => pt.marketCapMinor);
  values.push(m.totalMarketCapMinor);
  if (values.length < 2) values.push(m.totalMarketCapMinor);
  const low = Math.min(...values),
    spread = Math.max(...values) - low;
  ctx.fillStyle = "#b8a0ff20";
  for (let y = 115; y < 250; y += 42) ctx.fillRect(36, y, 648, 2);
  ctx.beginPath();
  const points = values.map(
    (v) => 225 - (spread ? (v - low) / spread : 0.5) * 112,
  );
  points.forEach((y, i) => ctx.lineTo(36 + (648 * i) / (points.length - 1), y));
  ctx.strokeStyle = "#c0aaff";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.lineTo(684, 247);
  ctx.lineTo(36, 247);
  const gradient = ctx.createLinearGradient(0, 100, 0, 247);
  gradient.addColorStop(0, "#a583ff88");
  gradient.addColorStop(1, "#a583ff00");
  ctx.fillStyle = gradient;
  ctx.fill();
  rect(ctx, 674, points.at(-1)! - 10, 20, 20, 10, "#fff");
  label(ctx, "Trading volume", 36, 283, 40, "#cdc2ee");
  label(ctx, formatUsd(m.totalVolumeMinor), 682, 283, 44, "#fff", "right", 315);
  return points;
}

const basic = (color: string) => new T.MeshBasicMaterial({ color });
const metal = (color: string, roughness = 0.34) =>
  new T.MeshStandardMaterial({ color, metalness: 0.62, roughness });
function place<O extends T.Object3D>(
  parent: T.Object3D,
  obj: O,
  x = 0,
  y = 0,
  z = 0,
) {
  parent.add(obj);
  obj.position.set(x, y, z);
  return obj;
}

function mesh<M extends T.Material>(
  parent: T.Object3D,
  geometry: T.BufferGeometry,
  mat: M,
  x = 0,
  y = 0,
  z = 0,
) {
  return place(parent, new T.Mesh(geometry, mat), x, y, z);
}

function box(
  parent: T.Object3D,
  w: number,
  h: number,
  d: number,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  r = 0,
) {
  return mesh(
    parent,
    r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
    mat,
    x,
    y,
    z,
  );
}

function ring(
  parent: T.Object3D,
  radius: number,
  color: string,
  y: number,
  thickness = 0.016,
) {
  const obj = mesh(
    parent,
    new T.TorusGeometry(radius, thickness, 6, 96),
    basic(color),
    0,
    y,
  );
  obj.rotation.x = Math.PI / 2;
  return obj;
}

function ticks(
  parent: T.Object3D,
  count: number,
  radius: number,
  width: number,
  height: number,
  depth: number,
  color: string,
  y: number,
) {
  const obj = place(
    parent,
    new T.InstancedMesh(
      new T.BoxGeometry(width, height, depth),
      basic(color),
      count,
    ),
    0,
    y,
  );
  const mat = new T.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * tau;
    obj.setMatrixAt(
      i,
      mat
        .makeRotationY(a)
        .setPosition(Math.sin(a) * radius, 0, Math.cos(a) * radius),
    );
  }
  return obj;
}

function display(
  parent: T.Object3D,
  width: number,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
) {
  const { map, ctx } = texture(w, h);
  const obj = mesh(
    parent,
    new T.PlaneGeometry(width, (width * h) / w),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
    x,
    y,
    z,
  );
  obj.renderOrder = 2;
  return { obj, ctx, map };
}

function disposeTree(node: T.Object3D, shared: T.Texture) {
  node.removeFromParent();
  node.traverse((obj) => {
    if (
      obj instanceof T.Mesh ||
      obj instanceof T.Sprite ||
      obj instanceof T.Points ||
      obj instanceof T.Line
    ) {
      if (!(obj instanceof T.Sprite)) obj.geometry.dispose();
      if (obj instanceof T.InstancedMesh) obj.dispose();
      if (obj.material.map && obj.material.map !== shared)
        obj.material.map.dispose();
      obj.material.dispose();
    }
  });
}

function studio(scene: T.Scene) {
  scene.fog = new T.FogExp2("#0a0e20", 0.011);
  scene.add(new T.HemisphereLight("#cadcff", "#475485", 1.65));
  place(scene, new T.DirectionalLight("#f0e2ff", 2.3), -4, 9, 5);
  place(scene, new T.DirectionalLight("#ffb078", 3.8), 6, 3, -6);
  place(scene, new T.DirectionalLight("#759bff", 4), -8, 4, -5);
  const floor = mesh(
    scene,
    new T.PlaneGeometry(140, 140),
    new T.ShaderMaterial({
      vertexShader: `varying vec2 p;
    void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;
    float grid(float u){return 1.-smoothstep(0.,max(fwidth(u),.0001),abs(fract(u-.5)-.5));}
    void main(){
      float r=length(p);
      float a=atan(p.y,p.x);
      float lines=grid(r*1.25)*.65+grid(a*24./3.141593)*.35;
      float dots=grid(p.x*1.25)*grid(p.y*1.25);
      vec3 c=vec3(.002,.003,.009)+exp(-r*r*.009)*(vec3(.006,.011,.029)+vec3(.016,.032,.066)*(lines+dots));
      c+=vec3(.019,.004,.046)*exp(-length(p-vec2(4.,4.))*.3);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
    }),
    0,
    -0.035,
  );
  floor.rotation.x = -Math.PI / 2;
  const dust = new T.BufferGeometry();
  const positions = [];
  for (let i = 0; i < 1100; i++)
    positions.push(
      (Math.random() - 0.5) * 38,
      Math.random() * 10,
      (Math.random() - 0.5) * 38,
    );
  dust.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  return place(
    scene,
    new T.Points(
      dust,
      new T.PointsMaterial({
        color: "#96b5ff",
        size: 0.032,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
  );
}

export function createScene(
  canvas: HTMLCanvasElement,
  onSelectPlayer: (id: string) => void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(33, 1, 0.1, 120);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.enablePan = false;
  controls.minPolarAngle = 0.34;
  controls.maxPolarAngle = 1.46;
  controls.minDistance = 6;
  controls.maxDistance = 62;
  controls.zoomSpeed = 0.8;
  const dust = studio(scene);
  const glow = texture(128, 128);
  const g = glow.ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.24, "#ffffff78");
  g.addColorStop(0.6, "#ffffff20");
  g.addColorStop(1, "#ffffff00");
  glow.ctx.fillStyle = g;
  glow.ctx.fillRect(0, 0, 128, 128);
  function flare(
    parent: T.Object3D,
    color: string,
    size: number,
    opacity: number,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const obj = place(
      parent,
      new T.Sprite(
        new T.SpriteMaterial({
          map: glow.map,
          color,
          opacity,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      ),
      x,
      y,
      z,
    );
    obj.scale.setScalar(size);
    return obj;
  }
  function pool(
    parent: T.Object3D,
    color: string,
    size: number,
    opacity: number,
  ) {
    const obj = mesh(
      parent,
      new T.PlaneGeometry(size, size),
      new T.MeshBasicMaterial({
        map: glow.map,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
      0,
      0.01,
    );
    obj.rotation.x = -Math.PI / 2;
    return obj;
  }
  function plinth(parent: T.Object3D, r: number, h: number, color: string) {
    mesh(
      parent,
      new T.CylinderGeometry(r * 0.96, r, h, 80),
      metal("#19233b"),
      0,
      h / 2,
    );
    ring(parent, r * 0.98, color, h * 0.54, 0.022);
    ring(parent, r * 0.91, "#536283", h, 0.012);
    pool(parent, color, 4 * r, 0.36);
  }
  const stage = place(scene, new T.Group(), 0, 0, -0.35);
  plinth(stage, 3.21, 0.19, "#6178eb");
  ring(stage, 3.37, "#4b558c", 0.03, 0.009);
  ticks(stage, 160, 3.03, 0.018, 0.012, 0.14, "#7f97f8", 0.197);
  ring(stage, 2.81, "#495882", 0.2, 0.01);
  ring(scene, 6.12, "#516293", 0.015, 0.012);
  ticks(scene, 192, 6.34, 0.024, 0.013, 0.1, "#5b76ad", 0.016);

  const rack = place(scene, new T.Group(), server.x, 0.2, server.z);
  rack.rotation.y = 0.34;
  plinth(rack, 1.19, 0.25, cyan);
  box(rack, 1.56, 2.65, 1.36, metal("#263854"), 0, 1.59, 0, 0.1);
  box(rack, 1.36, 2.38, 1.39, metal("#080e1f"), 0, 1.56, 0, 0.06);
  for (const s of [-1, 1]) {
    box(rack, 0.046, 2.36, 0.052, basic(cyan), s * 0.715, 1.57, 0.675);
    box(rack, 0.036, 2.36, 0.046, basic("#23abed"), s * 0.774, 1.56, -0.52);
    for (let i = 0; i < 6; i++)
      box(
        rack,
        0.035,
        2.32,
        0.052,
        metal("#537599"),
        s * 0.784,
        1.56,
        i * 0.16 - 0.35,
      );
    const edge = flare(rack, cyan, 0.46, 0.54, s * 0.715, 1.57, 0.73);
    edge.scale.y = 3.55;
  }
  for (let i = 0; i < 8; i++) {
    const y = 0.53 + i * 0.293;
    box(rack, 1.23, 0.233, 0.08, metal("#243452"), 0, y, 0.7, 0.033);
    box(
      rack,
      0.72,
      0.034,
      0.02,
      basic(i % 3 === 0 ? cyan : "#3974ad"),
      -0.15,
      y,
      0.748,
    );
    box(rack, 0.073, 0.055, 0.02, basic(i % 2 ? mint : cyan), 0.453, y, 0.748);
  }
  const glass = new T.MeshStandardMaterial({
    color: "#438acc",
    metalness: 0.25,
    roughness: 0.14,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  box(rack, 1.38, 2.51, 0.045, glass, 0, 1.57, 0.79, 0.02);
  box(rack, 1.26, 0.033, 1.06, metal("#121d30"), 0, 2.925, 0);
  ring(rack, 0.38, cyan, 2.95, 0.028);
  flare(rack, cyan, 2.4, 0.48, 0, 2.99, 0);
  place(rack, new T.PointLight(cyan, 4, 4), 0, 1.5, 1.4);
  const rackPanel = display(scene, 3.18, 720, 292, server.x, 4.14, server.z);

  const coreBase = place(scene, new T.Group(), chain.x, 0.2, chain.z);
  plinth(coreBase, 1.2, 0.25, "#7d62ff");
  ring(coreBase, 0.9, "#a686ff", 0.27, 0.022);
  const rotor = place(scene, new T.Group(), chain.x, chain.y, chain.z);
  const crystalGeo = new T.OctahedronGeometry(1);
  const crystal = mesh(
    rotor,
    crystalGeo,
    new T.MeshBasicMaterial({ vertexColors: true }),
  );
  crystal.scale.set(0.91, 1.27, 0.91);
  const facets = new T.Float32BufferAttribute(
    new Float32Array(crystalGeo.attributes.position!.count * 3),
    3,
  );
  crystalGeo.setAttribute("color", facets);
  const edges = place(
    crystal,
    new T.LineSegments(
      new T.EdgesGeometry(crystalGeo),
      new T.LineBasicMaterial({ color: "#b3fffa" }),
    ),
  );
  const orbit = ticks(rotor, 32, 1.25, 0.18, 0.11, 0.08, mint, 0);
  orbit.rotation.z = 0.18;
  const orbit2 = ticks(rotor, 18, 1.08, 0.29, 0.06, 0.055, "#ad8bff", 0);
  orbit2.rotation.z = -0.42;
  const halo = ring(rotor, 1.39, mint, 0, 0.012);
  halo.rotation.y = 0.18;
  const aura = flare(rotor, mint, 4.6, 0.52);
  const beamGlow = flare(coreBase, mint, 1.7, 0.7, 0, 0.55, 0);
  const coreLight = place(rotor, new T.PointLight(mint, 6, 5));
  const chainPanel = display(scene, 3.2, 720, 330, chain.x, 4.2, chain.z);
  const warning = display(scene, 2.94, 640, 110, chain.x, 5.32, chain.z);
  rect(warning.ctx, 3, 3, 634, 104, 23, "#68132a", "#ff6f55");
  label(warning.ctx, "CHAIN HALTED", 320, 59, 65, "#ffdf95", "center");
  warning.obj.visible = false;

  const path = new T.CatmullRomCurve3([
    new V(-1, 1.4, 0.05),
    new V(-0.4, 1.71, 0.25),
    new V(0.36, 1.82, 0.19),
    chain,
  ]);
  const conduit = mesh(
    scene,
    new T.TubeGeometry(path, 36, 0.043, 8),
    basic(mint),
  );
  const sheath = mesh(
    scene,
    new T.TubeGeometry(path, 36, 0.14, 8),
    new T.MeshBasicMaterial({
      color: mint,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }),
  );
  const sparks = Array.from({ length: 6 }, () => flare(scene, mint, 0.52, 1));
  const marketBase = place(scene, new T.Group(), 0, 0, 2.49);
  plinth(marketBase, 1.43, 0.27, "#ba95ff");
  ring(marketBase, 1.18, "#c4a4ff", 0.38, 0.018);
  const marketTicks = ticks(
    marketBase,
    52,
    1.29,
    0.062,
    0.105,
    0.043,
    "#996cff",
    0.45,
  );
  const market = display(scene, 3.38, 720, 330, 0, 1.37, 2.51);
  const marker = flare(market.obj, "#dbc9ff", 0.34, 1);
  let chartPoints = [165, 165];
  marker.renderOrder = 3;
  let halted = false;
  function paintCore(stop: boolean) {
    halted = stop;
    const c = stop ? red : mint;
    const palette = stop
      ? [amber, red, "#920e37", "#ff6833"]
      : ["#cbfff2", "#21ffc0", "#7351ff", "#21c9df"];
    for (let i = 0; i < facets.count; i++) {
      const v = new T.Color(palette[(i + Math.floor(i / 3) * 2) % 4]);
      v.multiplyScalar(0.47 + (0.53 * ((i * 17) % 11)) / 10);
      facets.setXYZ(i, v.r, v.g, v.b);
    }
    facets.needsUpdate = true;
    for (const obj of [aura, beamGlow, orbit, halo, conduit, sheath, ...sparks])
      obj.material.color.set(c);
    edges.material.color.set(stop ? "#ffbb77" : "#b3fffa");
    orbit2.material.color.set(stop ? amber : "#ad8bff");
    coreLight.color.set(c);
    warning.obj.visible = stop;
  }
  paintCore(false);

  function makePhone(p: PlayerState, angle: number) {
    const root = place(scene, new T.Group());
    const body = place(root, new T.Group(), 0, 0.24);
    const color = p.color;
    const base = ring(root, 0.95, color, 0.055, 0.022);
    const human = ring(root, 1.05, gold, 0.12, 0.028);
    const alert = ring(root, 1.15, amber, 0.18, 0.042);
    const glowBase = pool(root, color, 3.8, 0.53);
    mesh(
      root,
      new T.CylinderGeometry(0.91, 0.97, 0.135, 56),
      metal("#162136"),
      0,
      0.088,
    );
    ring(root, 0.82, "#67748a", 0.163, 0.009);
    const selected = ticks(root, 40, 1.09, 0.043, 0.023, 0.12, color, 0.045);
    const outer = box(
      body,
      1.35,
      2.52,
      0.194,
      metal("#8191ab", 0.25),
      0,
      1.26,
      0,
      0.097,
    );
    box(body, 1.31, 2.485, 0.179, basic(color), 0, 1.26, 0.025, 0.089);
    box(body, 1.27, 2.45, 0.176, metal("#070b16"), 0, 1.26, 0.041, 0.088);
    box(body, 0.5, 0.5, 0.078, metal("#35435b"), -0.318, 2.122, -0.105, 0.039);
    for (const dx of [-0.42, -0.22]) {
      mesh(
        body,
        new T.CylinderGeometry(0.087, 0.087, 0.07, 16),
        metal("#05081b"),
        dx,
        2.16,
        -0.16,
      ).rotation.x = Math.PI / 2;
    }
    box(body, 0.04, 0.32, 0.073, metal("#cadbf8"), 0.68, 1.71, 0, 0.017);
    const face = display(body, 1.18, 380, 740, 0, 1.26, 0.134);
    face.obj.material.depthWrite = true;
    face.obj.material.alphaTest = 0.2;
    const banner = display(root, 2.45, 700, 140, 0, 3.3, 0);
    const trace = box(root, 0.017, 0.011, 2.03, basic(color), 0, 0.017, 0);
    trace.material.transparent = true;
    trace.material.opacity = 0.52;
    const target = new V();
    return {
      root,
      body,
      face,
      base,
      human,
      alert,
      selected,
      glowBase,
      banner,
      trace,
      outer,
      target,
      angle,
      goal: angle,
      sleep: false,
      key: "",
    };
  }
  type Phone = ReturnType<typeof makePhone>;
  const phones = new Map<string, Phone>();
  let selectedId = "",
    hovered = "";
  const focus = new V(0, 0.63, 0);
  const target = new V().copy(focus);
  let zoomFactor = 1;
  const homeDistance = 22;

  function layout(snapshot: WorldSnapshot) {
    const ids = new Set(snapshot.players.map((p) => p.id));
    for (const [id, phone] of phones) {
      if (!ids.has(id)) {
        disposeTree(phone.root, glow.map);
        phones.delete(id);
      }
    }
    // Keep a gap behind the holograms in the home view. Alternate new
    // seats around the front so existing phones take the shortest path.
    const n = snapshot.players.length;
    snapshot.players.forEach((p, i) => {
      const seat = i <= Math.floor(n / 2) ? -i : n - i;
      const degrees =
        n === 5
          ? [0, -82, -126, 126, 82][i]!
          : n <= 4
            ? (seat * 360) / n
            : ((seat + (n % 2 === 0 ? 0.5 : 0)) * 252) / (n - 1);
      const angle = (degrees * Math.PI) / 180;
      let phone = phones.get(p.id);
      if (!phone) {
        phone = makePhone(p, angle);
        phones.set(p.id, phone);
      }
      phone.goal = angle;
      phone.sleep = p.sleeping;
      const cards = snapshot.cards
        .filter((c) => c.ownerId === p.id)
        .sort((a, b) => b.estimatedValueMinor - a.estimatedValueMinor);
      phone.alert.visible =
        p.sleeping &&
        cards.some((c) => c.status === "minted" && c.noticeActive);
      phone.human.visible = p.controlledByHuman;
      phone.base.material.color.set(p.controlledByHuman ? mint : p.color);
      phone.glowBase.material.color.copy(phone.base.material.color);
      const key = [
        p.handle,
        p.usdcMinor,
        p.sleeping,
        p.controlledByHuman,
        cards.length,
        cards.filter((c) => c.status === "minted").length,
        ...cards.slice(0, 6).map((c) => c.rarity),
      ].join(":");
      if (key !== phone.key) {
        phone.key = key;
        screen(phone.face.ctx, p, cards);
        phone.face.map.needsUpdate = true;
        const { ctx, map, obj } = phone.banner;
        obj.visible = p.sleeping || p.controlledByHuman;
        ctx.clearRect(0, 0, 700, 140);
        if (p.controlledByHuman) {
          rect(ctx, 5, 8, 690, 120, 58, "#07362d", mint);
          label(
            ctx,
            "PLAYING AS YOU",
            p.sleeping ? 298 : 350,
            72,
            p.sleeping ? 56 : 65,
            mint,
            "center",
          );
          if (p.sleeping) label(ctx, "ZzZ", 610, 72, 57, "#b5cdff", "center");
        }
        if (p.sleeping && !p.controlledByHuman)
          label(ctx, "ZzZ", 350, 70, 102, "#b5cdff", "center");
        map.needsUpdate = true;
      }
    });
    positionPhones(0, 0);
  }

  function positionPhones(dt: number, t: number) {
    const ease = 1 - Math.exp(-dt * 7);
    for (const [id, p] of phones) {
      const diff = p.goal - p.angle;
      p.angle += Math.atan2(Math.sin(diff), Math.cos(diff)) * ease;
      const x = Math.sin(p.angle),
        z = Math.cos(p.angle);
      p.root.position.set(x * 6.12, 0, z * 6.12);
      p.trace.position.set(-x * 1.94, 0.017, -z * 1.94);
      p.trace.rotation.y = p.angle;
      p.body.rotation.order = "YXZ";
      p.body.rotation.y = -x * 0.32;
      p.body.rotation.x +=
        ((p.sleep ? -0.875 : -0.19) - p.body.rotation.x) * ease;
      const scale =
        (phones.size > 10 ? 0.73 : phones.size > 8 ? 0.84 : 0.97) *
        (id === hovered ? 1.115 : 1);
      p.body.scale.setScalar(T.MathUtils.lerp(p.body.scale.x, scale, ease));
      p.body.position.y = 0.26 + Math.sin(t * 1.7 + p.angle) * 0.048;
      p.target
        .set(0, 1.28, 0.15)
        .multiplyScalar(p.body.scale.x)
        .applyQuaternion(p.body.quaternion)
        .add(p.body.position)
        .add(p.root.position);
      p.base.scale.setScalar(id === hovered ? 1.08 : 1);
      p.selected.visible = id === selectedId || id === hovered;
      p.selected.rotation.y = t * 0.38;
      p.human.scale.setScalar(1.05 + 0.048 * Math.sin(t * 4));
      p.alert.scale.setScalar(1 + 0.12 * Math.sin(t * 5));
      p.glowBase.material.opacity = p.human.visible
        ? 0.95
        : id === hovered
          ? 0.83
          : 0.5;
      p.banner.obj.position.y =
        (p.sleep ? 2.5 : phones.size > 8 ? 2.88 : 3.08) +
        0.065 * Math.sin(t * 2);
      p.banner.obj.quaternion.copy(camera.quaternion);
    }
  }

  // Transient objects own their geometries and materials. The radial sprite map is shared.
  type Effect = {
    obj: T.Object3D;
    age: number;
    seconds: number;
    animate: (progress: number) => void;
  };
  const effects = new Set<Effect>();
  function animate(
    obj: T.Object3D,
    seconds: number,
    update: (progress: number) => void,
    delay = 0,
  ) {
    obj.visible = false;
    effects.add({ obj, age: -delay, seconds, animate: update });
  }

  function burst(pos: T.Vector3, color: string, size = 1) {
    const obj = place(scene, new T.Group());
    obj.position.copy(pos);
    const flash = flare(obj, color, 2, 1);
    const wave = ring(obj, 0.75, color, 0, 0.024);
    wave.material.transparent = true;
    animate(obj, 0.49, (k) => {
      wave.material.opacity = flash.material.opacity = 1 - k;
      obj.scale.setScalar(size * (0.22 + 1.4 * k));
      wave.quaternion.copy(camera.quaternion);
    });
  }

  function cardObject(color: string, foil = false, offer = false) {
    const obj = place(scene, new T.Group());
    const frame = basic(foil ? gold : color);
    frame.transparent = offer;
    frame.opacity = offer ? 0.32 : 1;
    frame.depthWrite = !offer;
    box(obj, 0.62, 0.86, 0.062, frame, 0, 0, 0, 0.03);
    const inner = new T.MeshBasicMaterial({
      color: "#141930",
      transparent: offer,
      opacity: offer ? 0.48 : 1,
    });
    box(obj, 0.55, 0.79, 0.07, inner, 0, 0, 0, 0.032);
    const gem = mesh(
      obj,
      new T.OctahedronGeometry(0.196),
      metal(color),
      0,
      0.064,
      0.05,
    );
    gem.scale.y = 1.28;
    box(obj, 0.32, 0.03, 0.02, basic(color), 0, -0.254, 0.05);
    if (offer) {
      const dots = [];
      for (let i = 0; i < 16; i++)
        for (const s of [-1, 1])
          dots.push(
            s * 0.32,
            i * 0.055 - 0.41,
            0.06,
            i * 0.042 - 0.31,
            s * 0.44,
            0.06,
          );
      place(
        obj,
        new T.Points(
          new T.BufferGeometry().setAttribute(
            "position",
            new T.Float32BufferAttribute(dots, 3),
          ),
          new T.PointsMaterial({ color, size: 0.05 }),
        ),
      );
    }
    const light = flare(obj, foil ? gold : color, 1.58, 0.65);
    return { obj, frame, light };
  }
  function coin(color: string, scale = 1) {
    const obj = place(scene, new T.Group());
    const disc = mesh(
      obj,
      new T.CylinderGeometry(0.225, 0.225, 0.07, 32),
      basic(color),
    );
    disc.rotation.x = Math.PI / 2;
    const face = display(obj, 0.4, 100, 100, 0, 0, 0.04);
    rect(face.ctx, 2, 2, 96, 96, 48, "#0a1e34", color);
    label(face.ctx, "$", 50, 54, 76, color, "center");
    flare(obj, color, 1.25, 0.78);
    obj.scale.setScalar(scale);
    return obj;
  }
  function packet() {
    const obj = place(scene, new T.Group());
    const tint = basic(amber);
    box(obj, 0.42, 0.55, 0.064, tint, 0, 0, 0, 0.032);
    box(obj, 0.36, 0.49, 0.032, basic("#512813"), 0, 0, 0.04);
    box(obj, 0.19, 0.15, 0.025, tint, 0, -0.046, 0.075);
    mesh(obj, new T.TorusGeometry(0.066, 0.018, 6, 16), tint, 0, 0.058, 0.075);
    const lock = ring(obj, 0.38, amber, 0, 0.016);
    lock.rotation.x = 0;
    const light = flare(obj, amber, 1.25, 0.65);
    return { obj, tint, lock, light, arrival: 1 };
  }
  const pending = new Map<number, ReturnType<typeof packet>>();
  function syncQueue(snapshot: WorldSnapshot, events: SimEvent[]) {
    const active = new Set(snapshot.pendingTxs.map((tx) => tx.id));
    for (const [id, p] of pending) {
      if (active.has(id)) continue;
      pending.delete(id);
      p.tint.color.set(mint);
      p.lock.material.color.set(mint);
      p.light.material.color.set(mint);
      const start = p.obj.position.clone();
      animate(p.obj, 0.65, (k) => {
        p.obj.position.lerpVectors(start, chain, k * k);
        p.obj.scale.setScalar(1.2 * (1 - k * k));
        p.light.material.opacity = 1;
        if (k === 1) burst(chain, mint);
      });
    }
    for (const tx of snapshot.pendingTxs) {
      if (pending.has(tx.id)) continue;
      const p = packet();
      if (
        events.some(
          (e) =>
            e.kind === "tx_queued" &&
            e.gemIds.includes(tx.gemId) &&
            phones.has(e.fromPlayerId ?? ""),
        )
      ) {
        p.arrival = -1.16;
        p.obj.visible = false;
        p.obj.position.copy(chain);
      }
      pending.set(tx.id, p);
    }
  }

  function arc(
    out: T.Vector3,
    a: T.Vector3,
    b: T.Vector3,
    k: number,
    height: number,
    bend: number,
  ) {
    out.lerpVectors(a, b, k);
    const f = Math.sin(Math.PI * k);
    const side = (bend * f) / Math.max(0.01, Math.hypot(b.x - a.x, b.z - a.z));
    out.x += (b.z - a.z) * side;
    out.z -= (b.x - a.x) * side;
    out.y += height * f;
  }

  function fly(
    obj: T.Group,
    from: T.Vector3,
    to: T.Vector3,
    color: string,
    seconds: number,
    bend: number,
    delay = 0,
    fan = 0,
  ) {
    const flight = place(scene, new T.Group());
    flight.add(obj);
    const tail = Array.from({ length: 7 }, (_, i) =>
      flare(flight, color, 0.21 - i * 0.024, 0.83 - i * 0.1),
    );
    for (const dot of tail) dot.visible = false;
    const height = 1.85 + Math.abs(bend) * 0.46;
    animate(
      flight,
      seconds,
      (k) => {
        arc(obj.position, from, to, k, height, bend);
        obj.position.x += fan * Math.sin(k * Math.PI) * 0.72;
        obj.quaternion.copy(camera.quaternion);
        obj.rotateZ((fan * 0.38 + 0.17) * Math.sin(Math.PI * k));
        obj.rotateY(0.58 * Math.sin(k * tau));
        tail.forEach((dot, i) => {
          const u = k - 0.018 * (i + 1);
          dot.visible = u > 0;
          arc(dot.position, from, to, Math.max(0, u), height, bend);
          dot.position.x += fan * Math.sin(u * Math.PI) * 0.72;
        });
        if (k === 1) burst(to, color, 0.75);
      },
      delay,
    );
  }
  function play(ev: SimEvent, cards: Map<number, CardState>) {
    const from = phones.get(ev.fromPlayerId ?? "")?.target;
    const to = phones.get(ev.toPlayerId ?? "")?.target;
    const card = (i: number) => cards.get(ev.gemIds[i] ?? -1);
    const rarity = (i: number) => RARITY_COLORS[card(i)?.rarity ?? "common"];
    const color = rarity(0);
    switch (ev.kind) {
      case "player_joined":
      case "pack_open":
        if (to)
          for (let i = 0; i < 3; i++)
            fly(
              cardObject(rarity(i)).obj,
              server,
              to,
              rarity(i),
              1.12,
              0,
              i * 0.065,
              i - 1,
            );
        break;
      case "trade":
        if (from && to) {
          fly(cardObject(color).obj, from, to, color, 1.28, 1.55);
          fly(cardObject(rarity(1)).obj, to, from, rarity(1), 1.28, 1.55);
        }
        break;
      case "trade_offer":
        if (from && to) {
          const offer = cardObject(color, false, true);
          fly(offer.obj, from, to, color, 1.55, 0.65);
        }
        break;
      case "sale":
      case "bid_accepted":
      case "reclaim":
        if (from && to) {
          fly(
            cardObject(color, card(0)?.status === "minted").obj,
            from,
            to,
            color,
            1.28,
            1,
          );
          for (let i = 0; i < 4; i++)
            fly(coin(mint), to, from, mint, 1.03, 1.2, 0.095 * i);
          fly(coin(gold, 0.7), to, server, gold, 1.03, -0.52, 0.14);
        }
        break;
      case "bid":
        if (from) fly(coin(cyan, 1.34), from, chain, cyan, 1.12, 0.6);
        break;
      case "mint":
      case "tx_queued": {
        if (!from) break;
        const isMint = ev.kind === "mint";
        const asset = isMint ? cardObject(color) : packet();
        const obj = asset.obj;
        let hit = false;
        animate(obj, isMint ? 2.18 : 1.16, (k) => {
          const t = k * (isMint ? 2.18 : 1.16);
          obj.quaternion.copy(camera.quaternion);
          obj.rotateY(Math.sin(t * 6) * 0.65);
          if (t < 0.68)
            arc(obj.position, from, server, (t / 0.68) ** 2, 1.63, 0.65);
          else if (t < 1.16)
            arc(obj.position, server, chain, (t - 0.68) / 0.48, 1.22, 0);
          else {
            if (!hit) burst(chain, isMint ? gold : amber, 1.55);
            hit = true;
            if ("frame" in asset) {
              asset.frame.color.set(gold);
              asset.light.material.color.setHSL((t * 1.65) % 1, 1, 0.61);
              asset.light.material.opacity = 0.98;
              arc(obj.position, chain, from, (t - 1.16) / 1.02, 1.8, -1);
              if (k === 1) burst(from, gold);
            }
          }
        });
        break;
      }
      case "notice_posted":
      case "notice_cancelled": {
        const dest = to ?? from;
        if (!dest) break;
        const tint = ev.kind === "notice_posted" ? amber : mint;
        const ray = mesh(
          scene,
          new T.CylinderGeometry(0.052, 0.052, 1, 12),
          new T.MeshBasicMaterial({ color: tint, transparent: true }),
        );
        const dir = new V().subVectors(dest, chain);
        ray.position.lerpVectors(chain, dest, 0.5);
        ray.scale.y = dir.length();
        ray.quaternion.setFromUnitVectors(up, dir.normalize());
        animate(ray, 1.15, (k) => {
          ray.material.opacity = Math.sin(k * Math.PI);
        });
        burst(dest, tint, 1.65);
      }
    }
  }

  const panels = [rackPanel, chainPanel, market];
  for (const panel of panels) panel.obj.visible = false;
  function update(snapshot: WorldSnapshot, events: SimEvent[], reset = false) {
    const m = snapshot.metrics;
    if (reset || events.some((e) => e.kind === "sim_reset")) {
      for (const effect of effects) disposeTree(effect.obj, glow.map);
      effects.clear();
      for (const p of pending.values()) disposeTree(p.obj, glow.map);
      pending.clear();
      focus.copy(target);
    }
    layout(snapshot);
    if (halted !== m.chainHalted) paintCore(m.chainHalted);
    panel(rackPanel.ctx, cyan, "WikiGems Server", 292);
    readout(rackPanel.ctx, [
      ["Off-chain cards", String(m.offchainCount)],
      ["Listings", String(m.activeListingsCount)],
      ["Market value", formatUsd(m.totalMarketCapMinor)],
    ]);
    panel(chainPanel.ctx, halted ? amber : mint, "Solana Chain", 330);
    readout(chainPanel.ctx, [
      ["Solana slot", m.slot.toLocaleString("en-US")],
      ["Core NFTs", String(m.mintedCount)],
      ["Sponsor SOL", (m.sponsorSolLamports / 1e9).toFixed(3)],
      ["Treasury USDC", formatUsd(m.treasuryUsdcMinor)],
    ]);
    chartPoints = marketChart(market.ctx, snapshot);
    for (const panel of panels) {
      panel.obj.visible = true;
      panel.map.needsUpdate = true;
    }
    syncQueue(snapshot, events);
    const cards = new Map(snapshot.cards.map((c) => [c.gemId, c]));
    for (const event of events) play(event, cards);
  }

  function select(id: string, look = false) {
    selectedId = id;
    const phone = phones.get(id);
    if (phone && look) focus.copy(target).lerp(phone.target, 0.19);
  }
  const pointer = new T.Vector2();
  const ray = new T.Raycaster();
  let press: PointerEvent | undefined;
  function pick(e: PointerEvent) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((e.clientY - bounds.top) / bounds.height) * 2,
    );
    ray.setFromCamera(pointer, camera);
    let result = "",
      min = Infinity;
    for (const [id, p] of phones) {
      const hit = ray.intersectObject(p.outer, false)[0];
      if (hit && hit.distance < min) {
        result = id;
        min = hit.distance;
      }
    }
    return result;
  }
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (press) return;
      hovered = pick(e);
      canvas.style.cursor = hovered ? "pointer" : "grab";
    },
    options,
  );
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      press = e;
      canvas.style.cursor = "grabbing";
    },
    options,
  );
  canvas.addEventListener(
    "pointerup",
    (e) => {
      canvas.style.cursor = "grab";
      if (
        press &&
        press.button === 0 &&
        Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) < 6
      ) {
        const id = pick(e);
        if (id) {
          select(id, true);
          onSelectPlayer(id);
        }
      }
      press = undefined;
    },
    options,
  );
  canvas.addEventListener(
    "pointerleave",
    () => {
      hovered = "";
    },
    options,
  );
  canvas.addEventListener(
    "pointercancel",
    () => {
      press = undefined;
    },
    options,
  );

  function resetView() {
    zoomFactor = 1;
    focus.copy(target);
    controls.target.copy(target);
    camera.position
      .set(0, 0.554, 0.833)
      .normalize()
      .multiplyScalar(homeDistance)
      .add(target);
    controls.update();
  }
  const frame = document.querySelector<HTMLElement>("#frame") ?? canvas;
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const bounds = frame.getBoundingClientRect();
    const fw = Math.max(1, bounds.width),
      fh = Math.max(1, bounds.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    renderer.setSize(w, h, false);
    camera.setViewOffset(
      w,
      h,
      w / 2 - bounds.left - fw / 2,
      h / 2 - bounds.top - fh / 2,
      w,
      h,
    );
    const height = Math.max(11.9, (16.3 * fh) / fw);
    camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan((height * h) / fh / (homeDistance * 2)),
    );
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  resetView();
  observer.observe(frame);
  window.addEventListener("resize", resize, options);
  resize();

  let last = performance.now(),
    time = 0;
  const delta = new V();
  renderer.setAnimationLoop((now) => {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.06));
    time += dt;
    last = now;
    delta
      .subVectors(focus, controls.target)
      .multiplyScalar(1 - Math.exp(-dt * 5));
    camera.position.add(delta);
    controls.target.add(delta);
    if (zoomFactor !== 1) {
      const scale = 1 + (zoomFactor - 1) * (1 - Math.exp(-10 * dt));
      camera.position
        .sub(controls.target)
        .multiplyScalar(scale)
        .add(controls.target);
      zoomFactor /= scale;
      if (Math.abs(zoomFactor - 1) < 0.001) zoomFactor = 1;
    }
    controls.update();
    positionPhones(dt, time);
    dust.rotation.y = time * 0.013;
    if (!halted) {
      crystal.rotation.y += dt * 0.67;
      orbit.rotation.y -= dt * 0.54;
      orbit2.rotation.y += dt * 0.94;
      rotor.position.y = chain.y + 0.08 * Math.sin(time * 1.6);
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * (halted ? 5 : 2));
    crystal.material.color.setScalar(halted ? 0.48 + 0.52 * pulse : 1);
    aura.material.opacity = halted ? 0.42 + 0.52 * pulse : 0.57 + 0.14 * pulse;
    coreLight.intensity = 4 + pulse * 5;
    warning.obj.material.opacity = 0.7 + 0.3 * pulse;
    marketTicks.rotation.y = -time * 0.33;
    const scan = Math.min(1, (time % 3) / 2.3);
    const sample = scan * (chartPoints.length - 1);
    const low = Math.floor(sample);
    const y = T.MathUtils.lerp(
      chartPoints[low]!,
      chartPoints[Math.ceil(sample)]!,
      sample - low,
    );
    marker.position.set((scan - 0.5) * 3.042, ((165 - y) * 3.38) / 720, 0.02);
    marker.scale.setScalar(0.23 + 0.26 * pulse);
    market.obj.position.y = 1.81 + 0.04 * Math.sin(time * 2);
    for (const board of [...panels, warning])
      board.obj.quaternion.copy(camera.quaternion);
    sparks.forEach((s, i) =>
      path.getPoint((time * (halted ? 0.06 : 0.56) + i / 6) % 1, s.position),
    );
    let index = 0;
    for (const p of pending.values()) {
      const layer = Math.floor(index / 10);
      const n = Math.min(10, pending.size - layer * 10);
      const a = time * 0.56 + ((index % 10) / n) * tau + layer * 0.42;
      const r = 1.72 + layer * 0.44;
      p.arrival = Math.min(1, p.arrival + dt);
      p.obj.visible = p.arrival >= 0;
      const d = Math.min(1, Math.max(0, p.arrival) * 3.5);
      p.obj.position.set(
        chain.x + d * r * Math.sin(a),
        chain.y + d * (0.58 * Math.sin(a + 0.6) + 0.28 * layer),
        chain.z + d * r * Math.cos(a),
      );
      p.obj.quaternion.copy(camera.quaternion);
      p.lock.scale.setScalar(1 + 0.15 * Math.sin(time * 5 + index++));
      p.light.material.opacity = 0.52 + 0.35 * pulse;
    }
    for (const effect of effects) {
      effect.age += dt;
      if (effect.age < 0) continue;
      effect.obj.visible = true;
      const k = Math.min(1, effect.age / effect.seconds);
      effect.animate(k);
      if (k === 1) {
        effects.delete(effect);
        disposeTree(effect.obj, glow.map);
      }
    }
    renderer.render(scene, camera);
  });
  return {
    update,
    select,
    resetView,
    zoom: (scale: number) => {
      zoomFactor = scale;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      listeners.abort();
      observer.disconnect();
      controls.dispose();
      disposeTree(scene, glow.map);
      glow.map.dispose();
      renderer.dispose();
    },
  };
}
