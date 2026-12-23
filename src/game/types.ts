/** Shared game types. Positions are in cell units: cell (cx, cy) spans [cx, cx+1) x [cy, cy+1). */

export type TowerKind = 'inspector' | 'jammer' | 'sandbox';
/** Everything that travels the route. 'packet' is friendly: legitimate traffic, never targeted or hurt. */
export type MalwareKind = 'worm' | 'spyware' | 'trojan' | 'packet';
export type Targeting = 'first' | 'last' | 'strong' | 'close';

export interface TowerStats {
  /** Reach in cells from the tower's center. Anything whose body touches it is in range. */
  range: number;
  /** Sandbox dead zone: can't target malware entirely inside this. */
  minRange: number;
  damage: number;
  /** Reads or shots per second. 0 for towers that don't shoot. */
  rate: number;
  /** Inspector: how many targets it reads at once. */
  targets: number;
  /** Panopticon: one fixed total rate split between everything it reads, and it sees through disguises. */
  allSeeing: boolean;
  /** Fraction of speed removed inside the field (Jammer). */
  slow: number;
  /** Deadlock's Grind: the slow climbs toward this the longer malware stays in the field. 0 = none. */
  grind: number;
  /** Damage multiplier on malware inside the field. 1 = none. */
  amp: number;
  /** Radius of a sandbox cell, in cells. 0 for Remote, whose cell seals round one target. */
  splash: number;
  /** Sandbox flight time in seconds. */
  flight: number;
  /** Turret traverse, radians per second. */
  turn: number;
  /** Cluster: cells per salvo, landing in a line along the route. */
  cells: number;
  salvos: number;
  /** Hive: cells that land on nothing stay armed over the route. */
  mines: boolean;
  /** Remote: locks one target and can't miss. */
  rail: boolean;
  /** Breach: a target that dies inside the cell ruptures it, scaled to its size. */
  rupture: boolean;
}

export interface UpgradeDef {
  id: string;
  /** The tier's full name, e.g. "Inspector II" or "Cluster I". */
  name: string;
  /** Only the apex of a full lineage has a nickname, written after a middle dot. */
  apex?: string;
  blurb: string;
  cost: number;
  /** Upgrade this one follows. null = first tier. Siblings exclude each other. */
  parent: string | null;
  /** Branch label shown on the card, for trees that fork. */
  branch?: string;
  patch: Partial<TowerStats>;
}

export interface TowerDef {
  kind: TowerKind;
  name: string;
  /** Role · class · specialty (the card line). */
  role: string;
  blurb: string;
  strong: string;
  weak: string;
  cost: number;
  base: TowerStats;
  upgrades: UpgradeDef[];
  /** Whether it picks targets (and so shows targeting priority). */
  targets: boolean;
}

export interface MalwareDef {
  kind: MalwareKind;
  name: string;
  blurb: string;
  hp: number;
  /** Cells per second. */
  speed: number;
  reward: number;
  /** Core integrity lost when it gets through. */
  leak: number;
  /** Bits stolen when it gets through. */
  steal: number;
  /** Bursts into these on death. */
  burst: { kind: MalwareKind; count: number; hpMul: number; reward: number } | null;
  /** Body radius in cells (hit tests and drawing). */
  radius: number;
  /** Health shown as shells: each lost share of its health strips one. */
  layers: number;
}

export interface WaveGroup {
  type: MalwareKind;
  count: number;
  /** Seconds between spawns in this group. */
  every: number;
  /** Seconds after wave start for the first spawn. */
  at?: number;
  /** Spawn port index. Omitted = alternate between ports. */
  spawn?: number;
  /** Extra HP multiplier for this group. */
  hp?: number;
}

export interface WaveDef {
  groups: WaveGroup[];
  /** Legitimate packets sharing the route during this wave. */
  friendly?: number;
}

export interface LevelData {
  id: string;
  name: string;
  sector: string;
  /** One line on what the map asks for. */
  brief?: string;
  /**
   * One string per row. `.` open, `#` server rack (blocked), `o` switch (blocked),
   * `S` malware spawn port, `C` the Core.
   */
  grid: string[];
  /**
   * Prebuilt routes, one per spawn port in reading order, as corner points from the port to a Core cell. Malware keeps
   * to them and nothing can be built on them; they may cross themselves (straight over). Without them, malware paths
   * around the towers (mazing).
   */
  paths?: [number, number][][];
  startBits: number;
  integrity: number;
  /** Friendly packets time out after this many times the empty map's travel time. */
  latency?: number;
  /** HP growth per wave: hp * (1 + hpGrowth * waveIndex). */
  hpGrowth: number;
  waves: WaveDef[];
  /** Integrity left needed for 3 and 2 stars. */
  stars: [number, number];
}
