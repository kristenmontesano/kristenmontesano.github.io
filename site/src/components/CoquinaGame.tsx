import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  BEACH_W,
  BILL_SAFE,
  CoquinaSim,
  FEED_D,
  HOLD_D,
  FOOT_ROOT,
  REST_D,
  SIPHON_LEN,
  TIDE_SECS,
  sandZ,
  starsFor,
  type Bird,
} from "./coquinaSim";
import { ExitFullPage } from "./ExitFullPage";
import { useFullPage } from "./useFullPage";

const STEP = 1 / 120;
const BEST_KEY = "kris10.coquina.best";
const CANVAS_W = 720;
const CANVAS_H = 450;
const VIEW_W = 300;
const ZOOM = CANVAS_W / VIEW_W;
const COL = 6;
const POP_MS = 900;
const PUFF_MS = 550;
const MOTES = 60;
/** Pointer-locked mouse pixels that make one full pad of movement. */
const MOUSE_PX = 240;
const MAP_X0 = 250;
const MAP_X1 = 1400;

const C = {
  cream: "#fff8f0",
  ink: "#2b1d22",
  muted: "#7a6069",
  pink: "#ff3f8e",
  orange: "#ff7a2e",
  sea: "#1f8fb0",
  seaDeep: "#136f8c",
  skyTop: "#8fd8f2",
  skyLow: "#fff1dc",
  sun: "#ffe27a",
  cloud: "rgba(255, 255, 255, 0.85)",
  sandDry: "#f6e2b8",
  sandMid: "#e9c58f",
  sandDeep: "#c99a62",
  speckDark: "rgba(120, 82, 46, 0.35)",
  speckLight: "rgba(255, 255, 255, 0.55)",
  speckPink: "rgba(255, 143, 191, 0.35)",
  foot: "#ffd6c9",
  footEdge: "#e8998c",
  footAnchor: "#ff9db5",
  mantle: "#ffb8a6",
  siphon: "rgba(255, 228, 214, 0.95)",
  siphonEdge: "#e0a594",
  birdBack: "#b9b0aa",
  birdWing: "#8f8580",
  fish: "#c9d6de",
  fishBelly: "#ffd75e",
  plankton: "#7fd36b",
  diatom: "#f7d25c",
};

const PALETTES = [
  { base: "#d9b8f0", ray: "#9d6cc9", edge: "#6f4a92" },
  { base: "#ffd0b0", ray: "#ff8a5c", edge: "#b8563a" },
  { base: "#ffeaa0", ray: "#f2b13b", edge: "#a77421" },
  { base: "#ffc2d9", ray: "#ff6fa5", edge: "#b23d6c" },
  { base: "#fff6ec", ray: "#a6c8e8", edge: "#6d86a3" },
];

type Mode = "ready" | "playing" | "paused" | "done";

type Hud = {
  mode: Mode;
  secs: number;
  food: number;
  rising: boolean;
  best: number | null;
  newBest: boolean;
};

type Pop = {
  x: number;
  y: number;
  /** World-space pops are anchored to the beach; screen-space ones to the canvas. */
  screen: boolean;
  text: string;
  born: number;
  color: string;
};

type Puff = { x: number; z: number; vx: number; vz: number; born: number; sand: boolean };

type Mote = { x: number; z: number; seed: number; live: boolean };

type View = { cx: number; cz: number };

type Api = {
  start: () => void;
  pause: () => void;
  resume: () => void;
  surf: () => void;
};

const CONTROLS = [
  { icon: "down", how: "Drag down", what: "push your foot in" },
  { icon: "wiggle", how: "Wiggle ↔", what: "anchor foot, loosen sand" },
  { icon: "up", how: "Drag up", what: "pull yourself under" },
  { icon: "surf", how: "Swipe 2 fingers", what: "jump out and surf" },
  { icon: "still", how: "Hold still", what: "eat plankton" },
] as const;

/** How far a two-finger swipe must travel, in pixels, before it counts. */
const SWIPE_PX = 56;

const START_HINT = "Press Start, then follow these hints";

type Hint = { text: string; step: number };

function digHint(sim: CoquinaSim, prefix: string): Hint {
  if (sim.foot < 8) return { text: `${prefix}Drag down to push your foot into the sand`, step: 0 };
  if (sim.anchor < 0.55) {
    return { text: `${prefix}Wiggle side to side to swell your foot into an anchor`, step: 1 };
  }
  return { text: `${prefix}Drag up to pull yourself under`, step: 2 };
}

/** The one move that makes the most sense right now. */
function coach(sim: CoquinaSim, surf: string): Hint {
  if (sim.stun > 0) return { text: "Ouch! Shake it off…", step: -1 };
  if (sim.h > 0.5) return { text: "Wheee! Drag down to grab the sand as you land", step: 0 };
  if (sim.fish.active && sim.siphon > 0.2) {
    return { text: "Fish! Wiggle to pull your siphons in", step: 1 };
  }
  const stalked = sim.birds.some((b) => b.mode !== "run");
  if (stalked && sim.d < BILL_SAFE) return digHint(sim, "Bird! Dig deeper. ");
  const depth = sim.waterAt(sim.x).depth;
  if (sim.d < FEED_D || (sim.d < HOLD_D && depth < 0.5)) return digHint(sim, "");
  if (sim.x < sim.shore - 60) {
    return { text: `Too far out to sea. As a wave rushes in, ${surf} to ride it up`, step: 3 };
  }
  // During a falling tide the swash keeps reaching less far, so a clam that waits
  // until it is dry is already above where the next backwash can carry it.
  const span = Math.max(1, sim.edge - sim.shore);
  const upBeach = (sim.x - sim.shore) / span;
  if (!sim.rising && sim.x > sim.shore + 24 && (sim.x > sim.edge + 8 || upBeach > 0.45)) {
    if (sim.phase === "back" && depth > 0.5) {
      return { text: `Tide’s falling! ${surf} to ride the water back down`, step: 3 };
    }
    return { text: `Tide’s falling. When the water pulls back, ${surf} to ride it down`, step: 3 };
  }
  if (depth < 0.5 && sim.wetness(sim.x) < 0.4) {
    return { text: `High and dry! When the next wave pulls back, ${surf}`, step: 3 };
  }
  if (sim.siphon > 0.9 && sim.siphonTipDepth > 0.5) {
    return { text: `Too deep to reach the water. ${surf} to wriggle shallower`, step: 3 };
  }
  if (sim.eatRate > 0) return { text: "Yum! Stay still and keep slurping", step: 4 };
  if (depth > 0.5) return { text: "Hold still to stick your siphons up and eat", step: 4 };
  return { text: "Waiting for a wave. Hold still to eat once it washes over you", step: 4 };
}

