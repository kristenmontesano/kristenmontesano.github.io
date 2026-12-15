export const WORLD_W = 600;
export const WORLD_H = 460;

export const POCKET = {
  x: 30,
  y: 24,
  w: 540,
  h: 422,
  hem: 38,
  rTop: 18,
  rBottom: 84,
};

const AREA = { left: 50, right: 550, top: 76, bottom: 428, r: 66 };

const SEG = 8;
const DAMP = 0.82;
const ITERATIONS = 12;
const BEND_MIN = SEG * 1.78;
const LIFT = 4;
const SLOPE = 0.15;
const FALL = 0.05;
const MAX_DRAG_STEP = 22;
const MAX_STRETCH = 1.25;
const GHOST_STEPS = 12;
/** How far (in segments, summed over both cords) a crossing can slide in one step and stay itself. */
const MATCH_SEGS = 4;
/** Per-iteration pull holding a wrapped crossing's two cords together. */
const GRIP = 0.6;
/** A wrap whose crossing briefly stops intersecting holds on this long if the cords stay touching. */
const HOLD_STEPS = 20;
const HOLD_GAP = 6;
/** Cinched wrap: the looping cord hugs the other in about this much cord... */
const WRAP_LOOP = 4.5;
/** ...gripping this much of the cord it wraps around. */
const WRAP_CORE = 2.4;
const CINCH_RATE = 0.12;
const CINCH_SLIP = 5;
/** A held point this far from the pointer counts as being pulled. */
const PULL_MIN = 0.3;
/** After this many steps without a pull, damping ramps up toward SETTLE_DAMP. */
const SETTLE_AFTER = 3;
const SETTLE_DAMP = 0.3;
const SETTLE_RAMP = 0.1;
/** The cord sleeps once no point has moved more than REST_MOVE for REST_STEPS steps... */
const REST_MOVE = 0.08;
const REST_STEPS = 4;
/** ...or SETTLE_MAX steps (half a second) after the last pull, whichever comes first. */
const SETTLE_MAX = 30;
/** New crossings only form while pulling, or for this many steps after. */
const BIRTH_GRACE = 3;

/**
 * Wraps (over, then back under) are the real tangles; a cord just lying
 * across another is worth a little. Soft caps per pairing of cords mean
 * spinning one bud around one cord plateaus, while wrapping both buds and the
 * jack together is what pushes the score up.
 */
const WRAP_POINTS = 3;
const WRAP_FULL = 3;
const WRAP_HALF = 3;
const CROSS_POINTS = 0.5;
const CROSS_CAP = 6;
const SAME_CHAIN_CAP = 2;

/** Tangles needed for 2★, 3★, 4★, and 5★ (tuned to the capped score). */
export const STAR_STEPS = [12, 24, 36, 48];

export function starsFor(tangles: number) {
  let stars = 1;
  for (const need of STAR_STEPS) if (tangles >= need) stars += 1;
  return stars;
}

export function scoreTangles(sim: {
  crossings: Crossing[];
  segments: Segment[];
}) {
  const counts = new Map<string, { wrapped: number; plain: number }>();
  for (const c of sim.crossings) {
    const a = sim.segments[c.over].chain;
    const b = sim.segments[c.under].chain;
    const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
    const n = counts.get(key) ?? { wrapped: 0, plain: 0 };
    if (c.wrap) n.wrapped += 1;
    else n.plain += 1;
    counts.set(key, n);
  }
  let score = 0;
  for (const [key, { wrapped, plain }] of counts) {
    const [a, b] = key.split(":").map(Number);
    if (a === b) {
      score += Math.min(plain, SAME_CHAIN_CAP) * CROSS_POINTS;
      continue;
    }
    // Each full turn around the other cord is two wrapped crossings.
    const wraps = Math.floor(wrapped / 2);
    const full = Math.min(wraps, WRAP_FULL);
    const half = Math.min(Math.max(wraps - WRAP_FULL, 0), WRAP_HALF);
    score += (full + half * 0.5) * WRAP_POINTS;
    score += Math.min(plain + (wrapped % 2), CROSS_CAP) * CROSS_POINTS;
  }
  return Math.floor(score);
}

