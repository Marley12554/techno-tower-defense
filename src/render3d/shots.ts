/**
 * The Sandbox line's shots, shared by the game and the Tower Lab.
 *
 * The cell is the sandbox, so it has to be the thing that does the work: it leaves the machine with the energy the
 * machine just spent on it, seals round whatever it lands on, crushes shut, and what it took in comes back out as the
 * blast. Everything in here is something the cell or the shot does; nothing is decoration.
 *
 *   lob     Sandbox I and II: the cell arcs over, opening into 4D as it comes down. Its square footprint draws itself on
 *           the board below and tightens, so you see what it will take.
 *   salvo   Cluster I and Hive: small cells that peel off along the route and land one after another.
 *   rail    Remote I and Breach: everything the barrel stored leaves at once. A solid beam that swells and thins out,
 *           square wakes of the folded cell opening along its path, brake jets out of the muzzle's sides.
 *   seal    walls slam shut (the damage), the cell implodes to a point, and it goes off: shock ring, column, fragments.
 *   rupture Breach's cell failing from inside: the walls crack tile by tile and blow outward.
 *
 * Photosensitivity: each blast is one swell of light that decays; nothing repeats fast enough to strobe.
 */
import * as THREE from 'three';
import { MARK, frame, wire, type Batch } from './batch';
import { ROLE } from './kit';

type V3 = THREE.Vector3;
const TEAL = ROLE.area, HOT = ROLE.hot;
const PALE = TEAL.clone().lerp(new THREE.Color('#ffffff'), 0.55);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const out3 = (x: number) => 1 - (1 - clamp(x)) ** 3;
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3();

interface Fx { t: number; T: number; draw(t: number, k: number): void; end?: () => void }
interface Bit { p: V3; v: V3; seed: number; size: number; t: number; T: number; c: THREE.Color; k: number; spin: number }

export class ShotFx {
  private fx: Fx[] = [];
  private bits: Bit[] = [];
  /** Camera shake asked for this frame (cells). */
  shake = 0;
  constructor(private b: Batch) {}

