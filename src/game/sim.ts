/**
 * The simulation. No DOM. Fixed step (DT), deterministic for a given seed and
 * command sequence. The UI calls commands (place, sell, upgrade, startWave)
 * between steps; the renderer reads state and drains `events`.
 */
import { Rng } from '@engine/index';
import { Board, CORE, DX, DY, SPAWN, BLOCK, CAP } from './board';
import { MALWARE, TOWERS, statsFor } from './data';
import type { LevelData, MalwareDef, MalwareKind, Targeting, TowerDef, TowerKind, TowerStats } from './types';

export const DT = 1 / 60;
/** Fraction of the spend returned on sell once a wave has run since placing. */
export const SELL_RATE = 0.7;
/** Core integrity one repair restores, and its price (each one costs more). */
export const REPAIR_AMOUNT = 3;
const REPAIR_COST = 40, REPAIR_GROWTH = 1.6;
/** A disguised Trojan activates once this much of its route is left. */
const ACTIVATE_AT = 0.52;
/** Seconds of an Inspector's reading it takes to see through a disguise. */
const SCAN_TIME = 0.9;
/** Gap between lanes on the route, in cells. */
const LANE = 0.15;
/** Seconds between a Cluster's salvos, and between cells landing within one (a walking barrage). */
const SALVO_GAP = 0.65, WALK = 0.07;
/** Hive's mines: how long they stay armed, and how many one Hive keeps out. */
const MINE_LIFE = 6, MINE_CAP = 12;

export interface Malware {
  id: number;
  kind: MalwareKind;
  def: MalwareDef;
  /** Position on the route (cell units). The drawn/hit position adds ox, oy. */
  x: number;
  y: number;
  ox: number;
  oy: number;
  /** Cell it last stood on and cell it's heading to. */
  from: number;
  to: number;
  dir: number;
  hp: number;
  maxHp: number;
  reward: number;
  wave: number;
  /** Offset from the route's center line, signed to its left/right (cells). Friendlies and Trojans keep the center. */
  lane: number;
  slow: number;
  amp: number;
  alive: boolean;
  flash: number;
  age: number;
  /** Legitimate traffic: never targeted, never hurt. */
  friendly: boolean;
  /** A Trojan still passing for a friendly packet. */
  disguised: boolean;
  /** Seconds an Inspector has read it while disguised. */
  scan: number;
  /** Route length when it came in. */
  start: number;
  /** Port it came in on. */
  port: number;
  /** Seconds spent inside a Deadlock's field (drains outside). */
  grind: number;
  /** Friendlies: seconds left before the request times out, and how many it had. */
  ttl: number;
  ttl0: number;
}

export interface Tower {
  id: number;
  kind: TowerKind;
  def: TowerDef;
  cx: number;
  cy: number;
  cell: number;
  /** Bought upgrade ids, in order. */
  path: string[];
  stats: TowerStats;
  cd: number;
  /** Turret heading in radians (Sandbox line). It has to turn onto its target before it can fire. */
  angle: number;
  /** The turret is on its target. */
  aligned: boolean;
  idle: number;
  targeting: Targeting;
  /** The player told it to deal with this one first. */
  focus: Malware | null;
  /** What it's working on now: an Inspector's reads, a Sandbox's target. */
  reading: Malware[];
  /** Salvos still to fire from the current load, and the wait until the next one. */
  volley: number;
  volleyT: number;
  /** Bits put in so far (build + upgrades). */
  spent: number;
  /** Placed during the current build phase: sells for a full refund. */
  fresh: boolean;
  kills: number;
  dealt: number;
  /** Sim time it was placed (drives the integration animation). */
  born: number;
  /** Sim time of its last shot (recoil, muzzle flash). */
  fired: number;
}

/** A sandbox cell in flight. */
export interface Shell {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  T: number;
  dmg: number;
  splash: number;
  from: Tower;
  /** Cluster cells are small; Hive's arm as mines when they land on nothing. */
  small: boolean;
  mine: boolean;
  /** Which of the salvo's cells this is, and how many there are. */
  k: number;
  n: number;
}

/** A Remote shot on its way: it seals round its target wherever that is. */
export interface Rail { t: number; target: Malware; x: number; y: number; from: Tower }

/** A Hive cell armed over the route. */
export interface Mine { id: number; x: number; y: number; r: number; dmg: number; life: number; age: number; from: Tower }

/** What sealed: a lobbed cell, a small Cluster cell, a mine, a Remote cell round one target, or Breach's rupture. */
export type SealKind = 'cell' | 'small' | 'mine' | 'rail' | 'rupture';

