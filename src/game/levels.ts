import type { LevelData } from './types';
import m1 from '../../levels/m1.json';
import m2 from '../../levels/m2.json';
import m3 from '../../levels/m3.json';

export const LEVELS: LevelData[] = [m1, m2, m3] as unknown as LevelData[];

export function findLevel(id: string): LevelData | undefined {
  return LEVELS.find((l) => l.id === id);
}
