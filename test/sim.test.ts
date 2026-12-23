import { describe, expect, it } from 'vitest';
import { Board } from '../src/game/board';
import { Sim, type SimEvent, type Tower } from '../src/game/sim';
import { tierName } from '../src/game/data';
import { Bot, playOut } from '../src/game/bot';
import { LEVELS } from '../src/game/levels';
import type { LevelData } from '../src/game/types';

const BOOT = LEVELS.find((l) => l.id === 'm1')!;

const tiny: LevelData = {
  id: 't', name: 't', sector: '00', startBits: 1000, integrity: 5, hpGrowth: 0, stars: [5, 3],
  grid: [
    '.....',
    'S...C',
    '.....',
  ],
  waves: [{ groups: [{ type: 'worm', count: 3, every: 1 }] }],
};

describe('board', () => {
  it('flow field counts steps to the Core', () => {
    const b = new Board(tiny.grid);
    expect(b.dist[b.idx(4, 1)]).toBe(0);
    expect(b.dist[b.idx(0, 1)]).toBe(4);
    expect(b.dist[b.idx(0, 0)]).toBe(5);
  });

  it('routes go straight when they can', () => {
    const b = new Board(tiny.grid);
    expect(b.route(0).map((i) => [b.cx(i), b.cy(i)])).toEqual([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]);
  });

  it('every shipped level is connected and well formed', () => {
    for (const l of LEVELS) {
      const b = new Board(l.grid, l.paths); // throws if a path leaves its spawn, bends, hits something or misses the Core
      expect(b.allSpawnsReach(b.dist)).toBe(true);
      expect(b.fixed).toHaveLength(b.spawns.length);
      expect(l.waves.length).toBeGreaterThanOrEqual(15);
    }
  });
});

describe('placement', () => {
  it('rejects a placement that cuts every route', () => {
    const s = new Sim(tiny);
    expect(s.place('inspector', 2, 0)).not.toBeNull();
    expect(s.place('inspector', 2, 2)).not.toBeNull();
    const c = s.checkPlacement('inspector', 2, 1);
    expect(c.ok).toBe(false);
    expect(c.reason).toBe('Blocks the only route');
  });

  it('a wall lengthens the route and reports the change', () => {
    const s = new Sim(tiny);
    const before = s.routeLength();
    const c = s.checkPlacement('inspector', 2, 1);
    expect(c.ok).toBe(true);
    expect(c.delta).toBe(2);
    s.place('inspector', 2, 1);
    expect(s.routeLength()).toBe(before + 2);
  });

  it('rejects components, the Core, spawns and unaffordable towers', () => {
    const l = BOOT;
    const s = new Sim(l);
    expect(s.checkPlacement('inspector', 8, 2).reason).toBe('Infrastructure in the way');
    expect(s.checkPlacement('inspector', 5, 7).reason).toBe("That's the Core");
    expect(s.checkPlacement('inspector', 0, 4).reason).toBe('Spawn port');
    expect(s.checkPlacement('inspector', 3, 4).reason).toBe('On the route');
    s.bits = 10;
    const c = s.checkPlacement('sandbox', 8, 0);
    expect(c.ok).toBe(false);
    expect(c.legal).toBe(true);
  });

  it("can't build on malware, and malware re-routes around new towers", () => {
    const s = new Sim(tiny);
    s.startWave();
    for (let i = 0; i < 30; i++) s.step();
    const m = s.malware[0];
    expect(s.checkPlacement('inspector', s.board.cx(m.to), s.board.cy(m.to)).reason).toBe('Traffic in the way');
    // Wall the straight line ahead of it; it must still reach the Core.
    s.place('inspector', 3, 1);
    let leaked = 0;
    for (let i = 0; i < 60 * 20; i++) { s.step(); for (const e of s.events) if (e.type === 'leak') leaked++; s.events.length = 0; }
    expect(leaked + s.kills).toBe(3);
  });

  it('sells for a full refund before the next wave, partial after', () => {
    const s = new Sim(tiny);
    const t = s.place('inspector', 1, 0)!;
    expect(s.sellValue(t)).toBe(45);
    s.startWave();
    expect(s.sellValue(t)).toBe(31);
  });
});

