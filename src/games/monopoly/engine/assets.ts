import { loadSharedRoster } from '../../../shared/roster.ts';
import type { CharacterConfig } from '../../../types.ts';

export interface MonopolyAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
}

let cachedAssets: Promise<MonopolyAssets> | null = null;

export function loadMonopolyAssets(): Promise<MonopolyAssets> {
  if (!cachedAssets) {
    cachedAssets = loadSharedRoster();
  }
  return cachedAssets;
}
