/**
 * Inspector (round 10): the v3 2D Array built in 3D, worked backwards so every
 * tier is an earlier stage of the same machine. Nothing appears that isn't in
 * Mk III, and nothing that appears is ever removed.
 *
 * Part            Mk I PROBE          Mk II SENTINEL                 Mk III ARRAY
 * head + lens     round head, lens    + inner lens ring              + second ring        (damage)
 * column          short pedestal      becomes armored lower stage    + upper stage        (range)
 * cooling         -                   vents in the lower stage       vents lit            (fire rate)
 * conduits        lit footing trim    + up the lower stage           + up both stages     (power)
 * radar pods      -                   1 on a post with a strut       3                    (targets)
 * plinth          hex footing         + wider hex deck (carries pod) + wide lit hex foot
 * collar / halo   -                   collar ring on the head        collar projects halo
 * antenna         -                   short mast                     mast telescopes up
 *
 * No aiming head: the body stays fixed and a holographic eye, projected from the
 * head (`eye.ts`), does the looking. The eye itself matures tier by tier (finer
 * lines, a richer iris, ticks, turning rings); nothing is built round it. The
 * radar bars spin and the lens breathes; on a hostile each bar snaps to a
 * target's bearing, the eye narrows and the halo contracts.
 *
 * Targets: I and II read one, III reads up to three at once (one strand each,
 * every strand at the full rate; the pupil flicks between them), and IV ·
 * Panopticon reads everything in range at once with one fixed total rate split
 * between them, so each strand thins as the count grows.
 *
 * It doesn't shoot, it reads (deep packet inspection): on lock a thin strand
 * appears instantly between the lens and the packet (the query), and on each
 * read a chunk of binary peels off the packet's shell and travels back along
 * the strand into the lens. Damage lands at the packet the instant of the read,
 * so nothing outruns it; the stream is what that read looks like. The lens takes
 * the stream in as a steady glow that builds, never a per-read flash.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, facePanel, hexFlat, hexX, joint, molding, pier, ring, strut } from './kit';
import { Spring, Tower3D, wrap } from './core';
import { HoloEye } from './eye';

const D = Math.PI / 180;
/** Where things sit, so later tiers keep earlier parts exactly in place. */
const FOOT_H = 0.03, OCT_H = 0.035, NECK_H = 0.035, HEAD_R = 0.12, HEAD_H = 0.055;
/** Mk I's two-layer hex plinth (kept at every tier) and the processor housing on it. */
const HEX1_R = 0.34, HEX1_H = 0.04, HEX2_R = 0.26, HEX2_H = 0.035, HOUSE_R = 0.19, HOUSE_H = 0.17;
export const POD_R = 0.375;
const POD_POST_H = 0.2;
/** Pod bearings (theta: x = sin, z = cos). Mk II's pod is front-right; Mk III adds back and front-left. */
const POD_THETA = [60 * D, 180 * D, 300 * D];

/** Radar bar rotation speed (rad/s). */
const SWEEP_SPEED = 2.2;

interface Chunk { glyphs: THREE.Sprite[]; u: number; len: number }
interface Strand { trace: THREE.Mesh; chunks: Chunk[]; target: THREE.Vector3 | null; at: THREE.Vector3; from: THREE.Vector3; cd: number }
interface Card { mat: THREE.MeshStandardMaterial; v: number; idle?: number }
interface Pulse { mesh: THREE.Mesh; u: number }
interface Pod { spin: THREE.Group; slot: THREE.MeshStandardMaterial; yaw: Spring; speed: number; sweep: number }

export class Inspector extends Tower3D {
  private lensMat: THREE.MeshStandardMaterial;
  readonly eye: HoloEye;
  readonly eyeCenter = new THREE.Vector3();
  private lensTip = new THREE.Object3D();
  private pods: Pod[] = [];
  private halo: THREE.Group | null = null;
  private haloY = 0;
  private haloMats: THREE.MeshBasicMaterial[] = [];
  private trimMat: THREE.MeshStandardMaterial;
  private strands: Strand[] = [];
  /** The processor: data runs from the eye down the conduit into the card bay; the fan spins with the load. */
  private cards: Card[] = [];
  private pulses: Pulse[] = [];
  private path: THREE.Vector3[] = [];
  private pathLen = 1;
  private sweep = -1;
  private fan!: THREE.Group;
  private fanSpeed = 2;
  /** Where the radar posts' braces meet the housing (height); Panopticon's arm data enters there. */
  protected braceY = 0;
  private readonly apex: boolean;
  private intake = 0;
  private focus = 0;
  private breath = 0;

