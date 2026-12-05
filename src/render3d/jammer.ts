/**
 * Jammer (round 45; it replaces the Throttler and its hourglass): equipment built to jam. It makes everything near it
 * lag, the player's own traffic included. Aqua.
 *
 * Personality (user): none, on purpose. A passive sentry running its program: always on, the same tempo whether
 * malware is near or not, never turning toward anything. The lag shows on the malware, not in the machine.
 *
 * Body (user, round 44): a lattice radio mast (three legs, cross bracing, open, so it can't read as the Inspector's
 * solid column) with a small equipment cabinet at its foot. The structure is true and symmetric; the mess lives in the
 * gear and cabling: boxes clamped to the legs at odd heights with mismatched brackets, thick leads sagging between zip
 * ties, slack coiled on a hook. Every cable connects two real things.
 *
 * Growth (approved table, round 44): every part lives through all four tiers and matures in place; new parts can
 * arrive, nothing is removed or swapped.
 *   mast      I one section, flat zigzag straps / II two sections, X braces, splice plates / III three, foot gussets,
 *             an octagonal grating walkway with a lit rim / IV a tapering top section, armored leg sleeves, a railing
 *   whips     I three bare stubs, one bent / II straightened, loading coils, ferrules / III fiberglass sleeves, lit
 *             tips / IV armored mounts with lit rings (they stay at section three; the top section carries the Yagi)
 *   panels    II one, hose-clamped, crooked / III straightened on proper clamps under a radome, plus one on each other
 *             face (three sectors) / IV armored edges and heat sinks
 *   cabinet   I stamped box, bare screws, taped-on readout / II bumpers, latches, a sun hood, a bezel / III a machined
 *             door with lit seams, louvres / IV an armored door, side fins
 *   brick     I loose on the plinth, taped lead / II strapped to a mounting plate, real connector / III a heat sink /
 *             IV an armored housing, same spot
 *   amps      II one finned amp clamped to a leg / III it gets a fan, a smaller second amp higher on another leg /
 *             IV heat shrouds, a third stacked on
 *   cables    I two leads and a stray / II amp and panel feeds, drip loops, more ties / III the bundle up a cable
 *             ladder, a slack coil on a hook / IV a heavy Yagi feed with a service loop, a cable reel
 *   Yagi      IV only, on a rotator, turning smoothly; a steady beacon above it
 * Grind (IV) shows as load: the amps' heat glow builds, the fans spin faster, the ping readout climbs.
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint, prism, ring, strut } from './kit';
import { Tower3D } from './core';

const D = Math.PI / 180;
export const JAMMER_COL = new THREE.Color('#00e4ff'); // aqua, the user's pick (round 44): bluer than the target swatch on purpose, so it reads as aqua on the navy board
const COL = JAMMER_COL;
/** The octagon is this tower's shape: a slab of apothem w/2, flats square to the camera. Origin at bottom center. */
const oct = (w: number, h: number, mat: THREE.Material) => prism(8, w / 2 / Math.cos(Math.PI / 8), h, mat);
/** Cable sheath: a lighter slate than the machine, so the slack reads against the dark metal. */
const SHEATH = new THREE.MeshStandardMaterial({ color: '#5d6878', metalness: 0.15, roughness: 0.55 });
/** Radome: pale fiberglass over the panels and whips. */
const GLASSFIBER = new THREE.MeshStandardMaterial({ color: '#9aa6b2', metalness: 0.05, roughness: 0.5 });
const ring8 = (r: number, tube: number, mat: THREE.Material) => { const m = ring(r, tube, mat, 8); m.rotation.y = Math.PI / 8; return m; };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A cable from a to b that sags under its own weight by `droop`; its ends are recorded for the floating check. */
function cable(a: THREE.Vector3, b: THREE.Vector3, droop: number, r: number, mat: THREE.Material, push?: THREE.Vector3): THREE.Mesh {
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= droop;
  if (push) mid.add(push); // keeps the slack clear of whatever it hangs in front of
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, r, 6), mat);
  m.castShadow = true; m.userData.joint = true; m.userData.ends = [a.clone(), b.clone()];
  return m;
}

/** A flat octagonal ring (a walkway): outer and inner apothems, thickness h. Origin at its bottom. */
function octRing(outer: number, inner: number, h: number, mat: THREE.Material): THREE.Mesh {
  const pts = (ap: number) => Array.from({ length: 8 }, (_, k) => { const a = (k * 45 + 22.5) * D, rr = ap / Math.cos(Math.PI / 8); return new THREE.Vector2(Math.sin(a) * rr, Math.cos(a) * rr); });
  const s = new THREE.Shape(pts(outer)); s.holes.push(new THREE.Path(pts(inner).reverse()));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, h, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  return m;
}