describe('sim', () => {
  it('is deterministic for a seed', () => {
    const a = playOut(new Sim(BOOT, 3), new Bot());
    const b = playOut(new Sim(BOOT, 3), new Bot());
    expect([a.result, a.integrity, a.bits, a.kills, a.time]).toEqual([b.result, b.integrity, b.bits, b.kills, b.time]);
  });

  it('an empty board loses', () => {
    const s = playOut(new Sim(BOOT, 1), null);
    expect(s.result).toBe('lose');
  });

  it('trojans burst into worms', () => {
    const l: LevelData = { ...tiny, waves: [{ groups: [{ type: 'trojan', count: 1, every: 1 }] }] };
    const s = new Sim(l);
    s.startWave();
    s.step();
    const m = s.malware[0];
    m.hp = 0.5;
    s.place('inspector', 1, 0);
    let bursts = 0;
    for (let i = 0; i < 120; i++) { s.step(); for (const e of s.events) if (e.type === 'burst') bursts++; s.events.length = 0; }
    expect(bursts).toBe(1);
    expect(s.malware.filter((x) => x.kind === 'worm').length).toBeGreaterThan(0);
  });
});

/* -------------------------------------------------- the overhaul's mechanics */

const lane: LevelData = {
  id: 'l', name: 'l', sector: '00', startBits: 9999, integrity: 20, hpGrowth: 0, stars: [20, 10], latency: 2,
  grid: ['.................', 'S...............C', '.................', '.................'],
  waves: [{ groups: [{ type: 'worm', count: 1, every: 1 }] }],
};
/** Steps `sec` seconds and returns every event. */
function run(s: Sim, sec: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < sec * 60; i++) { s.step(); out.push(...s.events); s.events.length = 0; }
  return out;
}
const wave = (type: 'worm' | 'spyware' | 'trojan', count: number, every: number, friendly = 0): LevelData => ({ ...lane, waves: [{ groups: [{ type, count, every }], friendly }] });
function build(s: Sim, kind: Tower['kind'], cx: number, cy: number, ...ups: string[]): Tower {
  const t = s.place(kind, cx, cy)!;
  for (const u of ups) expect(s.upgrade(t, u)).toBe(true);
  s.bits = 9999;
  return t;
}

describe('prebuilt routes', () => {
  it('cross themselves: malware goes straight over and walks the whole loop', () => {
    const s = new Sim({ ...BOOT, integrity: 99, waves: [{ groups: [{ type: 'worm', count: 1, every: 1 }] }] });
    s.startWave();
    const seen: number[] = [];
    let left = Infinity;
    for (let n = 0; n < 60 * 120 && !s.leaked; n++) {
      s.step();
      const m = s.malware[0];
      if (!m) continue;
      if (seen[seen.length - 1] !== m.from) seen.push(m.from);
      expect(s.remaining(m)).toBeLessThanOrEqual(left + 1e-9); // never jumps to the other pass
      left = s.remaining(m);
    }
    expect(s.leaked).toBe(1);
    const r = s.routes[0];
    expect(new Set(r).size).toBe(r.length - 1); // one cell is on it twice
    expect(seen).toEqual(r.slice(0, seen.length));
    expect(seen.length).toBeGreaterThanOrEqual(r.length - 1);
  });
  it('do not move for towers', () => {
    const s = new Sim(BOOT);
    const before = s.routes.map((r) => r.join());
    s.place('inspector', 6, 3);
    expect(s.routes.map((r) => r.join())).toEqual(before);
  });
});

describe('routes', () => {
  it('mirror on a mirrored map', () => {
    const b = new Board(['......', 'S..#..', '....CC', '....CC', 'S..#..', '......']);
    const [a, c] = [b.route(0), b.route(1)];
    expect(c.map((i) => [b.cx(i), b.rows - 1 - b.cy(i)])).toEqual(a.map((i) => [b.cx(i), b.cy(i)]));
  });
});

describe('friendly traffic', () => {
  it('pays when it gets through, is never hurt, and never holds a wave open', () => {
    const w = wave('worm', 1, 1, 3);
    const s = new Sim({ ...w, waves: [w.waves[0], w.waves[0]] }); // a second wave, so the first clearing doesn't end the map
    build(s, 'inspector', 4, 0);
    build(s, 'sandbox', 8, 3);
    s.startWave();
    const ev = run(s, 40);
    expect(ev.filter((e) => e.type === 'deliver').length).toBe(3);
    expect(ev.some((e) => e.type === 'kill' && e.m.friendly)).toBe(false);
  });

  it('times out when it is slowed too much', () => {
    const s = new Sim({ ...wave('worm', 1, 1, 2), latency: 1.3 });
    for (const x of [3, 6, 9, 12]) build(s, 'jammer', x, 0, 'j2', 'j3', 'j4');
    s.startWave();
    const ev = run(s, 40);
    expect(ev.some((e) => e.type === 'timeout')).toBe(true);
  });
});

