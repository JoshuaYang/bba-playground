import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface FighterAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  heroBody: HTMLImageElement | null;
  items: HTMLImageElement | null;
  weapons: HTMLImageElement | null;
  fxBank: typeof pixelFxBank;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let cachedAssets: Promise<FighterAssets> | null = null;

export function loadFighterAssets(): Promise<FighterAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [heroBody, items, weapons] = await Promise.all([
        loadImg('assets/rouge/hero_body.webp'),
        loadImg('assets/items.webp'),
        loadImg('assets/rouge/weapons.webp'),
      ]);
      pixelFxBank.warmup();
      return { roster, heads, heroBody, items, weapons, fxBank: pixelFxBank };
    })();
  }
  return cachedAssets;
}