export type SimEvent =
  | { type: 'place'; tower: Tower }
  | { type: 'sell'; tower: Tower; refund: number }
  | { type: 'upgrade'; tower: Tower; id: string }
  /** `to`: where the shot is going (Sandbox line). `salvo`: 0 for the first of a load. */
  | { type: 'fire'; tower: Tower; x: number; y: number; salvo: number }
  | { type: 'read'; tower: Tower; m: Malware }
  | { type: 'seal'; x: number; y: number; r: number; kind: SealKind; tower: Tower; caught: number; m: Malware | null }
  | { type: 'mine'; mine: Mine; on: boolean }
  | { type: 'expose'; m: Malware; by: Tower | null }
  | { type: 'deliver'; m: Malware; bits: number }
  | { type: 'timeout'; m: Malware }
  | { type: 'repair'; amount: number; cost: number }
  | { type: 'hit'; m: Malware; dmg: number }
  | { type: 'kill'; m: Malware }
  | { type: 'burst'; m: Malware }
  | { type: 'leak'; m: Malware; stole: number }
  | { type: 'spawn'; port: number }
  | { type: 'waveStart'; wave: number; early: number }
  | { type: 'waveClear'; wave: number; bonus: number }
  | { type: 'route' }
  | { type: 'end'; result: 'win' | 'lose' };

export interface PlacementCheck {
  ok: boolean;
  /** The layout is legal (it may still be unaffordable). */
  legal: boolean;
  reason: string;
  cost: number;
  /** Routes malware would take after this placement (legal placements only). */
  routes: number[][] | null;
  /** Change in total route length, in cells. */
  delta: number;
}

interface Queued {
  t: number;
  kind: MalwareKind;
  port: number;
  hp: number;
  wave: number;
}

export class Sim {
  readonly level: LevelData;
  readonly board: Board;
  readonly rng: Rng;
  time = 0;
  bits: number;
  integrity: number;
  readonly maxIntegrity: number;
  readonly towers: Tower[] = [];
  malware: Malware[] = [];
  rails: Rail[] = [];
  mines: Mine[] = [];
  shells: Shell[] = [];
  events: SimEvent[] = [];
  /** Waves started so far. The next wave to start is waves[waveIndex]. */
  waveIndex = 0;
  readonly waveCount: number;
  result: 'win' | 'lose' | null = null;
  /** Current routes, one per spawn port. */
  routes: number[][] = [];
  /** Bumped every time the grid changes. */
  gridVersion = 0;
  /** Totals for the end screen. */
  kills = 0;
  leaked = 0;
  stolen = 0;
  earned = 0;
  delivered = 0;
  timedOut = 0;
  repairs = 0;
  /** What last broke through, and where it came in (the defeat screen's breach vector). */
  lastLeak: { kind: MalwareKind; port: number } | null = null;

  private queue: Queued[] = [];
  private qHead = 0;
  private waveAlive: number[];
  private wavePending: number[];
  private nextId = 1;
  private scratch: Int32Array;
  private hostiles = 0;
  /** Seconds a friendly packet gets, per port. */
  private ttl: number[];

  constructor(level: LevelData, seed = 1) {
    this.level = level;
    this.board = new Board(level.grid, level.paths);
    this.rng = new Rng(seed);
    this.bits = level.startBits;
    this.integrity = level.integrity;
    this.maxIntegrity = level.integrity;
    this.waveCount = level.waves.length;
    this.waveAlive = new Array(this.waveCount).fill(0);
    this.wavePending = new Array(this.waveCount).fill(0);
    this.scratch = new Int32Array(this.board.n);
    this.refreshRoutes();
    this.ttl = this.routes.map((r) => ((r.length - 1) / MALWARE.packet.speed) * (level.latency ?? 2));
  }

  /* ---------------------------------------------------------------- queries */

  get buildPhase(): boolean {
    return this.qHead >= this.queue.length && this.hostiles === 0;
  }

  /** Spawning for every started wave is done. */
  get spawnsDone(): boolean { return this.qHead >= this.queue.length; }

  /** Fraction of queued spawns still to come (0 when nothing is queued). */
  spawnProgress(): number {
    const total = this.queue.length;
    return total ? (total - this.qHead) / total : 0;
  }

  canStartWave(): boolean {
    return !this.result && this.waveIndex < this.waveCount && this.spawnsDone;
  }

  /** Bonus for calling the next wave while malware is still on the board. */
  earlyBonus(): number {
    return this.hostiles > 0 ? 5 + (this.waveIndex + 1) : 0;
  }

  /** Restoring the Core between waves gets pricier each time. */
  repairCost(): number { return Math.round((REPAIR_COST * REPAIR_GROWTH ** this.repairs) / 5) * 5; }
  canRepair(): boolean { return !this.result && this.buildPhase && this.integrity < this.maxIntegrity; }

  /** Whether towers can see it as a target: friendlies never, disguised Trojans only once exposed. */
  hostile(m: Malware): boolean { return m.alive && !m.friendly && !m.disguised; }

  clearBonus(wave: number): number { return 10 + 2 * (wave + 1); }

