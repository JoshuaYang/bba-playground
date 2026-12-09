import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface BomberAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  heroBody: HTMLImageElement | null;
  tiles: HTMLImageElement | null;
  props: HTMLImageElement | null;
  items: HTMLImageElement | null;
  fxBank: typeof pixelFxBank;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Failed to load bomber asset: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

let cachedAssets: Promise<BomberAssets> | null = null;

export function loadBomberAssets(): Promise<BomberAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [heroBody, tiles, props, items] = await Promise.all([
        loadImg('assets/rouge/hero_body.webp'),
        loadImg('assets/rouge/tiles.webp'),
        loadImg('assets/rouge/props.webp'),
        loadImg('assets/items.webp'),
      ]);

      pixelFxBank.warmup();

      return {
        roster,
        heads,
        heroBody,
        tiles,
        props,
        items,
        fxBank: pixelFxBank,
      };
    })();
  }
  return cachedAssets;
}