describe('trojans', () => {
  it('pass as friendly until they activate, and nothing but an Inspector looks at them before that', () => {
    const s = new Sim(wave('trojan', 1, 1));
    const t = build(s, 'sandbox', 3, 3);
    s.startWave();
    const before = run(s, 3);
    expect(s.malware[0].disguised).toBe(true);
    expect(t.reading.length).toBe(0);
    expect(before.some((e) => e.type === 'fire')).toBe(false);
    expect(run(s, 6).some((e) => e.type === 'expose' && !e.by)).toBe(true);
  });

  it('an idle Inspector sees through one; Panopticon exposes it on sight', () => {
    const a = new Sim(wave('trojan', 1, 1));
    const ins = build(a, 'inspector', 3, 0);
    a.startWave();
    const ea = run(a, 5).find((e) => e.type === 'expose');
    expect(ea && ea.type === 'expose' && ea.by).toBe(ins);

    const b = new Sim(wave('trojan', 1, 1));
    build(b, 'inspector', 3, 0, 'i2', 'i3', 'i4');
    b.startWave();
    run(b, 0.6);
    expect(b.malware[0].disguised).toBe(false);
  });
});

describe('tiers', () => {
  it('are named by tier, with nicknames for apexes only', () => {
    expect(tierName('inspector', [])).toBe('Inspector I');
    expect(tierName('jammer', ['j2', 'j3', 'j4'])).toBe('Jammer IV · Deadlock');
    expect(tierName('sandbox', ['s2', 'c1'])).toBe('Cluster I');
    expect(tierName('sandbox', ['s2', 'r1', 'r2'])).toBe('Remote II · Breach');
  });

  it('Panopticon splits one fixed rate, Inspector III reads three at full rate', () => {
    for (const [ups, full] of [[['i2', 'i3'], true], [['i2', 'i3', 'i4'], false]] as const) {
      const dps = (n: number) => {
        const s = new Sim(wave('trojan', n, 0.05));
        const t = build(s, 'inspector', 15, 0, ...ups);
        s.startWave();
        for (const m of s.malware) m.hp = 1e6;
        run(s, 0.3);
        for (const m of s.malware) { m.hp = m.maxHp = 1e6; m.disguised = false; }
        const d0 = t.dealt;
        for (let i = 0; i < 60 * 20 && t.reading.length < n; i++) { s.step(); s.events.length = 0; }
        const d1 = t.dealt; run(s, 1);
        return t.dealt - Math.max(d0, d1);
      };
      const one = dps(1), three = dps(3);
      expect(three / one).toBeCloseTo(full ? 3 : 1, 0);
    }
  });

  it('Grind slows further the longer malware stays, but never stops it', () => {
    const s = new Sim(wave('worm', 1, 1));
    build(s, 'jammer', 5, 0, 'j2', 'j3', 'j4');
    s.startWave();
    const slows: number[] = [];
    for (let i = 0; i < 60 * 20 && !s.result; i++) { s.step(); if (s.malware[0]?.slow) slows.push(s.malware[0].slow); }
    expect(slows[60]).toBeGreaterThan(slows[0]);
    expect(Math.max(...slows)).toBeLessThan(0.87);
  });

  it('Cluster lands its cells in a line along the route', () => {
    const s = new Sim(wave('worm', 6, 0.4));
    build(s, 'sandbox', 8, 3, 's2', 'c1');
    s.startWave();
    const seals = run(s, 9).filter((e) => e.type === 'seal');
    expect(seals.length).toBeGreaterThanOrEqual(8);
    for (const e of seals) if (e.type === 'seal') expect(Math.abs(e.y - 1.5)).toBeLessThan(0.05);
  });

  it("Hive's cells that land on nothing stay armed and go off once", () => {
    const s = new Sim(wave('worm', 2, 2.5));
    build(s, 'sandbox', 8, 3, 's2', 'c1', 'c2');
    s.startWave();
    const ev = run(s, 14);
    const on = ev.filter((e) => e.type === 'mine' && e.on).length, off = ev.filter((e) => e.type === 'mine' && !e.on).length;
    expect(on).toBeGreaterThan(0);
    expect(off).toBeGreaterThan(0);
    expect(ev.some((e) => e.type === 'seal' && e.kind === 'mine')).toBe(true);
  });

  it("Remote never misses, and Breach's rupture catches what bursts out", () => {
    const s = new Sim(wave('spyware', 3, 1.5));
    build(s, 'sandbox', 8, 3, 's2', 'r1');
    s.startWave();
    const seals = run(s, 8).filter((e) => e.type === 'seal');
    expect(seals.length).toBeGreaterThan(0);
    for (const e of seals) expect(e.type === 'seal' && e.caught).toBe(1);

    const b = new Sim(wave('trojan', 1, 1));
    build(b, 'sandbox', 12, 3, 's2', 'r1', 'r2');
    b.startWave();
    const ev = run(b, 25);
    const r = ev.find((e) => e.type === 'seal' && e.kind === 'rupture');
    expect(r && r.type === 'seal' && r.caught).toBeGreaterThan(0);
  });
});