  constructor(readonly tier: 1 | 2 | 3, apex = false) {
    super();
    this.apex = apex;
    const col = ROLE.dmg, T = tier, r = this.root;
    this.lensMat = this.addGlow(col, 0.55, 3.2);
    const trimMat = this.trimMat = this.addGlow(col, 0.5, 2.2);
    const ventMat = this.addGlow(col, 0.25, 1.6);
    const studMat = this.addGlow(col, 0.6, 2.6);
    this.base(col, [0.55, 0.7, 0.85][T - 1], [0.36, 0.45, 0.5][T - 1]);
    this.range = [2.4, 2.8, 3.2][T - 1];

    /* ------------------------------------------------------------- plinth */
    // Mk I: a two-layer hex plinth. Mk II: a wider hex deck under it, which the radar post stands on.
    // Mk III: a wide hex foot with rim lights, which the three posts' bracing anchors into. (The Inspector is
    // hexagonal all the way down; the octagon belongs to the Throttler.)
    let y = 0;
    if (T === 3) {
      at(hexX(0.5, FOOT_H, GEN.gunmetalDark), 0, 0, 0, r);
      this.rim(6, 0.5, FOOT_H, GEN.gunmetal);
      for (let i = 0; i < 6; i++) {
        const a = (i * 60 + 30) * D;
        const s = joint(at(box(0.08, 0.006, 0.012, studMat, 0.002), Math.sin(a) * (hexFlat(0.5) - 0.035), FOOT_H - 0.002, Math.cos(a) * (hexFlat(0.5) - 0.035), r));
        s.rotation.y = a;
      }
      y = FOOT_H;
    }
    const plinthTop = T >= 2 ? y + OCT_H : 0;
    if (T >= 2) {
      at(hexX(0.44, OCT_H, GEN.gunmetalDark), 0, y, 0, r);
      joint(at(hexX(0.443, 0.006, GEN.trim), 0, y + OCT_H - 0.01, 0, r));
      this.rim(6, 0.44, y + OCT_H, GEN.trim);
      y += OCT_H;
    }
    at(hexX(HEX1_R, HEX1_H, GEN.gunmetalDark), 0, y, 0, r);
    joint(at(hexX(HEX1_R + 0.003, 0.005, trimMat), 0, y + 0.014, 0, r)); // inlaid light strip
    this.rim(6, HEX1_R, y + HEX1_H, GEN.trim);
    y += HEX1_H;
    at(hexX(HEX2_R, HEX2_H, GEN.armor), 0, y, 0, r);
    joint(at(hexX(HEX2_R + 0.003, 0.007, GEN.trim), 0, y + HEX2_H - 0.01, 0, r));
    this.rim(6, HEX2_R, y + HEX2_H, GEN.trim);
    y += HEX2_H;
    { // the monument plinth (shared; see molding / pier / facePanel in kit). Panopticon's is tier IV.
      const R = apex ? 4 : T, plit = this.addGlow(col, 1.4, 1.4), C = 1 / Math.cos(Math.PI / 6);
      const L: number[][] = []; // [circumradius, y, h]
      let yy = 0;
      if (T === 3) { L.push([0.5, 0, FOOT_H]); yy = FOOT_H; }
      if (T >= 2) { L.push([0.44, yy, OCT_H]); yy += OCT_H; }
      L.push([HEX1_R, yy, HEX1_H], [HEX2_R, yy + HEX1_H, HEX2_H]);
      L.forEach(([cr, ly, lh], i) => molding((g, hh, m) => hexX(cr + g * C, hh, m), ly, lh, R, plit, r, { outer: i === 0, bottom: i === 0, top: i === L.length - 1 }));
      if (R >= 2) { // piers in every other corner of the bottom layer
        const pr = T === 3 ? 0.47 : 0.395, pb = L[0][2];
        for (let k = 0; k < 3; k++) { const a = k * 120 * D, p = at(pier(R, y - pb, plit, T === 3 ? 0.04 : 0.045), Math.sin(a) * pr, pb, Math.cos(a) * pr, r); p.rotation.y = a; }
        const h1 = L[L.length - 2]; // panels on the six faces of the hex under the housing
        for (let k = 0; k < 6; k++) { const a = (k * 60 + 30) * D, d = hexFlat(h1[0]) + 0.002, p = at(facePanel(R, plit, 0.12, 0.02), Math.sin(a) * d, h1[1] + h1[2] - 0.013, Math.cos(a) * d, r); p.rotation.y = a; }
      }
    }

    /* ------------------------------------------------- processor housing */
    // what the eye reads is processed here: data runs down the conduit on the front corner into a bay of
    // blade cards (front-left face) that light card by card; a fan behind a grille (front-right) cools it
    const lowR = HOUSE_R, lowH = HOUSE_H, lowY = y;
    this.braceY = lowY + lowH * 0.72;
    at(hexX(lowR, lowH, GEN.armor), 0, y, 0, r);
    joint(at(hexX(lowR + 0.003, 0.008, GEN.trim), 0, y + lowH - 0.011, 0, r));
    joint(at(hexX(lowR + 0.002, 0.006, GEN.rubber), 0, y + 0.03, 0, r)); // panel seam
    // the card bay
    const bay = this.face(lowR, 5, y, r);
    joint(at(box(0.125, 0.11, 0.004, GEN.darkGlass, 0.002), 0, 0.045, 0.001, bay));
    for (const by of [0.043, 0.157]) joint(at(box(0.135, 0.008, 0.012, GEN.trim, 0.002), 0, by, 0.004, bay));
    for (const bx of [-0.064, 0.064]) joint(at(box(0.007, 0.118, 0.012, GEN.trim, 0.002), bx, 0.041, 0.004, bay));
    for (let i = 0; i < 4; i++) {
      const cx = 0.039 - i * 0.026; // the card nearest the conduit first
      joint(at(box(0.015, 0.09, 0.01, GEN.gunmetal, 0.002), cx, 0.055, 0.006, bay));
      const mat = new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: col.clone(), emissiveIntensity: 0.2, metalness: 0, roughness: 0.4 });
      joint(at(box(0.005, 0.072, 0.003, mat, 0.001), cx, 0.064, 0.0115, bay));
      this.cards.push({ mat, v: 0 });
    }
    // the fan: a lit throat, a spinning rotor, a ring and grille bars
    const fanF = this.face(lowR, 0, y, r);
    joint(at(new THREE.Mesh(new THREE.CircleGeometry(0.046, 28), ventMat), 0, 0.1, 0.001, fanF));
    this.fan = at(new THREE.Group(), 0, 0.1, 0.004, fanF);
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 16).rotateX(Math.PI / 2), GEN.trim), 0, 0, 0, this.fan);
    for (let k = 0; k < 5; k++) {
      const arm = at(new THREE.Group(), 0, 0, 0, this.fan);
      arm.rotation.z = (k / 5) * Math.PI * 2;
      const bl = joint(at(box(0.014, 0.034, 0.002, GEN.fin, 0.001), 0, 0.024, 0, arm));
      bl.rotation.y = 0.5;
    }
    joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.006, 8, 32), GEN.trim), 0, 0.1, 0.006, fanF));
    for (const gy of [-0.022, 0, 0.022]) joint(at(box(0.096 * Math.cos(Math.asin(gy / 0.05)), 0.004, 0.004, GEN.gunmetal, 0.001), 0, 0.1 + gy, 0.009, fanF));
    // the data conduit down the front corner, from the head to the bay
    const cTop = y + lowH;
    joint(at(box(0.011, lowH - 0.03, 0.008, trimMat, 0.002), 0, y + 0.03, lowR - 0.001, r));
    if (T >= 2) { // armored guards flanking it
      for (const s of [-1, 1]) {
        const g = joint(at(box(0.012, lowH - 0.04, 0.016, GEN.gunmetal, 0.003), s * 0.019, y + 0.03, lowR - 0.012, r));
        g.rotation.y = s * 0.5;
      }
      this.conduits(lowR, y, lowH, trimMat);
    }
    y += lowH;
    let upTop = y, upR = 0;
    if (T === 3) { // upper stage telescopes out of the housing, vented, carrying the head higher
      upR = 0.15; const upH = 0.14;
      joint(at(hexX(upR + 0.012, 0.012, GEN.trim), 0, y, 0, r)); // telescoping collar
      at(hexX(upR, upH, GEN.armor), 0, y, 0, r);
      joint(at(hexX(upR + 0.003, 0.008, GEN.trim), 0, y + upH - 0.011, 0, r));
      for (const k of [0, 5]) {
        const face = this.face(upR, k, y, r);
        for (let i = 0; i < 3; i++) {
          joint(at(box(0.014, 0.075, 0.006, GEN.rubber, 0.002), -0.03 + i * 0.03, 0.035, 0, face));
          joint(at(box(0.006, 0.06, 0.007, ventMat, 0.001), -0.03 + i * 0.03, 0.042, 0, face));
        }
      }
      this.conduits(upR, y, upH, trimMat);
      joint(at(box(0.011, upH - 0.02, 0.008, trimMat, 0.002), 0, y + 0.01, upR - 0.001, r)); // the data conduit continues up
      y += upH; upTop = y;
    }
    let spR = 0, spBase = 0;
    if (apex) { // IV: a third stage telescopes out, a slender watchtower spire with lit watch slits up its faces
      spR = 0.125; spBase = y; const spH = 0.17;
      joint(at(hexX(spR + 0.012, 0.012, GEN.trim), 0, y, 0, r));
      at(hexX(spR, spH, GEN.armor), 0, y, 0, r);
      joint(at(hexX(spR + 0.003, 0.008, GEN.trim), 0, y + spH - 0.011, 0, r));
      for (const k of [0, 1, 4, 5]) {
        const face = this.face(spR, k, y, r);
        for (const sx of [-0.026, 0.026]) joint(at(box(0.012, 0.11, 0.004, ventMat, 0.001), sx, 0.03, 0.001, face));
      }
      this.conduits(spR, y, spH, trimMat);
      joint(at(box(0.011, spH - 0.02, 0.008, trimMat, 0.002), 0, y + 0.01, spR - 0.001, r));
      y += spH; upTop = y;
    }
    // the path a read takes from the head down to the bay
    this.path = T === 3
      ? [...(apex ? [new THREE.Vector3(0, upTop, spR + 0.006), new THREE.Vector3(0, spBase + 0.01, spR + 0.006)] : []), new THREE.Vector3(0, apex ? spBase : upTop, upR + 0.006), new THREE.Vector3(0, cTop + 0.01, upR + 0.006), new THREE.Vector3(0, cTop, lowR + 0.006), new THREE.Vector3(0, lowY + 0.08, lowR + 0.006)]
      : [new THREE.Vector3(0, cTop, lowR + 0.006), new THREE.Vector3(0, lowY + 0.08, lowR + 0.006)];
    this.pathLen = 0;
    for (let i = 1; i < this.path.length; i++) this.pathLen += this.path[i].distanceTo(this.path[i - 1]);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 0.006), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; r.add(m);
      this.pulses.push({ mesh: m, u: -1 });
    }
    // Mk II: a heat-sink crown under the head (on the topmost stage, so Mk III's moves up with it)
    if (T >= 2) {
      const flat = hexFlat(apex ? spR + 0.02 : T === 3 ? upR : lowR) - 0.012, inner = 0.072, d = flat - inner;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + Math.PI / 12;
        const f = joint(at(box(0.005, 0.064, d, GEN.fin, 0.001), Math.sin(a) * (inner + d / 2), y, Math.cos(a) * (inner + d / 2), r));
        f.rotation.y = a;
      }
    }

    /* --------------------------------------------------------- head + lens */
    const neckH = T === 1 ? NECK_H : 0.075; // Mk II: the head rises on a taller neck, wrapped in cooling fins
    at(cyl(0.065, neckH, GEN.trim, 24), 0, y, 0, r);
    y += neckH;
    const headY = y;
    at(cyl(HEAD_R, HEAD_H, GEN.armor, 40), 0, y, 0, r);
    joint(at(ring(HEAD_R, 0.006, GEN.trim), 0, y + HEAD_H, 0, r));
    joint(at(box(0.05, 0.008, 0.006, trimMat, 0.002), 0, y + 0.02, HEAD_R, r)); // status light
    y += HEAD_H;
    // the projector that casts the eye: a well, an emitter barrel, a lit aperture pointing up
    joint(at(cyl(0.092, 0.006, GEN.rubber, 40), 0, y - 0.003, 0, r));
    at(cyl(0.042, 0.03, GEN.trim, 24), 0, y, 0, r);
    joint(at(cyl(0.03, 0.004, this.lensMat, 20), 0, y + 0.03, 0, r));
    if (T >= 2) joint(at(ring(0.077, 0.005, GEN.trim), 0, y + 0.002, 0, r));
    if (T === 3) joint(at(ring(0.086, 0.003, studMat), 0, y + 0.002, 0, r));
    /* ------------------------------------------------------------ the eye */
    // the eye itself matures tier by tier (see eye.ts); it grows a little each time
    const eyeW = apex ? 0.27 : [0.13, 0.16, 0.2][T - 1];
    const eyeY = y + (apex ? 0.29 : [0.11, 0.12, 0.13][T - 1]);
    const eyeH = eyeW * 0.62;
    this.eye = new HoloEye(col, eyeW, apex ? 4 : T);
    at(this.eye.mesh, 0, eyeY, 0, r);
    this.eyeCenter.set(0, eyeY, 0);
    if (!apex) { // the projection rising from the aperture into the eye (Panopticon's arms cast its eye instead)
      const beamMat = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.2), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false });
      const bh = eyeY - eyeH * 0.3 - (y + 0.034);
      const bg = new THREE.CylinderGeometry(eyeW * 0.26, 0.026, bh, 24, 1, true); bg.translate(0, bh / 2, 0);
      at(new THREE.Mesh(bg, beamMat), 0, y + 0.034, 0, r);
    }
    at(this.lensTip, 0, eyeY, 0, r); // the read strand starts at the pupil (moved there every frame)

    /* ------------------------------------------------------ collar + halo */
    if (T >= 2) {
      joint(at(ring(HEAD_R + 0.014, 0.011, GEN.gunmetal), 0, headY + HEAD_H * 0.45, 0, r));
      if (T === 3) {
        // the collar's three emitters project the halo
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 30 * D;
          joint(at(box(0.016, 0.018, 0.016, studMat, 0.003), Math.sin(a) * (HEAD_R + 0.014), headY + HEAD_H * 0.45 + 0.008, Math.cos(a) * (HEAD_R + 0.014), r));
        }
        this.haloY = eyeY + (apex ? 0.15 : 0.09); // a halo sits above the head: above the eye and its lashes or rays
        this.halo = at(new THREE.Group(), 0, this.haloY, 0, r);
        const hot = col.clone().multiplyScalar(1.6);
        const core = new THREE.MeshBasicMaterial({ color: hot, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
        const soft = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
        this.haloMats.push(core, soft);
        const g1 = new THREE.TorusGeometry(0.2, 0.0045, 6, 72); g1.rotateX(Math.PI / 2);
        const g2 = new THREE.TorusGeometry(0.2, 0.018, 8, 72); g2.rotateX(Math.PI / 2);
        this.halo.add(new THREE.Mesh(g1, core), new THREE.Mesh(g2, soft));
        // three tick marks riding the halo, so its spin reads
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const tick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.008), core);
          tick.position.set(Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2);
          tick.rotation.y = a;
          this.halo.add(tick);
        }
      }
    }

    /* ------------------------------------------- auxiliary processor cabinets */
    // Mk II: a tall cabinet bolted to the housing's left face, cabled across to it: reads parsed in the main
    // bay carry on into its card slots. Mk III: a twin on the right face. The antenna rides the left one.
    const CAB_H = 0.3, CAB_W = 0.135, CAB_D = 0.09, cabR = hexFlat(lowR) + CAB_D / 2;
    const cabs = T === 3 ? [270, 90] : T === 2 ? [270] : [];
    let antenna: THREE.Vector3 | null = null;
    for (const deg of cabs) {
      const a = deg * D, g = at(new THREE.Group(), Math.sin(a) * cabR, lowY, Math.cos(a) * cabR, r);
      g.rotation.y = a;
      const fx = deg === 270 ? 1 : -1; // which end faces the camera
      joint(at(box(CAB_W, CAB_H, CAB_D, GEN.armor, 0.008), 0, 0, 0, g));
      joint(at(box(CAB_W + 0.01, 0.012, CAB_D + 0.01, GEN.trim, 0.003), 0, CAB_H - 0.006, 0, g)); // cap
      // an exhaust fan in the cap, lit from inside, so the cabinet reads from above
      joint(at(new THREE.Mesh(new THREE.CircleGeometry(0.03, 20).rotateX(-Math.PI / 2), ventMat), 0, CAB_H + 0.0065, 0, g));
      joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 6, 24).rotateX(Math.PI / 2), GEN.trim), 0, CAB_H + 0.007, 0, g));
      for (const k of [-1, 0, 1]) joint(at(box(0.056, 0.003, 0.004, GEN.gunmetal, 0.001), 0, CAB_H + 0.009, k * 0.016, g));
      joint(at(box(CAB_W + 0.006, 0.006, CAB_D + 0.006, GEN.rubber, 0.002), 0, 0.06, 0, g)); // seam
      // the front end: a dark window with three lit card slots that light after the main bay
      joint(at(box(0.004, CAB_H - 0.07, CAB_D - 0.02, GEN.darkGlass, 0.001), fx * (CAB_W / 2 + 0.001), 0.075, 0, g));
      for (let k = 0; k < 3; k++) {
        const mat = new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: col.clone(), emissiveIntensity: 0.2, metalness: 0, roughness: 0.4 });
        joint(at(box(0.004, CAB_H - 0.1, 0.01, mat, 0.001), fx * (CAB_W / 2 + 0.003), 0.09, -0.024 + k * 0.024, g));
        this.cards.push({ mat, v: 0, idle: 0.7 });
      }
      // the outer face: vent slats and four bolts
      for (let k = 0; k < 4; k++) joint(at(box(0.09, 0.008, 0.004, GEN.rubber, 0.001), 0, 0.1 + k * 0.03, CAB_D / 2 + 0.001, g));
      for (const bx of [-1, 1]) for (const by of [0.02, CAB_H - 0.03]) joint(at(cyl(0.007, 0.006, GEN.trim, 8), bx * 0.05, by, CAB_D / 2, g)).rotation.x = Math.PI / 2;
      // the cable bundle arching from the cabinet's cap to the housing's top
      const c0 = new THREE.Vector3(Math.sin(a) * (cabR + 0.01), lowY + CAB_H + 0.006, Math.cos(a) * (cabR + 0.01));
      const c2 = new THREE.Vector3(Math.sin(a) * (lowR * 0.6), lowY + lowH + 0.004, Math.cos(a) * (lowR * 0.6));
      const c1 = c0.clone().lerp(c2, 0.5).setY(lowY + CAB_H + 0.03);
      r.add(joint(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([c0, c1, c2]), 16, 0.011, 8), GEN.rubber)));
      let capY = CAB_H + 0.012;
      if (apex) { // IV: a second rack module stacks on each cabinet, with its own card slots and exhaust fan
        const mW = CAB_W * 0.86, mD = CAB_D * 0.86, mH = 0.17, mY = CAB_H + 0.012;
        joint(at(box(mW, mH, mD, GEN.armor, 0.008), 0, mY, -0.004, g));
        joint(at(box(mW + 0.01, 0.012, mD + 0.01, GEN.trim, 0.003), 0, mY + mH - 0.006, -0.004, g));
        joint(at(box(0.004, mH - 0.05, mD - 0.02, GEN.darkGlass, 0.001), fx * (mW / 2 + 0.001), mY + 0.03, -0.004, g));
        for (let k = 0; k < 2; k++) {
          const mat = new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: col.clone(), emissiveIntensity: 0.2, metalness: 0, roughness: 0.4 });
          joint(at(box(0.004, mH - 0.07, 0.01, mat, 0.001), fx * (mW / 2 + 0.003), mY + 0.04, -0.016 + k * 0.024, g));
          this.cards.push({ mat, v: 0, idle: 0.7 });
        }
        joint(at(new THREE.Mesh(new THREE.CircleGeometry(0.026, 20).rotateX(-Math.PI / 2), ventMat), 0, mY + mH + 0.0065, -0.004, g));
        joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.004, 6, 24).rotateX(Math.PI / 2), GEN.trim), 0, mY + mH + 0.007, -0.004, g));
        capY = mY + mH + 0.012;
      }
      if (deg === 270) antenna = new THREE.Vector3(Math.sin(a) * (cabR + 0.02), lowY + capY, Math.cos(a) * (cabR + 0.02) - 0.045);
    }
    /* ----------------------------------------------------------- antenna */
    if (antenna) {
      const { x: ax, y: ay, z: az } = antenna;
      at(cyl(0.012, 0.012, GEN.trim, 12), ax, ay, az, r);
      at(cyl(0.007, 0.13, GEN.gunmetal, 8), ax, ay + 0.012, az, r);
      let tip = ay + 0.142;
      if (T === 3) { joint(at(cyl(0.0045, 0.13, GEN.trim, 8), ax, tip - 0.01, az, r)); tip += 0.12; }
      at(new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), studMat), ax, tip + 0.006, az, r);
    }

    /* ---------------------------------------------------------- radar pods */
    const nPods = T === 3 ? 3 : 1;
    for (let i = 0; i < nPods; i++) {
      const th = POD_THETA[i];
      let top: number, px: number, pz: number;
      if (T === 1) {
        // Mk I: the bar rides a bracket off the housing's corner, above the top
        px = Math.sin(th) * 0.27; pz = Math.cos(th) * 0.27; top = lowY + lowH + 0.004;
        const a = new THREE.Vector3(Math.sin(th) * (lowR - 0.01), lowY + lowH - 0.035, Math.cos(th) * (lowR - 0.01));
        r.add(joint(strut(a, new THREE.Vector3(px, top - 0.006, pz), 0.011, GEN.gunmetal)));
        at(cyl(0.028, 0.02, GEN.armor, 20), px, top - 0.016, pz, r);
        top += 0.004;
      } else {
        // Mk II: it moves out onto its own post on the deck, braced back to the housing
        px = Math.sin(th) * POD_R; pz = Math.cos(th) * POD_R;
        at(cyl(0.028, 0.012, GEN.trim, 16), px, plinthTop, pz, r); // foot
        at(cyl(0.018, POD_POST_H, GEN.gunmetal, 12), px, plinthTop + 0.012, pz, r);
        top = plinthTop + 0.012 + POD_POST_H;
        at(cyl(0.034, 0.022, GEN.armor, 20), px, top, pz, r); // turntable
        const flat = hexFlat(lowR);
        const a = new THREE.Vector3(Math.sin(th) * flat * 0.92, lowY + lowH * 0.72, Math.cos(th) * flat * 0.92);
        const b = new THREE.Vector3(px - Math.sin(th) * 0.016, top - 0.04, pz - Math.cos(th) * 0.016);
        r.add(joint(strut(a, b, 0.009, GEN.gunmetal)));
        top += 0.022;
      }
      // the spinning array bar
      const spin = at(new THREE.Group(), px, top, pz, r);
      at(cyl(0.01, 0.018, GEN.trim, 10), 0, 0, 0, spin);
      at(box(0.18, 0.042, 0.024, GEN.armor, 0.006), 0, 0.018, 0, spin);
      const slot = glowFor(this, col);
      for (const s of [-1, 1]) {
        joint(at(box(0.15, 0.014, 0.004, slot, 0.0015), 0, 0.032, s * 0.0125, spin));
        for (let k = 0; k < 5; k++) joint(at(box(0.003, 0.016, 0.005, GEN.rubber, 0.001), -0.06 + k * 0.03, 0.031, s * 0.0125, spin));
      }
      const yaw = new Spring((i * 2 * Math.PI) / 3);
      this.pods.push({ spin, slot, yaw, speed: SWEEP_SPEED, sweep: i * 2 });
    }

    /* ------------------------------------------------ strands + read streams */
    // one strand per target it reads; chunks of binary travel back along each from the packet into the eye
    const [t0, t1] = glyphTextures();
    const nStrands = apex ? 8 : T === 3 ? 3 : 1, nChunks = apex ? 10 : 8;
    const tg = new THREE.CylinderGeometry(0.0025, 0.0025, 1, 6); tg.translate(0, 0.5, 0);
    for (let s = 0; s < nStrands; s++) {
      const chunks: Chunk[] = [];
      for (let i = 0; i < nChunks; i++) {
        const glyphs: THREE.Sprite[] = [];
        for (let k = 0; k < 4; k++) {
          const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: Math.random() < 0.5 ? t0 : t1, color: col.clone().lerp(new THREE.Color('#ffffff'), 0.35), transparent: true, opacity: 0, depthWrite: false }));
          g.scale.setScalar(0.05);
          g.visible = false;
          g.renderOrder = 4;
          r.add(g);
          glyphs.push(g);
        }
        chunks.push({ glyphs, u: -1, len: 1 });
      }
      const trace = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.4), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
      trace.visible = false;
      r.add(trace);
      this.strands.push({ trace, chunks, target: null, at: new THREE.Vector3(), from: new THREE.Vector3(), cd: Math.random() * 0.1 });
    }
  }

  /** A group sitting on face k of a hex (flats at ±X) at height y, local +Z = the face's outward normal. */
  private face(rad: number, k: number, y: number, parent: THREE.Object3D): THREE.Group {
    const a = (60 * k + 30) * D, f = hexFlat(rad);
    const g = at(new THREE.Group(), Math.sin(a) * f, y, Math.cos(a) * f, parent);
    g.rotation.y = a;
    return g;
  }

  /** A thin machined rim along the top edges of a hex (flats at ±X) or an octagon (flat to the camera). */
  private rim(sides: 6 | 8, rad: number, yTop: number, mat: THREE.Material): void {
    const n = sides, ap = rad * Math.cos(Math.PI / n), len = 2 * rad * Math.sin(Math.PI / n);
    const off = n === 6 ? Math.PI / 6 : 0;
    for (let k = 0; k < n; k++) {
      const a = off + (k * 2 * Math.PI) / n;
      const m = joint(at(box(len * 0.98, 0.004, 0.009, mat, 0.0015), Math.sin(a) * (ap - 0.005), yTop - 0.001, Math.cos(a) * (ap - 0.005), this.root));
      m.rotation.y = a;
    }
  }

  /** Lit conduits up the two front-side edges of a hex stage. */
  private conduits(rad: number, y: number, h: number, mat: THREE.Material): void {
    for (const a of [60 * D, -60 * D]) joint(at(box(0.009, h - 0.02, 0.009, mat, 0.002), Math.sin(a) * (rad + 0.002), y + 0.01, Math.cos(a) * (rad + 0.002), this.root));
  }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const target = targets[0] ?? null;
    this.locks.length = 0;

    // which targets the strands hold: a strand keeps its target while it stays in range, free strands take new ones
    const S = this.strands;
    for (const st of S) if (st.target && !targets.includes(st.target)) this.drop(st);
    for (const tg of targets) {
      if (S.some((st) => st.target === tg)) continue;
      const free = S.find((st) => !st.target);
      if (!free) break;
      free.target = tg;
    }
    const held = S.filter((st) => st.target);

    let aligned = this.pods.length === 0;
    this.pods.forEach((p, i) => {
      // each radar bar spots one of the targets being read
      const tg = held.length ? held[i % held.length].target! : target;
      if (tg) {
        p.sweep += dt * 3;
        const want = this.yawTo(p.spin, tg) + Math.sin(p.sweep) * 0.25 * (1 - this.focus);
        p.spin.rotation.y = p.yaw.step(want, 380, 26, dt);
        if (Math.abs(wrap(want - p.yaw.x)) < 0.4) aligned = true;
      } else {
        // steady rotation; after a contact it eases back up to speed
        p.yaw.v += (p.speed - p.yaw.v) * Math.min(1, dt * 2.5);
        p.yaw.x += p.yaw.v * dt;
        p.spin.rotation.y = p.yaw.x;
      }
      p.slot.emissiveIntensity = 0.6 + this.alert * 2.4;
    });
    const locked = !!target && this.alert > 0.6 && aligned;
    this.focus += ((locked ? 1 : 0) - this.focus) * Math.min(1, dt * 4);

    // the lens breathes: slow when idle, quicker with a hostile near, steady when locked
    this.breath += dt * Math.PI * 2 * (0.3 + this.alert * 0.6);
    const b = (0.5 + 0.5 * Math.sin(this.breath)) * (1 - this.focus);
    this.lensMat.emissiveIntensity += b * 0.9;
    this.trimMat.emissiveIntensity += b * 0.35;
    // the eye: nervous glances when idle, wide with a hostile near, narrowed on its targets when locked
    const reads = locked ? held.map((st) => st.target!) : [];
    this.eye.update(dt, t, this.alert, this.focus, target, reads, 0.85 + 0.2 * this.alert + this.intake * 0.3 + b * 0.15);
    this.lensTip.position.copy(this.root.worldToLocal(this.eye.pupilWorld()));

    // halo: idles slow and wide; spins up and contracts when locked
    if (this.halo) {
      this.halo.rotation.y += dt * (0.5 + this.alert * 1.5 + this.focus * 1.5);
      this.halo.scale.setScalar(1 - this.focus * 0.18 + b * 0.02);
      this.halo.position.y = this.haloY + this.focus * 0.03;
      this.haloMats[0].opacity = 0.45 + this.alert * 0.35 + this.focus * 0.2;
      this.haloMats[1].opacity = 0.08 + this.alert * 0.12 + b * 0.04;
    }

    // read interval per strand: I-III read each target at the full rate; IV splits one total rate between them
    const interval = this.apex ? 0.12 * Math.max(1, held.length) : [0.42, 0.33, 0.26][this.tier - 1];
    const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const st of S) {
      if (!st.target) continue;
      if (!locked) { this.hide(st); continue; } // the strands appear the instant it locks and vanish when it drops
      st.at.copy(this.root.worldToLocal(st.target.clone()));
      // where it starts: the pupil (I-III), or the point on the iris rim facing its target (IV, the strands radiate)
      st.from.copy(this.apex ? this.root.worldToLocal(this.eye.rimWorld(st.target)) : this.lensTip.position);
      const d = tmp.copy(st.at).sub(st.from);
      st.trace.visible = true;
      st.trace.position.copy(st.from);
      st.trace.scale.set(1, d.length(), 1);
      st.trace.quaternion.setFromUnitVectors(up, d.normalize());
      this.locks.push(st.target);
      // each read: the layer is stripped at the packet now, and a chunk of it starts back up the strand
      st.cd -= dt;
      if (st.cd <= 0) {
        st.cd += interval;
        if (st.cd < 0) st.cd = interval;
        this.onFire?.({ from: this.root.localToWorld(st.from.clone()), to: st.target.clone(), kind: 'field', color: ROLE.dmg, tier: this.tier });
        const free = st.chunks.find((c) => c.u < 0);
        if (free) { free.u = 0; free.len = Math.max(0.3, st.at.distanceTo(st.from)); }
      }
      for (const c of st.chunks) {
        if (c.u < 0) continue;
        c.u += (dt * 1.4) / c.len;
        c.glyphs.forEach((g, k) => {
          const u = c.u - k * (0.075 / c.len); // a short train of digits
          g.visible = u > 0 && u < 1;
          if (!g.visible) return;
          g.position.lerpVectors(st.at, st.from, u).y += 0.012; // rides the strand as the packet moves
          (g.material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI) * 0.9;
        });
        if (c.u - 3 * (0.075 / c.len) >= 1) { c.u = -1; c.glyphs.forEach((g) => (g.visible = false)); this.intake = Math.min(1, this.intake + (this.apex ? 0.12 : 0.22)); this.dataIn(st.target!); }
      }
    }
    // the processor: each read runs down the conduit as a pulse, then lights the cards one after another
    const tmpP = new THREE.Vector3();
    for (const pl of this.pulses) {
      if (pl.u < 0) continue;
      pl.u += (dt * 0.9) / this.pathLen;
      if (pl.u >= 1) { pl.u = -1; pl.mesh.visible = false; this.sweep = 0; continue; }
      this.along(pl.u * this.pathLen, tmpP);
      pl.mesh.position.copy(tmpP);
      (pl.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.sin(pl.u * Math.PI) * 2);
    }
    if (this.sweep >= 0) {
      const prev = this.sweep;
      this.sweep += dt / 0.07;
      this.cards.forEach((c, i) => { if (prev <= i && this.sweep > i) c.v = 1; });
      if (this.sweep > this.cards.length) this.sweep = -1;
    }
    for (const c of this.cards) { c.v = Math.max(0, c.v - dt * 1.6); c.mat.emissiveIntensity = (c.idle ?? 0.25) + c.v * 2.4 + this.alert * 0.2; }
    // the fan idles slowly and spins up with the load
    const fanWant = 2.5 + this.alert * 4 + this.intake * 22;
    this.fanSpeed += (fanWant - this.fanSpeed) * Math.min(1, dt * 1.5);
    this.fan.rotation.z -= this.fanSpeed * dt;

    // the eye takes the streams in: a glow that builds and settles, not a flash per read
    this.intake = Math.max(0, this.intake - dt * 0.9);
    this.lensMat.emissiveIntensity += this.intake * 0.8;
  }

  /** A read has landed in the eye (from this target): by default it goes straight down the conduit. */
  protected dataIn(_from: THREE.Vector3): void { this.sendDown(); }
  /** Send a read down the conduit to the card bay. */
  protected sendDown(): void {
    const p = this.pulses.find((q) => q.u < 0);
    if (p) { p.u = 0; p.mesh.visible = true; }
  }
  /** The point at distance d along the conduit path. */
  private along(d: number, out: THREE.Vector3): THREE.Vector3 {
    for (let i = 1; i < this.path.length; i++) {
      const a = this.path[i - 1], b = this.path[i], l = a.distanceTo(b);
      if (d <= l || i === this.path.length - 1) return out.lerpVectors(a, b, Math.min(1, d / l));
      d -= l;
    }
    return out.copy(this.path[0]);
  }

  /** The strand and its data vanish at once (it keeps its target). */
  private hide(st: Strand): void {
    st.trace.visible = false;
    for (const c of st.chunks) { c.u = -1; c.glyphs.forEach((g) => (g.visible = false)); }
  }
  /** The target left: the strand lets go. */
  private drop(st: Strand): void { this.hide(st); st.target = null; }
}

let glyphTex: [THREE.Texture, THREE.Texture] | null = null;
/** "0" and "1" glyph textures for the binary stream. */
function glyphTextures(): [THREE.Texture, THREE.Texture] {
  if (glyphTex) return glyphTex;
  const make = (ch: string) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.font = 'bold 112px ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false; // mipmaps blur small glyphs into blobs
    t.minFilter = THREE.LinearFilter;
    return t;
  };
  glyphTex = [make('0'), make('1')];
  return glyphTex;
}

/** A radar slot material that the pod drives itself (not blended by the tower's alert). */
function glowFor(_t: Inspector, col: THREE.Color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: col.clone(), emissiveIntensity: 0.6, metalness: 0, roughness: 0.4 });
}