export type PointKind = "cord" | "split" | "budL" | "budR" | "jack";

export type CordPoint = {
  x: number;
  y: number;
  px: number;
  py: number;
  /** How lifted this bit is by a nearby grab; lifted cord wins new crossings. */
  h: number;
  kind: PointKind;
  radius: number;
  pinned: boolean;
};

export type Segment = { a: number; b: number; chain: number; k: number };

export type Crossing = {
  x: number;
  y: number;
  over: number;
  under: number;
  /** Creation order; newer crossings are drawn later. */
  born: number;
  /** Where the crossing sits along the over / under cord, in segments from the splitter. */
  so: number;
  su: number;
  /** One cord goes over then under another here, so the crossing grips and cinches. */
  wrap: boolean;
  /** Steps a wrap has been held without the cords geometrically crossing. */
  lost: number;
};

type Ghost = Crossing & { age: number };

type Side = { c: Crossing; own: "so" | "su"; partner: "so" | "su" };

type Hit = { i: number; j: number; t: number; u: number; x: number; y: number };

type Grab = {
  index: number;
  tx: number;
  ty: number;
  ox: number;
  oy: number;
  /** Pointer target as of the last step, to tell an actual pull from holding still. */
  lx: number;
  ly: number;
};

const RADIUS: Record<PointKind, number> = {
  cord: 4,
  split: 6,
  budL: 15,
  budR: 15,
  jack: 11,
};

export function isHandle(kind: PointKind) {
  return kind === "budL" || kind === "budR" || kind === "jack";
}

function segmentHit(a: CordPoint, b: CordPoint, c: CordPoint, d: CordPoint) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = c.x - a.x;
  const qy = c.y - a.y;
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  if (t < 0 || t >= 1 || u < 0 || u >= 1) return null;
  return { t, u, x: a.x + rx * t, y: a.y + ry * t };
}

export class HeadphoneSim {
  points: CordPoint[] = [];
  segments: Segment[] = [];
  /** Left bud, right bud, stem; each starts at the splitter. */
  chains: number[][] = [];
  /** Segment indices of each chain, in order from the splitter. */
  chainSegs: number[][] = [];
  crossings: Crossing[] = [];
  /** New crossings from the last step that raised the tangle count. */
  fresh: { x: number; y: number }[] = [];
  private grabs = new Map<number, Grab>();
  private births = 0;
  /** Recently vanished crossings, so a one-step flicker keeps its over/under and doesn't pop. */
  private ghosts: Ghost[] = [];
  /** Something held is actually being moved this step. */
  private pulling = false;
  /** Steps since anything was pulled. */
  private idle = 0;
  /** Consecutive still steps while idle. */
  private calm = 0;
  private asleep = false;

  constructor() {
    this.reset();
  }

  get tangles() {
    return this.crossings.length;
  }

  reset() {
    this.points = [];
    this.segments = [];
    this.chains = [];
    this.chainSegs = [];
    this.crossings = [];
    this.fresh = [];
    this.ghosts = [];
    this.grabs.clear();
    this.births = 0;
    this.pulling = false;
    this.idle = 0;
    this.calm = 0;
    this.asleep = false;

    const add = (x: number, y: number, kind: PointKind) => {
      this.points.push({
        x,
        y,
        px: x,
        py: y,
        h: 0,
        kind,
        radius: RADIUS[kind],
        pinned: false,
      });
      return this.points.length - 1;
    };

    const sx = 300;
    const sy = 236;
    const split = add(sx, sy, "split");
    const rad = (deg: number) => (deg * Math.PI) / 180;

    const branch = (
      chain: number,
      count: number,
      end: PointKind,
      angleAt: (k: number) => number,
    ) => {
      const indices = [split];
      let x = sx;
      let y = sy;
      for (let k = 1; k <= count; k += 1) {
        const angle = angleAt(k);
        x += Math.cos(angle) * SEG;
        y += Math.sin(angle) * SEG;
        indices.push(add(x, y, k === count ? end : "cord"));
      }
      this.chains.push(indices);
      const segs: number[] = [];
      for (let k = 0; k < indices.length - 1; k += 1) {
        segs.push(this.segments.length);
        this.segments.push({ a: indices[k], b: indices[k + 1], chain, k });
      }
      this.chainSegs.push(segs);
    };

    branch(0, 22, "budL", (k) => rad(-160 + k * 1.5));
    branch(1, 22, "budR", (k) => rad(-20 - k * 1.5));
    branch(2, 22, "jack", (k) =>
      rad(90 + 34 * Math.sin((k / 22) * Math.PI * 2)),
    );

    for (const p of this.points) {
      this.clamp(p);
      p.px = p.x;
      p.py = p.y;
    }
  }