  waveHp(kind: MalwareKind, wave: number, mul = 1): number {
    return Math.round(MALWARE[kind].hp * (1 + this.level.hpGrowth * wave) * mul);
  }

  /** Total route length over all ports. */
  routeLength(routes = this.routes): number {
    let n = 0;
    for (const r of routes) n += r.length;
    return n;
  }

  towerAtCell(cx: number, cy: number): Tower | null {
    if (!this.board.inBounds(cx, cy)) return null;
    const k = this.board.towerAt[this.board.idx(cx, cy)];
    return k >= 0 ? this.towers[k] : null;
  }

  sellValue(t: Tower): number { return t.fresh ? t.spent : Math.floor(t.spent * SELL_RATE); }

  /** Upgrades the tower can buy next (siblings of a fork exclude each other). */
  nextUpgrades(t: Tower) {
    const last = t.path.length ? t.path[t.path.length - 1] : null;
    return t.def.upgrades.filter((u) => u.parent === last);
  }

  private malwareOnCell(i: number): boolean {
    for (const m of this.malware) if (m.from === i || m.to === i) return true;
    return false;
  }


  /** Whether `kind` can go at (cx, cy), and what the routes would become. */
  checkPlacement(kind: TowerKind, cx: number, cy: number): PlacementCheck {
    const cost = TOWERS[kind].cost;
    const bad = (reason: string): PlacementCheck => ({ ok: false, legal: false, reason, cost, routes: null, delta: 0 });
    const b = this.board;
    if (!b.inBounds(cx, cy)) return bad('Off the grid');
    const i = b.idx(cx, cy);
    const t = b.terrain[i];
    if (t === CORE) return bad('That\'s the Core');
    if (t === SPAWN) return bad('Spawn port');
    if (t === BLOCK || t === CAP) return bad('Infrastructure in the way');
    if (b.towerAt[i] >= 0) return bad('Occupied');
    if (b.fixed) {
      if (b.isRoute(i)) return bad('On the route');
      const ok = cost <= this.bits;
      return { ok, legal: true, reason: ok ? '' : `Need ${cost - this.bits} more bits`, cost, routes: this.routes, delta: 0 };
    }
    if (this.malwareOnCell(i)) return bad('Traffic in the way');
    b.computeDist(this.scratch, i);
    if (!b.allSpawnsReach(this.scratch)) return bad('Blocks the only route');
    for (const m of this.malware) {
      if (this.scratch[m.to] < 0 || this.scratch[m.from] < 0) return bad('Would trap traffic');
    }
    const routes = b.spawns.map((_, s) => b.route(s, this.scratch));
    const delta = this.routeLength(routes) - this.routeLength();
    if (cost > this.bits) {
      return { ok: false, legal: true, reason: `Need ${cost - this.bits} more bits`, cost, routes, delta };
    }
    return { ok: true, legal: true, reason: '', cost, routes, delta };
  }

  /* --------------------------------------------------------------- commands */

  place(kind: TowerKind, cx: number, cy: number): Tower | null {
    if (this.result) return null;
    const c = this.checkPlacement(kind, cx, cy);
    if (!c.ok) return null;
    const def = TOWERS[kind];
    const cell = this.board.idx(cx, cy);
    const t: Tower = {
      id: this.nextId++, kind, def, cx, cy, cell, path: [], stats: statsFor(kind, []),
      cd: def.base.splash ? 1.2 : 0.15, angle: Math.PI / 2, aligned: false, idle: 0, targeting: 'first', focus: null, reading: [], volley: 0, volleyT: 0, spent: def.cost, fresh: this.buildPhase,
      kills: 0, dealt: 0, born: this.time, fired: -10,
    };
    this.bits -= def.cost;
    this.towers.push(t);
    this.board.towerAt[cell] = this.towers.length - 1;
    this.gridChanged();
    this.events.push({ type: 'place', tower: t });
    return t;
  }

  sell(t: Tower): number {
    const k = this.towers.indexOf(t);
    if (k < 0 || this.result) return 0;
    const refund = this.sellValue(t);
    this.bits += refund;
    this.towers.splice(k, 1);
    this.board.towerAt.fill(-1);
    this.towers.forEach((tw, j) => { this.board.towerAt[tw.cell] = j; });
    this.gridChanged();
    this.events.push({ type: 'sell', tower: t, refund });
    return refund;
  }

  upgrade(t: Tower, id: string): boolean {
    if (this.result) return false;
    const u = this.nextUpgrades(t).find((x) => x.id === id);
    if (!u || u.cost > this.bits) return false;
    this.bits -= u.cost;
    t.spent += u.cost;
    t.path.push(id);
    t.stats = statsFor(t.kind, t.path);
    this.events.push({ type: 'upgrade', tower: t, id });
    return true;
  }

  setTargeting(t: Tower, mode: Targeting): void { t.targeting = mode; }

