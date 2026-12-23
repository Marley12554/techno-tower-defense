import type { LevelData } from './types';
import m1 from '../../levels/m1.json';
import m2 from '../../levels/m2.json';
import m3 from '../../levels/m3.json';

/** In play order. Ids stay put (saved stars go by id). */
export const LEVELS: LevelData[] = [m2, m1, m3] as unknown as LevelData[];

export function findLevel(id: string): LevelData | undefined {
  return LEVELS.find((l) => l.id === id);
}