  pick(x: number, y: number, reach = 0) {
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < this.points.length; i += 1) {
      const p = this.points[i];
      if (p.pinned) continue;
      const handle = isHandle(p.kind);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > (handle ? p.radius + 10 : 12) + reach) continue;
      const score = handle ? d - 14 : d;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  grab(id: number, x: number, y: number, reach = 0) {
    const index = this.pick(x, y, reach);
    if (index < 0) return false;
    const p = this.points[index];
    p.pinned = true;
    this.grabs.set(id, {
      index,
      tx: x,
      ty: y,
      ox: p.x - x,
      oy: p.y - y,
      lx: x,
      ly: y,
    });
    return true;
  }

  drag(id: number, x: number, y: number) {
    const g = this.grabs.get(id);
    if (!g) return;
    g.tx = x;
    g.ty = y;
  }

  release(id: number) {
    const g = this.grabs.get(id);
    if (!g) return;
    this.points[g.index].pinned = false;
    this.grabs.delete(id);
  }

  releaseAll() {
    for (const id of [...this.grabs.keys()]) this.release(id);
  }

  isGrabbing(id: number) {
    return this.grabs.has(id);
  }

  grabbed() {
    return new Set([...this.grabs.values()].map((g) => g.index));
  }

  step(moving: boolean) {
    this.pulling = false;
    this.fresh = [];
    if (moving) {
      // Only a pointer that's actually moving counts; holding past the cord's slack is just holding.
      for (const g of this.grabs.values()) {
        if (Math.hypot(g.tx - g.lx, g.ty - g.ly) <= PULL_MIN) continue;
        this.pulling = true;
        g.lx = g.tx;
        g.ly = g.ty;
      }
      if (this.pulling) {
        this.idle = 0;
        this.calm = 0;
        this.asleep = false;
      } else {
        this.idle += 1;
      }
    }

    if (moving && !this.asleep) {
      const damp =
        this.idle < SETTLE_AFTER
          ? DAMP
          : Math.max(
              SETTLE_DAMP,
              DAMP - (this.idle - SETTLE_AFTER + 1) * SETTLE_RAMP,
            );
      for (const p of this.points) {
        if (p.pinned) continue;
        const vx = (p.x - p.px) * damp;
        const vy = (p.y - p.py) * damp;
        p.px = p.x;
        p.py = p.y;
        p.x += vx;
        p.y += vy;
      }

      for (const g of this.grabs.values()) {
        const p = this.points[g.index];
        const dx = g.tx + g.ox - p.x;
        const dy = g.ty + g.oy - p.y;
        const d = Math.hypot(dx, dy);
        const s = d > MAX_DRAG_STEP ? MAX_DRAG_STEP / d : 1;
        p.x += dx * s;
        p.y += dy * s;
        this.clamp(p);
        p.px = p.x;
        p.py = p.y;
      }

      for (let iter = 0; iter < ITERATIONS; iter += 1) {
        this.solveLengths(iter % 2 === 1);
        if (iter % 2 === 0) this.solveBending();
        this.solveWraps();
        for (const p of this.points) if (!p.pinned) this.clamp(p);
      }
      for (let iter = 0; iter < 4; iter += 1) this.solveLengths(iter % 2 === 1);
      this.limitStretch();

      // Once nothing's being moved and the cord has stopped drifting, freeze it until the next pull.
      let most = 0;
      for (const p of this.points) {
        most = Math.max(most, Math.abs(p.x - p.px), Math.abs(p.y - p.py));
      }
      this.calm =
        this.idle > SETTLE_AFTER && most < REST_MOVE ? this.calm + 1 : 0;
      if (this.calm >= REST_STEPS || this.idle >= SETTLE_MAX) {
        this.asleep = true;
        for (const p of this.points) {
          p.px = p.x;
          p.py = p.y;
        }
      }
      this.updateCrossings();
    }

    this.solveHeights();
  }

