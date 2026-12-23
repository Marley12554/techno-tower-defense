import type { MalwareDef, MalwareKind, TowerDef, TowerKind, TowerStats } from './types';

const ZERO: TowerStats = {
  range: 0, minRange: 0, damage: 0, rate: 0, targets: 1, split: false, slow: 0, grind: 0, amp: 1,
  splash: 0, flight: 0, turn: 0, cells: 0, salvos: 1, mines: false, rail: false, rupture: false,
};

/**
 * Tier II is mostly stats, tier III is the signature feature (or the branch), tier IV changes how the tower is used.
 * No tower may simply be better at another's job. Numbers are first-pass; see `npm run tune`.
 */
export const TOWERS: Record<TowerKind, TowerDef> = {
  inspector: {
    kind: 'inspector', name: 'Inspector', role: 'DAMAGE · SUSTAINED · vs fast movers',
    blurb: "Reads malware on sight and strips it a tier at a time. Nothing outruns it.",
    strong: 'Spyware, stragglers', weak: 'Tough targets', cost: 45, targets: true,
    base: { ...ZERO, range: 2.6, damage: 5, rate: 2.6 },
    upgrades: [
      { id: 'i2', name: 'Inspector II', blurb: 'Reads harder and faster.', cost: 40, parent: null, patch: { damage: 7, rate: 3 } },
      { id: 'i3', name: 'Inspector III', blurb: 'Reads up to three targets at once, each at full rate.', cost: 85, parent: 'i2', patch: { targets: 3, range: 3 } },
      { id: 'i4', name: 'Inspector IV', apex: 'Panopticon', blurb: 'Reads everything in range at once, one total rate split between them.', cost: 170, parent: 'i3', patch: { targets: 99, split: true, range: 3.4, damage: 11, rate: 6 } },
    ],
  },
  jammer: {
    kind: 'jammer', name: 'Jammer', role: 'SUPPORT · CONTROL · force multiplier',
    blurb: 'Jams and slows everything near it. No damage.',
    strong: 'Fast malware, feeding other towers', weak: 'Does nothing alone', cost: 60, targets: false,
    base: { ...ZERO, range: 1.7, slow: 0.35 },
    upgrades: [
      { id: 'j2', name: 'Jammer II', blurb: 'Stronger jam, wider field.', cost: 45, parent: null, patch: { slow: 0.45, range: 2 } },
      { id: 'j3', name: 'Jammer III', blurb: 'Jammed malware is exposed: +25% damage from everything.', cost: 80, parent: 'j2', patch: { slow: 0.5, range: 2.3, amp: 1.25 } },
      { id: 'j4', name: 'Jammer IV', apex: 'Deadlock', blurb: 'Grind: the longer malware stays in the field, the slower it gets.', cost: 150, parent: 'j3', patch: { grind: 0.86, range: 2.5 } },
    ],
  },
  sandbox: {
    kind: 'sandbox', name: 'Sandbox', role: 'DAMAGE · AREA · generalist',
    blurb: 'Lobs a cell that seals round whatever it lands on and detonates. Decent at everything until you specialize it.',
    strong: 'Packed groups', weak: 'Fast movers, anything next to it', cost: 95, targets: true,
    base: { ...ZERO, range: 4.2, minRange: 1.2, damage: 39, rate: 0.38, splash: 0.9, flight: 0.85, turn: 2.6 },
    upgrades: [
      { id: 's2', name: 'Sandbox II', blurb: 'A full tesseract: a heavier payload.', cost: 55, parent: null, patch: { damage: 53, range: 4.5 } },
      {
        id: 'c1', name: 'Cluster I', branch: 'Cluster', cost: 85, parent: 's2',
        blurb: 'Two salvos of four small cells that walk along the route. Shreds swarms, weak against one tough target.',
        patch: { damage: 18, splash: 0.55, cells: 4, salvos: 2, rate: 0.34 },
      },
      {
        id: 'c2', name: 'Cluster II', apex: 'Hive', branch: 'Cluster', cost: 170, parent: 'c1',
        blurb: 'Eight cells at once. Any that land on nothing stay armed over the route and seal round the next thing through.',
        patch: { damage: 24, cells: 8, salvos: 1, mines: true, rate: 0.36 },
      },
      {
        id: 'r1', name: 'Remote I', branch: 'Remote', cost: 90, parent: 's2',
        blurb: "Rail-fires a cell that seals round one target anywhere in reach. Can't miss, no splash.",
        patch: { damage: 147, splash: 0, rail: true, range: 6, minRange: 1, flight: 0.09, rate: 0.36, turn: 2.2 },
      },
      {
        id: 'r2', name: 'Remote II', apex: 'Breach', branch: 'Remote', cost: 180, parent: 'r1',
        blurb: 'A far harder shot. If the target dies inside, the cell ruptures: the bigger it was, the bigger the blast.',
        patch: { damage: 294, range: 7, rupture: true, rate: 0.34 },
      },
    ],
  },
};

export const TOWER_ORDER: TowerKind[] = ['inspector', 'jammer', 'sandbox'];

export const MALWARE: Record<MalwareKind, MalwareDef> = {
  worm: {
    kind: 'worm', name: 'Worm', blurb: 'Weak alone, comes in swarms. Loses a segment with every tier.',
    hp: 16, speed: 1.5, reward: 2, leak: 1, steal: 0, burst: null, radius: 0.2, maxTier: 4,
  },
  spyware: {
    kind: 'spyware', name: 'Spyware', blurb: 'A bug on legs, and very fast. Steals bits if it gets through.',
    hp: 12, speed: 3, reward: 4, leak: 1, steal: 12, burst: null, radius: 0.2, maxTier: 4,
  },
  dropper: {
    kind: 'dropper', name: 'Dropper', blurb: 'A slow armored carrier packed with worms. Every tier you crack off it lets one out.',
    hp: 230, speed: 0.75, reward: 8, leak: 4, steal: 0,
    burst: { kind: 'worm', hpMul: 0.6, reward: 1 }, radius: 0.32, maxTier: 6,
  },
};

/**
 * Every hostile stands somewhere on one ladder of six tiers: I bare and pale yellow, VI fully armored and maroon. The
 * tier it comes in at follows from its health, so tougher waves look tougher, and it falls a tier for each equal share
 * of that health it loses.
 */
export function tierOf(kind: MalwareKind, hp: number): number {
  return Math.min(MALWARE[kind].maxTier, Math.max(1, Math.round(Math.log2(hp / 5))));
}
export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

/** Combined stats after a list of upgrade ids. */
export function statsFor(kind: TowerKind, path: readonly string[]): TowerStats {
  const def = TOWERS[kind];
  const s: TowerStats = { ...def.base };
  for (const id of path) {
    const u = def.upgrades.find((x) => x.id === id);
    if (u) Object.assign(s, u.patch);
  }
  return s;
}

/** "Inspector I", "Cluster II · Hive": the name of the tier a list of upgrades leads to. */
export function tierName(kind: TowerKind, path: readonly string[]): string {
  const u = TOWERS[kind].upgrades.find((x) => x.id === path[path.length - 1]);
  return u ? (u.apex ? `${u.name} · ${u.apex}` : u.name) : `${TOWERS[kind].name} I`;
}

/** The role line for a tier: the Sandbox's branches change its class and specialty. */
export function roleOf(kind: TowerKind, path: readonly string[]): string {
  if (path.includes('c1')) return 'DAMAGE · AREA · vs swarms';
  if (path.includes('r1')) return 'DAMAGE · BURST · vs tough singles';
  return TOWERS[kind].role;
}