function ControlIcon({ icon }: { icon: (typeof CONTROLS)[number]["icon"] }) {
  const paths = {
    down: "M12 3v17M6 14l6 6 6-6",
    up: "M12 21V4M6 10l6-6 6 6",
    wiggle: "M2 12h2l2.5-6 3 12 3-12 3 12 3-12 2.5 6h1",
    surf: "M3 8h11M10 4.5 14.5 8 10 11.5M3 16h11M10 12.5 14.5 16 10 19.5M18 6v12",
    still: "M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5M4 12a8 8 0 0 1 16 0 8 8 0 0 1-16 0",
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={paths[icon]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const VERDICTS = [
  "",
  "You survived the tide! Mostly by being a rock.",
  "A wobbly little wiggler.",
  "Respectable filter feeding.",
  "A seasoned tide rider. Surf’s up!",
  "Coquina perfection.",
];

function formatTime(secs: number) {
  const s = Math.max(0, Math.ceil(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function readBest() {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeBest(food: number) {
  try {
    localStorage.setItem(BEST_KEY, String(food));
  } catch {
    // Private browsing can refuse storage; the best score just won't stick.
  }
}

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const sx = (v: View, x: number) => CANVAS_W / 2 + (x - v.cx) * ZOOM;
const sy = (v: View, z: number) => CANVAS_H * 0.5 - (z - v.cz) * ZOOM;
const wx = (v: View, px: number) => v.cx + (px - CANVAS_W / 2) / ZOOM;

/** Shell-local coordinates (y down, anterior to the right) to world space. */
function localToWorld(sim: CoquinaSim, lx: number, ly: number) {
  const a = -sim.theta;
  const dx = lx * Math.cos(a) - ly * Math.sin(a);
  const dy = lx * Math.sin(a) + ly * Math.cos(a);
  return { x: sim.x + dx, z: sim.z - dy };
}

function siphonTip(sim: CoquinaSim) {
  const len = SIPHON_LEN * sim.siphon;
  return localToWorld(sim, -13 - 0.25 * len, -6 - len);
}

function drawSky(ctx: CanvasRenderingContext2D, v: View, now: number, still: boolean) {
  const g = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  g.addColorStop(0, C.skyTop);
  g.addColorStop(0.6, C.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = "rgba(255, 226, 122, 0.35)";
  ctx.beginPath();
  ctx.arc(CANVAS_W - 92, 78, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.sun;
  ctx.beginPath();
  ctx.arc(CANVAS_W - 92, 78, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.cloud;
  const span = CANVAS_W + 240;
  for (let i = 0; i < 4; i += 1) {
    const drift = still ? 0 : now * 0.004;
    const px = ((((i * 270 - v.cx * 0.15 + drift) % span) + span) % span) - 120;
    const py = 54 + (i % 2) * 34;
    ctx.beginPath();
    ctx.ellipse(px, py, 38, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(px + 20, py - 7, 22, 10, 0, 0, Math.PI * 2);
    ctx.ellipse(px - 18, py - 4, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSand(ctx: CanvasRenderingContext2D, v: View, sim: CoquinaSim) {
  ctx.beginPath();
  ctx.moveTo(-COL, CANVAS_H + 2);
  for (let px = -COL; px <= CANVAS_W + COL; px += COL) {
    ctx.lineTo(px, sy(v, sandZ(wx(v, px))));
  }
  ctx.lineTo(CANVAS_W + COL, CANVAS_H + 2);
  ctx.closePath();
  const top = sy(v, sandZ(v.cx));
  const g = ctx.createLinearGradient(0, top - 30, 0, top + 220);
  g.addColorStop(0, C.sandDry);
  g.addColorStop(0.3, C.sandMid);
  g.addColorStop(1, C.sandDeep);
  ctx.fillStyle = g;
  ctx.fill();

  for (let px = -COL; px <= CANVAS_W + COL; px += COL) {
    const x = wx(v, px + COL / 2);
    const wet = sim.wetness(x);
    if (wet < 0.02) continue;
    const y = sy(v, sandZ(x));
    ctx.fillStyle = `rgba(150, 104, 58, ${0.32 * wet})`;
    ctx.fillRect(px, y, COL + 0.5, 8 * ZOOM);
    ctx.fillStyle = `rgba(150, 104, 58, ${0.14 * wet})`;
    ctx.fillRect(px, y + 8 * ZOOM, COL + 0.5, 8 * ZOOM);
  }

  const x0 = wx(v, 0) - 5;
  const x1 = wx(v, CANVAS_W) + 5;
  for (let i = Math.floor(x0 / 5); i <= x1 / 5; i += 1) {
    for (let k = 0; k < 5; k += 1) {
      const x = i * 5 + hash(i * 1.3 + k) * 5;
      const z = sandZ(x) - 1 - hash(i * 3.7 + k * 19.3) * 110;
      const r = (0.5 + hash(i * 13.1 + k * 7.7) * 0.9) * ZOOM;
      ctx.fillStyle = k % 3 === 0 ? C.speckDark : k % 3 === 1 ? C.speckLight : C.speckPink;
      ctx.fillRect(sx(v, x) - r / 2, sy(v, z) - r / 2, r, r);
    }
    if (hash(i * 0.77) > 0.95) {
      const x = i * 5 + 2;
      const z = sandZ(x) - 18 - hash(i * 5.1) * 70;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
      ctx.lineWidth = 1.2 * ZOOM;
      ctx.beginPath();
      ctx.arc(sx(v, x), sy(v, z), 2.4 * ZOOM, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  }
}

function drawHalo(ctx: CanvasRenderingContext2D, v: View, sim: CoquinaSim) {
  if (sim.d <= REST_D + 1 || sim.h > 0.5) return;
  const cx = sx(v, sim.x);
  const cy = sy(v, sim.z);
  const r = (26 + 10 * sim.fluid) * ZOOM;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, `rgba(255, 246, 222, ${0.2 + 0.45 * sim.fluid})`);
  g.addColorStop(1, "rgba(255, 246, 222, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // The burrow above a buried clam stays a little darker until the sand settles.
  const surf = sy(v, sandZ(sim.x));
  if (cy - 11 * ZOOM > surf) {
    ctx.fillStyle = "rgba(150, 104, 58, 0.16)";
    ctx.fillRect(cx - 18 * ZOOM, surf, 18 * ZOOM, cy - surf);
  }
}

function shellPath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(-4, -11);
  ctx.quadraticCurveTo(10, -9, 17, 0);
  ctx.quadraticCurveTo(15, 9, 2, 11);
  ctx.quadraticCurveTo(-11, 11, -16, 4);
  ctx.quadraticCurveTo(-17, -4, -4, -11);
  ctx.closePath();
}

function drawFoot(ctx: CanvasRenderingContext2D, sim: CoquinaSim, now: number, still: boolean) {
  const len = sim.foot;
  const rootX = 3;
  const rootY = FOOT_ROOT - 2;
  const tipY = FOOT_ROOT + len;
  const free = sim.tipDepth < 1;
  const wob = still || !free ? 0 : Math.sin(now / 90) * len * 0.18;
  const midX = rootX + wob;
  const tipX = rootX + wob * 0.4;
  const pts: { x: number; y: number; w: number }[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const t = i / 10;
    const x = (1 - t) ** 2 * rootX + 2 * (1 - t) * t * midX + t * t * tipX;
    const y = (1 - t) ** 2 * rootY + 2 * (1 - t) * t * ((rootY + tipY) / 2) + t * t * tipY;
    pts.push({ x, y, w: 3.6 - 1.6 * t });
  }
  ctx.fillStyle = C.foot;
  ctx.strokeStyle = C.footEdge;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[Math.min(pts.length - 1, i + 1)];
    const r = pts[Math.max(0, i - 1)];
    const nx = -(q.y - r.y);
    const ny = q.x - r.x;
    const nl = Math.hypot(nx, ny) || 1;
    const px = p.x + (nx / nl) * p.w;
    const py = p.y + (ny / nl) * p.w;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    const q = pts[Math.min(pts.length - 1, i + 1)];
    const r = pts[Math.max(0, i - 1)];
    const nx = -(q.y - r.y);
    const ny = q.x - r.x;
    const nl = Math.hypot(nx, ny) || 1;
    ctx.lineTo(p.x - (nx / nl) * p.w, p.y - (ny / nl) * p.w);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const bulbR = 2.2 + 4.2 * sim.bulb;
  ctx.fillStyle = sim.anchored ? C.footAnchor : C.foot;
  ctx.beginPath();
  ctx.ellipse(tipX, tipY, bulbR, bulbR * 0.85 + 1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (sim.bulb > 0.2) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.beginPath();
    ctx.arc(tipX - bulbR * 0.35, tipY - bulbR * 0.3, bulbR * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSiphons(ctx: CanvasRenderingContext2D, sim: CoquinaSim, now: number, still: boolean) {
  if (sim.siphon < 0.04) return;
  const len = SIPHON_LEN * sim.siphon;
  const sway = still ? 0 : Math.sin(now / 420) * 0.8 * sim.siphon;
  const tubes = [
    { bx: -12, by: -7, l: len, r: 1.7 },
    { bx: -15, by: -3, l: len * 0.78, r: 1.4 },
  ];
  ctx.lineCap = "round";
  for (const t of tubes) {
    const tx = t.bx - 0.25 * t.l + sway;
    const ty = t.by - t.l;
    ctx.strokeStyle = C.siphonEdge;
    ctx.lineWidth = t.r * 2 + 1;
    ctx.beginPath();
    ctx.moveTo(t.bx, t.by);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = C.siphon;
    ctx.lineWidth = t.r * 2;
    ctx.stroke();
    ctx.fillStyle = C.siphonEdge;
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2 + now / 600;
      ctx.beginPath();
      ctx.arc(tx + Math.cos(a) * t.r, ty + Math.sin(a) * 0.6, 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawShell(ctx: CanvasRenderingContext2D, sim: CoquinaSim) {
  const pal = PALETTES[sim.palette];
  ctx.save();
  ctx.translate(0, 1.4 * sim.gap);
  shellPath(ctx);
  ctx.fillStyle = C.mantle;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.scale(1, 1 - 0.05 * (1 - sim.gap));
  shellPath(ctx);
  ctx.fillStyle = pal.base;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let k = 0; k < 9; k += 1) {
    const a = Math.PI * (0.12 + (k / 8) * 0.9);
    ctx.strokeStyle = pal.ray;
    ctx.globalAlpha = k % 2 ? 0.55 : 0.3;
    ctx.lineWidth = k % 3 === 0 ? 3.4 : 2;
    ctx.beginPath();
    ctx.moveTo(-4, -11);
    ctx.lineTo(-4 + Math.cos(a) * 40, -11 + Math.sin(a) * 40);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 0.6;
  for (let r = 8; r <= 30; r += 5) {
    ctx.beginPath();
    ctx.arc(-4, -11, r, Math.PI * 0.05, Math.PI * 1.05);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.beginPath();
  ctx.ellipse(4, -5, 7, 2.2, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  shellPath(ctx);
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 1.2;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

function drawClam(
  ctx: CanvasRenderingContext2D,
  v: View,
  sim: CoquinaSim,
  now: number,
  still: boolean,
) {
  const cx = sx(v, sim.x);
  const cy = sy(v, sim.z);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-sim.theta);
  ctx.scale(ZOOM, ZOOM);
  drawFoot(ctx, sim, now, still);
  drawSiphons(ctx, sim, now, still);
  drawShell(ctx, sim);
  ctx.restore();

  if (sim.stun > 0) {
    ctx.fillStyle = C.orange;
    for (let k = 0; k < 3; k += 1) {
      const a = now / 180 + (k * Math.PI * 2) / 3;
      const px = cx + Math.cos(a) * 16 * ZOOM;
      const py = cy - 18 * ZOOM + Math.sin(a) * 4 * ZOOM;
      ctx.beginPath();
      for (let p = 0; p < 10; p += 1) {
        const r = p % 2 ? 2.4 : 6;
        const pa = (p / 10) * Math.PI * 2 - Math.PI / 2;
        ctx.lineTo(px + Math.cos(pa) * r, py + Math.sin(pa) * r);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawWater(
  ctx: CanvasRenderingContext2D,
  v: View,
  sim: CoquinaSim,
  now: number,
  still: boolean,
) {
  const tops: { px: number; top: number; base: number; depth: number }[] = [];
  for (let px = -COL; px <= CANVAS_W + COL; px += COL) {
    const x = wx(v, px);
    const depth = sim.waterAt(x).depth;
    const sz = sandZ(x);
    const rip =
      still || depth < 0.3 ? 0 : Math.sin(x * 0.09 + now * 0.004) * Math.min(1.2, depth * 0.15);
    tops.push({
      px,
      top: sy(v, depth > 0.05 ? sz + depth + rip : sz),
      base: sy(v, sz),
      depth,
    });
  }
  if (!tops.some((t) => t.depth > 0.05)) return;
  ctx.beginPath();
  ctx.moveTo(tops[0].px, tops[0].top);
  for (const t of tops) ctx.lineTo(t.px, t.top);
  for (let i = tops.length - 1; i >= 0; i -= 1) ctx.lineTo(tops[i].px, tops[i].base);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, sy(v, sim.tideZ + 10), 0, sy(v, sim.tideZ - 70));
  g.addColorStop(0, "rgba(130, 222, 232, 0.5)");
  g.addColorStop(1, "rgba(24, 132, 168, 0.72)");
  ctx.fillStyle = g;
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  let pen = false;
  for (const t of tops) {
    if (t.depth > 0.3) {
      if (pen) ctx.lineTo(t.px, t.top);
      else ctx.moveTo(t.px, t.top);
      pen = true;
    } else {
      pen = false;
    }
  }
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  if (sim.phase === "up" || sim.phase === "back") {
    const fade = sim.phase === "back" ? 1 - sim.phaseQ * 0.6 : 1;
    for (let k = 0; k < 8; k += 1) {
      const x = sim.front - k * 4.5;
      const z = sandZ(x) + 1 + (still ? 0 : Math.sin(now / 120 + k) * 0.6);
      ctx.beginPath();
      ctx.arc(sx(v, x), sy(v, z), (2.6 - k * 0.25) * ZOOM * fade, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (sim.phase === "approach") {
    const crest = sim.shore - 170 * (1 - sim.phaseQ);
    const cz = sandZ(crest) + sim.waterAt(crest).depth;
    const size = sim.wave.big ? 1.5 : 1;
    for (let k = -3; k <= 3; k += 1) {
      ctx.beginPath();
      ctx.arc(
        sx(v, crest + k * 4),
        sy(v, cz - Math.abs(k) * 0.6),
        (2.2 - Math.abs(k) * 0.3) * ZOOM * size,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
}

function spawnMote(m: Mote, v: View, sim: CoquinaSim) {
  for (let tries = 0; tries < 6; tries += 1) {
    const x = v.cx + (Math.random() - 0.5) * VIEW_W * 1.1;
    const depth = sim.waterAt(x).depth;
    if (depth > 1.5) {
      m.x = x;
      m.z = sandZ(x) + 0.5 + Math.random() * (depth - 1);
      m.live = true;
      return;
    }
  }
  m.live = false;
}

function updateMotes(motes: Mote[], v: View, sim: CoquinaSim, dt: number, now: number) {
  const tip = siphonTip(sim);
  for (const m of motes) {
    if (!m.live) {
      if (Math.random() < 0.05) spawnMote(m, v, sim);
      continue;
    }
    const w = sim.waterAt(m.x);
    if (w.depth < 1 || Math.abs(m.x - v.cx) > VIEW_W * 0.7) {
      spawnMote(m, v, sim);
      continue;
    }
    m.x += (w.u * 0.85 + Math.sin(now * 0.001 + m.seed) * 3) * dt;
    m.z += Math.sin(now * 0.0013 + m.seed * 2) * 2 * dt;
    if (sim.eatRate > 0) {
      const dx = tip.x - m.x;
      const dz = tip.z - m.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.5) {
        m.live = false;
        continue;
      }
      if (dist < 45) {
        const speed = 60 * (1 - dist / 45) + 25;
        m.x += (dx / dist) * speed * dt;
        m.z += (dz / dist) * speed * dt;
        continue;
      }
    }
    const sz = sandZ(m.x);
    m.z = Math.max(sz + 0.5, Math.min(sz + w.depth - 0.5, m.z));
  }
}

function drawMotes(ctx: CanvasRenderingContext2D, v: View, motes: Mote[]) {
  for (const m of motes) {
    if (!m.live) continue;
    const px = sx(v, m.x);
    const py = sy(v, m.z);
    if (m.seed > 0.6) {
      ctx.fillStyle = C.diatom;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(m.seed * 6);
      ctx.beginPath();
      ctx.roundRect(-2.4, -1, 4.8, 2, 1);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = C.plankton;
      ctx.beginPath();
      ctx.arc(px, py, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPuffs(ctx: CanvasRenderingContext2D, v: View, puffs: Puff[], now: number) {
  for (const p of puffs) {
    const t = (now - p.born) / PUFF_MS;
    ctx.globalAlpha = 1 - t;
    const px = sx(v, p.x);
    const py = sy(v, p.z);
    if (p.sand) {
      ctx.fillStyle = C.sandDry;
      ctx.fillRect(px - 2, py - 2, 4, 4);
    } else {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 2 + t * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawBird(ctx: CanvasRenderingContext2D, v: View, b: Bird, now: number, still: boolean) {
  const gx = sx(v, b.x);
  const gy = sy(v, sandZ(b.x));
  if (gx < -90 || gx > CANVAS_W + 90) return;
  const moving = Math.abs(b.vx) > 5;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.scale(ZOOM * b.face, ZOOM);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  const swing = moving && !still ? Math.sin(b.stride) * 0.55 : 0;
  for (const s of [-1, 1]) {
    const a = swing * s;
    ctx.beginPath();
    ctx.moveTo(s * 1.5, -16);
    ctx.lineTo(s * 1.5 + Math.sin(a) * 16, -16 + Math.cos(a) * 16);
    ctx.stroke();
  }
  const lean = b.strike > 0 ? 0.95 : b.mode === "peck" ? -0.18 : moving ? 0.08 : 0;
  ctx.translate(0, -20);
  ctx.rotate(lean);
  ctx.fillStyle = C.birdBack;
  ctx.beginPath();
  ctx.moveTo(-11, -2);
  ctx.lineTo(-20, -4);
  ctx.lineTo(-18, 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 13, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(1, 3, 10.5, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.birdWing;
  ctx.beginPath();
  ctx.ellipse(-2, -1.5, 9, 4.2, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.birdBack;
  ctx.beginPath();
  ctx.arc(11, -6, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(12.5, -4, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.arc(13, -7, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(16, -6);
  ctx.lineTo(27, -3.5);
  ctx.stroke();
  ctx.restore();

  if (b.mode !== "run") {
    const bob = still ? 0 : Math.sin(now / 110) * 2;
    const by = gy - 50 * ZOOM + bob;
    ctx.fillStyle = C.pink;
    ctx.beginPath();
    ctx.arc(gx, by, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.cream;
    ctx.font = "800 15px Syne, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", gx, by + 1);
  }
}

function drawFish(ctx: CanvasRenderingContext2D, v: View, sim: CoquinaSim, now: number) {
  const f = sim.fish;
  if (!f.active && f.leave <= 0) return;
  const p = f.active ? f.p : f.leave;
  const x = sim.x - 150 * (1 - p) - 34;
  const depth = sim.waterAt(x).depth;
  const z = sandZ(x) + Math.max(10, Math.min(depth - 10, 16));
  ctx.save();
  ctx.globalAlpha = Math.min(1, p * 2);
  ctx.translate(sx(v, x), sy(v, z));
  ctx.scale(ZOOM, ZOOM);
  ctx.rotate(f.active ? 0.25 * p : -0.2);
  ctx.fillStyle = C.fish;
  ctx.beginPath();
  ctx.moveTo(-24, 0);
  ctx.lineTo(-34, -9);
  ctx.lineTo(-31, 0);
  ctx.lineTo(-34, 9);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.fishBelly;
  ctx.beginPath();
  ctx.ellipse(2, 6, 20, 6, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  ctx.beginPath();
  ctx.ellipse(-2, -5, 16, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.arc(17, -3, 1.8, 0, Math.PI * 2);
  ctx.fill();
  const mouth = f.active && p > 0.8 ? 2.5 + Math.sin(now / 60) : 0.6;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(25, 1 - mouth);
  ctx.lineTo(21, 2);
  ctx.lineTo(25, 2 + mouth);
  ctx.stroke();
  ctx.restore();
}

function drawMap(ctx: CanvasRenderingContext2D, sim: CoquinaSim) {
  const x0 = 14;
  const w = CANVAS_W - 28;
  const y = 12;
  const h = 18;
  const mx = (x: number) =>
    x0 + Math.max(0, Math.min(1, (x - MAP_X0) / (MAP_X1 - MAP_X0))) * w;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0, y, w, h, h / 2);
  ctx.clip();
  ctx.fillStyle = C.sandDry;
  ctx.fillRect(x0, y, w, h);
  ctx.fillStyle = "rgba(127, 211, 107, 0.55)";
  ctx.fillRect(mx(sim.shore - 120), y, mx(sim.edge) - mx(sim.shore - 120), h);
  ctx.fillStyle = "rgba(31, 143, 176, 0.55)";
  ctx.fillRect(x0, y, mx(sim.shore - 120) - x0, h);
  ctx.fillStyle = "rgba(31, 143, 176, 0.3)";
  ctx.fillRect(mx(sim.shore - 120), y, mx(sim.edge) - mx(sim.shore - 120), h);
  if (sim.phase === "approach" && sim.wave.big) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.fillRect(mx(sim.shore - 170 * (1 - sim.phaseQ)) - 3, y, 6, h);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(43, 29, 34, 0.25)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x0, y, w, h, h / 2);
  ctx.stroke();

  ctx.fillStyle = C.ink;
  for (const b of sim.birds) {
    const bx = mx(b.x);
    ctx.beginPath();
    ctx.moveTo(bx, y + 3);
    ctx.lineTo(bx + 4, y + h - 4);
    ctx.lineTo(bx - 4, y + h - 4);
    ctx.closePath();
    ctx.fill();
  }
  const cx = mx(sim.x);
  ctx.fillStyle = C.pink;
  ctx.strokeStyle = C.cream;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(cx, y + h / 2, 8, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawPops(ctx: CanvasRenderingContext2D, v: View, pops: Pop[], now: number) {
  ctx.font = "800 18px Syne, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const pop of pops) {
    const t = (now - pop.born) / POP_MS;
    const px = pop.screen ? pop.x : sx(v, pop.x);
    const py = (pop.screen ? pop.y : sy(v, pop.y)) - 20 - t * 26;
    ctx.globalAlpha = 1 - t * t;
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.cream;
    ctx.strokeText(pop.text, px, py);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, px, py);
  }
  ctx.globalAlpha = 1;
}

export function CoquinaGame() {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const padDotRef = useRef<HTMLSpanElement>(null);
  const coachRef = useRef<HTMLSpanElement>(null);
  const controlRefs = useRef<(HTMLLIElement | null)[]>([]);
  const apiRef = useRef<Api | null>(null);
  const inputRef = useRef({ dx: 0, dy: 0 });
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const touchesRef = useRef(new Map<number, { x: number; y: number }>());
  const swipeRef = useRef<{ x: number; y: number; armed: boolean } | null>(null);
  const wheelRef = useRef({ x: 0, y: 0, at: 0 });
  const lockedRef = useRef(false);
  const fallbackRef = useRef(false);
  // Touch-only devices (phones, tablets without a mouse or trackpad) get the drag pad.
  const [touchOnly] = useState(
    () =>
      typeof window !== "undefined" &&
      !window.matchMedia("(any-pointer: fine)").matches,
  );
  const [trackpad, setTrackpad] = useState(false);
  const surfHow =
    touchOnly || trackpad ? "Swipe 2 fingers" : "Swipe 2 fingers or both buttons";
  const surfHowRef = useRef(surfHow);
  surfHowRef.current = surfHow;
  const trackpadRef = useRef(false);
  const [hud, setHud] = useState<Hud>({
    mode: "ready",
    secs: 0,
    food: 0,
    rising: true,
    best: readBest(),
    newBest: false,
  });
  const [full, setFull] = useState(false);
  const hudModeRef = useRef<Mode>("ready");
  hudModeRef.current = hud.mode;

  const buzz = (pattern: number | number[]) => {
    if (touchOnly && "vibrate" in navigator) navigator.vibrate(pattern);
  };
  const buzzRef = useRef(buzz);
  buzzRef.current = buzz;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const sim = new CoquinaSim();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const view: View = { cx: sim.x, cz: sandZ(sim.x) };
    let mode: Mode = "ready";
    let acc = 0;
    let last = performance.now();
    let pops: Pop[] = [];
    let puffs: Puff[] = [];
    const motes: Mote[] = Array.from({ length: MOTES }, (_, i) => ({
      x: 0,
      z: 0,
      seed: hash(i * 3.3),
      live: false,
    }));
    for (const m of motes) spawnMote(m, view, sim);
    let lastKey = "";
    let frame = 0;
    let shown = "";
    let pending = "";
    let pendingFor = 0;

    const showHint = (hint: Hint) => {
      shown = hint.text;
      pending = hint.text;
      pendingFor = 0;
      if (coachRef.current) coachRef.current.textContent = hint.text;
      controlRefs.current.forEach((el, i) => el?.classList.toggle("is-next", i === hint.step));
    };

    // A new hint has to hold for a moment before it replaces the old one, so it doesn't flicker.
    const updateHint = (dt: number) => {
      const hint = coach(sim, surfHowRef.current);
      if (hint.text === shown) return;
      if (hint.text !== pending) {
        pending = hint.text;
        pendingFor = 0;
      }
      pendingFor += dt;
      if (pendingFor > 0.25 || hint.step === -1) showHint(hint);
    };

    const publish = (extra?: Partial<Hud>) => {
      const secs = Math.floor(sim.t);
      const food = Math.floor(sim.food);
      const key = `${mode}|${secs}|${food}|${sim.rising}`;
      if (key === lastKey && !extra) return;
      lastKey = key;
      setHud((h) => ({ ...h, mode, secs, food, rising: sim.rising, ...extra }));
    };

    const finish = () => {
      mode = "done";
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      const food = Math.floor(sim.food);
      const best = readBest();
      const newBest = food > 0 && (best === null || food > best);
      if (newBest) writeBest(food);
      showHint({ text: "The tide’s out! Press Play again for another go", step: -1 });
      publish({ best: newBest ? food : best, newBest });
    };

    apiRef.current = {
      start: () => {
        sim.reset();
        view.cx = sim.x;
        view.cz = sandZ(sim.x);
        pops = [];
        puffs = [];
        acc = 0;
        inputRef.current = { dx: 0, dy: 0 };
        mode = "playing";
        showHint(coach(sim, surfHowRef.current));
        publish({ newBest: false });
      },
      pause: () => {
        if (mode !== "playing") return;
        mode = "paused";
        publish();
      },
      resume: () => {
        if (mode !== "paused") return;
        inputRef.current = { dx: 0, dy: 0 };
        mode = "playing";
        publish();
      },
      surf: () => {
        if (mode === "playing") sim.surf();
      },
    };

    const resize = () => {
      const width = canvas.clientWidth || CANVAS_W;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(((width * CANVAS_H) / CANVAS_W) * dpr);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const pop = (x: number, y: number, text: string, color: string, screen = false) => {
      pops.push({ x, y, text, color, screen, born: performance.now() });
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const input = inputRef.current;

      if (mode === "playing") {
        acc += dt;
        let steps = 0;
        while (acc >= STEP) {
          steps += 1;
          acc -= STEP;
        }
        if (steps > 0) {
          const ddx = input.dx / steps;
          const ddy = input.dy / steps;
          for (let i = 0; i < steps; i += 1) sim.step(STEP, ddx, ddy);
          input.dx = 0;
          input.dy = 0;
        }
        for (const ev of sim.events) {
          if (ev.kind === "clap") {
            const sand = sim.d > REST_D + 2 && sim.h < 0.5;
            for (let k = 0; k < 7; k += 1) {
              const a = Math.random() * Math.PI * 2;
              const sp = 20 + Math.random() * 30;
              puffs.push({
                x: ev.x + Math.cos(a) * 12,
                z: ev.z + Math.sin(a) * 8,
                vx: Math.cos(a) * sp,
                vz: Math.sin(a) * sp,
                born: now,
                sand,
              });
            }
            buzzRef.current(8);
          } else if (ev.kind === "anchor") {
            pop(ev.x + 14, ev.z, "thup!", C.orange);
            buzzRef.current(16);
          } else if (ev.kind === "dig") {
            pop(ev.x, ev.z + 16, "schlorp!", C.pink);
          } else if (ev.kind === "slip") {
            pop(ev.x, ev.z + 16, "slip…", C.muted);
          } else if (ev.kind === "pop") {
            pop(ev.x, ev.z + 16, "wheee!", C.sea);
            buzzRef.current(22);
          } else if (ev.kind === "rise") {
            pop(ev.x, ev.z + 16, "wriggle up!", C.sea);
          } else if (ev.kind === "big") {
            pop(CANVAS_W / 2, 70, "big wave coming!", C.seaDeep, true);
          } else if (ev.kind === "peck") {
            pop(ev.x, ev.z, `peck! −${ev.n}`, C.pink);
            buzzRef.current([30, 40, 30]);
          } else if (ev.kind === "nip") {
            pop(ev.x, ev.z, `nip! −${ev.n}`, C.pink);
            buzzRef.current([20, 30, 20]);
          } else if (ev.kind === "miss") {
            pop(ev.x, ev.z, "missed me!", C.orange);
          } else if (ev.kind === "fish") {
            pop(ev.x, ev.z, "fish!", C.seaDeep);
          } else if (ev.kind === "dry") {
            pop(CANVAS_W / 2, 70, "drying out!", C.orange, true);
          } else if (ev.kind === "deep") {
            pop(ev.x, ev.z, "too deep to eat", C.muted);
          } else if (ev.kind === "yum") {
            pop(ev.x - 12, ev.z + 18, `${ev.n} yum!`, C.pink);
          }
        }
        sim.events = [];
        if (sim.done) {
          finish();
        } else {
          updateHint(dt);
          publish();
        }
      } else {
        input.dx = 0;
        input.dy = 0;
      }

      const k = 1 - Math.exp(-dt * 4);
      view.cx += (Math.max(MAP_X0 - 100, Math.min(BEACH_W - 150, sim.x)) - view.cx) * k;
      const tz = sandZ(sim.x) - Math.max(0, sim.d) * 0.35 + sim.h * 0.5;
      view.cz += (tz - view.cz) * k;

      pops = pops.filter((p) => now - p.born < POP_MS);
      puffs = puffs.filter((p) => now - p.born < PUFF_MS);
      for (const p of puffs) {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.vz += (p.sand ? -40 : 25) * dt;
      }
      updateMotes(motes, view, sim, dt, now);

      const scale = canvas.width / CANVAS_W;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawSky(ctx, view, now, still);
      drawSand(ctx, view, sim);
      drawHalo(ctx, view, sim);
      drawFish(ctx, view, sim, now);
      drawClam(ctx, view, sim, now, still);
      drawWater(ctx, view, sim, now, still);
      drawMotes(ctx, view, motes);
      drawPuffs(ctx, view, puffs, now);
      for (const b of sim.birds) drawBird(ctx, view, b, now, still);
      drawMap(ctx, sim);
      if (!still) drawPops(ctx, view, pops, now);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      apiRef.current = null;
    };
  }, []);

  const enableFallback = () => {
    fallbackRef.current = true;
  };

  const requestLock = () => {
    const canvas = canvasRef.current;
    if (!canvas || touchOnly) return;
    if (!canvas.requestPointerLock) {
      enableFallback();
      return;
    }
    try {
      const result: unknown = canvas.requestPointerLock();
      if (result instanceof Promise) result.catch(enableFallback);
    } catch {
      enableFallback();
    }
  };

  useEffect(() => {
    const onLockChange = () => {
      const locked = document.pointerLockElement === canvasRef.current;
      const was = lockedRef.current;
      lockedRef.current = locked;
      if (locked) fallbackRef.current = false;
      if (was && !locked && hudModeRef.current === "playing") apiRef.current?.pause();
    };
    const onMove = (e: MouseEvent) => {
      if (hudModeRef.current !== "playing") return;
      const inPlay =
        fallbackRef.current && playRef.current?.contains(e.target as Node | null);
      if (!lockedRef.current && !inPlay) return;
      inputRef.current.dx += e.movementX / MOUSE_PX;
      inputRef.current.dy += e.movementY / MOUSE_PX;
    };
    const surf = () => apiRef.current?.surf();
    const onMouseDown = (e: MouseEvent) => {
      if (hudModeRef.current !== "playing") return;
      if ((e.buttons & 3) === 3) {
        e.preventDefault();
        surf();
      }
    };
    const onContext = (e: Event) => {
      if (hudModeRef.current === "playing") e.preventDefault();
    };
    // Trackpads report a two-finger swipe as a wheel gesture, not as two pointers.
    const onWheel = (e: WheelEvent) => {
      if (hudModeRef.current !== "playing") return;
      const play = playRef.current;
      if (!play) return;
      const box = play.getBoundingClientRect();
      const over =
        lockedRef.current ||
        (e.clientX >= box.left &&
          e.clientX <= box.right &&
          e.clientY >= box.top &&
          e.clientY <= box.bottom);
      if (!over) return;
      e.preventDefault();
      // Mice click in big notches. Trackpads send small, often sideways, pixel deltas.
      const mouseWheel =
        e.deltaMode !== 0 ||
        (e.deltaX === 0 && Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY));
      if (!mouseWheel && !trackpadRef.current) {
        trackpadRef.current = true;
        setTrackpad(true);
      }
      const now = performance.now();
      const w = wheelRef.current;
      if (now - w.at > 180) {
        w.x = 0;
        w.y = 0;
      }
      w.at = now;
      w.x += e.deltaX;
      w.y += e.deltaY;
      // A rightward swipe is deltaX > 0 with the usual scroll direction, and the
      // opposite when the system uses natural scrolling. Either sign counts, as
      // long as the swipe is clearly sideways and not a vertical scroll.
      if (Math.abs(w.x) > SWIPE_PX && Math.abs(w.x) > Math.abs(w.y) * 1.4) {
        w.x = 0;
        w.y = 0;
        surf();
      }
    };
    document.addEventListener("pointerlockchange", onLockChange);
    document.addEventListener("pointerlockerror", enableFallback);
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      document.removeEventListener("pointerlockchange", onLockChange);
      document.removeEventListener("pointerlockerror", enableFallback);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("wheel", onWheel);
      if (lockedRef.current) document.exitPointerLock();
    };
  }, []);

  const placeDot = (el: HTMLElement, clientX: number, clientY: number, on: boolean) => {
    const dot = padDotRef.current;
    if (!dot || !el.classList.contains("clam-pad")) return;
    const r = el.getBoundingClientRect();
    dot.style.transform = `translate(${clientX - r.left}px, ${clientY - r.top}px)`;
    dot.classList.toggle("is-on", on);
  };

  const touchCenter = () => {
    const pts = [...touchesRef.current.values()];
    if (pts.length < 2) return null;
    return {
      x: (pts[0].x + pts[1].x) / 2,
      y: (pts[0].y + pts[1].y) / 2,
    };
  };

  const onDragDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") return;
    if (hudModeRef.current !== "playing") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchesRef.current.size >= 2) {
      dragRef.current = null;
      const c = touchCenter();
      if (c) swipeRef.current = { x: c.x, y: c.y, armed: true };
      placeDot(e.currentTarget, e.clientX, e.clientY, false);
      return;
    }
    if (dragRef.current) return;
    dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    placeDot(e.currentTarget, e.clientX, e.clientY, true);
  };

  const onDragMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!touchesRef.current.has(e.pointerId)) return;
    e.preventDefault();
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const swipe = swipeRef.current;
    if (swipe && touchesRef.current.size >= 2) {
      const c = touchCenter();
      if (!c) return;
      const dx = c.x - swipe.x;
      const dy = c.y - swipe.y;
      if (swipe.armed && dx > SWIPE_PX && dx > Math.abs(dy) * 1.3) {
        swipe.armed = false;
        apiRef.current?.surf();
      }
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const span = Math.max(120, Math.min(260, e.currentTarget.clientHeight));
    if (hudModeRef.current === "playing") {
      inputRef.current.dx += (e.clientX - drag.x) / span;
      inputRef.current.dy += (e.clientY - drag.y) / span;
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    placeDot(e.currentTarget, e.clientX, e.clientY, true);
  };

  const onDragEnd = (e: ReactPointerEvent<HTMLElement>) => {
    touchesRef.current.delete(e.pointerId);
    if (touchesRef.current.size < 2) swipeRef.current = null;
    if (dragRef.current?.id !== e.pointerId) return;
    dragRef.current = null;
    placeDot(e.currentTarget, e.clientX, e.clientY, false);
  };

  const exitFull = () => {
    apiRef.current?.pause();
    if (lockedRef.current) document.exitPointerLock();
    setFull(false);
  };
  useFullPage(full, exitFull, rootRef);

  const resume = () => {
    setFull(true);
    apiRef.current?.resume();
    requestLock();
  };

  const play = () => {
    setFull(true);
    apiRef.current?.start();
    requestLock();
  };

  const onCanvasClick = () => {
    if (hudModeRef.current === "playing" && !lockedRef.current) requestLock();
  };

  const stars = hud.mode === "done" ? starsFor(hud.food) : 0;

  return (
    <section
      ref={rootRef}
      className={`clam${touchOnly ? " has-pad" : ""}${full ? " game-full" : ""}`}
      aria-label="Coquina Clam (Controls Experiment)"
    >
      <div className="clam-frame">
        <div className="clam-hud">
          <span className="clam-pill clam-food">{hud.food} plankton</span>
          {hud.best !== null ? (
            <span className="clam-pill clam-best-pill">best {hud.best}</span>
          ) : null}
          <span className="clam-pill clam-tide">
            {hud.rising ? "tide rising" : "tide falling"}{" "}
            {formatTime(TIDE_SECS - hud.secs)}
          </span>
          {full ? <ExitFullPage onExit={exitFull} /> : null}
        </div>
        <div className="clam-body">
          <div className="clam-play" ref={playRef}>
            <canvas
              ref={canvasRef}
              className="clam-canvas"
              role="img"
              aria-label="A side view of a sandy beach where the waves wash in. A tiny striped coquina clam is buried in the wet sand, with sanderlings running along the water's edge."
              onClick={onCanvasClick}
              onPointerDown={onDragDown}
              onPointerMove={onDragMove}
              onPointerUp={onDragEnd}
              onPointerCancel={onDragEnd}
            />
            {hud.mode === "ready" ? (
              <div className="clam-overlay">
                <div className="clam-card">
                  <p className="clam-card-title">Dig like a coquina</p>
                  <p className="clam-card-copy">
                    {touchOnly
                      ? "Drag on the pad below to move your foot."
                      : "Your mouse or trackpad moves your foot."}{" "}
                    The hint in black under the beach always shows your next move. Eat as
                    much plankton as you can before the tide goes out!
                  </p>
                  <button type="button" className="clam-button" onClick={play}>
                    Start
                  </button>
                </div>
              </div>
            ) : null}
            {hud.mode === "paused" ? (
              <div className="clam-overlay">
                <div className="clam-card">
                  <p className="clam-card-title">Paused</p>
                  <p className="clam-card-copy">
                    {hud.food} plankton eaten, {formatTime(TIDE_SECS - hud.secs)} of
                    tide left.
                  </p>
                  <div className="clam-card-actions">
                    <button type="button" className="clam-button" onClick={resume}>
                      Resume
                    </button>
                    <button
                      type="button"
                      className="clam-button clam-button-quiet"
                      onClick={play}
                    >
                      Start over
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
          <div className="clam-side">
            <div className="clam-coach">
              <span className="clam-coach-label">Next</span>
              <span className="clam-coach-text" ref={coachRef}>
                {START_HINT}
              </span>
            </div>
            <ul className="clam-controls" aria-label="Controls">
              {CONTROLS.map((c, i) => (
                <li
                  className="clam-control"
                  key={c.icon}
                  ref={(el) => {
                    controlRefs.current[i] = el;
                  }}
                >
                  <ControlIcon icon={c.icon} />
                  <span className="clam-control-how">
                    {c.icon === "surf" ? surfHow : c.how}
                  </span>
                  <span className="clam-control-what">{c.what}</span>
                </li>
              ))}
            </ul>
            {touchOnly ? (
              <div
                className="clam-pad"
                onPointerDown={onDragDown}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={onDragEnd}
              >
                <span className="clam-pad-hint">drag here</span>
                <span className="clam-pad-dot" ref={padDotRef} />
              </div>
            ) : null}
          </div>
        </div>
        {hud.mode === "done" ? (
          <div className="clam-result" role="status">
            <p className="clam-stars" aria-label={`${stars} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className={n <= stars ? "is-on" : undefined} aria-hidden="true">
                  ★
                </span>
              ))}
            </p>
            <p className="clam-verdict">
              <strong>{hud.food} plankton eaten.</strong> {VERDICTS[stars]}
              {hud.best !== null ? (
                <span className="clam-best">
                  {hud.newBest ? " New best!" : ` Best: ${hud.best}.`}
                </span>
              ) : null}
            </p>
            <button type="button" className="clam-button" onClick={play}>
              Play again
            </button>
          </div>
        ) : null}
        <p className="clam-tip">
          <strong>Stuck?</strong> Real coquinas don’t ride every wave. They wait for
          the biggest ones (about one in five), pop out as the water rushes in, and
          dig back in before the backwash drags them away. Ride big waves up the
          beach while the tide rises. As the tide falls, {surfHow} while the
          water is still pulling back so it can carry you down. One bird hunts
          the wet edge, so dig deeper when it comes stalking.
        </p>
      </div>
    </section>
  );
}
