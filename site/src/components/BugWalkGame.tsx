import { useEffect, useRef, useState } from "react";
import {
  BugSim,
  HIP_F,
  HIP_L,
  HOME_R,
  LEG_CODES,
  LEG_LETTERS,
  LEVEL,
  RIGHTING_PRESSES,
  TOPPLE_TIME,
  WORLD_H,
  WORLD_W,
  starsFor,
  type Crumb,
  type Obstacle,
  type Vec,
} from "./bugWalkSim";
import { ExitFullPage } from "./ExitFullPage";
import { useFullPage } from "./useFullPage";

const STEP = 1 / 120;
const BEST_KEY = "kris10.bugWalk.best";
const LEG_LEN = 38;
const POP_MS = 900;

const C = {
  cream: "#fff8f0",
  gingham: "rgba(255, 111, 165, 0.3)",
  ink: "#2b1d22",
  legLifted: "#7a6069",
  belly: "#6b4f5c",
  blush: "#ff8fbf",
  pink: "#ff3f8e",
  orange: "#ff7a2e",
  crumb: "#f2a93b",
  crumbDark: "#c97a1c",
  crumbLight: "#ffd27a",
  jam: "#e8336f",
  jamDark: "#b81d55",
  dirt: "#d29a66",
  dirtDark: "#a8703f",
  hole: "#3a2418",
  shadow: "rgba(43, 29, 34, 0.16)",
  china: "#ffffff",
  chinaEdge: "#d9e6ee",
  tea: "#d79a5b",
  apple: "#ff4d5e",
  appleDark: "#d93448",
  leaf: "#5cc46a",
  stem: "#8a5a36",
  berry: "#ff3f6e",
};

type Mode = "ready" | "playing" | "paused" | "done";

type Hud = {
  mode: Mode;
  secs: number;
  delivered: number;
  carrying: number;
  best: number | null;
  newBest: boolean;
};

type Pop = Vec & { text: string; born: number; color: string };

type Api = {
  start: () => void;
  pause: () => void;
  resume: () => void;
  press: (i: number) => void;
  release: (i: number) => void;
};

const VERDICTS = [
  "",
  "You made it home! Mostly by falling over.",
  "Wobbly little wanderer, aren't ya?",
  "Not the GOAT, but a pretty good ant.",
  "The colony sings your praises. *Cue ant noises*",
  "Six-legged perfection.",
];

function formatTime(secs: number, tenths = false) {
  const m = Math.floor(secs / 60);
  const s = secs - m * 60;
  const ss = tenths
    ? s.toFixed(1).padStart(4, "0")
    : String(Math.floor(s)).padStart(2, "0");
  return `${m}:${ss}`;
}

