import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface MinerAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  items: HTMLImageElement | null;
  rpgIcons: HTMLImageElement | null;
  props: HTMLImageElement | null;
  slime: HTMLImageElement | null;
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

let cachedAssets: Promise<MinerAssets> | null = null;

export function loadMinerAssets(): Promise<MinerAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [items, rpgIcons, props, slime] = await Promise.all([
        loadImg('assets/items.webp'),
        loadImg('assets/rouge/rpg_icons.webp'),
        loadImg('assets/rouge/props.webp'),
        loadImg('assets/rouge/slime.webp'),
      ]);
      pixelFxBank.warmup();
      return { roster, heads, items, rpgIcons, props, slime, fxBank: pixelFxBank };
    })();
  }
  return cachedAssets;
}