  /** Points a tower at one packet until it dies or leaves range. Returns false when it's out of reach. */
  setFocus(t: Tower, m: Malware | null): boolean {
    if (m && (!m.alive || !t.def.targets || !this.inReach(t, m))) return false;
    t.focus = m;
    return true;
  }

  repair(): boolean {
    const cost = this.repairCost();
    if (!this.canRepair() || cost > this.bits) return false;
    this.bits -= cost;
    this.repairs++;
    const amount = Math.min(REPAIR_AMOUNT, this.maxIntegrity - this.integrity);
    this.integrity += amount;
    this.events.push({ type: 'repair', amount, cost });
    return true;
  }

  startWave(): boolean {
    if (!this.canStartWave()) return false;
    const w = this.waveIndex;
    const early = this.earlyBonus();
    if (early) { this.bits += early; this.earned += early; }
    const def = this.level.waves[w];
    const ports = this.board.spawns.length;
    let alt = 0;
    const entries: Queued[] = [];
    for (const g of def.groups) {
      for (let k = 0; k < g.count; k++) {
        const port = g.spawn !== undefined ? Math.min(g.spawn, ports - 1) : alt++ % ports;
        entries.push({ t: this.time + (g.at ?? 0) + k * g.every, kind: g.type, port, hp: this.waveHp(g.type, w, g.hp ?? 1), wave: w });
      }
    }
    // Legitimate traffic, spread over the wave.
    const span = Math.max(4, ...entries.map((e) => e.t - this.time)), F = def.friendly ?? 0;
    for (let k = 0; k < F; k++) entries.push({ t: this.time + ((k + 0.5) / F) * span, kind: 'packet', port: (k + w) % ports, hp: 1, wave: w });
    entries.sort((a, b) => a.t - b.t);
    // Drop finished entries so the queue doesn't grow forever.
    this.queue = this.queue.slice(this.qHead).concat(entries);
    this.qHead = 0;
    this.wavePending[w] = entries.length;
    for (const t of this.towers) t.fresh = false;
    this.waveIndex++;
    this.events.push({ type: 'waveStart', wave: w, early });
    return true;
  }

  /* ------------------------------------------------------------------- step */

  step(): void {
    if (this.result) return;
    this.time += DT;
    this.spawnDue();
    this.applyFields();
    this.moveMalware();
    if (this.result) return;
    this.towersAct();
    this.moveShells();
    this.moveRails();
    this.stepMines();
    this.sweep();
    this.checkEnd();
  }

  private gridChanged(): void {
    const b = this.board;
    if (b.fixed) { this.gridVersion++; return; }
    b.computeDist(b.dist);
    // Malware between two cells turns around if the new route runs back the way it came.
    for (const m of this.malware) {
      if (b.dist[m.from] >= 0 && b.dist[m.from] < b.dist[m.to]) {
        const f = m.from;
        m.from = m.to;
        m.to = f;
        m.dir = 3 - m.dir;
      }
    }
    this.gridVersion++;
    this.refreshRoutes();
    this.events.push({ type: 'route' });
  }

  private refreshRoutes(): void {
    this.routes = this.board.spawns.map((_, s) => this.board.route(s));
  }

  private spawnDue(): void {
    while (this.qHead < this.queue.length && this.queue[this.qHead].t <= this.time) {
      const q = this.queue[this.qHead++];
      this.wavePending[q.wave]--;
      const cell = this.board.spawns[q.port];
      const m = this.spawnMalware(q.kind, cell, this.board.spawnDir(cell), q.hp, MALWARE[q.kind].reward, q.wave, null);
      m.ttl = m.ttl0 = this.ttl[q.port];
      m.port = q.port;
      this.events.push({ type: 'spawn', port: q.port });
    }
  }

  private spawnMalware(kind: MalwareKind, cell: number, dir: number, hp: number, reward: number, wave: number, at: Malware | null): Malware {
    const def = MALWARE[kind];
    const b = this.board;
    const lane = kind === 'trojan' || kind === 'packet' ? 0 : (Math.floor(this.rng.range(0, 3)) - 1) * LANE;
    const m: Malware = {
      id: this.nextId++, kind, def,
      x: b.cx(cell) + 0.5, y: b.cy(cell) + 0.5,
      ox: -DY[dir] * lane, oy: DX[dir] * lane, lane,
      from: cell, to: cell, dir, hp, maxHp: hp, reward, wave,
      slow: 0, amp: 1, alive: true, flash: 0, age: 0,
      friendly: kind === 'packet', disguised: kind === 'trojan', scan: 0, start: b.left(cell, dir), port: at ? at.port : 0, grind: 0, ttl: 0, ttl0: 1,
    };
    if (at) {
      // Burst children inherit the parent's spot on the route.
      m.x = at.x; m.y = at.y; m.from = at.from; m.to = at.to; m.dir = at.dir;
      const along = this.rng.range(-0.35, 0.2);
      m.x -= DX[at.dir] * along;
      m.y -= DY[at.dir] * along;
    } else {
      const nx = b.next(cell, dir);
      if (nx >= 0) { m.to = nx; m.dir = b.dirOf(cell, nx); }
    }
    this.malware.push(m);
    if (!m.friendly) { this.waveAlive[wave]++; this.hostiles++; }
    return m;
  }

