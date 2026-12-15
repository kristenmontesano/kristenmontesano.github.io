export const WORLD_W = 720;
export const WORLD_H = 540;

/** Physical key positions, so the layout stays QSX / OKM-shaped on any keyboard. */
export const LEG_CODES = ["KeyQ", "KeyS", "KeyX", "KeyO", "KeyK", "KeyM"];
export const LEG_LETTERS = ["Q", "S", "X", "O", "K", "M"];
export const LEG_NAMES = [
  "Left front leg",
  "Left middle leg",
  "Left back leg",
  "Right front leg",
  "Right middle leg",
  "Right back leg",
];

/** Finishing at or under each time earns one more star (2 through 5). */
export const STAR_TIMES = [180, 120, 80, 55];

export function starsFor(secs: number) {
  return 1 + STAR_TIMES.filter((t) => secs <= t).length;
}

export const HIP_F = [9, 0, -9];
export const HIP_L = 6;
const FOOT_F = [24, 1, -24];
const FOOT_L = [26, 31, 27];
const LIFT_TUCK = 0.8;
const STRIDE = 10;
const SWING_RATE = 2 / 0.16;
const PUSH_RATE = 2 / 0.26;
const PUSH_SPEED = STRIDE * PUSH_RATE;
/** Planted legs that aren't pushing still grip the ground, so they drag. */
const IDLE_WEIGHT = 0.35;
const TURN_DAMPING = 60;
const TURN_GAIN = 1.8;
export const STICK_TIME = 0.4;
export const TOPPLE_TIME = 0.45;
export const RIGHTING_PRESSES = 8;
export const BODY_PARTS = [
  { f: 17, r: 9 },
  { f: 0, r: 8 },
  { f: -18, r: 13 },
];
const PICKUP_R = 22;
export const HOME_R = 38;
const WALL = 10;
const FOOTPRINT_LIFE = 4;

export type Vec = { x: number; y: number };

export type Shape =
  | { kind: "circle"; x: number; y: number; r: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number };

export type Obstacle = Shape & { look: "teacup" | "apple" | "plate" | "sugar" };

export type Crumb = Vec & { seed: number; state: "ground" | "carried" | "home" };

export type Leg = {
  side: -1 | 1;
  row: number;
  /** -1 = swung fully back, 1 = reached fully forward. */
  p: number;
  state: "idle" | "push" | "lifted";
  held: boolean;
  /** Set when a key is still held from before a topple; it must be let go first. */
  lockout: boolean;
  stuck: number;
  jammy: number;
  foot: Vec;
};

export type Footprint = Vec & { t: number; jam: boolean };

export type SimEvent = {
  kind: "pickup" | "deliver" | "topple" | "righted" | "stuck";
  x: number;
  y: number;
  n?: number;
};

export const LEVEL = {
  home: { x: 70, y: 468 },
  start: { x: 118, y: 418, a: -0.85 },
  obstacles: [
    { kind: "circle", x: 300, y: 135, r: 54, look: "teacup" },
    { kind: "circle", x: 535, y: 165, r: 34, look: "apple" },
    { kind: "circle", x: 480, y: 405, r: 68, look: "plate" },
    { kind: "rect", x: 232, y: 418, w: 34, h: 34, look: "sugar" },
    { kind: "rect", x: 270, y: 452, w: 30, h: 30, look: "sugar" },
    { kind: "rect", x: 625, y: 296, w: 30, h: 30, look: "sugar" },
  ] as Obstacle[],
  jam: [
    [
      { x: 398, y: 262, r: 24 },
      { x: 419, y: 249, r: 14 },
      { x: 380, y: 277, r: 12 },
    ],
    [
      { x: 145, y: 205, r: 17 },
      { x: 161, y: 216, r: 12 },
    ],
  ],
  crumbs: [
    { x: 205, y: 320 },
    { x: 150, y: 95 },
    { x: 398, y: 262 },
    { x: 652, y: 82 },
    { x: 632, y: 470 },
  ],
};

const JAM_SPOTS = LEVEL.jam.flat();