  clear(): void { this.fx = []; this.bits = []; this.shake = 0; }
  add(T: number, draw: (t: number, k: number) => void, end?: () => void): void { this.fx.push({ t: 0, T, draw, end }); }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 0.35);
    for (const f of this.fx) f.t += dt;
    const done = this.fx.filter((f) => f.t >= f.T);
    this.fx = this.fx.filter((f) => f.t < f.T);
    for (const f of done) f.end?.();
    for (const f of this.fx) f.draw(f.t, f.t / f.T);
    this.bits = this.bits.filter((q) => (q.t += dt) < q.T);
    for (const q of this.bits) {
      q.v.multiplyScalar(Math.exp(-dt * 2.4)); q.v.y -= dt * 2.6;
      q.p.addScaledVector(q.v, dt);
      if (q.p.y < 0.02) { q.p.y = 0.02; q.v.y *= -0.35; }
      const u = q.t / q.T;
      this.b.shard(q.p, q.seed, q.seed + q.t * q.spin, q.size * (1 - 0.5 * u), q.c, q.k * (1 - u) ** 1.5);
    }
  }

  /** Throws fragments out of a point. `dir` biases them. */
  shards(at: V3, n: number, speed: number, size: number, c: THREE.Color, k = 1.6, dir?: V3): void {
    if (this.bits.length > 700) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random() * 0.65);
      const v = new THREE.Vector3(Math.cos(a) * s, s * (0.3 + Math.random() * 0.8), Math.sin(a) * s);
      if (dir) v.addScaledVector(dir, speed * (0.4 + Math.random() * 0.8));
      this.bits.push({ p: at.clone(), v, seed: Math.random() * 50, size: size * (0.5 + Math.random()), t: 0, T: 0.35 + Math.random() * 0.45, c, k, spin: 6 + Math.random() * 12 });
    }
  }

  /** A square of light facing along `d`: the folded cell's outline, seen end on. */
  private square(at: V3, d: V3, size: number, roll: number, r: number, c: THREE.Color, k: number): void {
    _s.crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize(); _u.crossVectors(_s, d);
    const q = [0, 1, 2, 3].map((i) => { const a = roll + (i * Math.PI) / 2; return at.clone().addScaledVector(_s, Math.cos(a) * size).addScaledVector(_u, Math.sin(a) * size); });
    for (let i = 0; i < 4; i++) this.b.line(q[i], q[(i + 1) % 4], r, c, k);
  }

  /* ------------------------------------------------------------- leaving */

  /**
   * The charge gathering before a shot: motes of energy drawn into the muzzle, quicker and closer as it fills, and a
   * light that builds there. Call every frame while loading; `u` 0-1 is how close it is to firing.
   */
  charge(at: V3, u: number, time: number, big: number): void {
    if (u <= 0.02) return;
    const n = Math.round(5 + big * 5);
    for (let i = 0; i < n; i++) {
      const ph = (time * (0.5 + u * 1.1) + i / n) % 1, a = i * 2.399 + time * 0.6, R = (0.16 + 0.12 * big) * (1 - ph) ** 1.4;
      _a.set(at.x + Math.cos(a) * R, at.y + Math.sin(i * 1.7) * R * 0.8, at.z + Math.sin(a) * R);
      _b.copy(at).lerp(_a, 0.72);
      this.b.line(_a, _b, 0.0018 + 0.0022 * u, TEAL, 1.6 * u * Math.sin(ph * Math.PI), 0.5, 0.0006);
    }
    this.b.glow(at, (0.1 + 0.16 * big) * (0.5 + 0.5 * u), TEAL, 1.1 * u * u);
  }

  /** What comes out of the muzzle with the cell: a push of light along the barrel, a square shock, sparks. */
  private muzzle(m: V3, d: V3, power: number): void {
    const M = m.clone(), D = d.clone();
    this.add(0.34, (_, k) => {
      const f = (1 - k) ** 2;
      _a.copy(M).addScaledVector(D, -0.04); _b.copy(M).addScaledVector(D, 0.16 + 0.34 * power * out3(k * 2));
      this.b.line(_a, _b, 0.035 * (1 + power), PALE, 2.0 * f, 1.6, 0.004);
      this.b.glow(M, 0.26 + 0.3 * power * (1 + k), TEAL, 0.7 * f);
      _a.copy(M).addScaledVector(D, 0.03 + 0.16 * out3(k)); this.square(_a, D, 0.05 + (0.1 + 0.06 * power) * out3(k), 0.785, 0.005 * (1 - k), PALE, 1.8 * f);
    });
    // the push on the board under the muzzle
    this.add(0.45, (_, k) => this.b.mark(M.x + D.x * 0.1, M.z + D.z * 0.1, 0.12 + 0.4 * power * out3(k), 0.12, MARK.ring, TEAL, 0.35 * (1 - k) ** 2));
    this.shards(m, Math.round(4 + 6 * power), 1.1 + power, 0.012, PALE, 1.6, d);
  }

  private arc(a: V3, z: V3, h: number, u: number, o: V3): V3 { return o.lerpVectors(a, z, u).setY(a.y + (z.y - a.y) * u + h * 4 * u * (1 - u)); }

  /** A cell lobbed from `from` to a spot on the board, landing `T` seconds from now. `R`: what it will take in. */
  lob(from: V3, to: V3, T: number, R: number, o: { dims: 3 | 4; small?: boolean; tint?: number } , end?: () => void): void {
    const A = from.clone(), Z = to.clone().setY(o.small ? 0.16 : 0.26), dist = Math.hypot(Z.x - A.x, Z.z - A.z), h = (o.small ? 0.5 : 0.75) + dist * 0.16;
    const size = o.small ? 0.06 : 0.13, spin = Math.random() * 6, yaw = Math.random() * 6;
    const d = this.arc(A, Z, h, 0.04, new THREE.Vector3()).sub(A).normalize();
    if (!o.small) this.muzzle(from, d, 0.55); else this.muzzle(from, d, 0.12);
    this.add(T, (t, k) => {
      const p = this.arc(A, Z, h, k, new THREE.Vector3()), born = clamp(t / 0.12);
      // opening into 4D on the way down
      wire(this.b, p, size * (0.6 + 0.4 * born) * (1 + 0.5 * ease((k - 0.55) / 0.45)), { dims: o.dims, unfold: ease((k - 0.25) / 0.45), xw: spin + t * 7, zw: t * 5, yaw: yaw + t * 6, tilt: t * 5, r: o.small ? 0.0055 : 0.0065 }, TEAL, 2.4);
      this.b.glow(p, size * 3.4, TEAL, 0.22);
      // the light it drags behind it, thinning out
      const N = o.small ? 6 : 10, span = o.small ? 0.16 : 0.24;
      for (let i = 0; i < N; i++) {
        const u0 = k - (span * i) / N, u1 = k - (span * (i + 1)) / N;
        if (u1 < 0) break;
        const f = 1 - i / N;
        this.b.line(this.arc(A, Z, h, u0, _a), this.arc(A, Z, h, u1, _b), size * 0.42 * f, TEAL, 0.85 * f * f, 1.8, size * 0.42 * (f - 1 / N));
      }
      // folded afterimages left along the arc
      if (!o.small) for (let i = 1; i <= 3; i++) { const u = k - i * 0.075; if (u > 0) wire(this.b, this.arc(A, Z, h, u, _a), size * (0.8 - i * 0.12), { dims: 3, yaw: yaw + (t - i * 0.06) * 6, tilt: (t - i * 0.06) * 5, r: 0.003 }, TEAL, 0.7 - i * 0.18); }
      // its footprint, drawn on the board and tightening as it comes down; corner lines drop to it at the end
      const near = ease((k - (o.small ? 0.5 : 0.3)) / 0.6), q = R * 0.82 * (1.5 - 0.5 * near);
      this.b.mark(Z.x, Z.z, q, o.small ? 0.1 : 0.05, MARK.plate, TEAL, 0.6 * near, 0.024);
      if (!o.small && k > 0.78) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const u = ease((k - 0.78) / 0.22); _a.set(Z.x + sx * q, 0.02, Z.z + sz * q); _b.copy(_a).setY(0.02 + 0.5 * u);
        this.b.line(_a, _b, 0.004, TEAL, 1.2 * u, 0.5, 0.001);
      }
    }, end);
  }

  /** A Cluster or Hive salvo: each cell leaves its own port and lands at its own time. */
  salvo(ports: V3[], to: V3[], times: number[], R: number, end?: (i: number) => void): void {
    to.forEach((z, i) => this.lob(ports[i % ports.length], z, times[i], R, { dims: 3, small: true }, end ? () => end(i) : undefined));
  }

  /* -------------------------------------------------------------- landing */

  /** A cell sealing round a spot and detonating. The walls are shut at t = 0, which is when it does its damage. */
  seal(at: V3, R: number, kind: 'cell' | 'small' | 'mine' | 'rail', dir?: V3, big = false): void {
    const small = kind === 'small' || kind === 'mine', rail = kind === 'rail';
    const w = rail ? (big ? 0.46 : 0.4) : R * 1.55, h = rail ? w : small ? 0.3 : 0.52;
    const C = new THREE.Vector3(at.x, h / 2 + (rail ? 0.06 : 0.01), at.z);
    const shut = small ? 0.06 : 0.09, crush = shut + (small ? 0.09 : 0.13), T = crush + (small ? 0.4 : 0.62), yaw = rail ? Math.PI / 4 : 0, sp = Math.random() * 6;
    const F = rail && big ? 1.5 : small ? 0.55 : 1;
    this.add(T, (t) => {
      if (t < crush) {
        // walls slam in from outside, then the whole cell crushes down to a point
        const s = 1 - ease(t / shut), c = 1 - 0.93 * ease((t - shut) / (crush - shut)) ** 1.5, k = 0.7 + 0.8 * (1 - s);
        this.b.pane(C, w * c, h * c, w * c, 0.22 * w * s, yaw, TEAL, 0.8 * k, small ? 3 : 6);
        frame(this.b, C, w * c, h * c, w * c, yaw, small ? 0.006 : 0.0085, PALE, 1.9 * k);
        wire(this.b, C, w * 0.42 * c, { dims: small ? 3 : 4, xw: sp + t * 26, zw: t * 18, yaw: t * 8, r: small ? 0.005 : 0.007 }, TEAL, 2.2);
        this.b.glow(C, w * 1.3, TEAL, 0.2 + 0.7 * (1 - c));
        this.b.mark(C.x, C.z, w * 0.5, 0.05, MARK.plate, TEAL, 0.9 * c, 0.024, yaw);
        return;
      }
      // it goes off: one swell of light, a shock across the board, a column straight up out of the footprint
      const q = (t - crush) / (T - crush), f = (1 - q) ** 2.4;
      this.b.glow(C, w * (1.5 + 0.9 * out3(q)) * (rail ? 1.25 : 1), TEAL, 0.85 * f * F);
      this.b.glow(C, w * 0.7 * (1 - 0.5 * q), PALE, 1.8 * f * F);
      const Rr = rail ? 0.55 * F + 0.1 : R;
      this.b.mark(C.x, C.z, 0.1 + Rr * 1.12 * out3(q * 1.25), small ? 0.09 : 0.075, MARK.ring, PALE, 1.15 * f, 0.026);
      this.b.mark(C.x, C.z, 0.05 + Rr * 0.8 * out3(q * 1.05), 0.05, MARK.ring, TEAL, 0.9 * f, 0.026);
      this.b.mark(C.x, C.z, Rr * 1.25, 1, MARK.disc, TEAL, 0.32 * f, 0.022);
      _a.set(C.x, 0.02, C.z); _b.set(C.x, 0.02 + (small ? 0.35 : 0.95) * F * out3(q * 1.6), C.z);
      this.b.line(_a, _b, w * 0.13 * (1 - q), TEAL, 0.9 * f, 1.7, w * 0.03);
      // the cell's own frame thrown open, fading
      frame(this.b, C, w * (0.2 + 1.05 * out3(q * 1.4)), h * (0.2 + 0.9 * out3(q * 1.4)), w * (0.2 + 1.05 * out3(q * 1.4)), yaw + q * 0.35, 0.007 * (1 - q), TEAL, 2.2 * f);
    });
    this.add(crush, () => {}, () => {
      this.shards(C, small ? 5 : rail ? (big ? 22 : 14) : 16, small ? 1.6 : 2.8, small ? 0.014 : 0.022, PALE, 1.7, dir?.clone().multiplyScalar(0.6));
      this.shake = Math.max(this.shake, small ? 0.006 : rail && big ? 0.05 : 0.028);
    });
  }

  /** Breach's cell failing round something that died inside: the bigger it was, the bigger this is. */
  rupture(at: V3, R: number): void {
    const C = new THREE.Vector3(at.x, 0.26, at.z), T = 0.95, big = clamp((R - 0.45) / 0.85);
    this.add(T, (t, k) => {
      const f = (1 - k) ** 2, g = out3(k * 1.3), w = 0.44 + R * 1.5 * g;
      this.b.pane(C, w, 0.44 + 0.5 * R * g, w, 0, Math.PI / 4 + k * 0.4, TEAL, 0.9 * f, 5, 0.15 + 0.8 * k); // walls crack tile by tile as they blow out
      this.b.mark(C.x, C.z, 0.1 + R * 1.05 * g, 0.07, MARK.ring, PALE, 1.4 * f, 0.026);
      this.b.mark(C.x, C.z, 0.05 + R * 0.75 * out3(k * 1.1 - 0.08), 0.05, MARK.ring, HOT, 1.4 * f, 0.027);
      this.b.mark(C.x, C.z, R * 1.2, 1, MARK.disc, TEAL, 0.4 * f, 0.022);
      this.b.glow(C, 0.7 + 1.4 * R * g, TEAL, (0.5 + 0.4 * big) * f * f);
      for (let i = 0; i < 8; i++) { // fissures running out across the board, ahead of the shock
        const a = (i / 8) * Math.PI * 2 + 0.3 + Math.sin(i * 7.3) * 0.3, r1 = R * (0.75 + 0.35 * Math.abs(Math.sin(i * 3.1))) * g;
        _a.set(C.x + Math.cos(a) * r1 * 0.35 * k * 2, 0.03, C.z + Math.sin(a) * r1 * 0.35 * k * 2); _b.set(C.x + Math.cos(a) * r1, 0.03, C.z + Math.sin(a) * r1);
        this.b.line(_a, _b, 0.018 * (1 - k), PALE, 2.4 * f, 0.7, 0.002);
      }
    });
    this.shards(C, Math.round(10 + 26 * big), 2.6 + 1.6 * big, 0.026, PALE, 1.8);
    this.shards(C, Math.round(4 + 12 * big), 2.2 + big, 0.022, HOT, 1.8);
    this.shake = Math.max(this.shake, 0.03 + 0.06 * big);
  }

  /**
   * The railgun: `from` the muzzle, `to` the target. All of the barrel's charge leaves with the cell, so this is the
   * brightest thing a tower does. The bolt crosses in `travel` seconds.
   */
  rail(from: V3, to: V3, travel: number, big: boolean): void {
    const A = from.clone(), Z = to.clone(), D = Z.clone().sub(A), L = Math.max(0.2, D.length()); D.normalize();
    const G = big ? 1.5 : 1, T = 0.62 + (big ? 0.2 : 0), side = new THREE.Vector3().crossVectors(D, UP).normalize();
    const step = 0.5, n = Math.floor(L / step);
    const back = A.clone().addScaledVector(D, -0.3);
    this.add(T, (t, k) => {
      const head = Math.min(1, t / travel), f = (1 - k) ** 2;
      _b.copy(A).lerp(Z, head); const tip = _b.clone();
      // the beam: a white-hot core that thins, in a sheath that swells and lets go
      this.b.line(back, tip, 0.03 * G * (1 - k) ** 0.7, PALE, 4.2 * (1 - k) ** 1.6, 0.9);
      this.b.line(A, tip, (0.06 + 0.09 * out3(k)) * G, TEAL, 0.9 * f, 2.2, (0.045 + 0.07 * out3(k)) * G);
      // wakes: the folded cell's outline left standing across the path, each opening and turning as it fades
      for (let i = 1; i <= n; i++) {
        const at = (i * step) / L; if (at > head) break;
        const q = clamp((t - at * travel) / (T * 0.8)), g = (1 - q) ** 1.8;
        _a.copy(A).addScaledVector(D, i * step);
        this.square(_a, D, (0.06 + 0.13 * out3(q)) * G, 0.785 + q * 0.8, 0.011 * (1 - q * 0.7) * G, i % 2 ? PALE : TEAL, 1.5 * g);
      }
      if (t < travel * 1.4) { // the cell itself, stretched along its path
        wire(this.b, tip, 0.12 * G, { unfold: 0.4, xw: t * 40, yaw: t * 20, stretch: D.clone().multiplyScalar(1.3), r: 0.009 }, PALE, 3);
        this.b.glow(tip, 0.6 * G, TEAL, 0.9);
      }
      // muzzle: a wide push of light forward, jets out of the brake's sides, square shocks peeling off
      const m = (1 - clamp(t / 0.36)) ** 2;
      this.b.glow(A, (0.55 + 0.5 * out3(t / 0.3)) * G, TEAL, 1.0 * m);
      this.b.glow(A, 0.26 * G, PALE, 2.2 * m);
      _a.copy(A).addScaledVector(D, 0.75 * G * out3(t / 0.16)); this.b.line(A, _a, 0.1 * G, PALE, 2.4 * m, 1.8, 0.01);
      for (const s of [-1, 1]) for (const [fw, len] of [[0.25, 0.5], [-0.35, 0.34]]) {
        _a.copy(A).addScaledVector(side, s * len * G * out3(t / 0.14)).addScaledVector(D, fw * len * G);
        this.b.line(A, _a, 0.055 * G, TEAL, 2.2 * m, 1.8, 0.008);
      }
      for (let i = 0; i < 3; i++) { const q = clamp((t - i * 0.035) / 0.4), g = (1 - q) ** 2; _a.copy(A).addScaledVector(D, 0.05 + (0.2 + i * 0.22) * out3(q)); if (t > i * 0.035) this.square(_a, D, (0.07 + (0.26 - i * 0.05) * out3(q)) * G, 0.785, 0.011 * (1 - q), PALE, 2.2 * g); }
      // and the board takes the kick
      this.b.mark(A.x, A.z, 0.15 + 0.85 * G * out3(t / 0.42), 0.07, MARK.ring, TEAL, 0.9 * (1 - clamp(t / 0.42)) ** 2);
      for (let i = 0; i < 6; i++) this.b.mark(A.x + (Z.x - A.x) * ((i + 0.5) / 6), A.z + (Z.z - A.z) * ((i + 0.5) / 6), 0.42 * G, 1, MARK.disc, TEAL, i / 6 < head ? 0.26 * f : 0, 0.021); // light it throws on the board
    });
    this.shards(A, big ? 18 : 11, 2.2, 0.016, PALE, 2, D);
    for (let i = 1; i < n; i += 2) this.shards(A.clone().addScaledVector(D, i * step), 1, 0.5, 0.012, TEAL, 1.6);
    this.shake = Math.max(this.shake, big ? 0.075 : 0.045);
  }

  /* ---------------------------------------------------------------- mines */

  /** A Hive cell waiting over the route. Immediate: call every frame. `life` 0-1 left. */
  mine(x: number, z: number, R: number, age: number, life: number, id: number): void {
    const on = out3(age / 0.3), a = on * Math.min(1, life * 6), y = 0.15 + 0.015 * Math.sin(age * 2 + id);
    const breath = 0.75 + 0.25 * Math.sin(age * 3 + id);
    _d.set(x, y, z);
    wire(this.b, _d, 0.075 * (1.5 - 0.5 * on), { dims: 3, yaw: age * 0.9 + id, tilt: 0.6, r: 0.005 }, TEAL, 1.9 * a);
    this.b.glow(_d, 0.24, TEAL, 0.4 * a * breath);
    this.b.mark(x, z, R * 0.55, 0.09, MARK.plate, TEAL, 0.38 * a * breath, 0.024, Math.PI / 4);
    _a.set(x, 0.02, z); this.b.line(_a, _d, 0.0025, TEAL, 0.7 * a, 0.5);
  }
}