  private applyFields(): void {
    const fields = this.towers.filter((t) => t.stats.slow > 0);
    for (const m of this.malware) {
      m.slow = 0;
      m.amp = 1;
      let grind = 0;
      const px = m.x + m.ox, py = m.y + m.oy;
      for (const t of fields) {
        const dx = px - (t.cx + 0.5), dy = py - (t.cy + 0.5);
        const r = t.stats.range + m.def.radius;
        if (dx * dx + dy * dy <= r * r) {
          if (t.stats.slow > m.slow) m.slow = t.stats.slow;
          if (t.stats.amp > m.amp) m.amp = t.stats.amp;
          if (t.stats.grind > grind) grind = t.stats.grind;
        }
      }
      // Grind: toward a crawl the longer it stays, never a stop.
      m.grind = grind ? m.grind + DT : Math.max(0, m.grind - DT * 2);
      if (grind) m.slow = Math.max(m.slow, m.slow + (grind - m.slow) * (1 - Math.exp(-m.grind / 3)));
    }
  }

  private moveMalware(): void {
    const b = this.board;
    for (const m of this.malware) {
      if (!m.alive) continue;
      m.age += DT;
      if (m.flash > 0) m.flash = Math.max(0, m.flash - DT * 6);
      let move = this.speedOf(m) * DT;
      const ease = Math.min(1, move * 6);
      m.ox += (-DY[m.dir] * m.lane - m.ox) * ease;
      m.oy += (DX[m.dir] * m.lane - m.oy) * ease;
      if (m.friendly && (m.ttl -= DT) <= 0) {
        m.alive = false;
        this.timedOut++;
        this.events.push({ type: 'timeout', m });
        continue;
      }
      if (m.disguised && this.remaining(m) <= m.start * ACTIVATE_AT) this.expose(m, null);
      for (let guard = 0; move > 1e-9 && guard < 8; guard++) {
        const tx = b.cx(m.to) + 0.5, ty = b.cy(m.to) + 0.5;
        const dx = tx - m.x, dy = ty - m.y;
        const d = Math.abs(dx) + Math.abs(dy);
        if (d > move) {
          m.x += (dx / d) * move;
          m.y += (dy / d) * move;
          break;
        }
        m.x = tx;
        m.y = ty;
        move -= d;
        m.from = m.to;
        if (b.terrain[m.to] === CORE) { if (m.friendly) this.deliver(m); else this.leak(m); break; }
        const nx = b.next(m.to, m.dir);
        if (nx < 0) break;
        m.dir = b.dirOf(m.to, nx);
        m.to = nx;
      }
      if (this.result) return;
    }
  }

  /** A disguised Trojan moves like the packet it's pretending to be. */
  private speedOf(m: Malware): number { return (m.disguised ? MALWARE.packet.speed : m.def.speed) * (1 - m.slow); }

  /** Forces a Trojan into its real form: every tower can see it from here on. */
  private expose(m: Malware, by: Tower | null): void {
    if (!m.disguised) return;
    m.disguised = false;
    this.events.push({ type: 'expose', m, by });
  }

  private deliver(m: Malware): void {
    m.alive = false;
    this.delivered++;
    this.bits += m.reward;
    this.earned += m.reward;
    this.events.push({ type: 'deliver', m, bits: m.reward });
  }

  private leak(m: Malware): void {
    m.alive = false;
    this.waveAlive[m.wave]--;
    this.hostiles--;
    this.leaked++;
    this.lastLeak = { kind: m.kind, port: m.port };
    this.integrity = Math.max(0, this.integrity - m.def.leak);
    const stole = Math.min(this.bits, m.def.steal);
    this.bits -= stole;
    this.stolen += stole;
    this.events.push({ type: 'leak', m, stole });
    if (this.integrity <= 0) {
      this.result = 'lose';
      this.events.push({ type: 'end', result: 'lose' });
    }
  }

  /** Cells (manhattan) left before the Core. Lower = further along. */
  remaining(m: Malware): number {
    const b = this.board;
    const tx = b.cx(m.to) + 0.5, ty = b.cy(m.to) + 0.5;
    return b.left(m.to, m.dir) + Math.abs(tx - m.x) + Math.abs(ty - m.y);
  }

