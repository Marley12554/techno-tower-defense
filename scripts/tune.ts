/**
 * Headless tuning: plays each level with a few bot builds and seeds.
 *   npm run tune -- [levelId] [seeds]
 * The bot is a yardstick, not a player. Big integrity margins mean the map is slack.
 */
import { Sim } from '../src/game/sim';
import { Bot, DEFAULT_BOT, playOut, type BotOptions } from '../src/game/bot';
import { LEVELS } from '../src/game/levels';

const only = process.argv[2];
const seeds = Number(process.argv[3] ?? 4);

const builds: Record<string, BotOptions> = {
  'maze+cluster': DEFAULT_BOT,
  'maze+remote': { ...DEFAULT_BOT, branch: 'r1' },
  'no maze': { ...DEFAULT_BOT, maze: 0 },
  'inspectors only': { ...DEFAULT_BOT, order: ['inspector', 'inspector', 'up'] },
  'clusters only': { ...DEFAULT_BOT, order: ['sandbox', 'up', 'up'] },
  'remotes only': { ...DEFAULT_BOT, order: ['sandbox', 'up', 'up'], branch: 'r1' },
  'early calls': { ...DEFAULT_BOT, early: true },
};

console.log('level  build            wins  integ  wave  bits  kills  earned  pkts  towers');
for (const l of LEVELS) {
  if (only && l.id !== only) continue;
  for (const [name, opt] of Object.entries(builds)) {
    const rs = Array.from({ length: seeds }, (_, k) => playOut(new Sim(l, k + 1), new Bot(opt)));
    const wins = rs.filter((r) => r.result === 'win').length;
    const avg = (f: (s: Sim) => number) => (rs.reduce((a, s) => a + f(s), 0) / rs.length).toFixed(0);
    console.log(
      `${l.id.padEnd(6)} ${name.padEnd(16)} ${wins}/${seeds}  ${avg((s) => s.integrity).padStart(5)}  ${avg((s) => s.waveIndex).padStart(4)}  ${avg((s) => s.bits).padStart(4)}  ${avg((s) => s.kills).padStart(5)}  ${avg((s) => s.earned).padStart(6)}  ${avg((s) => s.delivered)}/${avg((s) => s.delivered + s.timedOut)}  ${rs[0].towers.map((t) => t.kind[0] + t.path.length).join(' ')}`,
    );
  }
}
