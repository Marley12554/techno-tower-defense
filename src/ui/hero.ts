/** The title screen's scene: a staged board where the apex towers assemble round the Core and hold off endless traffic. */
import type { Sim } from '../game/sim';
import type { LevelData, TowerKind, WaveDef } from '../game/types';

const WAVES: WaveDef[] = [
  { groups: [{ type: 'worm', count: 26, every: 0.55, hp: 3 }, { type: 'dropper', count: 3, every: 5, hp: 1.5, at: 2 }] },
  { groups: [{ type: 'spyware', count: 12, every: 0.9, hp: 3 }, { type: 'worm', count: 20, every: 0.5, hp: 3, at: 4 }] },
  { groups: [{ type: 'dropper', count: 5, every: 3, hp: 1.5 }, { type: 'worm', count: 16, every: 0.7, hp: 3, at: 1 }] },
];

export const HERO: LevelData = {
  id: 'title', name: '', sector: '00', startBits: 1e6, integrity: 1e6, hpGrowth: 0, stars: [1, 1],
  grid: [
    '..................',
    '..##..........##..',
    '..##..............',
    '..................',
    '..........CC...#..',
    '..........CC...#..',
    '..................',
    'S.................',
    '..................',
    '....##........##..',
  ],
  paths: [[[0, 7], [14, 7], [14, 2], [8, 2], [8, 4], [10, 4]]],
  waves: Array.from({ length: 900 }, (_, k) => WAVES[k % WAVES.length]),
};

/** What stands where, in the order it goes up. */
const CAST: [TowerKind, number, number, string[]][] = [
  ['inspector', 9, 6, ['i2', 'i3', 'i4']],
  ['sandbox', 12, 6, ['s2', 'r1', 'r2']],
  ['jammer', 11, 8, ['j2', 'j3', 'j4']],
  ['sandbox', 12, 3, ['s2', 'c1', 'c2']],
];

/** Stands in for the bot: one tower every half second or so, then wave after wave. */
export class HeroDirector {
  private k = 0;
  private beats = 0;
  /** `ready` says whether tower `k`'s model is built: putting it up before that would freeze the picture. */
  constructor(private ready: (k: number) => boolean) {}
  act(sim: Sim): void {
    if (this.beats++ % 2 === 0 && this.k < CAST.length && this.ready(this.k)) {
      const [kind, x, y, ups] = CAST[this.k++];
      const t = sim.place(kind, x, y);
      if (t) for (const u of ups) sim.upgrade(t, u);
    }
    if (sim.buildPhase || sim.spawnsDone) sim.startWave();
  }
}