  /** Where `m` will be after `t` seconds at its current speed, following its route. */
  predict(m: Malware, t: number): [number, number] {
    const b = this.board;
    let x = m.x, y = m.y, to = m.to, dir = m.dir;
    let move = this.speedOf(m) * t;
    for (let guard = 0; move > 1e-9 && guard < 32; guard++) {
      const tx = b.cx(to) + 0.5, ty = b.cy(to) + 0.5;
      const dx = tx - x, dy = ty - y;
      const d = Math.abs(dx) + Math.abs(dy);
      if (d > move) { x += (dx / d) * move; y += (dy / d) * move; break; }
      x = tx; y = ty; move -= d;
      if (b.terrain[to] === CORE) break;
      const nx = b.next(to, dir);
      if (nx < 0) break;
      dir = b.dirOf(to, nx);
      to = nx;
    }
    return [x - DY[dir] * m.lane, y + DX[dir] * m.lane];
  }

  /**
   * `n` points strung along the route, `gap` cells apart, centered on where `m` will be in `t` seconds.
   * Follows its own route, also where that crosses itself.
   */
  private lineAlong(m: Malware, t: number, n: number, gap: number): [number, number][] {
    const b = this.board;
    const [px, py] = this.predict(m, t);
    const cell = b.idx(Math.min(b.cols - 1, Math.max(0, Math.floor(px))), Math.min(b.rows - 1, Math.max(0, Math.floor(py))));
    const own = this.routes[m.port], r = own?.includes(cell) ? own : this.routes.find((q) => q.includes(cell));
    if (!r) { // off the current routes (they just changed): a straight line
      return Array.from({ length: n }, (_, k) => [px + DX[m.dir] * (k - (n - 1) / 2) * gap, py + DY[m.dir] * (k - (n - 1) / 2) * gap]);
    }
    // a crossing is on the route twice: take the pass it will be on
    const want = r.length - 1 - (this.remaining(m) - this.speedOf(m) * t);
    let i = r.indexOf(cell);
    r.forEach((c, k) => { if (c === cell && Math.abs(k - want) < Math.abs(i - want)) i = k; });
    const at = (s: number): [number, number] => {
      const q = Math.min(r.length - 1, Math.max(0, i + s)), a = Math.floor(q), c = Math.min(r.length - 1, a + 1), f = q - a;
      return [b.cx(r[a]) + 0.5 + (b.cx(r[c]) - b.cx(r[a])) * f, b.cy(r[a]) + 0.5 + (b.cy(r[c]) - b.cy(r[a])) * f];
    };
    // where along that cell it will be
    const j = Math.min(r.length - 1, i + 1), dx = b.cx(r[j]) - b.cx(cell), dy = b.cy(r[j]) - b.cy(cell);
    const f = (px - b.cx(cell) - 0.5) * dx + (py - b.cy(cell) - 0.5) * dy;
    return Array.from({ length: n }, (_, k) => at(f + (k - (n - 1) / 2) * gap));
  }

  /** One rule for every tower: if any part of its body is inside the drawn range (and outside a dead zone), it's in reach. */
  inReach(t: Tower, m: Malware): boolean {
    const dx = m.x + m.ox - (t.cx + 0.5), dy = m.y + m.oy - (t.cy + 0.5), d2 = dx * dx + dy * dy;
    const rr = t.stats.range + m.def.radius;
    return d2 <= rr * rr && d2 >= Math.max(0, t.stats.minRange - m.def.radius) ** 2;
  }

  /** Everything `ok` in reach, best first by the tower's targeting. */
  private inRange(t: Tower, ok: (m: Malware) => boolean): Malware[] {
    const cx = t.cx + 0.5, cy = t.cy + 0.5;
    const out: { m: Malware; s: number }[] = [];
    for (const m of this.malware) {
      if (!m.alive || !ok(m) || !this.inReach(t, m)) continue;
      let s: number;
      switch (t.targeting) {
        case 'first': s = this.remaining(m); break;
        case 'last': s = -this.remaining(m); break;
        case 'strong': s = this.remaining(m) - m.hp * 1000; break;
        default: s = (m.x + m.ox - cx) ** 2 + (m.y + m.oy - cy) ** 2;
      }
      out.push({ m, s });
    }
    return out.sort((a, b) => a.s - b.s).map((o) => o.m);
  }

  private towersAct(): void {
    for (const t of this.towers) {
      if (t.focus && (!t.focus.alive || !this.inReach(t, t.focus))) t.focus = null;
      if (t.kind === 'inspector') this.inspect(t);
      else if (t.kind === 'sandbox') this.sandbox(t);
    }
  }

