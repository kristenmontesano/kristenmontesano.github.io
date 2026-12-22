/**
 * A side-on slice of a sloping beach. x runs up the beach (sea on the left, dunes on the
 * right), z is height. Clam depth `d` is measured from the sand surface down to the
 * centre of the shell, so negative values sit above the sand.
 */
export const BEACH_W = 1500;
export const SLOPE = 0.08;
export const TIDE_SECS = 180;
const TIDE_MID = 60;
const TIDE_AMP = 28;

/** Plankton eaten at or above each count earns one more star (2 through 5). */
export const STAR_FOOD = [20, 45, 80, 130];

export function starsFor(food: number) {
  return 1 + STAR_FOOD.filter((t) => food >= t).length;
}

export const SHELL_L = 34;
export const SH = 11;
export const FOOT_ROOT = SH * 0.8;
export const FOOT_MAX = 30;
export const SIPHON_ROOT = SH * 0.7;
export const SIPHON_LEN = 14;
/** Resting on the sand, ventral edge down, nothing buried. */
export const REST_D = -SH + 1;
/** Deep enough that the sand grips the shell against the swash. */
export const HOLD_D = 4;
/** Shell centre must be at least this deep before the siphons can feed. */
export const FEED_D = 0;
/** Shell centre depth a sanderling's bill can't reach past. */
export const BILL_SAFE = 24;
const MAX_D = 44;

/** Input arrives in pad units: one unit is a full pad height of drag. */
const IN_TAU = 0.04;
const STILL_SPEED = 0.3;
const STILL_FEED = 0.35;
const FOOT_GAIN = FOOT_MAX;
const FOOT_RESP = 16;
const FOOT_RES = 1;
const PULL_EFF = 0.45;
const BULB_DRAIN = 0.9;
const BULB_SLOW = 1.1;
const BULB_DECAY = 0.35;
const JUMP_MAX_D = 16;
const JUMP_V = 80;

/** Shell rocking is a damped spring, so rhythmic wiggles build up momentum. */
const ROCK_K = (2 * Math.PI * 2.2) ** 2;
const ROCK_C = 4;
const ROCK_SAND_C = 10;
const ROCK_DRIVE = 6;
const ROCK_MAX = 0.6;
const ROCK_FLUID = 0.12;
const CLAP_SPEED = 1.6;
const CLAP_COOL = 0.16;
const GAP_OPEN = 2.8;
const FLUID_DECAY = 0.8;

const ERODE = 7;
const STOKES_BASE = 15;
const STOKES_MAX = 45;
const SLIDE = 55;
const SWASH_H = 10;
const DRY_SECS = 14;
const WET_CELL = 6;
const FOOD_RATE = 2.2;

const BIRD_GRACE = 16;
const BIRD_NOTICE = 62;
const BIRD_NOTICE_TIME = 1.15;
const PECK_WINDUP = 1.15;
const PECK_COOL = 9;
const PECK_REACH = 12;
const FISH_DEPTH = 16;
const FISH_SWIM = 1.6;

export type WavePhase = "calm" | "approach" | "up" | "back";

export type Wave = {
  t0: number;
  /** How far up the beach past the still-water line the swash reaches. */
  excursion: number;
  approach: number;
  up: number;
  back: number;
  big: boolean;
};

export type Bird = {
  x: number;
  vx: number;
  mode: "run" | "stalk" | "peck";
  timer: number;
  cool: number;
  notice: number;
  offset: number;
  face: -1 | 1;
  stride: number;
  strike: number;
};

export type Fish = {
  active: boolean;
  p: number;
  timer: number;
  cool: number;
  leave: number;
};

export type SimEvent = {
  kind:
    | "clap"
    | "anchor"
    | "dig"
    | "slip"
    | "pop"
    | "rise"
    | "big"
    | "peck"
    | "miss"
    | "nip"
    | "fish"
    | "dry"
    | "deep"
    | "yum";
  x: number;
  z: number;
  n?: number;
};

export type Water = { depth: number; u: number };