function readBest() {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeBest(secs: number) {
  try {
    localStorage.setItem(BEST_KEY, String(secs));
  } catch {
    // Private browsing can refuse storage; the best time just won't stick.
  }
}

function drawBlanket(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = C.cream;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = C.gingham;
  for (let x = 0; x < WORLD_W; x += 60) ctx.fillRect(x, 0, 30, WORLD_H);
  for (let y = 0; y < WORLD_H; y += 60) ctx.fillRect(0, y, WORLD_W, 30);
}

function drawJam(ctx: CanvasRenderingContext2D) {
  for (const blob of LEVEL.jam) {
    ctx.fillStyle = C.jamDark;
    for (const j of blob) {
      ctx.beginPath();
      ctx.arc(j.x + 2, j.y + 3, j.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = C.jam;
    for (const j of blob) {
      ctx.beginPath();
      ctx.arc(j.x, j.y, j.r, 0, Math.PI * 2);
      ctx.fill();
    }
    const big = blob[0];
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.beginPath();
    ctx.ellipse(
      big.x - big.r * 0.4,
      big.y - big.r * 0.45,
      big.r * 0.28,
      big.r * 0.13,
      -0.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.beginPath();
    ctx.arc(
      big.x - big.r * 0.05,
      big.y - big.r * 0.62,
      big.r * 0.06,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

function drawHome(
  ctx: CanvasRenderingContext2D,
  carrying: boolean,
  now: number,
  still: boolean,
) {
  const { x, y } = LEVEL.home;
  if (carrying) {
    const pulse = still ? 0 : Math.sin(now / 260) * 3;
    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = still ? 0 : -now / 60;
    ctx.strokeStyle = C.pink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, HOME_R + pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = C.dirtDark;
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.dirt;
  ctx.beginPath();
  ctx.arc(x, y, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.dirtDark;
  for (let k = 0; k < 9; k += 1) {
    const ang = k * 0.7 + 0.3;
    const rr = 19 + (k % 3) * 3;
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(ang) * rr,
      y + Math.sin(ang) * rr,
      1.8 + (k % 2),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.fillStyle = C.hole;
  ctx.beginPath();
  ctx.ellipse(x, y, 13, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = "800 13px Syne, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.cream;
  ctx.strokeText("home", x, y - 42);
  ctx.fillStyle = C.ink;
  ctx.fillText("home", x, y - 42);
}

function crumbPath(ctx: CanvasRenderingContext2D, seed: number, r: number) {
  ctx.beginPath();
  for (let k = 0; k < 7; k += 1) {
    const ang = (k / 7) * Math.PI * 2 + seed;
    const rr = r * (0.75 + 0.35 * Math.abs(Math.sin(seed * 3.1 + k * 1.7)));
    const px = Math.cos(ang) * rr;
    const py = Math.sin(ang) * rr;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawCrumbAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  seed: number,
  r: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = "round";
  crumbPath(ctx, seed, r);
  ctx.fillStyle = C.crumb;
  ctx.fill();
  ctx.strokeStyle = C.crumbDark;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = C.crumbLight;
  ctx.beginPath();
  ctx.arc(-r * 0.25, -r * 0.25, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.crumbDark;
  ctx.beginPath();
  ctx.arc(r * 0.3, r * 0.15, r * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCrumbs(
  ctx: CanvasRenderingContext2D,
  crumbs: Crumb[],
  now: number,
  still: boolean,
) {
  for (const c of crumbs) {
    if (c.state !== "ground") continue;
    ctx.fillStyle = C.shadow;
    ctx.beginPath();
    ctx.ellipse(c.x + 2, c.y + 3, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    drawCrumbAt(ctx, c.x, c.y, c.seed, 9);
    if (!still) {
      const tw = (Math.sin(now / 300 + c.seed * 5) + 1) / 2;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.9 * tw})`;
      ctx.beginPath();
      ctx.arc(c.x + 7, c.y - 8, 1.5 + tw * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function shadowShape(ctx: CanvasRenderingContext2D, o: Obstacle) {
  ctx.fillStyle = C.shadow;
  ctx.beginPath();
  if (o.kind === "circle") ctx.arc(o.x + 4, o.y + 6, o.r, 0, Math.PI * 2);
  else ctx.roundRect(o.x + 3, o.y + 5, o.w, o.h, 5);
  ctx.fill();
}

function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle) {
  shadowShape(ctx, o);
  if (o.kind === "rect") {
    ctx.fillStyle = C.china;
    ctx.strokeStyle = "#eadfd8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#efe6e0";
    for (const [dx, dy] of [
      [0.3, 0.35],
      [0.65, 0.6],
      [0.4, 0.75],
      [0.7, 0.25],
    ]) {
      ctx.beginPath();
      ctx.arc(o.x + o.w * dx, o.y + o.h * dy, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  const { x, y, r } = o;
  if (o.look === "teacup") {
    ctx.fillStyle = C.china;
    ctx.strokeStyle = C.chinaEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.55);
    ctx.fillStyle = C.china;
    ctx.strokeStyle = C.chinaEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(r * 0.5, -7, r * 0.42, 14, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = C.china;
    ctx.strokeStyle = "#e6d8d2";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.tea;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    ctx.beginPath();
    ctx.ellipse(
      x - r * 0.18,
      y - r * 0.2,
      r * 0.16,
      r * 0.07,
      -0.6,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    return;
  }

  if (o.look === "apple") {
    ctx.fillStyle = C.appleDark;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.apple;
    ctx.beginPath();
    ctx.arc(x - 2, y - 2, r - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.beginPath();
    ctx.ellipse(
      x - r * 0.4,
      y - r * 0.35,
      r * 0.2,
      r * 0.1,
      -0.7,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.strokeStyle = C.stem;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4, y - 9);
    ctx.stroke();
    ctx.fillStyle = C.leaf;
    ctx.beginPath();
    ctx.ellipse(x + 12, y - 9, 10, 5, -0.4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.fillStyle = C.china;
  ctx.strokeStyle = C.chinaEdge;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = C.blush;
  for (let k = 0; k < 16; k += 1) {
    const ang = (k / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(ang) * r * 0.85,
      y + Math.sin(ang) * r * 0.85,
      2.2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  for (const [dx, dy, rot] of [
    [-12, -4, -0.3],
    [12, 6, 0.5],
  ]) {
    ctx.save();
    ctx.translate(x + dx, y + dy);
    ctx.rotate(rot);
    ctx.fillStyle = C.berry;
    ctx.beginPath();
    ctx.moveTo(0, 15);
    ctx.bezierCurveTo(-16, 4, -12, -13, 0, -11);
    ctx.bezierCurveTo(12, -13, 16, 4, 0, 15);
    ctx.fill();
    ctx.fillStyle = C.leaf;
    ctx.beginPath();
    ctx.ellipse(-4, -11, 5, 2.5, -0.4, 0, Math.PI * 2);
    ctx.ellipse(4, -11, 5, 2.5, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.crumbLight;
    for (const [sx, sy] of [
      [-4, -3],
      [4, -2],
      [0, 4],
      [-3, 7],
      [3, 9],
    ]) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, 1, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawFootprints(ctx: CanvasRenderingContext2D, sim: BugSim) {
  for (const f of sim.footprints) {
    const alpha = Math.max(0, 1 - (sim.t - f.t) / 4);
    ctx.fillStyle = f.jam
      ? `rgba(232, 51, 111, ${0.75 * alpha})`
      : `rgba(43, 29, 34, ${0.28 * alpha})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.jam ? 2.8 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function knee(hip: Vec, foot: Vec, center: Vec): Vec {
  const dx = foot.x - hip.x;
  const dy = foot.y - hip.y;
  const d = Math.hypot(dx, dy) || 1;
  const half = LEG_LEN / 2;
  const bend = d < LEG_LEN ? Math.sqrt(half * half - (d / 2) ** 2) : 0;
  const mx = (hip.x + foot.x) / 2;
  const my = (hip.y + foot.y) / 2;
  const nx = -dy / d;
  const ny = dx / d;
  const a = { x: mx + nx * bend, y: my + ny * bend };
  const b = { x: mx - nx * bend, y: my - ny * bend };
  const da = Math.hypot(a.x - center.x, a.y - center.y);
  const db = Math.hypot(b.x - center.x, b.y - center.y);
  return da > db ? a : b;
}

function strokeLeg(
  ctx: CanvasRenderingContext2D,
  hip: Vec,
  k: Vec,
  foot: Vec,
  color: string,
  width: number,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(hip.x, hip.y);
  ctx.lineTo(k.x, k.y);
  ctx.lineTo(foot.x, foot.y);
  ctx.stroke();
}

function drawBodyShapes(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(-18, 0, 14, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-6, 0, 4.5, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 8.5, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(16, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawAntennae(ctx: CanvasRenderingContext2D, wiggle: number) {
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  for (const s of [-1, 1]) {
    const tipX = 34 + wiggle * s;
    const tipY = s * (13 + wiggle);
    ctx.beginPath();
    ctx.moveTo(22, s * 3);
    ctx.quadraticCurveTo(31, s * 2, tipX, tipY);
    ctx.stroke();
    ctx.fillStyle = C.blush;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

const CARRY_SPOTS = [
  [-18, 0],
  [-13, -6],
  [-13, 6],
  [-23, -5],
  [-23, 5],
];

function drawAnt(
  ctx: CanvasRenderingContext2D,
  sim: BugSim,
  now: number,
  still: boolean,
  showLabels: boolean,
) {
  const { x, y, a } = sim;
  const center = { x, y };

  ctx.save();
  ctx.translate(x + 3, y + 5);
  ctx.rotate(a);
  ctx.fillStyle = C.shadow;
  ctx.beginPath();
  ctx.ellipse(-4, 0, 30, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  sim.legs.forEach((leg, i) => {
    const hip = sim.hip(i);
    const k = knee(hip, leg.foot, center);
    const lifted = leg.state === "lifted";
    if (lifted) {
      ctx.fillStyle = C.shadow;
      ctx.beginPath();
      ctx.arc(leg.foot.x + 4, leg.foot.y + 6, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    strokeLeg(
      ctx,
      hip,
      k,
      leg.foot,
      lifted ? C.legLifted : C.ink,
      lifted ? 3.6 : 3.2,
    );
    ctx.fillStyle = lifted ? C.legLifted : C.ink;
    ctx.beginPath();
    ctx.arc(leg.foot.x, leg.foot.y, lifted ? 3.4 : 2.6, 0, Math.PI * 2);
    ctx.fill();

    if (sim.isStuck(i)) {
      const pulse = still ? 0.5 : (Math.sin(now / 50) + 1) / 2;
      ctx.strokeStyle = C.jamDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(leg.foot.x, leg.foot.y, 5 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  const tilt = Math.min(1, sim.wobble / TOPPLE_TIME);
  const shake = still ? 0 : Math.sin(now / 16) * tilt;
  ctx.save();
  ctx.translate(
    x + sim.lean.x * tilt * 5 + shake * 1.2,
    y + sim.lean.y * tilt * 5,
  );
  ctx.rotate(a + shake * 0.04);
  drawBodyShapes(ctx, C.ink);
  ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
  ctx.beginPath();
  ctx.ellipse(-21, -4, 6, 3.5, -0.2, 0, Math.PI * 2);
  ctx.fill();
  drawAntennae(ctx, still ? 0 : Math.sin(now / 340) * 1.5);
  for (const s of [-1, 1]) {
    ctx.fillStyle = C.blush;
    ctx.beginPath();
    ctx.arc(14, s * 6.6, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.cream;
    ctx.beginPath();
    ctx.arc(19.5, s * 4.2, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(20.6, s * 4.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  let slot = 0;
  for (const c of sim.crumbs) {
    if (c.state !== "carried") continue;
    const [cx, cy] = CARRY_SPOTS[slot % CARRY_SPOTS.length];
    drawCrumbAt(ctx, cx, cy, c.seed, 5.5);
    slot += 1;
  }
  ctx.restore();

  if (showLabels) {
    ctx.font = "800 10px Syne, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    sim.legs.forEach((leg, i) => {
      const hip = sim.hip(i);
      const dx = leg.foot.x - hip.x;
      const dy = leg.foot.y - hip.y;
      const d = Math.hypot(dx, dy) || 1;
      const lx = leg.foot.x + (dx / d) * 11;
      const ly = leg.foot.y + (dy / d) * 11;
      const on = leg.state === "lifted";
      ctx.fillStyle = on ? C.pink : "rgba(255, 248, 240, 0.85)";
      ctx.beginPath();
      ctx.arc(lx, ly, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = on ? C.cream : C.ink;
      ctx.fillText(LEG_LETTERS[i], lx, ly + 0.5);
    });
  }

  if (tilt > 0.15) {
    const s = 0.7 + tilt * 0.5;
    ctx.save();
    ctx.translate(x, y - 40);
    ctx.scale(s, s);
    ctx.fillStyle = C.orange;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.cream;
    ctx.font = "800 16px Syne, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", 0, 1);
    ctx.restore();
  }
}

function drawFlippedAnt(
  ctx: CanvasRenderingContext2D,
  sim: BugSim,
  now: number,
  still: boolean,
) {
  const mashLabel = "Mash keys to flip over!";
  const { x, y, a } = sim;
  ctx.save();
  ctx.translate(x + 3, y + 5);
  ctx.rotate(a);
  ctx.fillStyle = C.shadow;
  ctx.beginPath();
  ctx.ellipse(-4, 0, 26, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  for (let i = 0; i < 6; i += 1) {
    const side = i < 3 ? -1 : 1;
    const row = i % 3;
    const flail = still ? 0 : Math.sin(now / 70 + i * 1.9) * 0.45;
    const base = side * (Math.PI / 2) + side * (row - 1) * 0.6;
    const hip = { x: HIP_F[row], y: side * HIP_L };
    const k = {
      x: hip.x + Math.cos(base + flail) * 15,
      y: hip.y + Math.sin(base + flail) * 15,
    };
    const foot = {
      x: k.x + Math.cos(base + flail * 1.6 - side * 0.7) * 13,
      y: k.y + Math.sin(base + flail * 1.6 - side * 0.7) * 13,
    };
    strokeLeg(ctx, hip, k, foot, C.ink, 3.2);
  }
  drawBodyShapes(ctx, C.belly);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 1.5;
  for (const sx of [-24, -18, -12]) {
    ctx.beginPath();
    ctx.moveTo(sx, -8);
    ctx.quadraticCurveTo(sx - 2, 0, sx, 8);
    ctx.stroke();
  }
  drawAntennae(ctx, still ? 0 : Math.sin(now / 90) * 4);
  ctx.strokeStyle = C.cream;
  ctx.lineWidth = 1.6;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(18, s * 4.2 - 2.5);
    ctx.lineTo(21, s * 4.2);
    ctx.lineTo(18, s * 4.2 + 2.5);
    ctx.stroke();
  }
  ctx.restore();

  const by = Math.max(46, y - 46);
  ctx.font = "800 15px Syne, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tw = ctx.measureText(mashLabel).width + 24;
  const bx = Math.min(WORLD_W - tw / 2 - 8, Math.max(tw / 2 + 8, x));
  ctx.fillStyle = C.cream;
  ctx.beginPath();
  ctx.roundRect(bx - tw / 2, by - 24, tw, 42, 14);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.fillText(mashLabel, bx, by - 10);
  for (let k = 0; k < RIGHTING_PRESSES; k += 1) {
    ctx.fillStyle = k < sim.righting ? C.pink : "rgba(43, 29, 34, 0.18)";
    ctx.beginPath();
    ctx.arc(
      bx + (k - (RIGHTING_PRESSES - 1) / 2) * 11,
      by + 7,
      3.6,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

function drawPops(ctx: CanvasRenderingContext2D, pops: Pop[], now: number) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 18px Syne, sans-serif";
  ctx.lineJoin = "round";
  for (const pop of pops) {
    const t = Math.min(1, (now - pop.born) / POP_MS);
    const yy = pop.y - 18 - t * 26;
    ctx.globalAlpha = 1 - t * t;
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.cream;
    ctx.strokeText(pop.text, pop.x, yy);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, yy);
  }
  ctx.globalAlpha = 1;
}

export function BugWalkGame() {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<Api | null>(null);
  const keysRef = useRef<boolean[]>(Array(6).fill(false));
  // Touch-only devices (phones, tablets without a mouse or trackpad) have no fine pointer.
  const [noKeyboard] = useState(
    () =>
      typeof window !== "undefined" &&
      !window.matchMedia("(any-pointer: fine)").matches,
  );
  const [hud, setHud] = useState<Hud>({
    mode: "ready",
    secs: 0,
    delivered: 0,
    carrying: 0,
    best: readBest(),
    newBest: false,
  });
  const [full, setFull] = useState(false);
  const hudModeRef = useRef<Mode>("ready");
  hudModeRef.current = hud.mode;

  const setKey = (i: number, down: boolean) => {
    if (keysRef.current[i] === down) return;
    keysRef.current[i] = down;
    if (down) apiRef.current?.press(i);
    else apiRef.current?.release(i);
  };

  const releaseAll = () => {
    for (let i = 0; i < 6; i += 1) setKey(i, false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const sim = new BugSim();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let mode: Mode = "ready";
    let elapsed = 0;
    let acc = 0;
    let last = performance.now();
    let pops: Pop[] = [];
    let lastKey = "";
    let frame = 0;

    const publish = (extra?: Partial<Hud>) => {
      const secs = mode === "done" ? elapsed : Math.floor(elapsed);
      const key = `${mode}|${secs}|${sim.delivered}|${sim.carrying}`;
      if (key === lastKey && !extra) return;
      lastKey = key;
      setHud((h) => ({
        ...h,
        mode,
        secs,
        delivered: sim.delivered,
        carrying: sim.carrying,
        ...extra,
      }));
    };

    const finish = () => {
      mode = "done";
      const best = readBest();
      const newBest = best === null || elapsed < best;
      if (newBest) writeBest(elapsed);
      publish({ best: newBest ? elapsed : best, newBest });
    };

    apiRef.current = {
      start: () => {
        sim.reset();
        for (let i = 0; i < 6; i += 1) {
          if (keysRef.current[i]) sim.legs[i].lockout = true;
        }
        pops = [];
        elapsed = 0;
        acc = 0;
        mode = "playing";
        publish({ newBest: false });
      },
      pause: () => {
        if (mode !== "playing") return;
        mode = "paused";
        publish();
      },
      resume: () => {
        if (mode !== "paused") return;
        mode = "playing";
        publish();
      },
      press: (i) => {
        if (mode === "playing") sim.press(i);
      },
      release: (i) => {
        if (mode === "playing") sim.release(i);
      },
    };

    const resize = () => {
      const width = canvas.clientWidth || WORLD_W;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(((width * WORLD_H) / WORLD_W) * dpr);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      if (mode === "playing") {
        elapsed += dt;
        acc += dt;
        while (acc >= STEP) {
          sim.step(STEP);
          acc -= STEP;
        }
        for (const ev of sim.events) {
          if (ev.kind === "pickup")
            pops.push({
              x: ev.x,
              y: ev.y,
              text: "nom!",
              born: now,
              color: C.orange,
            });
          if (ev.kind === "deliver")
            pops.push({
              x: ev.x,
              y: ev.y - 20,
              text: `+${ev.n}`,
              born: now,
              color: C.pink,
            });
          if (ev.kind === "topple")
            pops.push({
              x: ev.x,
              y: ev.y + 34,
              text: "whoops!",
              born: now,
              color: C.pink,
            });
          if (ev.kind === "righted")
            pops.push({
              x: ev.x,
              y: ev.y,
              text: "phew!",
              born: now,
              color: C.orange,
            });
          if (ev.kind === "stuck")
            pops.push({
              x: ev.x,
              y: ev.y,
              text: "sticky!",
              born: now,
              color: C.jamDark,
            });
        }
        sim.events = [];
        if (sim.done) finish();
        else publish();
      }
      pops = pops.filter((p) => now - p.born < POP_MS);

      const scale = canvas.width / WORLD_W;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawBlanket(ctx);
      drawJam(ctx);
      drawHome(ctx, sim.carrying > 0, now, still);
      drawFootprints(ctx, sim);
      drawCrumbs(ctx, sim.crumbs, now, still);
      for (const o of LEVEL.obstacles) drawObstacle(ctx, o);
      if (sim.flipped) drawFlippedAnt(ctx, sim, now, still);
      else drawAnt(ctx, sim, now, still, mode === "playing" || mode === "paused");
      if (!still) drawPops(ctx, pops, now);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const i = LEG_CODES.indexOf(e.code);
      if (i < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (hudModeRef.current !== "playing") return;
      e.preventDefault();
      if (e.repeat) return;
      setKey(i, true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const i = LEG_CODES.indexOf(e.code);
      if (i >= 0) setKey(i, false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseAll);
    };
    // setKey and releaseAll only touch refs, so the first render's copies stay valid.
  }, []);

  const exitFull = () => {
    releaseAll();
    apiRef.current?.pause();
    setFull(false);
  };
  useFullPage(full, exitFull, rootRef);

  const resume = () => {
    releaseAll();
    setFull(true);
    apiRef.current?.resume();
  };

  const play = () => {
    releaseAll();
    setFull(true);
    apiRef.current?.start();
  };

  const total = LEVEL.crumbs.length;
  const stars = hud.mode === "done" ? starsFor(hud.secs) : 0;

  return (
    <section
      ref={rootRef}
      className={`bug${full ? " game-full" : ""}`}
      aria-label="Bug Walk (Controls Experiment)"
    >
      <div className="bug-frame">
        <div className="bug-hud">
          <span className="bug-pill bug-count">
            {hud.delivered}/{total} home
            {hud.carrying ? (
              <span className="bug-carry"> · carrying {hud.carrying}</span>
            ) : null}
          </span>
          {hud.best !== null ? (
            <span className="bug-pill bug-best-pill">
              best {formatTime(hud.best, true)}
            </span>
          ) : null}
          <span className="bug-pill bug-time">
            {formatTime(hud.secs, hud.mode === "done")}
          </span>
          {full ? <ExitFullPage onExit={exitFull} /> : null}
        </div>
        <div className="bug-play">
          <canvas
            ref={canvasRef}
            className="bug-canvas"
            role="img"
            aria-label="A picnic blanket seen from above, with an ant, some crumbs, sticky jam, a teacup, an apple, a plate and sugar cubes. The ant's anthill is in the bottom left corner."
          />
          {hud.mode === "ready" ? (
            <div className="bug-overlay">
              {noKeyboard ? (
                <div className="bug-card">
                  <p className="bug-card-title">Sorry!</p>
                  <p className="bug-card-copy">
                    This is a controls experiment and requires a physical
                    keyboard! Come back on desktop.
                  </p>
                </div>
              ) : (
                <div className="bug-card">
                  <p className="bug-card-title">Walk like an ant</p>
                  <p className="bug-card-copy">
                    Each key is one leg: Q S X on the left, O K M on the right.
                    Hold to lift a leg and swing it forward, let go to plant it
                    and push. Lift too many at once and you’ll fall. Bring
                    all {total} crumbs home.
                  </p>
                  <button
                    type="button"
                    className="bug-button"
                    onClick={play}
                  >
                    Start
                  </button>
                </div>
              )}
            </div>
          ) : null}
          {hud.mode === "paused" ? (
            <div className="bug-overlay">
              <div className="bug-card">
                <p className="bug-card-title">Paused</p>
                <p className="bug-card-copy">
                  {hud.delivered}/{total} crumbs home
                  {hud.carrying ? `, ${hud.carrying} on your back` : ""} after{" "}
                  {formatTime(hud.secs)}.
                </p>
                <div className="bug-card-actions">
                  <button type="button" className="bug-button" onClick={resume}>
                    Resume
                  </button>
                  <button
                    type="button"
                    className="bug-button bug-button-quiet"
                    onClick={play}
                  >
                    Start over
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
        {hud.mode === "done" ? (
          <div className="bug-result" role="status">
            <p className="bug-stars" aria-label={`${stars} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <span
                  key={n}
                  className={n <= stars ? "is-on" : undefined}
                  aria-hidden="true"
                >
                  ★
                </span>
              ))}
            </p>
            <p className="bug-verdict">
              <strong>Home in {formatTime(hud.secs, true)}.</strong>{" "}
              {VERDICTS[stars]}
              {hud.best !== null ? (
                <span className="bug-best">
                  {hud.newBest
                    ? " New best!"
                    : ` Best: ${formatTime(hud.best, true)}.`}
                </span>
              ) : null}
            </p>
            <button
              type="button"
              className="bug-button"
              onClick={play}
            >
              Play again
            </button>
          </div>
        ) : null}
        {noKeyboard ? null : (
          <p className="bug-tip">
            <strong>Stuck?</strong> Real insects mostly walk with a{" "}
            <em>tripod gait</em>: the front and back legs on one side move
            together with the middle leg on the other side. Try{" "}
            <kbd>Q</kbd> <kbd>X</kbd> <kbd>K</kbd> together, then{" "}
            <kbd>S</kbd> <kbd>O</kbd> <kbd>M</kbd>.
          </p>
        )}
      </div>
    </section>
  );
}