  /**
   * Inspector: it reads, it doesn't shoot. Each read strips its target there and then. With nothing hostile in range
   * it reads the normal traffic, which harms nothing friendly and sees through a Trojan's disguise after a moment.
   */
  private inspect(t: Tower): void {
    const s = t.stats;
    t.cd -= DT;
    if (s.allSeeing) for (const m of this.malware) if (m.disguised && m.alive && this.inReach(t, m)) this.expose(m, t);
    let list = this.inRange(t, (m) => this.hostile(m));
    if (!list.length) list = this.inRange(t, () => true); // quiet: read the traffic that looks normal
    if (t.focus) list = [t.focus, ...list.filter((m) => m !== t.focus)];
    t.reading = list.slice(0, s.targets);
    if (t.cd > 0 || !t.reading.length) { if (t.cd < 0) t.cd = 0; return; }
    t.cd += 1 / s.rate;
    t.fired = this.time;
    const share = s.allSeeing ? 1 / t.reading.length : 1; // one total rate, split
    for (const m of t.reading) {
      if (m.friendly) continue;
      if (m.disguised) {
        m.scan += 1 / s.rate;
        if (m.scan >= SCAN_TIME) this.expose(m, t);
        continue;
      }
      this.events.push({ type: 'read', tower: t, m });
      this.damage(m, s.damage * share, t);
    }
  }

  /** The Sandbox line: it loads and charges while its turret comes round, and fires the moment both are done. */
  private sandbox(t: Tower): void {
    const s = t.stats;
    t.cd = Math.max(0, t.cd - DT);
    if (t.volley > 0) t.volleyT -= DT;
    // It takes the best target for its setting, also when something passes the one it was on. A lead has to be clear, so
    // two side by side don't swing the turret back and forth, and a load that has started firing finishes on its target.
    let m: Malware | null = t.reading[0] ?? null;
    if (m && (!this.hostile(m) || !this.inReach(t, m))) m = null;
    if (t.focus && !t.focus.friendly) m = t.focus;
    else if (!m || t.volley === 0) {
      const best = this.inRange(t, (q) => this.hostile(q))[0] ?? null, ordered = t.targeting === 'first' || t.targeting === 'last';
      if (!m || !best || t.cd > 0.4 || (ordered && Math.abs(this.remaining(best) - this.remaining(m)) > 0.2)) m = best;
    }
    t.reading = m ? [m] : [];
    const cx = t.cx + 0.5, cy = t.cy + 0.5;
    if (!m) {
      t.aligned = false;
      t.idle += DT;
      if (t.idle > 1.5) t.angle += clampStep(wrapAngle(Math.PI / 2 - t.angle), s.turn * 0.4 * DT); // back to neutral
      if (t.volley > 0 && t.volleyT <= 0) { t.volley = 0; t.cd = 1 / s.rate; }
      return;
    }
    t.idle = 0;
    // aim where it will be: when the shot lands, plus the time the turret still needs to come round
    const lead = s.flight + Math.min(0.5, Math.abs(wrapAngle(Math.atan2(m.y - cy, m.x - cx) - t.angle)) / s.turn);
    const [ax, ay] = this.predict(m, lead);
    const diff = wrapAngle(Math.atan2(ay - cy, ax - cx) - t.angle);
    t.angle += clampStep(diff, s.turn * DT);
    t.aligned = Math.abs(diff) < 0.1;
    if (!t.aligned) return;
    if (t.volley > 0) { if (t.volleyT > 0) return; } else if (t.cd > 0) return;
    if (t.volley === 0) { t.volley = s.salvos; t.cd = 1 / s.rate; }
    t.volley--;
    t.volleyT = SALVO_GAP;
    this.fire(t, m, s.salvos - 1 - t.volley);
  }

  private fire(t: Tower, m: Malware, salvo: number): void {
    const s = t.stats, cx = t.cx + 0.5, cy = t.cy + 0.5;
    t.fired = this.time;
    const [px, py] = this.predict(m, s.flight);
    if (s.rail) this.rails.push({ t: s.flight, target: m, x: px, y: py, from: t });
    else {
      const pts = s.cells ? this.lineAlong(m, s.flight, s.cells, s.mines ? 0.62 : 0.55) : [[px, py] as [number, number]];
      pts.forEach(([x, y], k) => this.shells.push({
        x0: cx, y0: cy, x1: x, y1: y, t: 0, T: s.flight + (s.cells ? k * WALK : 0),
        dmg: s.damage, splash: s.splash, from: t, small: s.cells > 0, mine: s.mines, k, n: pts.length,
      }));
    }
    this.events.push({ type: 'fire', tower: t, x: px, y: py, salvo });
  }

  private damage(m: Malware, dmg: number, from: Tower): void {
    if (!m.alive || m.friendly) return;
    this.expose(m, from); // a sandbox runs the code: a disguise doesn't survive it
    const d = dmg * m.amp;
    m.hp -= d;
    m.flash = 1;
    from.dealt += Math.min(d, m.hp + d);
    this.events.push({ type: 'hit', m, dmg: d });
    if (m.hp <= 0) this.kill(m, from);
  }