export function sandZ(x: number) {
  return x * SLOPE;
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class CoquinaSim {
  t = 0;
  x = 0;
  vx = 0;
  d = 0;
  /** Height above the sand while swimming or tumbling. */
  h = 0;
  hv = 0;
  rock = 0;
  rockV = 0;
  tumble = 0;
  foot = 0;
  footV = 0;
  /** How swollen the foot tip is with blood, 0 to 1. */
  bulb = 0;
  /** 1 is relaxed open, 0 is snapped shut. */
  gap = 1;
  siphon = 0;
  /** How loosened the sand around the shell is, 0 to 1. */
  fluid = 0;
  moisture = 1;
  food = 0;
  eatRate = 0;
  stun = 0;
  siphonCool = 0;
  anchored = false;
  palette = 0;
  wave: Wave = { t0: 0, excursion: 0, approach: 1, up: 1, back: 1, big: false };
  phase: WavePhase = "calm";
  /** Progress through the current phase, 0 to 1. */
  phaseQ = 0;
  front = 0;
  frontVel = 0;
  birds: Bird[] = [];
  fish: Fish = { active: false, p: 0, timer: 0, cool: 0, leave: 0 };
  wet = new Float32Array(Math.ceil(BEACH_W / WET_CELL) + 1);
  events: SimEvent[] = [];

  private inVX = 0;
  private inVY = 0;
  private stillFor = 0;
  private peak = 0;
  private lastSign = 0;
  private clapCool = 0;
  private jumpCool = 0;
  private strokePull = 0;
  private strokeSlip = 0;
  private retracting = false;
  private dryWarned = false;
  private deepCool = 0;
  private nextYum = 10;

  constructor() {
    this.reset();
  }

  reset() {
    this.t = 0;
    this.x = this.shore + 70;
    this.vx = 0;
    this.d = 15;
    this.h = 0;
    this.hv = 0;
    this.rock = 0;
    this.rockV = 0;
    this.tumble = 0;
    this.foot = 0;
    this.footV = 0;
    this.bulb = 0;
    this.gap = 1;
    this.siphon = 0;
    this.fluid = 0;
    this.moisture = 1;
    this.food = 0;
    this.eatRate = 0;
    this.stun = 0;
    this.siphonCool = 0;
    this.anchored = false;
    this.palette = Math.floor(Math.random() * 5);
    this.inVX = 0;
    this.inVY = 0;
    this.stillFor = 0;
    this.peak = 0;
    this.lastSign = 0;
    this.clapCool = 0;
    this.jumpCool = 0;
    this.strokePull = 0;
    this.strokeSlip = 0;
    this.retracting = false;
    this.dryWarned = false;
    this.deepCool = 0;
    this.nextYum = 10;
    this.events = [];
    const wetTo = this.shore + 220;
    for (let i = 0; i < this.wet.length; i += 1) {
      this.wet[i] = i * WET_CELL < wetTo ? 0 : -100;
    }
    this.birds = [this.makeBird(30)];
    this.fish = { active: false, p: 0, timer: 0, cool: 0, leave: 0 };
    this.newWave(1.2);
    this.updateSwash();
  }

  private makeBird(offset: number): Bird {
    return {
      x: this.shore + 160 + offset,
      vx: 0,
      mode: "run",
      timer: 0,
      cool: 3,
      notice: 0,
      offset,
      face: -1,
      stride: 0,
      strike: 0,
    };
  }

  get done() {
    return this.t >= TIDE_SECS;
  }

  get rising() {
    return this.t < TIDE_SECS / 2;
  }

  get tideZ() {
    return TIDE_MID - TIDE_AMP * Math.cos((2 * Math.PI * this.t) / TIDE_SECS);
  }

  /** Where the still water meets the sand. */
  get shore() {
    return this.tideZ / SLOPE;
  }

  /** The furthest point up the beach that's currently under water. */
  get edge() {
    return this.phase === "up" || this.phase === "back"
      ? Math.max(this.shore, this.front)
      : this.shore;
  }

  get tipDepth() {
    return this.d + (FOOT_ROOT + this.foot) * Math.cos(this.rock);
  }

  get anchor() {
    return this.bulb * clamp01((this.tipDepth - 1) / 6);
  }

  get siphonTipDepth() {
    return (
      this.d - (SIPHON_ROOT + SIPHON_LEN * this.siphon) * Math.cos(this.rock)
    );
  }

  get theta() {
    return this.rock + this.tumble;
  }

  /** Shell centre height in world space. */
  get z() {
    return sandZ(this.x) - this.d + this.h;
  }

  wetness(x: number) {
    const i = Math.max(
      0,
      Math.min(this.wet.length - 1, Math.floor(x / WET_CELL)),
    );
    return clamp01(1 - (this.t - this.wet[i]) / DRY_SECS);
  }

  waterAt(x: number): Water {
    const xs = this.shore;
    const base = this.tideZ - sandZ(x);
    let depth = Math.max(0, base);
    let u = 0;
    const w = this.wave;
    const scale = Math.min(1.5, Math.max(0.6, w.excursion / 200));
    if (this.phase === "approach") {
      const crest = xs - 170 * (1 - this.phaseQ);
      const bump =
        (4 + w.excursion / 30) * Math.exp(-(((x - crest) / 40) ** 2));
      if (base > 0) {
        const k = Math.min(1, base / 6);
        depth += bump * k;
        u = bump * 9 * k;
      }
    } else if (this.phase === "up" || this.phase === "back") {
      const thin = this.phase === "back" ? 1 - 0.55 * this.phaseQ : 1;
      if (x > xs) {
        if (x < this.front) {
          const frac = (x - xs) / Math.max(1e-3, this.front - xs);
          depth = SWASH_H * scale * (1 - frac) ** 0.6 * thin;
          u = this.frontVel * (0.55 + 0.45 * frac);
          // A falling tide needs a stronger pull back down, or a clam that rode up
          // gets left behind the retreating swash.
          if (this.phase === "back" && !this.rising) u *= 1.45;
        }
      } else {
        depth += SWASH_H * scale * 0.5 * thin * Math.exp((x - xs) / 50);
        // The uprush reaches well out past the shoreline; the backwash fades out sooner.
        const reach = this.phase === "up" ? 150 : 70;
        u = this.frontVel * 0.6 * Math.exp((x - xs) / reach);
      }
    }
    return { depth, u };
  }

  /** How much plankton is in the water here, 0 to about 1.25. */
  density(x: number) {
    const w = this.waterAt(x);
    if (w.depth <= 0.5) return 0;
    const xs = this.shore;
    if (x >= xs) return this.phase === "up" ? 1.25 : 1;
    if (x > xs - 120) return 0.75;
    return 0.35;
  }

  private newWave(delay: number) {
    const big = Math.random() < 0.22;
    const excursion = big ? 230 + Math.random() * 90 : 90 + Math.random() * 110;
    this.wave = {
      t0: this.t + delay,
      excursion,
      approach: 1.1,
      up: 0.9 + excursion / 300,
      back: 1.4 + excursion / 220,
      big,
    };
  }

  private updateSwash() {
    const w = this.wave;
    const p = this.t - w.t0;
    const xs = this.shore;
    if (p < 0) {
      this.phase = "calm";
      this.phaseQ = 0;
      this.front = xs;
      this.frontVel = 0;
      return;
    }
    if (p < w.approach) {
      if (this.phase !== "approach" && w.big) {
        this.events.push({ kind: "big", x: xs - 120, z: this.tideZ });
      }
      this.phase = "approach";
      this.phaseQ = p / w.approach;
      this.front = xs;
      this.frontVel = 0;
      return;
    }
    const pu = p - w.approach;
    if (pu < w.up) {
      const s = pu / w.up;
      this.phase = "up";
      this.phaseQ = s;
      this.front = xs + w.excursion * Math.sin((s * Math.PI) / 2);
      this.frontVel =
        ((w.excursion * Math.PI) / 2 / w.up) * Math.cos((s * Math.PI) / 2);
      return;
    }
    const pb = pu - w.up;
    if (pb < w.back) {
      const q = pb / w.back;
      this.phase = "back";
      this.phaseQ = q;
      this.front = xs + w.excursion * Math.cos((q * Math.PI) / 2);
      this.frontVel =
        -((w.excursion * Math.PI) / 2 / w.back) * Math.sin((q * Math.PI) / 2);
      return;
    }
    this.newWave(0.6 + Math.random() * 1.6);
    this.updateSwash();
  }

  private markWet() {
    const last = Math.min(
      this.wet.length - 1,
      Math.floor(this.edge / WET_CELL),
    );
    for (let i = 0; i <= last; i += 1) this.wet[i] = this.t;
  }

  /** `dx` and `dy` are this step's share of pad movement; `dy` is positive downward. */
  step(dt: number, dx: number, dy: number) {
    if (this.done) return;
    this.t = Math.min(TIDE_SECS, this.t + dt);
    this.updateSwash();
    this.markWet();
    if (this.stun > 0) {
      this.stun -= dt;
      dx = 0;
      dy = 0;
    }
    const k = 1 - Math.exp(-dt / IN_TAU);
    this.inVX += (dx / dt - this.inVX) * k;
    this.inVY += (dy / dt - this.inVY) * k;
    this.stillFor =
      Math.hypot(this.inVX, this.inVY) < STILL_SPEED ? this.stillFor + dt : 0;

    const water = this.waterAt(this.x);
    const covered = water.depth > 0.5;
    const wetHere = this.wetness(this.x);
    const vigor = 0.35 + 0.65 * clamp01(this.moisture / 0.5);
    const dry = 1 + 1.6 * (1 - wetHere);
    const inSand = this.d > REST_D + 1 && this.h < 0.5;

    this.stepRock(dt, vigor, inSand);
    this.jumpCool -= dt;
    this.stepFoot(dt, vigor, dry);
    this.stepBody(dt, water, covered);
    this.stepSiphon(dt, covered);
    this.stepMoisture(dt, covered, wetHere);
    for (const b of this.birds) this.stepBird(b, dt);
    this.stepFish(dt, water, covered);
  }

  private stepRock(dt: number, vigor: number, inSand: boolean) {
    const buried = clamp01((this.d - REST_D) / (SH * 2));
    const damp = ROCK_C + buried * ROCK_SAND_C * (1 - 0.7 * this.fluid);
    const acc =
      ROCK_DRIVE * this.inVX * vigor - ROCK_K * this.rock - damp * this.rockV;
    this.rockV += acc * dt;
    this.rock += this.rockV * dt;
    if (Math.abs(this.rock) > ROCK_MAX) {
      this.rock = Math.sign(this.rock) * ROCK_MAX;
      this.rockV = 0;
    }
    if (inSand) this.fluid += Math.abs(this.rockV) * ROCK_FLUID * dt;
    this.fluid = clamp01(this.fluid - FLUID_DECAY * dt);

    // A sharp reversal at speed snaps the valves shut. In real clams this one squeeze
    // both jets water into the sand and pumps blood down into the foot tip.
    this.clapCool -= dt;
    this.gap = Math.min(1, this.gap + GAP_OPEN * dt);
    const sign = this.inVX > 0.4 ? 1 : this.inVX < -0.4 ? -1 : 0;
    if (sign !== 0 && sign !== this.lastSign) {
      if (
        this.lastSign !== 0 &&
        this.peak >= CLAP_SPEED &&
        this.clapCool <= 0
      ) {
        this.clap(inSand);
      }
      this.lastSign = sign;
      this.peak = Math.abs(this.inVX);
    } else {
      this.peak = Math.max(this.peak, Math.abs(this.inVX));
    }
  }

  private clap(inSand: boolean) {
    this.gap = 0;
    this.clapCool = CLAP_COOL;
    const tipIn = clamp01((this.tipDepth - 1) / 6);
    if (tipIn > 0.3 && this.foot > 6) this.bulb += (1 - this.bulb) * 0.55;
    if (inSand) this.fluid = Math.min(1, this.fluid + 0.3);
    this.events.push({ kind: "clap", x: this.x, z: this.z });
  }

  /** A surf gesture pops the clam out of the sand so the wave can carry it. */
  surf() {
    if (this.done || this.stun > 0 || this.h >= 0.5 || this.jumpCool > 0) return;
    this.pop(this.waterAt(this.x).depth > 0.5);
  }

  private stepFoot(dt: number, vigor: number, dry: number) {
    const tipSand = clamp01((this.tipDepth - 1) / 6);
    let desired = this.inVY * FOOT_GAIN * vigor;
    if (desired > 0) {
      const res =
        tipSand > 0
          ? FOOT_RES *
            (1 - 0.75 * this.fluid) *
            dry *
            (1 + Math.max(0, this.tipDepth) / 60)
          : 0.35;
      desired = (desired / Math.max(0.35, res)) * (1 - 0.75 * this.bulb);
    }
    this.footV += (desired - this.footV) * (1 - Math.exp(-dt * FOOT_RESP));
    let next = this.foot + this.footV * dt;
    if (next <= 0 || next >= FOOT_MAX) {
      next = Math.max(0, Math.min(FOOT_MAX, next));
      this.footV = 0;
    }
    const df = next - this.foot;
    const anchor = this.anchor;

    if (df < 0) {
      const dr = -df;
      this.retracting = true;
      if (this.h < 0.5) {
        const mobility = Math.min(
          1.3,
          (0.45 + 0.9 * this.fluid) / dry / (1 + Math.max(0, this.d) / 45),
        );
        const pull = dr * anchor * PULL_EFF * mobility;
        this.d = Math.min(MAX_D, this.d + pull * Math.cos(this.rock));
        this.x += pull * Math.sin(this.rock) * 0.8;
        this.strokePull += pull;
        if (tipSand > 0.5 && anchor < 0.3) this.strokeSlip += dr;
      }
      this.bulb = Math.max(0, this.bulb - (dr / FOOT_MAX) * BULB_DRAIN);
    } else if (this.retracting && df >= 0) {
      this.endStroke();
    }
    this.foot = next;

    if (this.foot > 8 && tipSand > 0.5 && this.stillFor > 0.12) {
      this.bulb += dt * BULB_SLOW * (1 - this.bulb);
    } else {
      this.bulb -= dt * BULB_DECAY * (this.foot < 3 ? 3 : 1);
    }
    this.bulb = clamp01(this.bulb);

    const a = this.anchor;
    if (!this.anchored && a >= 0.55) {
      this.anchored = true;
      const tz = this.z - (FOOT_ROOT + this.foot) * Math.cos(this.rock);
      this.events.push({ kind: "anchor", x: this.x, z: tz });
    } else if (this.anchored && a < 0.35) {
      this.anchored = false;
    }
  }

  private endStroke() {
    this.retracting = false;
    if (this.strokePull > 6) {
      this.events.push({
        kind: "dig",
        x: this.x,
        z: this.z,
        n: this.strokePull,
      });
    } else if (this.strokeSlip > 10 && this.strokePull < 3) {
      this.events.push({ kind: "slip", x: this.x, z: this.z });
    }
    this.strokePull = 0;
    this.strokeSlip = 0;
  }

  private pop(covered: boolean) {
    this.endStroke();
    this.jumpCool = 0.6;
    // Too deep to leap clear, so the push just wriggles the shell back up a bit.
    if (this.d > JUMP_MAX_D) {
      this.d = Math.max(JUMP_MAX_D - 2, this.d - 12);
      this.foot *= 0.3;
      this.bulb = 0;
      this.anchored = false;
      this.events.push({ kind: "rise", x: this.x, z: this.z });
      return;
    }
    this.d = REST_D;
    this.h = 1;
    this.hv = covered ? JUMP_V : 35;
    this.foot *= 0.3;
    this.bulb = 0;
    this.anchored = false;
    this.events.push({ kind: "pop", x: this.x, z: this.z });
  }

  private stepBody(dt: number, water: Water, covered: boolean) {
    if (this.h > 0 || this.hv > 0) {
      // Deep water holds a popped-up clam aloft longer, so a passing wave can catch it.
      const sink = !covered ? 900 : water.depth > SH * 2 ? 110 : 220;
      this.hv -= sink * dt;
      if (covered) this.hv *= Math.exp(-2.5 * dt);
      this.h += this.hv * dt;
      if (this.h <= 0) {
        this.h = 0;
        this.hv = 0;
      }
    }

    const sandHold = clamp01((this.d - REST_D) / (HOLD_D - REST_D));
    const hold = this.h > 0.5 ? 0 : Math.max(sandHold, this.anchor * 0.85);

    // The swash scours shallow clams out of the sand unless the foot is holding on.
    if (covered && this.h < 0.5 && this.d < HOLD_D) {
      const sp = Math.abs(water.u);
      if (sp > 40) {
        this.d -= ERODE * ((sp - 40) / 100) * dt * (1 - this.anchor);
        this.d = Math.max(REST_D, this.d);
      }
    }

    if (covered) {
      const couple = (this.h > 0.5 ? 4 : 2.2) * (1 - hold);
      this.vx += (water.u - this.vx) * (1 - Math.exp(-couple * dt));
      // Waves nudge loose things shoreward over time (Stokes drift), so a clam adrift
      // out past the shoreline slowly washes back in.
      const out = this.shore - this.x;
      if (out > 0) {
        const drift = Math.min(STOKES_MAX, STOKES_BASE + out * 0.3);
        this.x += drift * (1 - hold) * dt;
      }
    }
    // Left above the retreating swash on a falling tide, a loose clam slides back
    // down the wet slope instead of sitting there until it dries out.
    if (!this.rising && !covered && this.x > this.edge + 4 && hold < 0.45) {
      this.x -= SLIDE * (1 - hold) * dt;
    }
    if (this.h < 0.5) this.vx *= Math.exp(-dt * (covered ? 1 : 9));
    this.vx *= Math.exp(-dt * 12 * hold);
    this.x = Math.max(20, Math.min(BEACH_W - 20, this.x + this.vx * dt));

    if (this.h > 0.5 || (hold < 0.2 && Math.abs(this.vx) > 20)) {
      this.tumble += this.vx * dt * 0.06;
    } else {
      this.tumble = wrapAngle(this.tumble) * Math.exp(-dt * 6);
    }
  }

  private stepSiphon(dt: number, covered: boolean) {
    this.siphonCool -= dt;
    const canFeed =
      covered &&
      this.h < 0.5 &&
      this.d >= FEED_D &&
      this.foot < 12 &&
      this.stillFor > STILL_FEED &&
      this.siphonCool <= 0 &&
      this.stun <= 0;
    this.siphon = clamp01(this.siphon + (canFeed ? 2.2 : -7) * dt);
    const reach = this.siphonTipDepth <= 0.5;
    this.eatRate =
      this.siphon > 0.5 && reach
        ? FOOD_RATE * this.density(this.x) * this.siphon
        : 0;
    this.food += this.eatRate * dt;
    if (this.food >= this.nextYum) {
      this.events.push({
        kind: "yum",
        x: this.x,
        z: sandZ(this.x),
        n: this.nextYum,
      });
      this.nextYum += 10;
    }
    this.deepCool -= dt;
    if (this.siphon > 0.95 && !reach && this.deepCool <= 0) {
      this.deepCool = 5;
      this.events.push({ kind: "deep", x: this.x, z: sandZ(this.x) });
    }
  }

  private stepMoisture(dt: number, covered: boolean, wetHere: number) {
    if (covered) {
      this.moisture = Math.min(1, this.moisture + dt * 0.6);
    } else {
      const loss =
        (0.012 + 0.05 * (1 - wetHere)) *
        (1 - clamp01(Math.max(0, this.d) / 50));
      this.moisture = Math.max(0, this.moisture - loss * dt);
    }
    if (this.moisture < 0.25 && !this.dryWarned) {
      this.dryWarned = true;
      this.events.push({ kind: "dry", x: this.x, z: this.z });
    } else if (this.moisture > 0.5) {
      this.dryWarned = false;
    }
  }

  private visible() {
    return (
      this.siphon > 0.3 ||
      this.d < HOLD_D ||
      (Math.abs(this.rockV) > 2 && this.d < 14)
    );
  }

  private stepBird(b: Bird, dt: number) {
    b.cool -= dt;
    b.strike -= dt;
    const wetFeet = this.waterAt(b.x).depth > 2;
    const clamWater = this.waterAt(this.x).depth;
    let target = this.edge + 22 + b.offset;
    let speed = 150;

    if (b.mode === "run") {
      const near = Math.abs(b.x - this.x) < BIRD_NOTICE;
      if (
        this.t > BIRD_GRACE &&
        b.cool <= 0 &&
        near &&
        clamWater < 3 &&
        this.visible()
      ) {
        b.notice += dt;
        if (b.notice > BIRD_NOTICE_TIME) {
          b.mode = "stalk";
          b.notice = 0;
        }
      } else {
        b.notice = Math.max(0, b.notice - dt);
      }
    } else if (b.mode === "stalk") {
      target = this.x + (b.x > this.x ? 6 : -6);
      speed = 74;
      // A slightly dopey bird loses interest if the clam digs in or the water returns.
      if (wetFeet || clamWater > 4 || !this.visible()) {
        b.mode = "run";
        b.cool = 2.5;
      } else if (Math.abs(b.x - target) < 3) {
        b.mode = "peck";
        b.timer = PECK_WINDUP;
      }
    } else {
      speed = 0;
      target = b.x;
      if (wetFeet || clamWater > 5) {
        b.mode = "run";
        b.cool = 1.5;
      } else {
        b.timer -= dt;
        if (b.timer <= 0) {
          b.strike = 0.25;
          b.mode = "run";
          b.cool = PECK_COOL;
          const hit = Math.abs(b.x - this.x) < PECK_REACH && this.d < BILL_SAFE;
          if (hit) this.hurt("peck", 6, b.x);
          else this.events.push({ kind: "miss", x: b.x, z: sandZ(b.x) + 30 });
        }
      }
    }

    const dx = target - b.x;
    b.vx =
      Math.abs(dx) < 1 ? 0 : Math.sign(dx) * Math.min(speed, Math.abs(dx) * 6);
    b.x = Math.max(this.shore - 40, Math.min(BEACH_W - 30, b.x + b.vx * dt));
    if (Math.abs(b.vx) > 5) b.face = b.vx > 0 ? 1 : -1;
    else if (b.mode !== "run") b.face = this.x > b.x ? 1 : -1;
    b.stride += Math.abs(b.vx) * dt * 0.25;
  }

  private stepFish(dt: number, water: Water, covered: boolean) {
    const f = this.fish;
    f.cool -= dt;
    f.leave -= dt;
    const deep = covered && water.depth > FISH_DEPTH;
    if (!f.active) {
      if (deep && f.cool <= 0 && this.t > 10) {
        f.timer += dt;
        if (f.timer > 2.5 + Math.random() * 2) {
          f.active = true;
          f.p = 0;
          this.events.push({ kind: "fish", x: this.x - 90, z: this.tideZ - 4 });
        }
      } else {
        f.timer = Math.max(0, f.timer - dt);
      }
      return;
    }
    if (!deep) {
      f.active = false;
      f.cool = 2;
      f.timer = 0;
      f.leave = 1;
      return;
    }
    f.p += dt / FISH_SWIM;
    if (f.p < 1) return;
    f.active = false;
    f.cool = 5;
    f.timer = 0;
    f.leave = 1;
    if (this.siphon > 0.35) {
      const lost = Math.min(this.food, 3 + this.food * 0.05);
      this.food -= lost;
      this.siphon = 0;
      this.siphonCool = 3;
      this.events.push({
        kind: "nip",
        x: this.x,
        z: sandZ(this.x) + 8,
        n: Math.round(lost),
      });
    } else if (this.d < HOLD_D) {
      this.hurt("nip", 6, this.x - 30);
    } else {
      this.events.push({ kind: "miss", x: this.x, z: sandZ(this.x) + 12 });
    }
  }

  private hurt(kind: "peck" | "nip", base: number, fromX: number) {
    const lost = Math.min(this.food, base + this.food * 0.08);
    this.food -= lost;
    this.stun = 0.9;
    this.siphon = 0;
    this.siphonCool = 1.5;
    this.d = REST_D;
    this.h = 1;
    this.hv = 90;
    this.vx = (this.x >= fromX ? 1 : -1) * 50;
    this.foot = 0;
    this.footV = 0;
    this.bulb = 0;
    this.anchored = false;
    this.events.push({ kind, x: this.x, z: this.z + 14, n: Math.round(lost) });
  }
}