export class Jammer extends Tower3D {
  readonly amplifies: boolean;
  private rings: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  private ringY = 0;
  private fans: THREE.Object3D[] = [];
  private heat: THREE.MeshStandardMaterial;
  private yagi: THREE.Object3D | null = null;
  private grind = 0;
  private ping = 14;
  private pingShown = -1;
  private pingTex!: THREE.CanvasTexture;
  private pingCtx!: CanvasRenderingContext2D;

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, r = this.root;
    this.amplifies = T >= 3;
    // always on, so its lights hold one level (they don't react to hostiles), bright enough to bloom like the
    // Inspector's lit strips; only the amplifiers' heat glow rises, with load
    const inlay = this.addGlow(COL, 1.25, 1.25);
    const lit = this.addGlow(COL, 1.6, 1.6);
    this.heat = this.addGlow(COL, 0.6, 0.9);
    this.base(COL, [0.45, 0.6, 0.7, 0.8][T - 1], [0.32, 0.4, 0.44, 0.46][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* -------------------------------------------------------------- plinth */
    let y0: number, lowDeck: number;
    if (T === 1) {
      at(oct(0.62, 0.045, GEN.gunmetal), 0, 0, 0, r);
      joint(at(oct(0.624, 0.004, inlay), 0, 0.02, 0, r));
      at(oct(0.44, 0.04, GEN.armor), 0, 0.045, 0, r);
      y0 = 0.085; lowDeck = 0.045;
    } else {
      at(oct(0.86, 0.03, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(oct(0.864, 0.004, inlay), 0, 0.012, 0, r));
      at(oct(0.68, 0.045, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(oct(0.684, 0.004, inlay), 0, 0.05, 0, r));
      at(oct(0.44, 0.04, GEN.armor), 0, 0.075, 0, r);
      y0 = 0.115; lowDeck = 0.075;
    }

    /* ------------------------------------------------------------- the mast */
    // Three legs, one pointing at the camera (so two faces show, like a pyramid in three-quarter view). The legs run
    // on one straight taper through sections one to three; IV's top section tapers harder to carry the Yagi.
    const S = 0.2, nSec = Math.min(T, 3), rb = 0.165, k3 = (0.165 - 0.085) / 0.6;
    const R = (y: number) => { const h = y - y0; return h <= 0.6 ? rb - k3 * h : 0.085 - (0.045 * (h - 0.6)) / 0.2; };
    const LEGS = [0, 120 * D, 240 * D];
    const leg = (a: number, y: number, out = 0) => V(Math.sin(a) * (R(y) + out), y, Math.cos(a) * (R(y) + out));
    /** Center of the face between legs a - 60 and a + 60 (faces at 60, 180, 300 degrees), pushed out by `out`. */
    const face = (fa: number, y: number, out = 0) => V(Math.sin(fa) * (R(y) * 0.5 + out), y, Math.cos(fa) * (R(y) * 0.5 + out));
    const FACES = [60 * D, 180 * D, 300 * D];
    const BAY = 60 * D; // the cabinet's door faces out through this face's open bottom bay
    const legR = [0.013, 0.0145, 0.016, 0.018][T - 1];
    const braceR = T === 1 ? 0.005 : 0.006;
    const top = y0 + nSec * S;
    const addStrut = (a: THREE.Vector3, b: THREE.Vector3, rad: number, mat: THREE.Material) => { const m = strut(a, b, rad, mat); joint(m); r.add(m); return m; };
    for (const a of LEGS) {
      for (let s = 0; s < nSec; s++) addStrut(leg(a, y0 + s * S), leg(a, y0 + (s + 1) * S), legR, GEN.armor);
      // foot plate and anchor bolts; III on, gussets either side of the leg
      const f = leg(a, y0);
      const fp = joint(at(box(0.05, 0.008, 0.05, GEN.gunmetalDark, 0.002), f.x, y0, f.z, r)); fp.rotation.y = a;
      for (const [bx, bz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const o = V(bx * 0.017, 0, bz * 0.017).applyAxisAngle(V(0, 1, 0), a);
        joint(at(cyl(0.004, 0.012, GEN.trim, 6), f.x + o.x, y0 + 0.004, f.z + o.z, r));
      }
      if (T >= 3) for (const sd of [-1, 1]) {
        const g = joint(at(box(0.004, 0.03, 0.022, GEN.gunmetal, 0.001), f.x, y0 + 0.006, f.z, r));
        g.rotation.y = a; g.position.add(V(Math.cos(a) * sd * 0.0095, 0, -Math.sin(a) * sd * 0.0095));
      }
      // IV: armored sleeves round the leg feet, each with a lit band
      if (T === 4) {
        addStrut(leg(a, y0 + 0.004), leg(a, y0 + 0.085), 0.02, GEN.armor);
        addStrut(leg(a, y0 + 0.06), leg(a, y0 + 0.068), 0.0215, lit);
      }
    }
    for (let s = 0; s < nSec; s++) {
      const yb = y0 + s * S, yt = yb + S;
      for (const fa of FACES) {
        const a1 = fa - 60 * D, a2 = fa + 60 * D;
        if (s > 0 || fa !== BAY) {
          if (T === 1) { // flat zigzag straps, the cheapest bracing there is
            addStrut(leg(a1, yb + 0.02), leg(a2, yb + S / 2), braceR, GEN.trim);
            addStrut(leg(a2, yb + S / 2), leg(a1, yt), braceR, GEN.trim);
          } else { // proper X braces, crossing at the face center
            addStrut(leg(a1, yb + (s === 0 ? 0.015 : 0)), leg(a2, yt), braceR, GEN.trim);
            addStrut(leg(a2, yb + (s === 0 ? 0.015 : 0)), leg(a1, yt), braceR, GEN.trim);
          }
        }
        addStrut(leg(a1, yt), leg(a2, yt), braceR + 0.0005, GEN.trim); // the horizontal at the section's top
        addStrut(leg(a1, yt).add(V(0, -0.009, 0)), leg(a2, yt).add(V(0, -0.011, 0)), 0.0048, lit); // with a lit conduit along it: it counts the sections
        if (s === 0 && fa === BAY) addStrut(leg(a1, y0 + 0.135), leg(a2, y0 + 0.135), braceR + 0.001, GEN.trim); // the bay header
      }
      if (T >= 2 && s < nSec - 1) for (const a of LEGS) { // splice plates where the sections bolt together
        const p = leg(a, yt); const sp = joint(at(box(0.024, 0.034, 0.024, GEN.gunmetal, 0.003), p.x, yt - 0.017, p.z, r)); sp.rotation.y = a;
        const pl = leg(a, yt, 0.0125); const band = joint(at(box(0.016, 0.004, 0.002, lit, 0.0005), pl.x, yt - 0.012, pl.z, r)); band.rotation.y = a; // lit band on the plate
      }
    }
    // the cap plate on the mast top
    {
      const g = new THREE.CylinderGeometry(R(top) + 0.02, R(top) + 0.02, 0.01, 3); g.translate(0, 0.005, 0);
      joint(at(new THREE.Mesh(g, GEN.gunmetal), 0, top - 0.004, 0, r));
    }
    // IV: the tapering top section, the same lattice carried up to the rotator
    let yagiBase = top;
    if (T === 4) {
      const yb = top, yt = top + S;
      for (const a of LEGS) addStrut(leg(a, yb), leg(a, yt), legR * 0.85, GEN.armor);
      for (const fa of FACES) {
        const a1 = fa - 60 * D, a2 = fa + 60 * D;
        addStrut(leg(a1, yb), leg(a2, yt), braceR, GEN.trim); addStrut(leg(a2, yb), leg(a1, yt), braceR, GEN.trim);
        addStrut(leg(a1, yt), leg(a2, yt), braceR, GEN.trim);
      }
      const g = new THREE.CylinderGeometry(R(yt) + 0.016, R(yt) + 0.016, 0.01, 3); g.translate(0, 0.005, 0);
      joint(at(new THREE.Mesh(g, GEN.gunmetal), 0, yt - 0.004, 0, r));
      yagiBase = yt + 0.006;
    }

    /* ------------------------------------------------------------ the whips */
    // One whip on a bracket off each leg at the top of section nSec (they move up as sections are added beneath them;
    // IV's tapering section goes above them). I: bare stubs, one bent. II: straightened, a loading coil and a ferrule.
    // III: a fiberglass sleeve and a lit tip. IV: an armored mount with a lit ring.
    const crownY = top;
    const whipLen = T === 1 ? [0.11, 0.13, 0.12] : T === 2 ? [0.13, 0.15, 0.14] : [0.15, 0.17, 0.16];
    LEGS.forEach((a, i) => {
      const p = leg(a, crownY, 0.022);
      const g = at(new THREE.Group(), p.x, crownY, p.z, r); g.rotation.y = a;
      joint(at(box(0.026, 0.012, 0.05, GEN.gunmetal, 0.003), 0, -0.006, -0.012, g)); // the bracket, clamped over the leg top
      let by = 0.006;
      if (T === 4) { joint(at(prism(8, 0.016, 0.03, GEN.armor), 0, by, 0, g)); joint(at(ring8(0.0165, 0.003, lit), 0, by + 0.022, 0, g)); by += 0.03; }
      joint(at(cyl(0.011, 0.012, GEN.trim, 10), 0, by, 0, g)); // screw-on base
      by += 0.012;
      const shaft = at(new THREE.Group(), 0, by, 0, g);
      shaft.rotation.x = T === 1 && i === 2 ? 0.38 : 0.07; // splayed a little; on I one got knocked
      const len = whipLen[i], wr = T === 1 ? 0.0045 : 0.0055;
      at(cyl(wr, len, GEN.gunmetalDark, 8), 0, 0, 0, shaft);
      if (T >= 2) { joint(at(cyl(wr + 0.0035, 0.028, GEN.gunmetal, 10), 0, 0, 0, shaft)); joint(at(cyl(wr + 0.006, 0.026, GEN.trim, 12), 0, len * 0.42, 0, shaft)); } // ferrule, loading coil
      if (T >= 3) joint(at(cyl(wr + 0.0025, len * 0.36, GLASSFIBER, 10), 0, 0.028, 0, shaft)); // fiberglass sleeve
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(wr + 0.003, 10, 8), T >= 3 ? lit : GEN.trim), 0, len, 0, shaft));
    });

    /* --------------------------------------------------------- the cabinet */
    // At the mast's foot inside the legs, its door looking out through the open bottom bay.
    const cg = at(new THREE.Group(), 0, y0, 0, r); cg.rotation.y = BAY;
    const cw = 0.1, ch = 0.105, cd = 0.072, cz = 0.002;
    at(box(cw, ch, cd, T >= 3 ? GEN.gunmetalDark : GEN.gunmetal, 0.006), 0, 0, cz, cg);
    const door = cz + cd / 2;
    if (T === 1) for (const [sx, sy] of [[-1, 0.015], [1, 0.015], [-1, ch - 0.015], [1, ch - 0.015]]) // bare screws
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8).rotateX(Math.PI / 2), GEN.trim), sx * (cw / 2 - 0.012), sy, door + 0.002, cg));
    if (T >= 2) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) joint(at(box(0.014, ch - 0.01, 0.014, GEN.rubber, 0.004), sx * (cw / 2), 0.005, cz + sz * (cd / 2), cg)); // bumpers
      for (const sx of [-1, 1]) joint(at(box(0.012, 0.022, 0.008, GEN.trim, 0.002), sx * (cw / 2 + 0.004), ch * 0.55, cz + 0.01, cg)); // latches
      const hood = joint(at(box(cw + 0.014, 0.006, cd + 0.03, GEN.armor, 0.002), 0, ch, cz + 0.012, cg)); hood.rotation.x = 0.06; // sun hood
    }
    if (T >= 3) { // machined door with light in its seams, louvres on the sides
      for (const [w, h, x, yy] of [[cw - 0.02, 0.003, 0, 0.01], [cw - 0.02, 0.003, 0, ch - 0.013], [0.003, ch - 0.02, -(cw / 2 - 0.01), 0.01], [0.003, ch - 0.02, cw / 2 - 0.01, 0.01]] as number[][])
        joint(at(box(w, h, 0.003, lit, 0.001), x, yy, door + 0.0005, cg));
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) joint(at(box(0.004, 0.006, cd * 0.6, GEN.trim, 0.001), sx * (cw / 2 + 0.001), 0.025 + k * 0.016, cz, cg));
    }
    if (T === 4) { // an armored door plate (the readout looks through it) and fins on the sides
      joint(at(box(cw - 0.03, ch * 0.32, 0.008, GEN.armor, 0.003), 0, 0.016, door + 0.003, cg));
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) joint(at(box(0.012, ch * 0.7, 0.003, GEN.fin, 0.001), sx * (cw / 2 + 0.006), 0.016, cz - 0.03 + k * 0.016, cg));
    }
    // the ping readout: the latency it's inflicting (I taped on, II a bezel, III a lit inset, IV an armored frame)
    {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
      this.pingCtx = cv.getContext('2d')!;
      this.pingTex = new THREE.CanvasTexture(cv);
      const w = 0.062, h = 0.026, py = ch * 0.68;
      if (T === 1) { joint(at(box(w + 0.006, h + 0.006, 0.004, GEN.gunmetalDark, 0.001), 0, py - (h + 0.006) / 2, door + 0.001, cg)); for (const sx of [-1, 1]) joint(at(box(0.012, 0.03, 0.002, SHEATH, 0.0005), sx * (w / 2 + 0.001), py - 0.015, door + 0.0035, cg)).rotation.z = sx * 0.3; } // taped on
      else { joint(at(box(w + 0.014, h + 0.014, 0.006, T === 4 ? GEN.armor : GEN.gunmetalDark, 0.002), 0, py - (h + 0.014) / 2, door + 0.001, cg)); }
      if (T >= 3) joint(at(box(w + 0.006, 0.002, 0.002, lit, 0.0005), 0, py - h / 2 - 0.005, door + 0.0045, cg));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.pingTex, toneMapped: false }));
      at(scr, 0, py, door + (T === 1 ? 0.0032 : 0.0042), cg);
      this.drawPing();
    }
    joint(at(box(0.016, 0.005, 0.003, lit, 0.001), cw / 2 - 0.02, ch * 0.2, door + 0.0015, cg)); // status strip
    cg.updateMatrixWorld(true);
    const cabPt = (x: number, yy: number, z: number) => cg.localToWorld(V(x, yy, z)).sub(r.position);

    /* ------------------------------------------------------- the power brick */
    // Same spot every tier, on the lower plinth layer in front of the bay.
    {
      const ba = 28 * D, br = T === 1 ? 0.272 : 0.29;
      const bg = at(new THREE.Group(), Math.sin(ba) * br, lowDeck, Math.cos(ba) * br, r); bg.rotation.y = ba + (T === 1 ? 0.35 : 0) + Math.PI / 2;
      let by = 0;
      if (T >= 2) { joint(at(box(0.1, 0.006, 0.062, GEN.gunmetalDark, 0.002), 0, 0, 0, bg)); by = 0.006; } // mounting plate (joint: the clip check boxes the octagonal plinth as a square; this sits clear of the octagon)
      if (T === 4) { joint(at(box(0.09, 0.05, 0.056, GEN.armor, 0.006), 0, by, 0, bg)); joint(at(box(0.05, 0.004, 0.003, lit, 0.001), 0, by + 0.035, 0.0285, bg)); } // armored housing
      else {
        joint(at(box(0.075, 0.04, 0.048, GEN.gunmetalDark, 0.007), 0, by, 0, bg));
        joint(at(box(0.01, 0.005, 0.003, lit, 0.001), 0.022, by + 0.025, 0.0245, bg)); // its LED
        if (T >= 2) for (const sx of [-1, 1]) joint(at(box(0.008, 0.044, 0.052, GEN.trim, 0.002), sx * 0.024, by - 0.001, 0, bg)); // straps
        if (T === 3) for (let k = 0; k < 6; k++) joint(at(box(0.004, 0.012, 0.04, GEN.fin, 0.001), -0.03 + k * 0.011, by + 0.04, 0, bg)); // heat sink
      }
      if (T >= 2) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10).rotateZ(Math.PI / 2), GEN.trim), -0.048, by + 0.02, 0, bg)); // connector
      bg.updateMatrixWorld(true);
      const end = bg.localToWorld(V(T >= 2 ? -0.054 : -0.036, by + 0.02, 0)).sub(r.position);
      const into = cabPt(-cw * 0.25, 0.018, door - 0.004);
      r.add(cable(end, into, 0.025, 0.006, SHEATH, V(0, 0.02, 0)));
      if (T === 1) { const tp = cabPt(-cw * 0.25, 0.018, door + 0.004); joint(at(box(0.016, 0.014, 0.006, SHEATH, 0.002), tp.x, tp.y - 0.007, tp.z, r)).rotation.y = BAY; } // the tape over the hole
    }

    /* -------------------------------------------------------------- the amps */
    const amps: THREE.Group[] = [];
    const ampOnLeg = (a: number, yb: number, w: number, h: number, crooked: number) => {
      const p = leg(a, yb + h / 2);
      const g = at(new THREE.Group(), p.x, yb, p.z, r); g.rotation.y = a; g.rotation.z = crooked;
      joint(at(box(0.022, h * 0.7, 0.026, GEN.gunmetal, 0.003), 0, h * 0.15, 0.008, g)); // the bracket, strapped over the leg
      for (const yy of [h * 0.25, h * 0.75]) joint(at(ring(legR + 0.0025, 0.0022, GEN.trim, 12), 0, yy, 0, g)); // hose clamps
      at(box(w, h, 0.042, GEN.armor, 0.006), 0, 0, 0.042, g);
      for (let k = 0; k < 6; k++) joint(at(box(0.0035, h - 0.014, 0.014, GEN.trim, 0.001), (k - 2.5) * (w / 7), 0.007, 0.068, g)); // fins
      joint(at(box(w * 0.7, 0.005, 0.003, this.heat, 0.001), 0, h - 0.014, 0.0635, g)); // heat glow
      if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.006, h + 0.006, 0.05, GEN.gunmetalDark, 0.002), sx * (w / 2 + 0.004), -0.003, 0.046, g)); // heat shroud cheeks
      amps.push(g);
      return g;
    };
    if (T >= 2) {
      const a1 = ampOnLeg(120 * D, y0 + 0.13, 0.064, 0.075, T === 2 ? 0.06 : 0);
      if (T >= 3) { // a fan bolted on top of the first amp
        at(box(0.05, 0.02, 0.04, GEN.gunmetalDark, 0.004), 0, 0.075, 0.042, a1);
        const rotor = at(new THREE.Group(), 0, 0.0955, 0.042, a1);
        for (let k = 0; k < 4; k++) joint(at(box(0.04, 0.003, 0.008, GEN.trim, 0.001), 0, 0, 0, rotor)).rotation.y = (k * Math.PI) / 4;
        this.fans.push(rotor);
        ampOnLeg(240 * D, y0 + 0.22, 0.05, 0.06, -0.04); // a second, smaller amp, higher on the other back leg
      }
      if (T === 4) ampOnLeg(120 * D, y0 + 0.26, 0.056, 0.06, 0.03); // a third, stacked over the first amp's fan
    }

    /* ------------------------------------------------------------ the panels */
    // Sector panels on standoff arms bolted at the X braces' crossing, one per face from III (three sectors).
    const panelOn = (fa: number, yc: number, crooked: number) => {
      const c = face(fa, yc);
      const g = at(new THREE.Group(), c.x, yc, c.z, r); g.rotation.y = fa;
      joint(at(box(0.03, 0.03, 0.004, GEN.gunmetal, 0.001), 0, -0.015, 0, g)); // gusset at the crossing
      joint(at(box(0.016, 0.016, 0.06, GEN.gunmetal, 0.003), 0, -0.008, 0.026, g)); // standoff arm
      joint(at(cyl(0.007, 0.2, GEN.trim, 10), 0, -0.1, 0.06, g)); // mounting pipe
      const pg = at(new THREE.Group(), 0, 0, 0.082, g); pg.rotation.z = crooked; pg.rotation.x = 0.07;
      const pw = 0.052, ph = 0.15;
      for (const yy of [-0.05, 0.05]) {
        if (T === 2) joint(at(ring(0.009, 0.0022, GEN.trim, 12), 0, yy, -0.022, pg)); // hose clamps round the pipe
        else joint(at(box(0.026, 0.012, 0.03, GEN.gunmetal, 0.003), 0, yy - 0.006, -0.016, pg)); // U-clamps
      }
      if (T === 4) for (let k = 0; k < 5; k++) joint(at(box(pw * 0.8, 0.003, 0.012, GEN.fin, 0.001), 0, -0.06 + k * 0.03, -0.015, pg)); // heat sink behind
      at(box(pw, ph, 0.02, T === 4 ? GEN.gunmetalDark : GEN.gunmetal, 0.005), 0, -ph / 2, -0.008, pg);
      if (T >= 3) joint(at(box(pw - 0.006, ph - 0.01, 0.01, GLASSFIBER, 0.005), 0, -ph / 2 + 0.005, 0.008, pg)); // radome
      // the emitter face: the panel is the part doing the jamming, so its face is lit (under the radome from III, which glows through)
      joint(at(box(pw * 0.62, ph * 0.78, 0.003, lit, 0.001), 0, -ph * 0.39 - 0.008, T >= 3 ? 0.0135 : 0.0035, pg));
      if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.008, ph + 0.008, 0.03, GEN.armor, 0.002), sx * (pw / 2 + 0.003), -ph / 2 - 0.004, -0.004, pg)); // armored edges
      g.updateMatrixWorld(true);
      return { g, back: (x: number, yy: number) => g.localToWorld(V(x, yy, 0.06)).sub(r.position) };
    };
    const panels: ReturnType<typeof panelOn>[] = [];
    if (T >= 2) panels.push(panelOn(300 * D, y0 + 0.3, T === 2 ? 0.08 : 0));
    if (T >= 3) { panels.push(panelOn(60 * D, y0 + 0.5, 0)); panels.push(panelOn(180 * D, y0 + 0.5, 0)); }

    /* ------------------------------------------------- walkway and ladder */
    const walkY = y0 + 0.4;
    if (T >= 3) {
      const oa = 0.165, ia = 0.088;
      joint(at(octRing(oa, ia, 0.01, GEN.gunmetal), 0, walkY - 0.01, 0, r));
      for (let k = 0; k < 8; k++) { const a = (k * 45) * D; joint(at(box(0.004, 0.003, oa - ia - 0.01, GEN.trim, 0.001), Math.sin(a) * (oa + ia) / 2, walkY, Math.cos(a) * (oa + ia) / 2, r)).rotation.y = a; } // grating ribs
      joint(at(ring8((oa + 0.002) / Math.cos(Math.PI / 8), 0.003, lit), 0, walkY - 0.005, 0, r)); // lit rim
      if (T === 4) { // the railing
        const rr = (oa - 0.006) / Math.cos(Math.PI / 8);
        for (let k = 0; k < 8; k++) { const a = (k * 45 + 22.5) * D; joint(at(cyl(0.0028, 0.05, GEN.trim, 6), Math.sin(a) * rr, walkY, Math.cos(a) * rr, r)); }
        for (const yy of [0.05, 0.026]) joint(at(ring8(rr, 0.0026, GEN.trim), 0, walkY + yy, 0, r));
      }
      // the cable ladder up the front leg
      const out = 0.026, side = V(1, 0, 0);
      for (const sx of [-1, 1]) addStrut(leg(0, y0).add(V(0, 0, out)).addScaledVector(side, sx * 0.013), leg(0, walkY - 0.01).add(V(0, 0, out)).addScaledVector(side, sx * 0.013), 0.003, GEN.trim);
      for (let yy = y0 + 0.03; yy < walkY - 0.02; yy += 0.034) addStrut(leg(0, yy).add(V(0, 0, out)).addScaledVector(side, -0.013), leg(0, yy).add(V(0, 0, out)).addScaledVector(side, 0.013), 0.0024, GEN.trim);
      for (const yy of [y0 + 0.07, y0 + 0.2, y0 + 0.33]) addStrut(leg(0, yy), leg(0, yy).add(V(0, 0, out)), 0.003, GEN.gunmetal); // standoffs
    }

    /* ----------------------------------------------------------------- Yagi */
    if (T === 4) {
      at(prism(8, 0.028, 0.04, GEN.armor), 0, yagiBase, 0, r); // the rotator
      joint(at(ring8(0.029, 0.003, lit), 0, yagiBase + 0.028, 0, r));
      const head = at(new THREE.Group(), 0, yagiBase + 0.04, 0, r);
      joint(at(cyl(0.008, 0.05, GEN.trim, 10), 0, 0, 0, head)); // the pole
      joint(at(box(0.02, 0.02, 0.34, GEN.gunmetal, 0.004), 0, 0.03, 0.02, head)); // the boom
      for (let e = 0; e < 7; e++) { // the elements, longest at the back (reflector) to shortest at the front
        const ez = -0.13 + e * 0.05, len = 0.2 - e * 0.016;
        joint(at(box(len, 0.007, 0.007, GEN.trim, 0.002), 0, 0.037, ez, head));
        for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 6), lit), sx * len / 2, 0.0405, ez, head));
      }
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit), 0, 0.05, 0, head)); // steady beacon
      this.yagi = head;
    }

    /* ------------------------------------------- cable management: none */
    // Leads nobody tidied: they sag between zip ties, each one connecting two real things.
    const cab = [0.009, 0.0095, 0.01, 0.011][T - 1];
    const tie = (p: THREE.Vector3, a: number) => { const t = joint(at(box(0.018, 0.007, 0.018, GEN.trim, 0.002), p.x, p.y - 0.0035, p.z, r)); t.rotation.y = a; };
    /** A lead tied at each point in turn, sagging (and bellying outward by `belly`) between ties. */
    const run = (pts: THREE.Vector3[], droop: number, belly: number, rad = cab, tieAt: number[] = []) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], m = a.clone().add(b).multiplyScalar(0.5);
        const o = V(m.x, 0, m.z).normalize().multiplyScalar(belly);
        r.add(cable(a, b, droop, rad, SHEATH, o));
      }
      for (const i of tieAt) tie(pts[i], Math.atan2(pts[i].x, pts[i].z));
    };
    const cabTop = (x: number) => cabPt(x, ch - 0.01, cz);
    const wb = (i: number) => { const p = leg(LEGS[i], crownY, 0.03); p.y = crownY - 0.002; return p; }; // inside a whip bracket
    // the feed up to the whips: up the front leg (I-II on the leg, III on the cable ladder), then to the bracket
    if (T <= 2) {
      const pts = [cabTop(0.02), leg(0, y0 + 0.14), leg(0, y0 + 0.2)];
      if (T === 2) pts.push(leg(0, y0 + 0.27), leg(0, y0 + 0.34));
      pts.push(wb(0));
      run(pts, 0.022, 0.03, cab, pts.map((_, i) => i).slice(1, -1));
    } else {
      // the bundle: three leads up the ladder, sagging between ties on the rungs
      const out = 0.026, ys = [y0 + 0.05, y0 + 0.15, y0 + 0.26, y0 + 0.37];
      [-0.008, 0, 0.008].forEach((dx, j) => {
        const pts = [cabTop(-0.03 + j * 0.03), ...ys.map((yy) => leg(0, yy).add(V(dx, 0, out)))];
        run(pts, 0.018 + j * 0.006, 0.02 + j * 0.008, cab);
      });
      for (const yy of ys) tie(leg(0, yy).add(V(0, 0, out)), 0);
      // above the walkway the feed carries on up the front leg to the whips
      const pts = [leg(0, walkY + 0.015), leg(0, y0 + 0.5), leg(0, y0 + 0.58), wb(0)];
      run(pts, 0.02, 0.03, cab, [1, 2]);
      // a slack coil hung on a hook under the walkway's front-left edge
      const ha = 330 * D, hp = V(Math.sin(ha) * 0.17, walkY - 0.01, Math.cos(ha) * 0.17);
      joint(at(box(0.008, 0.02, 0.008, GEN.trim, 0.002), hp.x, hp.y - 0.02, hp.z, r));
      const coil = joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.026, cab, 6, 18), SHEATH), hp.x, hp.y - 0.044, hp.z, r));
      coil.rotation.y = ha + Math.PI / 2;
      for (const k of [0, 1]) { const c2 = joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.024 + k * 0.004, cab * 0.9, 6, 18), SHEATH), hp.x, hp.y - 0.042 - k * 0.003, hp.z, r)); c2.rotation.y = ha + Math.PI / 2 + 0.15 * (k + 1); }
      // the coil's lead runs to the cabinet
      r.add(cable(V(hp.x, hp.y - 0.018, hp.z), cabTop(-0.045), 0.06, cab, SHEATH, V(Math.sin(ha) * 0.04, 0, Math.cos(ha) * 0.04)));
    }
    // a stray lead from the right whip's bracket hanging down to the cabinet (I-II), later to the walkway (III-IV)
    r.add(cable(wb(1), T <= 2 ? cabTop(0.045) : V(Math.sin(150 * D) * 0.15, walkY - 0.005, Math.cos(150 * D) * 0.15), T <= 2 ? 0.07 : 0.05, cab * 0.9, SHEATH, V(Math.sin(120 * D) * 0.05, 0, Math.cos(120 * D) * 0.05)));
    if (T >= 2) {
      // the first amp's feed from the cabinet, with a drip loop under the amp; the amp on to the first panel
      const a1 = amps[0]; a1.updateMatrixWorld(true);
      const a1b = a1.localToWorld(V(0, 0.004, 0.042)).sub(r.position), a1t = a1.localToWorld(V(-0.02, 0.07, 0.03)).sub(r.position);
      r.add(cable(cabTop(0.04), a1b, 0.06, cab, SHEATH, V(0.03, 0, -0.02)));
      r.add(cable(a1t, panels[0].back(0.0, -0.09), 0.05, cab, SHEATH));
    }
    if (T >= 3) {
      // the second amp's feed, and the new panels' feeds from the walkway
      const a2 = amps[1]; a2.updateMatrixWorld(true);
      r.add(cable(cabTop(-0.045), a2.localToWorld(V(0, 0.004, 0.042)).sub(r.position), 0.07, cab, SHEATH, V(-0.03, 0, -0.02)));
      for (const [i, fa] of [[1, 60 * D], [2, 180 * D]] as [number, number][]) {
        const from = V(Math.sin(fa) * 0.16, walkY, Math.cos(fa) * 0.16);
        r.add(cable(from, panels[i].back(0, -0.09), 0.03, cab, SHEATH, V(Math.sin(fa) * 0.03, 0, Math.cos(fa) * 0.03)));
      }
    }
    if (T === 4) {
      // the Yagi's heavy feed down the front with a service loop, to the walkway
      run([V(0, yagiBase + 0.01, 0.028), leg(0, y0 + 0.66), leg(0, walkY + 0.02)], 0.06, 0.05, cab * 1.15, [1]);
      // the third amp's feed
      const a3 = amps[2]; a3.updateMatrixWorld(true);
      r.add(cable(a3.localToWorld(V(0, 0.004, 0.042)).sub(r.position), amps[0].localToWorld(V(0.02, 0.07, 0.042)).sub(r.position), 0.03, cab, SHEATH, V(0.02, 0, 0)));
      // a cable reel on the lower deck, front left, paying out to the cabinet
      const ra = -40 * D, rp = V(Math.sin(ra) * 0.29, lowDeck, Math.cos(ra) * 0.29);
      const rl = at(new THREE.Group(), rp.x, rp.y, rp.z, r); rl.rotation.y = ra;
      for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.006, 16).rotateZ(Math.PI / 2), GEN.gunmetal), sx * 0.022, 0.046, 0, rl));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 14).rotateZ(Math.PI / 2), GEN.rubber), 0, 0.046, 0, rl));
      for (const sx of [-1, 1]) joint(at(box(0.006, 0.046, 0.02, GEN.trim, 0.002), sx * 0.028, 0, 0, rl));
      r.add(cable(V(rp.x, rp.y + 0.07, rp.z), cabPt(-cw / 2 + 0.01, 0.03, door - 0.01), 0.03, cab, SHEATH, V(0, 0.01, 0.02)));
    }

    /* ------------------------------------------------- interference rings */
    // one soft ring at a time rolls out from the whips on a slow fixed beat: it's simply running
    this.ringY = crownY + 0.07;
    const rg = new THREE.RingGeometry(0.975, 1, 64); rg.rotateX(-Math.PI / 2); // a thin band: bright, not a wide wash
    {
      // drawn brighter than white so it passes the bloom threshold and glows like the lit parts
      const mat = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(1.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = at(new THREE.Mesh(rg, mat), 0, this.ringY, 0, r); m.renderOrder = 2;
      this.rings.push({ m, mat, t: 0 });
    }

    /* -------------------------------------------------------- the range edge */
    // the field is the Jammer's whole job, so its edge is always shown: a thin steady line on the ground with a soft
    // glow just inside it; nothing moves (user, round 44: without it "you can't tell the range")
    {
      const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: COL.clone() } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uColor; varying vec2 vP;
          void main(){
            float d = length(vP); float w = fwidth(d);
            float line = smoothstep(0.988 - w, 0.988, d) * (1.0 - smoothstep(1.0 - w, 1.0, d));
            float inner = smoothstep(0.72, 0.99, d) * (1.0 - smoothstep(0.99, 1.0, d));
            float a = line * 0.32 + inner * inner * 0.06;
            gl_FragColor = vec4(uColor * a, 1.0);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const m = at(new THREE.Mesh(g, mat), 0, 0.006, 0, r); m.scale.setScalar(this.range); m.renderOrder = 2;
    }
  }

  /** Redraws the ping readout (only when the number changes). */
  private drawPing(): void {
    const v = Math.min(999, Math.round(this.ping));
    if (v === this.pingShown) return;
    this.pingShown = v;
    const c = this.pingCtx;
    c.fillStyle = '#071214'; c.fillRect(0, 0, 128, 48);
    c.fillStyle = '#5ff0ef'; c.font = 'bold 34px monospace'; c.textBaseline = 'middle';
    c.fillText(String(v).padStart(3, ' '), 6, 26);
    c.font = 'bold 16px monospace'; c.fillStyle = '#3fbdb5'; c.fillText('ms', 92, 30);
    this.pingTex.needsUpdate = true;
  }

  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;
    // it runs at one tempo: the ring rolls out on a fixed beat, fans spin; only load (Grind) changes anything
    for (const rg of this.rings) {
      rg.t = (rg.t + dt) % 4;
      const u = rg.t / 4, rad = 0.1 + u * this.range * 0.35; // a slow beat; it's gone well before the range edge
      rg.m.scale.setScalar(rad);
      rg.mat.opacity = 0.55 * Math.pow(1 - u, 2.2) * (u < 0.06 ? u / 0.06 : 1); // glows near the whips, fades fast as it rolls out
    }
    for (const f of this.fans) f.rotation.y += dt * (6 + 10 * g);
    this.heat.emissiveIntensity += 1.6 * g;
    // the Yagi turns round smoothly at one steady rate (about 12 s a turn), never toward anything
    if (this.yagi) this.yagi.rotation.y += dt * 0.52;
    // the readout shows the latency it's inflicting on whatever is in the field
    const want = near ? 40 + 30 * this.tier + 700 * g : 12;
    this.ping += (want - this.ping) * Math.min(1, dt * 0.9);
    this.drawPing();
  }
}