  private kill(m: Malware, from: Tower): void {
    m.alive = false;
    this.waveAlive[m.wave]--;
    this.hostiles--;
    this.bits += m.reward;
    this.earned += m.reward;
    this.kills++;
    from.kills++;
    this.events.push({ type: 'kill', m });
    const burst = m.def.burst;
    if (burst) {
      // killed inside a Remote's cell, the worms come out missing a layer
      const mul = burst.hpMul * (from.stats.rail ? 0.5 : 1);
      for (let k = 0; k < burst.count; k++) {
        this.spawnMalware(burst.kind, m.to, m.dir, this.waveHp(burst.kind, m.wave, mul), burst.reward, m.wave, m);
      }
      this.events.push({ type: 'burst', m });
    }
  }

  private moveShells(): void {
    const landed: Shell[] = [];
    this.shells = this.shells.filter((s) => { s.t += DT; if (s.t < s.T) return true; landed.push(s); return false; });
    for (const s of landed) {
      if (s.mine && !this.malware.some((m) => m.alive && !m.friendly && within(m, s.x1, s.y1, s.splash * 0.8))) {
        const own = this.mines.filter((q) => q.from === s.from);
        if (own.length >= MINE_CAP) this.dropMine(own[0]);
        const mine: Mine = { id: this.nextId++, x: s.x1, y: s.y1, r: s.splash, dmg: s.dmg, life: MINE_LIFE, age: 0, from: s.from };
        this.mines.push(mine);
        this.events.push({ type: 'mine', mine, on: true });
        continue;
      }
      this.seal(s.x1, s.y1, s.splash, s.dmg, s.small ? 'small' : 'cell', s.from);
    }
  }

  /** A cell seals round whatever is inside at this instant and detonates. Nothing is moved; cells stack. */
  private seal(x: number, y: number, r: number, dmg: number, kind: SealKind, from: Tower): void {
    const caught = this.malware.filter((m) => m.alive && !m.friendly && within(m, x, y, r));
    this.events.push({ type: 'seal', x, y, r, kind, tower: from, caught: caught.length, m: null });
    for (const m of caught) this.damage(m, dmg, from);
  }

  /** Remote: one cell seals round one target, wherever it is. */
  private moveRails(): void {
    const hit: Rail[] = [];
    this.rails = this.rails.filter((r) => {
      if (r.target.alive) { r.x = r.target.x + r.target.ox; r.y = r.target.y + r.target.oy; }
      r.t -= DT;
      if (r.t > 0) return true;
      hit.push(r);
      return false;
    });
    for (const { target: m, x, y, from } of hit) {
      this.events.push({ type: 'seal', x, y, r: 0.4, kind: 'rail', tower: from, caught: m.alive ? 1 : 0, m });
      if (!m.alive) continue;
      this.damage(m, from.stats.damage, from);
      if (m.alive || !from.stats.rupture) continue;
      // Breach: it died inside, so the cell ruptures, scaled to what it was
      const size = Math.min(1, m.def.hp / MALWARE.trojan.hp);
      this.seal(x, y, 0.45 + 0.85 * size, m.maxHp * (0.15 + 0.15 * size), 'rupture', from);
    }
  }

  private dropMine(q: Mine): void {
    this.mines = this.mines.filter((x) => x !== q);
    this.events.push({ type: 'mine', mine: q, on: false });
  }

  private stepMines(): void {
    for (const q of [...this.mines]) {
      q.age += DT;
      q.life -= DT;
      const trip = q.age > 0.25 && this.malware.some((m) => m.alive && !m.friendly && within(m, q.x, q.y, q.r * 0.45));
      if (!trip && q.life > 0 && this.towers.includes(q.from)) continue;
      this.dropMine(q);
      if (trip) this.seal(q.x, q.y, q.r, q.dmg, 'mine', q.from);
    }
  }

  private sweep(): void {
    if (this.malware.some((m) => !m.alive)) this.malware = this.malware.filter((m) => m.alive);
    for (let w = 0; w < this.waveIndex; w++) {
      if (this.wavePending[w] === 0 && this.waveAlive[w] === 0) {
        this.wavePending[w] = -1; // paid
        const bonus = this.clearBonus(w);
        this.bits += bonus;
        this.earned += bonus;
        this.events.push({ type: 'waveClear', wave: w, bonus });
      }
    }
  }

  private checkEnd(): void {
    if (this.result) return;
    if (this.waveIndex >= this.waveCount && this.spawnsDone && this.hostiles === 0) {
      this.result = 'win';
      this.events.push({ type: 'end', result: 'win' });
    }
  }

  stars(): number {
    if (this.result !== 'win') return 0;
    const [three, two] = this.level.stars;
    return this.integrity >= three ? 3 : this.integrity >= two ? 2 : 1;
  }
}

const wrapAngle = (a: number): number => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const clampStep = (d: number, s: number): number => Math.max(-s, Math.min(s, d));
/** Whether it touches a circle. */
const within = (m: Malware, x: number, y: number, r: number): boolean => {
  const dx = m.x + m.ox - x, dy = m.y + m.oy - y, rr = r + m.def.radius;
  return dx * dx + dy * dy <= rr * rr;
};
