import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface PinballAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  slime: HTMLImageElement | null;
  slimeKing: HTMLImageElement | null;
  monsters: HTMLImageElement | null;
  items: HTMLImageElement | null;
  props: HTMLImageElement | null;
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

let cachedAssets: Promise<PinballAssets> | null = null;

export function loadPinballAssets(): Promise<PinballAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [slime, slimeKing, monsters, items, props] = await Promise.all([
        loadImg('assets/rouge/slime.webp'),
        loadImg('assets/rouge/slime_king.webp'),
        loadImg('assets/rouge/monsters.webp'),
        loadImg('assets/items.webp'),
        loadImg('assets/rouge/props.webp'),
      ]);
      pixelFxBank.warmup();
      return { roster, heads, slime, slimeKing, monsters, items, props, fxBank: pixelFxBank };
    })();
  }
  return cachedAssets;
}