describe('player tools', () => {
  it('focus holds until the target leaves range', () => {
    const s = new Sim(wave('worm', 3, 0.6));
    const t = build(s, 'inspector', 6, 0);
    t.stats = { ...t.stats, damage: 0 };
    s.startWave();
    run(s, 4.2);
    const last = s.malware[s.malware.length - 1];
    expect(s.setFocus(t, last)).toBe(true);
    run(s, 0.1);
    expect(t.reading[0]).toBe(last);
    run(s, 6);
    expect(t.focus).toBeNull();
  });

  it('repairing the Core costs more each time and only works between waves', () => {
    const s = new Sim(lane);
    expect(s.repair()).toBe(false);
    s.integrity = 10;
    const c = s.repairCost();
    expect(s.repair()).toBe(true);
    expect(s.integrity).toBe(13);
    expect(s.repairCost()).toBeGreaterThan(c);
    s.startWave(); run(s, 0.5);
    expect(s.repair()).toBe(false);
  });
});

describe('range and targeting', () => {
  // one long straight, towers placed by hand and packets put exactly where the test needs them
  const lane = () => { const s = new Sim({ ...tiny, grid: ['..............', 'S...........CC', '............CC', '..............'], waves: Array.from({ length: 5 }, () => ({ groups: [{ type: 'worm' as const, count: 1, every: 1 }] })) }); s.bits = 9999; return s; };
  const put = (s: Sim, x: number, y: number, hp = 1e6) => {
    s.startWave(); s.step(); const m = s.malware[s.malware.length - 1]; const w = { ...m, id: 1000 + s.malware.length, x, y, ox: 0, oy: 0, lane: 0, from: s.board.idx(Math.floor(x), 1), to: s.board.idx(Math.floor(x) + 1, 1), dir: 0, hp, maxHp: hp };
    w.dir = s.board.dirOf(w.from, w.to); s.malware.push(w); return w;
  };
  it('anything whose body touches the ring is in range, and only something wholly inside the dead zone is safe', () => {
    const s = lane(), t = s.place('sandbox', 5, 3)!, m = put(s, 5.5, 1.5), at = (d: number) => { m.y = 3.5 - d; return s.inReach(t, m); };
    const { range, minRange } = t.stats, r = m.def.radius;
    expect(at(range + r - 0.01)).toBe(true); expect(at(range + r + 0.01)).toBe(false);
    expect(at(minRange - r + 0.01)).toBe(true); expect(at(minRange - r - 0.01)).toBe(false);
  });
  it('First always works on whichever is furthest along, also when it is overtaken', () => {
    for (const kind of ['inspector', 'sandbox'] as const) {
      const s = lane(), t = s.place(kind, 5, 3)!, a = put(s, 5.2, 1.5); s.malware = [a];
      s.step(); expect(t.reading[0]).toBe(a);
      t.cd = 0.2; // nearly loaded: this is when the Sandbox used to hold on to its old target
      const b = { ...a, id: 2000, x: 6.4, from: s.board.idx(6, 1), to: s.board.idx(7, 1) }; s.malware.push(b);
      s.step(); expect(t.reading[0]).toBe(b);
    }
  });
});