  private clamp(p: CordPoint) {
    const r = p.radius;
    p.x = Math.min(AREA.right - r, Math.max(AREA.left + r, p.x));
    p.y = Math.min(AREA.bottom - r, Math.max(AREA.top + r, p.y));
    const cr = AREA.r;
    const cy = AREA.bottom - cr;
    if (p.y <= cy) return;
    let cx: number | null = null;
    if (p.x < AREA.left + cr) cx = AREA.left + cr;
    else if (p.x > AREA.right - cr) cx = AREA.right - cr;
    if (cx === null) return;
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    const max = cr - r;
    if (d > max) {
      p.x = cx + (dx / d) * max;
      p.y = cy + (dy / d) * max;
    }
  }

  private separate(a: CordPoint, b: CordPoint, min: number) {
    const wa = a.pinned ? 0 : 1;
    const wb = b.pinned ? 0 : 1;
    const w = wa + wb;
    if (!w) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min || d2 < 1e-10) return;
    const d = Math.sqrt(d2);
    const k = (min - d) / d / w;
    a.x -= dx * k * wa;
    a.y -= dy * k * wa;
    b.x += dx * k * wb;
    b.y += dy * k * wb;
  }

  private solveLengths(reverse: boolean) {
    const segs = this.segments;
    for (let n = 0; n < segs.length; n += 1) {
      const s = segs[reverse ? segs.length - 1 - n : n];
      const a = this.points[s.a];
      const b = this.points[s.b];
      const wa = a.pinned ? 0 : 1;
      const wb = b.pinned ? 0 : 1;
      const w = wa + wb;
      if (!w) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-6;
      const k = (d - SEG) / d / w;
      a.x += dx * k * wa;
      a.y += dy * k * wa;
      b.x -= dx * k * wb;
      b.y -= dy * k * wb;
    }
  }

  /** Keeps every bend gentle so the cord curves instead of kinking. */
  private solveBending() {
    const pts = this.points;
    for (const chain of this.chains) {
      for (let k = 0; k < chain.length - 2; k += 1) {
        this.separate(pts[chain[k]], pts[chain[k + 2]], BEND_MIN);
      }
    }
    const [left, right, stem] = this.chains;
    this.separate(pts[left[1]], pts[right[1]], SEG * 1.2);
    this.separate(pts[left[1]], pts[stem[1]], SEG * 1.6);
    this.separate(pts[right[1]], pts[stem[1]], SEG * 1.6);
  }

  /** If a held end is yanked past the cord's slack, hold it back instead of stretching the cord. */
  private limitStretch() {
    for (const g of this.grabs.values()) {
      const p = this.points[g.index];
      for (const s of this.segments) {
        if (s.a !== g.index && s.b !== g.index) continue;
        const o = this.points[s.a === g.index ? s.b : s.a];
        const dx = p.x - o.x;
        const dy = p.y - o.y;
        const d = Math.hypot(dx, dy);
        const max = SEG * MAX_STRETCH;
        if (d > max) {
          p.x = o.x + (dx / d) * max;
          p.y = o.y + (dy / d) * max;
          p.px = p.x;
          p.py = p.y;
        }
      }
    }
  }

  private speed(seg: Segment) {
    const a = this.points[seg.a];
    const b = this.points[seg.b];
    return (
      Math.hypot(a.x - a.px, a.y - a.py) + Math.hypot(b.x - b.px, b.y - b.py)
    );
  }

  private heightAt(seg: Segment, t: number) {
    const a = this.points[seg.a];
    const b = this.points[seg.b];
    return a.h + (b.h - a.h) * t;
  }

  /** The point `s` segments along a chain, plus the segment ends it's blended from. */
  private at(chain: number, s: number) {
    const segs = this.chainSegs[chain];
    const k = Math.min(segs.length - 1, Math.max(0, Math.floor(s)));
    const t = Math.min(1, Math.max(0, s - k));
    const seg = this.segments[segs[k]];
    const a = this.points[seg.a];
    const b = this.points[seg.b];
    return { a, b, t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  private segAt(chain: number, s: number) {
    const segs = this.chainSegs[chain];
    return segs[Math.min(segs.length - 1, Math.max(0, Math.floor(s)))];
  }

  /** Holds each wrapped crossing's two cords together, so the wrap grips and drags the other cord along. */
  private solveWraps() {
    for (const c of this.crossings) {
      if (!c.wrap) continue;
      const o = this.at(this.segments[c.over].chain, c.so);
      const u = this.at(this.segments[c.under].chain, c.su);
      const dx = u.x - o.x;
      const dy = u.y - o.y;
      const parts: [CordPoint, number][] = [
        [o.a, 1 - o.t],
        [o.b, o.t],
        [u.a, u.t - 1],
        [u.b, -u.t],
      ];
      let den = 0;
      for (const [p, g] of parts) if (!p.pinned) den += g * g;
      if (den < 1e-6) continue;
      const k = GRIP / den;
      for (const [p, g] of parts) {
        if (p.pinned) continue;
        p.x += dx * g * k;
        p.y += dy * g * k;
      }
    }
  }

  /** Nearest held point on a chain to position `s`, in segments. */
  private heldOn(chain: number, s: number) {
    const indices = this.chains[chain];
    let best: number | null = null;
    for (const g of this.grabs.values()) {
      const k = indices.indexOf(g.index);
      if (k < 0) continue;
      if (best === null || Math.abs(k - s) < Math.abs(best - s)) best = k;
    }
    return best;
  }

  /**
   * When the held cord comes back across a cord it already crossed, it's going
   * around it: returns whether the held cord was over at that previous pass.
   */
  private previousPass(
    list: Crossing[],
    chain: number,
    s: number,
    other: number,
  ) {
    if (chain === other) return null;
    const hold = this.heldOn(chain, s);
    if (hold === null || hold === s) return null;
    const dir = Math.sign(hold - s);
    const segs = this.segments;
    let best: boolean | null = null;
    let bestD = Infinity;
    for (const c of list) {
      const co = segs[c.over].chain;
      const cu = segs[c.under].chain;
      let p: number;
      let over: boolean;
      if (co === chain && cu === other) {
        p = c.so;
        over = true;
      } else if (cu === chain && co === other) {
        p = c.su;
        over = false;
      } else continue;
      const d = (s - p) * dir;
      if (d > 0 && d < bestD) {
        bestD = d;
        best = over;
      }
    }
    return best;
  }

  /** Finds crossings, keeping each one's over/under as it slides along the cord. */
  private updateCrossings() {
    const segs = this.segments;
    const live = this.crossings.length;
    const previous: (Crossing | Ghost)[] = [...this.crossings, ...this.ghosts];
    const hits = this.findHits();

    const cands: { h: number; n: number; overIsI: boolean; cost: number }[] =
      [];
    hits.forEach((hit, h) => {
      const ci = segs[hit.i].chain;
      const cj = segs[hit.j].chain;
      const si = segs[hit.i].k + hit.t;
      const sj = segs[hit.j].k + hit.u;
      previous.forEach((prev, n) => {
        const co = segs[prev.over].chain;
        const cu = segs[prev.under].chain;
        if (co === ci && cu === cj) {
          const cost = Math.abs(prev.so - si) + Math.abs(prev.su - sj);
          if (cost < MATCH_SEGS) cands.push({ h, n, overIsI: true, cost });
        }
        if (co === cj && cu === ci) {
          const cost = Math.abs(prev.so - sj) + Math.abs(prev.su - si);
          if (cost < MATCH_SEGS) cands.push({ h, n, overIsI: false, cost });
        }
      });
    });
    cands.sort((a, b) => a.cost - b.cost);
    const matched = new Map<number, (typeof cands)[number]>();
    const claimed = new Set<number>();
    for (const c of cands) {
      if (matched.has(c.h) || claimed.has(c.n)) continue;
      matched.set(c.h, c);
      claimed.add(c.n);
    }

    const make = (hit: Hit, overIsI: boolean, born: number, wrap: boolean) => {
      const si = segs[hit.i].k + hit.t;
      const sj = segs[hit.j].k + hit.u;
      return {
        x: hit.x,
        y: hit.y,
        over: overIsI ? hit.i : hit.j,
        under: overIsI ? hit.j : hit.i,
        so: overIsI ? si : sj,
        su: overIsI ? sj : si,
        born,
        wrap,
        lost: 0,
      };
    };

    const next: Crossing[] = [];
    hits.forEach((hit, h) => {
      const m = matched.get(h);
      if (m)
        next.push(make(hit, m.overIsI, previous[m.n].born, previous[m.n].wrap));
    });

    // A wrap pulled tight can stop intersecting for a moment; it's still wrapped while the cords touch.
    previous.forEach((c, n) => {
      if (n >= live || claimed.has(n) || !c.wrap || c.lost >= HOLD_STEPS)
        return;
      const co = segs[c.over].chain;
      const cu = segs[c.under].chain;
      if (this.offEnd(co, c.so) || this.offEnd(cu, c.su)) return;
      const o = this.at(co, c.so);
      const u = this.at(cu, c.su);
      if (Math.hypot(o.x - u.x, o.y - u.y) > HOLD_GAP) return;
      claimed.add(n);
      next.push({
        ...c,
        x: (o.x + u.x) / 2,
        y: (o.y + u.y) / 2,
        lost: c.lost + 1,
      });
    });

    const fresh: { x: number; y: number }[] = [];
    hits.forEach((hit, h) => {
      // A cord coming to rest doesn't wander into brand-new crossings.
      if (matched.has(h) || this.idle > BIRTH_GRACE) return;
      const si = segs[hit.i];
      const sj = segs[hit.j];
      const hi = this.heightAt(si, hit.t);
      const hj = this.heightAt(sj, hit.u);
      let overIsI: boolean;
      if (Math.abs(hi - hj) > 0.05) {
        // Whatever you're holding goes over, unless it's coming back around a cord it already crossed.
        const moverIsI = hi > hj;
        const mover = moverIsI ? si : sj;
        const was = this.previousPass(
          next,
          mover.chain,
          mover.k + (moverIsI ? hit.t : hit.u),
          (moverIsI ? sj : si).chain,
        );
        const moverOver = was === null ? true : !was;
        overIsI = moverIsI === moverOver;
      } else {
        overIsI = this.speed(si) >= this.speed(sj);
      }
      this.births += 1;
      next.push(make(hit, overIsI, this.births, false));
      fresh.push({ x: hit.x, y: hit.y });
    });

    const ghosts: Ghost[] = [];
    previous.forEach((c, n) => {
      if (claimed.has(n)) return;
      const age = n < live ? 0 : (c as Ghost).age + 1;
      if (age < GHOST_STEPS) ghosts.push({ ...c, age });
    });

    this.fresh = fresh.slice(0, Math.max(0, next.length - live));
    this.ghosts = ghosts;
    this.crossings = next;
    const wraps = this.findWraps(next);
    // Wraps only draw tight under tension, so a cord left alone stays put.
    if (this.pulling) this.cinch(wraps);
  }

  /** Slid off the free end of its cord. */
  private offEnd(chain: number, s: number) {
    return s > this.chainSegs[chain].length - 0.6;
  }

  /**
   * A wrap is two crossings in a row between the same two cords where one goes
   * over then under the other. Marks them and returns the pairs.
   */
  private findWraps(list: Crossing[]) {
    const segs = this.segments;
    const byPair = new Map<string, Side[]>();
    for (const c of list) {
      c.wrap = false;
      const co = segs[c.over].chain;
      const cu = segs[c.under].chain;
      if (co === cu) continue;
      // Walk along the lower-numbered chain; the over/under flips the same way from either side.
      const side: Side =
        co < cu
          ? { c, own: "so", partner: "su" }
          : { c, own: "su", partner: "so" };
      const key = `${Math.min(co, cu)}:${Math.max(co, cu)}`;
      const sides = byPair.get(key) ?? [];
      sides.push(side);
      byPair.set(key, sides);
    }
    const pairs: [Side, Side][] = [];
    for (const sides of byPair.values()) {
      sides.sort((a, b) => a.c[a.own] - b.c[b.own]);
      for (let n = 1; n < sides.length; n += 1) {
        const a = sides[n - 1];
        const b = sides[n];
        if (a.own === b.own) continue;
        a.c.wrap = true;
        b.c.wrap = true;
        pairs.push([a, b]);
      }
    }
    return pairs;
  }

  /** Draws each wrap tight: the looping cord hugs the one it's wrapped around. */
  private cinch(pairs: [Side, Side][]) {
    const gap = (c: Crossing) => {
      const o = this.at(this.segments[c.over].chain, c.so);
      const u = this.at(this.segments[c.under].chain, c.su);
      return Math.hypot(o.x - u.x, o.y - u.y);
    };
    const pull = (a: Side, b: Side, key: "own" | "partner", target: number) => {
      const ka = a[key];
      const kb = b[key];
      const d = b.c[kb] - a.c[ka];
      const excess = Math.abs(d) - target;
      if (excess <= 0) return;
      const r = Math.min(CINCH_RATE, excess / 2) * Math.sign(d);
      a.c[ka] += r;
      b.c[kb] -= r;
    };
    for (const [a, b] of pairs) {
      // Cords that are being yanked apart slip instead of cinching.
      if (gap(a.c) > CINCH_SLIP || gap(b.c) > CINCH_SLIP) continue;
      const own = Math.abs(b.c[b.own] - a.c[a.own]);
      const partner = Math.abs(b.c[b.partner] - a.c[a.partner]);
      const ownLoops = own >= partner;
      pull(a, b, "own", ownLoops ? WRAP_LOOP : WRAP_CORE);
      pull(a, b, "partner", ownLoops ? WRAP_CORE : WRAP_LOOP);
    }
    for (const c of this.crossings) {
      if (!c.wrap) continue;
      c.over = this.segAt(this.segments[c.over].chain, c.so);
      c.under = this.segAt(this.segments[c.under].chain, c.su);
    }
  }

  private findHits() {
    const pts = this.points;
    const segs = this.segments;
    const out: Hit[] = [];
    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const a = pts[s.a];
      const b = pts[s.b];
      for (let j = i + 1; j < segs.length; j += 1) {
        const t = segs[j];
        if (s.a === t.a || s.a === t.b || s.b === t.a || s.b === t.b) continue;
        const c = pts[t.a];
        const d = pts[t.b];
        if (
          Math.max(a.x, b.x) < Math.min(c.x, d.x) ||
          Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
          Math.max(a.y, b.y) < Math.min(c.y, d.y) ||
          Math.max(c.y, d.y) < Math.min(a.y, b.y)
        ) {
          continue;
        }
        const hit = segmentHit(a, b, c, d);
        if (hit) out.push({ i, j, ...hit });
      }
    }
    return out;
  }

  private solveHeights() {
    const pts = this.points;
    const held = this.grabbed();
    for (let i = 0; i < pts.length; i += 1) {
      pts[i].h = held.has(i) ? LIFT : Math.max(0, pts[i].h - FALL);
    }
    for (let pass = 0; pass < 2; pass += 1) {
      for (const chain of this.chains) {
        for (let k = 1; k < chain.length; k += 1) {
          const a = pts[chain[k - 1]];
          const b = pts[chain[k]];
          if (a.h - SLOPE > b.h) b.h = a.h - SLOPE;
        }
        for (let k = chain.length - 1; k > 0; k -= 1) {
          const a = pts[chain[k - 1]];
          const b = pts[chain[k]];
          if (b.h - SLOPE > a.h) a.h = b.h - SLOPE;
        }
      }
    }
  }
}