function cross(o: Vec, a: Vec, b: Vec) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function hull(points: Vec[]) {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Vec[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
      lower.pop();
    lower.push(p);
  }
  const upper: Vec[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0)
      upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function insideHull(h: Vec[], p: Vec) {
  if (h.length < 3) return false;
  for (let i = 0; i < h.length; i += 1) {
    if (cross(h[i], h[(i + 1) % h.length], p) < 0) return false;
  }
  return true;
}

function pushOut(shape: Shape, c: Vec, r: number): Vec {
  if (shape.kind === "circle") {
    const dx = c.x - shape.x;
    const dy = c.y - shape.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    const depth = shape.r + r - d;
    return depth > 0 ? { x: (dx / d) * depth, y: (dy / d) * depth } : { x: 0, y: 0 };
  }
  const qx = Math.max(shape.x, Math.min(c.x, shape.x + shape.w));
  const qy = Math.max(shape.y, Math.min(c.y, shape.y + shape.h));
  const dx = c.x - qx;
  const dy = c.y - qy;
  const d = Math.hypot(dx, dy);
  if (d > 1e-6) {
    const depth = r - d;
    return depth > 0 ? { x: (dx / d) * depth, y: (dy / d) * depth } : { x: 0, y: 0 };
  }
  const left = c.x - shape.x;
  const right = shape.x + shape.w - c.x;
  const top = c.y - shape.y;
  const bottom = shape.y + shape.h - c.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: -(left + r), y: 0 };
  if (m === right) return { x: right + r, y: 0 };
  if (m === top) return { x: 0, y: -(top + r) };
  return { x: 0, y: bottom + r };
}

export function inJam(p: Vec) {
  return JAM_SPOTS.some((j) => Math.hypot(p.x - j.x, p.y - j.y) < j.r);
}

export class BugSim {
  x = 0;
  y = 0;
  a = 0;
  t = 0;
  legs: Leg[] = [];
  crumbs: Crumb[] = [];
  footprints: Footprint[] = [];
  wobble = 0;
  lean: Vec = { x: 0, y: 0 };
  flipped = false;
  righting = 0;
  delivered = 0;
  events: SimEvent[] = [];

  constructor() {
    this.reset();
  }

  reset() {
    const { start } = LEVEL;
    this.x = start.x;
    this.y = start.y;
    this.a = start.a;
    this.t = 0;
    this.wobble = 0;
    this.flipped = false;
    this.righting = 0;
    this.delivered = 0;
    this.footprints = [];
    this.events = [];
    this.legs = [0, 1, 2, 3, 4, 5].map((i) => ({
      side: i < 3 ? -1 : 1,
      row: i % 3,
      p: 0,
      state: "idle",
      held: false,
      lockout: false,
      stuck: 0,
      jammy: 0,
      foot: { x: 0, y: 0 },
    }));
    this.crumbs = LEVEL.crumbs.map((c, i) => ({ ...c, seed: i * 7.31 + 1.7, state: "ground" }));
    this.updateFeet();
  }

  get carrying() {
    return this.crumbs.filter((c) => c.state === "carried").length;
  }

  get done() {
    return this.delivered === this.crumbs.length;
  }

  toWorld(f: number, l: number): Vec {
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    return { x: this.x + c * f - s * l, y: this.y + s * f + c * l };
  }

  hip(i: number) {
    const leg = this.legs[i];
    return this.toWorld(HIP_F[leg.row], leg.side * HIP_L);
  }

  /** Whether a held key is failing to lift its foot out of jam. */
  isStuck(i: number) {
    const leg = this.legs[i];
    return leg.held && !leg.lockout && leg.state !== "lifted" && leg.stuck > 0;
  }

  press(i: number) {
    const leg = this.legs[i];
    leg.held = true;
    if (this.flipped) {
      this.righting += 1;
      if (this.righting >= RIGHTING_PRESSES) this.rightSelf();
      return;
    }
    if (leg.state !== "lifted" && !inJam(leg.foot)) this.lift(leg);
  }

  release(i: number) {
    const leg = this.legs[i];
    leg.held = false;
    leg.lockout = false;
    leg.stuck = 0;
    if (!this.flipped && leg.state === "lifted") this.plant(leg);
  }

  private lift(leg: Leg) {
    if (inJam(leg.foot)) leg.jammy = 3;
    leg.state = "lifted";
    leg.stuck = 0;
  }

  private plant(leg: Leg) {
    leg.state = "push";
    this.updateFeet();
    let jam = inJam(leg.foot);
    if (!jam && leg.jammy > 0) {
      jam = true;
      leg.jammy -= 1;
    }
    this.footprints.push({ x: leg.foot.x, y: leg.foot.y, t: this.t, jam });
  }

  private topple() {
    this.flipped = true;
    this.righting = 0;
    for (const leg of this.legs) {
      leg.state = "lifted";
      leg.stuck = 0;
    }
    this.events.push({ kind: "topple", x: this.x, y: this.y });
  }

  private rightSelf() {
    this.flipped = false;
    this.righting = 0;
    this.wobble = 0;
    for (const leg of this.legs) {
      leg.state = "idle";
      leg.p = 0;
      leg.stuck = 0;
      leg.lockout = leg.held;
    }
    this.updateFeet();
    this.events.push({ kind: "righted", x: this.x, y: this.y });
  }

  private updateFeet() {
    for (const leg of this.legs) {
      const tuck = leg.state === "lifted" ? LIFT_TUCK : 1;
      leg.foot = this.toWorld(
        FOOT_F[leg.row] + leg.p * STRIDE,
        leg.side * FOOT_L[leg.row] * tuck,
      );
    }
  }

