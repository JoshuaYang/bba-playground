import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface WhackAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  items: HTMLImageElement | null;
  slimeKing: HTMLImageElement | null;
  fxBank: typeof pixelFxBank;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Failed to load whack asset: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

let cachedAssets: Promise<WhackAssets> | null = null;

export function loadWhackAssets(): Promise<WhackAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [items, slimeKing] = await Promise.all([
        loadImg('assets/items.webp'),
        loadImg('assets/rouge/slime_king.webp'),
      ]);
      pixelFxBank.warmup();
      return {
        roster,
        heads,
        items,
        slimeKing,
        fxBank: pixelFxBank,
      };
    })();
  }
  return cachedAssets;
}
