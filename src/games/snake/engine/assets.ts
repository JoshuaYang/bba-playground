import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface SnakeAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  items: HTMLImageElement | null;
  fxBank: typeof pixelFxBank;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Failed to load snake asset: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

let cachedAssets: Promise<SnakeAssets> | null = null;

export function loadSnakeAssets(): Promise<SnakeAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const items = await loadImg('assets/items.webp');
      pixelFxBank.warmup();
      return {
        roster,
        heads,
        items,
        fxBank: pixelFxBank,
      };
    })();
  }
  return cachedAssets;
}