  step(dt: number) {
    this.t += dt;
    this.footprints = this.footprints.filter((f) => this.t - f.t < FOOTPRINT_LIFE);
    if (this.flipped) return;

    for (const leg of this.legs) {
      if (leg.held && !leg.lockout && leg.state !== "lifted") {
        if (!inJam(leg.foot)) {
          this.lift(leg);
        } else {
          if (leg.stuck === 0) this.events.push({ kind: "stuck", ...leg.foot });
          leg.stuck += dt;
          if (leg.stuck >= STICK_TIME) this.lift(leg);
        }
      }
      if (leg.state === "lifted") {
        leg.p = Math.min(1, leg.p + SWING_RATE * dt);
      } else if (leg.state === "push") {
        leg.p -= PUSH_RATE * dt;
        if (leg.p <= -1) {
          leg.p = -1;
          leg.state = "idle";
        }
      }
    }

    // Each planted foot asks the body to slide forward past it at its push speed;
    // a least-squares fit over forward speed and turn rate settles the disagreements.
    let sw = 0;
    let swl = 0;
    let swl2 = 0;
    let swu = 0;
    let swul = 0;
    for (const leg of this.legs) {
      if (leg.state === "lifted") continue;
      const pushing = leg.state === "push";
      const w = pushing ? 1 : IDLE_WEIGHT;
      const l = leg.side * FOOT_L[leg.row];
      const u = pushing ? PUSH_SPEED : 0;
      sw += w;
      swl += w * l;
      swl2 += w * l * l;
      swu += w * u;
      swul += w * u * l;
    }
    let v = 0;
    let turn = 0;
    if (sw > 0) {
      const a12 = -swl;
      const a21 = swl;
      const a22 = -(swl2 + TURN_DAMPING);
      const det = sw * a22 - a12 * a21;
      v = (swu * a22 - a12 * swul) / det;
      turn = ((sw * swul - a21 * swu) / det) * TURN_GAIN;
    }

    this.a += turn * dt;
    this.x += Math.cos(this.a) * v * dt;
    this.y += Math.sin(this.a) * v * dt;
    this.collide();
    this.updateFeet();
    this.checkBalance(dt);
    this.collect();
  }

  private collide() {
    for (let pass = 0; pass < 3; pass += 1) {
      for (const part of BODY_PARTS) {
        const c = this.toWorld(part.f, 0);
        let dx = 0;
        let dy = 0;
        if (c.x - part.r < WALL) dx += WALL - (c.x - part.r);
        if (c.x + part.r > WORLD_W - WALL) dx -= c.x + part.r - (WORLD_W - WALL);
        if (c.y - part.r < WALL) dy += WALL - (c.y - part.r);
        if (c.y + part.r > WORLD_H - WALL) dy -= c.y + part.r - (WORLD_H - WALL);
        for (const o of LEVEL.obstacles) {
          const push = pushOut(o, c, part.r);
          dx += push.x;
          dy += push.y;
        }
        this.x += dx;
        this.y += dy;
      }
    }
  }

  private checkBalance(dt: number) {
    const planted = this.legs.filter((l) => l.state !== "lifted").map((l) => l.foot);
    if (insideHull(hull(planted), this)) {
      this.wobble = Math.max(0, this.wobble - dt * 3);
      return;
    }
    if (planted.length) {
      const cx = planted.reduce((s, p) => s + p.x, 0) / planted.length;
      const cy = planted.reduce((s, p) => s + p.y, 0) / planted.length;
      const d = Math.hypot(this.x - cx, this.y - cy) || 1;
      this.lean = { x: (this.x - cx) / d, y: (this.y - cy) / d };
    } else {
      this.lean = { x: Math.cos(this.a), y: Math.sin(this.a) };
    }
    this.wobble += dt;
    if (this.wobble >= TOPPLE_TIME) this.topple();
  }

  private collect() {
    const head = this.toWorld(BODY_PARTS[0].f, 0);
    for (const crumb of this.crumbs) {
      if (crumb.state !== "ground") continue;
      if (Math.hypot(head.x - crumb.x, head.y - crumb.y) < PICKUP_R) {
        crumb.state = "carried";
        this.events.push({ kind: "pickup", x: crumb.x, y: crumb.y });
      }
    }
    const { home } = LEVEL;
    const n = this.carrying;
    if (n && Math.hypot(this.x - home.x, this.y - home.y) < HOME_R) {
      for (const crumb of this.crumbs) if (crumb.state === "carried") crumb.state = "home";
      this.delivered += n;
      this.events.push({ kind: "deliver", x: home.x, y: home.y, n });
    }
  }
}
