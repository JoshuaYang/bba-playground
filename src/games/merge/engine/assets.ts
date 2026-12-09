import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface MergeAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  fxBank: typeof pixelFxBank;
}

let cachedAssets: Promise<MergeAssets> | null = null;

export function loadMergeAssets(): Promise<MergeAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      pixelFxBank.warmup();
      return {
        roster,
        heads,
        fxBank: pixelFxBank,
      };
    })();
  }
  return cachedAssets;
}
